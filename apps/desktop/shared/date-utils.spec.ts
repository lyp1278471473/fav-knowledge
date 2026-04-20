import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCalendarDateCandidates,
  isSameCalendarDate,
  normalizeCalendarDate
} from "./date-utils";

test("normalizeCalendarDate normalizes common date formats", () => {
  assert.equal(normalizeCalendarDate("2026-04-17"), "2026-04-17");
  assert.equal(normalizeCalendarDate("2026/4/17"), "2026-04-17");
  assert.equal(normalizeCalendarDate("2026年4月17日"), "2026-04-17");
  assert.equal(normalizeCalendarDate("2026-04-17T08:24:00"), "2026-04-17");
});

test("normalizeCalendarDate resolves relative date labels against the reference day", () => {
  const referenceDate = new Date("2026-04-19T12:00:00");

  assert.equal(normalizeCalendarDate("今天 10:23", referenceDate), "2026-04-19");
  assert.equal(normalizeCalendarDate("昨天 23:59", referenceDate), "2026-04-18");
  assert.equal(normalizeCalendarDate("前天", referenceDate), "2026-04-17");
  assert.equal(normalizeCalendarDate("刚刚", referenceDate), "2026-04-19");
});

test("buildCalendarDateCandidates covers legacy stored string variants", () => {
  assert.deepEqual(buildCalendarDateCandidates("2026-04-07"), [
    "2026-04-07",
    "2026/04/07",
    "2026-4-7",
    "2026/4/7",
    "2026年4月7日"
  ]);
});

test("isSameCalendarDate matches dates across formats", () => {
  assert.equal(isSameCalendarDate("2026/04/17", "2026-04-17"), true);
  assert.equal(isSameCalendarDate("2026-4-17", "2026-04-17"), true);
  assert.equal(isSameCalendarDate("2026-04-17T23:59:59", "2026-04-17"), true);
  assert.equal(isSameCalendarDate("2026-04-18", "2026-04-17"), false);
});

test("frontend style filtering keeps items visible after changing the selected date", () => {
  const selectedDate = "2026-04-17";
  const favoriteDates = ["2026/04/17", "2026-4-17", "2026-04-16"];

  const matched = favoriteDates.filter((item) => isSameCalendarDate(item, selectedDate));

  assert.deepEqual(matched, ["2026/04/17", "2026-4-17"]);
});
