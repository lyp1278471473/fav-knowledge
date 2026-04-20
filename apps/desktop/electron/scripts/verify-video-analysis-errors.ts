import fs from "node:fs/promises";
import path from "node:path";
import { VideoFrameService } from "../services/video-frame-service";
import { VideoMediaCacheService } from "../services/video-media-cache-service";
import { VideoVisionService } from "../services/video-vision-service";

function assertIncludes(actual: string, expected: string, label: string) {
  if (!actual.includes(expected)) {
    throw new Error(`${label} did not include "${expected}". Actual: ${actual}`);
  }
}

async function expectFailure(label: string, run: () => Promise<unknown>, expectedText: string) {
  try {
    await run();
    throw new Error(`${label} unexpectedly succeeded.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    assertIncludes(message, expectedText, label);
    console.log(`[ok] ${label}: ${message}`);
  }
}

async function main() {
  const tempRoot = path.resolve("output/tmp/video-analysis-errors");
  await fs.rm(tempRoot, { recursive: true, force: true });
  await fs.mkdir(tempRoot, { recursive: true });

  const frameService = new VideoFrameService();
  const mediaCacheService = new VideoMediaCacheService();
  const visionService = new VideoVisionService();

  await expectFailure(
    "missing ffmpeg",
    () =>
      frameService.extractAudioAndFrames({
        ffmpegPath: "__missing_ffmpeg__",
        sourcePath: path.join(tempRoot, "source.mp4"),
        outputDir: path.join(tempRoot, "ffmpeg"),
        durationSeconds: 30,
        desiredFrameCount: 6
      }),
    "FFmpeg"
  );

  await expectFailure(
    "missing api key",
    () =>
      visionService.analyzeFrames(
        {
          title: "测试视频",
          authorName: "测试作者",
          frames: []
        },
        {
          provider: "openai_compatible",
          apiBase: "https://api.openai.com/v1",
          apiKey: null,
          model: "gpt-5.2",
          requestTimeoutMs: 1_000,
          maxOutputTokens: 200
        }
      ),
    "视觉模型 API Key"
  );

  await expectFailure(
    "video download failure",
    () =>
      mediaCacheService.cacheVideo({
        outputDir: path.join(tempRoot, "download"),
        storageStatePath: path.join(tempRoot, "missing-storage-state.json"),
        candidateUrls: ["http://127.0.0.1:9/not-found.mp4"],
        requestTimeoutMs: 1_000,
        maxFileBytes: 1_000_000
      }),
    "视频下载失败"
  );
}

void main();
