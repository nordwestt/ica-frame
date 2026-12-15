import type { Asset, MetadataSearchParams } from "@immich-community-apps/sdk";
import { ctx } from "./app.svelte.ts";
import { shuffle } from "./format.ts";

export type Mode = "library" | "favorites" | "albums" | "people" | "memories";
export interface Source { mode: Mode; albumIds: string[]; personIds: string[] }
export const DEFAULT_SOURCE: Source = { mode: "library", albumIds: [], personIds: [] };

const KEY = "source";
export async function loadSource(): Promise<Source> {
  const s = await ctx().storage.get<Partial<Source>>(KEY).catch(() => undefined);
  const mode = (["library", "favorites", "albums", "people", "memories"] as const).find((m) => m === s?.mode) ?? "library";
  return { mode, albumIds: Array.isArray(s?.albumIds) ? s.albumIds : [], personIds: Array.isArray(s?.personIds) ? s.personIds : [] };
}
export const saveSource = (s: Source) => ctx().storage.set(KEY, s);

/** A photo that can go on the frame: an image, not trashed, archived, hidden or locked. */
export function usable(a: Asset): boolean {
  const vis = a.visibility as string | undefined;
  return a.type === "IMAGE" && !a.isTrashed && !a.isArchived && (!vis || vis === "timeline");
}

const BATCH = 40;

async function random(filters: Record<string, unknown>, size = BATCH): Promise<Asset[]> {
  const im = ctx().immich;
  try {
    const r = await im.request<Asset[]>("POST", "/search/random", {
      body: { size, type: "IMAGE", withExif: true, withPeople: true, visibility: "timeline", ...filters },
    });
    if (Array.isArray(r) && r.length) return r.filter(usable);
  } catch { /* older Immich or a filter it doesn't know: fall back below */ }
  return randomWindows(filters as MetadataSearchParams, size);
}

/** Random-ish photos without /search/random: a few pages starting at random points in time. */
async function randomWindows(filters: MetadataSearchParams, size: number): Promise<Asset[]> {
  const search = ctx().immich.search.metadata;
  const base = { ...filters, type: "IMAGE" as const, withExif: true };
  const [oldest, newest] = await Promise.all([search({ ...base, order: "asc", size: 1 }), search({ ...base, order: "desc", size: 1 })]);
  const lo = time(oldest.items[0]), hi = time(newest.items[0]);
  if (!oldest.items[0] || !hi) return [];
  const windows = Array.from({ length: 6 }, () => new Date(lo + Math.random() * (hi - lo)).toISOString());
  const pages = await Promise.all(windows.map((takenAfter) =>
    search({ ...base, order: "asc", size: Math.ceil(size / 6), takenAfter }).then((r) => r.items, () => [] as Asset[])));
  return shuffle(pages.flat().filter(usable));
}
const time = (a?: Asset) => (a ? new Date(a.localDateTime || a.fileCreatedAt).getTime() || 0 : 0);

/** Every photo in the given albums (up to a cap), deduplicated. */
async function albumPhotos(albumIds: string[]): Promise<Asset[]> {
  const seen = new Map<string, Asset>();
  for (const id of albumIds) {
    for (let page = 1; page <= 20 && seen.size < 20_000; page++) {
      const r = await ctx().immich.albums.assets(id, { page, size: 1000, withExif: true }).catch(() => null);
      if (!r) break;
      for (const a of r.items) if (usable(a)) seen.set(a.id, a);
      if (!r.nextPage) break;
    }
  }
  return [...seen.values()];
}

