import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { runTrials, study } from "../scripts/study.mjs";
import { resolveStudy } from "../public/studies.js";
import { cityTest } from "./city-browser.mjs";

cityTest("enterprise campaign surge exposes factorial assumptions and model limitations", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html#enterprise-campaign-surge` });
  await loaded;
  const text = await evaluate(async ({ document }) => {
    for (let i = 0; i < 200 && !document.body.innerText.includes("Enterprise Campaign Surge"); i++) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    document.querySelectorAll("details").forEach(details => { details.open = true; });
    return document.body.innerText;
  });
  assert.match(text, /1024 attempts|1,024 attempts/);
  assert.match(text, /Pooled versus calendar-aware reviewer capacity/);
  assert.match(text, /Clean maintenance changes/);
  assert.match(text, /not general product delivery/);
  assert.match(text, /unidentifiable:/);
  assert.match(text, /preserve every arm to estimate interactions/);

  const demo = encodeURIComponent(JSON.stringify({
    id: "surge-browser-test",
    template: "enterprise-campaign-surge",
    seeds: [7],
    steps: 42,
    arms: ["000000", "111111"],
  }));
  const demoLoaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html#${demo}` });
  await demoLoaded;
  const demoText = await evaluate(async ({ document }) => {
    let button;
    for (let i = 0; i < 200; i++) {
      button = Array.from(document.querySelectorAll("button"))
        .find(candidate => candidate.textContent === "Run study");
      if (button) break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    button.click();
    for (let i = 0; i < 200 && !Array.from(document.querySelectorAll("button"))
      .some(candidate => candidate.textContent === "Run again"); i++) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return document.body.innerText;
  });
  assert.match(demoText, /Aggregate only/);
  assert.match(demoText, /no faithful interactive town replay/);
  assert.doesNotMatch(demoText, /Explore 000000/);
  assert.match(demoText, /Recorded measurement limitations/);
  assert.match(demoText, /Sampled worker runtime - unidentifiable/);
  assert.match(demoText, /Metric source mechanism:/);
  assert.match(demoText, /population: synthetic enterprise twin/);
  assert.match(demoText, /forecast horizon: 42 days/);
  assert.match(demoText, /Run-recorded measurement metadata/);
  assert.match(demoText, /metric dependency graph version 1/);

  const fallbackSpec = encodeURIComponent(JSON.stringify({
    id: "unscoped-limitations-browser-test",
    template: "developer-assistance-productivity",
    seeds: [7],
    steps: 4,
    arms: ["manual"],
  }));
  const fallbackLoaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html#${fallbackSpec}` });
  await fallbackLoaded;
  const fallbackText = await evaluate(async ({ document }) => {
    let button;
    for (let i = 0; i < 200; i++) {
      button = Array.from(document.querySelectorAll("button"))
        .find(candidate => candidate.textContent === "Run study");
      if (button) break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    button.click();
    for (let i = 0; i < 200 && !document.body.innerText.includes("Run complete."); i++) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return document.body.innerText;
  });
  assert.match(fallbackText, /Recorded study-level limitations/);
  assert.match(fallbackText, /Applicability not declared/);
  assert.match(fallbackText, /Run-recorded measurement metadata/);
  const legacyRunKey = await evaluate(({ localStorage }) => {
    const key = Object.keys(localStorage).find(item =>
      item.startsWith("repotown.study.results.unscoped-limitations-browser-test."));
    if (!key) throw new Error("Missing local result cache.");
    const cache = JSON.parse(localStorage.getItem(key));
    if (!cache.measurementMetadataSnapshot?.metricDefinitions) throw new Error("Missing recorded metadata snapshot.");
    localStorage.setItem(key, JSON.stringify(cache.rows));
    return key;
  });
  assert.ok(legacyRunKey);
  const legacyLoaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html?legacy-cache=1#${fallbackSpec}` });
  await legacyLoaded;
  const legacyText = await evaluate(({ document }) => document.body.innerText);
  assert.match(legacyText, /Historical measurement provenance unavailable/);
  assert.match(legacyText, /current catalog only/);
  assert.match(legacyText, /Current catalog study-level limitations/);

  const legacyRunId = "legacy-unscoped-browser-run-test";
  await evaluate(({ localStorage, location }) => {
    const spec = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    const key = Object.keys(localStorage).find(item =>
      item.startsWith(`repotown.study.results.${spec.id}.`));
    const rows = JSON.parse(localStorage.getItem(key));
    const runs = JSON.parse(localStorage.getItem("repotown.study.runs.v1") ?? "[]");
    runs.unshift({ runId: "legacy-unscoped-browser-run-test", spec, rows, status: "completed" });
    localStorage.setItem("repotown.study.runs.v1", JSON.stringify(runs));
  });
  const savedRunLoaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html?run=${legacyRunId}` });
  await savedRunLoaded;
  const savedRunText = await evaluate(async ({ document }) => {
    for (let i = 0; i < 200 && !document.body.innerText.includes("Historical measurement provenance unavailable"); i++) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return document.body.innerText;
  });
  assert.match(savedRunText, /Historical measurement provenance unavailable/);
  assert.match(savedRunText, /Current catalog study-level limitations/);
});

cityTest("research laboratory spends a paired budget and separates screening from evidence", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html#research-laboratory` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const button = name => [...document.querySelectorAll("button")].find(b => b.textContent === name);
    const pause = () => new Promise(resolve => setTimeout(resolve, 40));
    for (let i = 0; i < 200 && !button("Run experiment"); i++) await pause();
    button("Queue estimate · 1").click();
    button("Simulated controlled pilot · 4").click();
    const screen = document.body.innerText;
    button("Run experiment").click();
    for (let i = 0; i < 500 && !document.body.innerText.includes("76 / 96"); i++) await pause();
    const after = document.body.innerText;
    document.querySelector('[aria-label="Evidence to cite"]').value = "paired";
    button("Commit decision").click();
    return { screen, after, result: document.body.innerText, closed: !button("Run experiment") };
  });
  assert.match(result.screen, /selection by expected backlog/);
  assert.match(result.screen, /Development bias .* changes \(SE/);
  assert.match(result.screen, /96 \/ 96/);
  assert.match(result.after, /76 \/ 96/);
  assert.doesNotMatch(result.after, /nullnull/);
  assert.match(result.result, /Reproducible full-scale comparison/);
  assert.ok(result.closed);
});

cityTest("policy laboratory freezes the hypothesis, shows harm and clears the reveal on case change", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html#policy-laboratory` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const button = name => [...document.querySelectorAll("button")].find(b => b.textContent === name);
    const find = name => document.querySelector(`[aria-label="${name}"]`);
    for (let i = 0; i < 300 && !button("Freeze hypothesis"); i++) await new Promise(resolve => setTimeout(resolve, 25));
    button("Freeze hypothesis").click();
    const blocked = !button("Reveal pilot outcomes");
    find("Comparison").selectedIndex = find("Experimental unit").selectedIndex = 1;
    button("Freeze hypothesis").click();
    const frozen = find("Policy").disabled && !find("Who benefits?");
    button("Reveal pilot outcomes").click();
    button("Reject").click();
    const revealed = document.body.innerText;
    find("Case").selectedIndex = 1;
    find("Case").dispatchEvent(new Event("change"));
    return { blocked, frozen, revealed, cleared: !find("Who benefits?") && !find("Policy").disabled };
  });
  assert.ok(result.blocked && result.frozen && result.cleared);
  assert.match(result.revealed, /Route · Decrease/);
  assert.match(result.revealed, /Sound reasoning/);
  assert.match(result.revealed, /Abstain/);
});

cityTest("security finance links distinct suppliers to the same root and replays the settlement", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/security-economy.html` });
  await loaded;
  const result = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    const text = id => el(id).textContent;
    el("trace").click();
    const root = text("root");
    el("settle").click();
    const paid = text("payments"), clock = text("clock");
    const field = name => document.querySelector(`[name=${name}]`);
    field("insurance").value = "self";
    field("assurance").value = "independent";
    field("supplier").value = "1";
    field("prevention").value = "15";
    el("terms").requestSubmit();
    return { root, paid, clock, now: text("clock"), transfer: text("transfer"), comparison: text("comparison"),
      evidence: text("evidence"), quotes: text("quotes"), hidden: text("root") };
  });
  assert.match(result.root, /Elm \+ Oak → Core-1/);
  assert.match(result.paid, /indemnity/);
  assert.equal(result.clock, result.now);
  assert.match(result.comparison, /Previous Q11/);
  assert.equal(result.transfer, "Insurers paid 0");
  assert.match(result.evidence, /independent/);
  assert.match(result.quotes, /Elm/);
  assert.equal(result.hidden, "");
});

cityTest("failed renewal preserves the signed allocation and retires unused insurance", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/security-economy.html?seed=23` });
  await loaded;
  const result = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    document.querySelector("[name=supplier]").value = "1";
    el("firm").value = "Pier";
    el("terms").requestSubmit();
    const allocation = () => Array.from(el("costs").children, row => row.textContent).slice(1);
    const before = allocation();
    el("quarter").value = "13";
    el("quarter").dispatchEvent(new Event("input"));
    return { before, after: allocation(), cover: el("costs").firstChild.textContent, quotes: el("quotes").textContent };
  });
  assert.ok(result.before.length > 0);
  assert.deepEqual(result.after, result.before);
  assert.match(result.quotes, /not renewed · last allocation Q9/);
  assert.match(result.cover, /expired Q13/);
  assert.doesNotMatch(result.cover, /still available/);
});

