<script lang="ts">
  import { onMount } from "svelte";
  import type { Album, Person } from "@immich-community-apps/sdk";
  import Icon from "../components/Icon.svelte";
  import { ctx, navigate } from "../lib/app.svelte.ts";
  import { DEFAULT_SOURCE, loadSource, saveSource, type Mode, type Source } from "../lib/feed.ts";
  import { describeError } from "../lib/errors.ts";

  const MODES: { mode: Mode; icon: "library" | "heart" | "album" | "people" | "calendar"; title: string; text: string }[] = [
    { mode: "library", icon: "library", title: "Everything", text: "A random mix from your whole library" },
    { mode: "favorites", icon: "heart", title: "Favourites", text: "Only photos you marked with a heart" },
    { mode: "albums", icon: "album", title: "Albums", text: "Photos from the albums you pick" },
    { mode: "people", icon: "people", title: "People", text: "Photos of the people you pick" },
    { mode: "memories", icon: "calendar", title: "On this day", text: "Taken on today's date in earlier years" },
  ];

  let source = $state<Source>({ ...DEFAULT_SOURCE });
  let loaded = $state(false);
  let saving = $state(false);

  let albums = $state<Album[] | null>(null);
  let people = $state<Person[] | null>(null);
  let listError = $state("");
  let query = $state("");

  onMount(async () => {
    source = await loadSource();
    loaded = true;
  });

  // Load the album or people list the first time it's needed.
  $effect(() => {
    if (source.mode === "albums" && !albums) loadAlbums();
    if (source.mode === "people" && !people) loadPeople();
  });

  async function loadAlbums() {
    listError = "";
    try {
      // Without `shared`, Immich lists the user's own albums and those shared with them.
      albums = (await ctx().immich.albums.list()).filter((a) => a.assetCount > 0).sort((a, b) => (b.endDate ?? b.updatedAt).localeCompare(a.endDate ?? a.updatedAt));
    } catch (e) {
      albums = [];
      listError = describeError(e);
    }
  }

  async function loadPeople() {
    listError = "";
    try {
      const out: Person[] = [];
      for (let page = 1; page <= 10; page++) {
        const r = await ctx().immich.people.list({ page, size: 500, withHidden: false });
        out.push(...r.people);
        if ((r as { hasNextPage?: boolean }).hasNextPage === false || r.people.length < 500) break;
      }
      people = out.filter((p) => !p.isHidden && p.name?.trim()).sort((a, b) => a.name.localeCompare(b.name));
    } catch (e) {
      people = [];
      listError = describeError(e);
    }
  }

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  function changed() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveSource($state.snapshot(source)).catch((e) => ctx().ui.toast(describeError(e), { type: "error" })), 400);
  }

  function pickMode(m: Mode) {
    source.mode = m;
    query = "";
    changed();
  }

  function toggle(list: "albumIds" | "personIds", id: string) {
    const ids = source[list];
    source[list] = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    changed();
  }

  const q = $derived(query.trim().toLowerCase());
  const shownAlbums = $derived((albums ?? []).filter((a) => !q || a.albumName.toLowerCase().includes(q)));
  const shownPeople = $derived((people ?? []).filter((p) => !q || p.name.toLowerCase().includes(q)));

  const missing = $derived(
    source.mode === "albums" && !source.albumIds.length ? "Pick at least one album." :
    source.mode === "people" && !source.personIds.length ? "Pick at least one person." : "",
  );

  async function startFrame() {
    if (missing) return;
    clearTimeout(saveTimer);
    saving = true;
    try {
      await saveSource($state.snapshot(source));
      navigate("/");
    } catch (e) {
      ctx().ui.toast(describeError(e), { type: "error" });
    } finally {
      saving = false;
    }
  }

  const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
</script>

