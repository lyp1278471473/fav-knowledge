import fs from "node:fs/promises";
import type { ExtractedFrame } from "./video-frame-service";
import { VideoAnalysisError } from "./video-analysis-errors";

export interface VideoVisionConfig {
  provider: string;
  apiBase: string;
  apiKey: string | null;
  model: string;
  requestTimeoutMs: number;
  maxOutputTokens: number;
}

export interface VideoFrameAnalysis {
  id: string;
  filePath: string;
  timestampMs: number;
  visibleText: string;
  frameSummary: string;
  frameType: string;
  importanceScore: number;
}

export interface VideoVisionInput {
  title: string;
  authorName: string;
  frames: ExtractedFrame[];
}

function normalizeText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function resolveApiBase(value: string) {
  return value.replace(/\/+$/, "");
}

function extractOutputText(payload: unknown) {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "output_text" in payload &&
    typeof (payload as { output_text?: unknown }).output_text === "string"
  ) {
    return (payload as { output_text: string }).output_text;
  }

  if (!payload || typeof payload !== "object" || !("output" in payload)) {
    return "";
  }

  const output = (payload as { output?: unknown }).output;

  if (!Array.isArray(output)) {
    return "";
  }

  const texts: string[] = [];

  for (const item of output) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const content = (item as { content?: unknown }).content;

    if (!Array.isArray(content)) {
      continue;
    }

    for (const part of content) {
      if (!part || typeof part !== "object") {
        continue;
      }

      if (
        (part as { type?: unknown }).type === "output_text" &&
        typeof (part as { text?: unknown }).text === "string"
      ) {
        texts.push((part as { text: string }).text);
      }
    }
  }

  return texts.join("").trim();
}

export class VideoVisionService {
  async analyzeFrames(
    input: VideoVisionInput,
    config: VideoVisionConfig
  ): Promise<VideoFrameAnalysis[]> {
    if (!config.apiKey) {
      throw new VideoAnalysisError(
        "missing_api_key",
        "未配置视觉模型 API Key，无法执行关键帧画面理解。请先填写 vision_api_key。"
      );
    }

    if (config.provider !== "openai_compatible") {
      throw new VideoAnalysisError(
        "vision_failed",
        `当前视觉 provider "${config.provider}" 尚未实现，请先改为 openai_compatible。`
      );
    }

    const analyses: VideoFrameAnalysis[] = [];

    for (const frame of input.frames) {
      analyses.push(await this.analyzeSingleFrame(input, frame, config));
    }

    return analyses;
  }

  private async analyzeSingleFrame(
    input: VideoVisionInput,
    frame: ExtractedFrame,
    config: VideoVisionConfig
  ): Promise<VideoFrameAnalysis> {
    const imageUrl = await this.toDataUrl(frame.filePath);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);

    try {
      const response = await fetch(`${resolveApiBase(config.apiBase)}/responses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`
        },
        body: JSON.stringify({
          model: config.model,
          input: [
            {
              role: "user",
              content: [
                {
                  type: "input_text",
                  text: [
                    "你是短视频关键帧分析助手。",
                    "请结合这张单帧画面，抽取可见文字，并判断它是不是有信息量的关键画面。",
                    "frame_type 只能是 talking_head、ppt、document、webpage、product、scene、other 之一。",
                    "如果画面主要是人物口播特写且缺少界面、文字或实物信息，请把 importance_score 压低。",
                    `视频标题：${input.title}`,
                    `作者：${input.authorName}`,
                    `时间点：${frame.timestampMs}ms`
                  ].join("\n")
                },
                {
                  type: "input_image",
                  image_url: imageUrl
                }
              ]
            }
          ],
          max_output_tokens: config.maxOutputTokens,
          text: {
            format: {
              type: "json_schema",
              name: "frame_analysis",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                properties: {
                  visible_text: {
                    type: "string"
                  },
                  frame_summary: {
                    type: "string"
                  },
                  frame_type: {
                    type: "string",
                    enum: ["talking_head", "ppt", "document", "webpage", "product", "scene", "other"]
                  },
                  importance_score: {
                    type: "integer",
                    minimum: 0,
                    maximum: 100
                  }
                },
                required: ["visible_text", "frame_summary", "frame_type", "importance_score"]
              }
            }
          }
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new VideoAnalysisError(
          "vision_failed",
          "关键帧识别失败，请检查视觉模型配置或网关兼容性。",
          `HTTP ${response.status}`
        );
      }

      const payload = (await response.json()) as unknown;
      const rawText = extractOutputText(payload);

      if (!rawText) {
        throw new VideoAnalysisError("vision_failed", "关键帧识别失败，模型没有返回可解析结果。");
      }

      const parsed = JSON.parse(rawText) as {
        visible_text?: string;
        frame_summary?: string;
        frame_type?: string;
        importance_score?: number;
      };

      return {
        id: `frame-${frame.index + 1}`,
        filePath: frame.filePath,
        timestampMs: frame.timestampMs,
        visibleText: normalizeText(parsed.visible_text),
        frameSummary: normalizeText(parsed.frame_summary),
        frameType: normalizeText(parsed.frame_type) || "other",
        importanceScore: Math.max(0, Math.min(100, Number(parsed.importance_score) || 0))
      };
    } catch (error) {
      if (error instanceof VideoAnalysisError) {
        throw error;
      }

      throw new VideoAnalysisError(
        "vision_failed",
        "关键帧识别失败，请稍后重试。",
        error instanceof Error ? error.message : "unknown_error"
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private async toDataUrl(filePath: string) {
    const buffer = await fs.readFile(filePath);
    return `data:image/jpeg;base64,${buffer.toString("base64")}`;
  }
}
