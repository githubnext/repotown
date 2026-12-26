// Review Gauntlet: a seeded queue of TownByte pull requests whose quality and defects stay hidden until the round ends.
// Each author's quality comes from quality.js and each defect's category from playbooks/defects.json. Nothing here
// tells the player whether a pull request is sound: a merged defect lands on main, and people who later notice
// its symptom file an issue about it.
import { HALL, residentName } from "./catalog.js";
import { SHODDY, defineQuality, sampleHealth } from "./quality.js";
import { fail, random } from "./util.js";
import { toState } from "./workflow.js";
import { DAY } from "./economy.js";
import defects from "./playbooks/defects.json" with { type: "json" };
import catalog from "./levels.contributes.json" with { type: "json" };

/** Catch: knobs at the top are separated by comments so independent pull requests merge without conflicts. */
export const GAUNTLET_SOURCE = catalog.sources.catch.join("\n");

// Each knob is one line a pull request may change. Background comes first so later knobs can refer to it. Defects are authored per category in defects.json; the batch only
// uses categories a knob can express. Good values keep the game playable and readable.
export const KNOBS = Object.freeze([
  { name: "pw", domain: "ui", titles: ["Resize the paddle", "Widen the paddle"], good: [10, 14, 16],
    check: "Check that the paddle is visible and has room to move both ways.",
    defects: { ux: { value: 0, symptom: "The paddle disappeared" },
      correctness: { value: 148, symptom: "The paddle can no longer move" } } },
  { name: "pc", domain: "a11y", titles: ["Recolor the paddle", "Improve paddle contrast"], good: [1, 9, 4],
    check: "Compare the paddle color with the background so the paddle stays visible.",
    defects: { ux: { value: "bg", symptom: "The paddle blends into the background" } } },
  { name: "ps", domain: "ui", titles: ["Tune paddle speed", "Make the paddle snappier"], good: [3, 4],
    check: "Press Left and Right to check that the paddle moves in the expected direction.",
    defects: { correctness: { value: 0, symptom: "The paddle ignores Left and Right" },
      ux: { value: -2, symptom: "Left and Right are reversed" } } },
  { name: "ds", domain: "api", titles: ["Tune drop speed", "Speed up the drops"], good: [1.5, 2],
    check: "Watch a drop fall and check that you have time to move under it.",
    defects: { correctness: { value: 0, symptom: "The drop never falls" },
      perf: { value: 26, symptom: "The drop skips frames and is impossible to follow" } } },
  { name: "dc", domain: "a11y", titles: ["Recolor the drop", "Improve drop contrast"], good: [3, 2, 9],
    check: "Compare the drop color with the background so the drop stays visible.",
    defects: { ux: { value: "bg", symptom: "The drop is invisible" } } },
  { name: "goal", domain: "test", titles: ["Change the winning streak", "Make winning harder"], good: [4, 5],
    check: "Check that winning takes the stated number of consecutive catches.",
    defects: { correctness: { value: 0, symptom: "The game says you won before any catch" },
      config: { value: -1, symptom: "The win banner never goes away" } } },
  { name: "bg", domain: "ui", titles: ["Recolor the background", "Darken the background"], good: [12, 8],
    check: "TownByte palette indices must be integers from 0 to 15.",
    defects: { correctness: { value: 16, symptom: "The game stops with an error" } } },
]);

const DEFAULT_AUTHORS = ["mona", "copilot", "pi", "ducky", "agy", "codex"];

/** Replaces one knob line in a Catch source, keeping every other line intact. */
export function setKnob(source, name, value) {
  const line = new RegExp(`^${name} = .*$`, "m");
  if (!line.test(source)) fail(`Unknown Review Gauntlet knob: ${name}`);
  return source.replace(line, `${name} = ${value}`);
}

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
function weighted(rng, rows) {
  const total = rows.reduce((n, [, w]) => n + w, 0);
  let roll = rng() * total;
  for (const [value, w] of rows) if ((roll -= w) < 0) return value;
  return rows.at(-1)[0];
}

/**
 * A seeded batch of pull requests. Hidden fields (health, defect) belong to the round, never to the town's data.
 * @param {{seed: string, count?: number, authors?: string[], quality?: object, shoddy?: number, spacing?: number, start?: number}} options
 */
