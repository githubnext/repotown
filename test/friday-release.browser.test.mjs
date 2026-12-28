import assert from "node:assert/strict";
import { test } from "node:test";
import { findChrome, launch } from "../src/runtime/browser.mjs";
import { startPreview } from "../src/runtime/serve.mjs";
import { pageEvaluator } from "./city-browser.mjs";
import { replayFriday } from "../scripts/friday-release-replay.mjs";

const chrome = findChrome();

test("security calendar replays matched hourly evidence and can stop", { skip: !chrome && "no Chrome/Chromium found", timeout: 60000 }, async t => {
  const { server } = await startPreview({ port: 0 });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = launch(chrome, []);
  t.after(() => browser.close());
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const evaluate = pageEvaluator(send);
  await send("Page.enable");
  const loaded = new Promise(resolve => browser.on(event => {
    if (event.sessionId === sessionId && event.method === "Page.loadEventFired") resolve();
  }));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  await send("Page.navigate", { url: `http://127.0.0.1:${address.port}/friday-release.html` });
  await loaded;
  const result = await evaluate(async ({ document, setTimeout }) => {
    document.querySelector("#hours").value = "840";
    document.querySelector("#controls").requestSubmit();
    for (let i = 0; i < 300; i++) {
      if (document.querySelector("#status").textContent.startsWith("Replay complete")) break;
      if (document.querySelector("#status").textContent.startsWith("Replay failed"))
        throw new Error(document.querySelector("#status").textContent);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const status = document.querySelector("#status").textContent;
    const hour = document.querySelector("#hour");
    hour.value = "674";
    hour.dispatchEvent(new Event("input", { bubbles: true }));
    return { status, clock: document.querySelector("#clock").textContent,
      cards: [...document.querySelectorAll("#arms article")].map(node => node.textContent) };
  });
  assert.match(result.status, /Replay complete/);
  assert.match(result.clock, /2027-01-15 18:00 UTC/);
  const expected = replayFriday({ seed: 42, subject: "case-3-1", policies: ["continuous", "oncall"],
    hours: 674, capture: true });
  for (const [i, arm] of expected.arms.entries()) {
    const frame = arm.calendar.at(-1);
    assert.ok(result.cards[i].includes(`${frame.deskMinutes} scheduled person-minutes`));
    assert.ok(result.cards[i].includes(`${frame.customerMinutes} exposed customer-minutes`));
  }
  assert.match(result.cards[0], /unstaffed \(\d+ min, ongoing\)/);
  const rewind = await evaluate(({ document }) => {
    const before = Number(document.querySelector("#hour").value);
    const cells = [...document.querySelectorAll(".friday-week button")];
    const labels = cells.map(cell => cell.getAttribute("aria-label"));
    cells[0].click();
    return { before, after: Number(document.querySelector("#hour").value), labels,
      selected: document.querySelectorAll('.friday-week [aria-current="time"]').length };
  });
  assert.ok(rewind.after < rewind.before);
  assert.equal(rewind.selected, 2);
  assert.ok(rewind.labels.every(label => Number(label.match(/Show hour (\d+)/)[1]) <= rewind.before));
  const stopped = await evaluate(async ({ document, setTimeout }) => {
    document.querySelector("#hours").value = "2352";
    document.querySelector("#controls").requestSubmit();
    document.querySelector("#stop").click();
    await new Promise(resolve => setTimeout(resolve, 200));
    return document.querySelector("#status").textContent;
  });
  assert.equal(stopped, "Replay stopped.");
});