cityTest("security economy grades the combined non-insurer loss, not just operator losses", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/cracktro/index.html#com-security-economy` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const slide = document.querySelector('[data-slide-scope="com-security-economy"]');
    const button = name => [...slide.querySelectorAll(".rt-side button")].find(b => b.textContent === name);
    const choice = button("Everyone else");
    if (!choice) throw new Error("Missing non-insurer prediction");
    const wait = () => new Promise(resolve => setTimeout(resolve, 50));
    for (let i = 0; i < 300 && choice.disabled; i++) await wait();
    choice.click();
    button("Run").click();
    for (let i = 0; i < 400 && !button("Rerun"); i++) await wait();
    return { verdict: slide.querySelector(".rt-side [role=status]").textContent,
      retained: slide.querySelector(".bill .left").textContent };
  });
  assert.match(result.verdict, /You called it! Everyone else bears more/);
  assert.match(result.retained, /operators, customers and suppliers\s*1,?358/);
});

cityTest("campaign comparisons keep local ownership and release disabled reservations", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html#campaign-portfolio` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const find = label => document.querySelector(`[aria-label="${label}"]`);
    for (let i = 0; i < 400 && !find("Allocation"); i++) await new Promise(resolve => setTimeout(resolve, 25));
    for (const [label, value] of [["Allocation", "coordinated-local"], ["Credits per period", "30"],
      ["Repo Assist reserved credits", "20"], ["Dependabot reserved credits", "20"], ["Dependabot status", "Off"]]) {
      find(label).value = value;
      find(label).dispatchEvent(new Event("change"));
    }
    await [...document.querySelectorAll("button")].find(b => b.textContent === "Compare portfolios").onclick();
    return { arms: Array.from(find("Matched policies").tBodies[0].rows, row => row.cells[0].textContent),
      subsets: find("Coalitions").tBodies[0].rows.length, disabled: find("Dependabot reserved credits").disabled };
  });
  assert.deepEqual(result, { arms: ["local", "coordinated-local"], subsets: 8, disabled: true });
});

cityTest("learning lab traces a use to its source and discards evidence when changing the intervention", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html?cityTime&arm=Local+enterprise&seed=7#learning-dividend` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const find = label => document.querySelector(`[aria-label="${label}"]`);
    for (let i = 0; i < 400 && !find("Lesson provenance"); i++) await new Promise(resolve => setTimeout(resolve, 25));
    const events = Array.from(find("Lesson provenance").tBodies[0].rows, row => row.cells[1].textContent);
    const action = find("Intervention");
    action.value = "runtime";
    action.dispatchEvent(new Event("change"));
    const stale = !!find("Lesson provenance");
    await [...document.querySelectorAll("button")].find(b => b.textContent === "Compare with no change").onclick();
    const months = Array.from(find("Learning over time").tBodies[0].rows, row => row.cells[1].textContent === row.cells[2].textContent);
    return { events, stale, months };
  });
  assert.ok(result.events.includes("published"));
  assert.ok(result.events.includes("applied"));
  assert.equal(result.events.at(-1), "validated");
  assert.equal(result.stale, false);
  assert.ok(result.months.slice(0, 6).every(Boolean));
  assert.ok(result.months.slice(6).includes(false));
});

cityTest("enterprise digital twin gates predictions and reruns the same dispatch caps as the CLI", async ({ evaluate, send, waitForNavigation }) => {
  const { design, url } = await resolveStudy({ id: "twin", template: "enterprise-digital-twin", seeds: [7] });
  const [base, cap] = await runTrials(design, url, 2);
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/cracktro/#com-enterprise-digital-twin` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const slide = document.querySelector('[data-slide-scope="com-enterprise-digital-twin"]');
    const panel = slide.querySelector(".rt-side");
    const button = name => [...panel.querySelectorAll("button")].find(b => b.textContent === name && !b.disabled);
    const wait = async check => {
      for (let i = 0; i < 1200 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 25));
      if (!check()) throw new Error(panel.innerText);
    };
    await wait(() => panel.innerText.includes("day 0/"));
    const gated = !button("Step") && !button("Run");
    button("Yes").click();
    button("Step").click();
    await wait(() => panel.innerText.includes("day 1/"));
    button("Run").click();
    button("Stop").click();
    button("Rerun").click();
    await wait(() => button("Rerun") && slide.querySelector("iframe")?.contentWindow.town?.viewer);
    const rows = [...panel.querySelectorAll("tbody tr")].map(row => [...row.querySelectorAll("td")].map(td => Number(td.textContent)));
    const complete = panel.innerText.includes("day 30/30") && panel.innerText.includes("Recorded study") && panel.scrollHeight <= panel.clientHeight;
    button("Reset").click();
    return { gated, rows, complete, cleared: [...panel.querySelectorAll("td")].every(td => td.textContent === "—") };
  });
  assert.deepEqual(result, { gated: true, complete: true, cleared: true,
    rows: ["credits", "clean", "reviewQueue", "debt", "incidents"].map(key =>
      [base.state[key], cap.state[key], cap.state[key] - base.state[key]]) });
}, null, 120000);

cityTest("learning slide waits for a prediction, stops and reruns the matched CLI pair", async ({ evaluate, send, waitForNavigation }) => {
  const { design, url } = await resolveStudy({ id: "lesson", template: "learning-dividend", seeds: [7],
    arms: ["Local none", "Local enterprise"] });
  const expected = await runTrials(design, url, 2);
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/cracktro/#com-learning-dividend` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const slide = document.querySelector('[data-slide-scope="com-learning-dividend"]');
    const button = name => [...slide.querySelectorAll(".rt-side button")].find(b => b.textContent === name && !b.disabled);
    const wait = async check => {
      for (let i = 0; i < 600 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 25));
      if (!check()) throw new Error(slide.innerText);
    };
    await wait(() => slide.querySelector(".clock").textContent.includes("month 0/"));
    const panel = slide.querySelector(".rt-side");
    const gated = !button("Step") && !button("Run") && !panel.innerText.includes("Recorded study");
    button("Yes").click();
    button("Step").click();
    await wait(() => button("Run"));
    button("Run").click();
    button("Stop").click();
    button("Rerun").click();
    await wait(() => button("Rerun") && slide.querySelector("iframe")?.contentWindow.town?.viewer);
    const values = () => Array.from(slide.querySelectorAll("tbody tr:first-child td"), td => td.textContent);
    const hours = values().map(value => Number(value.replaceAll(",", "")));
    const revealed = panel.innerText.includes("Recorded study") && panel.scrollHeight <= panel.clientHeight;
    button("Reset").click();
    return { gated, hours, revealed, cleared: values() };
  });
  assert.equal(result.gated, true);
  assert.equal(result.revealed, true);
  assert.deepEqual(result.hours, expected.map(r => r.state.duplicateHours));
  assert.deepEqual(result.cleared, ["—", "—"]);
}, null, 120000);

cityTest("Monoculture follows shared receipts and replays a separate source on the same incident week", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/monoculture.html?seed=7` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const el = id => document.getElementById(id);
    async function ready() {
      for (let i = 0; i < 400 && document.querySelector("main").hidden; i++) {
        if (el("error").textContent) throw new Error(el("error").textContent);
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      if (document.querySelector("main").hidden) throw new Error("Replay did not load");
    }
    await ready();
    const end = el("clock").textContent;
    el("peak").click();
    el("layer").value = "dataset";
    el("layer").dispatchEvent(new Event("change"));
    el("commit").click();
    const before = el("finding").textContent, week = el("week").value;
    const reference = () => Array.from(el("stats").rows, r => r.cells[2].textContent);
    const baseline = reference();
    document.querySelector("[name=evidence]").value = "1";
    el("policy").requestSubmit();
    await ready();
    return { before, week, end, baseline, reference: reference(), after: el("focus").textContent,
      replay: el("week").value, receipts: el("links").children.length };
  });
  assert.equal(result.end, "Week 104 / 104");
  assert.match(result.before, /24 of 24/);
  assert.match(result.after, /6 of 24/);
  assert.equal(result.week, result.replay);
  assert.equal(result.receipts, 3);
  assert.deepEqual(result.reference, result.baseline);
});

cityTest("ownership lab replays a matched migration and replaces stale evidence on a staffing change", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html?cityTime&arm=CAO&seed=7#centralization-dividend` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const find = label => document.querySelector(`[aria-label="${label}"]`);
    for (let i = 0; i < 400 && !find("Upgrade propagation"); i++) await new Promise(resolve => setTimeout(resolve, 25));
    const change = (name, value) => {
      const select = find(name);
      select.value = value;
      select.dispatchEvent(new Event("change"));
    };
    const before = find("Upgrade propagation").rows.length;
    change("Portfolio", "migration");
    change("Runtime shock month", "4");
    change("Engineers", "2");
    const stale = !!find("Upgrade propagation");
    await [...document.querySelectorAll("button")].find(b => b.textContent === "Compare with Local").onclick();
    change("Break-even panel", "heterogeneity");
    return { before, stale, after: find("Upgrade propagation").rows.length, consumers: find("Consumer repository").length,
      teams: find("Team incidence").rows.length, panels: find("Paired break-even surface").rows.length,
      migrated: document.body.innerText.includes("200/200 migrations") };
  });
  assert.deepEqual(result, { before: 13, stale: false, after: 13, consumers: 100, teams: 21, panels: 6, migrated: true });
});

