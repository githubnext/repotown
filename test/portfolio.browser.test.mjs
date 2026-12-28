import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("Monday study worker and selected portfolio attempt share a calendar and intake", async ({ evaluate, send, waitForNavigation }) => {
  const { url, state } = await evaluate(async ({ location }) => {
    const { resolveStudy, runTrial } = await import(new URL("studies.js", location.href).href);
    const spec = { id: "first-monday", template: "monday-morning", seeds: [42], steps: 65, arms: ["Compensatory rest"] };
    const { runs } = await resolveStudy(spec);
    const { state } = await runTrial(runs[0]);
    const url = new URL("portfolio.html", location.href);
    url.search = new URLSearchParams({ arm: runs[0].arm, seed: "42", cityTime: "" }).toString();
    url.hash = encodeURIComponent(JSON.stringify(spec));
    return { url: url.href, state };
  });
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const [time, backlog] = await evaluate(async ({ document }) => {
    const read = id => document.getElementById(id).textContent;
    for (let i = 0; i < 100 && !read("time"); i++) await new Promise(resolve => setTimeout(resolve, 20));
    return [read("time"), read("backlog")];
  });
  assert.match(time, /Mon 2026-12-21 09:00 UTC/);
  assert.ok(backlog.startsWith(`${state.review} in review · ${state.queued} queued for CI`));
  assert.ok(backlog.endsWith(`${state.due} h recovery due · ${state.credits} credits spent`));
});

cityTest("Friday to Monday replay advances the UTC clock and shows unattended queues", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => new URL("portfolio.html?weekend", location.href).href);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const result = await evaluate(({ document }) => {
    const read = id => document.getElementById(id);
    const start = read("time").textContent;
    read("layer").value = "staffing";
    read("layer").dispatchEvent(new Event("change"));
    const days = [...document.querySelectorAll(".staffing tbody tr:first-child td")].map(td => td.textContent);
    read("step").click();
    read("results").querySelector("button").click();
    const monday = read("time").textContent, backlog = read("backlog").textContent;
    const coverage = read("results").querySelector("h3").textContent;
    const rest = document.querySelectorAll('.staffing td[title*="3 recovery"]').length;
    read("reset").click();
    read("monday").click();
    const direct = read("backlog").textContent;
    read("reset").click();
    return { start, monday, backlog, days, coverage, rest, direct, reset: read("time").textContent };
  });
  assert.match(result.start, /Fri 2026-12-18 16:00 UTC/);
  assert.match(result.monday, /Mon 2026-12-21 09:00 UTC/);
  assert.match(result.backlog, /^[1-9]\d* in review .* [1-9]\d* h recovery due/);
  assert.deepEqual(result.days, ["1", "0", "0", "8", "8", "8", "8", "7"]);
  assert.equal(result.coverage, "6 of 7 available now");
  assert.equal(result.rest, 1);
  assert.equal(result.direct, result.backlog);
  assert.equal(result.reset, result.start);
});

cityTest("enterprise houses link to the archipelago and show the effects of management", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => new URL("portfolio.html?enterprise", location.href).href);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const read = id => document.getElementById(id);
    for (let i = 0; i < 100 && !read("time").textContent; i++) await new Promise(resolve => setTimeout(resolve, 20));
    const houses = read("results").textContent;
    read("results").querySelectorAll("article")[2].querySelector("button").click();
    const repo = read("portal").value;
    read("advance").click();
    read("layer").value = "funding";
    read("layer").dispatchEvent(new Event("change"));
    return { houses, repo, budget: read("results").textContent };
  });
  assert.match(result.houses, /Product Studio/);
  assert.match(result.houses, /Legal Chambers/);
  assert.equal(result.repo, "platform");
  assert.match(result.budget, /18 committed/);
  assert.match(result.budget, /alex: approve/);
});

cityTest("changing the selected island and relationship layer leaves every migration slot unchanged", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => new URL("portfolio.html", location.href).href);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const read = id => document.getElementById(id);
    for (let i = 0; i < 100 && !read("time").textContent; i++) await new Promise(resolve => setTimeout(resolve, 20));
    const run = travel => {
      const records = [];
      for (let i = 0; i < 4; i++) {
        if (travel) {
          read("portal").selectedIndex = (i + 1) % 3;
          read("portal").dispatchEvent(new Event("change"));
          for (const option of read("layer").options) {
            option.selected = true;
            read("layer").dispatchEvent(new Event("change"));
          }
        }
        read("advance").click();
        records.push([read("time").textContent, read("totals").textContent, read("activity").textContent]);
      }
      return records;
    };
    const first = run(false);
    read("reset").click();
    return { first, second: run(true) };
  });
  assert.match(result.first.at(-1)[1], /3\/3 objectives · 125 value/);
  assert.deepEqual(result.second, result.first);
});
