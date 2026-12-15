/**
 * Dev-only: ICA's mock Immich plus a small, deterministic library of scenic "photos", so every source of the frame
 * can be tried locally. The upstream mock has 30 flat placeholder tiles and no people.
 *
 *   PORT=2283 node dev/mock-immich-frame.ts      # admin@example.com / admin
 *
 * Adds (and replaces upstream for): GET /assets/:id/thumbnail (SVG landscapes and skylines, portrait and landscape),
 * GET /assets/:id, POST /search/random and /search/metadata (isFavorite, personIds, albumIds, takenAfter/Before,
 * order, pagination), GET /people, GET /albums and GET /albums/:id. Login, API keys and the rest go upstream.
 */
import http from "node:http";
import { createMockImmich } from "../../immich-community-apps/dev/mock-immich/server.ts";

const mock = createMockImmich();
const upstream = mock.server.listeners("request")[0] as http.RequestListener;

let seed = 20261215;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const uuid = (kind: number, n: number) => `00000000-0000-4000-${kind}000-${n.toString(16).padStart(12, "0")}`;

const PLACES = [
  { city: "Zürich", state: "Zurich", country: "Switzerland" },
  { city: "New York", state: "New York", country: "United States" },
  { city: "Copenhagen", state: "Capital Region", country: "Denmark" },
  { city: "Rome", state: "Lazio", country: "Italy" },
  { city: "Tromsø", state: "Troms", country: "Norway" },
  { city: "Lisbon", state: "Lisbon", country: "Portugal" },
  { city: null, state: null, country: null },
];
const PEOPLE = ["Ada", "Ben", "Clara", "David", "Eva"].map((name, i) => ({ id: uuid(9, i + 1), name }));
const SKIES = [
  ["#8fb3c9", "#f0c9a6", "#3a2a22"], ["#1c2a4a", "#e07a5f", "#2b1d2e"], ["#bfe0f5", "#fff2d6", "#4b6b3c"],
  ["#0b1330", "#334a7d", "#0a0f1e"], ["#f7c59f", "#ef8354", "#2d3142"], ["#a3c4f3", "#cfe1f9", "#2f4858"],
];

type MockAsset = { id: string; time: string; w: number; h: number; place: (typeof PLACES)[number]; sky: string[]; scene: "city" | "hills" | "sea"; fav: boolean; people: string[] };
const now = new Date();
const ASSETS: MockAsset[] = Array.from({ length: 90 }, (_, i) => {
  const portrait = rnd() < 0.45;
  // Every ninth photo was taken on today's date in an earlier year, for "On this day".
  const year = 2012 + Math.floor(rnd() * 14);
  const d = i % 9 === 0 ? new Date(Date.UTC(year, now.getMonth(), now.getDate(), 9 + (i % 10), 12)) : new Date(Date.UTC(year, Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 28), Math.floor(rnd() * 24), Math.floor(rnd() * 60)));
  return {
    id: uuid(8, i + 1), time: d.toISOString(), w: portrait ? 1000 : 1500, h: portrait ? 1500 : 1000,
    place: PLACES[Math.floor(rnd() * PLACES.length)]!, sky: SKIES[Math.floor(rnd() * SKIES.length)]!,
    scene: (["city", "hills", "sea"] as const)[Math.floor(rnd() * 3)]!, fav: rnd() < 0.2,
    people: PEOPLE.filter(() => rnd() < 0.18).map((p) => p.id),
  };
});
const ALBUMS = [
  { id: uuid(7, 1), albumName: "City lights", assetIds: ASSETS.filter((a) => a.scene === "city").map((a) => a.id) },
  { id: uuid(7, 2), albumName: "By the sea", assetIds: ASSETS.filter((a) => a.scene === "sea").map((a) => a.id) },
  { id: uuid(7, 3), albumName: "Switzerland", assetIds: ASSETS.filter((a) => a.place.country === "Switzerland").map((a) => a.id) },
];

const dto = (a: MockAsset) => ({
  id: a.id, type: "IMAGE", originalFileName: `IMG_${a.id.slice(-4)}.jpg`, fileCreatedAt: a.time, localDateTime: a.time,
  isFavorite: a.fav, isArchived: false, isTrashed: false, visibility: "timeline", thumbhash: null,
  exifInfo: { ...a.place, exifImageWidth: a.w, exifImageHeight: a.h, description: "" },
  people: a.people.map((id) => PEOPLE.find((p) => p.id === id)!),
});