export function reviewBatch({ seed, count = 6, authors = [...DEFAULT_AUTHORS], quality, shoddy = SHODDY, spacing = 30, start = 10 }) {
  if (typeof seed !== "string" || !seed) fail("reviewBatch: seed must be a non-empty string");
  if (!Number.isSafeInteger(count) || count < 1 || count > KNOBS.length) fail(`reviewBatch: count must be 1 to ${KNOBS.length}`);
  if (!Array.isArray(authors) || !authors.length) fail("reviewBatch: authors must be a non-empty array");
  const table = defineQuality(quality), rng = random(`gauntlet:${seed}`);
  const knobs = [...KNOBS];
  for (let i = knobs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [knobs[i], knobs[j]] = [knobs[j], knobs[i]];
  }
  return knobs.slice(0, count).map((knob, i) => {
    const author = pick(rng, authors), health = sampleHealth(table, author, rng);
    const categories = Object.entries(defects.mix[knob.domain]).filter(([type, w]) => w > 0 && knob.defects[type]);
    const type = health < shoddy ? weighted(rng, categories) : null;
    const good = pick(rng, knob.good), title = pick(rng, knob.titles);
    return {
      id: `gauntlet-${i + 1}`, author, knob: knob.name, title, health,
      value: type ? knob.defects[type].value : good, fix: good,
      defect: type ? { type, symptom: knob.defects[type].symptom, ...defects.profiles[type] } : null,
      arrive: start + i * spacing,
    };
  });
}

/** Scores decisions in the order the player made them. A streak multiplier rewards consecutive well-judged reviews. */
export function scoreReviews(decisions, rules = {}) {
  const { correct = 100, escaped = -150, needless = -50, step = 0.5, every = 2, max = 3 } = rules;
  let streak = 0, best = 0, score = 0;
  const rows = decisions.map(d => {
    const verdict = d.action === "merge" ? (d.defect ? "escaped" : "correct") :
      d.defect ? "correct" : "needless";
    let points = verdict === "escaped" ? escaped : verdict === "needless" ? needless : 0;
    if (verdict === "correct") {
      points = Math.round(correct * Math.min(max, 1 + Math.floor(streak / every) * step));
      best = Math.max(best, ++streak);
    } else streak = 0;
    score += points;
    return { ...d, verdict, points };
  });
  return { score, rows, bestStreak: best,
    correct: rows.filter(r => r.verdict === "correct").length,
    escaped: rows.filter(r => r.verdict === "escaped").length,
    needless: rows.filter(r => r.verdict === "needless").length };
}

/**
 * Runs one round in a world. People wait for PRs to arrive, rework them when asked, and file issues about defects
 * they notice on main. Returns { state(), result(), dispose() }; result() is null until end() is called.
 * @param {object} world RepoTown world
 * @param {{seed: string, count?: number, authors?: string[], reporters?: string[], shoddy?: number, spacing?: number,
 *   start?: number, quality?: object, rework?: number, notice?: number, rules?: object, by?: string}} options
 */
