import { DAY as GAME_DAY } from "./economy.js";
import { fields, STARTERS, whole } from "./playbooks/manifest.js";
import { objectiveSettings } from "./playbooks/objective.js";
import { DAY } from "./playbooks/settings.js";
import { hash } from "./util.js";
import { createWorld } from "./world.js";

/** @typedef {{id: string, title: string, minutes: number, after: string[]}} Task */
/** @typedef {{id: string, title: string, seed: number}} Design */
/** @typedef {Design & {kind: "scenario", residents: number, issues: string[], pulls: {title: string, checks: "success" | "failure" | "pending"}[]}} Scenario */
/** @typedef {Design & {kind: "swarm", agents: number, reviewers: number, runners: number, days: number, tasks: Task[]}} Swarm */

const slug = /^[a-z][a-z0-9-]{0,31}$/;
const allowedChecks = ["success", "failure", "pending"];
const maxDraftSize = 12 * 1024;
const labFields = ["id", "kind", "title", "seed"];
const taskPrefix = "lab-task:";
const taskRef = id => taskPrefix + id;
const taskName = id => id.slice(taskPrefix.length);

function id(value, at) {
  if (typeof value !== "string" || !slug.test(value)) throw new Error(`${at} needs a lowercase ID (up to 32 characters).`);
  return value;
}

function title(value, at) {
  if (typeof value !== "string" || !value.trim() || value.length > 120 || /[\r\n]/.test(value))
    throw new Error(`${at} needs a single-line title (up to 120 characters).`);
  return value.trim();
}

function list(value, min, max, at) {
  if (!Array.isArray(value) || value.length < min || value.length > max)
    throw new Error(`${at} needs ${min}–${max} entries.`);
  return value;
}

function objective(swarm) {
  const { id, seed, agents, days, tasks } = swarm;
  return objectiveSettings({
    id: `lab:${id}`, policy: "module", version: 1, value: tasks.length, risk: 0, deadline: days * DAY,
    budget: Number.MAX_SAFE_INTEGER, boundary: "merge", join: "required", handoff: 0, concurrency: agents,
    wip: agents, validate: true,
    children: tasks.map(task => ({
      id: taskRef(task.id), required: true, inputs: task.after, outputs: [task.id], contract: task.title,
      version: 1, capabilities: ["ui"], regions: [task.id], effort: 60 * task.minutes,
      model: "standard", profile: "lab", quality: 90, tickets: [Math.floor(hash(`${seed}:${task.id}`) * 100)],
    })),
    edges: tasks.flatMap(task => task.after.map(from => ({
      from: taskRef(from), to: taskRef(task.id), kind: "data", speculate: false, participants: [], invalidate: "change",
    }))),
  });
}

/** @returns {Scenario | Swarm} */
export function labDesign(input) {
  if (!input || typeof input !== "object") throw new Error("Expected a Lab draft object.");
  const { kind } = input;
  const keys = kind === "swarm" ? ["agents", "reviewers", "runners", "days", "tasks"] :
    kind === "scenario" ? ["residents", "issues", "pulls"] : null;
  if (!keys) throw new Error("Lab draft kind must be swarm or scenario.");
  fields(input, [...labFields, ...keys], "Lab draft");
  const { seed = 7 } = input;
  const base = { id: id(input.id, "Draft"), title: title(input.title, "Draft"), seed: whole(seed, 0, 0xffffffff, "Seed") };
  if (kind === "scenario") {
    const { issues: rawIssues = [], pulls: rawPulls = [], residents = 3 } = input;
    const issues = list(rawIssues, 0, 16, "Issues").map((value, i) => title(value, `Issue ${i + 1}`));
    const pulls = list(rawPulls, 0, 16, "Pull requests").map((pull, i) => {
      fields(pull, ["title", "checks"], `Pull request ${i + 1}`);
      const { checks = "pending" } = pull;
      if (!allowedChecks.includes(checks)) throw new Error(`Unknown checks state for pull request ${i + 1}.`);
      return { title: title(pull.title, `Pull request ${i + 1}`), checks };
    });
    if (!issues.length && !pulls.length) throw new Error("Add at least one issue or pull request.");
    return { ...base, kind, issues, pulls, residents: whole(residents, 1, 8, "Residents") };
  }
  const tasks = list(input.tasks, 1, 16, "Tasks").map(task => {
    fields(task, ["id", "title", "minutes", "after"], "Task");
    const { minutes = 45, after = [] } = task;
    const taskId = id(task.id, "Task");
    return { id: taskId, title: title(task.title, taskId), minutes: whole(minutes, 1, 480, `${taskId} minutes`),
      after: list(after, 0, 15, `${taskId} dependencies`).map(value => id(value, "Dependency")) };
  });
  const ids = new Set(tasks.map(task => task.id));
  if (ids.size !== tasks.length) throw new Error("Use a distinct ID for each task.");
  for (const task of tasks) {
    if (new Set(task.after).size !== task.after.length || task.after.some(parent => !ids.has(parent)))
      throw new Error(`${task.id} needs distinct dependencies on known tasks.`);
  }
  const { agents = 2, reviewers = 2, runners = 2, days = 3 } = input;
  const swarm = { ...base, kind, tasks, agents: whole(agents, 1, 8, "Agents"),
    reviewers: whole(reviewers, 1, 4, "Reviewers"), runners: whole(runners, 1, 4, "Runners"),
    days: whole(days, 1, 14, "Days") };
  objective(swarm);
  return swarm;
}

