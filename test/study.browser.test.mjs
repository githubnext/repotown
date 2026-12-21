import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { study } from "../scripts/study.mjs";
import { cityTest } from "./city-browser.mjs";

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
      const values = () => Array.from(dock.querySelectorAll('[data-panel="comparison"] strong'), el => el.textContent);
      for (let i = 0; i < 200 && values()[0] !== "5 / 5"; i++) await new Promise(resolve => setTimeout(resolve, 20));
      const snapshot = await RepoTown.query(town.viewer.debugId, { what: "dashboardSnapshot", ref: "repotown.studies:results" });
      return { open: dock.open, values: values(), metric: snapshot.variables.metric, errors: snapshot.results.map(row => row.error),
        trials: snapshot.results.find(row => row.panel === "trials").rows.map(row => [row.seed, row.value]),
        range: !!dock.querySelector('input[type="range"]') };
    });
    assert.deepEqual(report, { open: true, values: ["5 / 5", "0 / 5"], metric: "waiting", errors: [null, null, null],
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
  assert.match(await open(), /Open in-game dashboard/);
  await evaluate(({ localStorage }) => localStorage.clear());
  const blank = waitForNavigation();
  await send("Page.navigate", { url: "about:blank" });
  await blank;
  const fresh = await open();
  assert.match(fresh, /Register study/);
  assert.doesNotMatch(fresh, /Open in-game dashboard/);
  const dashboard = await evaluate(async ({ document }) => {
    document.querySelector(".primary").click();
    for (let i = 0; i < 500 && !document.querySelector('a[href*="#study="]'); i++) await new Promise(resolve => setTimeout(resolve, 20));
    return document.querySelector('a[href*="#study="]').href;
  });
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: dashboard });
  await loaded;
  await checkDock();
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