cityTest("institutional memory scrubs evidence by review time and replays a matched learning plan", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/digital-immune-system.html?seed=7` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const el = id => document.getElementById(id);
    async function ready() {
      for (let i = 0; i < 400 && document.querySelector("main").hidden; i++) {
        if (el("error").textContent) throw new Error(el("error").textContent);
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      if (document.querySelector("main").hidden) throw new Error("Replay did not load");
    }
    await ready();
    const evidence = el("evidence").innerText;
    const baseline = el("counts").querySelector("strong").textContent.split(" / ")[1];
    el("day").value = "1";
    el("day").dispatchEvent(new Event("input"));
    const start = [el("case").options.length, el("history").children.length, el("decision").options.length];
    el("plan").value = "Champions";
    el("policy").requestSubmit();
    await ready();
    return { evidence, baseline, start, title: el("legend").textContent, challenge: el("challenge").textContent,
      matched: el("counts").querySelector("strong").textContent.split(" / ")[1] };
  });
  assert.match(result.evidence, /Received day .*adopted day/);
  assert.match(result.evidence, /installed version lagged/);
  assert.deepEqual(result.start, [0, 0, 1]);
  assert.equal(result.baseline, result.matched);
  assert.match(result.title, /Champions .*None/);
  assert.match(result.challenge, /^Won/);
});

cityTest("calibration shows synthetic uncertainty and never falls back to example results on a bad import", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html#calibration` });
  await loaded;
  const result = await evaluate(async ({ document, DataTransfer, File }) => {
    const main = document.querySelector("main"), status = document.querySelector('[role="status"]');
    const button = label => [...main.querySelectorAll("button")].find(b => b.textContent === label);
    for (let i = 0; i < 300 && !button("Show recovery study"); i++) await new Promise(resolve => setTimeout(resolve, 25));
    if (!button("Show recovery study")) throw new Error(status.textContent || "Calibration dashboard did not load");
    const example = main.textContent;
    button("Show recovery study").click();
    const recovery = main.textContent;
    button("Show weekly rollout").click();
    const rollout = main.textContent;
    const cases = main.querySelectorAll('table[aria-label="Weekly deliveries"] tbody tr').length;
    button("Show PR reviews").click();
    const two = main.querySelector("article").textContent;
    const gate = main.querySelector("select");
    gate.value = "3";
    gate.dispatchEvent(new Event("change"));
    const three = [...main.querySelectorAll("article")].map(a => a.textContent);
    const contrasts = main.querySelectorAll('table[aria-label="Forecast versus observed change in weekly merges"] tbody tr').length;
    button("Reconstruct enterprise").click();
    const window = main.querySelector('[aria-label="Forecast window"]');
    window.value = "2";
    window.dispatchEvent(new Event("change"));
    const days = main.querySelectorAll('table[aria-label="Continuation by day"] tbody tr').length;
    button("Show GitHub cohort").click();
    const publicStudy = main.textContent;
    const input = main.querySelector('input[type="file"]');
    const transfer = new DataTransfer();
    transfer.items.add(new File(['{"version":1,"design":{}}'], "private.json"));
    input.files = transfer.files;
    await input.onchange();
    const invalid = status.textContent;
    const stale = !!main.querySelector("table");
    button("Restore example").click();
    return { example, recovery, rollout, cases, two, three, contrasts, days, publicStudy, invalid, stale,
      restored: !!main.querySelector('table[aria-label="Independent predictions"]') };
  });
  assert.match(result.example, /4 training windows of 168 hours each/);
  assert.match(result.example, /following 24 hours/);
  assert.match(result.recovery, /of 200 fits completed/);
  assert.match(result.recovery, /Split average/);
  assert.doesNotMatch(result.recovery, /Withheld change in deliveries/);
  assert.match(result.rollout, /64 independent pairs/);
  assert.match(result.rollout, /14 days \+ upkeep/);
  assert.doesNotMatch(result.rollout, /Rank band/);
  assert.equal(result.cases, 4);
  assert.match(result.two, /-13\.5%/);
  assert.match(result.three[0], /→ 0 merges/);
  assert.match(result.three[0], /author cannot approve/);
  assert.match(result.three[1], /→ 90\.203 merges/);
  assert.equal(result.contrasts, 4);
  assert.equal(result.days, 28);
  assert.match(result.publicStudy, /Opening cohort only/);
  assert.doesNotMatch(result.publicStudy, /Synthetic truth|nullnull/);
  assert.match(result.example, /Missing transitions/);
  assert.match(result.invalid, /Cannot display report/);
  assert.equal(result.stale, false);
  assert.equal(result.restored, true);
});

cityTest("Going Viral keeps authored duties distinct from the default branch and residents", async ({ evaluate, send, waitForNavigation }) => {
  const { goingViralDefinition } = await import("../src/engine/gameplay-definition.js");
  const variant = JSON.parse(goingViralDefinition);
  variant.game.capabilities = ["branch", "mona"].map(id => ({ ...variant.game.capabilities[0], id, at: 1, frequency: 100 }));
  const trace = { definition: JSON.stringify(variant), gameVersion: variant.game.version };
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/going-viral.html#${encodeURIComponent(JSON.stringify(trace))}` });
  await loaded;
  const result = await evaluate(({ document }) => ({
    error: document.getElementById("error").textContent, city: !!document.querySelector("#city canvas"),
    duties: Array.from(document.querySelectorAll("#target option"), o => o.value),
    actions: document.querySelectorAll("#action option").length,
    limitation: document.getElementById("evidence-limitations").textContent,
  }));
  assert.equal(result.error, "");
  assert.ok(result.city && result.actions);
  assert.ok(result.duties.includes("branch") && result.duties.includes("mona"));
  assert.match(result.limitation, /Current catalog context \(not recorded attempt evidence\): Applicable limitation linkage is unknown/);
  assert.doesNotMatch(result.limitation, /automated gameplay results do not establish human enjoyment/);
  const next = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/going-viral.html?game=from-zero&seed=7` });
  await next;
  assert.match(await evaluate(({ document }) => document.getElementById("evidence-limitations").textContent),
    /Applicable limitation linkage is unknown/);
});

cityTest("Going Viral quotes a workflow before investment and reports paid labor after review", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/going-viral.html?seed=7` });
  await loaded;
  const result = await evaluate(({ document, Event }) => {
    const el = id => document.getElementById(id);
    el("target").value = "notes";
    el("target").dispatchEvent(new Event("change"));
    const quote = el("investment").textContent;
    el("apply").click();
    el("advance").click();
    return { quote, actual: el("realized").textContent, cash: el("balance").textContent,
      value: el("return").textContent, error: el("error").textContent, limitation: el("evidence-limitations").textContent };
  });
  assert.equal(result.error, "");
  assert.match(result.quote, /up front.*Manual:.*released.*pay back/s);
  assert.match(result.actual, /deployment.*-100\.0% labor ROI/s);
  assert.match(result.cash, /cash .* revenue .* total spend .* operating profit/);
  assert.match(result.value, /extra hours used .* labor value after costs \(not cash\)/);
  assert.match(result.limitation, /Current catalog context \(not recorded attempt evidence\):/);
  assert.match(result.limitation, /automated gameplay results do not establish human enjoyment or workplace outcomes/);
  const checkpoint = await evaluate(w => w.history.state.workshop.id);
  const reloaded = waitForNavigation();
  await send("Page.reload", {});
  await reloaded;
  assert.deepEqual(await evaluate(w => [w.history.state.workshop.id, w.document.getElementById("balance").textContent]),
    [checkpoint, result.cash]);
});

cityTest("Going Viral distinguishes manual testing, automated checks and production recovery", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/going-viral.html?seed=31` });
  await loaded;
  const result = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    const plan = el("action").value, manual = el("deliveries").textContent;
    const sample = el("preview").hidden ? "" : el("sample").textContent;
    el("apply").click();
    const pending = el("stage").textContent;
    for (let i = 2; i < 16; i++) {
      if (el("action").value === "maintain" && el("stage").textContent.includes("degraded")) el("apply").click();
      el("advance").click();
    }
    return { plan, manual, sample, pending, testing: el("testing").textContent, history: el("deliveries").textContent,
      uptime: el("uptime").textContent, velocity: el("velocity").textContent, error: el("error").textContent };
  });
  assert.equal(result.error, "");
  assert.equal(result.plan, "prTests");
  assert.match(result.sample, /pull_request → matched.*npm run build.*npm test/s);
  assert.match(result.manual, /Caught in manual testing/);
  assert.match(result.pending, /design/);
  assert.match(result.testing, /\b[1-9]\d* test runner h/);
  assert.match(result.history, /Caught by automated tests/);
  assert.match(result.uptime, /\d+\.\d%/);
  assert.match(result.velocity, /\d+\.\d{2} features\/week/);

  const next = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/going-viral.html?seed=5` });
  await next;
  const recovery = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    for (let i = 2; i < 7; i++) el("advance").click();
    const outage = el("uptime").textContent;
    el("advance").click();
    return { outage, uptime: el("uptime").textContent, deployed: el("deployed").textContent,
      history: el("deliveries").textContent, error: el("error").textContent };
  });

  assert.equal(recovery.error, "");
  assert.match(recovery.outage, /Outage/);
  assert.doesNotMatch(recovery.uptime, /Outage/);
  assert.match(recovery.deployed, /[1-9]\d* h down/);
  assert.match(recovery.history, /Outage repaired.*Deployment caused an outage/);
});

