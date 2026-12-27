// Built-in NPC scripts. A script is a generator coroutine run(npc, api) or a hooks object { init, on, run };
// every built-in game can use them.
// Data and clients choose scripts by name and never supply code.
import { HALL } from "./catalog.js";
import { SHODDY } from "./quality.js";
import { agentLoop, copilotPullBody, copilotReadyBody } from "./playbooks/coding.js";
import { ACTION_TARGETS, materialize, REPLAY_BOOKS } from "./playbooks/manifest.js";
import { threshold } from "./playbooks/board.js";
import { createMachine } from "./townbyte/runtime.js";
import { isPages } from "./deployments.js";
import { DAY } from "./economy.js";

// Frames a visitor plays before judging a published game: about four seconds at 30 frames per second.
const PLAYTEST_FRAMES = 120;

/** Plays a published TownByte game headlessly; true when it ran every frame without a runtime error. */
export function playsCleanly(source, revision = null) {
  try {
    const game = createMachine(source, revision);
    for (let i = 0; i < PLAYTEST_FRAMES && !game.finished; i++) game.tick();
    return !game.error;
  } catch {
    return false;
  }
}

const stopsOf = ({ person }) => {
  const home = person.home ?? HALL;
  return [home, ...person.visits.filter(v => v !== home)];
};

// The default: walk a loop from home through every lot the person visits, pausing at each stop.
function* patrol(npc, api) {
  let i = Math.floor(api.random() * stopsOf(npc).length);
  api.place(stopsOf(npc)[i]);
  for (;;) {
    yield api.wait(0.4 + api.random() * 0.8);
    const stops = stopsOf(npc);
    i = (i + 1) % stops.length;
    yield api.walkTo(stops[i]);
  }
}

// Stroll between random buildings anywhere in the city.
function* wander(npc, api) {
  api.place(api.pick(stopsOf(npc)));
  for (;;) {
    const e = api.pick(api.find());
    if (e) yield api.walkTo(e.id);
    yield 0.5 + api.random() * 1.5;
  }
}

// Stand at the first visited lot (or home).
const idle = { init(npc, api) { api.place(npc.person.visits[0] || npc.person.home || HALL); } };

// Review open pull requests: walk to one, approve it unless its checks are red, head back to the branch, repeat.
const reviewer = {
  *run(_npc, api) {
    api.place("branch");
    for (;;) {
      const pr = api.pick(api.find({ kind: "pull", state: "open" }));
      if (pr) {
        yield api.walkTo(pr.id);
        yield api.concentrate(pr.id, "review");
        const now = api.get(pr.id);
        if (now?.checks === "failure" && now.requireCI !== false) api.say("Checks are red");
        else if (now?.state === "open" && (now.review === "approved" || api.approve(now.id))) api.say("LGTM");
        yield 1.5;
      }
      yield api.walkTo("branch");
      yield api.rest(1);
    }
  },
  on: {
    "entity:changed"(_npc, e, api) {
      if (e.kind === "pull" && e.changed.includes("state") && api.get(e.id)?.state === "merged") api.say("Shipped!");
    },
  },
};

// Recheck public evidence on arrival: another developer may have superseded the update.
function* dependencyMaintainer(_npc, api) {
  if (!api.packageEvidence) return;
  for (;;) {
    const { event } = yield api.waitFor("ecosystem:event", ({ event }) => event.type === "failed" && event.name);
    const { pull } = api.packageEvidence(event.name);
    if (!pull || !api.get(pull)) continue;
    yield api.walkTo(pull);
    const current = api.packageEvidence(event.name);
    if (current.pull === pull && current.check === "failed" && api.maintainPackage("report", event.name))
      api.say("Reporting this failed update upstream");
    yield api.rest(1);
  }
}

// Stay at the hall until the lesson starts, then review only the pull the lesson hands us.
function* guide(_npc, api) {
  api.place(api.lot(HALL));
  const { goal, hint } = yield api.waitFor("level:start");
  yield api.walkTo(HALL);
  api.say(hint ?? goal, 5);
  api.emit("level:briefed");
  for (;;) {
    const { id, issue } = yield api.waitFor("level:review");
    const ready = () => {
      const pr = api.get(id);
      return pr?.kind === "pull" && pr.closes === issue && pr.author === "copilot" &&
        pr.state === "open" && pr.review !== "changes" && (pr.checks !== "failure" || pr.requireCI === false) && api.get(issue)?.state === "open";
    };
    if (!ready()) continue;
    api.say("I'll review this one!");
    yield api.walkTo(id);
    yield 1;
    if (!ready() || (api.get(id).review !== "approved" && !api.approve(id))) continue;
    api.say("Looks good to me!");
    yield 1;
    if (ready() && api.merge(id)) api.say("Merged! Great work!");
  }
}

