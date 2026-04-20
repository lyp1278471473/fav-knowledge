import type { DouyinFavoriteItem, FavoriteTranscriptCandidate } from "./douyin-favorites-scraper";

export interface TranscriptBuildResult {
  transcriptSource: string;
  rawTranscript: string;
  cleanedTranscript: string;
  isFallback: boolean;
}

const CANDIDATE_SOURCE_PRIORITY: Record<string, number> = {
  subtitle_json: 6,
  subtitle_track: 5,
  subtitle_dom: 4,
  description: 3,
  excerpt: 1
};
const NOISE_LINE_PATTERNS = [
  /^(\d+[:：]\d+|\d+\.\d+万|\d+万|\d+)$/
];
const NOISE_TEXT_PATTERNS = [
  /(收藏|点赞|评论|分享)\s*\d*/,
  /发布时间[:：]?\s*\d{1,2}[-/.月]\d{1,2}/,
  /抖音号[:：]?\s*[A-Za-z0-9_-]+/
];

function normalizeText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class DouyinTranscriptService {
  buildTranscript(item: DouyinFavoriteItem): TranscriptBuildResult {
    const transcriptCandidates = this.rankCandidates(item.transcriptCandidates);
    const bestCandidate = transcriptCandidates[0];

    if (bestCandidate) {
      const built = this.buildFromSource(item, bestCandidate.source, bestCandidate.text);

      if (built) {
        return built;
      }
    }

    const fallbackTranscript = this.cleanTranscriptText(item.excerpt || item.title, item);

    return {
      transcriptSource: "excerpt",
      rawTranscript: normalizeText(item.excerpt || item.title),
      cleanedTranscript: fallbackTranscript || item.title,
      isFallback: true
    };
  }

  buildFromSource(item: DouyinFavoriteItem, source: string, text: string): TranscriptBuildResult | null {
    const rawTranscript = normalizeText(text);
    const cleanedTranscript = this.cleanTranscriptText(rawTranscript, item);

    if (!cleanedTranscript) {
      return null;
    }

    return {
      transcriptSource: source,
      rawTranscript,
      cleanedTranscript,
      isFallback: false
    };
  }

  private rankCandidates(candidates: FavoriteTranscriptCandidate[]) {
    return [...candidates]
      .map((candidate) => ({
        source: candidate.source,
        text: normalizeText(candidate.text),
        priority: CANDIDATE_SOURCE_PRIORITY[candidate.source] ?? 0
      }))
      .filter((candidate) => candidate.text.length >= 8)
      .sort((left, right) => {
        if (right.priority !== left.priority) {
          return right.priority - left.priority;
        }

        return right.text.length - left.text.length;
      });
  }

  private cleanTranscriptText(text: string, item: DouyinFavoriteItem) {
    const normalized = normalizeText(text);

    if (!normalized) {
      return "";
    }

    let withoutCommonNoise = normalized;

    for (const noisePattern of NOISE_TEXT_PATTERNS) {
      withoutCommonNoise = withoutCommonNoise.replace(noisePattern, " ");
    }

    const protectedTokens = [item.title, item.authorName, item.favoriteDate, item.favoriteTime]
      .map((value) => normalizeText(value))
      .filter(Boolean)
      .map((value) => new RegExp(escapeRegex(value), "g"));

    for (const tokenPattern of protectedTokens) {
      withoutCommonNoise = withoutCommonNoise.replace(tokenPattern, " ");
    }

    const lines = withoutCommonNoise
      .split(/(?:\r?\n+|[。！？；;]+)/)
      .map((line) => normalizeText(line))
      .filter(
        (line) =>
          line.length >= 4 &&
          !NOISE_LINE_PATTERNS.some((pattern) => pattern.test(line))
      );

    const uniqueLines: string[] = [];

    for (const line of lines) {
      if (!uniqueLines.includes(line)) {
        uniqueLines.push(line);
      }
    }

    return uniqueLines.join("。").trim();
  }
}
