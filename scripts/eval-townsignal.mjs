import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CopilotClient } from "@github/copilot-sdk";
import { createAnalytics } from "../src/engine/ui/analytics.js";
import { DASHBOARD_API_VERSION } from "../src/engine/ui/dashboard.js";
import { points, validate } from "../src/engine/ui/manifest.js";
import { askClover, cloverConfig, cloverSkills } from "../src/server/clover.mjs";

const extension = "clover.planetarium";
const pulls = [
  { id: "p1", title: "Fix clock", state: "open", health: 72 },
  { id: "p2", title: "Polish map", state: "open", health: 35 },
  { id: "p3", title: "Draft dialogue", state: "draft", health: 10 },
  { id: "p4", title: "Ship menu", state: "merged", health: 90 },
];
const fewerPulls = pulls.filter(pull => pull.id !== "p2");
const note = { id: "inbox", point: "hud.widgets", widget: { type: "text", value: { template: "Inbox: {openIssues}" } } };
const triage = { id: "triage", point: "dashboards", view: { apiVersion: DASHBOARD_API_VERSION, title: "Triage", panels: [
  { id: "pr-count", title: "PR count", type: "stat",
    targets: [{ refId: "A", rawSql: "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'" }] },
] } };

function install(runtime, contributes, id = extension) {
  const { dashboards, metrics } = validate({ version: 1, id, contributes });
  return runtime.dispatch({ op: "replaceExtension", extension: id, dashboards, metrics });
}

function snapshots(runtime, dashboard) {
  return {
    state: (revision, time, rows = pulls) => runtime.dispatch({
      op: "state", simulation: "town", revision, time, tables: { pulls: rows },
    }),
    read(kinds) {
      const snapshot = runtime.dispatch({ op: "dashboardSnapshot", dashboard });
      assert.deepEqual(snapshot.panels.map(panel => panel.kind), kinds);
      for (const panel of snapshot.panels) assert.equal(panel.error, null);
      return snapshot.panels;
    },
  };
}

const cases = [
  {
    name: "live-stat-and-table",
    prompt: "Make a TownSignal dashboard with a stat counting open PRs, then a table showing only their title and health, lowest health first.",
    verify(runtime, contributes, dashboard) {
      assert.equal(contributes.length, 1);
      const { state, read } = snapshots(runtime, dashboard);
      state(1, 0);
      const [stat, table] = read(["stat", "table"]);
      assert.deepEqual(stat.values.map(row => row.value), [2]);
      assert.deepEqual(table.tables.map(table => table.rows), [[["Polish map", "35"], ["Fix clock", "72"]]]);
      state(2, 1, fewerPulls);
      const [updatedStat, updatedTable] = read(["stat", "table"]);
      assert.deepEqual(updatedStat.values.map(row => row.value), [1]);
      assert.deepEqual(updatedTable.tables.map(table => table.rows), [[["Fix clock", "72"]]]);
    },
  },
  {
    name: "historical-window",
    prompt: "/extension Chart the number of open PRs over the last 10 simulation seconds in a dashboard. Take one sample every five seconds.",
    verify(runtime, contributes, dashboard) {
      assert.equal(contributes.length, 2);
      const { state, read } = snapshots(runtime, dashboard);
      for (const [i, time] of [0, 5, 10, 15, 16].entries()) state(i + 1, time, i % 2 ? fewerPulls : pulls);
      const [chart] = read(["timeseries"]);
      assert.deepEqual(chart.series.map(series => series.points.map(({ time, value }) => [time, value])), [[[10, 2], [15, 1]]]);
    },
  },
  {
    name: "edit-with-state-filter",
    prompt: "/extension Keep the existing PR count stat, but give its dashboard an editable variable called state, defaulting to merged instead of open.",
    approved: { version: 1, id: "eval.planetarium", contributes: [note, triage] },
    verify(runtime, contributes, dashboard) {
      assert.equal(contributes.length, 2);
      assert.deepEqual(contributes.find(c => c.id === note.id), note);
      assert.equal(dashboard, "eval.planetarium:triage");
      const { state, read } = snapshots(runtime, dashboard);
      state(1, 0);
      const [stat] = read(["stat"]);
      assert.equal(stat.id, triage.view.panels[0].id);
      assert.deepEqual(stat.values.map(row => row.value), [1]);
      runtime.dispatch({ op: "updateVariables", dashboard, variables: { state: "open" } });
      assert.deepEqual(read(["stat"])[0].values.map(row => row.value), [2]);
    },
  },
];

