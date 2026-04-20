import fs from "node:fs/promises";
import path from "node:path";
import { VideoAnalysisError } from "./video-analysis-errors";

interface StoredStateCookie {
  name: string;
  value: string;
  domain: string;
}

interface StoredState {
  cookies?: StoredStateCookie[];
}

export interface VideoMediaCacheOptions {
  outputDir: string;
  storageStatePath: string;
  candidateUrls: string[];
  requestTimeoutMs: number;
  maxFileBytes: number;
}

export interface CachedVideoResult {
  sourcePath: string;
  mediaUrlUsed: string;
  fileSizeBytes: number;
}

function normalizeText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

export class VideoMediaCacheService {
  async cacheVideo(options: VideoMediaCacheOptions): Promise<CachedVideoResult> {
    const candidateUrls = Array.from(
      new Set(
        options.candidateUrls
          .map((item) => normalizeText(item))
          .filter((item) => /^https?:\/\//i.test(item))
      )
    );

    if (candidateUrls.length === 0) {
      throw new VideoAnalysisError(
        "video_download_failed",
        "视频下载失败，当前条目里没有可用的视频地址。"
      );
    }

    const cookieHeader = await this.readCookieHeader(options.storageStatePath);
    await fs.mkdir(options.outputDir, { recursive: true });
    const sourcePath = path.join(options.outputDir, "source.mp4");

    let lastError = "未拿到可用的媒体文件。";

    for (const mediaUrl of candidateUrls) {
      try {
        const data = await this.downloadMediaFile(mediaUrl, cookieHeader, options);
        await fs.writeFile(sourcePath, data);

        return {
          sourcePath,
          mediaUrlUsed: mediaUrl,
          fileSizeBytes: data.byteLength
        };
      } catch (error) {
        lastError = error instanceof Error ? error.message : "媒体下载失败";
      }
    }

    throw new VideoAnalysisError(
      "video_download_failed",
      "视频下载失败，请确认当前登录态仍然有效，或稍后重试。",
      lastError
    );
  }

  private async downloadMediaFile(
    mediaUrl: string,
    cookieHeader: string | null,
    options: VideoMediaCacheOptions
  ) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.requestTimeoutMs);

    try {
      const response = await fetch(mediaUrl, {
        headers: {
          Referer: "https://www.douyin.com/",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36",
          ...(cookieHeader ? { Cookie: cookieHeader } : {})
        },
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`媒体地址返回 HTTP ${response.status}`);
      }

      const contentType = (response.headers.get("content-type") ?? "").toLowerCase();

      if (contentType.includes("text/html") || contentType.includes("application/json")) {
        throw new Error("当前地址返回的是页面内容，不是视频文件");
      }

      const contentLength = Number(response.headers.get("content-length") ?? "0");

      if (contentLength > options.maxFileBytes) {
        throw new Error("视频文件过大，超出当前分析上限");
      }

      const arrayBuffer = await response.arrayBuffer();

      if (arrayBuffer.byteLength > options.maxFileBytes) {
        throw new Error("视频文件过大，超出当前分析上限");
      }

      return new Uint8Array(arrayBuffer);
    } finally {
      clearTimeout(timeout);
    }
  }

  private async readCookieHeader(storageStatePath: string) {
    try {
      const raw = await fs.readFile(storageStatePath, "utf8");
      const state = JSON.parse(raw) as StoredState;
      const cookies = state.cookies ?? [];

      const pairs = cookies
        .filter((cookie) => cookie.domain.includes("douyin.com"))
        .map((cookie) => `${cookie.name}=${cookie.value}`);

      return pairs.length > 0 ? pairs.join("; ") : null;
    } catch {
      return null;
    }
  }
}
