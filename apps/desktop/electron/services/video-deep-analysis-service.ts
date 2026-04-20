import type {
  DeepAnalysisResult,
  VideoScreenshot,
  VideoStep,
  VideoType
} from "../../shared/contracts";
import { VideoAnalysisError } from "./video-analysis-errors";
import type { VideoFrameAnalysis } from "./video-vision-service";

export interface VideoDeepAnalysisConfig {
  provider: string;
  apiBase: string;
  apiKey: string | null;
  model: string;
  requestTimeoutMs: number;
  maxOutputTokens: number;
}

export interface VideoDeepAnalysisInput {
  title: string;
  authorName: string;
  transcript: string;
  durationSeconds: number;
  includeScreenshots: boolean;
  frameAnalyses: VideoFrameAnalysis[];
}

interface ScreenshotReference {
  timestampMs: number;
  description: string;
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

function normalizeVideoType(value: string | null | undefined): VideoType {
  switch (normalizeText(value)) {
    case "demo":
      return "demo";
    case "screencast":
      return "screencast";
    case "unboxing":
      return "unboxing";
    case "montage":
      return "montage";
    default:
      return "opinion";
  }
}

export class VideoDeepAnalysisService {
  async analyze(
    input: VideoDeepAnalysisInput,
    config: VideoDeepAnalysisConfig
  ): Promise<DeepAnalysisResult> {
    if (!config.apiKey) {
      throw new VideoAnalysisError(
        "missing_api_key",
        "未配置总结模型 API Key，无法执行结构化视频总结。请先填写 analysis_api_key。"
      );
    }

    if (config.provider !== "openai_compatible") {
      throw new VideoAnalysisError(
        "deep_analysis_failed",
        `当前总结 provider "${config.provider}" 尚未实现，请先改为 openai_compatible。`
      );
    }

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
          instructions: [
            "你是短视频知识整理助手，需要把口播转写和关键帧理解合成结构化笔记。",
            "video_type 只能是 opinion、demo、screencast、unboxing、montage。",
            "规则：观点型不要强凑步骤；演示型和录屏型优先给步骤；开箱型优先输出亮点和结论；混剪型优先总结关键演示点。",
            "只有明显流程型内容才输出 steps。",
            "summary_short、summary_detailed、key_points、value_summary、keywords、suggested_tags 都使用简体中文。"
          ].join("\n"),
          input: [
            {
              role: "user",
              content: [
                {
                  type: "input_text",
                  text: [
                    `标题：${input.title}`,
                    `作者：${input.authorName}`,
                    `时长：${input.durationSeconds} 秒`,
                    `转写文本：${input.transcript || "无"}`,
                    "关键帧分析：",
                    input.frameAnalyses
                      .map(
                        (frame) =>
                          `- ${frame.timestampMs}ms | ${frame.frameType} | 分数 ${frame.importanceScore} | OCR：${frame.visibleText || "无"} | 摘要：${frame.frameSummary || "无"}`
                      )
                      .join("\n")
                  ].join("\n\n")
                }
              ]
            }
          ],
          max_output_tokens: config.maxOutputTokens,
          text: {
            format: {
              type: "json_schema",
              name: "deep_video_analysis",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                properties: {
                  video_type: {
                    type: "string",
                    enum: ["opinion", "demo", "screencast", "unboxing", "montage"]
                  },
                  topic_category: {
                    type: "string"
                  },
                  summary_short: {
                    type: "string"
                  },
                  summary_detailed: {
                    type: "string"
                  },
                  key_points: {
                    type: "array",
                    items: {
                      type: "string"
                    }
                  },
                  value_summary: {
                    type: "string"
                  },
                  recommended_to_review: {
                    type: "boolean"
                  },
                  recommended_reason: {
                    type: "string"
                  },
                  keywords: {
                    type: "array",
                    items: {
                      type: "string"
                    }
                  },
                  suggested_tags: {
                    type: "array",
                    items: {
                      type: "string"
                    }
                  },
                  steps: {
                    type: "array",
                    items: {
                      type: "object",
                      additionalProperties: false,
                      properties: {
                        title: {
                          type: "string"
                        },
                        description: {
                          type: "string"
                        },
                        timestamp_ms: {
                          type: "integer",
                          minimum: 0
                        }
                      },
                      required: ["title", "description", "timestamp_ms"]
                    }
                  },
                  key_screenshots: {
                    type: "array",
                    items: {
                      type: "object",
                      additionalProperties: false,
                      properties: {
                        timestamp_ms: {
                          type: "integer",
                          minimum: 0
                        },
                        description: {
                          type: "string"
                        }
                      },
                      required: ["timestamp_ms", "description"]
                    }
                  }
                },
                required: [
                  "video_type",
                  "topic_category",
                  "summary_short",
                  "summary_detailed",
                  "key_points",
                  "value_summary",
                  "recommended_to_review",
                  "recommended_reason",
                  "keywords",
                  "suggested_tags",
                  "steps",
                  "key_screenshots"
                ]
              }
            }
          }
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new VideoAnalysisError(
          "deep_analysis_failed",
          "深度视频分析失败，请检查总结模型配置或网关兼容性。",
          `HTTP ${response.status}`
        );
      }