<div class="ica-page page">
  <header>
    <div>
      <h1>What should the frame show?</h1>
      <p class="ica-muted">Pick a source, then start the frame. Your choice is saved for next time.</p>
    </div>
    {#if loaded}
      <div class="go">
        <button class="ica-btn primary start" disabled={!!missing || saving} onclick={startFrame}>
          <Icon name="play" size={16} /> Start the frame
        </button>
        {#if missing}<span class="warn">{missing}</span>{/if}
      </div>
    {/if}
  </header>

  {#if !loaded}
    <div class="ica-row"><span class="ica-spinner"></span></div>
  {:else}
    <div class="modes" role="radiogroup" aria-label="Photo source">
      {#each MODES as m (m.mode)}
        <button class="mode" role="radio" aria-checked={source.mode === m.mode} onclick={() => pickMode(m.mode)}>
          <span class="mode-icon"><Icon name={m.icon} size={22} /></span>
          <span class="mode-title">{m.title}</span>
          <span class="mode-text">{m.text}</span>
          {#if source.mode === m.mode}<span class="tick"><Icon name="check" size={16} /></span>{/if}
        </button>
      {/each}
    </div>

    {#if source.mode === "albums" || source.mode === "people"}
      <section class="picker">
        <div class="picker-head">
          <h2>{source.mode === "albums" ? "Albums" : "People"}
            <span class="ica-muted count">
              {source.mode === "albums" ? plural(source.albumIds.length, "selected", "selected") : plural(source.personIds.length, "selected", "selected")}
            </span>
          </h2>
          <label class="search">
            <Icon name="search" size={16} />
            <input class="ica-input" type="search" placeholder={source.mode === "albums" ? "Find an album" : "Find a person"} bind:value={query} />
          </label>
        </div>

        {#if listError}
          <div class="ica-error">{listError}</div>
        {:else if source.mode === "albums"}
          {#if !albums}
            <div class="ica-row"><span class="ica-spinner"></span></div>
          {:else if !albums.length}
            <div class="ica-empty">You have no albums with photos yet.</div>
          {:else}
            <div class="albums">
              {#each shownAlbums as a (a.id)}
                {@const on = source.albumIds.includes(a.id)}
                <button class="album" aria-pressed={on} onclick={() => toggle("albumIds", a.id)}>
                  <span class="cover">
                    {#if a.albumThumbnailAssetId}
                      <img src={ctx().immich.assets.thumbnailUrl(a.albumThumbnailAssetId)} alt="" loading="lazy" />
                    {/if}
                    {#if on}<span class="tick"><Icon name="check" size={16} /></span>{/if}
                  </span>
                  <span class="album-name">{a.albumName}</span>
                  <span class="ica-muted small">{plural(a.assetCount, "item", "items")}{a.shared ? " · shared" : ""}</span>
                </button>
              {:else}
                <div class="ica-empty">No album matches “{query}”.</div>
              {/each}
            </div>
          {/if}
        {:else}
          {#if !people}
            <div class="ica-row"><span class="ica-spinner"></span></div>
          {:else if !people.length}
            <div class="ica-empty">Nobody has a name yet. Name people in Immich to pick them here.</div>
          {:else}
            <div class="chips">
              {#each shownPeople as p (p.id)}
                {@const on = source.personIds.includes(p.id)}
                <button class="chip" aria-pressed={on} onclick={() => toggle("personIds", p.id)}>
                  <span class="initial">{#if on}<Icon name="check" size={14} />{:else}{p.name.trim()[0]?.toUpperCase()}{/if}</span>
                  {p.name}
                </button>
              {:else}
                <div class="ica-empty">Nobody matches “{query}”.</div>
              {/each}
            </div>
          {/if}
        {/if}
      </section>
    {/if}

    <p class="tip ica-muted">
      Tip: press <kbd>F</kbd> or double-click for full screen, <kbd>←</kbd> <kbd>→</kbd> to skip and <kbd>Space</kbd> to pause.
      The clock, transitions, night mode and photo details are in this app's settings.
    </p>
  {/if}
</div>

<style>
  .page { max-width: 1100px; padding-bottom: 120px; }
  header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 22px; }
  header h1 { font-size: clamp(1.5rem, 3vw, 2.1rem); font-weight: 600; margin: 6px 0 4px; letter-spacing: -.01em; }
  header p { margin: 0; }

  .modes { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 12px; }
  .mode {
    position: relative; display: grid; gap: 4px; justify-items: start; text-align: left; padding: 16px 16px 18px;
    border-radius: 14px; border: 1.5px solid var(--ica-border); background: var(--ica-surface); color: var(--ica-fg);
    font: inherit; cursor: pointer; transition: border-color .15s, transform .15s, box-shadow .2s;
  }
  .mode:hover { transform: translateY(-1px); box-shadow: 0 6px 20px rgb(0 0 0 / .08); }
  .mode[aria-checked="true"] { border-color: var(--ica-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ica-primary) 22%, transparent); }
  .mode-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; margin-bottom: 6px; background: color-mix(in srgb, var(--ica-primary) 14%, transparent); color: var(--ica-primary); }
  .mode-title { font-weight: 600; font-size: 1.05rem; }
  .mode-text { color: var(--ica-muted); font-size: .9rem; line-height: 1.35; }
  .tick { position: absolute; top: 10px; right: 10px; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--ica-primary); color: var(--ica-primary-fg); }

  .picker { margin-top: 28px; }
  .picker-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
  .picker-head h2 { margin: 0; font-size: 1.25rem; font-weight: 600; }
  .count { font-size: .9rem; font-weight: 400; margin-left: 6px; }
  .search { position: relative; display: flex; align-items: center; color: var(--ica-muted); }
  .search :global(svg) { position: absolute; left: 10px; pointer-events: none; }
  .search input { padding-left: 32px; min-width: 220px; }

  .albums { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 16px 12px; }
  .album { display: grid; gap: 3px; text-align: left; border: 0; padding: 0; background: none; color: var(--ica-fg); font: inherit; cursor: pointer; }
  .cover { position: relative; display: block; aspect-ratio: 1; border-radius: 12px; overflow: hidden; background: var(--ica-surface); margin-bottom: 5px; }
  .cover img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .2s; }
  .album:hover .cover img { transform: scale(1.04); }
  .album[aria-pressed="true"] .cover { outline: 3px solid var(--ica-primary); outline-offset: -3px; }
  .album[aria-pressed="true"] .cover img { transform: scale(.92); border-radius: 8px; }
  .album-name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .small { font-size: .85rem; }

  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip {
    display: inline-flex; align-items: center; gap: 8px; padding: 5px 14px 5px 5px; border-radius: 999px;
    border: 1.5px solid var(--ica-border); background: var(--ica-surface); color: var(--ica-fg); font: inherit; cursor: pointer;
  }
  .chip[aria-pressed="true"] { border-color: var(--ica-primary); background: color-mix(in srgb, var(--ica-primary) 12%, var(--ica-surface)); }
  .initial { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--ica-border); font-weight: 600; font-size: .85rem; }
  .chip[aria-pressed="true"] .initial { background: var(--ica-primary); color: var(--ica-primary-fg); }

  .tip { margin: 28px 0 0; font-size: .9rem; line-height: 1.9; }
  kbd { font: inherit; font-size: .8rem; padding: 1px 6px; border-radius: 5px; border: 1px solid var(--ica-border); background: var(--ica-surface); }
  .go { display: grid; justify-items: end; gap: 6px; }
  .warn { font-size: .85rem; color: var(--ica-muted); }
  .start { display: inline-flex; align-items: center; gap: 8px; padding: 11px 22px; font-weight: 600; white-space: nowrap; border-radius: 999px; font-size: 1rem; }
</style>