cityTest("Going Viral separates a team-wide main failure and repair PR from downtime", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/going-viral.html?seed=23&developers=4` });
  await loaded;
  const result = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    el("advance").click();
    el("advance").click();
    const blocked = el("main-status").textContent;
    el("advance").click();
    return { blocked, status: el("main-status").textContent, history: el("deliveries").textContent,
      integration: el("integration").textContent, deployed: el("deployed").textContent, error: el("error").textContent };
  });
  assert.equal(result.error, "");
  assert.match(result.blocked, /feature work paused for 4 developers.*repair PR work-/);
  assert.match(result.status, /Main passed.*24 h blocked/);
  assert.match(result.integration, /2 failed checks · 2 repair PRs · 96 developer-hours/);
  assert.match(result.history, /team resumed.*Opened repair PR for work-.*Test failed on main/);
  assert.match(result.deployed, /100\.0% since first deployment · 0 h down/);
});

cityTest("Going Viral runs the same launch through week 16 and year end without taking decisions", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/going-viral.html?seed=7` });
  await loaded;
  const result = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    el("jump").click();
    const checkpoint = el("checkpoint").textContent, first = el("clock").textContent;
    el("jump").click();
    const end = el("clock").textContent, retained = el("checkpoint").textContent;
    const locked = el("advance").disabled && el("jump").disabled;
    const history = el("curve").textContent, testing = el("testing").textContent;
    el("restart").click();
    return { first, checkpoint, end, retained, locked, history, testing,
      reset: el("checkpoint").textContent, error: el("error").textContent };
  });
  assert.equal(result.error, "");
  assert.match(result.first, /Week 16\/52/);
  assert.match(result.checkpoint, /Week 16 checkpoint: .*% uptime .* features\/week/);
  assert.equal(result.retained, result.checkpoint);
  assert.match(result.end, /Week 52\/52/);
  assert.ok(result.locked);
  assert.match(result.history, /feature-\d+-\d+: (mona|ducky) \(\d+ h\)/);
  assert.match(result.testing, /\b0 test runner h/);
  assert.equal(result.reset, "");
});

cityTest("Going Viral previews a trigger, deploys to shadow, then activates without losing the asset", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/going-viral.html?seed=7` });
  await loaded;
  const result = await evaluate(({ document, Event }) => {
    const el = id => document.getElementById(id);
    const change = (id, value) => {
      el(id).value = value;
      el(id).dispatchEvent(new Event("change", { bubbles: true }));
    };
    change("target", "notes");
    change("trigger", "workflow_dispatch");
    const sample = el("sample").textContent;
    change("trigger", "issues");
    el("apply").click();
    const pending = el("stage").textContent;
    el("advance").click();
    el("advance").click();
    const shadow = el("asset").textContent;
    change("action", "production");
    el("apply").click();
    return { sample, pending, shadow, stage: el("stage").textContent, history: el("history").textContent,
      error: el("error").textContent, city: !!document.querySelector("#city canvas") };
  });
  assert.equal(result.error, "");
  assert.ok(result.city);
  assert.match(result.sample, /issues → filtered.*\nworkflow_dispatch → matched/);
  assert.match(result.pending, /design · shadow/);
  assert.match(result.shadow, /0 delivered.*1 attempts/);
  assert.match(result.stage, /production/);
  assert.match(result.history, /push.*notes-2.yml mona/);
  const replay = waitForNavigation();
  const config = encodeURIComponent(JSON.stringify({ policy: "manual", gameVersion: 3, repetition: 1 }));
  await send("Page.navigate", { url: `${origin}/going-viral.html?seed=7&days=5&policy=${config}` });
  await replay;
  const restart = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    const locked = ["apply", "advance", "jump", "save"].every(id => el(id).disabled);
    const cutoff = el("clock").textContent;
    el("restart").click();
    return { locked, cutoff, reset: el("clock").textContent, error: el("error").textContent,
      playing: !el("advance").disabled, settings: JSON.parse(el("definition").textContent).settings };
  });
  assert.equal(restart.error, "");
  assert.ok(restart.locked && restart.playing);
  assert.match(restart.cutoff, /Week 5/);
  assert.match(restart.reset, /Week 2/);
  assert.equal(restart.settings.repetition, 1);
});

cityTest("The Automation Tax shows a reviewed push, restructuring debt and paid recovery", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/automation-economics.html?seed=7` });
  await loaded;
  const result = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    function choose(action) {
      const card = el("tasks").children[1];
      card.querySelector("select").value = action;
      card.querySelector("button").click();
    }
    choose("actions");
    const pending = el("tasks").children[1].textContent;
    el("month").click();
    const debt = el("tasks").children[1].textContent;
    choose("maintain");
    el("month").click();
    const repaired = el("tasks").children[1].textContent, hours = el("hours").textContent;
    const pushes = JSON.parse(el("bom").textContent).filter(e => e.action === "push");
    el("reset").click();
    return { pending, debt, repaired, hours, pushes, clock: el("clock").textContent, error: el("error").textContent };
  });
  assert.equal(result.error, "");
  assert.match(result.pending, /Change in progress/);
  assert.match(result.debt, /restructure/);
  assert.match(result.repaired, /No backlog/);
  assert.match(result.hours, /[1-9]\d* h upkeep/);
  assert.equal(result.pushes.length, 2);
  assert.ok(result.pushes.every(e => e.branch === "main" && e.path.endsWith(".yml") && e.reviewers.length));
  assert.match(result.clock, /Week 2 /);
});

cityTest("governor replays the same seed with a new quota, explains a decision and injects a surge", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/security-governor.html?seed=7` });
  await loaded;
  const result = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    const first = el("delivered").textContent;
    el("controller").value = "fixed";
    el("policy").elements.namedItem("quota").value = "1";
    el("policy").requestSubmit();
    const next = el("delivered").textContent, challenge = el("challenge").textContent;
    const receipt = el("effect").textContent;
    el("earlier").click();
    el("shock").click();
    return { first, next, challenge, receipt, day: el("clock").textContent, scenario: el("scenario").value,
      error: el("error").textContent };
  });
  assert.equal(result.error, "");
  assert.notEqual(result.first, result.next);
  assert.equal(result.first.split("/")[1], result.next.split("/")[1]);
  assert.match(result.challenge, /Won/);
  assert.match(result.receipt, /credits/);
  assert.match(result.day, /Day 175/);
  assert.equal(result.scenario, "surge");
});

cityTest("control room scrubs and compares policies on one enterprise with session evidence", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/agent-arms-race.html?seed=7` });
  await loaded;
  const result = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    const initial = el("tracks").textContent;
    el("earlier").click();
    const earlier = el("clock").textContent;
    el("later").click();
    const replay = el("tracks").textContent;
    el("preset").value = "Independent";
    el("preset").onchange();
    el("policy").requestSubmit();
    return { initial, earlier, replay, error: el("error").textContent, active: el("active").textContent,
      baseline: el("baseline").textContent, trace: el("trace").textContent, bom: el("bom").textContent };
  });
  assert.equal(result.error, "");
  assert.equal(result.initial, result.replay);
  assert.match(result.earlier, /Day 77/);
  assert.equal(result.active, "Independent");
  assert.equal(result.baseline, "Symmetric");
  assert.match(result.trace, /inspection/);
  assert.match(result.bom, /parentSession/);
});

cityTest("enterprise procurement seals the answer key until cutoff and resets it on replay", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/security-marketplace.html` });
  await loaded;
  const result = await evaluate(({ document }) => {
    const el = id => document.getElementById(id);
    el("policy").elements.sponsors.value = "2";
    el("policy").requestSubmit();
    el("step").click();
    const first = el("counts").textContent;
    const sealed = el("reveal").disabled && !el("evaluation").textContent;
    el("finish").click();
    const participants = el("people").textContent;
    const ledger = el("ledger").textContent;
    el("reveal").click();
    const evaluation = el("evaluation").textContent;
    el("evaluation").querySelector("button").click();
    const trace = el("trace").textContent;
    el("reset").click();
    el("step").click();
    return { first, sealed, participants, ledger, evaluation, trace, replay: el("counts").textContent,
      hidden: el("evaluation").hidden && !el("evaluation").textContent };
  });
  assert.ok(result.sealed && result.hidden);
  assert.equal(result.first, result.replay);
  assert.match(result.participants, /[1-9]\d* participants/);
  assert.match(result.ledger, /Port 30\/30/);
  assert.match(result.evaluation, /non-sponsors/);
  assert.match(result.trace, /report/);
});

cityTest("shared build selection follows the receipt across views and commitment unlocks comparison", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html?cityTime&arm=Shared&seed=6#shared-build` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const main = document.querySelector("main");
    const button = title => [...main.querySelectorAll("button")].find(b => b.textContent === title);
    for (let i = 0; i < 300 && !button("Commit response"); i++) await new Promise(resolve => setTimeout(resolve, 25));
    main.querySelector('[aria-label="Physical execution"] button:nth-of-type(2)').click();
    const synced = main.querySelectorAll(".build-paths [aria-pressed=true]").length;
    const blind = !button("Reveal ground truth") && !main.querySelector("table");
    button("Commit response").click();
    const locked = !button("Commit response");
    button("Reveal ground truth").click();
    const rows = main.querySelectorAll("tbody tr").length;
    const cutoff = main.querySelector('input[type="range"]');
    cutoff.value = "0";
    cutoff.dispatchEvent(new Event("input"));
    const empty = !main.querySelector('[aria-label="Physical execution"] button');
    button("Restart case").click();
    return { synced, blind, locked, rows, empty, reset: !main.querySelector("table") };
  });
  assert.deepEqual(result, { synced: 3, blind: true, locked: true, rows: 5, empty: true, reset: true });
});