      const payload = (await response.json()) as unknown;
      const rawText = extractOutputText(payload);

      if (!rawText) {
        throw new VideoAnalysisError("deep_analysis_failed", "深度视频分析失败，模型没有返回可解析结果。");
      }

      const parsed = JSON.parse(rawText) as {
        video_type?: string;
        topic_category?: string;
        summary_short?: string;
        summary_detailed?: string;
        key_points?: string[];
        value_summary?: string;
        recommended_to_review?: boolean;
        recommended_reason?: string;
        keywords?: string[];
        suggested_tags?: string[];
        steps?: Array<{ title?: string; description?: string; timestamp_ms?: number }>;
        key_screenshots?: Array<{ timestamp_ms?: number; description?: string }>;
      };
      const videoType = normalizeVideoType(parsed.video_type);
      const steps = this.normalizeSteps(videoType, parsed.steps);

      return {
        videoType,
        topicCategory: normalizeText(parsed.topic_category) || "其他",
        summaryShort: normalizeText(parsed.summary_short),
        summaryDetailed: normalizeText(parsed.summary_detailed),
        keyPoints: Array.isArray(parsed.key_points)
          ? parsed.key_points.map((item) => normalizeText(item)).filter(Boolean)
          : [],
        valueSummary: normalizeText(parsed.value_summary),
        recommendedToReview: Boolean(parsed.recommended_to_review),
        recommendedReason: normalizeText(parsed.recommended_reason),
        keywords: Array.isArray(parsed.keywords)
          ? parsed.keywords.map((item) => normalizeText(item)).filter(Boolean)
          : [],
        suggestedTags: Array.isArray(parsed.suggested_tags)
          ? parsed.suggested_tags.map((item) => normalizeText(item)).filter(Boolean)
          : [],
        steps,
        keyScreenshots: this.resolveScreenshots(
          input.frameAnalyses,
          input.includeScreenshots,
          Array.isArray(parsed.key_screenshots) ? parsed.key_screenshots : []
        )
      };
    } catch (error) {
      if (error instanceof VideoAnalysisError) {
        throw error;
      }

      throw new VideoAnalysisError(
        "deep_analysis_failed",
        "深度视频分析失败，请稍后重试。",
        error instanceof Error ? error.message : "unknown_error"
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private normalizeSteps(
    videoType: VideoType,
    rawSteps: Array<{ title?: string; description?: string; timestamp_ms?: number }> | undefined
  ): VideoStep[] {
    if (!Array.isArray(rawSteps) || !["demo", "screencast"].includes(videoType)) {
      return [];
    }

    return rawSteps
      .map((item) => ({
        title: normalizeText(item.title),
        description: normalizeText(item.description),
        timestampMs: Math.max(0, Number(item.timestamp_ms) || 0)
      }))
      .filter((item) => item.title && item.description)
      .sort((left, right) => left.timestampMs - right.timestampMs)
      .slice(0, 8);
  }

  private resolveScreenshots(
    frameAnalyses: VideoFrameAnalysis[],
    includeScreenshots: boolean,
    rawScreenshots: Array<{ timestamp_ms?: number; description?: string }>
  ): VideoScreenshot[] {
    if (!includeScreenshots) {
      return [];
    }

    const screenshotReferences = rawScreenshots
      .map((item) => ({
        timestampMs: Math.max(0, Number(item.timestamp_ms) || 0),
        description: normalizeText(item.description)
      }))
      .filter((item) => item.description) as ScreenshotReference[];

    const selectedFrames =
      screenshotReferences.length > 0
        ? this.matchReferencedFrames(frameAnalyses, screenshotReferences)
        : [...frameAnalyses]
            .filter((frame) => frame.frameType !== "talking_head")
            .sort(
              (left, right) =>
                right.importanceScore - left.importanceScore || left.timestampMs - right.timestampMs
            )
            .slice(0, 4)
            .map((frame) => ({
              frame,
              description: frame.frameSummary || "关键画面"
            }));

    return selectedFrames.map(({ frame, description }, index) => ({
      id: `screenshot-${index + 1}`,
      timestampMs: frame.timestampMs,
      imagePath: frame.filePath,
      visibleText: frame.visibleText,
      description,
      frameType: frame.frameType,
      importanceScore: frame.importanceScore
    }));
  }

  private matchReferencedFrames(
    frameAnalyses: VideoFrameAnalysis[],
    references: ScreenshotReference[]
  ) {
    const usedPaths = new Set<string>();

    return references
      .map((reference) => {
        const frame = [...frameAnalyses]
          .sort(
            (left, right) =>
              Math.abs(left.timestampMs - reference.timestampMs) -
              Math.abs(right.timestampMs - reference.timestampMs)
          )
          .find((item) => !usedPaths.has(item.filePath));

        if (!frame) {
          return null;
        }

        usedPaths.add(frame.filePath);

        return {
          frame,
          description: reference.description
        };
      })
      .filter((item): item is { frame: VideoFrameAnalysis; description: string } => item !== null)
      .slice(0, 4);
  }
}