export function createGauntlet(world, options) {
  const { by = "You", rework = DAY, notice = DAY } = options;
  const reporters = options.reporters ?? world.model.people.map(residentName).filter(Boolean);
  if (!reporters.length) fail("createGauntlet: the town needs people to report problems");
  const batch = reviewBatch({ ...options, quality: options.quality ?? world.game.quality });
  const rng = random(`gauntlet:${options.seed}:world`);
  const pulls = new Map(batch.map(p => [p.id, { ...p, state: "queued", revision: 0, merged: false, needless: false, fixed: null }]));
  const decisions = [], timers = [], problems = [];
  let ended = null;
  const later = (delay, run) => timers.push({ at: world.time + delay, run });
  const source = () => world.model.branch.files?.find(f => f.path === "main.tb")?.content ?? GAUNTLET_SOURCE;
  const files = pull => [{ path: "main.tb", content: setKnob(source(), pull.knob, pull.value) }];

  function publish(pull) {
    const state = world.model.byId.has(pull.id) ? null : toPull(pull);
    if (!state) return;
    const next = toState(world.model);
    next.pulls.push(state);
    world.update(next);
    pull.state = "open";
  }
  const toPull = pull => ({ id: pull.id, title: pull.title, author: pull.author, branch: `${pull.author}/${pull.knob}`,
    state: "open", files: files(pull), body: `Changes \`${pull.knob}\` in main.tb.` });

  function revise(pull) {
    if (world.model.byId.get(pull.id)?.state !== "open") return;
    // An author fixes a defect they were asked about as often as its profile's repair rate allows.
    if (pull.defect && rng() * 100 < pull.defect.repair) {
      pull.value = pull.fix;
      pull.fixed = pull.defect;
      pull.defect = null;
    }
    pull.revision++;
    const state = toState(world.model);
    const row = state.pulls.find(p => p.id === pull.id);
    row.files = files(pull);
    if (row.review === "changes") delete row.review;
    world.update(state);
    world.comment?.(pull.id, "Addressed review feedback. Ready for another look.", pull.author);
    pull.state = "open";
  }

  function report(pull) {
    if (ended || !pull.defect || !pull.merged) return;
    const reporter = pick(rng, reporters);
    const id = world.fileIssue?.({ title: pull.defect.symptom, body: `Playing main: ${pull.defect.symptom.toLowerCase()}.`, about: HALL }, reporter);
    const issue = id && world.model.byId.get(id);
    problems.push({ pull: pull.id, issue: issue?.ref || null, symptom: pull.defect.symptom, by: reporter, at: world.time });
  }

  const off = [
    world.on("pull:reviewed", ({ id, verdict, by: who }) => {
      const pull = pulls.get(id);
      if (!pull || who !== by || verdict !== "changes" || pull.state !== "open" || ended) return;
      decisions.push({ pull: id, action: "changes", defect: pull.defect?.type ?? null, author: pull.author, at: world.time });
      pull.state = "rework";
      if (!pull.defect) pull.needless = true;
      later(rework * (0.75 + rng() / 2), () => revise(pull));
    }),
    world.on("pull:merged", ({ id, by: who }) => {
      const pull = pulls.get(id);
      if (!pull || who !== by || ended) return;
      decisions.push({ pull: id, action: "merge", defect: pull.defect?.type ?? null, author: pull.author, at: world.time });
      pull.state = "merged";
      pull.merged = true;
      // Whether anyone notices depends on how visible the defect category is.
      if (pull.defect && rng() * 100 < pull.defect.notice) {
        later(notice * (0.5 + rng()), () => report(pull));
      }
    }),
    world.on("pull:closed", ({ id, by: who }) => {
      const pull = pulls.get(id);
      if (!pull || who !== by || ended || pull.state === "closed") return;
      decisions.push({ pull: id, action: "close", defect: pull.defect?.type ?? null, author: pull.author, at: world.time });
      pull.state = "closed";
    }),
    world.onStep(() => {
      for (const pull of pulls.values()) if (pull.state === "queued" && world.time >= pull.arrive) publish(pull);
      for (const timer of timers.filter(t => world.time >= t.at)) {
        timers.splice(timers.indexOf(timer), 1);
        timer.run();
      }
    }),
  ];

  return {
    batch,
    get decisions() { return decisions.length; },
    get open() { return [...pulls.values()].filter(p => p.state === "open" || p.state === "rework" || p.state === "queued").length; },
    get done() { return [...pulls.values()].every(p => p.state === "merged" || p.state === "closed"); },
    state() {
      const ready = [...pulls.values()].filter(p => p.state === "open");
      return { arrived: [...pulls.values()].filter(p => p.state !== "queued").length, total: pulls.size,
        ready: ready.length, nextTitle: ready[0]?.title,
        decisions: decisions.length, open: this.open, problems: problems.length, ended: !!ended };
    },
    /** Freezes the round. Defects merged but not yet reported still count as escaped. */
    end() {
      if (ended) return ended;
      const scored = scoreReviews(decisions, options.rules);
      const unresolved = [...pulls.values()].filter(p => p.state !== "merged" && p.state !== "closed").map(p => p.id);
      const explanations = [...pulls.values()].map(pull => {
        const note = explain(pull, problems);
        if (!scored.rows.some(row => row.pull === pull.id && row.verdict !== "correct")) return note;
        const { check } = KNOBS.find(k => k.name === pull.knob);
        return `${note} In main.tb: ${pull.knob} = ${pull.value}. ${check}`;
      }).filter(Boolean);
      ended = { ...scored, unresolved, problems: [...problems], explanations };
      return ended;
    },
    result: () => ended,
    dispose() { for (const stop of off) stop?.(); timers.length = 0; },
  };
}

