import type { KnowledgeAnalysisInput, KnowledgeAnalysisOutput } from "./openai-knowledge-service";

const CATEGORY_RULES: Array<{
  category: KnowledgeAnalysisOutput["topicCategory"];
  keywords: string[];
}> = [
  {
    category: "AI",
    keywords: ["ai", "agent", "模型", "大模型", "prompt", "智能体", "自动化"]
  },
  {
    category: "产品",
    keywords: ["产品", "用户", "需求", "体验", "增长", "搜索", "信息架构"]
  },
  {
    category: "创业",
    keywords: ["创业", "复盘", "团队", "融资", "商业", "管理"]
  },
  {
    category: "运营",
    keywords: ["运营", "转化", "私域", "投放", "流量", "内容运营"]
  },
  {
    category: "技术",
    keywords: ["技术", "工程", "代码", "架构", "playwright", "sqlite", "prisma", "api"]
  },
  {
    category: "认知成长",
    keywords: ["学习", "成长", "认知", "思维", "复用", "习惯"]
  },
  {
    category: "工具资源",
    keywords: ["工具", "资源", "效率", "软件", "技术栈", "工作流"]
  },
  {
    category: "生活经验",
    keywords: ["生活", "经验", "家庭", "健康", "习惯", "时间管理"]
  }
];
const STOPWORDS = [
  "我们",
  "他们",
  "这个",
  "那个",
  "就是",
  "因为",
  "所以",
  "以及",
  "如果",
  "但是",
  "一个",
  "可以",
  "自己",
  "然后",
  "当前",
  "已经",
  "继续",
  "视频",
  "内容"
];

function normalizeText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function sentenceSplit(value: string) {
  return value
    .split(/(?:\r?\n+|[。！？；;])/)
    .map((item) => normalizeText(item))
    .filter(Boolean);
}

function uniqueStrings(items: string[]) {
  return Array.from(new Set(items.map((item) => normalizeText(item)).filter(Boolean)));
}

function normalizeFolderName(value: string | null | undefined) {
  const normalized = normalizeText(value);

  if (!normalized || normalized === "全部收藏夹" || normalized === "未归类") {
    return "";
  }

  return normalized;
}

export class LocalKnowledgeFallbackService {
  analyze(input: KnowledgeAnalysisInput): KnowledgeAnalysisOutput {
    const sentences = sentenceSplit(input.transcript);
    const summaryShort =
      sentences[0]?.slice(0, 72) ||
      `${input.title} 的内容已同步，本地兜底分析提取了核心信息。`;
    const summaryDetailed =
      sentences.slice(0, 4).join("。") ||
      `${input.title} 已完成同步，但当前转写信息较短，本地分析仅保留基础概览。`;
    const keyPoints = uniqueStrings(
      sentences.slice(0, 5).map((sentence) => sentence.slice(0, 84))
    ).slice(0, 5);
    const topicCategory = this.inferCategory(input);
    const keywords = this.extractKeywords(input).slice(0, 6);
    const suggestedTags = uniqueStrings([topicCategory, ...keywords.slice(0, 4)]).slice(0, 5);
    const folderName = this.inferFolderName(input, topicCategory, keywords);
    const recommendedToReview =
      input.transcript.length >= 120 || ["AI", "产品", "技术", "工具资源"].includes(topicCategory);
    const recommendedReason = recommendedToReview
      ? "本地兜底分析判断该条内容信息密度较高，适合后续结合真实模型结果继续复盘。"
      : "本地兜底分析认为该条内容可先作为补充参考，后续如有需要再深入回看。";
    const valueSummary =
      keyPoints[0] ||
      `${topicCategory} 相关内容已完成兜底整理，可继续在知识库中检索与补充。`;

    return {
      summaryShort,
      summaryDetailed,
      keyPoints: keyPoints.length > 0 ? keyPoints : [summaryShort],
      topicCategory,
      keywords: keywords.length > 0 ? keywords : [topicCategory],
      suggestedTags: suggestedTags.length > 0 ? suggestedTags : [topicCategory, "本地兜底"],
      folderName,
      recommendedToReview,
      recommendedReason,
      valueSummary
    };
  }

  private inferCategory(input: KnowledgeAnalysisInput): KnowledgeAnalysisOutput["topicCategory"] {
    const haystack = `${input.title} ${input.transcript}`.toLowerCase();

    for (const rule of CATEGORY_RULES) {
      if (rule.keywords.some((keyword) => haystack.includes(keyword.toLowerCase()))) {
        return rule.category;
      }
    }

    return "其他";
  }

  private extractKeywords(input: KnowledgeAnalysisInput) {
    const haystack = `${input.title} ${input.transcript}`;
    const ChineseMatches = haystack.match(/[\u4e00-\u9fa5A-Za-z0-9]{2,12}/g) ?? [];

    const filtered = ChineseMatches.filter((token) => {
      const normalized = token.toLowerCase();

      return !STOPWORDS.some((stopword) => normalized === stopword.toLowerCase());
    });

    return uniqueStrings(filtered);
  }

  private inferFolderName(
    input: KnowledgeAnalysisInput,
    topicCategory: KnowledgeAnalysisOutput["topicCategory"],
    keywords: string[]
  ) {
    const folders = uniqueStrings((input.knownFolders ?? []).map((folder) => normalizeFolderName(folder)));

    if (folders.length === 0) {
      return undefined;
    }

    const haystack = `${input.title} ${input.transcript} ${topicCategory} ${keywords.join(" ")}`.toLowerCase();
    let bestFolder = "";
    let bestScore = 0;

    for (const folder of folders) {
      const normalizedFolder = folder.toLowerCase();
      let score = 0;

      if (haystack.includes(normalizedFolder)) {
        score += 8;
      }

      if (normalizedFolder.includes(topicCategory.toLowerCase())) {
        score += 4;
      }

      for (const keyword of keywords) {
        const normalizedKeyword = keyword.toLowerCase();

        if (normalizedFolder.includes(normalizedKeyword) || normalizedKeyword.includes(normalizedFolder)) {
          score += 3;
        }
      }

      if (/(paper|论文|文献|research)/i.test(folder) && /(paper|论文|文献|research)/i.test(haystack)) {
        score += 5;
      }

      if (/(工作|找工作|求职|面试|招聘|job|career)/i.test(folder) && /(工作|求职|面试|招聘|简历|job|career)/i.test(haystack)) {
        score += 5;
      }

      if (/(ai|agent|模型|人工智能|prompt)/i.test(folder) && /(ai|agent|模型|人工智能|prompt)/i.test(haystack)) {
        score += 5;
      }

      if (score > bestScore) {
        bestScore = score;
        bestFolder = folder;
      }
    }

    return bestScore > 0 ? bestFolder : undefined;
  }
}
