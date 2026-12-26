import assert from "node:assert/strict";
import recipe from "../public/cracktro/studies/community-resilience.json" with { type: "json" };
import { runTrials } from "../scripts/study.mjs";
import { cityTest } from "./city-browser.mjs";

async function expected(steps, seed, policies) {
  const source = new URL("../public/cracktro/studies/community-resilience.json", import.meta.url);
  const arms = Object.fromEntries(policies.map(name => [name, recipe.arms[name]]));
  const rows = await runTrials({ ...recipe, steps, seeds: [seed], arms }, source, 2);
  const share = n => n < 0 ? "–" : `${(n * 100).toFixed(1)}%`;
  return rows.map(({ state: s }) => [
    share(s.redundancy), share(s.coverage), s.active, (s.invested / 3600).toFixed(1),
    s.merges, s.defective, s.open, share(s.retention), share(s.documentation), share(s.trust),
  ].map(String));
}

cityTest("community resilience replays both CLI policies with a live town and cancels stale runs", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => location.origin + "/cracktro/#com-community-resilience");
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  async function read(day, action, value) {
    const result = await evaluate(async ({ document }, day, action, value) => {
      const slide = document.querySelector('[data-slide-scope="com-community-resilience"]');
      const side = slide.querySelector(".rt-side");
      const status = side.querySelector('[role="status"]');
      const click = name => [...side.querySelectorAll("button")].find(b => b.textContent === name).click();
      if (value) {
        const select = side.querySelector(`select[aria-label="${action}"]`);
        select.value = value;
        select.dispatchEvent(new Event("change"));
      } else if (action) click(action);
      for (let frame = 0; frame < 900; frame++) {
        if (status.textContent.includes("failed")) break;
        if (day === "stop" ? status.textContent.includes("Day 2 of") : status.textContent.includes(`Day ${day} of`)) {
          if (day === "stop") click("Stop");
          const world = slide.querySelector("iframe").contentWindow.town.viewer.world;
          const { stats, organization, now } = world.playbooks.snapshot();
          return {
            status: status.textContent, now,
            headers: Array.from(side.querySelectorAll("thead th"), th => th.textContent).slice(1),
            columns: [1, 2].map(i => Array.from(side.querySelectorAll("tbody tr:not(:first-child)"), row => row.cells[i].textContent)),
            days: Array.from(side.querySelectorAll(".daily"), chart => chart.querySelectorAll("span[style*='--share']").length),
            clipped: side.scrollHeight > side.clientHeight || side.scrollWidth > side.clientWidth,
            merged: stats.merges, invested: organization.invested, active: organization.metrics.active,
          };
        }
        await new Promise(requestAnimationFrame);
      }
      throw new Error(status.textContent);
    }, day, action, value);
    const cutoff = day === "stop" ? 2 : day;
    assert.equal(result.clipped, false);
    assert.equal(result.now, (9 + cutoff * 24) * 3600);
    assert.equal(result.columns[0][4], String(result.merged));
    assert.equal(result.columns[0][3], (result.invested / 3600).toFixed(1));
    assert.equal(result.columns[0][2], String(result.active));
    assert.deepEqual(result.days, [cutoff, cutoff]);
    return result;
  }
  const initial = await read(0);
  assert.deepEqual(initial.headers, ["Delivery", "Mentoring"]);
  const first = await read(1, "Step 1 day");
  assert.deepEqual(first.columns, await expected(1, 101, initial.headers));
  assert.match((await read("stop", "Run")).status, /Stopped/);
  const end = await read(recipe.steps, "Rerun");
  assert.deepEqual(end.columns, await expected(recipe.steps, 101, initial.headers));
  assert.deepEqual(await read(0, "Reset"), initial);
  await read(0, "Live town policy", "Departure");
  await read(0, "Comparison policy", "Succession");
  const changed = await read(0, "Seed", "102");
  assert.deepEqual(changed.headers, ["Departure", "Succession"]);
  assert.match(changed.status, /Seed 102/);
  const other = await read(recipe.steps, "Run");
  assert.deepEqual(other.columns, await expected(recipe.steps, 102, changed.headers));
  await evaluate(async ({ CracktroDeck }) => {
    const deck = CracktroDeck.deck();
    deck.go("band-automation");
    await deck.whenSettled({ timeout: 10000 });
    deck.go("com-community-resilience");
    await deck.whenSettled({ timeout: 10000 });
  });
  assert.deepEqual(await read(0), changed);
}, null, 180000);