cityTest("blind desk locks a player claim before revealing the graph and clears it on historical replay", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html?cityTime&arm=Complete&seed=6#blind-investigator` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const main = document.querySelector("main");
    const button = title => [...main.querySelectorAll("button")].find(b => b.textContent === title);
    for (let i = 0; i < 300 && !button("Query next"); i++) await new Promise(resolve => setTimeout(resolve, 25));
    button("Query next").click();
    button("Attribute").click();
    button("Contain").click();
    const blind = !button("Reveal ground truth") && !main.textContent.includes("anchor@");
    button("Commit conclusions").click();
    const locked = !button("Attribute") && !main.textContent.includes("anchor@");
    button("Reveal ground truth").click();
    const revealed = main.textContent.includes("anchor@1.0.1") && main.textContent.includes("Correct attribution");
    main.querySelector('[aria-label="Historical cutoff"]').value = "0";
    button("Start fresh at cutoff").click();
    return { blind, locked, revealed, fresh: !main.textContent.includes("anchor@") && !main.textContent.includes("disclosed") };
  });
  assert.deepEqual(result, { blind: true, locked: true, revealed: true, fresh: true });
});

cityTest("epidemic investigation links a warning tile to an employee and preserves the twin cutoff", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html?cityTime&arm=Shared+desk&seed=7#phishing-epidemic` });
  await loaded;
  const result = await evaluate(async w => {
    const find = selector => w.document.querySelector(selector);
    for (let i = 0; i < 300 && !find(".evidence tbody tr"); i++) await new Promise(resolve => setTimeout(resolve, 25));
    const choose = (label, value) => {
      const input = find(`[aria-label="${label}"]`);
      input.value = value;
      input.dispatchEvent(new Event(input.type === "range" ? "input" : "change"));
    };
    const title = () => find("article h2").textContent;
    const follow = (selector, text) => [...w.document.querySelectorAll(`${selector} button`)]
      .find(button => button.textContent.includes(text)).click();
    choose("Case", "case-12");
    choose("Evidence cutoff", "8295");
    choose("Find resident or tile", "npc-5.0");
    const recipient = title();
    choose("Find resident or tile", "house:warning");
    const hidden = find(".evidence").textContent.includes("customer-exposure");
    find('input[type="checkbox"]').click();
    const warning = title();
    const revealed = find(".evidence").textContent.includes("customer-exposure");
    choose("Find resident or tile", "npc-11.0");
    const employee = title();
    follow("article", "team-lesson");
    choose("Evidence cutoff", "8280");
    const linked = [find('[aria-label="Case"]').value, find("article small").textContent,
      find('.evidence [aria-pressed="true"]').textContent];
    choose("Case", "case-23");
    follow(".evidence", "npc-15.0 · → npc-19.10");
    const interpretation = find("article").textContent;
    follow("article", "questioned · npc-19.10");
    follow("article", "encounter · npc-19.10");
    const cue = find("article p").textContent;
    choose("Case", "case-12");
    choose("Evidence cutoff", "8295");
    choose("Enterprise", "benign");
    return { recipient, warning, employee, hidden, revealed, linked, interpretation, cue, cutoff: find("input[type=range]").value,
      benign: find(".evidence").textContent.includes("customer-exposure") };
  });
  const { linked, interpretation, cue, ...rest } = result;
  assert.equal(linked[0], "case-3");
  assert.match(linked[1], /case-3$/);
  assert.match(linked[2], /^team-lesson/);
  assert.match(interpretation, /sent reassurance.*Interpreted as concern .*0\.756/);
  assert.match(cue, /Suspicious cue: no/);
  assert.deepEqual(rest, { recipient: "understood · npc-5.0", warning: "warning · responder-1", employee: "acted · npc-11.0",
    hidden: false, revealed: true, cutoff: "8295", benign: false });
});

cityTest("epidemic investigation counts people, not repeated warning actions", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html?cityTime&arm=Early+warning&seed=7#phishing-epidemic` });
  await loaded;
  const result = await evaluate(async w => {
    const find = selector => w.document.querySelector(selector);
    for (let i = 0; i < 300 && !find(".evidence tbody tr"); i++) await new Promise(resolve => setTimeout(resolve, 25));
    const subject = find('[aria-label="Case"]');
    subject.value = "case-7";
    subject.dispatchEvent(new Event("change"));
    const actions = [...w.document.querySelectorAll(".evidence button")].filter(b => b.textContent.startsWith("acted ·"));
    return [actions.length, find(".investigation + p").textContent];
  });
  assert.equal(result[0], 11);
  assert.match(result[1], /10 acted/);
});

cityTest("forecast dashboard compares paired paths and replays the chosen reference town", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html?cityTime#forecast` });
  await loaded;
  const result = await evaluate(async w => {
    const find = selector => w.document.querySelector(selector);
    async function wait(fn) {
      for (let i = 0; i < 2000 && !fn(); i++) await new Promise(resolve => setTimeout(resolve, 40));
      if (!fn()) throw new Error(w.document.body.innerText.slice(0, 500));
    }
    await wait(() => find(".primary"));
    find(".primary").click();
    await wait(() => find('[aria-label="Matched scenarios"] tbody tr'));
    const row = find('[aria-label="Matched scenarios"] tbody tr');
    const expected = Number(row.cells[3].textContent);
    const plot = !!find("svg.plot polygon");
    const effects = find('[aria-label="Sensitivity tornado"] tbody').children.length;
    row.querySelector("summary").click();
    row.querySelectorAll("button")[1].click();
    await wait(() => w.town?.viewer?.world.playbooks.room().now === 41 * 3600);
    const { world } = w.town.viewer;
    return { plot, effects, expected, actual: world.model.entities.filter(e => e.kind === "pull" && e.state === "open").length };
  });
  assert.ok(result.plot && result.effects > 0);
  assert.equal(result.actual, result.expected);
}, null, 120000);

cityTest("Clover registers and runs a study locally; the dashboard shares inputs, not results", async ({ evaluate, send, waitForNavigation }) => {
  const result = await evaluate(async ({ document }) => {
    document.querySelector(".clover-toggle").click();
    const input = document.querySelector(".clover-line input");
    const chat = async text => {
      input.value = text;
      input.form.requestSubmit();
      const log = document.querySelector(".clover-log");
      for (let i = 0; i < 500 && /^(Loading studies|Running )/.test(log.lastElementChild.textContent); i++)
        await new Promise(resolve => setTimeout(resolve, 20));
      return log.lastElementChild.textContent;
    };
    const created = await chat("/studies create small dummy 7");
    const duplicate = await chat("/studies create small dummy 19");
    const list = await chat("/studies");
    const run = await chat("/studies run small");
    return { created, duplicate, list, run, href: document.querySelector(".clover-log > :last-child a")?.href };
  });
  assert.match(result.created, /Registered locally/);
  assert.match(result.duplicate, /already registered/);
  assert.match(result.list, /small: dummy/);
  assert.match(result.run, /waiting 5.*\n.*waiting 0/);
  const checkDock = async () => {
    const report = await evaluate(async ({ document, town, RepoTown }) => {
      const dock = document.querySelector(".ccity-dashboard");
      for (let i = 0; i < 300 && !dock.querySelector('[data-panel="trials"] tbody'); i++)
        await new Promise(resolve => setTimeout(resolve, 20));
      const select = dock.querySelector("select");
      if (!select) throw new Error(dock.textContent);
      select.value = "waiting";
      select.dispatchEvent(new Event("change"));
      const values = () => Array.from(dock.querySelectorAll('[data-panel="comparison"] b'), el => el.textContent);
      for (let i = 0; i < 200 && values()[0] !== "5"; i++) await new Promise(resolve => setTimeout(resolve, 20));
      const snapshot = await RepoTown.query(town.viewer.debugId, { what: "dashboardSnapshot", ref: "repotown.studies:results" });
      return { open: dock.open, values: values(), metric: snapshot.variables.metric, errors: snapshot.results.map(row => row.error),
        widths: [...dock.querySelectorAll(".ccity-mean-bars .track span")].map(bar => bar.style.width),
        intervals: dock.querySelectorAll(".ccity-mean-ci, .ccity-mean-details").length,
        trials: snapshot.results.find(row => row.panel === "trials").rows.map(row => [row.seed, row.value]),
        range: !!dock.querySelector('input[type="range"]') };
    });
    assert.deepEqual(report, { open: true, values: ["5", "0"], metric: "waiting", errors: [null, null, null],
      widths: ["100%", "0%"], intervals: 0,
      trials: [[7, 5], [7, 0]], range: false });
  };
  await checkDock();
  const open = async () => {
    const loaded = waitForNavigation();
    await send("Page.navigate", { url: result.href });
    await loaded;
    return evaluate(async ({ document }) => {
      for (let i = 0; i < 100 && !document.querySelector(".primary"); i++) await new Promise(resolve => setTimeout(resolve, 20));
      return document.body.textContent;
    });
  };
  assert.match(await open(), /Download results/);
  assert.deepEqual(await evaluate(({ document }) => Array.from(document.querySelectorAll("tbody tr"),
    row => row.lastElementChild.textContent)), ["5", "0"]);
  await evaluate(({ localStorage }) => localStorage.clear());
  const blank = waitForNavigation();
  await send("Page.navigate", { url: "about:blank" });
  await blank;
  const fresh = await open();
  assert.match(fresh, /Register study/);
  assert.doesNotMatch(fresh, /Download results/);
  const attempt = await evaluate(async ({ document }) => {
    document.querySelector(".primary").click();
    for (let i = 0; i < 500 && !document.querySelector(".explore"); i++) await new Promise(resolve => setTimeout(resolve, 20));
    return document.querySelector(".explore").href;
  });
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: attempt });
  await loaded;
  assert.deepEqual(await evaluate(async w => {
    for (let i = 0; i < 500 && !w.town; i++) await new Promise(resolve => setTimeout(resolve, 20));
    const issues = w.town.viewer.world.model.entities.filter(e => e.kind === "issue");
    return [issues.length, issues.filter(e => e.state === "open").length];
  }), [13, 5]);
});

