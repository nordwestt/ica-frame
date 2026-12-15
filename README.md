# Frame 🖼️

Turn any screen into a digital photo frame. A full-screen slideshow of your Immich photos with a large clock, today's date, and when and where each photo was taken. An Immich Community App, inspired by [ImmichFrame](https://github.com/immichFrame/ImmichFrame).

- **Choose what to show** (on the *Choose photos* page): **Everything** (random from your whole library), **Favourites**, **Albums** (pick one or more, own or shared), **People** (anyone of the people you pick), or **On this day** (photos taken on today's date in earlier years, widened to this week if there are hardly any). The choice is saved per user. If a source turns up empty, the frame falls back to your whole library and says so.
- **The frame**: crossfades between photos with an optional slow zoom (Ken Burns). Each photo is shown whole on a blurred copy of itself (or filling the screen, or with black bars). On wide screens, two portrait photos are shown side by side. The clock and date sit bottom-left; the photo's date ("10 October 2024 · 2 years ago"), place ("Zürich, Switzerland") and optionally the people in it sit bottom-right. A thin progress bar shows when the next photo comes.
- **Controls** appear when you move the mouse or tap, and hide after 3 seconds along with the cursor: previous/next at the screen edges, pause, open the photo in Immich, full screen, and *Choose photos*. Keys: <kbd>←</kbd> <kbd>→</kbd> skip, <kbd>Space</kbd> pause, <kbd>F</kbd> (or double-click) full screen, <kbd>P</kbd> choose photos. On touch screens, swipe left/right.
- **Night mode**: dim the screen, or show only a big clock, between two hours you choose.
- Photos load one ahead, so changes are instant, and the last 100 slides can be stepped back through. Albums are shuffled and shown in full before any photo repeats.

Everything visual lives in the app's settings (ICA renders the form): seconds per photo, fit, transition, slow zoom, portrait pairs, 12/24-hour clock or none, seconds, date style, photo date/place/people, progress bar, night mode and hours, and image quality (*Standard* uses Immich's preview size; *Full resolution* is for 4K screens).

## Permissions

`asset.read` (random photos, search, photo details), `asset.view` (the images), `album.read` (the album picker), `person.read` (the people picker). The app reads only. It never changes anything in Immich.

## Develop

```bash
pnpm install
pnpm mock          # mock Immich with 90 scenic photos, favourites, albums, people and "on this day" photos, on :2283
pnpm dev           # Vite on :5176; register it in ICA → Add apps → Developer
pnpm test          # unit tests for the clock, date, place and night-window logic (src/lib/format.ts)
pnpm build         # svelte-check + vite build + ica-app validate
pnpm run pack      # → ica-app.zip, upload in ICA → Add apps → Upload .zip
```

Use `pnpm run pack`, not `pnpm pack` (that's pnpm's own tarball command). `pnpm mock` needs the [ICA repository](https://github.com/nordwestt/immich-community-apps) checked out next to this one; `PORT=2293 pnpm mock` if 2283 is taken.

Stack: Svelte 5 + Vite, with `connect()` from the SDK. The [Outfit](https://fonts.google.com/specimen/Outfit) font (OFL) is bundled through `@fontsource-variable/outfit`, because apps can't load fonts from a CDN. About 30 KB of JavaScript gzipped, plus 47 KB of font.

| Path | What |
|---|---|
| `src/App.svelte` | In-app router: `/` (the frame) and `/photos` |
| `src/routes/Frame.svelte` | The slideshow: preloading, history, portrait pairing, clock, controls, keys, swipes, full screen, night mode |
| `src/routes/Photos.svelte` | Source picker with album covers and people chips |
| `src/components/Pane.svelte` | One photo: blurred backdrop, fit, slow zoom and caption |
| `src/lib/feed.ts` | The endless photo supply for each source (`/search/random`, falling back to metadata search) |
| `src/lib/format.ts` | Pure helpers: clock, dates, place names, night window |
| `src/lib/app.svelte.ts` | SDK context and live settings |

## Release

`.github/workflows/release.yml` works like the other ICA apps: every push to `main` checks `version` in `public/ica-app.json`, and if there's no release `v<version>` yet it builds, tags and attaches `ica-app.zip`. To ship an update, bump `version` (and `package.json` to match) and push. Add the `immich-community-app` topic to the repository to get listed in the ICA App Store.

## Platform notes (for the ICA maintainers)

1. **Wake lock.** The app frame's `allow` attribute has `fullscreen` but not `screen-wake-lock`, so the app can't keep the screen awake. It tries `navigator.wakeLock` and ignores the refusal. Adding `screen-wake-lock` to the iframe's `allow` would make Frame work on tablets and laptops without changing their power settings.
2. **The dock covers the bottom of the app** when it isn't hidden. Frame keeps its own controls away from the bottom centre, but full screen (or *auto-hide dock*) is the way to use it.
3. **No SDK helper for random photos.** Frame calls `POST /search/random` through `ctx.immich.request()` (with a fallback to metadata search at random points in time), and fetches `GET /assets/:id` when a result lacks EXIF or people.
