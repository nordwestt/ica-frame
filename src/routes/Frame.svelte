<script lang="ts">
  import { onMount } from "svelte";
  import type { Asset } from "@immich-community-apps/sdk";
  import Pane from "../components/Pane.svelte";
  import Icon from "../components/Icon.svelte";
  import { ctx, navigate, settings } from "../lib/app.svelte.ts";
  import { Feed, loadSource } from "../lib/feed.ts";
  import { clockParts, isNight, todayText, uses12h } from "../lib/format.ts";
  import { describeError } from "../lib/errors.ts";

  type Item = { asset: Asset; url: string; portrait: boolean };
  type Slide = { key: number; items: Item[]; origins: string[] };

  const s = $derived(settings.v);

  let now = $state(new Date());
  let layers = $state<Slide[]>([]);
  let status = $state<"loading" | "ready" | "empty" | "error">("loading");
  let error = $state("");
  let note = $state("");
  let paused = $state(false);
  let elapsed = $state(0);
  let chrome = $state(true);
  let fullscreen = $state(!!document.fullscreenElement);
  /** Full asset details fetched lazily when a search result lacked EXIF or people. */
  let details = $state<Record<string, Asset>>({});

  const canFullscreen = document.fullscreenEnabled;
  const current = $derived(layers.at(-1));
  const night = $derived(s.night !== "off" && isNight(now.getHours(), s.nightFrom, s.nightTo));
  const clockOnly = $derived(night && s.night === "clock");
  const twelve = $derived(uses12h(s.clock === "off" ? "24h" : s.clock));
  const clock = $derived(clockParts(now, twelve, s.seconds));
  const today = $derived(todayText(now, s.date));
  const fadeMs = $derived(s.transition === "none" ? 0 : s.transition === "slow" ? 2600 : 1100);

  let feed: Feed;
  let history: Slide[] = [];
  let pos = -1;
  let upcoming: Promise<Slide | null> | null = null;
  let busy = false;
  let seq = 0;
  let noteTimer: ReturnType<typeof setTimeout> | undefined;

  // ---------- loading photos ----------

  const ORIGINS = ["50% 50%", "30% 35%", "70% 35%", "35% 65%", "65% 65%", "50% 30%"];
  const someOrigin = () => ORIGINS[Math.floor(Math.random() * ORIGINS.length)]!;

  /** Next photo that actually loads, decoded and ready to paint. */
  async function nextLoaded(): Promise<Item | null> {
    for (let tries = 0; tries < 8; tries++) {
      const asset = await feed.take();
      if (!asset) return null;
      const url = ctx().immich.assets.thumbnailUrl(asset.id, s.quality);
      const img = new Image();
      img.src = url;
      try {
        await img.decode();
      } catch {
        continue; // Missing or still being generated: skip it.
      }
      return { asset, url, portrait: img.naturalHeight > img.naturalWidth * 1.05 };
    }
    return null;
  }

  async function buildSlide(): Promise<Slide | null> {
    const a = await nextLoaded();
    if (!a) return null;
    const items = [a];
    const wide = innerWidth > innerHeight * 1.2;
    if (s.pairPortraits && wide && a.portrait) {
      const b = await nextLoaded();
      if (b?.portrait) items.push(b);
      else if (b) feed.putBack(b.asset);
    }
    for (const it of items) enrich(it.asset);
    return { key: ++seq, items, origins: items.map(someOrigin) };
  }

  function enrich(a: Asset) {
    const needPlace = s.location && !a.exifInfo;
    const needPeople = s.people && !a.people;
    if (details[a.id] || !(needPlace || needPeople)) return;
    ctx().immich.assets.get(a.id).then((full) => (details[a.id] = full), () => undefined);
  }

  function show(slide: Slide) {
    layers = [...layers.slice(-1), slide];
    elapsed = 0;
    const key = slide.key;
    setTimeout(() => {
      if (layers.at(-1)?.key === key) layers = [layers.at(-1)!];
    }, fadeMs + 150);
  }

  async function step(dir: 1 | -1) {
    if (busy) return;
    if (dir === -1) {
      if (pos > 0) show(history[--pos]!);
      else elapsed = 0;
      return;
    }
    if (pos < history.length - 1) {
      show(history[++pos]!);
      return;
    }
    busy = true;
    try {
      upcoming ??= buildSlide();
      const slide = await upcoming;
      upcoming = null;
      if (!slide) {
        if (!history.length) status = "empty";
        return;
      }
      history.push(slide);
      if (history.length > 100) history.shift();
      pos = history.length - 1;
      show(slide);
      status = "ready";
      if (feed.note && feed.note !== note) flashNote(feed.note);
      upcoming = buildSlide();
      upcoming.catch(() => (upcoming = null));
    } catch (e) {
      upcoming = null;
      if (!history.length) {
        status = "error";
        error = describeError(e);
      }
    } finally {
      busy = false;
    }
  }

  function flashNote(text: string) {
    note = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => (note = ""), 9000);
  }

  async function start() {
    status = "loading";
    history = [];
    pos = -1;
    upcoming = null;
    layers = [];
    try {
      feed = new Feed(await loadSource());
    } catch (e) {
      status = "error";
      error = describeError(e);
      return;
    }
    await step(1);
  }

  // ---------- clock, timer and controls ----------

  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  function wake() {
    chrome = true;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => (chrome = false), 3200);
  }

  function togglePause() {
    paused = !paused;
    wake();
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      ctx().ui.toast("Full screen isn't available here. Try your browser's full-screen key (F11).", { type: "info" });
    }
  }

  function onKey(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (k === "ArrowRight") step(1);
    else if (k === "ArrowLeft") step(-1);
    else if (k === " " || k === "k") togglePause();
    else if (k === "f" || k === "F") toggleFullscreen();
    else if (k === "p" || k === "P") navigate("/photos");
    else { wake(); return; }
    e.preventDefault();
    wake();
  }

  // Swipe left/right on touch screens; a tap just shows the controls.
  let down: { x: number; y: number; t: number } | null = null;
  function onDown(e: PointerEvent) {
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
  }
  function onUp(e: PointerEvent) {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    down = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    wake();
  }

  let wakeLock: { release(): Promise<void> } | null = null;
  async function keepAwake() {
    if (document.visibilityState !== "visible" || wakeLock) return;
    try {
      // Only granted if the host frame allows it; harmless otherwise.
      const wl = (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void>; addEventListener(t: string, f: () => void): void }> } }).wakeLock;
      const lock = await wl?.request("screen");
      if (lock) {
        wakeLock = lock;
        lock.addEventListener("release", () => (wakeLock = null));
      }
    } catch { /* not allowed in this frame */ }
  }

  onMount(() => {
    start();
    wake();
    keepAwake();
    let last = performance.now();
    const tick = setInterval(() => {
      const t = performance.now();
      const dt = (t - last) / 1000;
      last = t;
      now = new Date();
      if (status !== "ready" || paused || clockOnly || document.hidden) return;
      elapsed += dt;
      if (elapsed >= s.interval) {
        elapsed = s.interval;
        step(1);
      }
    }, 200);
    const onFs = () => (fullscreen = !!document.fullscreenElement);
    const onVis = () => keepAwake();
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("visibilitychange", onVis);
    // The source can change on the "Choose photos" page, which unmounts this one, so no listener is needed for it.
    return () => {
      clearInterval(tick);
      clearTimeout(hideTimer);
      clearTimeout(noteTimer);
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("visibilitychange", onVis);
      wakeLock?.release().catch(() => undefined);
    };
  });

  const progress = $derived(Math.min(1, elapsed / s.interval));
  const sourceAsset = (a: Asset) => details[a.id] ?? a;