cityTest("an archived experiment runs in the browser and opens its worker snapshot", async ({ evaluate, send, waitForNavigation }) => {
  const origin = await evaluate(w => w.location.origin);
  const open = async url => {
    const loaded = waitForNavigation();
    await send("Page.navigate", { url });
    await loaded;
  };
  const spec = { id: "placement", template: "waypoint-placement", seeds: [0], arms: ["waypointBacklog"] };
  await open(`${origin}/studies.html#${encodeURIComponent(JSON.stringify(spec))}`);
  const link = await evaluate(async ({ document }) => {
    for (let i = 0; i < 100 && !document.querySelector(".primary"); i++) await new Promise(resolve => setTimeout(resolve, 20));
    document.querySelector(".primary").click();
    for (let i = 0; i < 750 && !document.querySelector(".explore"); i++) await new Promise(resolve => setTimeout(resolve, 20));
    if (!document.querySelector(".explore")) throw new Error(document.querySelector("[role=status]").textContent);
    return document.querySelector(".explore").href;
  });
  await open(link);
  const replay = await evaluate(async w => {
    for (let i = 0; i < 750 && w.document.querySelector("body > [role=status]"); i++) await new Promise(resolve => setTimeout(resolve, 20));
    return [w.town?.viewer.world.model.name, w.document.querySelector("nav").textContent];
  });
  assert.equal(replay[0], "demo/waypoint-placement");
  assert.match(replay[1], /waypointBacklog.*Worker snapshot/);
});

cityTest("study filters open the selected arm and seed at the recorded step", async ({ evaluate, send, waitForNavigation }) => {
  const spec = { id: "short", template: "review-gates", steps: 2, seeds: [101, 103] };
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/studies.html#${encodeURIComponent(JSON.stringify(spec))}` });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    for (let i = 0; i < 100 && !document.querySelector(".primary"); i++) await new Promise(resolve => setTimeout(resolve, 20));
    const run = document.querySelector(".primary"), progress = document.querySelector("progress");
    const cancel = [...document.querySelectorAll(".actions button")].find(button => button.textContent === "Cancel");
    run.click();
    if (!run.disabled || cancel.hidden || progress.hidden) throw new Error("Expected active study controls");
    cancel.click();
    for (let i = 0; i < 100 && run.disabled; i++) await new Promise(resolve => setTimeout(resolve, 20));
    if (run.disabled || !cancel.hidden || !progress.hidden || document.querySelector("[role=status]").textContent !== "Study cancelled.")
      throw new Error("Cancelling should reset the study controls");
    run.click();
    for (let i = 0; i < 500 && !document.querySelector(".explore"); i++) await new Promise(resolve => setTimeout(resolve, 20));
    const all = [...document.querySelectorAll("tbody tr")];
    const whisker = document.querySelector(".ccity-mean-ci");
    const fill = whisker.parentElement.querySelector("span").getBoundingClientRect();
    const { left, right } = whisker.getBoundingClientRect();
    if (!(fill.width > 0 && left < fill.right && fill.right < right))
      throw new Error("Expected the confidence interval to span the mean bar's endpoint");
    const details = whisker.closest("article").querySelector("details");
    if (details.open) throw new Error("Interval details should start collapsed");
    details.querySelector("summary").click();
    if (!details.innerText.includes("n=2") || !details.innerText.includes("95% CI") || details.querySelector("svg"))
      throw new Error("Expected sample counts and interval limits without a second chart");
    const [arm, seed] = document.querySelectorAll("select");
    arm.value = "Two approvals";
    arm.dispatchEvent(new Event("change"));
    const filtered = document.querySelectorAll("tbody tr").length;
    seed.value = "103";
    seed.dispatchEvent(new Event("change"));
    const rows = document.querySelectorAll("tbody tr");
    if (!all.includes(rows[0]) || !details.open || document.querySelector(".actions small").textContent !== "1 of 4")
      throw new Error("Filtering should retain the matching row and expanded chart while updating the count");
    return { counts: [all.length, filtered, rows.length], href: rows[0].querySelector("a").href,
      metrics: Array.from(rows[0].cells).slice(3).map(cell => Number(cell.textContent.replaceAll(",", ""))) };
  });
  assert.deepEqual(result.counts, [4, 2, 1]);
  const replay = waitForNavigation();
  await send("Page.navigate", { url: result.href });
  await replay;
  const actual = await evaluate(async w => {
    for (let i = 0; i < 500 && w.document.querySelector("body > [role=status]"); i++) await new Promise(resolve => setTimeout(resolve, 20));
    const { world, timeTravel } = w.town.viewer;
    const { now, stats } = world.playbooks.snapshot();
    const open = world.model.entities.filter(e => e.kind === "pull" && e.state === "open").length;
    return { timeTravel, now, seed: world.game.seed, metrics: [stats.merges, open, stats.reviews, stats.reviewSeconds, stats.defectiveMerges] };
  });
  assert.deepEqual(actual, { timeTravel: true, now: 25 * 3600, seed: 103, metrics: result.metrics });
});

for (const [template, columns, arms] of [
  ["gameplay-balance", ["arrived", "merged", "interventions", "autonomous", "spent"]],
  ["player-mastery", ["independent", "assisted", "transfer", "system", "confidence"]],
  ["organizational-leverage", ["arrived", "completed", "qualified", "interventions", "spent", "wallet", "autonomousDays"],
    ["Manual", "Automated", "Expert"]],
  ["adaptive-director", ["arrived", "qualified", "remaining", "offers", "applied", "won", "spent"],
    ["Fixed", "Adaptive", "Assigned"]],
  ["adaptive-players", ["qualified", "automated", "remaining", "learning", "trust", "spent"],
    ["Explorer static", "Explorer learning"]],
]) {
  cityTest(`${template} slide replays the CLI policies and resets the automated town`, async browser => {
    await replaySlide(browser, template, columns, arms);
  });
}

async function replaySlide({ evaluate, send, waitForNavigation }, template, columns, arms) {
  const sample = await resolveStudy({ id: "handoff", template, seeds: [101], arms });
  const rows = await runTrials(sample.design, sample.url, 3);
  const url = await evaluate(w => {
    w.localStorage.setItem("repotown:mastery", "untouched");
    return w.location.origin + "/cracktro/index.html#com-";
  }) + template;
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const step = (action, day) => evaluate(async ({ document }, action, day, template) => {
    const slide = document.querySelector(`[data-slide-scope="com-${template}"]`);
    if (action) [...slide.querySelectorAll("button")].find(b => b.textContent === action).click();
    const status = slide.querySelector('[role="status"]');
    for (let n = 0; n < 500; n++) {
      if (status.textContent.endsWith(`Day ${day} of 14`)) {
        const world = slide.querySelector("iframe").contentWindow.town.viewer.world;
        const side = slide.querySelector(".rt-side");
        if (template === "adaptive-players" && side.scrollHeight > side.clientHeight + 1)
          throw new Error("Player trajectories overflow the slide");
        return { frame: world.frame, errors: world.errors, spent: world.economy().spent,
          series: Array.from(slide.querySelectorAll(".history .series"), line =>
            Array.from(line.querySelectorAll("span"), bar => Number(bar.textContent))),
          rows: Array.from(slide.querySelectorAll("tbody tr"), row => Array.from(row.cells).slice(1).map(cell => cell.textContent)) };
      }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(status.textContent);
  }, action, day, template);
  const start = await step("", 0);
  const first = await step("Step 1 day", 1);
  assert.equal(first.frame, 600);
  const series = template === "adaptive-players" ? ["qualified", "automated"].flatMap(key =>
    rows.map(({ state }) => JSON.parse(state.trajectory).map(point => point[key]))) : [];
  assert.deepEqual(first.series, series.map(line => line.slice(0, 1)));
  assert.deepEqual(await step("Finish", 14), { frame: 8400, errors: [], spent: rows.at(-1).state.spent,
    series, rows: rows.map(({ state }) => columns.map(key =>
      key === "learning" || key === "trust" ? `${Math.round(state[key] * 100)}%` : String(state[key]))) });
  assert.deepEqual(await step("Reset study", 0), start);
  assert.equal(await evaluate(w => w.localStorage.getItem("repotown:mastery")), "untouched");
}

cityTest("Price of Success steps the live town and both workers to the CLI cutoff", async ({ evaluate, send, waitForNavigation }) => {
  const { design, url } = await resolveStudy({ id: "replay", template: "price-of-success",
    seeds: [101], arms: ["Viral", "Growth"], steps: 1 });
  const expected = await runTrials(design, url, 2);
  const target = await evaluate(w => w.location.origin + "/cracktro/index.html#com-price-of-success");
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: target });
  await loaded;
  const read = (action, day) => evaluate(async ({ document }, action, day) => {
    const slide = document.querySelector('[data-slide-scope="com-price-of-success"]');
    const status = slide.querySelector('[role="status"]');
    if (action) [...slide.querySelectorAll("button")].find(el => el.textContent === action).click();
    for (let i = 0; i < 500 && !status.textContent.includes(`Day ${day} of`); i++) {
      if (status.textContent.includes("failed")) throw new Error(status.textContent);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    const world = slide.querySelector("iframe").contentWindow.town.viewer.world;
    return { status: status.textContent, now: world.playbooks.room().now, active: world.playbooks.adoption().metrics.active,
      counts: Array.from(slide.querySelectorAll("tbody tr")).slice(1, 8).map(row =>
        Array.from(row.cells).slice(1).map(cell => Number(cell.textContent))) };
  }, action, day);
  const initial = await read("", 0);
  assert.deepEqual(await read("Step 1 day", 1), {
    status: "Seed 101 · Day 1 of 28", now: 32400 + 86400, active: expected[0].state.active,
    counts: ["acquired", "active", "churned", "reports", "open", "merges", "debt"].map(k => expected.map(r => r.state[k])),
  });
  assert.deepEqual(await read("Reset", 0), initial);
});

