const RESERVED_FOLDER_LABELS = new Set([
  "",
  "\u5168\u90e8",
  "\u6536\u85cf\u5939",
  "\u7a0d\u540e\u518d\u770b",
  "\u6211\u7684\u9884\u7ea6",
  "\u6279\u91cf\u7ba1\u7406",
  "\u89c6\u9891",
  "\u97f3\u4e50",
  "\u5408\u96c6",
  "\u77ed\u5267",
  "\u641c\u7d22",
  "\u4f5c\u54c1",
  "\u6536\u85cf",
  "\u63a8\u8350",
  "\u559c\u6b22",
  "\u89c2\u770b\u5386\u53f2",
  "AI \u7b14\u8bb0",
  "\u65b0\u5efa\u6536\u85cf\u5939",
  "\u5f00\u542f\u8bfb\u5c4f\u6807\u7b7e",
  "\u5173\u95ed\u8bfb\u5c4f\u6807\u7b7e",
  "\u4fdd\u5b58\u767b\u5f55\u4fe1\u606f"
]);

const FOLDER_CARD_TEXT_PATTERN = /^(?<name>.+?)\s*\u5171\s*(?<count>\d+)\s*\u4f5c\u54c1$/;
const METRIC_ONLY_PATTERN = /^\d+(?:\.\d+)?(?:\u4e07|w)?$/i;
const RESERVED_PREFIX_PATTERN =
  /^(?:\u5f00\u542f|\u5173\u95ed|\u6253\u5f00|\u70b9\u51fb|\u626b\u7801|\u4fdd\u5b58|\u767b\u5f55|\u8bf7)/;
const RESERVED_FRAGMENT_PATTERN =
  /(?:\u8bfb\u5c4f|\u4fdd\u5b58\u767b\u5f55|\u641c\u7d22\u4f60\u6536\u85cf\u7684\u4f5c\u54c1|\u6b63\u5728\u76f4\u64ad|https?:\/\/|[#@])/i;
const RESERVED_SUFFIX_PATTERN = /(?:\u6765\u770b|\u770b\u770b|\u4f5c\u54c1|\u89c6\u9891)$/;

function normalizeText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

export function normalizeDouyinFolderName(value: string | null | undefined) {
  const normalized = normalizeText(value);

  if (
    !normalized ||
    normalized.length > 24 ||
    RESERVED_FOLDER_LABELS.has(normalized) ||
    METRIC_ONLY_PATTERN.test(normalized) ||
    RESERVED_PREFIX_PATTERN.test(normalized) ||
    RESERVED_FRAGMENT_PATTERN.test(normalized) ||
    RESERVED_SUFFIX_PATTERN.test(normalized)
  ) {
    return "";
  }

  return normalized;
}

export function parseDouyinFolderNameFromCardText(value: string | null | undefined) {
  const normalized = normalizeText(value);
  const matched = normalized.match(FOLDER_CARD_TEXT_PATTERN);

  if (!matched?.groups?.name) {
    return "";
  }

  return normalizeDouyinFolderName(matched.groups.name);
}
