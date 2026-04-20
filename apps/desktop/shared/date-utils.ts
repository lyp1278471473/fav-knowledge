function padDatePart(value: number) {
  return String(value).padStart(2, "0");
}

function shiftDate(referenceDate: Date, offsetDays: number) {
  const shifted = new Date(referenceDate);
  shifted.setHours(12, 0, 0, 0);
  shifted.setDate(shifted.getDate() + offsetDays);
  return {
    year: shifted.getFullYear(),
    month: shifted.getMonth() + 1,
    day: shifted.getDate()
  };
}

function isValidDateParts(year: number, month: number, day: number) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const candidate = new Date(year, month - 1, day);
  return (
    candidate.getFullYear() === year &&
    candidate.getMonth() === month - 1 &&
    candidate.getDate() === day
  );
}

function extractDateParts(value: string | null | undefined, referenceDate: Date) {
  const trimmed = value?.trim();

  if (!trimmed) {
    return null;
  }

  const relativeToken = trimmed.match(/今天|昨天|昨日|前天|刚刚/)?.[0];

  if (relativeToken) {
    if (relativeToken === "今天" || relativeToken === "刚刚") {
      return shiftDate(referenceDate, 0);
    }

    if (relativeToken === "昨天" || relativeToken === "昨日") {
      return shiftDate(referenceDate, -1);
    }

    if (relativeToken === "前天") {
      return shiftDate(referenceDate, -2);
    }
  }

  const directMatch = trimmed.match(
    /^(?<year>\d{4})[-/.年](?<month>\d{1,2})[-/.月](?<day>\d{1,2})(?:日)?(?:[T\s].*)?$/
  );

  if (directMatch?.groups) {
    const year = Number(directMatch.groups.year);
    const month = Number(directMatch.groups.month);
    const day = Number(directMatch.groups.day);

    return isValidDateParts(year, month, day) ? { year, month, day } : null;
  }

  if (/^\d{10,13}$/.test(trimmed)) {
    const numericValue = Number(trimmed);
    const timestamp = trimmed.length === 13 ? numericValue : numericValue * 1_000;

    if (Number.isFinite(timestamp)) {
      const parsed = new Date(timestamp);

      return Number.isNaN(parsed.getTime())
        ? null
        : {
            year: parsed.getFullYear(),
            month: parsed.getMonth() + 1,
            day: parsed.getDate()
          };
    }
  }

  const parsedTimestamp = Date.parse(trimmed);

  if (!Number.isNaN(parsedTimestamp)) {
    const parsed = new Date(parsedTimestamp);

    return {
      year: parsed.getFullYear(),
      month: parsed.getMonth() + 1,
      day: parsed.getDate()
    };
  }

  return null;
}

export function normalizeCalendarDate(
  value: string | null | undefined,
  referenceDate: Date = new Date()
) {
  const parts = extractDateParts(value, referenceDate);

  if (!parts) {
    return "";
  }

  return `${parts.year}-${padDatePart(parts.month)}-${padDatePart(parts.day)}`;
}

export function buildCalendarDateCandidates(
  value: string | null | undefined,
  referenceDate: Date = new Date()
) {
  const trimmed = value?.trim();
  const parts = extractDateParts(value, referenceDate);

  if (!parts) {
    return trimmed ? [trimmed] : [];
  }

  const paddedMonth = padDatePart(parts.month);
  const paddedDay = padDatePart(parts.day);
  const looseMonth = String(parts.month);
  const looseDay = String(parts.day);
  const variants = [
    `${parts.year}-${paddedMonth}-${paddedDay}`,
    `${parts.year}/${paddedMonth}/${paddedDay}`,
    `${parts.year}-${looseMonth}-${looseDay}`,
    `${parts.year}/${looseMonth}/${looseDay}`,
    `${parts.year}年${looseMonth}月${looseDay}日`
  ];

  if (trimmed) {
    variants.push(trimmed);
  }

  return Array.from(new Set(variants));
}

export function isSameCalendarDate(
  left: string | null | undefined,
  right: string | null | undefined,
  referenceDate: Date = new Date()
) {
  const normalizedLeft = normalizeCalendarDate(left, referenceDate);
  const normalizedRight = normalizeCalendarDate(right, referenceDate);

  return Boolean(normalizedLeft) && normalizedLeft === normalizedRight;
}