cityTest("Cost of Change replays the same ID request in the slide, worker and Explorer", async ({ evaluate, send, waitForNavigation }) => {
  const spec = { id: "format", template: "cost-of-change", seeds: [101], steps: 2 };
  const { design, url } = await resolveStudy(spec);
  const trials = await runTrials(design, url, 2);
  const states = Object.fromEntries(trials.map(t => [t.arm, t.state]));
  const origin = await evaluate(w => w.location.origin);
  async function open(path) {
    const loaded = waitForNavigation();
    await send("Page.navigate", { url: origin + path });
    await loaded;
  }
  await open("/cracktro/index.html#com-cost-of-change");
  const change = (action, month, seed = 101) => evaluate(async ({ document }, action, month, seed) => {
    const slide = document.querySelector('[data-slide-scope="com-cost-of-change"]');
    const status = slide.querySelector('[role="status"]');
    const click = label => [...slide.querySelectorAll("button")].find(b => b.textContent === label).click();
    if (action === "Seed") {
      const select = slide.querySelector(".rt-tags select");
      select.value = String(seed);
      select.dispatchEvent(new Event("change"));
    } else if (action) click(action);
    for (let i = 0; i < 1000; i++) {
      if (status.textContent.includes("failed")) throw new Error(status.textContent);
      const issue = !action && slide.querySelector(".rt-frame:not([inert]) iframe")?.contentDocument?.querySelector(".ccity-info");
      if (status.textContent === `Seed ${seed} · Month ${month} of 24` && (action || issue?.textContent.includes("Accept string user IDs"))) {
        if (issue) {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const info = issue.getBoundingClientRect();
          const trace = issue.ownerDocument.querySelector("#trace button").getBoundingClientRect();
          const overlap = trace.top < info.bottom && trace.bottom > info.top && trace.left < info.right && trace.right > info.left;
          if (overlap || !info.width || !trace.width || issue.scrollWidth > issue.clientWidth)
            throw new Error("The issue status and trace button must both be readable");
        }
        const side = slide.querySelector(".rt-side");
        if (side.scrollHeight > side.clientHeight + 1) throw new Error("Architecture controls overflow the slide");
        return {
          costs: Array.from(slide.querySelector("tbody tr").cells).slice(1).map(c => c.textContent),
          paid: Array.from(slide.querySelectorAll(".bridges svg"), map => map.querySelectorAll(".paid").length),
          roads: slide.querySelectorAll(".needed").length,
          selected: slide.querySelector('[data-arm][aria-pressed="true"]')?.dataset.arm ?? null,
        };
      }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(status.textContent);
  }, action, month, seed);
  const initial = await change("", 0);
  async function press(key, windowsVirtualKeyCode) {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode });
  }
  const prediction = "Predict which parts of the app need edits to accept string user IDs.";
  const firstChange = "Introduce string IDs and trace the required edits.";
  assert.deepEqual(await evaluate(async ({ CracktroDeck }) => {
    const deck = CracktroDeck.deck();
    const { index, steps } = await deck.whenSettled();
    return [steps, deck.slides[index].describe(...steps, 1)];
  }), [[0, 2], prediction]);
  for (const [key, code, step, announcement] of [
    ["ArrowRight", 39, 1, `Step 1 of 2. ${firstChange}`],
    ["ArrowRight", 39, 2, "Step 2 of 2. Encapsulate the format and replay the same issue against Direct."],
    ["ArrowLeft", 37, 1, `Back to step 1 of 2. ${firstChange}`],
    ["ArrowLeft", 37, 0, `Back to step 0 of 2. ${prediction}`],
  ]) {
    await press(key, code);
    assert.deepEqual(await evaluate(async ({ CracktroDeck }) => {
      const deck = CracktroDeck.deck();
      const { id, steps } = await deck.whenSettled();
      await new Promise(requestAnimationFrame);
      return [id, steps, deck.announcements().at(-1)?.announcement];
    }), ["com-cost-of-change", [step, 2], announcement]);
  }
  const direct = await change("Introduce change", 1);
  assert.equal(direct.paid[0], states.Direct.firstAdapted);
  const replay = await change("Encapsulate and replay", 1);
  assert.deepEqual(replay.costs, [states.Direct, states.Encapsulate].map(s => String(s.firstCost)));
  assert.deepEqual(replay.paid, [states.Direct.firstAdapted, states.Encapsulate.firstAdapted]);
  assert(replay.roads > direct.roads);
  await change("Step 1 month", 2);
  await evaluate(({ document }) => document.querySelector('[data-slide-scope="com-cost-of-change"] .history input').focus());
  for (const [key, windowsVirtualKeyCode, month] of [["Home", 36, 1], ["End", 35, 2], ["ArrowLeft", 37, 1]]) {
    await press(key, windowsVirtualKeyCode);
    assert.deepEqual(await evaluate(({ document, location }) => {
      const slide = document.querySelector('[data-slide-scope="com-cost-of-change"]');
      const scrub = slide.querySelector(".history input");
      return [location.hash, document.activeElement === scrub, scrub.getAttribute("aria-valuetext"), slide.querySelector(".rt-table th").textContent];
    }), ["#com-cost-of-change", true, `Month ${month}`, `Worker rerun · M${month}`]);
  }
  assert.deepEqual((await change("Try adapter", 1)).costs, [states.Direct, states.Adapter].map(s => String(s.firstCost)));
  assert.deepEqual(await change("Reset", 0), initial);
  const shot = await evaluate(w => w.CracktroDeck.deck().capture("com-cost-of-change", { image: false }));
  assert.equal(shot.final, "still");
  assert.ok(shot.text.replace(/\s+/g, " ").includes(`First change (min) ${replay.costs.join(" ")}`));
  assert.deepEqual(await change("Seed", 0, 102), initial);
  await open(`/studies.html?cityTime&arm=Encapsulate&seed=101#${encodeURIComponent(JSON.stringify(spec))}`);
  const replayed = await evaluate(async w => {
    for (let i = 0; i < 1500; i++) {
      const status = w.document.querySelector("body > [role=status]");
      if (!status && w.town?.viewer?.world) {
        const { world, timeTravel } = w.town.viewer;
        const { cost, revision } = world.playbooks.architectureReport();
        return { timeTravel, cost, revision, at: world.production.at, requests: world.productionTruth().metrics.requests };
      }
      if (status?.textContent && status.textContent !== "Loading attempt…") throw new Error(status.textContent);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error("Explorer did not finish replaying the selected attempt");
  });
  const expected = states.Encapsulate;
  assert.deepEqual(replayed, { timeTravel: true, cost: expected.cost, revision: expected.merges,
    at: expected.months * 720, requests: expected.requests });
}, null, 120000);

