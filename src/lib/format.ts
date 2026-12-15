import type { Asset, ExifInfo } from "@immich-community-apps/sdk";

/** Uses the 12-hour clock? "auto" follows the locale. */
export function uses12h(mode: "auto" | "24h" | "12h", locale?: string): boolean {
  if (mode !== "auto") return mode === "12h";
  const hc = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hourCycle;
  return hc === "h12" || hc === "h11";
}

/** "14:59" or "2:59" + "PM". */
export function clockParts(d: Date, twelve: boolean, seconds: boolean): { time: string; suffix: string } {
  const h = d.getHours();
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = seconds ? `:${String(d.getSeconds()).padStart(2, "0")}` : "";
  if (!twelve) return { time: `${String(h).padStart(2, "0")}:${mm}${ss}`, suffix: "" };
  return { time: `${h % 12 || 12}:${mm}${ss}`, suffix: h < 12 ? "AM" : "PM" };
}

export function todayText(d: Date, mode: "long" | "short" | "off", locale?: string): string {
  if (mode === "off") return "";
  if (mode === "short") return d.toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric" });
  return d.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
}

/**
 * When the photo was taken, as the wall-clock time where it was taken. Immich's `localDateTime` is that wall-clock
 * time written as if it were UTC, so format it in UTC.
 */
export function takenAt(a: Asset): Date | null {
  const raw = a.localDateTime || a.fileCreatedAt;
  const d = raw ? new Date(raw) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

export function photoDateText(a: Asset, now: Date, locale?: string): string {
  const d = takenAt(a);
  if (!d) return "";
  const date = d.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const years = yearsBetween(d, now);
  if (years < 1) return date;
  const ago = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-years, "year");
  return `${date} · ${ago}`;
}

/** Whole years from `then` (a UTC-encoded wall-clock date) to `now` (local). */
export function yearsBetween(then: Date, now: Date): number {
  let y = now.getFullYear() - then.getUTCFullYear();
  if (now.getMonth() < then.getUTCMonth() || (now.getMonth() === then.getUTCMonth() && now.getDate() < then.getUTCDate())) y--;
  return Math.max(0, y);
}

/** "Zürich, Switzerland": city, region and country, without repeats or blanks. */
export function placeText(exif: ExifInfo | undefined | null): string {
  if (!exif) return "";
  const parts: string[] = [];
  for (const p of [exif.city, exif.state, exif.country]) {
    const t = typeof p === "string" ? p.trim() : "";
    if (t && !parts.some((x) => x.toLowerCase() === t.toLowerCase())) parts.push(t);
  }
  return parts.join(", ");
}

export function peopleText(a: Asset): string {
  const names = (a.people ?? []).map((p) => p.name?.trim()).filter((n): n is string => !!n);
  if (names.length <= 3) return new Intl.ListFormat(undefined, { type: "conjunction" }).format(names);
  return `${names.slice(0, 2).join(", ")} +${names.length - 2}`;
}

/** Inside the night window? Handles windows that wrap midnight (22 → 7) and same-day ones (13 → 15). */
export function isNight(hour: number, from: number, to: number): boolean {
  if (from === to) return false;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}

export function shuffle<T>(xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
