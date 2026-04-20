import fs from "node:fs/promises";
import path from "node:path";
import type { DouyinFavoriteItem } from "./douyin-favorites-scraper";

interface StoredStateCookie {
  name: string;
  value: string;
  domain: string;
}

interface StoredState {
  cookies?: StoredStateCookie[];
}

export interface AsrConfig {
  provider: string;
  apiBase: string;
  apiKey: string | null;
  model: string;
  strategy: string;
  requestTimeoutMs: number;
  maxFileBytes: number;
}

export interface AsrResult {
  transcriptSource: string;
  rawTranscript: string;
  mediaUrlUsed: string;
}

export interface AsrAttemptResult {
  status: "success" | "skipped" | "failed";
  result?: AsrResult;
  reason: string;
}

function normalizeText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function resolveApiBase(value: string) {
  return value.replace(/\/+$/, "");
}

function normalizeModel(value: string) {
  const normalized = normalizeText(value);

  if (!normalized || normalized === "whisper") {
    return "whisper-1";
  }

  return normalized.startsWith("openai/") ? normalized.split("/")[1] || "whisper-1" : normalized;
}

export class DouyinAsrService {
  async transcribeLocalMediaFile(
    mediaFilePath: string,
    config: AsrConfig
  ): Promise<AsrAttemptResult> {
    if (!config.apiKey) {
      return {
        status: "skipped",
        reason: "missing_api_key"
      };
    }

    if (config.provider !== "openai_compatible") {
      return {
        status: "skipped",
        reason: "unsupported_provider"
      };
    }

    try {
      const mediaFile = await this.readLocalMediaFile(mediaFilePath);
      const response = await this.requestOpenAiTranscription(mediaFile, config);

      return {
        status: "success",
        reason: "ok",
        result: {
          transcriptSource: `asr_${normalizeModel(config.model).replace(/\//g, "_")}`,
          rawTranscript: response,
          mediaUrlUsed: mediaFilePath
        }
      };
    } catch (error) {
      return {
        status: "failed",
        reason: error instanceof Error ? error.message : "unknown_error"
      };
    }
  }

  async transcribeWithFallback(
    item: DouyinFavoriteItem,
    storageStatePath: string,
    config: AsrConfig
  ): Promise<AsrAttemptResult> {
    if (config.strategy === "subtitle-only") {
      return {
        status: "skipped",
        reason: "strategy_disabled"
      };
    }

    if (!config.apiKey) {
      return {
        status: "skipped",
        reason: "missing_api_key"
      };
    }

    if (config.provider !== "openai_compatible") {
      return {
        status: "skipped",
        reason: "unsupported_provider"
      };
    }

    if (item.mediaUrlCandidates.length === 0) {
      return {
        status: "skipped",
        reason: "missing_media_url"
      };
    }

    const cookieHeader = await this.readCookieHeader(storageStatePath);
    let lastError = "unknown_error";

    for (const mediaUrl of item.mediaUrlCandidates) {
      try {
        const mediaFile = await this.downloadMediaFile(mediaUrl, cookieHeader, config);
        const response = await this.requestOpenAiTranscription(mediaFile, config);

        return {
          status: "success",
          reason: "ok",
          result: {
            transcriptSource: `asr_${normalizeModel(config.model).replace(/\//g, "_")}`,
            rawTranscript: response,
            mediaUrlUsed: mediaUrl
          }
        };
      } catch (error) {
        lastError = error instanceof Error ? error.message : "unknown_error";
      }
    }

    return {
      status: "failed",
      reason: lastError
    };
  }

  private async downloadMediaFile(
    mediaUrl: string,
    cookieHeader: string | null,
    config: AsrConfig
  ) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);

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
        throw new Error(`media_fetch_${response.status}`);
      }

      const contentLength = Number(response.headers.get("content-length") ?? "0");
      if (contentLength > config.maxFileBytes) {
        throw new Error("media_too_large");
      }

      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength > config.maxFileBytes) {
        throw new Error("media_too_large");
      }

      return {
        fileName: this.guessFileName(mediaUrl, response.headers.get("content-type")),
        contentType: response.headers.get("content-type") ?? "video/mp4",
        data: new Uint8Array(arrayBuffer)
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  private async requestOpenAiTranscription(
    mediaFile: {
      fileName: string;
      contentType: string;
      data: Uint8Array;
    },
    config: AsrConfig
  ) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);

    try {
      const formData = new FormData();
      const model = normalizeModel(config.model);
      const binaryView = new Uint8Array(mediaFile.data.byteLength);

      binaryView.set(mediaFile.data);

      formData.set("model", model);
      formData.set(
        "file",
        new File([binaryView], mediaFile.fileName, {
          type: mediaFile.contentType
        })
      );
      formData.set("language", "zh");

      const response = await fetch(`${resolveApiBase(config.apiBase)}/audio/transcriptions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`
        },
        body: formData,
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`asr_http_${response.status}`);
      }

      const payload = (await response.json()) as { text?: string };
      const transcriptText = normalizeText(payload.text);

      if (!transcriptText) {
        throw new Error("asr_empty_text");
      }

      return transcriptText;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async readLocalMediaFile(mediaFilePath: string) {
    const data = new Uint8Array(await fs.readFile(mediaFilePath));

    return {
      fileName: path.basename(mediaFilePath),
      contentType: this.resolveLocalContentType(mediaFilePath),
      data
    };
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

  private guessFileName(mediaUrl: string, contentType: string | null) {
    const lowerContentType = contentType?.toLowerCase() ?? "";

    if (lowerContentType.includes("audio")) {
      return "douyin-audio.mp3";
    }

    if (lowerContentType.includes("mp4") || lowerContentType.includes("video")) {
      return "douyin-video.mp4";
    }

    const normalized = normalizeText(mediaUrl);
    if (normalized.includes(".mp3")) {
      return "douyin-audio.mp3";
    }

    return "douyin-video.mp4";
  }

  private resolveLocalContentType(mediaFilePath: string) {
    const extension = path.extname(mediaFilePath).toLowerCase();

    if (extension === ".mp3") {
      return "audio/mpeg";
    }

    if (extension === ".wav") {
      return "audio/wav";
    }

    if (extension === ".m4a") {
      return "audio/mp4";
    }

    return "video/mp4";
  }
}