cityTest("Endless Pull Request tests the objection and replays the player's design in the worker and town", async ({ evaluate, send, waitForNavigation }) => {
  const recipe = new URL("../public/cracktro/studies/endless-pull-request.json", import.meta.url);
  const { default: design } = await import(recipe.href, { with: { type: "json" } });
  const config = { ...design.arms.Maintainer, intervention: "direct", probe: true };
  const [seed] = design.seeds;
  const [cli] = await runTrials({ ...design, arms: { Player: config }, seeds: [seed] }, recipe, 1);
  const origin = await evaluate(w => w.location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${origin}/cracktro/index.html#com-endless-pull-request` });
  await loaded;
  const read = (action, month) => evaluate(async ({ document, CracktroDeck }, action, month) => {
    const slide = document.querySelector('[data-slide-scope="com-endless-pull-request"]');
    const buttons = [...slide.querySelectorAll(".rt-side button")];
    if (action) buttons.find(b => b.textContent === action || b.dataset.design === action).click();
    const status = slide.querySelector("[role=status]");
    for (let i = 0; i < 1000; i++) {
      if (status.textContent.includes("failed")) throw new Error(status.textContent);
      if (status.textContent.endsWith(`Month ${month} of 24`)) {
        const deck = CracktroDeck.deck();
        const { index } = await deck.whenSettled({ timeout: 45000 });
        if (!slide.querySelector(".rt-frame:not([inert]) iframe")?.contentWindow.town?.viewer?.world)
          throw new Error("The live review town did not mount");
        const side = slide.querySelector(".rt-side");
        if (side.scrollHeight > side.clientHeight + 1) throw new Error("Review controls overflow the slide");
        const worker = deck.slides[index].sims.sims.study.latest().state;
        return {
          review: slide.querySelector(".thread").textContent,
          proposals: [...slide.querySelectorAll("[data-design] small")].map(el => el.textContent),
          chosen: slide.querySelector('[data-design][aria-pressed=true]')?.dataset.design ?? null,
          effort: worker.effort,
          rows: [...slide.querySelectorAll("tbody tr")].map(row => [...row.querySelectorAll("td")].map(td => td.textContent)),
        };
      }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(status.textContent);
  }, action, month);
  const initial = await read("", 0);
  assert.match(initial.review, /objects/);
  assert.equal(new Set(initial.proposals).size, 3);
  const tested = await read("Request independent test", 0);
  assert.match(tested.review, /tested: a caller imports private code/);
  assert(tested.effort > initial.effort);
  const first = await read("direct", 1);
  assert.equal(first.chosen, "direct");
  assert.equal(first.review, tested.review);
  const last = await read("Run to month 24", 24);
  assert.equal(last.effort, cli.state.effort);
  assert.deepEqual(last.rows[0], first.rows[0]);
  assert.deepEqual(last.rows[1].map(value => Number(value.replaceAll(",", ""))),
    [cli.state.cost, cli.state.maintenance, cli.state.delivered, cli.state.escaped].map(n => Number(n.toFixed(2))));
  assert.deepEqual(await read("Reset", 0), initial);
}, null, 180000);

cityTest("observability slide switches to matched response workers and clears the rerun", async ({ evaluate, send, waitForNavigation }) => {
  const { design, url } = await resolveStudy({ id: "incident", template: "observability", seeds: [101],
    arms: ["minimal/closed", "targeted/closed", "comprehensive/closed"] });
  const expected = await runTrials(design, url, 2);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: await evaluate(w => `${w.location.origin}/cracktro/#com-observability`) });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const slide = document.querySelector('[data-slide-scope="com-observability"]');
    const select = slide.querySelector("select");
    const button = name => [...slide.querySelectorAll(".rt-side button")].find(b => b.textContent === name && !b.disabled);
    const wait = async fn => {
      for (let i = 0; i < 600 && !fn(); i++) await new Promise(resolve => setTimeout(resolve, 40));
      if (!fn()) throw new Error(slide.querySelector("[role=status]").textContent);
    };
    await wait(() => button("Step 15 min"));
    button("Step 15 min").click();
    await wait(() => slide.querySelector("progress").value === 1);
    select.value = "closed";
    select.dispatchEvent(new Event("change"));
    await wait(() => button("Finish"));
    button("Finish").click();
    await wait(() => button("Rerun") && slide.querySelector("iframe")?.contentWindow.town?.viewer);
    const failures = () => Array.from(slide.querySelectorAll("tbody tr"), row => row.cells[4].textContent);
    const final = failures();
    button("Rerun").click();
    await wait(() => button("Stop"));
    button("Reset").click();
    await wait(() => button("Run"));
    return { final, reset: failures() };
  });
  assert.deepEqual(result.final, expected.map(({ state }) => String(state.failed)));
  assert.deepEqual(result.reset, ["–", "–", "–"]);
}, null, 120000);

for (const { template, arms, metrics, jobs } of [
  { template: "actions-capacity", metrics: ["backlog", "success", "cancellations"], jobs: ["queued", "running", "running"] },
  { template: "enterprise-capacity", arms: ["shared", "dedicated"], metrics: ["criticalMisses", "infrastructure", "value"], jobs: ["queued", "running"] },
]) cityTest(`${template} replays the matched CLI arms and keeps the runner town independent`, async ({ evaluate, send, waitForNavigation }) => {
  const { design, url } = await resolveStudy({ id: "sample", template, seeds: [41], ...(arms && { arms }) });
  const expected = await runTrials(design, url, 2);
  const slideURL = await evaluate(w => w.location.origin) + `/cracktro/#com-${template}`;
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: slideURL });
  await loaded;
  const read = (action, step) => evaluate(async ({ document }, action, step, template) => {
    const slide = document.querySelector(`[data-slide-scope="com-${template}"]`);
    const button = text => [...slide.querySelectorAll("button")].find(b => b.textContent === text);
    if (action) button(action).click();
    for (let i = 0; i < 500; i++) {
      const status = slide.querySelector(".rt-side [role=status]").textContent;
      const world = slide.querySelector("iframe")?.contentWindow.town?.viewer?.world;
      if (status.includes(`Step ${step}/`) && world && (action !== "Dispatch CI" || button("Step jobs"))) {
        const rows = Array.from(slide.querySelectorAll(".rt-side tbody tr"), tr =>
          Array.from(tr.querySelectorAll("td"), td => Number(td.textContent)));
        return { counts: rows.slice(0, 3), jobs: world.runStatus("ci").jobs.map(j => j.state),
          shares: [...slide.querySelectorAll(".rt-side tbody tr")].slice(3).map(row => [...row.querySelectorAll("td")].map(td => td.textContent)) };
      }
      if (/failed|unavailable/i.test(status)) throw new Error(status);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(slide.innerText);
  }, action, step, template);
  const start = await read("", 0);
  const first = await read("Step 30 min", 1);
  const live = await read("Dispatch CI", 1);
  assert.deepEqual(live.jobs.sort(), jobs);
  assert.deepEqual(live.counts, first.counts);
  const end = await read("Finish", design.steps);
  assert.deepEqual(end.counts, metrics.map(key => expected.map(r => Math.round(r.state[key]))));
  if (template === "enterprise-capacity") {
    const organizations = expected.map(r => JSON.parse(r.state.organizations));
    assert.deepEqual(end.shares, ["payments", "platform", "mobile", "research"].map(id =>
      organizations.map(orgs => `${(100 * orgs.find(org => org.id === id).ratio).toFixed(1)}%`)));
  }
  assert.deepEqual(await read("Reset study", 0), start);
});

cityTest("approval study keeps the live town at the two-vote worker cutoff and resets both arms", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => location.origin + "/cracktro/index.html#com-review-gates");
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const read = (action, time) => evaluate(async ({ document }, action, time) => {
    const slide = document.querySelector('[data-slide-scope="com-review-gates"]');
    if (action) [...slide.querySelectorAll("button")].find(b => b.textContent === action).click();
    const status = slide.querySelector('[role="status"]');
    for (let n = 0; n < 500; n++) {
      if (status.textContent.endsWith(time)) {
        const world = slide.querySelector("iframe").contentWindow.town.viewer.world;
        const { stats, now } = world.playbooks.snapshot();
        const rows = Array.from(slide.querySelectorAll("tbody tr"), row =>
          Array.from(row.querySelectorAll("td"), cell => Number(cell.textContent)));
        return { rows, now, town: [stats.reviews, stats.merges, world.model.entities.filter(e => e.kind === "pull" && e.state === "open").length] };
      }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(status.textContent);
  }, action, time);
  const start = await read("", "Monday 09:00");
  assert.deepEqual(start.rows, [[0, 0, 12], [0, 0, 12]]);
  const first = await read("Step 8 hours", "Monday 17:00");
  assert.equal(first.now, 17 * 3600);
  assert.deepEqual(first.town, first.rows[1]);
  const end = await read("Finish", "Tuesday 17:00");
  assert.equal(end.now, 41 * 3600);
  assert.deepEqual(end.town, end.rows[1]);
  assert.ok(end.rows[0][1] > end.rows[1][1]);
  assert.deepEqual(await read("Reset study", "Monday 09:00"), start);
});

cityTest("the interactive study matches the CLI after stepping, finishing and reseeding", async ({ evaluate, send, waitForNavigation }) => {
  const expected = await study(fileURLToPath(new URL("../public/cracktro/studies/dummy.json", import.meta.url)), 2);
  const url = await evaluate(({ location }) => location.origin + "/cracktro/studies/dummy.html");
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const read = (action = "") => evaluate(async ({ document }, action) => {
    const controls = document.querySelector("fieldset");
    if (action === "seed") {
      const select = document.querySelector("select");
      select.value = "19";
      select.dispatchEvent(new Event("change"));
    } else if (action) document.getElementById(action).click();
    const output = document.querySelector("output");
    for (let i = 0; controls.disabled && i < 300; i++) await new Promise(resolve => setTimeout(resolve, 20));
    if (controls.disabled) throw new Error(output.value);
    return [output.value, ...Array.from(document.querySelectorAll("tbody tr"), row =>
      Array.from(row.querySelectorAll("td"), cell => Number(cell.textContent)))];
  }, action);
  const initial = ["Day 0 of 10", [0, 0, 0], [0, 0, 0]];
  assert.deepEqual(await read(), initial);
  for (const seed of [7, 19]) {
    if (seed === 19) assert.deepEqual(await read("seed"), initial);
    assert.equal((await read("step"))[0], "Day 1 of 10");
    assert.deepEqual(await read("finish"), ["Day 10 of 10", ...expected.filter(row => row.seed === seed)
      .map(({ state }) => [state.arrived, state.reviewed, state.waiting])]);
  }
  assert.deepEqual(await read("reset"), initial);
});
