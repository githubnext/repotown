// Built-in NPC scripts. A script is a generator coroutine run(npc, api) or a hooks object { init, on, run };
// every built-in game can use them.
// Data and clients choose scripts by name and never supply code.
import { HALL } from "./catalog.js";
import { blockingFailure } from "./checks.js";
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

// The world still owns scheduling and signals. A script keeps only the locals
// live across a yield, and never replays earlier effects to reach that yield.
function* patrol(npc, api, s = {}) {
  if (s.index == null) {
    s.index = Math.floor(api.random() * stopsOf(npc).length);
    api.place(stopsOf(npc)[s.index]);
  }
  for (;;) {
    if (!s.waiting) {
      s.waiting = true;
      yield api.wait(0.4 + api.random() * 0.8);
    }
    const stops = stopsOf(npc);
    s.index = (s.index + 1) % stops.length;
    s.waiting = false;
    yield api.walkTo(stops[s.index]);
  }
}

// Stroll between random buildings anywhere in the city.
function* wander(npc, api, s = {}) {
  if (!s.pc) api.place(api.pick(stopsOf(npc)));
  for (;;) {
    if (s.pc !== "walking") {
      const e = api.pick(api.find());
      s.pc = "walking";
      if (e) yield api.walkTo(e.id);
    }
    s.pc = "waiting";
    yield 0.5 + api.random() * 1.5;
  }
}

// Stand at the first visited lot (or home).
const idle = { init(npc, api) { api.place(npc.person.visits[0] || npc.person.home || HALL); } };

