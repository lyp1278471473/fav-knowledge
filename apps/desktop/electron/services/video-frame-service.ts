import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { VideoAnalysisError } from "./video-analysis-errors";

export interface ExtractedFrame {
  index: number;
  filePath: string;
  timestampMs: number;
}

export interface VideoFrameExtractionResult {
  audioPath: string;
  frames: ExtractedFrame[];
}

export interface VideoFrameExtractionOptions {
  ffmpegPath: string;
  sourcePath: string;
  outputDir: string;
  durationSeconds: number;
  desiredFrameCount: number;
}

export class VideoFrameService {
  async extractAudioAndFrames(
    options: VideoFrameExtractionOptions
  ): Promise<VideoFrameExtractionResult> {
    await this.ensureFfmpegAvailable(options.ffmpegPath);

    const framesDir = path.join(options.outputDir, "frames");
    const audioPath = path.join(options.outputDir, "audio.mp3");
    const candidateCount = Math.max(options.desiredFrameCount * 2, options.desiredFrameCount + 2);
    const safeDurationSeconds = Math.max(options.durationSeconds, 1);
    const intervalSeconds = Math.max(safeDurationSeconds / candidateCount, 0.5);

    await fs.mkdir(options.outputDir, { recursive: true });
    await fs.rm(framesDir, { recursive: true, force: true });
    await fs.mkdir(framesDir, { recursive: true });

    await this.runFfmpeg(
      options.ffmpegPath,
      [
        "-y",
        "-i",
        options.sourcePath,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        audioPath
      ],
      "FFmpeg 未能抽取音频，请确认视频文件完整。"
    );

    await this.runFfmpeg(
      options.ffmpegPath,
      [
        "-y",
        "-i",
        options.sourcePath,
        "-vf",
        `fps=1/${intervalSeconds.toFixed(3)}`,
        "-frames:v",
        String(candidateCount),
        path.join(framesDir, "frame-%03d.jpg")
      ],
      "FFmpeg 未能抽出关键帧，请确认 ffmpeg_path 配置正确。"
    );

    const frameNames = (await fs.readdir(framesDir))
      .filter((item) => item.toLowerCase().endsWith(".jpg"))
      .sort((left, right) => left.localeCompare(right));

    if (frameNames.length === 0) {
      throw new VideoAnalysisError(
        "missing_ffmpeg",
        "FFmpeg 没有抽出任何关键帧，请确认视频文件可正常读取。"
      );
    }

    return {
      audioPath,
      frames: frameNames.map((name, index) => ({
        index,
        filePath: path.join(framesDir, name),
        timestampMs: Math.round(
          Math.min(safeDurationSeconds * 1000, (index + 1) * intervalSeconds * 1000)
        )
      }))
    };
  }

  private async ensureFfmpegAvailable(ffmpegPath: string) {
    await this.runFfmpeg(
      ffmpegPath,
      ["-version"],
      "未找到 FFmpeg。请在设置页的“视频理解设置”中填写 ffmpeg_path，或将 ffmpeg 加入系统 PATH。"
    );
  }

  private async runFfmpeg(ffmpegPath: string, args: string[], failureMessage: string) {
    await new Promise<void>((resolve, reject) => {
      let child;

      try {
        child = spawn(ffmpegPath, args, {
          stdio: ["ignore", "ignore", "pipe"]
        });
      } catch (error) {
        reject(
          new VideoAnalysisError(
            "missing_ffmpeg",
            "未找到 FFmpeg。请在设置页的“视频理解设置”中填写 ffmpeg_path，或将 ffmpeg 加入系统 PATH。",
            error instanceof Error ? error.message : "spawn_failed"
          )
        );
        return;
      }

      let stderr = "";

      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });

      child.once("error", (error) => {
        reject(
          new VideoAnalysisError(
            "missing_ffmpeg",
            "未找到 FFmpeg。请在设置页的“视频理解设置”中填写 ffmpeg_path，或将 ffmpeg 加入系统 PATH。",
            error.message
          )
        );
      });

      child.once("close", (code) => {
        if (code === 0) {
          resolve();
          return;
        }

        reject(
          new VideoAnalysisError(
            "missing_ffmpeg",
            failureMessage,
            stderr.trim().split(/\r?\n/).slice(-1)[0]
          )
        );
      });
    });
  }
}