/** Photos taken on this day (or, if there are hardly any, this week) in earlier years. */
async function onThisDay(): Promise<Asset[]> {
  const search = ctx().immich.search.metadata;
  const oldest = await search({ type: "IMAGE", order: "asc", size: 1 });
  const now = new Date();
  const first = oldest.items[0] ? new Date(time(oldest.items[0])).getUTCFullYear() : now.getFullYear() - 1;
  const years: number[] = [];
  for (let y = now.getFullYear() - 1; y >= Math.max(first, now.getFullYear() - 80); y--) years.push(y);

  const fetchRange = async (days: number) => {
    const out: Asset[] = [];
    for (let i = 0; i < years.length; i += 6) {
      const pages = await Promise.all(years.slice(i, i + 6).map((y) => {
        const from = new Date(Date.UTC(y, now.getMonth(), now.getDate() - days));
        const to = new Date(Date.UTC(y, now.getMonth(), now.getDate() + days + 1));
        return search({ type: "IMAGE", withExif: true, size: 200, takenAfter: from.toISOString(), takenBefore: to.toISOString() })
          .then((r) => r.items, () => [] as Asset[]);
      }));
      out.push(...pages.flat().filter(usable));
    }
    return out;
  };
  const day = await fetchRange(0);
  return day.length >= 4 ? day : fetchRange(3);
}

/**
 * An endless supply of photos for the chosen source. `take()` hands out one at a time; `putBack()` returns one
 * to the front (used when a portrait photo couldn't be paired).
 */
export class Feed {
  /** Set when the source had nothing and the feed fell back to the whole library. */
  note = "";
  private queue: Asset[] = [];
  private recent: string[] = [];
  private filling: Promise<void> | null = null;
  private fixed: Asset[] | null = null;
  private fixedDay = "";
  private source: Source;

  constructor(source: Source) {
    this.source = source;
  }

  async take(): Promise<Asset | null> {
    for (let tries = 0; !this.queue.length && tries < 3; tries++) await this.fill();
    const a = this.queue.shift() ?? null;
    if (a) {
      this.recent.push(a.id);
      if (this.recent.length > 300) this.recent.shift();
    }
    if (this.queue.length < 8) void this.fill().catch(() => undefined);
    return a;
  }

  putBack(a: Asset) {
    this.queue.unshift(a);
    this.recent = this.recent.filter((id) => id !== a.id);
  }

  private fill(): Promise<void> {
    this.filling ??= this.batch()
      .then((xs) => {
        const queued = new Set(this.queue.map((a) => a.id));
        const fresh = xs.filter((a) => !queued.has(a.id) && !this.recent.includes(a.id));
        // A small library repeats sooner or later; allow repeats rather than stalling.
        this.queue.push(...(fresh.length ? fresh : xs.filter((a) => !queued.has(a.id))));
      })
      .finally(() => (this.filling = null));
    return this.filling;
  }

  private async batch(): Promise<Asset[]> {
    const { mode, albumIds, personIds } = this.source;
    if (mode === "albums" || mode === "memories") {
      const day = new Date().toDateString();
      // Albums are loaded once and shuffled, so every photo shows before any repeats. "On this day" reloads daily.
      if (!this.fixed || (mode === "memories" && this.fixedDay !== day)) {
        this.fixed = mode === "albums" ? await albumPhotos(albumIds) : await onThisDay();
        this.fixedDay = day;
        this.note = "";
        if (!this.fixed.length) {
          this.note = mode === "albums" ? "The chosen albums have no photos, so showing your whole library." : "No photos from this day in earlier years, so showing your whole library.";
        }
      }
      if (this.fixed.length) return shuffle(this.fixed);
      return random({});
    }
    if (mode === "favorites") {
      const r = await random({ isFavorite: true });
      this.note = r.length ? "" : "You have no favourite photos yet, so showing your whole library.";
      return r.length ? r : random({});
    }
    if (mode === "people" && personIds.length) {
      // Immich's personIds means "all of these people in one photo". We want anyone of them, so ask per person.
      const per = Math.max(6, Math.ceil(BATCH / personIds.length));
      const picks = shuffle(personIds).slice(0, 8);
      const r = (await Promise.all(picks.map((id) => random({ personIds: [id] }, per).catch(() => [] as Asset[])))).flat();
      this.note = r.length ? "" : "No photos of the chosen people, so showing your whole library.";
      return r.length ? shuffle(r) : random({});
    }
    return random({});
  }
}