// Review open pull requests: walk to one, approve it unless its checks are red, head back to the branch, repeat.
const reviewer = {
  *run(_npc, api, s = {}) {
    if (!s.pc) api.place("branch");
    for (;;) {
      if (!s.pc || s.pc === "rest") {
        s.id = api.pick(api.find({ kind: "pull", state: "open" }))?.id;
        s.pc = s.id ? "walking" : "return";
        if (s.id) yield api.walkTo(s.id);
      }
      if (s.pc === "walking") {
        s.pc = "review";
        yield api.concentrate(s.id, "review");
      }
      if (s.pc === "review") {
        const now = api.get(s.id);
        if (now && blockingFailure(now)) api.say("Checks are red");
        else if (now?.state === "open" && (now.review === "approved" || api.approve(now.id))) api.say("LGTM");
        s.pc = "return";
        yield 1.5;
      }
      if (s.pc === "return") {
        s.pc = "home";
        yield api.walkTo("branch");
      }
      s.pc = "rest";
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
const failedUpdate = ({ event }) => event.type === "failed" && event.name;
function* dependencyMaintainer(_npc, api, s = {}) {
  if (!api.packageEvidence) return;
  for (;;) {
    if (!s.pull) {
      const { event } = yield api.waitFor("ecosystem:event", failedUpdate);
      const { pull } = api.packageEvidence(event.name);
      if (!pull || !api.get(pull)) continue;
      s.pull = pull; s.name = event.name;
      yield api.walkTo(pull);
    }
    const current = api.packageEvidence(s.name);
    if (current.pull === s.pull && current.check === "failed" && api.maintainPackage("report", s.name))
      api.say("Reporting this failed update upstream");
    s.pull = null;
    yield api.rest(1);
  }
}

// Stay at the hall until the lesson starts, then review only the pull the lesson hands us.
function* guide(_npc, api, s = {}) {
  if (!s.pc || s.pc === "start") {
    if (!s.pc) api.place(api.lot(HALL));
    s.pc = "start";
    yield api.waitFor("level:start");
    s.pc = "brief";
    yield api.walkTo(HALL);
  }
  if (s.pc === "brief") {
    api.emit("level:briefed");
    s.pc = "wait";
  }
  for (;;) {
    if (s.pc === "wait") {
      const { id, issue } = yield api.waitFor("level:review");
      s.id = id; s.issue = issue;
    }
    const { id, issue } = s;
    const ready = () => {
      const pr = api.get(id);
      return pr?.kind === "pull" && pr.closes === issue && pr.author === "copilot" &&
        pr.state === "open" && pr.review !== "changes" && !blockingFailure(pr) && api.get(issue)?.state === "open";
    };
    if (s.pc === "wait") {
      if (!ready()) continue;
      api.say("I'll review this one!");
      s.pc = "walk";
      yield api.walkTo(id);
    }
    if (s.pc === "walk") { s.pc = "review"; yield 1; }
    if (s.pc === "review") {
      s.pc = "wait";
      if (!ready() || (api.get(id).review !== "approved" && !api.approve(id))) continue;
      api.say("Looks good to me!");
      s.pc = "merge";
      yield 1;
    }
    if (ready() && api.merge(id)) api.say("Merged! Great work!");
    s.pc = "wait";
  }
}

// A developer keeps the features' buildings rising. In order of urgency: approve a blocked floor (reworking it first
// when its health is below SHODDY), merge a floor that is ready, mark a draft ready for review, and now and then
// start a new draft floor on a feature. Otherwise rest at the central plaza.
const floors = (api, test) => api.find(e => e.kind === "pull" && test(e));
function chooseJob(api) {
  const blocked = floors(api, e => e.stack?.blocked && e.review !== "approved" && !blockingFailure(e));
  const ready = floors(api, e => e.stack?.ready);
  const inProgress = new Set(api.npcs().map(n => n.memory.editing));
  const drafts = floors(api, e => e.state === "draft" && !inProgress.has(e.id));
  const features = api.find({ kind: "feature" });
  if (blocked.length) return { pr: api.pick(blocked), act: "review" };
  if (ready.length) return { pr: api.pick(ready), act: "merge" };
  if (drafts.length && api.chance(0.6)) return { pr: api.pick(drafts), act: "ready" };
  if (features.length && api.chance(0.35)) return { pr: api.pick(features), act: "build" };
  return null;
}
function* developer(npc, api, s = {}) {
  if (!s.pc) api.place(HALL);
  for (;;) {
    if (!s.pc || s.pc === "rest") {
      const job = chooseJob(api);
      s.id = job?.pr.id ?? HALL;
      s.act = job?.act;
      s.pc = job ? "walk" : "home";
      yield api.walkTo(s.id);
    }
    if (s.pc === "home") {
      s.pc = "rest";
      yield api.rest(1 + api.random());
      continue;
    }
    if (s.pc === "walk") {
      const e = api.get(s.id);
      s.pc = "rest";
      if (!e) continue;
      s.effort = s.act === "ready" ? e.debtEffort ?? 1 : 1;
      if (s.act === "review" && e.stack?.blocked && e.review !== "approved") {
        s.shoddy = e.health != null && e.health < SHODDY;
        s.pc = "review";
        yield api.concentrate(e.id, "review");
      } else if (s.act === "merge" && e.stack?.ready) { if (api.merge(e.id)) api.say("Merged!"); }
      else if (s.act === "ready" && e.state === "draft") { api.markReady(e.id); api.say("Ready for review"); }
      else if (s.act === "build" && e.kind === "feature") {
        const pr = api.build(e.id);
        if (pr) {
          api.say("New floor");
          npc.memory.editing = pr;
          s.pc = "code";
          yield api.concentrate(pr, "code");
        }
      }
    }
    if (s.pc === "review") {
      s.pc = "approve";
      if (s.shoddy && api.requestChanges(s.id)) {
        api.say("Needs work");
        s.pc = "changes";
        yield 1.5;
      }
    }
    if (s.pc === "changes") { s.pc = "repair"; yield api.concentrate(s.id, "repair"); }
    if (s.pc === "repair") {
      s.pc = "approve";
      if (api.repair(s.id)) yield api.concentrate(s.id, "review");
    }
    if (s.pc === "approve") {
      const pr = api.get(s.id);
      if (pr && (pr.health == null || pr.health >= SHODDY) && api.approve(s.id)) api.say("Approved");
    }
    if (s.pc === "code") {
      npc.memory.phase = "edit";
      s.pc = "edit";
      yield 1;
    }
    if (s.pc === "edit") {
      const pr = npc.memory.editing;
      if (api.get(pr)?.state === "draft") api.edit(pr);
      delete npc.memory.editing;
      delete npc.memory.phase;
    }
    s.pc = "rest";
    yield api.rest((1 + api.random()) * s.effort);
  }
}

// A coding agent the simulation summons when an issue is assigned to its engine (see workflow.js summon): it walks
// from the town hall to the issue's plot and sits on it while it works, as the agent assigned to that task. From
// there it opens a draft pull request that closes the issue, builds it and marks it ready for review, then stands up
// and goes home. It gives up and leaves when the issue is closed, removed or reassigned.
function* coder(npc, api, s = {}) {
  const id = s.id ??= npc.person.visits[0];
  const revision = s.revision ??= api.get(id)?.kind === "pull";
  const mine = () => {
    const e = api.get(id);
    return revision ? ["open", "draft"].includes(e?.state) :
      e?.kind === "issue" && e.state === "open" && e.assignee === npc.person.avatar;
  };
  if (!s.pc) {
    api.place(api.lot(HALL));
    s.pc = "return";
    if (mine()) {
      if (!revision) npc.memory.coding = true;
      api.say("On it!");
      s.pc = "arrival";
      yield revision ? api.walkTo(id) : api.sit(id);
    }
  }
  if (s.pc === "arrival") {
    if (revision) { npc.memory.coding = true; npc.memory.editing = id; }
    s.durations = { think: 0.5, edit: 0.5 + api.random(), writeTests: 1, build: revision ? 1 : 0, test: 1, commitPush: 0.5 };
    s.index = 0;
    s.pc = "begin";
  }
  if (s.pc === "begin" || s.pc === "working") {
    for (; s.index < agentLoop.length; s.index++) {
      const phase = agentLoop[s.index];
      if (s.pc === "begin") {
        npc.memory.phase = phase;
        if (!revision && phase === "edit") {
          s.pr = mine() ? api.code(id, npc.person.avatar === "copilot" ? copilotPullBody : "", npc.memory.files && api.get(HALL).files) : "";
          if (!s.pr) break;
          npc.memory.editing = s.pr;
        }
        if (!revision && phase === "build") api.say("Building...", s.durations.build);
        s.pc = "working";
        yield s.durations[phase] ?? 0.5;
      }
      s.pc = "begin";
      if (!mine() || s.pr && api.get(s.pr)?.state !== "draft") {
        s.pr = "";
        break;
      }
      if (!revision && phase === "edit") {
        if (!api.edit(s.pr, npc.memory.files)) { s.pr = ""; break; }
        s.durations.build = (3 + api.random() * 2) * (api.get(s.pr)?.debtEffort ?? 1) - 2;
      }
    }
    delete npc.memory.editing;
    delete npc.memory.phase;
    npc.memory.coding = false;
    s.pc = "return";
    if (s.pr) {
      if (npc.memory.guidance) api.repair(s.pr);
      const issue = api.get(id);
      api.markReady(s.pr, npc.person.avatar === "copilot" ? copilotReadyBody(issue?.ref || issue?.label || "") : "");
      api.say("Ready for review");
      yield 1.5;
    } else if (revision && mine() && api.revise(id)) {
      api.say("Pushed changes");
      yield 1.5;
    }
  }
  if (s.pc === "return") { s.pc = "leave"; yield api.enter(HALL); }
  api.leave();
}

// A coding agent the data places, such as an in-progress Copilot agent task from `gh agent-task list`: it sits on the
// plot of the first issue it visits, the task it works on, or stands by any other building it visits (the pull
// request of a task that closes no issue), and waits at the town hall with nothing to visit. It follows its visits as
// data updates change them.
function* agent(npc, api, s = {}) {
  if (!s.at) { api.place(HALL); s.at = HALL; s.step = 0; }
  for (;;) {
    const e = npc.person.visits.map(v => api.get(v)).find(Boolean), id = e?.id ?? HALL;
    if (id === s.at) {
      if (s.at !== HALL && !api.world.live) npc.memory.phase = agentLoop[s.step++ % agentLoop.length];
      yield 0.5;
      continue;
    }
    delete npc.memory.phase;
    s.step = 0;
    s.at = id;
    yield e?.kind === "issue" ? api.sit(id) : api.walkTo(id);
  }
}

// A visitor who lands at the airport once the repository publishes a GitHub Pages site. It plays the deployed
// main.tb and stars the repository, once, the first time it finds a version that runs without errors. A broken or
// unchanged site sends it away to wait for the next deployment. Visitors first arrive over the first ten days.
function* stargazer(npc, api, s = {}) {
  if (!s.pc) {
    api.place(HALL);
    s.pc = "visit";
    yield api.untilTime(api.random() * 10 * DAY);
  }
  for (;;) {
    if (s.pc === "visit") {
      const site = api.find(e => e.kind === "deployment" && isPages(e.environment) && e.state === "success" && e.sourceRevision)[0];
      s.pc = "wander";
      if (site && site.sourceRevision !== npc.memory.played && !npc.memory.starred) {
        s.pc = "play"; s.id = site.id;
        yield api.walkTo(site.id);
      }
    }
    if (s.pc === "play") {
      const now = api.get(s.id), source = now?.files?.find(file => file.path === "main.tb")?.content;
      npc.memory.played = now?.sourceRevision;
      if (source != null && playsCleanly(source, now.sourceRevision) && api.star()) {
        npc.memory.starred = true;
        api.say("Starred!");
      } else api.say(source == null ? "Nothing to play" : "It crashed");
      s.pc = "wander";
      yield 1.5;
    }
    if (s.pc === "wander") {
      const e = api.pick(api.find());
      s.pc = "walk";
      if (e) yield api.walkTo(e.id);
    }
    s.pc = "visit";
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
