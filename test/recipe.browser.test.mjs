import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";
import { scanned, timedRun } from "./fixtures/scan.mjs";
import { samplePull } from "../src/engine/random-recipe.js";

cityTest("A v2 recipe survives file import, URL, Previous towns and reload with reference-only timing", async ({
  navigate, evaluate, waitForNavigation,
}) => {
  const world = await scanned(timedRun());
  const sample = samplePull(world, 1, "pull-1");
  await navigate();
  const loaded = waitForNavigation();
  await evaluate(({ document }, input) => {
    document.querySelector("#generate").click();
    const form = document.querySelector("#load-world"), files = new DataTransfer();
    files.items.add(new File([JSON.stringify({ world: input })], "recipe.json"));
    form.querySelector("input").files = files.files;
    form.requestSubmit();
  }, world);
  await loaded;
  const inspect = async window => {
    for (let i = 0; i < 240 && !window.town; i++) await new Promise(requestAnimationFrame);
    const pull = window.town.viewer.world.model.byId.get("pull-1");
    window.document.querySelector("#generate").click();
    const details = window.document.querySelector("#world details");
    details.open = true;
    for (let i = 0; i < 240 && !window.document.querySelector("#previous a"); i++) await new Promise(requestAnimationFrame);
    const previous = window.document.querySelector("#previous a").search;
    return { config: new URLSearchParams(window.location.search).get("config"), previous,
      size: pull.size, plan: pull.work.responsePlan ?? null, text: details.innerText };
  };
  const first = await evaluate(inspect);
  assert.equal(first.config, JSON.stringify({ world }));
  assert.equal(new URLSearchParams(first.previous).get("config"), first.config);
  assert.equal(first.size, sample.size);
  assert.equal(first.plan, null);
  assert.match(first.text, /Reference only/);
  assert.match(first.text, /No response observed: 0/);
  assert.ok(first.text.includes(`#1 · ${sample.size} lines (small, n=10) · human first (small, n=10) · ${sample.seconds}s`));
  await navigate(`${first.previous}&cityTime&theme=day`);
  const second = await evaluate(inspect);
  assert.deepEqual([second.config, second.size, second.text], [first.config, first.size, first.text]);
});
