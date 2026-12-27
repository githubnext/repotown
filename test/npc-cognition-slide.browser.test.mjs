import assert from "node:assert/strict";
import recipe from "../public/cracktro/studies/npc-cognition.json" with { type: "json" };
import { runTrials } from "../scripts/study.mjs";
import { cityTest, onNewDocument } from "./city-browser.mjs";

cityTest("NPC cognition steps matched workers, resets in flight and leaves the live town independent", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(w => w.location.origin + "/cracktro/");
  const source = new URL("../public/cracktro/studies/npc-cognition.json", import.meta.url);
  const seed = recipe.seeds[0];
  const arms = { Playbooks: recipe.arms.Playbooks, Decisions: recipe.arms.Decisions };
  const rows = await runTrials({ ...recipe, seeds: [seed], arms }, source, 2);
  async function read(day, ...actions) {
    return evaluate(async ({ document }, day, actions) => {
      const slide = document.querySelector('[data-slide-scope="com-npc-cognition"]');
      const side = slide.querySelector(".rt-side");
      const status = side.querySelector("[role=status]");
      const policy = side.querySelector("select");
      for (const action of actions) {
        if ([...policy.options].some(o => o.value === action)) {
          policy.value = action;
          policy.dispatchEvent(new Event("change"));
        } else [...side.querySelectorAll("button")].find(b => b.textContent === action).click();
      }
      for (let i = 0; i < 1800; i++) {
        if (status.textContent.includes("failed")) break;
        const town = slide.querySelector("iframe")?.contentWindow.town;
        if (town?.viewer?.world.playbooks && status.textContent.includes(`Day ${day} of`)) {
          const [timeline, totals] = side.querySelectorAll("table");
          return {
            status: status.textContent,
            explanation: side.querySelector(".rt-note").textContent,
            days: Array.from(timeline.tBodies[0].rows, row => Array.from(row.cells, cell => cell.textContent)),
            totals: [1, 2].map(i => Array.from(totals.tBodies[0].rows, row => row.cells[i].textContent)),
            clipped: side.scrollHeight > side.clientHeight || side.scrollWidth > side.clientWidth,
            finished: side.querySelector("button").disabled,
          };
        }
        await new Promise(requestAnimationFrame);
      }
      throw new Error(`${document.documentElement.dataset.scheme} ${policy.value} day ${day}: ${status.textContent}`);
    }, day, actions);
  }
  // The host pins dark mode. Enable Cracktro’s native scheme switch for this test only.
  await onNewDocument(send, w => {
    if (w !== w.top) return;
    Object.defineProperty(w, "CracktroDeck", {
      configurable: true,
      set(deck) {
        const { load } = deck;
        Object.defineProperty(w, "CracktroDeck", { value: { ...deck, load: config => load({ ...config, scheme: "auto" }) } });
      },
    });
  });
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${url}#com-npc-cognition` });
  await loaded;
  for (const scheme of ["dark", "light"]) {
    await evaluate((w, mode) => w.CracktroDeck.deck().scheme(mode), scheme);
    assert.equal(await evaluate(w => w.document.documentElement.dataset.scheme), scheme);
    const initial = await read(0);
    assert.equal(initial.clipped, false);
    assert.equal(initial.finished, false);
    assert.equal(initial.status, `Seed ${seed} · Day 0 of ${recipe.steps}`);
    assert.deepEqual(initial.days.map(row => row[0]), Object.keys(arms));
    assert.ok(initial.days.every(row => row.slice(1).every(value => value === "–")));
    if (scheme === "dark") assert.deepEqual(await read(0, "Step 1 day", "Reset"), initial);
    let result;
    for (let day = 1; day <= recipe.steps; day++) result = await read(day, "Step 1 day");
    assert.equal(result.finished, true);
    assert.equal(result.clipped, false);
    assert.deepEqual(result.days.map(row => row.at(-1)), rows.map(({ state }) => String(state.completed)));
    assert.deepEqual(result.totals, rows.map(({ state: s }) => [
      s.questions, s.changes, `$${s.cost.toFixed(5)}`, s.merges, s.escaped,
      s.coverage < 0 ? "–" : `${(100 * s.coverage).toFixed(1)}%`,
    ].map(String)));
    if (scheme === "dark") await evaluate(async ({ CracktroDeck }) => {
      const deck = CracktroDeck.deck();
      deck.go("band-automation");
      await deck.whenSettled({ timeout: 30000 });
      deck.go("com-npc-cognition");
      await deck.whenSettled({ timeout: 30000 });
    });
    if (scheme === "dark") assert.deepEqual(await read(0), initial);
  }
  for (const [arm, advice] of Object.entries({ "Without review": /verification/, "Without delegation": /delegating/ })) {
    const changed = await read(0, arm);
    assert.equal(changed.days[1][0], arm);
    assert.match(changed.explanation, advice);
    assert.equal((await read(1, "Step 1 day")).clipped, false);
  }
}, null, 180000);
