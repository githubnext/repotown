import { summarize } from "../model.js";

// Project scalar facts and, on demand, anonymous rows. Event text is host-only;
// never clone repository text, a world, a live client or command arguments into the worker.
/** @typedef {Readonly<{kind: string, state: string, count: number}>} EntityRow */
/** @typedef {Readonly<ReturnType<typeof town> & ReturnType<typeof repository> & ReturnType<typeof economy> & ReturnType<typeof polling> & ReturnType<typeof minimapState> & ReturnType<typeof eventState>>} WorldState */
/** @typedef {Partial<WorldState> & {readonly entities?: readonly EntityRow[] | null}} Patch */

/**
 * @param {string} hallName
 * @param {Record<string, boolean>} features
 * @param {{live?: boolean, drafts?: boolean, actions?: boolean, agents?: boolean, editIssues?: boolean,
 *   build?: boolean, simulatedSessions?: boolean, cloudSessions?: boolean}} capabilities
 */
export function town(hallName, features, capabilities) {
  const { live, drafts, actions, agents, editIssues, build, simulatedSessions, cloudSessions } = capabilities;
  const workflowHint = drafts ? " (click to edit its workflow file)" : live ? " (click to view its workflow)" : "";
  return {
    hallName, issuesEnabled: features.issues !== false, pullsEnabled: features.pulls !== false,
    featuresEnabled: features.features !== false, runsEnabled: features.runs !== false, agentsEnabled: features.agents !== false,
    dependenciesEnabled: features.dependencies !== false, codeScanningEnabled: features.codeScanning !== false, advisoriesEnabled: features.advisories !== false, queuesEnabled: features.queues !== false,
    deploymentsEnabled: features.deployments !== false, releasesEnabled: features.releases !== false,
    memoriesEnabled: features.memories !== false, secretsEnabled: features.secrets !== false, peopleEnabled: features.people !== false,
    canEditIssues: !!editIssues, canBuild: !!build, simulatedSessions: !!simulatedSessions, cloudSessions: !!cloudSessions,
    actionsHint: actions ? workflowHint || " (click to craft and dispatch its workflow)" : "",
    agentHint: agents ? workflowHint || " (click to edit)" : "",
  };
}

/** @param {{entities: {kind: string, state?: string, count?: number}[], people: unknown[]}} model */
export function repository(model) {
  const s = summarize(model);
  const queues = model.entities.filter(e => e.kind === "queue");
  return { debt: null, debtBorrowed: null, debtRepaid: null, debtInterest: null,
    ...s, pulls: s.openPulls + s.drafts, queues: queues.length, waiting: queues.reduce((n, q) => n + q.count, 0),
    runs: model.entities.filter(e => e.kind === "run").length };
}

/** @returns {readonly EntityRow[] | null} */
export function entities(model) {
  if (model.entities.length > 4096) return null;
  return model.entities.map(e => ({ kind: e.kind, state: e.state, count: e.kind === "queue" ? e.count : 0 }));
}

/** @param {{open: boolean, layer: string} | null} map */
export function minimapState(map) {
  return { minimapOpen: !!map?.open, minimapLayer: map?.layer ?? null };
}

/** @param {{text: string, time?: string}} [event] */
export function eventState(event) {
  return { eventText: event?.text ?? "", eventTime: event?.time ?? "" };
}

/**
 * @param {{wallet:number, budget:number, broken:boolean, factories:Record<string,{stalled:boolean}>, day:number, days:number, dayLength:number, month:number, value:number} | null} e
 * @param {boolean} [agentic] the town has, or lets the player build, agentic workflows that spend AI Credits
 */
export function economy(e, agentic = true) {
  const stalled = e && Object.values(e.factories).filter(f => f.stalled).length;
  return {
    economy: !!e, spending: !!e && agentic, wallet: e ? Math.floor(e.wallet) : null, budget: e?.budget, broken: e?.broken,
    low: !!e && (e.broken || e.wallet < e.budget * 0.1), stalled: stalled ? ` (${stalled} stalled)` : "",
    day: e?.day, days: e?.days, dayLength: e?.dayLength, month: e?.month, value: e?.value,
  };
}

/**
 * @typedef {{remaining: number, limit: number, reset: number, low?: boolean}} Budget
 * @param {{updated?: number, mode: string, room?: boolean, anonymous?: boolean, error?: string, repo: string, polling?: {enabled: boolean}} | null} live
 * @param {{rest?: Budget, graphql?: Budget}} limits
 * @param {boolean} presenter
 * @param {boolean} room
 */
export function polling(live, limits, presenter, room) {
  const at = live?.updated ? new Date(live.updated) : null;
  const canWrite = live?.mode === "write" && !room;
  const low = Object.entries(limits ?? {}).filter(([, b]) => b.low);
  const names = low.map(([key]) => key === "rest" ? "REST" : "GraphQL").join(" & ");
  const { rest, graphql } = limits ?? {};
  const reset = (/** @type {Budget} */ b) => b && new Date(b.reset * 1000).toLocaleTimeString();
  return {
    live: !!live, liveError: !!live?.error,
    liveMode: presenter ? "R&D (presenter)" : canWrite ? "read & write" : live?.room ? "read only (room)" : live?.anonymous ? "public \u00b7 read only" : "read only",
    liveTime: at && !Number.isNaN(at.getTime()) ? ` \u00b7 ${at.toLocaleTimeString()}` : "",
    liveHint: !live ? "" : live.error ? `GitHub: ${live.error}` : live.polling?.enabled === false ? "Automatic GitHub updates are off in Settings" : `Polling ${live.repo} on GitHub${live.anonymous ? " anonymously, read only" : ""}${presenter ? "; click an empty lot to start a cloud task" : canWrite ? "; Star, Merge, Run workflow, the permit and Propose act on it for real" : live.room ? "; writes are off while a room runs" : ""}`,
    warning: live?.polling?.enabled === false ? "Polling off" : low.length ? `! ${names} low: polling ${low.some(([, b]) => !b.remaining) ? "paused" : "slowed"}` : "",
    rest: !!rest, restRemaining: rest?.remaining, restLimit: rest?.limit, restReset: reset(rest), restLow: !!rest?.low,
    graphql: !!graphql, graphqlRemaining: graphql?.remaining, graphqlLimit: graphql?.limit, graphqlReset: reset(graphql), graphqlLow: !!graphql?.low,
  };
}
