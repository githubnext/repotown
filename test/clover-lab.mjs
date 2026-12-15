import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { cityTest } from "./city-browser.mjs";

const subjects = ["open issues", "closed issues", "draft PRs", "merged PRs", "failed builds", "running builds"];
const formats = ["text", "trend", "search"];

export function labTasks({ history, next }) {
  const key = task => `${task.subject}:${task.format}`;
  assert.ok(Array.isArray(history) && history.length <= 18);
  const latest = history.filter((row, index) => history.findLastIndex(other => key(other) === key(row)) === index);
  const replay = latest.findLast(row => row.result !== "passed") ?? latest[0] ??
    { subject: "open issues", format: "text", label: "Inbox" };
  assert.ok(Array.isArray(next));
  assert.equal(next.length, 3, "Expected three generated candidates");
  assert.equal(new Set(next.map(task => task.format)).size, 3, "Generate one task per format");
  const recent = new Set(history.slice(-9).map(key));
  for (const task of [replay, ...next]) {
    assert.ok(subjects.includes(task.subject) && formats.includes(task.format));
    assert.match(task.label, /^[A-Za-z][A-Za-z ]{1,19}$/);
    if (task !== replay) {
      assert.ok(!recent.has(key(task)), "Expected a fresh subject/format pair");
      recent.add(key(task));
    }
  }
  const fresh = next.filter(task => task.format !== replay.format);
  const chosen = [replay, ...fresh];
  return chosen.map(({ subject, format, label }) => ({ subject, format, label }));
}

function sample(subject, count) {
  const data = { name: "sample/lab", issues: [], pulls: [], runs: [] };
  for (const [i, name] of subjects.entries()) {
    const state = ["open", "closed", "draft", "merged", "failure", "running"][i];
    for (let n = 0; n < (name === subject ? count : 1); n++) {
      const id = `${state}-${n}`;
      if (i < 2) data.issues.push({ id, title: id, state });
      else if (i < 4) data.pulls.push({ id, title: id, state });
      else data.runs.push({ id, name: id, status: state });
    }
  }
  return `?config=${encodeURIComponent(JSON.stringify({ data }))}`;
}

export function exercise(task, env, copilotSdk, observations) {
  const { subject, format, label } = task;
  const request = {
    text: `a live text readout saying "${label}: N"`,
    trend: `a counter labelled "${label}" with a trend graph`,
    search: `a clickable counter labelled "${label}" backed by a new saved search`,
  }[format];
  const prompt = `/extension On my HUD add ${request} for ${subject}. Use the current count, not a fixed number.`;
  const row = { ...task, result: "startup", elapsedMs: 0, uiReads: 0 };
  observations.push(row);
  cityTest(`${format}: ${subject}`, async ({ send, evaluate, navigate }) => {
    const wait = async (condition, timeout = 10000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        if (await condition()) return true;
        await delay(200);
      }
      return false;
    };
    const visit = async count => {
      await navigate(sample(subject, count));
      assert.ok(await wait(() => evaluate(({ document }) => !!document.querySelector('[aria-label="Chat with Clover"]'))));
      assert.equal(await evaluate(({ RepoTown }) => RepoTown.query("town", "state").live), false);
    };
    const ui = () => evaluate(({ RepoTown }) => RepoTown.query("town", { what: "ui", customOnly: true }));
    await visit(2);
    assert.equal((await ui()).contributions.total, 0);
    await evaluate(({ document }) => document.querySelector('[aria-label="Chat with Clover"]').click());
    assert.equal(await evaluate(({ document }) => document.activeElement.getAttribute("aria-label")), "Message Clover");
    const start = Date.now();
    const requests = () => performance.getEntriesByType("resource")
      .filter(entry => new URL(entry.name).pathname === "/.repotown/clover").length;
    const before = await evaluate(requests);
    await send("Input.insertText", { text: prompt });
    await evaluate(({ document }) => document.querySelector('[aria-label="Clover chat"] button[type=submit]').click());
    const button = (text, click = false) => evaluate(({ document }, text, click) => {
      const target = [...document.querySelectorAll('[aria-label="Clover chat"] button, summary')].find(b => b.textContent === text);
      if (click) target.click();
      return !!target;
    }, text, click);
    const log = () => evaluate(({ document }) => document.querySelector('[aria-label="Clover conversation"]').textContent);
    row.result = "timeout";
    if (!await wait(async () => !(await log()).includes("Thinking…"), 145000)) return;
    row.elapsedMs = Date.now() - start;
    // Each viewer query continues the original POST, including independent review.
    row.uiReads = await evaluate(requests) - before - 1;
    if (!await button("Install extension")) {
      row.result = /unavailable|sign-in|could not reach|SDK not found/i.test(await log()) ? "unavailable" : "no proposal";
      return;
    }
    await button("Review JSON", true);
    const entries = await evaluate(({ document }) => JSON.parse(document.querySelector('[aria-label="Clover chat"] details[open] code').textContent).contributes);
    row.result = "unexpected proposal";
    const widget = entries.find(c => c.point === "hud.widgets")?.widget;
    const picker = entries.find(c => c.point === "picker.views");
    if (entries.length !== (format === "search" ? 2 : 1) || !widget || widget.command ||
        widget.type !== (format === "text" ? "text" : "counter") ||
        format === "search" && (!picker || widget.picker !== picker.id) ||
        format === "trend" && !widget.trend) return;
    if ((await ui()).contributions.total) { row.result = "changed before approval"; return; }
    await button("Install extension", true);
    for (const count of [2, 3]) {
      row.result = count === 2 ? "install failed" : "restore failed";
      if (count === 3) await visit(count);
      if (!await wait(async () => (await ui()).extensions.items.includes("clover.planetarium"))) return;
      const expected = format === "text" ? `${label}: ${count}` : `${count}${label}`;
      row.result = `wrong HUD at ${count}`;
      if (!await wait(() => evaluate(({ document }, format, expected) => [...document.querySelectorAll('[role=list] [role=listitem]')].some(item => {
        const target = item.querySelector("button, [aria-describedby]") ?? item;
        return (format !== "search" || target.matches("button:enabled")) &&
          target.checkVisibility() && target.innerText.replace(/\s/g, "").toLowerCase() === expected;
      }), format, expected.replace(/\s/g, "").toLowerCase()), 2500)) return;
      const snapshot = await ui();
      if (snapshot.diagnostics.total || !snapshot.contributions.items.some(c => c.point === "hud.widgets" && c.visible)) return;
      if (format === "search") {
        row.result = `wrong search at ${count}`;
        if (!snapshot.pickers.items.some(p => p.extension === "clover.planetarium" && p.count === count)) return;
      }
      if (format === "trend") {
        row.result = `wrong trend at ${count}`;
        if (!await evaluate(({ document }, title) => [...document.querySelectorAll('[role=tooltip] [role=img]')].some(chart =>
          chart.getAttribute("aria-label") === title), `${label} trend: ${count}`)) return;
      }
    }
    row.result = "passed";
  }, async t => {
    const cwd = await mkdtemp(join(tmpdir(), "clover-lab-"));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    execFileSync("git", ["init", "-q"], { cwd });
    execFileSync("git", ["remote", "add", "origin", "https://github.com/sample/lab.git"], { cwd });
    await cp(".repotown/skills/extension", join(cwd, ".repotown/skills/extension"), { recursive: true });
    return { cwd, copilotSdk, env: { ...env, REPO: "sample/lab", REPOTOWN_CLOVER_EXTENSIONS_ONLY: "1" } };
  }, 190000);
}
