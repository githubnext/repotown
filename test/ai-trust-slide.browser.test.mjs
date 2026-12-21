import assert from "node:assert/strict";
import { rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import recipe from "../public/cracktro/studies/ai-trust.json" with { type: "json" };
import { study } from "../scripts/study.mjs";
import { cityTest } from "./city-browser.mjs";

async function expected(minutes, failure) {
  const source = new URL("../public/cracktro/studies/ai-trust.json", import.meta.url);
  if (!minutes) return (await study(fileURLToPath(source), 2)).map(row => values(row.state));
  const path = `ai-trust-${crypto.randomUUID()}.json`;
  const model = new URL(recipe.model, source).href;
  const arms = Object.fromEntries(Object.entries(recipe.arms).map(([arm, config]) =>
    [arm, { ...config, minutes, failure }]));
  try {
    await writeFile(path, JSON.stringify({ ...recipe, model, arms }));
    return (await study(path, 2)).map(row => values(row.state));
  } finally { await rm(path, { force: true }); }
}

function values({ delegations, verified, trust, distrust, failures, merges, value, debt }) {
  return [delegations, verified, trust, distrust, failures, merges, value, debt].map(String);
}

cityTest("AI trust study replays both policies and keeps the required-review town matched to the CLI", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => location.origin + "/cracktro/#com-ai-trust");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;

  async function read(day, action) {
    if (action) {
      const point = await evaluate(({ document }, action) => {
        const side = document.querySelector('[data-slide-scope="com-ai-trust"] .rt-side');
        const control = [...side.querySelectorAll("button, label")].find(el => el.textContent === action);
        const { x, y, width, height } = control.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2, button: "left", clickCount: 1 };
      }, action);
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { ...point, type });
    }
    const result = await evaluate(async ({ document, location }, cutoff) => {
      const slide = document.querySelector('[data-slide-scope="com-ai-trust"]');
      const status = slide.querySelector('[role="status"]');
      for (let i = 0; i < 500; i++) {
        if (status.textContent.endsWith(cutoff)) {
          const { trustObservation } = await import(location.origin + "/cracktro/studies/ai-trust-town.js");
          const world = slide.querySelector("iframe").contentWindow.town.viewer.world;
          const side = slide.querySelector(".rt-side");
          return {
            columns: [1, 2].map(i => Array.from(side.querySelectorAll("tbody tr"), row => row.cells[i].textContent)),
            town: trustObservation(world), now: world.playbooks.room().now,
            clipped: side.scrollHeight > side.clientHeight || side.scrollWidth > side.clientWidth,
            cost: side.querySelector('[aria-pressed="true"]').textContent, failure: side.querySelector("input").checked,
          };
        }
        if (status.textContent.includes("failed")) break;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      throw new Error(status.textContent);
    }, `Seed ${recipe.seeds[0]} · Day ${day} of ${recipe.steps}`);
    assert.equal(result.clipped, false);
    assert.equal(result.now, (9 + day * 24) * 3600);
    assert.deepEqual(result.columns[1], values(result.town));
    return result;
  }

  const initial = await read(0);
  assert.equal(initial.cost, "15 min");
  assert.ok(initial.failure);
  await read(1, "Step 1 day");
  await read(2, "Step 1 day");
  const end = await read(recipe.steps, "Finish");
  assert.deepEqual(end.columns, await expected());
  assert.deepEqual(await read(0, "Reset"), initial);
  assert.deepEqual(await read(recipe.steps, "Finish"), end);
  assert.equal((await read(0, "120 min")).cost, "120 min");
  assert.deepEqual((await read(recipe.steps, "Finish")).columns, await expected(120, true));
  const noReport = await read(0, "API rollback report");
  assert.equal(noReport.failure, false);
  assert.deepEqual((await read(recipe.steps, "Finish")).columns, await expected(120, false));
  await evaluate(async ({ CracktroDeck }) => {
    const deck = CracktroDeck.deck();
    deck.go("band-automation");
    await deck.whenSettled({ timeout: 10000 });
    deck.go("com-ai-trust");
    await deck.whenSettled({ timeout: 10000 });
  });
  assert.deepEqual(await read(0), noReport);
}, null, 120000);