</script>

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<main
  class="frame"
  class:idle={!chrome}
  style:--fade={`${fadeMs}ms`}
  onpointermove={(e) => e.pointerType === "mouse" && wake()}
  onpointerdown={onDown}
  onpointerup={onUp}
  ondblclick={toggleFullscreen}
>
  {#if !clockOnly}
    {#each layers as slide (slide.key)}
      <div class="layer" class:split={slide.items.length > 1}>
        {#each slide.items as it, i (it.asset.id)}
          <Pane
            asset={sourceAsset(it.asset)}
            url={it.url}
            fit={slide.items.length > 1 && s.fit === "blur" ? "cover" : s.fit}
            zoom={s.kenBurns}
            seconds={s.interval + fadeMs / 1000 + 2}
            paused={paused || slide !== current}
            origin={slide.origins[i]!}
            captionTop={slide.items.length > 1 && i === 0}
            showDate={s.photoDate}
            showPlace={s.location}
            showPeople={s.people}
            {now}
          />
        {/each}
      </div>
    {/each}
  {/if}

  <div class="scrim" class:clock-only={clockOnly}></div>
  {#if night && s.night === "dim"}<div class="dim"></div>{/if}

  {#if s.clock !== "off" || today}
    <div class="clock" class:centered={clockOnly || status !== "ready"}>
      {#if today}<div class="today">{today}</div>{/if}
      {#if s.clock !== "off"}
        <div class="time">{clock.time}{#if clock.suffix}<span class="ampm">{clock.suffix}</span>{/if}</div>
      {/if}
    </div>
  {/if}

  {#if status === "loading"}
    <div class="center-msg"><span class="spinner"></span></div>
  {:else if status === "empty" || status === "error"}
    <div class="center-msg card">
      <p>{status === "empty" ? "No photos to show for this selection." : error}</p>
      <div class="row">
        <button class="pill-btn" onclick={() => navigate("/photos")}>Choose photos</button>
        <button class="pill-btn ghost" onclick={start}>Try again</button>
      </div>
    </div>
  {/if}

  {#if s.progress && status === "ready" && !clockOnly}
    <div class="progress" style:transform={`scaleX(${progress})`}></div>
  {/if}

  {#if note}<div class="note">{note}</div>{/if}
  {#if paused && !chrome}<div class="paused-badge"><Icon name="pause" /> Paused</div>{/if}

  <div class="chrome top" aria-hidden={!chrome}>
    <button class="icon-btn" title="Choose photos (P)" onclick={() => navigate("/photos")}><Icon name="photos" /><span>Choose photos</span></button>
    <div class="grow"></div>
    {#if status === "ready" && !clockOnly}
      <button class="icon-btn" title={paused ? "Play (space)" : "Pause (space)"} onclick={togglePause}><Icon name={paused ? "play" : "pause"} /><span>{paused ? "Play" : "Pause"}</span></button>
    {/if}
    {#if current && status === "ready" && !clockOnly}
      <button class="icon-btn" title="Open in Immich" onclick={() => ctx().ui.openInImmich("asset", current.items[0]!.asset.id)}><Icon name="open" /></button>
    {/if}
    {#if canFullscreen}
      <button class="icon-btn" title={fullscreen ? "Exit full screen (F)" : "Full screen (F)"} onclick={toggleFullscreen}>
        <Icon name={fullscreen ? "shrink" : "expand"} />
      </button>
    {/if}
  </div>

  {#if status === "ready" && !clockOnly}
    <button class="chrome side left icon-btn round" aria-hidden={!chrome} title="Previous (←)" onclick={() => step(-1)}><Icon name="prev" size={26} /></button>
    <button class="chrome side right icon-btn round" aria-hidden={!chrome} title="Next (→)" onclick={() => step(1)}><Icon name="next" size={26} /></button>
  {/if}
</main>

<style>
  .frame {
    --frame-ink: #f4e6c8;
    --frame-shadow: 0 1px 3px rgb(0 0 0 / .6), 0 0 22px rgb(0 0 0 / .4);
    position: fixed; inset: 0; overflow: hidden; background: #000; color: var(--frame-ink);
    font-family: "Outfit Variable", system-ui, sans-serif; touch-action: pan-y; user-select: none;
  }
  .frame.idle { cursor: none; }

  .layer { position: absolute; inset: 0; display: flex; gap: 4px; background: #000; animation: fade-in var(--fade) ease both; }
  @keyframes fade-in { from { opacity: 0; } }

  .scrim {
    position: absolute; inset: auto 0 0 0; height: 42%; pointer-events: none;
    background: linear-gradient(to top, rgb(0 0 0 / .5), rgb(0 0 0 / .18) 45%, transparent);
  }
  .scrim.clock-only { display: none; }
  .dim { position: absolute; inset: 0; background: rgb(0 0 0 / .62); pointer-events: none; }

  .clock {
    position: absolute; left: clamp(16px, 2.6vw, 48px); bottom: clamp(14px, 2.2vw, 38px);
    text-shadow: var(--frame-shadow); pointer-events: none; line-height: 1;
    transition: left .6s, bottom .6s, transform .6s;
  }
  .today { font-size: clamp(.95rem, 1.6vw, 1.7rem); font-weight: 400; letter-spacing: .02em; margin: 0 0 .25em .12em; opacity: .9; }
  .time { font-size: clamp(3.6rem, 10vw, 11rem); font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
  .ampm { font-size: .3em; font-weight: 500; margin-left: .25em; letter-spacing: .04em; }
  .clock.centered { left: 50%; bottom: 50%; transform: translate(-50%, 50%); text-align: center; }
  .clock.centered .time { font-size: clamp(4.5rem, 16vw, 15rem); }

  .progress {
    position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--frame-ink); opacity: .75;
    transform-origin: left; transition: transform .22s linear; pointer-events: none;
  }

  .center-msg { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); text-align: center; }
  .clock.centered + .center-msg { top: 74%; }
  .card { background: rgb(20 18 16 / .72); backdrop-filter: blur(14px); padding: 22px 26px; border-radius: 18px; max-width: min(90vw, 460px); border: 1px solid rgb(255 255 255 / .08); }
  .card p { margin: 0 0 16px; font-size: 1.05rem; color: #fff; }
  .row { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
  .spinner { display: inline-block; width: 34px; height: 34px; border: 3px solid rgb(244 230 200 / .25); border-top-color: var(--frame-ink); border-radius: 50%; animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  .note, .paused-badge {
    position: absolute; top: 18px; left: 50%; transform: translateX(-50%); padding: 7px 14px; border-radius: 999px;
    background: rgb(0 0 0 / .5); backdrop-filter: blur(10px); color: #fff; font-size: .9rem; white-space: nowrap;
    animation: drop .4s ease both; display: inline-flex; align-items: center; gap: 6px; pointer-events: none;
  }
  .paused-badge { top: 18px; }
  @keyframes drop { from { opacity: 0; transform: translate(-50%, -8px); } }

  .chrome { position: absolute; display: flex; align-items: center; gap: 8px; transition: opacity .35s, transform .35s; }
  .chrome.top { top: 0; left: 0; right: 0; padding: 14px 16px; background: linear-gradient(rgb(0 0 0 / .45), transparent); }
  .chrome.side { top: 50%; transform: translateY(-50%); justify-content: center; }
  .chrome.side.left { left: clamp(10px, 1.6vw, 24px); }
  .chrome.side.right { right: clamp(10px, 1.6vw, 24px); }
  .idle .chrome { opacity: 0; pointer-events: none; }
  .idle .chrome.top { transform: translateY(-8px); }
  .idle .chrome.side.left { transform: translate(-8px, -50%); }
  .idle .chrome.side.right { transform: translate(8px, -50%); }
  .grow { flex: 1; }

  .icon-btn {
    display: inline-flex; align-items: center; gap: 8px; height: 42px; min-width: 42px; padding: 0 12px; justify-content: center;
    border: 1px solid rgb(255 255 255 / .14); border-radius: 999px; background: rgb(0 0 0 / .38); color: #fff;
    backdrop-filter: blur(12px); font: inherit; font-size: .95rem; cursor: pointer; transition: background .15s, transform .12s;
  }
  .icon-btn:hover { background: rgb(0 0 0 / .58); }
  .icon-btn:active { transform: scale(.94); }
  .icon-btn:focus-visible { outline: 2px solid var(--frame-ink); outline-offset: 2px; }
  .icon-btn.round { width: 52px; height: 52px; padding: 0; }
  @media (max-width: 560px) { .icon-btn span { display: none; } }

  .pill-btn { border: 0; border-radius: 999px; padding: 10px 18px; font: inherit; font-weight: 600; cursor: pointer; background: var(--frame-ink); color: #1d1a17; }
  .pill-btn.ghost { background: rgb(255 255 255 / .12); color: #fff; }

  @media (prefers-reduced-motion: reduce) { .layer { animation-duration: 1ms; } }
</style>
