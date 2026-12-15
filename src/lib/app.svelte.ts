import type { AppContext } from "@immich-community-apps/sdk";

export type Fit = "blur" | "cover" | "contain";
export type Settings = {
  interval: number;
  fit: Fit;
  transition: "fade" | "slow" | "none";
  kenBurns: boolean;
  pairPortraits: boolean;
  clock: "auto" | "24h" | "12h" | "off";
  seconds: boolean;
  date: "long" | "short" | "off";
  photoDate: boolean;
  location: boolean;
  people: boolean;
  progress: boolean;
  night: "off" | "dim" | "clock";
  nightFrom: number;
  nightTo: number;
  quality: "preview" | "fullsize";
};

let current: AppContext | null = null;
export const setCtx = (c: AppContext) => (current = c);
/** The SDK context. Set once in main.ts before the UI mounts. */
export function ctx(): AppContext {
  if (!current) throw new Error("Not connected");
  return current;
}

const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
const num = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

/** Manifest settings with defaults and sane bounds, whatever the host sends. */
export function readSettings(raw: Record<string, unknown>): Settings {
  return {
    interval: num(raw.interval, 3, 3600, 20),
    fit: pick(raw.fit, ["blur", "cover", "contain"], "blur"),
    transition: pick(raw.transition, ["fade", "slow", "none"], "fade"),
    kenBurns: raw.kenBurns !== false,
    pairPortraits: raw.pairPortraits !== false,
    clock: pick(raw.clock, ["auto", "24h", "12h", "off"], "auto"),
    seconds: raw.seconds === true,
    date: pick(raw.date, ["long", "short", "off"], "long"),
    photoDate: raw.photoDate !== false,
    location: raw.location !== false,
    people: raw.people === true,
    progress: raw.progress !== false,
    night: pick(raw.night, ["off", "dim", "clock"], "off"),
    nightFrom: Math.round(num(raw.nightFrom, 0, 23, 22)),
    nightTo: Math.round(num(raw.nightTo, 0, 23, 7)),
    quality: pick(raw.quality, ["preview", "fullsize"], "preview"),
  };
}

/** Live settings: follows changes made in the host's settings form. */
export const settings = $state<{ v: Settings }>({ v: readSettings({}) });
export function watchSettings(c: AppContext) {
  settings.v = readSettings(c.settings.get());
  c.settings.onChange((v) => (settings.v = readSettings(v)));
}

export const navigate = (path: string, opts?: { replace?: boolean }) => ctx().router.navigate(path, opts);
