import { test } from "node:test";
import assert from "node:assert/strict";
import type { Asset } from "@immich-community-apps/sdk";
import { clockParts, isNight, placeText, yearsBetween, takenAt, uses12h } from "./format.ts";

test("clock: 24h and 12h", () => {
  const d = new Date(2026, 0, 1, 14, 5, 9);
  assert.deepEqual(clockParts(d, false, false), { time: "14:05", suffix: "" });
  assert.deepEqual(clockParts(d, true, true), { time: "2:05:09", suffix: "PM" });
  assert.deepEqual(clockParts(new Date(2026, 0, 1, 0, 30), true, false), { time: "12:30", suffix: "AM" });
  assert.deepEqual(clockParts(new Date(2026, 0, 1, 7, 3), false, false), { time: "07:03", suffix: "" });
});

test("clock: explicit modes ignore the locale", () => {
  assert.equal(uses12h("24h", "en-US"), false);
  assert.equal(uses12h("12h", "de-DE"), true);
  assert.equal(uses12h("auto", "en-US"), true);
  assert.equal(uses12h("auto", "de-DE"), false);
});

test("night window wraps midnight", () => {
  assert.equal(isNight(23, 22, 7), true);
  assert.equal(isNight(3, 22, 7), true);
  assert.equal(isNight(7, 22, 7), false);
  assert.equal(isNight(12, 22, 7), false);
  assert.equal(isNight(14, 13, 15), true);
  assert.equal(isNight(15, 13, 15), false);
  assert.equal(isNight(5, 5, 5), false);
});

test("place: drops blanks and repeats", () => {
  assert.equal(placeText({ city: "Zürich", state: "Zurich", country: "Switzerland" }), "Zürich, Zurich, Switzerland");
  assert.equal(placeText({ city: "Berlin", state: "Berlin", country: "Germany" }), "Berlin, Germany");
  assert.equal(placeText({ city: null, state: " ", country: "Denmark" }), "Denmark");
  assert.equal(placeText(undefined), "");
});

test("photo date uses local wall-clock time and whole years", () => {
  const a = { localDateTime: "2024-10-10T18:28:00.000Z", fileCreatedAt: "2024-10-10T16:28:00.000Z" } as Asset;
  const d = takenAt(a)!;
  assert.equal(d.getUTCHours(), 18);
  assert.equal(yearsBetween(d, new Date(2026, 9, 9)), 1);
  assert.equal(yearsBetween(d, new Date(2026, 9, 10)), 2);
  assert.equal(takenAt({ localDateTime: "", fileCreatedAt: "nope" } as Asset), null);
});
