import { connect } from "@immich-community-apps/sdk";
import "@immich-community-apps/sdk/style.css";
import "@fontsource-variable/outfit";
import "./app.css";
import { mount } from "svelte";
import App from "./App.svelte";
import { setCtx, watchSettings } from "./lib/app.svelte.ts";
import { describeError } from "./lib/errors.ts";

const target = document.getElementById("app")!;

connect()
  .then((c) => {
    setCtx(c);
    watchSettings(c);
    mount(App, { target });
  })
  .catch((e) => {
    target.innerHTML = "";
    const box = document.createElement("div");
    box.className = "ica-error";
    box.textContent = describeError(e);
    target.append(box);
  });