function explain(pull, problems) {
  const name = `${pull.title} by ${pull.author}`;
  const reports = problems.filter(p => p.pull === pull.id);
  if (pull.merged && pull.defect) {
    return reports.length ? `${name} merged a defect (${pull.defect.type}): ${reports.map(r => `${r.by} filed ${r.issue ? `${r.issue} ` : ""}"${r.symptom}"`).join("; ")}.` :
      `${name} merged a defect (${pull.defect.type}) nobody has reported yet: ${pull.defect.symptom.toLowerCase()}.`;
  }
  if (pull.state === "closed" && pull.defect) return `${name} was closed with a ${pull.defect.type} defect: ${pull.defect.symptom.toLowerCase()}.`;
  if (pull.state === "closed") return `${name} was sound but closed.`;
  if (pull.state !== "merged") return `${name} was still waiting when the round ended${pull.defect ? ` with a ${pull.defect.type} defect` : ", and it was sound"}.`;
  if (pull.needless) return `${name} was sound; requesting changes only sent it back for another review.`;
  if (pull.fixed) return `${name} had a ${pull.fixed.type} defect that its author fixed after review.`;
  return null;
}

// Campaign glue: public/levels.js registers these as the "review-gauntlet" challenge and its metrics.
const rounds = new WeakMap();

export function validateReviewGauntletConfig(config) {
  const allowed = ["count", "start", "spacing", "rework", "notice", "settle"];
  if (Object.keys(config).some(key => !allowed.includes(key)) ||
      !Number.isSafeInteger(config.count) || config.count < 1 || config.count > KNOBS.length) {
    throw new Error(`expected count from 1 to ${KNOBS.length} and supported timing fields`);
  }
  for (const name of ["start", "rework", "notice", "settle"]) {
    if (name === "settle" && config[name] === undefined) continue;
    if (!Number.isFinite(config[name]) || config[name] < 0) throw new Error(`${name} must be a non-negative number`);
  }
  if (!Number.isFinite(config.spacing) || config.spacing <= 0) throw new Error("spacing must be a positive number");
}

/** A challenge controller for registerChallenge. Options come from challenge.config. */
export function reviewGauntletChallenge({ world, level, refresh, finish, mastery }) {
  const options = level.challenge.config;
  const round = createGauntlet(world, { ...options, seed: String(level.config.game.seed) });
  rounds.set(world, round);
  const { settle = DAY } = options;
  let previous = round.state(), settled = null;
  world.onStep(() => {
    if (round.result()) return;
    const current = round.state();
    if (["arrived", "decisions", "open", "ready"].some(key => current[key] !== previous[key])) {
      previous = current;
      refresh();
    }
    // After the last decision, give people a moment to notice what landed on main before the round closes.
    if (round.done && settled === null) settled = world.time + settle;
    if (settled !== null && world.time >= settled) finish();
  });
  return {
    end() {
      const result = round.end();
      round.dispose();
      // Adjudicate only after the hidden scores are final, never during review.
      for (const row of result.rows) {
        const pull = round.batch.find(p => p.id === row.pull);
        const { domain } = KNOBS.find(k => k.name === pull.knob);
        mastery.record({ activity: "judge-change", target: row.pull, domain, attempt: 0,
          tick: Math.round(row.at / world.game.step), difficulty: 2, assistance: null,
          success: row.verdict === "correct", consequence: `${row.action}:${row.verdict}` });
      }
      return result;
    },
    action() {
      const { arrived, total, decisions, open, ready, nextTitle } = round.state();
      return {
        label: `${decisions} decisions · ${ready} ready for review`,
        // The metric reads 0 until the round ends, so show decided pull requests instead of a misleading score.
        progress: `${total - open} of ${total} PRs decided · score hidden`,
        title: level.goal,
        text: level.brief,
        hint: ready ? `${ready} ready for review. Open “${nextTitle}” and try it in Simulator.` :
          !open ? "All pull requests are decided. Watch the town for problems…" :
          open > total - arrived ? "Waiting for revisions. Check the changes again when they return." :
          arrived ? "Caught up! Waiting for the next pull request." :
          "Waiting for the first pull request. Try Catch at Village Hall while you wait.",
        directions: level.changes,
      };
    },
    snapshot: () => ({ gauntlet: round.state(), ...round.result() && mastery.snapshot() }),
    report() {
      const result = round.end();
      return {
        stats: [
          { label: "Best streak", value: result.bestStreak },
          { label: "Undecided pull requests", value: result.unresolved.length },
        ],
        explanations: result.explanations,
      };
    },
  };
}

/** Metrics for registerMetric. Each reads 0 until the round ends so the live display never grades a review. */
const final = (world, read) => () => {
  const result = rounds.get(world)?.result();
  return result ? read(result) : 0;
};
export const reviewGauntletMetrics = Object.freeze({
  reviewScore: world => final(world, r => r.score),
  correctReviews: world => final(world, r => r.correct),
  defectsEscaped: world => final(world, r => r.escaped),
  needlessRejections: world => final(world, r => r.needless),
});
