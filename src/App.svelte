<script lang="ts">
  import { matchRoute } from "@immich-community-apps/sdk";
  import { ctx } from "./lib/app.svelte.ts";
  import Frame from "./routes/Frame.svelte";
  import Photos from "./routes/Photos.svelte";

  let path = $state(ctx().router.path);
  $effect(() => ctx().router.onChange((p) => (path = p)));
  const route = $derived(matchRoute("/photos", path.split("?")[0] ?? "/") ? "photos" : "frame");
</script>

{#key route}
  {#if route === "photos"}<Photos />{:else}<Frame />{/if}
{/key}