const token = process.env.COPILOT_GITHUB_TOKEN || process.env.GH_TOKEN;
if (!token) throw new Error("Set COPILOT_GITHUB_TOKEN or GH_TOKEN with access to GitHub Copilot.");
const env = { REPOTOWN_CLOVER_EXTENSIONS_ONLY: "1", REPOTOWN_CLOVER_MODEL: process.env.REPOTOWN_CLOVER_MODEL };
const dir = await mkdtemp(join(tmpdir(), "repotown-townsignal-"));
const root = join(dir, ".repotown", "skills");
const client = new CopilotClient({ mode: "empty", baseDirectory: dir, workingDirectory: dir,
  gitHubToken: token, env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir } });
try {
  await mkdir(join(root, "extension"), { recursive: true });
  await copyFile(new URL("../.repotown/skills/extension/SKILL.md", import.meta.url), join(root, "extension", "SKILL.md"));
  const skills = await cloverSkills(dir);
  for (const { name, prompt, approved, verify } of cases) {
    const runtime = createAnalytics();
    if (approved) install(runtime, approved.contributes, approved.id);
    const turn = { client, env, town: { name: "sample/townsignal", live: false, items: [] },
      queryUi({ what = "ui" }) {
        if (what === "dashboards") return { city: "town", ...runtime.dispatch({ op: "listDashboards" }) };
        if (what === "ui") return { city: "town", points, approved: approved ?? null };
        return { error: `No ${what} data in this fixture` };
      },
    };
    const config = cloverConfig("sample/townsignal", token, root, skills, turn, { env });
    const session = await client.createSession(config).catch(() => {
      throw new Error("Could not start Clover. Check SDK setup and access to the configured Copilot model.");
    });
    const calls = [];
    let outputTokens = null;
    session.on("tool.execution_start", event => calls.push(event.data.toolName));
    session.on("assistant.usage", ({ data }) => {
      if (data.outputTokens != null) outputTokens = (outputTokens ?? 0) + data.outputTokens;
    });
    const start = performance.now();
    let error = null;
    const proposal = await askClover(session, skills, prompt, turn).catch(() => {
      error = "Clover did not finish. Check Copilot access and the configured model.";
      return null;
    });
    const elapsedMs = Math.round(performance.now() - start);
    try {
      if (proposal) {
        assert.ok(proposal.contributes && proposal.summary, "Expected a validated proposal for player review");
        const { dashboards } = install(runtime, proposal.contributes, approved?.id);
        assert.equal(dashboards.length, 1);
        verify(runtime, proposal.contributes, dashboards[0].dashboard);
        assert.equal(calls.filter(tool => tool === "repotown-propose_extension").length, 1, "Expected one proposal attempt");
        const reads = calls.filter(tool => tool === "repotown-ui").length;
        assert.ok(reads >= 1 && reads <= 2, "Expected one or two authoring UI reads");
        assert.ok(calls.filter(tool => tool !== "repotown-validate_extension").length <= 4, "Exceeded four authoring tool calls");
      }
    } catch (failure) {
      error = failure.message;
    } finally {
      await session.disconnect();
      await client.deleteSession(session.sessionId);
    }
    console.log(JSON.stringify({ case: name, model: config.model, passed: error === null, elapsedMs, calls, outputTokens, error }));
    if (error !== null) process.exitCode = 1;
  }
} finally {
  try { await client.stop(); }
  finally { await rm(dir, { recursive: true, force: true }); }
}
