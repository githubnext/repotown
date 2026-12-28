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
    const comparison = document.querySelector("#comparison").textContent;
    const panel = document.querySelector(".episodes");
    panel.querySelector("summary").click();
    const trace = panel.querySelector("ol").textContent;
    const publicView = panel.querySelector("select");
    publicView.value = "public";
    publicView.dispatchEvent(new Event("change"));
    const publicTrace = panel.querySelector("ol").textContent;
    const hour = document.querySelector("#hour");
    const handoff = document.querySelector('[title="desk-handoff"]').closest("li");
    const transfer = handoff.textContent;
    handoff.querySelector(".timeline-time").click();
    const handoffHour = hour.value;
    const clocks = [...document.querySelectorAll(".ccity-is-timeline li:last-child time")].map(node => node.textContent);
    return { status, comparison, trace, publicTrace, transfer, handoffHour, clocks, clock: document.querySelector("#clock").textContent,
      cards: [...document.querySelectorAll("#arms article")].map(node => node.textContent) };
  });
  assert.match(result.status, /Replay complete/);
  assert.match(result.comparison, /containment 63h earlier/);
  assert.match(result.trace, /authorization-decision/);
  assert.match(result.trace, /granted/);
  assert.doesNotMatch(result.publicTrace, /authorization-decision/);
  assert.match(result.transfer, /desk-1 → oncall-2/);
  assert.equal(result.handoffHour, "674");
  assert.equal(result.clocks.length, 2);
  assert.ok(result.clocks.every(text => text.includes("2027-01-15 18:00 UTC")));
  assert.match(result.clock, /2027-01-15 18:00 UTC/);
  const expected = replayFriday({ seed: 42, subject: "case-3-1", policies: ["continuous", "oncall"],
    hours: 674, capture: true });
  for (const [i, arm] of expected.arms.entries()) {
    const frame = arm.calendar.at(-1);
    assert.ok(result.cards[i].includes(`${frame.deskMinutes} scheduled person-minutes`));
    assert.ok(result.cards[i].includes(`${frame.customerMinutes} exposed customer-minutes`));
  }
  assert.match(result.cards[0], /unstaffed \(\d+ min, ongoing\)/);
  assert.doesNotMatch(result.cards.join(" "), /Critical path to containment|Mon 01-18|authorization-decision/);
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
  const calendarLoaded = new Promise(resolve => {
    let calendar = false;
    browser.on(event => {
      if (event.sessionId !== sessionId) return;
      if (event.method === "Page.frameNavigated" && event.params.frame.url.includes("/friday-release.html?")) calendar = true;
      if (calendar && event.method === "Page.loadEventFired") resolve();
    });
  });
  await send("Page.navigate", { url: `http://127.0.0.1:${address.port}/studies.html?cityTime&arm=Friday+cutoff&seed=112#friday-release` });
  await calendarLoaded;
  const attempt = await evaluate(({ document }) => {
    const values = ["seed", "first", "second", "hours"].map(id => document.getElementById(id).value);
    document.querySelector("#stop").click();
    return values;
  });
  assert.deepEqual(attempt, ["112", "cutoff", "continuous", "2352"]);

  const followupLoaded = new Promise(resolve => browser.on(event => {
    if (event.sessionId === sessionId && event.method === "Page.loadEventFired") resolve();
  }));
  await send("Page.navigate", { url: `http://127.0.0.1:${address.port}/friday-release.html?extension=1&base=desk` });
  await followupLoaded;
  const extension = await evaluate(async ({ document, setTimeout }) => {
    for (let i = 0; i < 100 && document.getElementById("followup").hidden; i++)
      await new Promise(resolve => setTimeout(resolve, 50));
    if (document.getElementById("followup").hidden) throw new Error("Extension did not load");
    document.getElementById("lever").value = "authority";
    document.getElementById("followup-controls").requestSubmit();
    for (let i = 0; i < 200; i++) {
      const status = document.getElementById("followup-status").textContent;
      if (status.includes("complete")) break;
      if (status.includes("failed")) throw new Error(status);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const impact = document.getElementById("impact").textContent;
    const pair = document.getElementById("twins").textContent;
    document.querySelector("#cuts button").click();
    return { impact, pair, before: document.getElementById("twins").textContent };
  });
  assert.match(extension.pair, /Worst 5% mean/);
  assert.match(extension.pair, /authority \+ calendar: 62 h/);
  assert.match(extension.impact, /2 h saved to verification · 62 h delayed/);
  assert.doesNotMatch(extension.before, /authority \+ calendar|Hour 739|Hour 677|· page/);
});
