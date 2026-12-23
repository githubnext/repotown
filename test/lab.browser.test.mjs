import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("the Lab runs a study in town and opens existing TownSignal results", async ({ evaluate }) => {
  const report = await evaluate(async ({ document, frames2 }) => {
    document.querySelector(".clover-toggle").click();
    const input = document.querySelector(".clover-line input");
    input.value = "/lab";
    input.form.requestSubmit();
    const lab = document.querySelector("dialog.lab");
    const select = lab.querySelector("select");
    select.value = "dummy";
    select.dispatchEvent(new Event("change"));
    lab.querySelector("#lab-run").click();
    const results = lab.querySelector("#lab-results");
    for (let i = 0; i < 300 && results.disabled; i++) await frames2();
    const status = lab.querySelector("#lab-study-status").textContent;
    results.click();
    for (let i = 0; i < 300 && !document.querySelector(".ccity-dashboard[open]"); i++) await frames2();
    return { status, lab: lab.open, dashboard: !!document.querySelector(".ccity-dashboard[open]") };
  });
  assert.deepEqual(report, { status: "dummy: 6 trials complete.", lab: false, dashboard: true });
});

cityTest("Clover drafts a swarm and scenario for explicit review, then launches only synthetic work", async ({ evaluate, send, waitForNavigation }) => {
  const result = await evaluate(async ({ document, town, frames2, localStorage }) => {
    document.querySelector(".clover-toggle").click();
    const input = document.querySelector(".clover-line input");
    const reply = async text => {
      input.value = text;
      input.form.requestSubmit();
      const log = document.querySelector(".clover-log");
      for (let i = 0; i < 180 && !log.lastElementChild?.querySelector("button"); i++) await frames2();
      return log.lastElementChild.querySelector("button");
    };
    const original = town.viewer.model.name;
    const lab = document.querySelector("dialog.lab");
    const swarm = await reply("Create a clockwork swarm");
    swarm.click();
    const beforeSave = {
      preview: lab.querySelector("#lab-preview").textContent,
      saved: localStorage.getItem("repotown.lab.v1"),
      launchHidden: lab.querySelector("#lab-launch").hidden,
    };
    lab.querySelector("#lab-save").click();
    lab.querySelector("#lab-launch").click();
    const status = lab.querySelector("#lab-swarm-status");
    for (let i = 0; i < 300 && !/objective |failed/i.test(status.textContent); i++) await frames2();
    const outcome = status.textContent;
    const tasks = lab.querySelector("#lab-report").textContent;
    lab.close();
    const scenario = await reply("Create a station scenario");
    scenario.click();
    const link = lab.querySelector("#lab-open-scenario");
    const scenarioPreview = lab.querySelector("#lab-preview").textContent;
    const openBeforeSave = link.getAttribute("href");
    lab.querySelector("#lab-save").click();
    return { beforeSave, outcome, tasks, scenarioPreview, openBeforeSave, url: link.href,
      unchanged: town.viewer.model.name === original, saved: [...lab.querySelector("#lab-design").options].map(option => option.value) };
  });
  assert.match(result.beforeSave.preview, /Draft · Swarm: Clockwork/);
  assert.equal(result.beforeSave.saved, null);
  assert.ok(result.beforeSave.launchHidden);
  assert.match(result.outcome, /objective delivered/);
  assert.match(result.tasks, /clock: Merged/);
  assert.match(result.scenarioPreview, /Checks failure/);
  assert.equal(result.openBeforeSave, null);
  assert.deepEqual(result.saved, ["", "clockwork", "station"]);
  assert.ok(result.unchanged);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: result.url });
  await loaded;
  assert.deepEqual(await evaluate(async ({ town }) => {
    await town.viewer.ui.ready;
    const { model, world } = town.viewer;
    return { name: model.name, host: model.host, live: !!world.live, checks: model.byId.get("pull-1").checks,
      saved: JSON.parse(localStorage.getItem("repotown.lab.v1")).length };
  }), { name: "lab/station", host: "", live: false, checks: "failure", saved: 2 });
}, async () => ({ env: { REPO: "octo/demo" }, copilotSdk: async () => ({
  async send(prompt) {
    const design = prompt.includes("swarm")
      ? { kind: "swarm", id: "clockwork", title: "Clockwork", tasks: [{ id: "clock", title: "Repair the clock" }] }
      : { kind: "scenario", id: "station", title: "Station review", pulls: [{ title: "Repair the clock", checks: "failure" }] };
    return { answer: `Here is a draft.\n\`\`\`repotown-lab\n${JSON.stringify(design)}\n\`\`\`` };
  },
  async close() {},
}) }));
