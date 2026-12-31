import { DAY } from "./economy.js";
import { advanceProduction, createProduction, MAX_PRODUCTION_COMMANDS, restoreProduction } from "./production.js";
import { freeze } from "./playbooks/manifest.js";
import { fail, oneOf } from "./util.js";
import { weatherTypes } from "./playbooks/on-call.js";
import { calendarFor, HOUR, simulationStart } from "./playbooks/calendar.js";
import { executionObserver } from "./otel-executions.js";
import { canInvestigate, observationCommand } from "./otel-policy.js";

const merged = model => model.entities.filter(e => e.kind === "pull" && e.state === "merged");

// Repository adapter: a request contains only the delta since the previous
// submission, but quality and debt describe the entire candidate.
function capture(model, id, size, reliability) {
  const scores = merged(model).map(p => reliability(p.id) ?? p.health).filter(q => q != null);
  const quality = scores.length ? scores.reduce((sum, q) => sum + q, 0) / scores.length / 100 : .9;
  return { id, quality, debt: Math.min(1, (model.debt?.principal ?? 0) / 600), size };
}

export function productionHost(host, game, browser) {
  let worker, runtime, state = null, truth = null, waiting = false, elapsed = 0, size = 0, serial = 0;
  const localGraph = !browser && !!game.simulation?.architecture;
  let published;
  let commands = [], journal, airport = null, failed = false;
  let submitted = 0;
  let workload, infrastructure;
  let execution, planned, credits, lastInference = 0;
  // Merged pull requests waiting for a build, and the pull requests each build first contains.
  let unbuilt = [], builds = [];
  const credit = new Map();
  const artifacts = new Map();
  const startExecutionObserver = () => executionObserver(host.seed, host.workflowRuns?.at(-1)?.id);
  function receive(data) {
    const before = state;
    const inference = data.state.otel?.cost.inference ?? 0;
    const charge = Math.round(100 * (inference - lastInference));
    if (charge > 0) host.economy.pay(airport, charge, "Incident investigation", "investigation",
      data.state.incident?.id ?? before?.incident?.id);
    lastInference = inference;
    // Long-running architecture studies sample thousands of intervals between
    // public reads. Snapshot the previous incident stage, not the entire journal.
    state = localGraph ? { ...data.state, incident: data.state.incident && { ...data.state.incident } } : freeze(data.state);
    planned = state.otel?.policy ?? planned;
    published = localGraph ? null : state;
    host.sample?.(state, data.usage);
    truth = data.truth;
    if (before && before.version.id !== state.version.id) {
      const artifact = state.version.id === "initial" ? host.initial?.() : artifacts.get(state.version.id);
      if (artifact) host.activated(artifact);
    }
    if (state.incident && state.incident.id !== before?.incident?.id) host.observed?.();
    waiting = false;
    if (before?.health !== state.health || before?.incident?.stage !== state.incident?.stage ||
        before?.owner !== state.owner || !!before?.freeze !== !!state.freeze || before?.version.id !== state.version.id)
      host.emit("production:changed", { health: state.health, owner: state.owner, incident: state.incident?.id ?? null });
    const resolved = state.incidents.at(-1);
    if (resolved?.resolved && resolved.resolved > (before?.at ?? 0))
      host.followUp({ ...resolved, affected: truth.affected });
    // Builds are cumulative, so deploying build N ships every pull request merged into builds 1 to N.
    const activated = state.config.rollout ? state.history.filter(entry => entry.kind === "normal" &&
      entry.status === "success" && entry.at > (before?.at ?? 0)).map(entry => entry.version) : [state.version.id];
    for (const version of activated) {
      const live = /^build-(\d+)$/.exec(version)?.[1];
      if (!live) continue;
      const pulls = builds.filter(b => b.serial <= Number(live)).flatMap(b => b.pulls);
      builds = builds.filter(b => b.serial > Number(live));
      if (pulls.length) {
        host.shipped(pulls);
        host.emit("production:shipped", { pulls, version });
      }
    }
  }
  function dispose() {
    worker?.terminate();
    if (state) host.sample?.(null);
    worker = runtime = state = truth = airport = null;
    published = null;
    waiting = failed = false;
    elapsed = size = serial = submitted = lastInference = 0;
    workload = infrastructure = undefined;
    execution = planned = credits = undefined;
    unbuilt = []; builds = [];
    commands = [];
    journal = undefined;
    credit.clear();
    artifacts.clear();
  }
  function startWorker(init, restoring = false) {
    journal = restoring ? init : { ...init, commands: [], at: 0 };
    worker = new Worker(new URL("./production-worker.js", import.meta.url), { type: "module", name: "RepoTown production" });
    worker.onmessage = event => {
      journal.at = event.data.state.at;
      if (restoring) {
        state = published = freeze(event.data.state);
        truth = event.data.truth;
        planned = state.otel?.policy;
        restoring = waiting = false;
      } else receive(event.data);
      host.resume();
    };
    worker.onerror = event => {
      failed = true;
      waiting = false;
      host.report(event.message);
      host.resume();
    };
    waiting = true;
    worker.postMessage({ init, commands: [], steps: 0 });
  }
  function sync(before, model, edges = undefined) {
    if (!game.production || !game.features.deployments) return;
    const site = model.entities.find(e => e.kind === "deployment");
    if (airport && (site?.id !== airport || before?.name !== model.name || before?.host !== model.host)) dispose();
    if (!site) return;
    if (!airport) {
      const roster = host.roster();
      if (!roster.length) return;
      if (game.production.order.some(id => !roster.includes(id))) fail("Ineligible on-call developer");
      airport = site.id;
      planned = game.production.observability;
      if (planned) execution = startExecutionObserver();
      const init = { seed: host.seed, config: game.production, roster, startHours: host.time * 24 / DAY,
        airport, repository: model.name,
        initial: capture(model, "initial", 0, host.reliability),
        clockOffsetSeconds: simulationStart(game.simulation) - 9 * HOUR,
        calendars: Object.fromEntries(roster.filter(id => calendarFor(game.simulation, id))
          .map(id => [id, calendarFor(game.simulation, id)])) };
      if (browser) {
        startWorker(init);
      } else {
        runtime = createProduction(init);
        receive({ state: runtime.snapshot(true, true), truth: runtime.truth() });
      }
      return;
    }
    const changes = merged(model).filter(p => before.byId.get(p.id)?.state !== "merged");
    if (changes.length) {
      for (const p of changes) size += Math.round(p.size);
      unbuilt.push(...changes.map(p => p.id));
      const pages = model.entities.some(e => e.kind === "run" && e.workflow?.jobs.some(j => j.steps.includes("deploy-pages")));
      if (!pages) submit(model, true, build(model, edges));
    }
  }
  function build(model, edges = undefined) {
    if (unbuilt.length) builds.push({ serial: serial + 1, pulls: unbuilt });
    unbuilt = [];
    const build = capture(model, `build-${++serial}`, size, host.reliability);
    build.pulls = builds.flatMap(row => row.pulls).slice(-64);
    const exposure = host.exposure;
    if (exposure) build.architecture = exposure;
    const dependencies = host.dependencies?.(edges, build.id);
    if (dependencies) {
      artifacts.set(build.id, dependencies);
      if (artifacts.size > 128) artifacts.delete(artifacts.keys().next().value);
      if (dependencies.regression) build.quality = 0;
    }
    return host.product ? { ...build, product: structuredClone(host.product) } : build;
  }
  function submit(model, success, candidate = build(model)) {
    if (!airport) return;
    if (success && host.canDeploy && !host.canDeploy()) success = false;
    const artifact = { ...candidate, size: Math.max(0, candidate.size - submitted) };
    if (success) submitted = Math.max(submitted, candidate.size);
    if (worker) commands.push({ name: "request", args: [artifact, success] });
    else runtime.request(artifact, success);
  }
  function tick() {
    if (!airport || failed) return;
    elapsed += game.step * 96 / DAY;
    const steps = Math.floor(elapsed + 1e-10);
    if (!steps) return;
    elapsed -= steps;
    if (planned && state) {
      const batches = execution(host.workflowRuns, state.at + .25, state.startHours);
      const wallet = host.economy.snapshot()?.wallet ?? 1e9;
      if (batches.length || planned.agent && credits !== wallet) {
        credits = wallet;
        if (worker) commands.push({ name: "ingest", args: [batches, wallet] });
        else runtime.ingest(batches, wallet);
      }
    }
    if (host.workload != null && (workload !== host.workload || infrastructure !== host.capacity)) {
      workload = host.workload;
      infrastructure = host.capacity;
      if (worker) commands.push({ name: "load", args: [workload, infrastructure] });
      else runtime.load(workload, infrastructure);
    }
    if (worker) {
      waiting = true;
      for (const command of commands) if (journal.commands.length <= MAX_PRODUCTION_COMMANDS)
        journal.commands.push({ at: journal.at, ...structuredClone(command) });
      worker.postMessage({ commands, steps });
      commands = [];
    } else receive(advanceProduction(runtime, steps, !localGraph));
  }
  const capacity = id => state?.engineers.find(e => e.id === id)?.efficiency ?? 1;
  // Called once per eligible script tick; capacity reads must not spend credit.
  function allocate(id) {
    const rate = capacity(id);
    if (!rate || rate === 1) return !!rate;
    const n = (credit.get(id) ?? 0) + rate;
    credit.set(id, n >= 1 ? n - 1 : n);
    return n >= 1;
  }
  return {
    sync, build, submit, tick, dispose, capacity, allocate,
    get commandCount() { return journal?.commands.length ?? runtime?.commandCount; },
    get portable() { return !failed && !commands.length; },
    save() {
      if (!airport) return null;
      if (failed || waiting || commands.length) fail("Production not settled");
      if (journal?.commands.length > MAX_PRODUCTION_COMMANDS) fail("Production command journal full");
      return { runtime: journal ?? runtime.save(), elapsed, size, serial, submitted, workload, infrastructure,
        cursor: execution?.cursor(), credits, lastInference, unbuilt, builds, credit: [...credit], artifacts: [...artifacts] };
    },
    restore(saved) {
      if (saved.runtime.seed !== host.seed || !Number.isFinite(saved.elapsed) || saved.elapsed < -1e-9 ||
          saved.elapsed >= 1 || saved.credit.some(([, n]) => !(n >= 0 && n < 1))) fail("Invalid production checkpoint");
      airport = saved.runtime.airport;
      ({ elapsed, size, serial, submitted, workload, infrastructure, credits, lastInference, unbuilt, builds } = saved);
      for (const [id, value] of saved.credit) credit.set(id, value);
      for (const [id, value] of saved.artifacts) artifacts.set(id, value);
      // Replaying the private runtime must not charge the city or file follow-ups again.
      if (browser) {
        if (saved.cursor != null) execution = executionObserver(host.seed, saved.cursor);
        startWorker(saved.runtime, true);
        return;
      }
      runtime = restoreProduction(saved.runtime);
      state = runtime.snapshot(true, true);
      truth = runtime.truth();
      planned = state.otel?.policy;
      if (planned) execution = executionObserver(host.seed, saved.cursor);
    },
    get waiting() { return waiting; },
    get state() { return state; },
    snapshot: () => published ??= freeze(structuredClone(state)),
    truth: () => structuredClone(truth),
    observe(input) {
      if (!state || failed || waiting) return false;
      const command = observationCommand(input, planned);
      if (worker && !command.policy) {
        if (!state.otel || state.investigating || commands.some(c => c.name === "observe" && !["configure", "install"].includes(c.args[0].action)) ||
            !canInvestigate(command, state.otel, state.incident, state.history)) return false;
      }
      if (command.policy) {
        const added = Math.max(0, command.policy.replicas - (planned?.replicas ?? 0));
        if (added) host.economy.pay(airport, added * (host.economy.settings?.build ?? 0), "Observability Center");
        if (command.action === "install") execution = startExecutionObserver();
        planned = command.policy;
      }
      if (worker) commands.push({ name: "observe", args: [input] });
      else {
        if (!runtime.observe(input)) return false;
        receive({ state: runtime.snapshot(true, true), truth: runtime.truth() });
      }
      host.emit("production:observation", { action: input.action, airport });
      return true;
    },
    decide(action, id, index, by) {
      if (!state?.config.rollout || failed || by !== state.owner) return false;
      oneOf(action, ["hold", "abort", "advance", "rollback"], "rollout decision");
      if (worker) {
        commands.push({ name: "decide", args: [action, id, index, by] });
        return true;
      }
      const accepted = runtime.decide(action, id, index, by);
      receive({ state: runtime.snapshot(true, true), truth: runtime.truth() });
      return accepted;
    },
    hold(on) {
      if (!airport || failed) fail("No active production simulation");
      if (typeof on !== "boolean") fail("Expected a deploy freeze switch");
      if (worker) commands.push({ name: "hold", args: [on] });
      else {
        runtime.hold(on);
        receive({ state: runtime.snapshot(true, true), truth: runtime.truth() });
      }
      return true;
    },
    assign(id) {
      if (!airport || failed) fail("No active production simulation");
      if (!state?.engineers.some(e => e.id === id)) fail(`${id} is not an eligible on-call developer`);
      if (worker) commands.push({ name: "assign", args: [id] });
      else {
        runtime.assign(id);
        receive({ state: runtime.snapshot(true, true), truth: runtime.truth() });
      }
      return true;
    },
    setWeather(weather) {
      if (!airport || failed) fail("No active production simulation");
      if (weather !== null) oneOf(weather, weatherTypes, "weather");
      if (worker) commands.push({ name: "setWeather", args: [weather] });
      else runtime.setWeather(weather);
      return true;
    },
  };
}