// A developer keeps the features' buildings rising. In order of urgency: approve a blocked floor (reworking it first
// when its health is below SHODDY), merge a floor that is ready, mark a draft ready for review, and now and then
// start a new draft floor on a feature. Otherwise rest at the central plaza.
const floors = (api, test) => api.find(e => e.kind === "pull" && test(e));
function* developer(npc, api) {
  api.place(HALL);
  for (;;) {
    const blocked = floors(api, e => e.stack?.blocked && e.review !== "approved" && (e.checks !== "failure" || e.requireCI === false));
    const ready = floors(api, e => e.stack?.ready);
    const inProgress = new Set(api.npcs().map(n => n.memory.editing));
    const drafts = floors(api, e => e.state === "draft" && !inProgress.has(e.id));
    const features = api.find({ kind: "feature" });
    let job = null;
    if (blocked.length) job = { pr: api.pick(blocked), act: "review" };
    else if (ready.length) job = { pr: api.pick(ready), act: "merge" };
    else if (drafts.length && api.chance(0.6)) job = { pr: api.pick(drafts), act: "ready" };
    else if (features.length && api.chance(0.35)) job = { pr: api.pick(features), act: "build" };
    if (!job) { yield api.walkTo(HALL); yield api.rest(1 + api.random()); continue; }
    yield api.walkTo(job.pr.id);
    const e = api.get(job.pr.id);
    if (!e) continue;
    if (job.act === "review" && e.stack?.blocked && e.review !== "approved") {
      yield api.concentrate(e.id, "review");
      if (e.health != null && e.health < SHODDY && api.requestChanges(e.id)) {
        api.say("Needs work");
        yield 1.5;
        yield api.concentrate(e.id, "repair");
        if (api.repair(e.id)) yield api.concentrate(e.id, "review");
      }
      const pr = api.get(e.id);
      if (pr && (pr.health == null || pr.health >= SHODDY) && api.approve(e.id)) api.say("Approved");
    } else if (job.act === "merge" && e.stack?.ready) { if (api.merge(e.id)) api.say("Merged!"); }
    else if (job.act === "ready" && e.state === "draft") { api.markReady(e.id); api.say("Ready for review"); }
    else if (job.act === "build" && e.kind === "feature") {
      const pr = api.build(e.id);
      if (pr) {
        api.say("New floor");
        npc.memory.editing = pr;
        yield api.concentrate(pr, "code");
        npc.memory.phase = "edit";
        yield 1;
        if (api.get(pr)?.state === "draft") api.edit(pr);
        delete npc.memory.editing;
        delete npc.memory.phase;
      }
    }
    yield api.rest((1 + api.random()) * (job.act === "ready" ? e.debtEffort ?? 1 : 1));
  }
}

// A coding agent the simulation summons when an issue is assigned to its engine (see workflow.js summon): it walks
// from the town hall to the issue's plot and sits on it while it works, as the agent assigned to that task. From
// there it opens a draft pull request that closes the issue, builds it and marks it ready for review, then stands up
// and goes home. It gives up and leaves when the issue is closed, removed or reassigned.
function* coder(npc, api) {
  const issueId = npc.person.visits[0];
  if (api.get(issueId)?.kind === "pull") return yield* revise(npc, api, issueId);
  const mine = () => (e => e?.kind === "issue" && e.state === "open" && e.assignee === npc.person.avatar)(api.get(issueId));
  api.place(api.lot(HALL));
  if (mine()) {
    npc.memory.coding = true;
    api.say("On it!");
    yield api.sit(issueId);
    const durations = { think: 0.5, edit: 0.5 + api.random(), writeTests: 1, build: 0, test: 1, commitPush: 0.5 };
    let pr;
    for (const phase of agentLoop) {
      npc.memory.phase = phase;
      if (phase === "edit") {
        pr = mine() ? api.code(issueId, npc.person.avatar === "copilot" ? copilotPullBody : "", npc.memory.files && api.get(HALL).files) : "";
        if (!pr) break;
        npc.memory.editing = pr;
      }
      if (phase === "build") api.say("Building...", durations.build);
      yield durations[phase];
      if (!mine() || pr && api.get(pr)?.state !== "draft") {
        pr = "";
        break;
      }
      if (phase === "edit") {
        if (!api.edit(pr, npc.memory.files)) { pr = ""; break; }
        durations.build = (3 + api.random() * 2) * (api.get(pr)?.debtEffort ?? 1) - 2;
      }
    }
    delete npc.memory.editing;
    delete npc.memory.phase;
    npc.memory.coding = false;
    if (pr) {
      if (npc.memory.guidance) api.repair(pr);
      const issue = api.get(issueId);
      api.markReady(pr, npc.person.avatar === "copilot" ? copilotReadyBody(issue?.ref || issue?.label || "") : "");
      api.say("Ready for review");
      yield 1.5;
    }
  }
  yield api.enter(HALL);
  api.leave();
}

