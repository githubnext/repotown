import town from "../../engine/modules/index.js";
import { canonical, random } from "../../engine/modules/util.js";
import { portable } from "../../engine/modules/checkpoint.js";
import { createGameplay, restoreGameplay } from "../../engine/modules/gameplay.js";
import { reconcileEconomics } from "../../engine/modules/economic-accounting.js";
import { twinTrial, restoreTwin } from "../../engine/modules/enterprise-twin.js";
import { portfolioTrial, restoreCampaign } from "../../engine/modules/campaign-portfolio.js";
import { createMachine } from "../../engine/modules/townbyte/runtime.js";
import { createActionRuntime } from "../../engine/modules/action-runtime.js";
import { defineActions } from "../../engine/modules/actions.js";
import { createProduction, restoreProduction } from "../../engine/modules/production.js";
import { aiTrustTown } from "./ai-trust-town.js";

const save = model => model.checkpoint();
const step = model => model.step();
const same = (a, b) => canonical(portable(a)) === canonical(portable(b));

// Also used by the browser -> fresh Node process transport test. The only
// inputs crossing that boundary are a fixed fixture name, seed and JSON cut.
export function continuationCases(seed) {
  const { data, game, playbooks } = aiTrustTown(seed, { policy: "open", minutes: 20, failure: true,
    adopters: 2, developerModel: true, interactionStrategy: "delegator" });
  const program = "x = 1\nwhile x < 20:\n    clear(2)\n    rect(x, 1, 2, 2, 3)\n    flip()\n    x = x + 1";
  const serverGame = { seed, defaultScript: "wander" };
  const request = { clientId: "player", seq: 1, ops: [{ op: "emit", type: "wave" }] };
  const runtime = { seed, capacity: 1 };
  return {
    town: {
      horizon: 240, boundary: 95,
      start() {
        const world = town.createWorld(data, game);
        for (const book of playbooks) world.playbooks.enable(town.playbooks.find(b => b.id === book.manifest), book.developers);
        return world;
      },
      restore: checkpoint => town.createWorld(null, game, { checkpoint }),
    },
    server: {
      horizon: 120, boundary: 1,
      start() { return town.createServer(town.emptyCity(), serverGame); },
      step(server, i) {
        server.step();
        if (i === 1 || i === 2) {
          const result = server.transact(request);
          if (!!result.duplicate !== (i === 2)) throw new Error("Transaction retry changed the command watermark");
        }
      },
      restore: checkpoint => town.createServer(null, serverGame, { checkpoint }),
    },
    program: {
      horizon: 56, boundary: 3,
      start: () => createMachine(program), restore: saved => createMachine(program, null, saved),
    },
    actions: {
      horizon: 14, boundary: 3,
      start() {
        const actions = createActionRuntime(runtime);
        actions.register("org/a", "ci", defineActions({ on: ["push"], jobs: [
          { id: "build", steps: [{ step: "build", seconds: 3, outcome: "failure" }] },
          { id: "report", needs: ["build"], if: "failure()", steps: [{ step: "test", seconds: 2 }] },
        ] }));
        for (const sha of ["a", "b"]) actions.publish({ type: "push", repository: "org/a", organization: "org",
          actor: "dev", ref: "refs/heads/main", sha });
        return actions;
      },
      step(actions, i) { actions.advance(i); actions.check(); },
      save: actions => actions.snapshot(), restore: snapshot => createActionRuntime(runtime, snapshot),
    },
    incident: {
      horizon: 24, boundary: 3,
      start() {
        const production = createProduction({ seed, roster: ["a", "b"],
          initial: { id: "initial", quality: 1, debt: 0, size: 0 },
          config: { baseline: 1, weather: "storm", delay: 0, rollout: { stages: [.5], window: 2 } } });
        production.request({ id: "bad", quality: 0, debt: 1, size: 500 });
        return production;
      },
      save: model => model.save(), restore: restoreProduction,
      observe: model => [model.snapshot(), model.truth()],
    },
    workshop: {
      horizon: 14, boundary: 6,
      start: () => createGameplay(seed, { gameId: "automation-overload" }),
      step: model => model.advance(), restore: restoreGameplay,
      observe: model => [model.snapshot(), model.transactions()],
    },
    twin: {
      horizon: 10, boundary: 5,
      start: () => twinTrial(seed, { limit: 6 }), restore: restoreTwin,
      observe: model => [model.read(), model.inspect()],
    },
    portfolio: {
      horizon: 4, boundary: 2,
      start: () => portfolioTrial(seed, { trace: 1 }), restore: restoreCampaign,
      observe: model => [model.read(), model.inspect()],
    },
  };
}

export function continuationPanel(seed, placement, action) {
  const cuts = {}, evidence = {};
  let comparisons = 0, bytes = 0, residual = 0, duplicates = 0;
  for (const [name, fixture] of Object.entries(continuationCases(seed))) {
    const { start, horizon, boundary, restore, step: advance = step, save: capture = save, observe = capture } = fixture;
    const placementDraw = random(`placement:${seed}:${name}`);
    const points = placement === "single" ? [boundary] : placement === "multiple" ?
      [1, boundary, horizon - 1] : Array.from({ length: 3 }, () => 1 + Math.floor(placementDraw() * (horizon - 1)));
    cuts[name] = [...new Set(points)].sort((a, b) => a - b);
    const control = start();
    let resumed = start();
    for (let i = 1; i <= horizon; i++) {
      advance(control, i); advance(resumed, i);
      if (!cuts[name].includes(i)) continue;
      const wire = JSON.stringify(capture(resumed));
      bytes = Math.max(bytes, new TextEncoder().encode(wire).length);
      resumed = restore(JSON.parse(wire));
      if (!same(observe(control), observe(resumed))) throw new Error(`${name} diverged at cut ${i}`);
      comparisons++;
    }
    if (!same(observe(control), observe(resumed))) throw new Error(`${name} diverged at horizon ${horizon}`);
    comparisons++;
    if (name === "town") {
      const { humanAccounting: { totals: t }, payroll, jobs } = resumed.playbooks.save();
      residual = Math.abs(t.scheduledSeconds - t.occupiedSeconds - t.blockedSeconds - t.idleSeconds);
      if (jobs.reduce((n, [, job]) => n + job.pay, 0) !== payroll.reserved) throw new Error("Unbalanced payroll");
      evidence.reserved = payroll.reserved;
    }
    if (name === "workshop") {
      const rows = resumed.transactions();
      duplicates = rows.length - reconcileEconomics([...rows, ...rows]).transactions;
      evidence.crises = resumed.snapshot().episodes.length;
    }
    if (name === "server") { control.close(); resumed.close(); }
  }
  if (residual || duplicates) throw new Error("Continuation accounting mismatch");

  const baseline = createGameplay(seed);
  for (let i = 0; i < 4; i++) baseline.advance();
  const parent = baseline.checkpoint();
  const intervention = action === "baseline" ? null : { task: "notes", action };
  const branch = restoreGameplay(parent, intervention);
  for (let i = 4; i < 12; i++) branch.advance();
  const { current, economics } = branch.snapshot();
  return { comparisons, bytes, residual, duplicates, product: current.product, cash: economics.cash,
    evidence: JSON.stringify({ cuts, ...evidence, parent: parent.id, intervention, randomPolicy: parent.randomPolicy }) };
}
