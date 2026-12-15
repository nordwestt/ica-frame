<script lang="ts">
  import type { Asset } from "@immich-community-apps/sdk";
  import type { Fit } from "../lib/app.svelte.ts";
  import { peopleText, photoDateText, placeText } from "../lib/format.ts";

  let { asset, url, fit, zoom, seconds, paused, origin, captionTop = false, showDate, showPlace, showPeople, now }: {
    asset: Asset;
    url: string;
    fit: Fit;
    /** Ken Burns: slowly zoom towards `origin` over `seconds`. */
    zoom: boolean;
    seconds: number;
    paused: boolean;
    origin: string;
    /** Put the caption top-left (the left photo of a pair, so it stays clear of the clock). */
    captionTop?: boolean;
    showDate: boolean;
    showPlace: boolean;
    showPeople: boolean;
    now: Date;
  } = $props();

  // Recomputed once a day is plenty, but `now` ticks; these are cheap.
  const when = $derived(showDate ? photoDateText(asset, now) : "");
  const where = $derived(showPlace ? placeText(asset.exifInfo) : "");
  const who = $derived(showPeople ? peopleText(asset) : "");
</script>

<div class="pane" class:paused>
  {#if fit === "blur"}
    <img class="bg" src={url} alt="" aria-hidden="true" />
  {/if}
  <img
    class="fg"
    class:cover={fit === "cover"}
    class:zoom
    style:--kb={`${seconds}s`}
    style:transform-origin={origin}
    src={url}
    alt={asset.exifInfo?.description || asset.originalFileName || "Photo"}
  />
  {#if when || where || who}
    <div class="caption" class:top={captionTop}>
      {#if when}<div class="when">{when}</div>{/if}
      {#if where}<div class="where">{where}</div>{/if}
      {#if who}<div class="who">{who}</div>{/if}
    </div>
  {/if}
</div>

<style>
  .pane { position: relative; flex: 1 1 0; min-width: 0; height: 100%; overflow: hidden; background: #000; }
  img { position: absolute; inset: 0; width: 100%; height: 100%; user-select: none; -webkit-user-drag: none; }
  .bg { object-fit: cover; filter: blur(48px) saturate(1.15) brightness(.62); transform: scale(1.25); }
  .fg { object-fit: contain; }
  .fg.cover { object-fit: cover; }
  .fg.zoom { animation: kb var(--kb) linear forwards; }
  .paused .fg.zoom { animation-play-state: paused; }
  @keyframes kb { from { transform: scale(1); } to { transform: scale(1.09); } }

  .caption {
    position: absolute; right: clamp(14px, 2.2vw, 40px); bottom: clamp(16px, 2.6vw, 44px); max-width: 60%;
    text-align: right; color: var(--frame-ink); text-shadow: var(--frame-shadow); line-height: 1.3;
  }
  .caption.top { top: clamp(16px, 2.6vw, 44px); bottom: auto; left: clamp(14px, 2.2vw, 40px); right: auto; text-align: left; }
  .when { font-size: clamp(.8rem, 1.05vw, 1.15rem); opacity: .92; letter-spacing: .01em; }
  .where { font-size: clamp(1rem, 1.5vw, 1.7rem); font-weight: 500; }
  .who { font-size: clamp(.8rem, 1.05vw, 1.15rem); opacity: .92; margin-top: 2px; }

  /* Tall screens: the clock owns the bottom, so photo details go to the top. */
  @media (max-aspect-ratio: 1/1) {
    .caption { top: clamp(16px, 3vw, 44px); bottom: auto; max-width: 80%; }
  }
  @media (prefers-reduced-motion: reduce) { .fg.zoom { animation: none; } }
</style>