function svg(a: MockAsset): string {
  const { w, h } = a;
  const [top, mid, ground] = a.sky as [string, string, string];
  let r = [...a.id].reduce((x, c) => (x * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rn = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const horizon = h * (0.55 + rn() * 0.15);
  let land = "";
  if (a.scene === "city") {
    for (let x = 0; x < w; ) {
      const bw = 30 + rn() * 90, bh = 60 + rn() * h * 0.35;
      land += `<rect x="${x}" y="${horizon - bh}" width="${bw}" height="${h}" fill="${ground}" opacity="${0.75 + rn() * 0.25}"/>`;
      x += bw + rn() * 6;
    }
  } else if (a.scene === "hills") {
    for (let k = 0; k < 3; k++) {
      const y = horizon + k * h * 0.08;
      land += `<path d="M0 ${y} Q ${w * 0.25} ${y - h * 0.18} ${w * 0.5} ${y} T ${w} ${y - h * 0.05} V ${h} H 0 Z" fill="${ground}" opacity="${0.5 + k * 0.25}"/>`;
    }
  } else {
    land = `<rect y="${horizon}" width="${w}" height="${h}" fill="${ground}" opacity=".85"/><rect y="${horizon}" width="${w}" height="4" fill="${mid}" opacity=".6"/>`;
  }
  const sun = `<circle cx="${w * (0.2 + rn() * 0.6)}" cy="${horizon - h * (0.1 + rn() * 0.25)}" r="${Math.min(w, h) * 0.05}" fill="#fff6e4" opacity=".9"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset=".6" stop-color="${mid}"/><stop offset="1" stop-color="${ground}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#s)"/>${sun}${land}</svg>`;
}

const page = <T>(items: T[], p: number, size: number) => ({
  items: items.slice((p - 1) * size, p * size), count: Math.min(size, Math.max(0, items.length - (p - 1) * size)),
  total: items.length, facets: [], nextPage: p * size < items.length ? String(p + 1) : null,
});
const albumDto = (al: (typeof ALBUMS)[number]) => ({
  id: al.id, albumName: al.albumName, description: "", assetCount: al.assetIds.length, albumThumbnailAssetId: al.assetIds[0] ?? null,
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", ownerId: "", owner: { id: "", name: "Admin", email: "admin@example.com" },
  albumUsers: [], shared: false, hasSharedLink: false,
});

function filter(body: Record<string, unknown>) {
  return ASSETS.filter((a) =>
    (body.isFavorite === undefined || a.fav === body.isFavorite) &&
    (!Array.isArray(body.personIds) || body.personIds.every((id: string) => a.people.includes(id))) &&
    (!Array.isArray(body.albumIds) || body.albumIds.every((id: string) => ALBUMS.find((al) => al.id === id)?.assetIds.includes(a.id))) &&
    (!body.takenAfter || a.time >= new Date(String(body.takenAfter)).toISOString()) &&
    (!body.takenBefore || a.time <= new Date(String(body.takenBefore)).toISOString()));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://mock");
  const path = url.pathname.replace(/^\/api/, "");
  const method = req.method ?? "GET";
  const ours =
    (method === "GET" && /^\/(people|albums(\/[^/]+)?|assets\/[^/]+(\/thumbnail)?)$/.test(path) && path !== "/assets/statistics") ||
    (method === "POST" && /^\/search\/(metadata|random)$/.test(path));
  if (!ours) return upstream(req, res);

  const send = (status: number, body: unknown, type = "application/json") => { res.writeHead(status, { "content-type": type }); res.end(type === "application/json" ? JSON.stringify(body) : (body as string)); };
  const fail = (status: number, message: string) => send(status, { message, statusCode: status });
  let raw = "";
  for await (const ch of req) raw += ch;
  const body = raw ? JSON.parse(raw) : {};

  const apiKey = req.headers["x-api-key"] as string | undefined;
  const bearer = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  let userId: string | undefined;
  let perms: string[] | "all" = "all";
  if (apiKey) {
    const k = mock.keys.find((k) => k.secret === apiKey);
    if (!k) return fail(401, "Invalid API key");
    userId = k.userId;
    perms = k.permissions.includes("all") ? "all" : k.permissions;
  } else if (bearer) userId = mock.sessions.get(bearer);
  if (!userId) return fail(401, "Authentication required");
  const need = (p: string) => (perms === "all" || perms.includes(p) ? true : (fail(403, `Missing required permission: ${p}`), false));

  let m: RegExpExecArray | null;
  if (method === "GET" && path === "/people") {
    if (!need("person.read")) return;
    return send(200, { people: PEOPLE.map((p) => ({ ...p, birthDate: null, thumbnailPath: "", isHidden: false })), total: PEOPLE.length, hidden: 0, hasNextPage: false });
  }
  if (method === "GET" && path === "/albums") return need("album.read") && send(200, ALBUMS.map(albumDto));
  if (method === "GET" && (m = /^\/albums\/([^/]+)$/.exec(path))) {
    if (!need("album.read")) return;
    const al = ALBUMS.find((x) => x.id === m![1]);
    return al ? send(200, albumDto(al)) : upstream(req, res);
  }
  if (method === "GET" && (m = /^\/assets\/([^/]+)\/thumbnail$/.exec(path))) {
    if (!need("asset.view")) return;
    const a = ASSETS.find((a) => a.id === m![1]);
    return a ? send(200, svg(a), "image/svg+xml") : upstream(req, res);
  }
  if (method === "GET" && (m = /^\/assets\/([^/]+)$/.exec(path))) {
    if (!need("asset.read")) return;
    const a = ASSETS.find((a) => a.id === m![1]);
    return a ? send(200, dto(a)) : upstream(req, res);
  }
  if (method === "POST" && path === "/search/metadata") {
    if (!need("asset.read")) return;
    const items = filter(body).sort((x, y) => (body.order === "asc" ? 1 : -1) * x.time.localeCompare(y.time));
    return send(200, { albums: page([], 1, 1), assets: page(items.map(dto), Math.max(1, Number(body.page ?? 1)), Math.min(Number(body.size ?? 250), 1000)) });
  }
  if (method === "POST" && path === "/search/random") {
    if (!need("asset.read")) return;
    const items = filter(body).sort(() => Math.random() - 0.5).slice(0, Math.min(Number(body.size ?? 250), 1000));
    return send(200, items.map(dto));
  }
  return upstream(req, res);
});

const port = Number(process.env.PORT ?? 2283);
server.listen(port, () => {
  const today = ASSETS.filter((a) => a.time.slice(5, 10) === new Date().toISOString().slice(5, 10)).length;
  console.log(`Mock Immich (+ frame library) on http://localhost:${port}  (admin@example.com / admin)\n${ASSETS.length} photos, ${ASSETS.filter((a) => a.fav).length} favourites, ${today} on this day, ${ALBUMS.length} albums, ${PEOPLE.length} people.`);
});