// Review feedback that mentions the agent brings it back to its own pull request: it walks over, works through the
// same loop beside the building and pushes the changes, which asks for a fresh review. It leaves early if the pull
// request is merged or closed meanwhile.
function* revise(npc, api, pullId) {
  const open = () => ["open", "draft"].includes(api.get(pullId)?.state);
  api.place(api.lot(HALL));
  if (open()) {
    api.say("On it!");
    yield api.walkTo(pullId);
    npc.memory.coding = true;
    npc.memory.editing = pullId;
    const durations = { think: 0.5, edit: 0.5 + api.random(), writeTests: 1, build: 1, test: 1, commitPush: 0.5 };
    for (const phase of agentLoop) {
      npc.memory.phase = phase;
      yield durations[phase] ?? 0.5;
      if (!open()) break;
    }
    delete npc.memory.editing;
    delete npc.memory.phase;
    npc.memory.coding = false;
    if (open() && api.revise(pullId)) {
      api.say("Pushed changes");
      yield 1.5;
    }
  }
  yield api.enter(HALL);
  api.leave();
}

// A coding agent the data places, such as an in-progress Copilot agent task from `gh agent-task list`: it sits on the
// plot of the first issue it visits, the task it works on, or stands by any other building it visits (the pull
// request of a task that closes no issue), and waits at the town hall with nothing to visit. It follows its visits as
// data updates change them.
function* agent(npc, api) {
  api.place(HALL);
  let at = HALL, step = 0;
  for (;;) {
    const e = npc.person.visits.map(v => api.get(v)).find(Boolean), id = e?.id ?? HALL;
    if (id === at) {
      if (at !== HALL && !api.world.live) npc.memory.phase = agentLoop[step++ % agentLoop.length];
      yield 0.5;
      continue;
    }
    delete npc.memory.phase;
    step = 0;
    at = id;
    yield e?.kind === "issue" ? api.sit(id) : api.walkTo(id);
  }
}

// A visitor who lands at the airport once the repository publishes a GitHub Pages site. It plays the deployed
// main.tb and stars the repository, once, the first time it finds a version that runs without errors. A broken or
// unchanged site sends it away to wait for the next deployment. Visitors first arrive over the first ten days.
function* stargazer(npc, api) {
  api.place(HALL);
  const arrival = api.random() * 10 * DAY;
  yield api.until(() => api.time >= arrival);
  for (;;) {
    const site = api.find(e => e.kind === "deployment" && isPages(e.environment) && e.state === "success" && e.sourceRevision)[0];
    if (site && site.sourceRevision !== npc.memory.played && !npc.memory.starred) {
      yield api.walkTo(site.id);
      const now = api.get(site.id), source = now?.files?.find(file => file.path === "main.tb")?.content;
      npc.memory.played = now?.sourceRevision;
      if (source != null && playsCleanly(source, now.sourceRevision) && api.star()) {
        npc.memory.starred = true;
        api.say("Starred!");
      } else api.say(source == null ? "Nothing to play" : "It crashed");
      yield 1.5;
    }
    const e = api.pick(api.find());
    if (e) yield api.walkTo(e.id);
    yield 1 + api.random() * 2;
  }
}

// Patrol, and greet whoever sends a "wave" event (a client's emit carries its client id).
const greeter = {
  run: patrol,
  on: { wave(_npc, e, api) { api.say(`hi ${String(e.client ?? "there").slice(0, 40)}`); } },
};

// Evaluate the offer on the pre-event town. A nudge changes priority, not
// query eligibility, and a failed attempt never blocks the historical log.
export const replay = {
  init(_npc, api) { api.place(HALL); },
  on: {
    "replay:nudge"(npc, { actor, target, action, text, intent }, api) {
      if (actor !== npc.id) return;
      const work = ACTION_TARGETS[action] === "hall" ? HALL : action === "code" ? intent?.closes : target;
      let best;
      if (work) for (const book of REPLAY_BOOKS) {
        for (const rule of materialize(book, api.world.model).rules) {
          if (!rule.targets.has(work) || threshold(rule)) continue;
          const score = rule.targets.get(work) + (rule.action.id === action ? 20 : 0);
          if (!best || best.score < score) best = { book: book.id, action: rule.action.id, score };
        }
      }
      npc.memory.playbook = best?.action === action ? best.book : null;
      const destination = npc.memory.playbook && action !== "chat" ? work : target;
      const chosen = npc.memory.playbook ? best.action : null;
      api.emit("replay:choice", { target, destination, playbook: npc.memory.playbook, action: chosen });
      const applied = !!chosen && !!api.perform(chosen, target, intent, text);
      api.emit("replay:attempt", { target, action, applied, playbook: npc.memory.playbook });
      api.say(npc.memory.playbook ? `${npc.memory.playbook}: ${text}` : text);
      api.walkTo(api.lot(destination) ? destination : HALL);
    },
    "replay:activity"(npc, { actor, target, action, text }, api) {
      if (actor !== npc.id || action) return;
      api.say(text);
      api.walkTo(api.lot(target) ? target : HALL);
    },
  },
};

export default Object.freeze({ patrol, wander, idle, reviewer, greeter, developer, coder, agent, guide, stargazer, dependencyMaintainer });
