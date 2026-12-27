import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("the synthetic cognition dock shows costs and opens the consuming NPC's inspector", async ({ evaluate, send, waitForNavigation }) => {
  assert.equal(await evaluate(({ document }) => !!document.querySelector('[data-dashboard="repotown.cognition:overview"]')), false);
  const url = await evaluate(({ location }) => `${location.origin}/examples/npc-cognition.html`);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const wait = async selector => {
      for (let i = 0; i < 250; i++) {
        const el = document.querySelector(selector);
        if (el) return el;
        await new Promise(requestAnimationFrame);
      }
      throw new Error(`Missing ${selector}`);
    };
    (await wait('[data-dashboard="repotown.cognition:overview"]')).click();
    const button = await wait(".ccity-cognition button");
    const dashboard = document.querySelector(".ccity-cognition").innerText;
    button.click();
    for (let i = 0; i < 100 && !document.body.innerText.includes("Last decision"); i++)
      await new Promise(requestAnimationFrame);
    return { dashboard, text: document.body.innerText };
  });
  assert.match(result.dashboard, /Questions [1-9].*Batches [1-9]/);
  assert.match(result.dashboard, /Session \$0\.00[1-9]/);
  assert.match(result.dashboard, /Changed choices: .*assessments used/);
  assert.match(result.text, /Last decision/i);
  assert.match(result.text, /synthetic-linear-v1.*available.*evidence [0-9a-f]{12}/);
});
