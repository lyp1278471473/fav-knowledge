import fs from "node:fs/promises";
import path from "node:path";
import type { BrowserContext, Page, Response } from "playwright";
import { isSameCalendarDate, normalizeCalendarDate } from "../../shared/date-utils";
import {
  DOUYIN_COLLECTION_URLS,
  DOUYIN_RESPONSE_HINTS,
  DOUYIN_SESSION_COOKIE_HINTS
} from "./douyin-constants";
import {
  normalizeDouyinFolderName,
  parseDouyinFolderNameFromCardText
} from "./douyin-folder-utils";
import {
  closeBrowserContext,
  launchPersistentPlaywrightContext
} from "./playwright-browser";

type FavoriteItemSource = "response" | "hydration" | "dom";
type JsonRecord = Record<string, unknown>;

interface DomFavoriteSnapshot {
  platformVideoId: string;
  title: string;
  authorName: string;
  videoUrl: string;
  mediaUrlCandidates: string[];
  excerpt: string;
  contextTexts: string[];
}

interface HydrationScriptSnapshot {
  id: string | null;
  type: string | null;
  text: string;
}

interface ResponseSnapshot {
  url: string;
  contentType: string;
  status: number;
  payload: unknown;
}

interface FavoriteDateParts {
  date: string;
  time: string | null;
}

export interface FavoriteTranscriptCandidate {
  source: string;
  text: string;
}

export interface FavoriteChapterCandidate {
  title: string;
  description: string;
  timestampMs: number;
}

export interface DouyinFavoriteItem {
  platformVideoId: string;
  title: string;
  authorName: string;
  videoUrl: string;
  mediaUrlCandidates: string[];
  excerpt: string;
  folderName: string | null;
  favoriteDate: string | null;
  favoriteTime: string | null;
  source: FavoriteItemSource;
  transcriptCandidates: FavoriteTranscriptCandidate[];
  chapterCandidates: FavoriteChapterCandidate[];
}

export interface DouyinFavoriteSyncResult {
  items: DouyinFavoriteItem[];
  folderNames: string[];
  warningMessage?: string;
  debugDir: string;
}

interface DouyinFavoritesScraperOptions {
  headless?: boolean;
}

const SOURCE_PRIORITY: Record<FavoriteItemSource, number> = {
  response: 3,
  hydration: 2,
  dom: 1
};
const STRONG_DATE_KEYS = [
  "collect_time",
  "collectTime",
  "favorite_time",
  "favoriteTime",
  "favorite_date",
  "favoriteDate",
  "added_time",
  "addedTime",
  "collect_timestamp",
  "collectTimestamp",
  "aweme_collect_time",
  "awemeCollectTime"
] as const;
const STRONG_DATE_PATHS: Array<Array<string | number>> = [
  ["collect_info", "collect_time"],
  ["collect_info", "favorite_time"],
  ["favorite_info", "favorite_time"],
  ["favorite_info", "collect_time"],
  ["collection_info", "collect_time"],
  ["collection_info", "favorite_time"],
  ["statistics", "collect_time"],
  ["collect_time_info", "timestamp"],
  ["aweme_info", "collect_time"],
  ["aweme", "collect_time"]
];
const TITLE_PATHS: Array<Array<string | number>> = [
  ["share_info", "share_title"],
  ["aweme_info", "desc"],
  ["aweme", "desc"],
  ["item_title"]
];
const AUTHOR_PATHS: Array<Array<string | number>> = [
  ["author", "nickname"],
  ["authorInfo", "nickname"],
  ["author_info", "nickname"],
  ["user", "nickname"],
  ["sec_user_info", "nickname"]
];
const URL_PATHS: Array<Array<string | number>> = [
  ["share_info", "share_url"],
  ["shareInfo", "shareUrl"],
  ["video", "share_url"],
  ["aweme_info", "share_url"],
  ["aweme", "share_url"]
];
const FOLDER_PATHS: Array<Array<string | number>> = [
  ["collects_name"],
  ["collectsName"],
  ["folder_name"],
  ["folderName"],
  ["collection_name"],
  ["collectionName"],
  ["favorite_info", "collects_name"],
  ["favorite_info", "folder_name"],
  ["collect_info", "collects_name"],
  ["collect_info", "folder_name"],
  ["collection_info", "name"],
  ["collection_info", "collects_name"],
  ["collection_info", "folder_name"],
  ["folder", "name"]
];
const TRANSCRIPT_ARRAY_PATHS: Array<{
  source: string;
  path: Array<string | number>;
}> = [
  {
    source: "subtitle_json",
    path: ["video_subtitle_info", "subtitle_list"]
  },
  {
    source: "subtitle_json",
    path: ["video_subtitle_info", "captions"]
  },
  {
    source: "subtitle_json",
    path: ["subtitle_infos"]
  },
  {
    source: "subtitle_json",
    path: ["caption_infos"]
  },
  {
    source: "subtitle_json",
    path: ["captions"]
  }
];
const TRANSCRIPT_STRING_PATHS: Array<{
  source: string;
  path: Array<string | number>;
}> = [
  {
    source: "subtitle_track",
    path: ["video_subtitle_info", "subtitle_text"]
  },
  {
    source: "subtitle_track",
    path: ["video_subtitle_info", "text"]
  },
  {
    source: "description",
    path: ["aweme_info", "desc"]
  },
  {
    source: "description",
    path: ["aweme", "desc"]
  },
  {
    source: "description",
    path: ["share_info", "share_desc"]
  }
];
const MEDIA_URL_PATHS: Array<Array<string | number>> = [
  ["video", "play_addr", "url_list"],
  ["video", "playAddr", "urlList"],
  ["video", "download_addr", "url_list"],
  ["video", "downloadAddr", "urlList"],
  ["video", "play_api", "url_list"],
  ["video", "playApi", "urlList"],
  ["play_addr", "url_list"],
  ["playAddr", "urlList"],
  ["download_addr", "url_list"],
  ["downloadAddr", "urlList"]
];

function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function uniqueStrings(items: string[]) {
  return Array.from(new Set(items.map((item) => normalizeText(item)).filter(Boolean)));
}

function normalizeFolderName(value: string | null | undefined) {
  return normalizeDouyinFolderName(value);

  const normalized = normalizeText(value);

  if (
    !normalized ||
    normalized.length > 24 ||
    /^(全部|收藏夹|稍后再看|我的预约|批量管理|视频|音乐|合集|短剧|搜索|作品|收藏)$/.test(normalized)
  ) {
    return "";
  }

  return normalized;
}

function normalizeCursorValue(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return `${value}`;
  }

  return normalizeText(typeof value === "string" ? value : "") || null;
}

function isGeneratedTitle(value: string | null | undefined) {
  return /^抖音收藏视频\s+\d{4,}$/.test(normalizeText(value));
}

function dedupeRepeatedText(value: string) {
  const normalized = normalizeText(value);

  if (!normalized || normalized.length % 2 !== 0) {
    return normalized;
  }

  const midpoint = normalized.length / 2;
  return normalized.slice(0, midpoint) === normalized.slice(midpoint)
    ? normalized.slice(0, midpoint).trim()
    : normalized;
}