export function parseLabDraft(json) {
  if (json.length > maxDraftSize) throw new Error("Lab draft is too large.");
  return labDesign(JSON.parse(json));
}

export function readLabReply(text) {
  const marker = /^```repotown-lab\b/gm;
  const count = [...text.matchAll(marker)].length;
  if (!count) return null;
  const blocks = [...text.matchAll(/^```repotown-lab[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm)];
  if (count !== 1 || blocks.length !== 1) throw new Error("Clover must return exactly one complete Lab draft.");
  return { text: text.replace(blocks[0][0], "").trim(), design: parseLabDraft(blocks[0][1]) };
}

function crew(prefix, count, avatar) {
  return Array.from({ length: count }, (_, i) => ({ id: `${prefix}-${i + 1}`, avatar, script: "idle" }));
}

/** @param {Scenario} design */
export function scenarioConfig(design) {
  return {
    data: {
      name: `lab/${design.id}`, host: false, people: crew("resident", design.residents, "mona"),
      issues: design.issues.map((title, i) => ({ id: `issue-${i + 1}`, title, number: i + 1 })),
      pulls: design.pulls.map((pull, i) => ({ id: `pull-${i + 1}`, ...pull, number: i + 1 + design.issues.length })),
    },
    game: { game: "town", seed: design.seed },
  };
}

export function runLabSwarm(input, progress = (_day, _days) => {}) {
  const design = labDesign(input);
  if (design.kind !== "swarm") throw new Error("Launch requires a swarm draft.");
  const { id, seed, agents, reviewers, runners, days, tasks } = design;
  const implementers = crew("agent-owner", agents, "ducky");
  const reviewTeam = crew("reviewer", reviewers, "mona");
  const people = [...implementers, ...reviewTeam];
  const world = createWorld({
    name: `lab/${id}`, host: false, people,
    issues: tasks.map(({ id, title }) => ({ id: taskRef(id), title, work: { domain: "ui", regions: [id] } })),
    runs: [{ id: "ci", workflow: { on: ["pull_request", "merge_group", "push"], jobs: ["build", "test"] } }],
  }, {
    game: "town", seed, step: 0.25, simulation: {
      objective: objective(design), meetings: [], requiredReviewers: 1, buildMinutes: 20, runnerSlots: runners,
      developers: Object.fromEntries(people.map(({ id }) => [id, { skills: { ui: 90 }, sessionLimit: 1 }])),
      mergeQueue: { autoEnter: true, buildConcurrency: runners },
    },
  });
  const board = world.playbooks;
  for (const { action, team } of [{ action: "delegate", team: implementers },
    { action: "review", team: reviewTeam }, { action: "repair", team: implementers }]) {
    board.enable(STARTERS.find(book => book.id === `town.${action}`), team.map(person => person.id));
  }
  const perDay = GAME_DAY / world.game.step;
  for (let day = 1; day <= days; day++) {
    for (let tick = 0; tick < perDay; tick++) world.step();
    if (world.errors.length) throw new Error(world.errors[0].message);
    progress(day, days);
  }
  const { lead, criticalPath, children } = board.snapshot().objective;
  return { lead, criticalPath: criticalPath.map(taskName), tasks: children.map(({ id, started, evidence, submitted, pull }) => {
    const pr = world.model.byId.get(pull);
    const state = evidence ? "Merged" : pr?.checks === "failure" ? "Checks failed" : pr?.review === "changes" ? "Changes requested" :
      submitted != null ? "In review or CI" : started != null ? "In progress" : "Not started";
    return { id: taskName(id), state };
  }) };
}
