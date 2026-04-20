export interface KnowledgeAnalysisConfig {
  provider: string;
  apiBase: string;
  apiKey: string | null;
  model: string;
  requestTimeoutMs: number;
  maxOutputTokens: number;
}

export interface KnowledgeAnalysisInput {
  title: string;
  authorName: string;
  transcript: string;
  favoriteDate: string;
  favoriteTime: string;
  sourcePlatform: string;
  knownFolders?: string[];
}

export interface KnowledgeAnalysisOutput {
  summaryShort: string;
  summaryDetailed: string;
  keyPoints: string[];
  topicCategory: string;
  keywords: string[];
  suggestedTags: string[];
  folderName?: string;
  recommendedToReview: boolean;
  recommendedReason: string;
  valueSummary: string;
}

export interface KnowledgeAnalysisAttempt {
  status: "success" | "skipped" | "failed";
  result?: KnowledgeAnalysisOutput;
  reason: string;
}

const TOPIC_CATEGORIES = [
  "AI",
  "产品",
  "创业",
  "运营",
  "技术",
  "认知成长",
  "工具资源",
  "生活经验",
  "其他"
] as const;

function normalizeText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function normalizeFolderCandidate(value: string | null | undefined) {
  const normalized = normalizeText(value);

  if (!normalized || normalized === "未归类" || normalized === "全部收藏夹") {
    return "";
  }

  return normalized;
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

export class OpenAiKnowledgeService {
  async analyze(
    input: KnowledgeAnalysisInput,
    config: KnowledgeAnalysisConfig
  ): Promise<KnowledgeAnalysisAttempt> {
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
            "你是短视频知识提炼助手。",
            "你的任务是基于标题、作者与转写文本，输出严格符合 JSON Schema 的结构化知识卡片。",
            input.knownFolders && input.knownFolders.length > 0
              ? `如果需要给内容归入收藏夹，只能从以下收藏夹中选择一个最合适的名字：${input.knownFolders.join("、")}。如果无法判断，folder_name 返回空字符串。`
              : "如果没有给出收藏夹候选，folder_name 返回空字符串。",
            "总结必须使用简体中文，适合知识库检索与后续复盘。",
            "不要输出 markdown，不要输出多余解释。"
          ].join("\n"),
          input: [
            `标题：${input.title}`,
            `作者：${input.authorName}`,
            `收藏时间：${input.favoriteDate} ${input.favoriteTime}`,
            `平台：${input.sourcePlatform}`,
            input.knownFolders && input.knownFolders.length > 0
              ? `已知收藏夹：${input.knownFolders.join("、")}`
              : "已知收藏夹：无",
            `转写文本：${input.transcript}`
          ].join("\n\n"),
          max_output_tokens: config.maxOutputTokens,
          text: {
            format: {
              type: "json_schema",
              name: "knowledge_card",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                properties: {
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
                  topic_category: {
                    type: "string",
                    enum: [...TOPIC_CATEGORIES]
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
                  folder_name: {
                    type: "string"
                  },
                  recommended_to_review: {
                    type: "boolean"
                  },
                  recommended_reason: {
                    type: "string"
                  },
                  value_summary: {
                    type: "string"
                  }
                },
                required: [
                  "summary_short",
                  "summary_detailed",
                  "key_points",
                  "topic_category",
                  "keywords",
                  "suggested_tags",
                  "folder_name",
                  "recommended_to_review",
                  "recommended_reason",
                  "value_summary"
                ]
              }
            }
          }
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        return {
          status: "failed",
          reason: `llm_http_${response.status}`
        };
      }

      const payload = (await response.json()) as unknown;
      const rawText = extractOutputText(payload);

      if (!rawText) {
        return {
          status: "failed",
          reason: "llm_empty_output"
        };
      }

      const parsed = JSON.parse(rawText) as {
        summary_short?: string;
        summary_detailed?: string;
        key_points?: string[];
        topic_category?: string;
        keywords?: string[];
        suggested_tags?: string[];
        folder_name?: string;
        recommended_to_review?: boolean;
        recommended_reason?: string;
        value_summary?: string;
      };

      return {
        status: "success",
        reason: "ok",
        result: {
          summaryShort: normalizeText(parsed.summary_short),
          summaryDetailed: normalizeText(parsed.summary_detailed),
          keyPoints: Array.isArray(parsed.key_points)
            ? parsed.key_points.map((item) => normalizeText(item)).filter(Boolean)
            : [],
          topicCategory: normalizeText(parsed.topic_category) || "其他",
          keywords: Array.isArray(parsed.keywords)
            ? parsed.keywords.map((item) => normalizeText(item)).filter(Boolean)
            : [],
          suggestedTags: Array.isArray(parsed.suggested_tags)
            ? parsed.suggested_tags.map((item) => normalizeText(item)).filter(Boolean)
            : [],
          folderName: normalizeFolderCandidate(parsed.folder_name),
          recommendedToReview: Boolean(parsed.recommended_to_review),
          recommendedReason: normalizeText(parsed.recommended_reason),
          valueSummary: normalizeText(parsed.value_summary)
        }
      };
    } catch (error) {
      return {
        status: "failed",
        reason: error instanceof Error ? error.message : "llm_unknown_error"
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