function trimLeadingEngagementMetric(value: string) {
  const normalized = normalizeText(value);
  const matched = normalized.match(/^(\d+(?:\.\d+)?[万wW]?)(?=[A-Za-z\u4e00-\u9fa5#])/);

  if (!matched?.[1]) {
    return normalized;
  }

  const numericToken = matched[1].replace(/[万wW]/g, "");

  if (/^\d{4}$/.test(numericToken)) {
    const maybeYear = Number(numericToken);

    if (maybeYear >= 2000 && maybeYear <= 2099) {
      return normalized;
    }
  }

  return normalized.slice(matched[1].length).trim();
}

function normalizeTitleCandidate(value: string | null | undefined) {
  const normalized = trimLeadingEngagementMetric(dedupeRepeatedText(value ?? ""));
  return normalized;
}

function titleQuality(value: string | null | undefined) {
  const normalized = normalizeTitleCandidate(value);

  if (!normalized) {
    return 0;
  }

  return isGeneratedTitle(normalized) ? 1 : 3;
}

function resolveProfileDir(storageStatePath: string) {
  return path.join(path.dirname(storageStatePath), "douyin-browser-profile");
}

function hasSessionCookie(name: string) {
  const loweredName = name.toLowerCase();
  return DOUYIN_SESSION_COOKIE_HINTS.some((hint) => loweredName.includes(hint));
}

function isMeaningfulAccountName(value: string | null | undefined) {
  const normalized = normalizeText(value);
  return Boolean(normalized) && !["抖音", "未登录", "登录", "扫码登录"].includes(normalized);
}

function formatDateLabel(value: Date) {
  const year = value.getFullYear();
  const month = `${value.getMonth() + 1}`.padStart(2, "0");
  const day = `${value.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTimeLabel(value: Date) {
  const hours = `${value.getHours()}`.padStart(2, "0");
  const minutes = `${value.getMinutes()}`.padStart(2, "0");
  return `${hours}:${minutes}`;
}

function toDatePartsFromDate(value: Date): FavoriteDateParts {
  return {
    date: formatDateLabel(value),
    time: formatTimeLabel(value)
  };
}

function parseEpochDateParts(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }

  const milliseconds =
    value > 10_000_000_000 ? value : value > 1_000_000_000 ? value * 1_000 : NaN;

  if (!Number.isFinite(milliseconds)) {
    return null;
  }

  const parsed = new Date(milliseconds);

  if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() < 2020 || parsed.getFullYear() > 2100) {
    return null;
  }

  return toDatePartsFromDate(parsed);
}

function parseDateParts(value: unknown, fallbackYear: number, referenceDate: Date = new Date()) {
  if (typeof value === "number") {
    return parseEpochDateParts(value);
  }

  const text = normalizeText(typeof value === "string" ? value : "");
  if (!text) {
    return null;
  }

  const numericValue = Number(text);
  if (!Number.isNaN(numericValue) && /^\d{10,13}$/.test(text)) {
    return parseEpochDateParts(numericValue);
  }

  const relativeDate = normalizeCalendarDate(text, referenceDate);
  const relativeTimeMatch = text.match(/(?<hour>\d{1,2}):(?<minute>\d{2})/);
  if (relativeDate && /今天|昨天|昨日|前天|刚刚/.test(text)) {
    return {
      date: relativeDate,
      time:
        relativeTimeMatch?.groups?.hour && relativeTimeMatch.groups.minute
          ? `${relativeTimeMatch.groups.hour.padStart(2, "0")}:${relativeTimeMatch.groups.minute}`
          : null
    };
  }

  const fullDateMatch = text.match(
    /(?<year>20\d{2})[-/.年](?<month>\d{1,2})[-/.月](?<day>\d{1,2})(?:日)?(?:\s+(?<hour>\d{1,2}):(?<minute>\d{2}))?/
  );
  if (fullDateMatch?.groups) {
    const year = Number(fullDateMatch.groups.year);
    const month = Number(fullDateMatch.groups.month);
    const day = Number(fullDateMatch.groups.day);
    const hour = Number(fullDateMatch.groups.hour ?? "0");
    const minute = Number(fullDateMatch.groups.minute ?? "0");
    const parsed = new Date(year, month - 1, day, hour, minute);

    if (!Number.isNaN(parsed.getTime())) {
      return {
        date: formatDateLabel(parsed),
        time: fullDateMatch.groups.hour ? formatTimeLabel(parsed) : null
      };
    }
  }

  const shortDateMatch = text.match(
    /(?<month>\d{1,2})[-/.月](?<day>\d{1,2})(?:日)?(?:\s+(?<hour>\d{1,2}):(?<minute>\d{2}))?/
  );
  if (shortDateMatch?.groups) {
    const month = Number(shortDateMatch.groups.month);
    const day = Number(shortDateMatch.groups.day);
    const hour = Number(shortDateMatch.groups.hour ?? "0");
    const minute = Number(shortDateMatch.groups.minute ?? "0");
    const parsed = new Date(fallbackYear, month - 1, day, hour, minute);

    if (!Number.isNaN(parsed.getTime())) {
      return {
        date: formatDateLabel(parsed),
        time: shortDateMatch.groups.hour ? formatTimeLabel(parsed) : null
      };
    }
  }

  return null;
}

function readPath(record: JsonRecord, pathTokens: Array<string | number>) {
  let current: unknown = record;

  for (const token of pathTokens) {
    if (typeof token === "number") {
      if (!Array.isArray(current) || token >= current.length) {
        return undefined;
      }
      current = current[token];
      continue;
    }

    if (!isJsonRecord(current) || !(token in current)) {
      return undefined;
    }

    current = current[token];
  }

  return current;
}

function tryParseJsonRecord(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return null;
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return isJsonRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function firstTextCandidate(...values: unknown[]) {
  for (const value of values) {
    const text = normalizeText(typeof value === "string" ? value : "");
    if (text) {
      return text;
    }
  }

  return "";
}

function collectTextFragments(value: unknown, fragments: string[] = []) {
  if (typeof value === "string") {
    const normalized = normalizeText(value);
    if (normalized) {
      fragments.push(normalized);
    }
    return fragments;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectTextFragments(item, fragments);
    }
    return fragments;
  }

  if (!isJsonRecord(value)) {
    return fragments;
  }

  const preferredKeys = [
    "text",
    "content",
    "subtitle",
    "subtitle_text",
    "caption",
    "captions",
    "payload"
  ];

  for (const key of preferredKeys) {
    if (key in value) {
      collectTextFragments(value[key], fragments);
    }
  }

  return fragments;
}

function collectUrlFragments(value: unknown, fragments: string[] = []) {
  if (typeof value === "string") {
    const normalized = normalizeText(value);

    if (/^https?:\/\//i.test(normalized)) {
      fragments.push(normalized);
    }

    return fragments;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectUrlFragments(item, fragments);
    }

    return fragments;
  }

  if (!isJsonRecord(value)) {
    return fragments;
  }

  const preferredKeys = ["url", "src", "play_url", "download_url", "url_list", "urls"];

  for (const key of preferredKeys) {
    if (key in value) {
      collectUrlFragments(value[key], fragments);
    }
  }

  return fragments;
}

function extractVideoIdFromUrl(value: string) {
  const normalized = normalizeText(value);

  if (!normalized) {
    return null;
  }

  try {
    const parsed = new URL(normalized, "https://www.douyin.com");
    const match = parsed.pathname.match(/\/video\/([^/?]+)/);
    return match?.[1] ?? null;
  } catch {
    const match = normalized.match(/\/video\/([^/?]+)/);
    return match?.[1] ?? null;
  }
}

function normalizeVideoUrl(value: string, fallbackVideoId: string) {
  const normalized = normalizeText(value);
  if (normalized) {
    try {
      return new URL(normalized, "https://www.douyin.com").toString();
    } catch {
      return normalized;
    }
  }

  return `https://www.douyin.com/video/${fallbackVideoId}`;
}

function isInterestingResponse(url: string, contentType: string) {
  const normalizedUrl = url.toLowerCase();
  const normalizedContentType = contentType.toLowerCase();

  return (
    normalizedUrl.includes("douyin.com") &&
    (normalizedContentType.includes("json") ||
      DOUYIN_RESPONSE_HINTS.some((hint) => normalizedUrl.includes(hint)))
  );
}

function getResponsePathname(url: string) {
  try {
    return new URL(url).pathname.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

function isFavoriteListResponseUrl(url: string) {
  const pathname = getResponsePathname(url);

  return (
    pathname.includes("/aweme/v1/web/aweme/favorite/") ||
    pathname.includes("/aweme/v1/web/aweme/listcollection/")
  );
}

export class DouyinFavoritesScraper {
  async resolveVideoByUrl(
    storageStatePath: string,
    videoUrl: string,
    debugRoot: string,
    options?: DouyinFavoritesScraperOptions
  ): Promise<DouyinFavoriteItem | null> {
    await fs.access(storageStatePath);

    const targetVideoId = extractVideoIdFromUrl(videoUrl);
    const debugDir = path.join(
      debugRoot,
      `resolve-${targetVideoId ?? Date.now().toString()}-${Date.now()}`
    );
    await fs.mkdir(debugDir, { recursive: true });

    const context = await launchPersistentPlaywrightContext(resolveProfileDir(storageStatePath), {
      headless: options?.headless ?? true,
      viewport: {
        width: 1440,
        height: 960
      }
    });
    const responseSnapshots: ResponseSnapshot[] = [];

    try {
      const page = context.pages()[0] ?? (await context.newPage());

      page.on("response", (response) => {
        void this.captureResponse(response, responseSnapshots);
      });

      await page.goto(videoUrl, {
        waitUntil: "domcontentloaded",
        timeout: 60_000
      });
      await page.waitForTimeout(3_000);
      await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
      await this.dismissTransientPrompts(page);

      const fallbackYear = new Date().getFullYear();
      const responseItems = this.extractItemsFromDirectVideoResponseSnapshots(
        responseSnapshots,
        fallbackYear,
        targetVideoId
      );
      const responseItemIds = new Set(responseItems.map((item) => item.platformVideoId));
      const hydrationScripts = await this.readHydrationScripts(page);
      const hydrationItems = hydrationScripts
        .flatMap((script) => this.extractItemsFromHydrationScript(script, fallbackYear))
        .filter(
          (item) => responseItemIds.size === 0 || responseItemIds.has(item.platformVideoId)
        );
      const domSnapshots = await this.extractDomSnapshots(page);
      const domItems = domSnapshots
        .map((item) => this.toDomFavoriteItem(item, fallbackYear))
        .filter((item): item is DouyinFavoriteItem => item !== null)
        .filter(
          (item) => responseItemIds.size === 0 || responseItemIds.has(item.platformVideoId)
        );
      const mergedItems = this.mergeFavoriteItems([...responseItems, ...hydrationItems, ...domItems]);
      const matchedItem =
        targetVideoId
          ? mergedItems.find((item) => item.platformVideoId === targetVideoId) ?? null
          : mergedItems[0] ?? null;

      await this.persistDebugArtifacts(debugDir, page, responseSnapshots, hydrationScripts, {
        items: mergedItems,
        filteredItems: matchedItem ? [matchedItem] : [],
        folderNames: [],
        warningMessage: matchedItem ? undefined : "single_video_not_resolved"
      });

      return matchedItem;
    } finally {
      await closeBrowserContext(context);
    }
  }

  async fetchByDate(
    storageStatePath: string,
    syncDate: string,
    debugRoot: string,
    options?: DouyinFavoritesScraperOptions
  ): Promise<DouyinFavoriteSyncResult> {
    await fs.access(storageStatePath);

    const debugDir = path.join(debugRoot, `${syncDate}-${Date.now()}`);
    await fs.mkdir(debugDir, { recursive: true });

    const context = await launchPersistentPlaywrightContext(resolveProfileDir(storageStatePath), {
      headless: options?.headless ?? true,
      viewport: {
        width: 1440,
        height: 960
      }
    });
    const responseSnapshots: ResponseSnapshot[] = [];

    try {
      const page = context.pages()[0] ?? (await context.newPage());

      page.on("response", (response) => {
        void this.captureResponse(response, responseSnapshots);
      });

      for (const url of DOUYIN_COLLECTION_URLS) {
        await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: 60_000
        });
        await page.waitForTimeout(3_000);
        await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);

        if (!(await this.isAuthenticatedPage(context, page))) {
          throw new Error("登录态已失效，请重新扫码登录后再同步收藏。");
        }

        await this.dismissTransientPrompts(page);
        await this.scrollCollectionPage(page, responseSnapshots);

        const result = await this.extractCandidateItems(page, responseSnapshots, syncDate, debugDir);

        if (result.items.length > 0) {
          return result;
        }
      }

      throw new Error("已打开抖音收藏页，但暂未解析到可用的视频卡片。");
    } finally {
      await closeBrowserContext(context);
    }
  }

  private async isAuthenticatedContext(context: BrowserContext) {
    const cookies = await context.cookies();

    return cookies.some(
      (cookie) => cookie.domain.includes("douyin.com") && hasSessionCookie(cookie.name)
    );
  }

  private async isAuthenticatedPage(context: BrowserContext, page: Page) {
    const hasSessionCookie = await this.isAuthenticatedContext(context);

    if (!hasSessionCookie) {
      return false;
    }

    const [hasLoginPrompt, accountName, hasVideoAnchor] = await Promise.all([
      this.hasLoginPrompt(page),
      this.extractAccountName(page),
      page
        .locator("a[href*='/video/']")
        .count()
        .then((count) => count > 0)
        .catch(() => false)
    ]);

    return !hasLoginPrompt && (isMeaningfulAccountName(accountName) || hasVideoAnchor);
  }

  private async extractAccountName(page: Page) {
    const selectors = [
      "[data-e2e='user-name']",
      "[data-e2e='user-info-name']",
      "[class*='nickname']",
      "[class*='user-name']",
      "h1"
    ];

    for (const selector of selectors) {
      const text = normalizeText(
        await page
          .locator(selector)
          .first()
          .textContent({ timeout: 1_000 })
          .catch(() => "")
      );

      if (isMeaningfulAccountName(text)) {
        return text;
      }
    }

    const title = normalizeText(await page.title().catch(() => ""));

    return isMeaningfulAccountName(title) ? title.replace(/\s*-\s*抖音$/, "").trim() : null;
  }

  private async hasLoginPrompt(page: Page) {
    return page
      .evaluate(() => {
        const selectors = [
          "[id^='login-full-panel']",
          "[class*='login-panel']",
          "[class*='loginPanel']",
          "[data-e2e='login-panel']",
          "[data-e2e='qrcode-login-panel']",
          "iframe[src*='login.douyin.com']"
        ];

        return selectors.some((selector) => Boolean(document.querySelector(selector)));
      })
      .catch(() => false);
  }

  private async captureResponse(response: Response, snapshots: ResponseSnapshot[]) {
    const url = response.url();
    const contentType = response.headers()["content-type"] ?? "";
    const status = response.status();

    if (!isInterestingResponse(url, contentType) || status < 200 || status >= 300) {
      return;
    }

    try {
      const payload = (await response.json()) as unknown;
      snapshots.push({
        url,
        contentType,
        status,
        payload
      });
    } catch {
      return;
    }
  }

  private async dismissTransientPrompts(page: Page) {
    const buttonLabels = ["稍后再说", "知道了", "我知道了", "关闭"];

    for (const label of buttonLabels) {
      await page
        .getByRole("button", {
          name: label
        })
        .first()
        .click({ timeout: 500 })
        .catch(() => undefined);
    }
  }

  private async scrollCollectionPage(page: Page, responseSnapshots: ResponseSnapshot[]) {
    let previousProgressSignature = "";
    let stagnantRounds = 0;

    for (let attempt = 0; attempt < 40; attempt += 1) {
      await this.scrollCollectionViewport(page);
      await page.waitForTimeout(1_800);
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);

      const currentCount = await page.locator("a[href*='/video/']").count().catch(() => 0);
      const progress = this.getResponsePageProgress(responseSnapshots);
      const progressSignature = [
        currentCount,
        progress.responseCount,
        progress.cursor ?? "none",
        progress.hasMore === null ? "unknown" : progress.hasMore ? "more" : "done"
      ].join(":");

      stagnantRounds =
        progressSignature === previousProgressSignature ? stagnantRounds + 1 : 0;
      previousProgressSignature = progressSignature;

      if (progress.hasMore === false && stagnantRounds >= 1) {
        break;
      }

      if (stagnantRounds >= 5 && (currentCount > 0 || progress.responseCount > 0)) {
        break;
      }
    }
  }

  private async scrollCollectionViewport(page: Page) {
    await page.evaluate(() => {
      const scrollables = Array.from(document.querySelectorAll<HTMLElement>("*"))
        .filter((element) => {
          const style = window.getComputedStyle(element);

          return (
            /(auto|scroll)/.test(style.overflowY) &&
            element.scrollHeight > element.clientHeight + 120
          );
        })
        .sort((left, right) => right.scrollHeight - left.scrollHeight);
      const primaryTarget = scrollables[0] ?? document.scrollingElement ?? document.documentElement;

      if (primaryTarget instanceof HTMLElement) {
        primaryTarget.scrollTo({
          top: primaryTarget.scrollHeight,
          behavior: "smooth"
        });
      }

      window.scrollTo({
        top: document.body.scrollHeight,
        behavior: "smooth"
      });
    });
  }

  private getResponsePageProgress(responseSnapshots: ResponseSnapshot[]) {
    const relevantSnapshots = this.getPaginatedResponseSnapshots(responseSnapshots);
    const latestSnapshot = relevantSnapshots.at(-1);

    if (!latestSnapshot || !isJsonRecord(latestSnapshot.payload)) {
      return {
        responseCount: relevantSnapshots.length,
        cursor: null,
        hasMore: null as boolean | null
      };
    }

    return {
      responseCount: relevantSnapshots.length,
      cursor:
        normalizeCursorValue(latestSnapshot.payload.cursor) ??
        normalizeCursorValue(latestSnapshot.payload.max_cursor),
      hasMore: this.readHasMoreFlag(latestSnapshot.payload.has_more)
    };
  }

  private getPaginatedResponseSnapshots(responseSnapshots: ResponseSnapshot[]) {
    const favoriteSnapshots = responseSnapshots.filter((snapshot) =>
      getResponsePathname(snapshot.url).includes("/aweme/v1/web/aweme/favorite/")
    );
    const collectionSnapshots = responseSnapshots.filter((snapshot) =>
      getResponsePathname(snapshot.url).includes("/aweme/v1/web/aweme/listcollection/")
    );

    return collectionSnapshots.length >= favoriteSnapshots.length
      ? collectionSnapshots
      : favoriteSnapshots;
  }

  private async extractCandidateItems(
    page: Page,
    responseSnapshots: ResponseSnapshot[],
    syncDate: string,
    debugDir: string
  ): Promise<DouyinFavoriteSyncResult> {
    const fallbackYear = Number(syncDate.slice(0, 4)) || new Date().getFullYear();
    const responseItems = this.extractItemsFromResponseSnapshots(responseSnapshots, fallbackYear);
    const responseItemIds = new Set(responseItems.map((item) => item.platformVideoId));
    const hydrationScripts = await this.readHydrationScripts(page);
    const hydrationItems = hydrationScripts
      .flatMap((script) => this.extractItemsFromHydrationScript(script, fallbackYear))
      .filter(
        (item) => responseItemIds.size === 0 || responseItemIds.has(item.platformVideoId)
      );
    const domSnapshots = await this.extractDomSnapshots(page);
    const domItems = domSnapshots
      .map((item) => this.toDomFavoriteItem(item, fallbackYear))
      .filter(
        (item) => responseItemIds.size === 0 || responseItemIds.has(item.platformVideoId)
      );
    const domFolderNames = await this.extractFolderNamesFromFolderTab(page);
    const mergedItems = this.mergeFavoriteItems([...responseItems, ...hydrationItems, ...domItems]);
    const folderNames = uniqueStrings([
      ...domFolderNames,
      ...mergedItems.map((item) => item.folderName ?? "")
    ]);
    let filteredResult: {
      items: DouyinFavoriteItem[];
      warningMessage?: string;
    };

    try {
      filteredResult = this.filterBySyncDateStrict(syncDate, mergedItems);
    } catch (error) {
      await this.persistDebugArtifacts(debugDir, page, responseSnapshots, hydrationScripts, {
        items: mergedItems,
        filteredItems: [],
        folderNames,
        errorMessage: error instanceof Error ? error.message : "unknown_filter_error"
      });
      throw error;
    }

    await this.persistDebugArtifacts(debugDir, page, responseSnapshots, hydrationScripts, {
      items: mergedItems,
      filteredItems: filteredResult.items,
      folderNames,
      warningMessage: filteredResult.warningMessage
    });

    if (mergedItems.length === 0) {
      return {
        items: [],
        folderNames,
        debugDir
      };
    }

    return {
      items: filteredResult.items,
      folderNames,
      warningMessage: filteredResult.warningMessage,
      debugDir
    };
  }

  private async extractFolderNamesFromPage(page: Page) {
    const folderNames = await page.evaluate(() => {
      const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
      const reserved = new Set([
        "",
        "全部",
        "收藏夹",
        "稍后再看",
        "我的预约",
        "批量管理",
        "视频",
        "音乐",
        "合集",
        "短剧",
        "搜索",
        "作品",
        "收藏",
        "推荐",
        "喜欢",
        "观看历史"
      ]);
      const searchAnchors = Array.from(document.querySelectorAll<HTMLElement>("input, textarea, div, span, p"))
        .filter((element) => {
          const placeholder =
            element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
              ? element.placeholder
              : "";
          const text = `${placeholder} ${element.textContent ?? ""}`;
          return /搜索你收藏的作品/.test(text);
        })
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0);
      const searchRect = searchAnchors[0] ?? null;
      const textElements = Array.from(document.querySelectorAll<HTMLElement>("button, a, span, div, p"))
        .map((element) => ({
          text: normalize(element.textContent ?? ""),
          rect: element.getBoundingClientRect()
        }))
        .filter(({ text, rect }) => {
          if (!text || reserved.has(text)) {
            return false;
          }

          if (text.length > 18 || /^\d+$/.test(text) || /[。！？]/.test(text)) {
            return false;
          }

          if (searchRect) {
            return (
              rect.width > 0 &&
              rect.height > 0 &&
              rect.bottom <= searchRect.top + 16 &&
              rect.top >= searchRect.top - 260 &&
              rect.left >= searchRect.left - 40 &&
              rect.right <= searchRect.right + 40
            );
          }

          return rect.width > 0 && rect.height > 0 && rect.top >= 180 && rect.top <= 520;
        });

      return Array.from(new Set(textElements.map(({ text }) => text)));
    });

    return folderNames
      .map((folderName) => normalizeFolderName(folderName))
      .filter(Boolean);
  }

  private async extractFolderNamesFromFolderTab(page: Page) {
    const folderTabSelectors = [
      "#semiTabfavorite_folder",
      "[role='tab'][data-tabkey='semiTabfavorite_folder']",
      "[role='tab'][aria-controls='semiTabPanelfavorite_folder']"
    ];

    for (const selector of folderTabSelectors) {
      const folderTab = page.locator(selector).first();
      const count = await folderTab.count().catch(() => 0);

      if (count === 0) {
        continue;
      }

      const isSelected = await folderTab
        .getAttribute("aria-selected")
        .then((value) => value === "true")
        .catch(() => false);

      if (!isSelected) {
        await folderTab.click({ timeout: 5_000 }).catch(() => undefined);
        await page.waitForTimeout(1_000);
      }

      break;
    }

    await page
      .waitForFunction(() => {
        const normalize = (value: string) => value.replace(/\s+/g, " ").trim();

        return Array.from(
          document.querySelectorAll<HTMLElement>("div, a, button, span, p, li, section, article")
        ).some((element) => {
          const text = normalize(element.textContent ?? "");
          const rect = element.getBoundingClientRect();

          return (
            rect.width >= 160 &&
            rect.height >= 40 &&
            rect.top >= 250 &&
            rect.left >= 180 &&
            text.length <= 24 &&
            /共\s*\d+\s*作品/.test(text)
          );
        });
      }, { timeout: 5_000 })
      .catch(() => undefined);

    const folderCardTexts = await page.evaluate(() => {
      const normalize = (value: string) => value.replace(/\s+/g, " ").trim();

      return Array.from(
        document.querySelectorAll<HTMLElement>("div, a, button, span, p, li, section, article")
      )
        .map((element) => ({
          text: normalize(element.textContent ?? ""),
          rect: element.getBoundingClientRect()
        }))
        .filter(
          ({ text, rect }) =>
            rect.width >= 160 &&
            rect.height >= 40 &&
            rect.top >= 250 &&
            rect.left >= 180 &&
            text.length <= 24 &&
            /共\s*\d+\s*作品/.test(text)
        )
        .map(({ text }) => text);
    });

    return uniqueStrings(
      folderCardTexts.map((text) => parseDouyinFolderNameFromCardText(text)).filter(Boolean)
    );
  }

  private readHasMoreFlag(value: unknown) {
    if (typeof value === "boolean") {
      return value;
    }

    if (typeof value === "number") {
      return value !== 0;
    }

    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      return normalized !== "" && normalized !== "0" && normalized !== "false";
    }

    return null;
  }

  private extractItemsFromResponseSnapshots(
    responseSnapshots: ResponseSnapshot[],
    fallbackYear: number
  ) {
    const items = responseSnapshots.flatMap((snapshot) =>
      this.extractItemsFromResponseSnapshot(snapshot, fallbackYear)
    );

    return this.mergeFavoriteItems(items);
  }

  private extractItemsFromDirectVideoResponseSnapshots(
    responseSnapshots: ResponseSnapshot[],
    fallbackYear: number,
    targetVideoId: string | null
  ) {
    const items = responseSnapshots
      .filter((snapshot) =>
        getResponsePathname(snapshot.url).includes("/aweme/v1/web/aweme/detail/")
      )
      .filter((snapshot) => {
        if (!targetVideoId) {
          return true;
        }

        return snapshot.url.includes(`aweme_id=${targetVideoId}`);
      })
      .flatMap((snapshot) => {
        if (!isJsonRecord(snapshot.payload)) {
          return [];
        }

        const detailPayload = isJsonRecord(snapshot.payload.aweme_detail)
          ? snapshot.payload.aweme_detail
          : snapshot.payload;

        return this.extractItemsFromUnknown(detailPayload, "response", fallbackYear);
      });

    return this.mergeFavoriteItems(items);
  }

  private extractItemsFromResponseSnapshot(
    snapshot: ResponseSnapshot,
    fallbackYear: number
  ): DouyinFavoriteItem[] {
    if (!isFavoriteListResponseUrl(snapshot.url)) {
      return [];
    }

    return this.extractAwemeRecordsFromPayload(snapshot.payload)
      .map((record) => this.toFavoriteItemFromRecord(record, "response", fallbackYear))
      .filter((item): item is DouyinFavoriteItem => item !== null);
  }

  private extractAwemeRecordsFromPayload(payload: unknown) {
    if (!isJsonRecord(payload)) {
      return [];
    }

    const awemeList = payload.aweme_list;

    if (!Array.isArray(awemeList)) {
      return this.isLikelyFavoriteRecord(payload) ? [payload] : [];
    }

    return awemeList.filter(
      (record): record is JsonRecord =>
        isJsonRecord(record) && this.isLikelyFavoriteRecord(record)
    );
  }

  private isLikelyFavoriteRecord(record: JsonRecord) {
    const hasVideoId = Boolean(
      firstTextCandidate(
        record.aweme_id,
        record.awemeId,
        record.group_id,
        record.groupId,
        record.item_id,
        record.itemId
      )
    );

    if (!hasVideoId || record.is_ads === true) {
      return false;
    }

    const title = firstTextCandidate(
      record.desc,
      record.title,
      record.name,
      record.share_title,
      record.summary,
      ...TITLE_PATHS.map((pathTokens) => readPath(record, pathTokens))
    );
    const authorName = firstTextCandidate(
      record.author_name,
      record.authorName,
      record.nickname,
      ...AUTHOR_PATHS.map((pathTokens) => readPath(record, pathTokens))
    );
    const shareUrl = firstTextCandidate(
      record.share_url,
      record.shareUrl,
      ...URL_PATHS.map((pathTokens) => readPath(record, pathTokens))
    );
    const dataSourceUrl = normalizeText(
      typeof readPath(record, ["component_control", "data_source_url"]) === "string"
        ? (readPath(record, ["component_control", "data_source_url"]) as string)
        : ""
    );
    const hasFavoriteEvidence =
      record.collect_stat === 1 ||
      record.is_collects_selected === 1 ||
      typeof record.life_video_collect_info === "string" ||
      typeof record.life_video_favorite_info === "string" ||
      dataSourceUrl === "/aweme/v1/web/aweme/listcollection/" ||
      dataSourceUrl === "/aweme/v1/web/aweme/favorite/";

    return hasFavoriteEvidence && Boolean(title || authorName || shareUrl);
  }

  private async readHydrationScripts(page: Page): Promise<HydrationScriptSnapshot[]> {
    return page.evaluate(() => {
      return Array.from(document.querySelectorAll("script"))
        .map((script) => ({
          id: script.id || null,
          type: script.getAttribute("type"),
          text: script.textContent ?? ""
        }))
        .filter((script) => {
          const sample = `${script.id ?? ""} ${script.type ?? ""} ${script.text.slice(0, 120)}`;

          return (
            script.text.length > 10 &&
            (script.type === "application/json" ||
              /REHYDRATION|SIGI|__NEXT_DATA__|INITIAL|ROUTER_DATA/i.test(sample))
          );
        })
        .map((script) => ({
          ...script,
          text: script.text.slice(0, 300_000)
        }));
    });
  }

  private extractItemsFromHydrationScript(
    script: HydrationScriptSnapshot,
    fallbackYear: number
  ): DouyinFavoriteItem[] {
    const blobs = this.parseJsonBlobs(script.text);

    return blobs.flatMap((blob) => this.extractItemsFromUnknown(blob, "hydration", fallbackYear));
  }

  private parseJsonBlobs(text: string) {
    const trimmed = text.trim();
    const values: unknown[] = [];

    if (!trimmed) {
      return values;
    }

    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        values.push(JSON.parse(trimmed) as unknown);
      } catch {
        return values;
      }

      return values;
    }

    const assignmentPatterns = [
      /(?:window\.)?SIGI_STATE\s*=\s*(\{[\s\S]*\})\s*;?/,
      /(?:window\.)?__UNIVERSAL_DATA_FOR_REHYDRATION__\s*=\s*(\{[\s\S]*\})\s*;?/,
      /(?:window\.)?__NEXT_DATA__\s*=\s*(\{[\s\S]*\})\s*;?/
    ];

    for (const pattern of assignmentPatterns) {
      const matched = trimmed.match(pattern);

      if (!matched?.[1]) {
        continue;
      }

      try {
        values.push(JSON.parse(matched[1]) as unknown);
      } catch {
        continue;
      }
    }

    return values;
  }

  private async extractDomSnapshots(page: Page): Promise<DomFavoriteSnapshot[]> {
    return page.evaluate(() => {
      const cleanLine = (value: string) => value.replace(/\s+/g, " ").trim();
      const normalizeTitleLine = (value: string) => {
        const cleaned = cleanLine(value);
        const matched = cleaned.match(/^(\d+(?:\.\d+)?[万wW]?)(?=[A-Za-z\u4e00-\u9fa5#])/);

        if (!matched?.[1]) {
          return cleaned;
        }

        const numericToken = matched[1].replace(/[万wW]/g, "");

        if (/^\d{4}$/.test(numericToken)) {
          const maybeYear = Number(numericToken);

          if (maybeYear >= 2000 && maybeYear <= 2099) {
            return cleaned;
          }
        }

        return cleaned.slice(matched[1].length).trim();
      };
      const titlePatternsToIgnore = [
        /^(\d+[:：]\d+|\d+\.\d+万|收藏|点赞|评论|分享)$/,
        /^(抖音|主页|关注|作品)$/
      ];

      const byId = new Map<string, DomFavoriteSnapshot>();
      const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href*='/video/']"));

      for (const anchor of anchors) {
        const href = anchor.getAttribute("href");
        if (!href) {
          continue;
        }

        const resolved = new URL(href, window.location.origin);
        const source = resolved.searchParams.get("source");
        if (source && /baiduspider/i.test(source)) {
          continue;
        }

        const match = resolved.pathname.match(/\/video\/([^/?]+)/);
        if (!match) {
          continue;
        }

        const container =
          anchor.closest("article, li, section, [data-e2e], [class*='item'], [class*='card']") ??
          anchor.parentElement ??
          anchor;
        const mediaSources = Array.from(
          container.querySelectorAll<HTMLVideoElement>("video")
        )
          .flatMap((video) => {
            const sources = [cleanLine(video.currentSrc || video.src || "")];

            for (const source of Array.from(video.querySelectorAll("source"))) {
              sources.push(cleanLine(source.getAttribute("src") ?? ""));
            }

            return sources;
          })
          .filter(Boolean);
        const rawLines = (container.textContent ?? "")
          .split(/\n+/)
          .map(cleanLine)
          .filter(Boolean);
        const uniqueLines = Array.from(new Set(rawLines));
        const joinedText = uniqueLines.join(" ");

        if (joinedText.length > 400) {
          continue;
        }

        const title =
          normalizeTitleLine(anchor.getAttribute("title") ?? "") ||
          normalizeTitleLine(anchor.getAttribute("aria-label") ?? "") ||
          normalizeTitleLine(
            uniqueLines.find(
              (line) =>
                normalizeTitleLine(line).length >= 6 &&
                !titlePatternsToIgnore.some((pattern) => pattern.test(line))
            ) ?? ""
          ) ||
          `抖音收藏视频 ${match[1].slice(-6)}`;

        const authorName =
          uniqueLines.find((line) => line.startsWith("@"))?.replace(/^@/, "") ||
          uniqueLines
            .find((line) => /^(作者|发布者)[:：]/.test(line))
            ?.replace(/^(作者|发布者)[:：]/, "")
            .trim() ||
          "抖音作者";

        const excerpt = uniqueLines.slice(0, 5).join(" / ");

        if (!byId.has(match[1])) {
          byId.set(match[1], {
            platformVideoId: match[1],
            title,
            authorName,
            videoUrl: resolved.toString(),
            mediaUrlCandidates: mediaSources,
            excerpt,
            contextTexts: uniqueLines
          });
        }
      }

      return Array.from(byId.values());
    });
  }

  private toDomFavoriteItem(item: DomFavoriteSnapshot, fallbackYear: number): DouyinFavoriteItem {
    const favoriteParts = this.extractDateFromContextTexts(item.contextTexts, fallbackYear);
    const contextTranscript = item.contextTexts.slice(0, 12).join(" ");

    return {
      platformVideoId: item.platformVideoId,
      title: item.title,
      authorName: item.authorName,
      videoUrl: item.videoUrl,
      mediaUrlCandidates: item.mediaUrlCandidates,
      excerpt: item.excerpt || item.title,
      folderName: null,
      favoriteDate: favoriteParts?.date ?? null,
      favoriteTime: favoriteParts?.time ?? null,
      source: "dom",
      transcriptCandidates: contextTranscript
        ? [
            {
              source: "subtitle_dom",
              text: contextTranscript
            }
          ]
        : [],
      chapterCandidates: []
    };
  }

  private extractDateFromContextTexts(lines: string[], fallbackYear: number) {
    for (const line of lines) {
      if (!/收藏|加入/.test(line)) {
        continue;
      }

      const parts = parseDateParts(line, fallbackYear);
      if (parts) {
        return parts;
      }
    }

    return null;
  }

  private extractItemsFromUnknown(
    value: unknown,
    source: FavoriteItemSource,
    fallbackYear: number
  ): DouyinFavoriteItem[] {
    const queue: unknown[] = [value];
    const seen = new Set<object>();
    const items: DouyinFavoriteItem[] = [];

    while (queue.length > 0) {
      const current = queue.pop();

      if (Array.isArray(current)) {
        queue.push(...current);
        continue;
      }

      if (!isJsonRecord(current)) {
        continue;
      }

      if (seen.has(current)) {
        continue;
      }

      seen.add(current);

      const candidate = this.toFavoriteItemFromRecord(current, source, fallbackYear);
      if (candidate) {
        items.push(candidate);
      }

      for (const nested of Object.values(current)) {
        if (nested && typeof nested === "object") {
          queue.push(nested);
        }
      }
    }

    return this.mergeFavoriteItems(items);
  }

  private toFavoriteItemFromRecord(
    record: JsonRecord,
    source: FavoriteItemSource,
    fallbackYear: number
  ): DouyinFavoriteItem | null {
    const embeddedRecords = [
      tryParseJsonRecord(record.life_video_collect_info),
      tryParseJsonRecord(record.life_video_favorite_info)
    ].filter((item): item is JsonRecord => item !== null);
    const directVideoId = firstTextCandidate(
      record.aweme_id,
      record.awemeId,
      record.group_id,
      record.groupId,
      record.item_id,
      record.itemId
    );
    const urlCandidate = firstTextCandidate(
      record.share_url,
      record.shareUrl,
      ...URL_PATHS.map((pathTokens) => readPath(record, pathTokens))
    );
    const videoId = directVideoId || extractVideoIdFromUrl(urlCandidate);

    if (!videoId) {
      return null;
    }

    const title = firstTextCandidate(
      record.desc,
      record.title,
      record.name,
      record.share_title,
      record.summary,
      ...TITLE_PATHS.map((pathTokens) => readPath(record, pathTokens))
    );
    const authorName = firstTextCandidate(
      record.author_name,
      record.authorName,
      record.nickname,
      ...AUTHOR_PATHS.map((pathTokens) => readPath(record, pathTokens))
    );
    const folderName = normalizeFolderName(
      firstTextCandidate(
        record.collects_name,
        record.collectsName,
        record.folder_name,
        record.folderName,
        record.collection_name,
        record.collectionName,
        ...FOLDER_PATHS.map((pathTokens) => readPath(record, pathTokens))
      )
    );
    const mediaUrlCandidates = this.extractMediaUrlCandidates(record);
    const excerpt = firstTextCandidate(
      record.desc,
      record.summary,
      record.text,
      record.title,
      title
    );
    const normalizedTitle = normalizeTitleCandidate(title) || normalizeTitleCandidate(excerpt);
    const favoriteParts =
      this.extractStrongFavoriteDate(record, fallbackYear) ??
      embeddedRecords
        .map((item) => this.extractStrongFavoriteDate(item, fallbackYear))
        .find((item) => item !== null) ??
      this.extractDateFromContextTexts(
        [
          firstTextCandidate(
            record.time_text,
            record.collect_text,
            record.favorite_time_text,
            record.favorite_label,
            record.collect_label
          )
        ],
        fallbackYear
      );
    const transcriptCandidates = this.extractTranscriptCandidates(record);
    const chapterCandidates = this.extractChapterCandidates(record);

    if (!title && !excerpt && !authorName && !urlCandidate) {
      return null;
    }

    return {
      platformVideoId: videoId,
      title: normalizedTitle || `抖音收藏视频 ${videoId.slice(-6)}`,
      authorName: authorName || "抖音作者",
      videoUrl: normalizeVideoUrl(urlCandidate, videoId),
      mediaUrlCandidates,
      excerpt: excerpt || title || `抖音收藏视频 ${videoId.slice(-6)}`,
      folderName: folderName || null,
      favoriteDate: favoriteParts?.date ?? null,
      favoriteTime: favoriteParts?.time ?? null,
      source,
      transcriptCandidates,
      chapterCandidates
    };
  }

  private extractTranscriptCandidates(record: JsonRecord): FavoriteTranscriptCandidate[] {
    const candidates: FavoriteTranscriptCandidate[] = [];
    const directDescription = firstTextCandidate(record.desc, record.text, record.summary);

    if (directDescription) {
      candidates.push({
        source: "description",
        text: directDescription
      });
    }

    for (const candidatePath of TRANSCRIPT_ARRAY_PATHS) {
      const value = readPath(record, candidatePath.path);
      const fragments = collectTextFragments(value);

      if (fragments.length > 0) {
        candidates.push({
          source: candidatePath.source,
          text: fragments.join(" ")
        });
      }
    }

    for (const candidatePath of TRANSCRIPT_STRING_PATHS) {
      const value = readPath(record, candidatePath.path);
      const text = normalizeText(typeof value === "string" ? value : "");

      if (text) {
        candidates.push({
          source: candidatePath.source,
          text
        });
      }
    }

    return this.deduplicateTranscriptCandidates(candidates);
  }

  private extractMediaUrlCandidates(record: JsonRecord) {
    const candidates: string[] = [];

    for (const pathTokens of MEDIA_URL_PATHS) {
      collectUrlFragments(readPath(record, pathTokens), candidates);
    }

    collectUrlFragments(record.play_url, candidates);
    collectUrlFragments(record.playUrl, candidates);
    collectUrlFragments(record.download_url, candidates);
    collectUrlFragments(record.downloadUrl, candidates);

    const uniqueCandidates = new Set<string>();

    for (const candidate of candidates) {
      const normalized = normalizeText(candidate);

      if (!normalized) {
        continue;
      }

      uniqueCandidates.add(normalized);
    }

    return Array.from(uniqueCandidates);
  }

  private deduplicateTranscriptCandidates(candidates: FavoriteTranscriptCandidate[]) {
    const byKey = new Map<string, FavoriteTranscriptCandidate>();

    for (const candidate of candidates) {
      const text = normalizeText(candidate.text);

      if (!text) {
        continue;
      }

      const key = `${candidate.source}:${text}`;

      if (!byKey.has(key)) {
        byKey.set(key, {
          source: candidate.source,
          text
        });
      }
    }

    return Array.from(byKey.values());
  }

  private extractChapterCandidates(record: JsonRecord): FavoriteChapterCandidate[] {
    const rawCandidates = [
      readPath(record, ["recommend_chapter_info", "recommend_chapter_list"]),
      readPath(record, ["chapter_list"]),
      readPath(record, ["chapter_info", "chapter_list"])
    ];
    const candidates: FavoriteChapterCandidate[] = [];

    for (const rawCandidate of rawCandidates) {
      if (!Array.isArray(rawCandidate)) {
        continue;
      }

      for (const item of rawCandidate) {
        if (!isJsonRecord(item)) {
          continue;
        }

        const title = normalizeText(
          firstTextCandidate(item.title, item.desc, item.name, item.chapter_name)
        );
        const description = normalizeText(
          firstTextCandidate(item.detail, item.summary, item.desc_detail, item.sub_title)
        );
        const timestampMs = Math.max(
          0,
          Number(item.timestamp ?? item.timestamp_ms ?? item.start_time ?? 0)
        );

        if (!title || !Number.isFinite(timestampMs)) {
          continue;
        }

        candidates.push({
          title,
          description,
          timestampMs
        });
      }
    }

    return candidates
      .sort((left, right) => left.timestampMs - right.timestampMs)
      .slice(0, 8);
  }

  private extractStrongFavoriteDate(record: JsonRecord, fallbackYear: number) {
    for (const key of STRONG_DATE_KEYS) {
      const parsed = parseDateParts(record[key], fallbackYear);
      if (parsed) {
        return parsed;
      }
    }

    for (const pathTokens of STRONG_DATE_PATHS) {
      const parsed = parseDateParts(readPath(record, pathTokens), fallbackYear);
      if (parsed) {
        return parsed;
      }
    }

    return null;
  }

  private mergeFavoriteItems(items: DouyinFavoriteItem[]) {
    const byId = new Map<string, DouyinFavoriteItem>();

    for (const item of items) {
      const existing = byId.get(item.platformVideoId);

      if (!existing) {
        byId.set(item.platformVideoId, item);
        continue;
      }

      const existingPriority = SOURCE_PRIORITY[existing.source];
      const incomingPriority = SOURCE_PRIORITY[item.source];
      const existingTitle = normalizeTitleCandidate(existing.title) || existing.title;
      const incomingTitle = normalizeTitleCandidate(item.title) || item.title;
      const existingTitleQuality = titleQuality(existingTitle);
      const incomingTitleQuality = titleQuality(incomingTitle);
      const preferredTitle =
        incomingTitleQuality > existingTitleQuality
          ? incomingTitle || existingTitle
          : incomingTitleQuality < existingTitleQuality
            ? existingTitle || incomingTitle
            : incomingPriority >= existingPriority
              ? incomingTitle || existingTitle
              : existingTitle || incomingTitle;

      byId.set(item.platformVideoId, {
        platformVideoId: item.platformVideoId,
        title: preferredTitle,
        authorName:
          incomingPriority >= existingPriority
            ? item.authorName || existing.authorName
            : existing.authorName || item.authorName,
        videoUrl:
          incomingPriority >= existingPriority
            ? item.videoUrl || existing.videoUrl
            : existing.videoUrl || item.videoUrl,
        excerpt:
          incomingPriority >= existingPriority
            ? item.excerpt || existing.excerpt
            : existing.excerpt || item.excerpt,
        mediaUrlCandidates: Array.from(
          new Set([...existing.mediaUrlCandidates, ...item.mediaUrlCandidates])
        ),
        folderName: existing.folderName ?? item.folderName,
        favoriteDate: existing.favoriteDate ?? item.favoriteDate,
        favoriteTime: existing.favoriteTime ?? item.favoriteTime,
        source: incomingPriority >= existingPriority ? item.source : existing.source,
        transcriptCandidates: this.deduplicateTranscriptCandidates([
          ...existing.transcriptCandidates,
          ...item.transcriptCandidates
        ]),
        chapterCandidates:
          incomingPriority >= existingPriority
            ? item.chapterCandidates.length > 0
              ? item.chapterCandidates
              : existing.chapterCandidates
            : existing.chapterCandidates.length > 0
              ? existing.chapterCandidates
              : item.chapterCandidates
      });
    }

    return Array.from(byId.values());
  }

  private isReliableFavoriteDate(item: DouyinFavoriteItem) {
    if (!item.favoriteDate) {
      return false;
    }

    if (item.source !== "dom") {
      return item.favoriteTime !== null;
    }

    if (item.title.length > 80 || item.excerpt.length > 160) {
      return false;
    }

    return !/baiduspider/i.test(item.videoUrl);
  }

  private filterBySyncDate(syncDate: string, items: DouyinFavoriteItem[]) {
    const normalizedSyncDate = normalizeCalendarDate(syncDate) || syncDate;
    const itemsWithDate = items.filter((item) => this.isReliableFavoriteDate(item));

    if (items.length === 0) {
      return {
        items,
        warningMessage: undefined
      };
    }

    if (itemsWithDate.length === 0) {
      return {
        items,
        warningMessage:
          "当前真实收藏页未返回逐条可靠收藏日期，已按当前页可见结果同步，并使用所选日期归档。"
      };
    }

    const matchedItems = itemsWithDate.filter((item) =>
      isSameCalendarDate(item.favoriteDate, normalizedSyncDate)
    );
    if (matchedItems.length === 0) {
      return {
        items,
        warningMessage: `已解析到 ${itemsWithDate.length} 条带日期的候选记录，但没有命中 ${syncDate}，当前先按页面可见结果同步。`
      };
    }

    if (matchedItems.length === 0) {
      throw new Error(`已解析到带日期的收藏记录，但没有命中 ${syncDate}。`);
    }

    return {
      items: matchedItems,
      warningMessage:
        matchedItems.length < items.length
          ? `已从 ${items.length} 条候选记录中筛出 ${matchedItems.length} 条匹配 ${syncDate} 的收藏。`
          : undefined
    };
  }

  private filterBySyncDateStrict(syncDate: string, items: DouyinFavoriteItem[]) {
    return this.filterBySyncDate(syncDate, items);
  }

  private async persistDebugArtifacts(
    debugDir: string,
    page: Page,
    responseSnapshots: ResponseSnapshot[],
    hydrationScripts: HydrationScriptSnapshot[],
    summary: {
      items: DouyinFavoriteItem[];
      filteredItems: DouyinFavoriteItem[];
      folderNames: string[];
      warningMessage?: string;
      errorMessage?: string;
    }
  ) {
    const responseSummary = responseSnapshots.map((snapshot) => ({
      url: snapshot.url,
      status: snapshot.status,
      contentType: snapshot.contentType
    }));
    const hydrationSummary = hydrationScripts.map((script) => ({
      id: script.id,
      type: script.type,
      textLength: script.text.length
    }));

    await Promise.all([
      page
        .content()
        .then((html) => fs.writeFile(path.join(debugDir, "page.html"), html, "utf8"))
        .catch(() => undefined),
      page
        .screenshot({
          path: path.join(debugDir, "page.png"),
          fullPage: true
        })
        .catch(() => undefined),
      fs.writeFile(
        path.join(debugDir, "responses.json"),
        JSON.stringify(responseSummary, null, 2),
        "utf8"
      ),
      fs.writeFile(
        path.join(debugDir, "interesting-responses.json"),
        JSON.stringify(responseSnapshots, null, 2),
        "utf8"
      ),
      fs.writeFile(
        path.join(debugDir, "hydration-scripts.json"),
        JSON.stringify(hydrationSummary, null, 2),
        "utf8"
      ),
      fs.writeFile(
        path.join(debugDir, "extracted-items.json"),
        JSON.stringify(summary, null, 2),
        "utf8"
      )
    ]);
  }
}
