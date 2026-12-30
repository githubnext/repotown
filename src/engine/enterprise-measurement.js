// Shared enterprise measurement contracts, stage-level lifecycle recorder,
// event-log conformance checker, reusable flow/survival/displacement reducers,
// conservation & Little's Law validators, and temporal resolution projector.
// Pure zero-dependency ESM module usable from Node CLI, workers, and browsers.

import { percentile } from "./experiment-statistics.js";

export const MEASUREMENT_CONTRACT_VERSION = "repotown.enterprise-measurement.v1";

export const LIFECYCLE_EVENTS = Object.freeze([
  "arrived",
  "admitted",
  "rejected",
  "queue_entered",
  "queue_exited",
  "service_started",
  "service_interrupted",
  "service_completed",
  "resource_acquired",
  "resource_released",
  "rework_scheduled",
  "canceled",
  "abandoned",
  "cutoff_observed",
]);

export const LIFECYCLE_STAGES = Object.freeze([
  "demand",
  "admission",
  "runner",
  "specialist",
  "implementation",
  "ci",
  "review",
  "deploy",
  "remediation",
  "rework",
]);

export const WORK_OUTCOMES = Object.freeze([
  "completed",
  "rejected",
  "canceled",
  "abandoned",
  "superseded",
  "right_censored",
]);

export const RESOURCE_TYPES = Object.freeze([
  "runner",
  "reviewer",
  "engineer",
  "specialist",
  "agent",
  "credits",
]);

export const OBSERVATION_RESOLUTIONS = Object.freeze({
  event: Object.freeze({ id: "event", label: "Event-level (exact)", stepHours: 0 }),
  hourly: Object.freeze({ id: "hourly", label: "Hourly snapshot", stepHours: 1 }),
  daily: Object.freeze({ id: "daily", label: "Daily snapshot (end-of-day)", stepHours: 24 }),
  weekly: Object.freeze({ id: "weekly", label: "Weekly snapshot (end-of-week)", stepHours: 168 }),
});

const EVENT_SET = new Set(LIFECYCLE_EVENTS);
const STAGE_SET = new Set(LIFECYCLE_STAGES);

function finiteNonNeg(value, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function gini(values) {
  if (!values.length) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  const total = ordered.reduce((s, x) => s + x, 0);
  if (total <= 0) return 0;
  let weighted = 0;
  for (let i = 0; i < ordered.length; i++) {
    weighted += (2 * i + 1 - ordered.length) * ordered[i];
  }
  return weighted / (ordered.length * total);
}

/**
 * Compute mean, sd, min, max, and P50/P75/P90/P99 quantiles for a numeric array.
 * @param {readonly number[]} values
 */
export function summarizeDistribution(values) {
  const finite = values.filter(v => typeof v === "number" && Number.isFinite(v));
  const n = finite.length;
  if (!n) {
    return { n: 0, mean: null, sd: null, min: null, p50: null, p75: null, p90: null, p99: null, max: null };
  }
  const sorted = [...finite].sort((a, b) => a - b);
  const sum = sorted.reduce((s, x) => s + x, 0);
  const avg = sum / n;
  const variance = n > 1 ? sorted.reduce((s, x) => s + (x - avg) ** 2, 0) / (n - 1) : 0;
  return {
    n,
    mean: avg,
    sd: Math.sqrt(variance),
    min: sorted[0],
    p50: percentile(sorted, 0.5),
    p75: percentile(sorted, 0.75),
    p90: percentile(sorted, 0.9),
    p99: percentile(sorted, 0.99),
    max: sorted[n - 1],
  };
}

/**
 * Create a deterministic stage-level lifecycle event recorder preserving causal IDs
 * across campaign, repository, team, worker, workflow, run, and dispatch boundaries.
 * @param {{ defaultContext?: Record<string, any> }} [options]
 */
export function createLifecycleRecorder(options = {}) {
  const defaults = options.defaultContext ?? {};
  /** @type {Array<Record<string, any>>} */
  const log = [];
  let seq = 0;
  /** @type {Map<string, Record<string, any>>} */
  const activeQueue = new Map();
  /** @type {Map<string, Record<string, any>>} */
  const activeService = new Map();
  /** @type {Map<string, Record<string, any>>} */
  const activeResources = new Map();
  let finalized = false;

  /**
   * Append a canonical lifecycle event.
   * @param {Record<string, any>} input
   */
  function record(input) {
    const type = input.type;
    if (!EVENT_SET.has(type)) {
      throw new RangeError(`Unknown enterprise lifecycle event type: ${String(type)}`);
    }
    const stage = input.stage ?? defaults.stage ?? "admission";
    if (!STAGE_SET.has(stage)) {
      throw new RangeError(`Unknown enterprise lifecycle stage: ${String(stage)}`);
    }
    const at = Number(input.at);
    if (!Number.isFinite(at) || at < 0) {
      throw new RangeError(`Lifecycle event timestamp must be a finite non-negative number (got ${input.at})`);
    }
    const itemId = String(input.itemId ?? input.workId ?? "");
    if (!itemId) {
      throw new RangeError(`Lifecycle event "${type}" requires a non-empty itemId/workId`);
    }
    const event = {
      contract: MEASUREMENT_CONTRACT_VERSION,
      seq: ++seq,
      at,
      type,
      stage,
      itemId,
      parentId: input.parentId ?? input.parentWorkId ?? null,
      campaignId: input.campaignId ?? defaults.campaignId ?? null,
      repositoryId: input.repositoryId ?? input.repo ?? defaults.repositoryId ?? null,
      teamId: input.teamId ?? input.team ?? defaults.teamId ?? null,
      organizationId: input.organizationId ?? input.organization ?? defaults.organizationId ?? null,
      workerId: input.workerId ?? input.actor ?? defaults.workerId ?? null,
      workflowId: input.workflowId ?? defaults.workflowId ?? null,
      runId: input.runId ?? null,
      dispatchId: input.dispatchId ?? null,
      resourceId: input.resourceId ?? null,
      resourceType: input.resourceType ?? input.resource ?? null,
      units: input.units !== undefined ? finiteNonNeg(Number(input.units), 1) : 1,
      durationHours: input.durationHours !== undefined && input.durationHours !== null
        ? finiteNonNeg(Number(input.durationHours), 0)
        : null,
      effortHours: input.effortHours !== undefined && input.effortHours !== null
        ? finiteNonNeg(Number(input.effortHours), 0)
        : null,
      reason: input.reason ?? null,
      outcome: input.outcome ?? null,
      meta: input.meta ?? null,
    };
    log.push(event);

    const stageKey = `${stage}:${itemId}`;
    if (type === "queue_entered") {
      activeQueue.set(stageKey, event);
    } else if (type === "queue_exited" || type === "canceled" || type === "abandoned") {
      activeQueue.delete(stageKey);
    } else if (type === "service_started") {
      activeService.set(stageKey, event);
    } else if (type === "service_interrupted" || type === "service_completed") {
      activeService.delete(stageKey);
    } else if (type === "resource_acquired") {
      const rKey = `${event.resourceType ?? stage}:${event.resourceId ?? itemId}:${itemId}`;
      activeResources.set(rKey, event);
    } else if (type === "resource_released") {
      const rKey = `${event.resourceType ?? stage}:${event.resourceId ?? itemId}:${itemId}`;
      activeResources.delete(rKey);
    }
    return event;
  }

  /**
   * Build synthetic `cutoff_observed` records for currently open queues, services,
   * and resource leases without mutating the recorder state.
   * @param {number} horizonHours
   */
  function buildCutoffEvents(horizonHours) {
    const cutoff = finiteNonNeg(horizonHours, 0);
    let tempSeq = seq;
    /** @type {Array<Record<string, any>>} */
    const emitted = [];
    const makeCutoff = (prev, reason, cutoffState) => ({
      ...prev,
      seq: ++tempSeq,
      at: Math.max(cutoff, prev.at),
      type: "cutoff_observed",
      reason,
      outcome: "right_censored",
      durationHours: Math.max(0, cutoff - prev.at),
      meta: { cutoffState },
    });
    for (const prev of activeQueue.values()) {
      emitted.push(makeCutoff(prev, "queued_at_cutoff", "queued"));
    }
    for (const prev of activeService.values()) {
      emitted.push(makeCutoff(prev, "in_service_at_cutoff", "in_service"));
    }
    for (const prev of activeResources.values()) {
      emitted.push(makeCutoff(prev, "resource_held_at_cutoff", "resource_held"));
    }
    return emitted;
  }

  /**
   * Emit `cutoff_observed` right-censoring records for every item still waiting in a queue,
   * active in service, or holding a resource lease at the observation cutoff.
   * @param {number} horizonHours
   */
  function finalizeCutoff(horizonHours) {
    if (finalized) return [];
    finalized = true;
    const emitted = buildCutoffEvents(horizonHours);
    for (const ev of emitted) {
      ev.seq = ++seq;
      log.push(ev);
    }
    activeQueue.clear();
    activeService.clear();
    activeResources.clear();
    return emitted;
  }

  return {
    record,
    finalizeCutoff,
    snapshotEvents: horizonHours => (finalized ? log.slice() : [...log, ...buildCutoffEvents(horizonHours)]),
    events: () => log,
    activeCounts: () => ({
      queued: activeQueue.size,
      inService: activeService.size,
      heldResources: activeResources.size,
    }),
  };
}

/**
 * Adapter from the cross-model `work-ledger.js` `workEvents` shape into canonical
 * `repotown.enterprise-measurement.v1` lifecycle events so all flow, survival,
 * displacement, conservation, and temporal-resolution reducers work uniformly
 * across enterprise-twin, campaign-portfolio, portfolio, and Actions models.
 * @param {readonly Record<string, any>[]} workEvents
 */
export function fromWorkLedgerEvents(workEvents) {
  const recorder = createLifecycleRecorder();
  /** @type {Map<string, { queued: boolean, inService: boolean, terminal: boolean }>} */
  const stateByStageItem = new Map();
  const getState = (stage, itemId) => {
    const key = `${stage}:${itemId}`;
    let st = stateByStageItem.get(key);
    if (!st) {
      st = { queued: false, inService: false, terminal: false };
      stateByStageItem.set(key, st);
    }
    return st;
  };
  for (const raw of workEvents ?? []) {
    if (!raw || typeof raw !== "object") continue;
    const at = finiteNonNeg(Number(raw.at), 0);
    const stage = STAGE_SET.has(raw.stage) ? raw.stage : "admission";
    const itemId = String(raw.workId ?? raw.itemId ?? `work-${recorder.events().length + 1}`);
    const base = {
      at,
      stage,
      itemId,
      parentId: raw.parentWorkId ?? raw.parentId ?? null,
      dispatchId: raw.dispatchId ?? null,
      campaignId: raw.campaignId ?? null,
      repositoryId: raw.repo ?? raw.repositoryId ?? null,
      teamId: raw.team ?? raw.teamId ?? null,
      organizationId: raw.organization ?? raw.organizationId ?? null,
      workerId: raw.actor ?? raw.workerId ?? null,
      workflowId: raw.workflowId ?? null,
      runId: raw.runId ?? null,
      resourceId: raw.resourceId ?? null,
      resourceType: raw.resource ?? raw.resourceType ?? null,
      reason: raw.reason ?? null,
      outcome: raw.disposition ?? raw.outcome ?? null,
    };
    const st = getState(stage, itemId);
    const transition = raw.transition;
    if (transition === "offered") {
      recorder.record({ ...base, type: "arrived" });
    } else if (transition === "entered") {
      if (stage === "admission") {
        recorder.record({ ...base, type: "admitted" });
      } else if (!st.queued) {
        recorder.record({ ...base, type: "queue_entered" });
        st.queued = true;
      }
    } else if (transition === "waiting") {
      if (!st.queued) {
        recorder.record({ ...base, type: "queue_entered", durationHours: raw.waitHours ?? null });
        st.queued = true;
      }
    } else if (transition === "serviced") {
      const hasImmediateCompletion = raw.disposition === "completed" &&
        raw.serviceHours !== undefined && raw.serviceHours !== null && Number(raw.serviceHours) > 0;
      const serviceHours = finiteNonNeg(Number(raw.serviceHours ?? 0), 0);
      const startAt = hasImmediateCompletion ? Math.max(0, at - serviceHours) : at;
      if (st.queued) {
        recorder.record({ ...base, at: startAt, type: "queue_exited", durationHours: raw.waitHours ?? null });
        st.queued = false;
      }
      if (!st.inService) {
        recorder.record({ ...base, at: startAt, type: "service_started" });
        st.inService = true;
      }
      if (hasImmediateCompletion) {
        recorder.record({ ...base, at, type: "service_completed", durationHours: serviceHours, effortHours: serviceHours });
        st.inService = false;
        st.terminal = true;
      }
    } else if (transition === "interrupted") {
      if (st.inService) {
        recorder.record({
          ...base,
          type: "service_interrupted",
          durationHours: raw.serviceHours ?? null,
          effortHours: raw.serviceHours ?? null,
        });
        st.inService = false;
        recorder.record({ ...base, type: "queue_entered" });
        st.queued = true;
      }
    } else if (transition === "exited") {
      const disp = raw.disposition;
      if (disp === "rejected") {
        recorder.record({ ...base, type: "rejected" });
        st.queued = false;
        st.inService = false;
        st.terminal = true;
      } else if (disp === "cancelled" || disp === "canceled") {
        recorder.record({ ...base, type: "canceled" });
        st.queued = false;
        st.inService = false;
        st.terminal = true;
      } else if (disp === "abandoned" || disp === "superseded") {
        recorder.record({ ...base, type: "abandoned", outcome: disp });
        st.queued = false;
        st.inService = false;
        st.terminal = true;
      } else if (!st.terminal) {
        const serviceHours = raw.serviceHours !== undefined && raw.serviceHours !== null
          ? finiteNonNeg(Number(raw.serviceHours), 0)
          : null;
        if (st.queued) {
          recorder.record({ ...base, type: "queue_exited", durationHours: raw.waitHours ?? null });
          st.queued = false;
        }
        if (!st.inService) {
          const startAt = serviceHours !== null ? Math.max(0, at - serviceHours) : at;
          recorder.record({ ...base, at: startAt, type: "service_started" });
          st.inService = true;
        }
        recorder.record({
          ...base,
          type: "service_completed",
          durationHours: serviceHours,
          effortHours: serviceHours,
        });
        st.inService = false;
        st.terminal = true;
      }
    } else if (transition === "censored") {
      recorder.record({ ...base, type: "cutoff_observed", outcome: "right_censored", durationHours: raw.waitHours ?? null });
      st.queued = false;
      st.inService = false;
      st.terminal = true;
    }
  }
  return recorder.events();
}

/**
 * Process-mining / XES-inspired event-log conformance check (van der Aalst 2016; IEEE 1849-2016).
 * Validates monotonic timestamps per item-stage trace, legal lifecycle transitions,
 * causal identifier completeness, and balanced resource acquire/release or cutoff records.
 * @param {readonly Record<string, any>[]} events
 */
export function checkLogConformance(events) {
  /** @type {Array<{ seq: number, itemId: string, stage: string, rule: string, detail: string }>} */
  const violations = [];
  /** @type {Map<string, { lastAt: number, state: string, terminal: boolean }>} */
  const traces = new Map();
  /** @type {Map<string, number>} */
  const openResources = new Map();

  for (const ev of events) {
    const seq = ev.seq ?? 0;
    if (!EVENT_SET.has(ev.type)) {
      violations.push({ seq, itemId: String(ev.itemId ?? ""), stage: String(ev.stage ?? ""), rule: "valid-event-type", detail: `Unknown type ${ev.type}` });
      continue;
    }
    if (!ev.itemId || typeof ev.at !== "number" || !Number.isFinite(ev.at) || ev.at < 0) {
      violations.push({ seq, itemId: String(ev.itemId ?? ""), stage: String(ev.stage ?? ""), rule: "required-fields", detail: "Missing itemId or invalid timestamp" });
      continue;
    }

    if (ev.type === "resource_acquired") {
      const rKey = `${ev.resourceType ?? ev.stage}:${ev.resourceId ?? ev.itemId}:${ev.itemId}`;
      openResources.set(rKey, (openResources.get(rKey) ?? 0) + 1);
      continue;
    }
    if (ev.type === "resource_released") {
      const rKey = `${ev.resourceType ?? ev.stage}:${ev.resourceId ?? ev.itemId}:${ev.itemId}`;
      const count = openResources.get(rKey) ?? 0;
      if (count <= 0) {
        violations.push({ seq, itemId: ev.itemId, stage: ev.stage, rule: "balanced-resources", detail: `resource_released without prior acquire (${rKey})` });
      } else if (count === 1) {
        openResources.delete(rKey);
      } else {
        openResources.set(rKey, count - 1);
      }
      continue;
    }
    if (ev.type === "cutoff_observed" && ev.meta?.cutoffState === "resource_held") {
      const rKey = `${ev.resourceType ?? ev.stage}:${ev.resourceId ?? ev.itemId}:${ev.itemId}`;
      openResources.delete(rKey);
      continue;
    }

    const traceKey = `${ev.stage}:${ev.itemId}`;
    const prev = traces.get(traceKey) ?? { lastAt: -Infinity, state: "init", terminal: false };
    if (ev.at + 1e-12 < prev.lastAt) {
      violations.push({
        seq,
        itemId: ev.itemId,
        stage: ev.stage,
        rule: "monotonic-timestamp",
        detail: `Timestamp ${ev.at} precedes previous ${prev.lastAt}`,
      });
    }
    if (prev.terminal && ev.type !== "rework_scheduled") {
      violations.push({
        seq,
        itemId: ev.itemId,
        stage: ev.stage,
        rule: "post-terminal-event",
        detail: `Event ${ev.type} occurred after terminal state ${prev.state}`,
      });
    }
    if (ev.type === "service_completed" && prev.state !== "in_service" && prev.state !== "queued") {
      violations.push({
        seq,
        itemId: ev.itemId,
        stage: ev.stage,
        rule: "valid-transition",
        detail: `service_completed from state ${prev.state}`,
      });
    }
    if (ev.type === "service_interrupted" && prev.state !== "in_service") {
      violations.push({
        seq,
        itemId: ev.itemId,
        stage: ev.stage,
        rule: "valid-transition",
        detail: `service_interrupted from state ${prev.state}`,
      });
    }

    let nextState = prev.state;
    let terminal = prev.terminal;
    if (ev.type === "arrived") nextState = "arrived";
    else if (ev.type === "admitted") nextState = "admitted";
    else if (ev.type === "rejected") { nextState = "rejected"; terminal = true; }
    else if (ev.type === "queue_entered") nextState = "queued";
    else if (ev.type === "queue_exited") nextState = "dequeued";
    else if (ev.type === "service_started") nextState = "in_service";
    else if (ev.type === "service_interrupted") nextState = "interrupted";
    else if (ev.type === "service_completed") { nextState = "completed"; terminal = true; }
    else if (ev.type === "canceled") { nextState = "canceled"; terminal = true; }
    else if (ev.type === "abandoned") { nextState = "abandoned"; terminal = true; }
    else if (ev.type === "cutoff_observed") { nextState = "right_censored"; terminal = true; }

    traces.set(traceKey, { lastAt: Math.max(prev.lastAt, ev.at), state: nextState, terminal });
  }

  for (const [rKey, remaining] of openResources.entries()) {
    violations.push({
      seq: 0,
      itemId: rKey,
      stage: rKey.split(":")[0] ?? "unknown",
      rule: "balanced-resources",
      detail: `${remaining} unclosed resource acquisition(s) without release or cutoff_observed`,
    });
  }

  return {
    conformant: violations.length === 0,
    totalEvents: events.length,
    traceCount: traces.size,
    balancedResources: openResources.size === 0,
    violationCount: violations.length,
    violations: violations.slice(0, 50),
  };
}

/**
 * Reconstruct per-item stage lifecycles separating waiting time, service time,
 * resource lease time, and elapsed sojourn time.
 * @param {readonly Record<string, any>[]} events
 * @param {number} horizonHours
 */
export function reconstructItemLifecycles(events, horizonHours) {
  /** @type {Map<string, Record<string, any>>} */
  const byStageItem = new Map();
  const ensure = (stage, ev) => {
    const id = `${stage}:${ev.itemId}`;
    let rec = byStageItem.get(id);
    if (!rec) {
      rec = {
        itemId: ev.itemId,
        parentId: ev.parentId ?? null,
        stage,
        campaignId: ev.campaignId ?? null,
        repositoryId: ev.repositoryId ?? null,
        teamId: ev.teamId ?? null,
        organizationId: ev.organizationId ?? null,
        workerId: ev.workerId ?? null,
        workflowId: ev.workflowId ?? null,
        runId: ev.runId ?? null,
        dispatchId: ev.dispatchId ?? null,
        enteredAt: null,
        firstServiceAt: null,
        exitedAt: null,
        queueOpenAt: null,
        serviceOpenAt: null,
        resourceOpenAt: null,
        waitHours: 0,
        serviceHours: 0,
        effortHours: 0,
        leaseHours: 0,
        elapsedHours: 0,
        interruptions: 0,
        status: "active",
        outcome: null,
        reason: null,
        queueIntervals: [],
        serviceIntervals: [],
        resourceIntervals: [],
      };
      byStageItem.set(id, rec);
    }
    if (!rec.teamId && ev.teamId) rec.teamId = ev.teamId;
    if (!rec.repositoryId && ev.repositoryId) rec.repositoryId = ev.repositoryId;
    if (!rec.campaignId && ev.campaignId) rec.campaignId = ev.campaignId;
    return rec;
  };

  for (const ev of events) {
    const rec = ensure(ev.stage, ev);
    const t = Math.min(horizonHours, ev.at);
    switch (ev.type) {
      case "arrived":
        if (rec.enteredAt === null) rec.enteredAt = t;
        break;
      case "admitted":
        if (rec.enteredAt === null) rec.enteredAt = t;
        rec.status = "admitted";
        break;
      case "rejected":
        if (rec.enteredAt === null) rec.enteredAt = t;
        rec.exitedAt = t;
        rec.status = "rejected";
        rec.reason = ev.reason ?? null;
        break;
      case "queue_entered":
        if (rec.enteredAt === null) rec.enteredAt = t;
        rec.queueOpenAt = t;
        break;
      case "queue_exited":
        if (rec.queueOpenAt !== null) {
          const dt = ev.durationHours !== null ? ev.durationHours : Math.max(0, t - rec.queueOpenAt);
          rec.waitHours += dt;
          rec.queueIntervals.push([rec.queueOpenAt, Math.max(rec.queueOpenAt, t)]);
          rec.queueOpenAt = null;
        }
        break;
      case "service_started":
        if (rec.enteredAt === null) rec.enteredAt = t;
        if (rec.firstServiceAt === null) rec.firstServiceAt = t;
        rec.serviceOpenAt = t;
        break;
      case "service_interrupted":
        rec.interruptions++;
        if (rec.serviceOpenAt !== null) {
          const dt = ev.durationHours !== null ? ev.durationHours : Math.max(0, t - rec.serviceOpenAt);
          rec.serviceHours += dt;
          rec.effortHours += ev.effortHours !== null ? ev.effortHours : dt;
          rec.serviceIntervals.push([rec.serviceOpenAt, Math.max(rec.serviceOpenAt, t)]);
          rec.serviceOpenAt = null;
        }
        break;
      case "service_completed":
        if (rec.serviceOpenAt !== null) {
          const dt = ev.durationHours !== null ? ev.durationHours : Math.max(0, t - rec.serviceOpenAt);
          rec.serviceHours += dt;
          rec.effortHours += ev.effortHours !== null ? ev.effortHours : dt;
          rec.serviceIntervals.push([rec.serviceOpenAt, Math.max(rec.serviceOpenAt, t)]);
          rec.serviceOpenAt = null;
        } else if (ev.durationHours !== null) {
          rec.serviceHours += ev.durationHours;
          rec.effortHours += ev.effortHours !== null ? ev.effortHours : ev.durationHours;
        }
        rec.exitedAt = t;
        rec.status = "completed";
        rec.outcome = ev.outcome ?? "completed";
        break;
      case "canceled":
        if (rec.queueOpenAt !== null) {
          rec.waitHours += Math.max(0, t - rec.queueOpenAt);
          rec.queueIntervals.push([rec.queueOpenAt, Math.max(rec.queueOpenAt, t)]);
          rec.queueOpenAt = null;
        }
        if (rec.serviceOpenAt !== null) {
          rec.serviceHours += Math.max(0, t - rec.serviceOpenAt);
          rec.serviceIntervals.push([rec.serviceOpenAt, Math.max(rec.serviceOpenAt, t)]);
          rec.serviceOpenAt = null;
        }
        rec.exitedAt = t;
        rec.status = "canceled";
        rec.reason = ev.reason ?? null;
        break;
      case "abandoned":
        if (rec.queueOpenAt !== null) {
          rec.waitHours += Math.max(0, t - rec.queueOpenAt);
          rec.queueIntervals.push([rec.queueOpenAt, Math.max(rec.queueOpenAt, t)]);
          rec.queueOpenAt = null;
        }
        rec.exitedAt = t;
        rec.status = "abandoned";
        rec.reason = ev.reason ?? null;
        break;
      case "resource_acquired":
        rec.resourceOpenAt = t;
        break;
      case "resource_released":
        if (rec.resourceOpenAt !== null) {
          const dt = Math.max(0, t - rec.resourceOpenAt);
          rec.leaseHours += dt;
          rec.resourceIntervals.push([rec.resourceOpenAt, Math.max(rec.resourceOpenAt, t)]);
          rec.resourceOpenAt = null;
        }
        break;
      case "cutoff_observed":
        if (ev.meta?.cutoffState === "queued" && rec.queueOpenAt !== null) {
          rec.waitHours += Math.max(0, t - rec.queueOpenAt);
          rec.queueIntervals.push([rec.queueOpenAt, Math.max(rec.queueOpenAt, t)]);
          rec.queueOpenAt = null;
          rec.status = "right_censored";
          rec.exitedAt = t;
        } else if (ev.meta?.cutoffState === "in_service" && rec.serviceOpenAt !== null) {
          rec.serviceHours += Math.max(0, t - rec.serviceOpenAt);
          rec.serviceIntervals.push([rec.serviceOpenAt, Math.max(rec.serviceOpenAt, t)]);
          rec.serviceOpenAt = null;
          rec.status = "right_censored";
          rec.exitedAt = t;
        } else if (ev.meta?.cutoffState === "resource_held" && rec.resourceOpenAt !== null) {
          rec.leaseHours += Math.max(0, t - rec.resourceOpenAt);
          rec.resourceIntervals.push([rec.resourceOpenAt, Math.max(rec.resourceOpenAt, t)]);
          rec.resourceOpenAt = null;
        } else if (rec.status === "active") {
          rec.status = "right_censored";
          rec.exitedAt = t;
        }
        break;
      default:
        break;
    }
  }

  // Close any intervals still open at horizonHours if finalizeCutoff was not called explicitly.
  for (const rec of byStageItem.values()) {
    if (rec.queueOpenAt !== null) {
      rec.waitHours += Math.max(0, horizonHours - rec.queueOpenAt);
      rec.queueIntervals.push([rec.queueOpenAt, Math.max(rec.queueOpenAt, horizonHours)]);
      rec.queueOpenAt = null;
      if (rec.status === "active") {
        rec.status = "right_censored";
        rec.exitedAt = horizonHours;
      }
    }
    if (rec.serviceOpenAt !== null) {
      rec.serviceHours += Math.max(0, horizonHours - rec.serviceOpenAt);
      rec.serviceIntervals.push([rec.serviceOpenAt, Math.max(rec.serviceOpenAt, horizonHours)]);
      rec.serviceOpenAt = null;
      if (rec.status === "active") {
        rec.status = "right_censored";
        rec.exitedAt = horizonHours;
      }
    }
    if (rec.resourceOpenAt !== null) {
      rec.leaseHours += Math.max(0, horizonHours - rec.resourceOpenAt);
      rec.resourceIntervals.push([rec.resourceOpenAt, Math.max(rec.resourceOpenAt, horizonHours)]);
      rec.resourceOpenAt = null;
    }
    rec.elapsedHours = rec.waitHours + rec.serviceHours;
  }

  return [...byStageItem.values()];
}

/**
 * Build an exact continuous-time piecewise-constant occupancy trajectory from `[start, end]`
 * intervals on `[0, horizonHours]`.
 * Returns sorted segments `[{ start, end, count }]` plus integral, time-weighted mean, peak,
 * congested hours, and transient episode intervals where `count > 0`.
 * @param {readonly [number, number][]} intervals
 * @param {number} horizonHours
 * @param {number} [threshold]
 */
export function buildOccupancySeries(intervals, horizonHours, threshold = 0) {
  const T = Math.max(0, horizonHours);
  /** @type {Array<{ at: number, delta: number }>} */
  const deltas = [];
  for (const [rawStart, rawEnd] of intervals) {
    const start = Math.max(0, Math.min(T, rawStart));
    const end = Math.max(0, Math.min(T, rawEnd));
    if (end <= start) continue;
    deltas.push({ at: start, delta: 1 }, { at: end, delta: -1 });
  }
  // Process departures (-1) before simultaneous arrivals (+1) at the same timestamp
  // so zero-width handoffs do not create phantom peak spikes.
  deltas.sort((a, b) => a.at - b.at || a.delta - b.delta);

  /** @type {Array<{ start: number, end: number, count: number }>} */
  const segments = [];
  let cursor = 0;
  let count = 0;
  let integral = 0;
  let sqIntegral = 0;
  let peak = 0;
  let congestedHours = 0;
  /** @type {Array<[number, number]>} */
  const episodes = [];
  let episodeStart = null;

  let i = 0;
  while (i < deltas.length) {
    const t = deltas[i].at;
    if (t > cursor) {
      const dt = t - cursor;
      segments.push({ start: cursor, end: t, count });
      integral += count * dt;
      sqIntegral += count * count * dt;
      if (count > peak) peak = count;
      if (count > threshold) {
        congestedHours += dt;
        if (episodeStart === null) episodeStart = cursor;
      } else if (episodeStart !== null) {
        episodes.push([episodeStart, cursor]);
        episodeStart = null;
      }
      cursor = t;
    }
    while (i < deltas.length && deltas[i].at === t) {
      count += deltas[i].delta;
      i++;
    }
  }
  if (T > cursor) {
    const dt = T - cursor;
    segments.push({ start: cursor, end: T, count });
    integral += count * dt;
    sqIntegral += count * count * dt;
    if (count > peak) peak = count;
    if (count > threshold) {
      congestedHours += dt;
      if (episodeStart === null) episodeStart = cursor;
    } else if (episodeStart !== null) {
      episodes.push([episodeStart, cursor]);
      episodeStart = null;
    }
  }
  if (episodeStart !== null) {
    episodes.push([episodeStart, T]);
  }

  const timeWeightedMean = T > 0 ? integral / T : 0;
  const variance = T > 0 ? Math.max(0, sqIntegral / T - timeWeightedMean * timeWeightedMean) : 0;
  return {
    horizonHours: T,
    segments,
    integral,
    timeWeightedMean,
    variance,
    peak,
    congestedHours,
    congestedShare: T > 0 ? congestedHours / T : 0,
    episodes,
  };
}

/**
 * Evaluate exact right-continuous occupancy `count(t)` on a sorted segment list.
 * At boundary `t === horizonHours`, returns the left-limit (value on final segment).
 * @param {readonly { start: number, end: number, count: number }[]} segments
 * @param {number} t
 */
export function sampleOccupancyAt(segments, t) {
  if (!segments.length) return 0;
  let lo = 0;
  let hi = segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const seg = segments[mid];
    if (t < seg.start) hi = mid - 1;
    else if (t >= seg.end) lo = mid + 1;
    else return seg.count;
  }
  const last = segments[segments.length - 1];
  return t >= last.end ? last.count : 0;
}

/**
 * Compute Kaplan-Meier product-limit survival curve and Restricted Mean Survival Time (RMST)
 * for waiting times with right-censoring (canceled, abandoned, or cutoff items).
 * @param {readonly { duration: number, event: boolean }[]} observations
 * @param {number} [tau]
 */
export function kaplanMeier(observations, tau) {
  const valid = observations
    .filter(o => typeof o.duration === "number" && Number.isFinite(o.duration) && o.duration >= 0)
    .map(o => ({ duration: o.duration, event: Boolean(o.event) }));
  if (!valid.length) {
    return {
      n: 0,
      events: 0,
      censored: 0,
      tau: tau ?? 0,
      medianHours: null,
      p75Hours: null,
      p90Hours: null,
      rmstHours: null,
      curve: [],
    };
  }
  valid.sort((a, b) => a.duration - b.duration || Number(b.event) - Number(a.event));
  const horizon = tau !== undefined && Number.isFinite(tau) && tau > 0
    ? tau
    : valid[valid.length - 1].duration;

  let atRisk = valid.length;
  let survival = 1;
  let prevTime = 0;
  let rmst = 0;
  let eventsTotal = 0;
  let censoredTotal = 0;
  /** @type {Array<{ time: number, atRisk: number, events: number, censored: number, survival: number }>} */
  const curve = [{ time: 0, atRisk, events: 0, censored: 0, survival: 1 }];

  let i = 0;
  while (i < valid.length) {
    const t = valid[i].duration;
    let d = 0;
    let c = 0;
    while (i < valid.length && valid[i].duration === t) {
      if (valid[i].event) d++;
      else c++;
      i++;
    }
    eventsTotal += d;
    censoredTotal += c;
    const clipped = Math.min(t, horizon);
    if (clipped > prevTime) {
      rmst += survival * (clipped - prevTime);
      prevTime = clipped;
    }
    if (d > 0 && atRisk > 0) {
      survival *= (atRisk - d) / atRisk;
      curve.push({ time: t, atRisk, events: d, censored: c, survival });
    }
    atRisk -= (d + c);
  }
  if (horizon > prevTime) {
    rmst += survival * (horizon - prevTime);
  }

  const quantileWait = targetProb => {
    const threshold = 1 - targetProb;
    for (const pt of curve) {
      if (pt.survival <= threshold + 1e-12) return pt.time;
    }
    return null;
  };

  return {
    n: valid.length,
    events: eventsTotal,
    censored: censoredTotal,
    tau: horizon,
    medianHours: quantileWait(0.5),
    p75Hours: quantileWait(0.75),
    p90Hours: quantileWait(0.9),
    rmstHours: rmst,
    curve,
  };
}

/**
 * Reduce backlog age distribution from item queue intervals:
 * - Exact continuous-time item-weighted mean backlog age:
 *   (sum of integral_0^{w} age d(age)) / (sum of w) = (0.5 * sum(w^2)) / sum(w),
 *   using true cumulative wait from `enteredAt` across any interruption episodes.
 * - Hourly snapshot backlog-age distribution across non-empty queue hours (P50/P75/P90/P99/max).
 * @param {readonly Record<string, any>[]} reviewItems
 * @param {number} horizonHours
 */
export function reduceBacklogAge(reviewItems, horizonHours) {
  let ageIntegral = 0;
  let totalItemHours = 0;
  /** @type {number[]} */
  const snapshotAges = [];

  for (const item of reviewItems) {
    const origin = item.enteredAt ?? 0;
    for (const [start, end] of item.queueIntervals) {
      const dt = end - start;
      if (dt <= 0) continue;
      const ageStart = Math.max(0, start - origin);
      const ageEnd = Math.max(ageStart, end - origin);
      ageIntegral += 0.5 * (ageStart + ageEnd) * dt;
      totalItemHours += dt;
    }
  }

  const maxHour = Math.floor(horizonHours);
  for (const item of reviewItems) {
    const origin = item.enteredAt ?? 0;
    for (const [start, end] of item.queueIntervals) {
      const firstH = Math.max(1, Math.ceil(start));
      const lastH = Math.min(maxHour, Math.ceil(end) - 1);
      for (let h = firstH; h <= lastH; h++) {
        if (h >= start && h < end) {
          snapshotAges.push(h - origin);
        }
      }
    }
  }

  const dist = summarizeDistribution(snapshotAges);
  return {
    timeWeightedMeanHours: totalItemHours > 0 ? ageIntegral / totalItemHours : 0,
    totalWaitingItemHours: totalItemHours,
    snapshotDistribution: dist,
  };
}

/**
 * Compute cross-team runner displacement and stranded-capacity rejections.
 * @param {readonly Record<string, any>[]} events
 * @param {readonly Record<string, any>[]} runnerItems
 * @param {readonly Record<string, any>[]} reviewItems
 * @param {{ horizonHours: number, teams: readonly string[], runnerCapacity: number }} config
 */
export function reduceCrossTeamDisplacement(events, runnerItems, reviewItems, config) {
  const { horizonHours, teams, runnerCapacity } = config;
  const teamList = teams.length ? [...teams] : [...new Set(runnerItems.map(i => i.teamId).filter(Boolean))];
  const teamCount = Math.max(1, teamList.length);
  const fairShare = runnerCapacity / teamCount;

  // Build exact event timeline of per-team held runner slots.
  /** @type {Array<{ at: number, teamId: string, delta: number }>} */
  const deltas = [];
  for (const item of runnerItems) {
    if (!item.teamId) continue;
    for (const [start, end] of item.resourceIntervals) {
      if (end <= start) continue;
      deltas.push({ at: start, teamId: item.teamId, delta: 1 }, { at: end, teamId: item.teamId, delta: -1 });
    }
  }
  deltas.sort((a, b) => a.at - b.at || a.delta - b.delta);

  // Track rejection hours to detect active contention windows.
  const rejectionHours = new Set();
  const teamRejections = new Map(teamList.map(t => [t, 0]));
  const teamStranded = new Map(teamList.map(t => [t, 0]));
  const teamDisplaced = new Map(teamList.map(t => [t, 0]));

  // Build exact snapshots of per-team concurrency by hour for rejection attribution.
  /** @type {Map<string, number>} */
  const teamCounts = new Map(teamList.map(t => [t, 0]));
  /** @type {Map<string, number>} */
  const excessRunnerHoursByTeam = new Map(teamList.map(t => [t, 0]));
  /** @type {Map<string, number>} */
  const heldRunnerHoursByTeam = new Map(teamList.map(t => [t, 0]));

  for (const ev of events) {
    if (ev.type === "rejected") rejectionHours.add(Math.floor(ev.at));
  }

  let cursor = 0;
  let totalExcessHours = 0;
  let contentionDisplacementHours = 0;
  let fleetSaturationHours = 0;
  let i = 0;

  const advance = nextAt => {
    const dt = nextAt - cursor;
    if (dt <= 0) return;
    let totalHeld = 0;
    let stepExcess = 0;
    for (const [team, count] of teamCounts.entries()) {
      totalHeld += count;
      heldRunnerHoursByTeam.set(team, (heldRunnerHoursByTeam.get(team) ?? 0) + count * dt);
      const excess = Math.max(0, count - fairShare);
      if (excess > 0) {
        stepExcess += excess;
        excessRunnerHoursByTeam.set(team, (excessRunnerHoursByTeam.get(team) ?? 0) + excess * dt);
      }
    }
    totalExcessHours += stepExcess * dt;
    if (totalHeld >= runnerCapacity) {
      fleetSaturationHours += dt;
      contentionDisplacementHours += stepExcess * dt;
    } else if (stepExcess > 0 && rejectionHours.has(Math.floor(cursor))) {
      contentionDisplacementHours += stepExcess * dt;
    }
    cursor = nextAt;
  };

  while (i < deltas.length) {
    const t = Math.min(horizonHours, deltas[i].at);
    advance(t);
    while (i < deltas.length && Math.min(horizonHours, deltas[i].at) === t) {
      const d = deltas[i];
      teamCounts.set(d.teamId, Math.max(0, (teamCounts.get(d.teamId) ?? 0) + d.delta));
      i++;
    }
  }
  advance(horizonHours);

  // Attribute each rejection event to displaced admission vs stranded team-capacity rejection.
  // Re-evaluate team slot counts right at each rejection timestamp.
  let totalDisplacedAdmissions = 0;
  let totalStrandedRejections = 0;
  /** @type {Array<{ at: number, teamId: string, reason: string }>} */
  const rejections = events
    .filter(ev => ev.type === "rejected" && ev.teamId)
    .map(ev => ({ at: ev.at, teamId: ev.teamId, reason: ev.reason ?? "" }))
    .sort((a, b) => a.at - b.at);

  const evalTeamCounts = new Map(teamList.map(t => [t, 0]));
  let di = 0;
  for (const rej of rejections) {
    while (di < deltas.length && deltas[di].at <= rej.at) {
      const d = deltas[di];
      evalTeamCounts.set(d.teamId, Math.max(0, (evalTeamCounts.get(d.teamId) ?? 0) + d.delta));
      di++;
    }
    teamRejections.set(rej.teamId, (teamRejections.get(rej.teamId) ?? 0) + 1);
    let fleetHeld = 0;
    let otherAboveFair = false;
    for (const [team, count] of evalTeamCounts.entries()) {
      fleetHeld += count;
      if (team !== rej.teamId && count > fairShare) otherAboveFair = true;
    }
    const ownHeld = evalTeamCounts.get(rej.teamId) ?? 0;
    if (rej.reason === "team capacity" && fleetHeld < runnerCapacity) {
      totalStrandedRejections++;
      teamStranded.set(rej.teamId, (teamStranded.get(rej.teamId) ?? 0) + 1);
    } else if ((rej.reason === "concurrency" || rej.reason === "prior leases") && ownHeld < fairShare && otherAboveFair) {
      totalDisplacedAdmissions++;
      teamDisplaced.set(rej.teamId, (teamDisplaced.get(rej.teamId) ?? 0) + 1);
    }
  }

  /** @type {Record<string, any>} */
  const perTeam = {};
  const teamMeanWaits = [];
  for (const team of teamList) {
    const tRunner = runnerItems.filter(it => it.teamId === team);
    const tReview = reviewItems.filter(it => it.teamId === team);
    const completedWaits = tReview.filter(it => it.status === "completed").map(it => it.waitHours);
    const waitDist = summarizeDistribution(completedWaits);
    if (waitDist.mean !== null) teamMeanWaits.push(waitDist.mean);
    perTeam[team] = {
      executions: tRunner.filter(it => it.status === "completed").length,
      rejected: teamRejections.get(team) ?? 0,
      displacedAdmissions: teamDisplaced.get(team) ?? 0,
      strandedRejections: teamStranded.get(team) ?? 0,
      heldRunnerHours: heldRunnerHoursByTeam.get(team) ?? 0,
      excessRunnerHours: excessRunnerHoursByTeam.get(team) ?? 0,
      reviewCompleted: completedWaits.length,
      reviewCanceled: tReview.filter(it => it.status === "canceled").length,
      reviewWaitMean: waitDist.mean,
      reviewWaitP90: waitDist.p90,
    };
  }

  const totalHeldHours = [...heldRunnerHoursByTeam.values()].reduce((s, x) => s + x, 0);
  return {
    fairShareSlots: fairShare,
    crossTeamExcessRunnerHours: totalExcessHours,
    crossTeamDisplacementHours: contentionDisplacementHours,
    crossTeamDisplacementShare: totalHeldHours > 0 ? totalExcessHours / totalHeldHours : 0,
    displacedAdmissions: totalDisplacedAdmissions,
    strandedRejections: totalStrandedRejections,
    fleetSaturationHours,
    teamWaitInequality: gini(teamMeanWaits),
    perTeam,
  };
}

/**
 * Validate conservation identities and Little's Law (both finite-horizon sample-path
 * exact identity and optional stationary-window completed-item check).
 * @param {readonly Record<string, any>[]} events
 * @param {readonly Record<string, any>[]} items
 * @param {{ horizonHours: number, initialReviewQueue?: number, stationaryWindow?: [number, number] | null }} options
 */
export function validateConservationAndLittlesLaw(events, items, options) {
  const { horizonHours, initialReviewQueue = 0, stationaryWindow = null } = options;
  const T = Math.max(0, horizonHours);
  const admissionItems = items.filter(it => it.stage === "admission");
  const runnerItems = items.filter(it => it.stage === "runner" || it.stage === "ci");
  const reviewItems = items.filter(it => it.stage === "review");

  const offered = events.filter(e => e.type === "arrived" && e.stage === "admission").length;
  const admitted = events.filter(e => e.type === "admitted" && e.stage === "admission").length;
  const rejected = events.filter(e => e.type === "rejected" && e.stage === "admission").length;
  const admissionRightCensored = admissionItems.filter(it => it.status === "right_censored").length;
  const admissionConserved = offered === 0 || offered === admitted + rejected + admissionRightCensored;

  const runnerEntered = runnerItems.length;
  const runnerCompleted = runnerItems.filter(it => it.status === "completed").length;
  const runnerCanceled = runnerItems.filter(it => it.status === "canceled").length;
  const runnerRightCensored = runnerItems.filter(it => it.status === "right_censored").length;
  const runnerConserved = runnerEntered === runnerCompleted + runnerCanceled + runnerRightCensored;

  const reviewEntered = reviewItems.length;
  const reviewCompleted = reviewItems.filter(it => it.status === "completed").length;
  const reviewCanceled = reviewItems.filter(it => it.status === "canceled").length;
  const reviewAbandoned = reviewItems.filter(it => it.status === "abandoned").length;
  const reviewRightCensored = reviewItems.filter(it => it.status === "right_censored").length;
  const reviewConserved = reviewEntered === reviewCompleted + reviewCanceled + reviewAbandoned + reviewRightCensored;

  const maxElapsedDiscrepancy = reviewItems.reduce((maxErr, it) =>
    Math.max(maxErr, Math.abs(it.elapsedHours - (it.waitHours + it.serviceHours))), 0);
  const timeDecompositionConserved = maxElapsedDiscrepancy < 1e-9;

  // Exact sample-path Little's Law on [0, T] (Denning & Buzen 1978; Little 2011):
  // L_q = (1/T) * integral_0^T Q(t) dt === (N_all / T) * mean(wait_i)
  const queueSeries = buildOccupancySeries(reviewItems.flatMap(it => it.queueIntervals), T);
  const serviceSeries = buildOccupancySeries(reviewItems.flatMap(it => it.serviceIntervals), T);
  const wipSeries = buildOccupancySeries(
    reviewItems.flatMap(it => [...it.queueIntervals, ...it.serviceIntervals]),
    T,
  );
  const nAll = reviewItems.length;
  const lambdaAll = T > 0 ? nAll / T : 0;
  const meanWaitAll = nAll > 0 ? reviewItems.reduce((s, it) => s + it.waitHours, 0) / nAll : 0;
  const meanElapsedAll = nAll > 0 ? reviewItems.reduce((s, it) => s + it.elapsedHours, 0) / nAll : 0;
  const predictedLqAll = lambdaAll * meanWaitAll;
  const predictedLAll = lambdaAll * meanElapsedAll;
  const lqAbsError = Math.abs(queueSeries.timeWeightedMean - predictedLqAll);
  const lqRelError = queueSeries.timeWeightedMean > 1e-12 ? lqAbsError / queueSeries.timeWeightedMean : lqAbsError;
  const lAbsError = Math.abs((queueSeries.timeWeightedMean + serviceSeries.timeWeightedMean) - predictedLAll);
  const lRelError = wipSeries.timeWeightedMean > 1e-12 ? lAbsError / wipSeries.timeWeightedMean : lAbsError;

  // Completed-only operational Little's Law ratio (sensitive to non-stationarity & cancellation!)
  const lambdaCompleted = T > 0 ? reviewCompleted / T : 0;
  const completedWaits = reviewItems.filter(it => it.status === "completed").map(it => it.waitHours);
  const meanWaitCompleted = completedWaits.length
    ? completedWaits.reduce((s, x) => s + x, 0) / completedWaits.length
    : 0;
  const predictedLqCompleted = lambdaCompleted * meanWaitCompleted;
  const completedLqRelError = queueSeries.timeWeightedMean > 1e-12
    ? Math.abs(queueSeries.timeWeightedMean - predictedLqCompleted) / queueSeries.timeWeightedMean
    : 0;

  let stationaryCheck = null;
  if (stationaryWindow && stationaryWindow[1] > stationaryWindow[0]) {
    const [wStart, wEnd] = stationaryWindow;
    const wLen = wEnd - wStart;
    const clippedQueue = reviewItems.flatMap(it => it.queueIntervals)
      .map(([a, b]) => /** @type {[number, number]} */ ([Math.max(wStart, a) - wStart, Math.min(wEnd, b) - wStart]))
      .filter(([a, b]) => b > a);
    const winSeries = buildOccupancySeries(clippedQueue, wLen);
    const winCompleted = reviewItems.filter(it =>
      it.status === "completed" && it.exitedAt !== null && it.exitedAt > wStart && it.exitedAt <= wEnd);
    const winArrivals = reviewItems.filter(it =>
      it.enteredAt !== null && it.enteredAt >= wStart && it.enteredAt < wEnd);
    const winLambda = wLen > 0 ? winCompleted.length / wLen : 0;
    const winWq = winCompleted.length
      ? winCompleted.reduce((s, it) => s + it.waitHours, 0) / winCompleted.length
      : 0;
    const winPredicted = winLambda * winWq;
    const winRelErr = winSeries.timeWeightedMean > 1e-12
      ? Math.abs(winSeries.timeWeightedMean - winPredicted) / winSeries.timeWeightedMean
      : 0;
    stationaryCheck = {
      windowHours: [wStart, wEnd],
      arrivals: winArrivals.length,
      completions: winCompleted.length,
      boundaryImbalance: Math.abs(winArrivals.length - winCompleted.length),
      observedLq: winSeries.timeWeightedMean,
      lambdaPerHour: winLambda,
      meanWaitHours: winWq,
      predictedLq: winPredicted,
      relativeError: winRelErr,
      withinTolerance: winRelErr <= 0.15,
    };
  }

  return {
    conserved: admissionConserved && runnerConserved && reviewConserved && timeDecompositionConserved,
    admission: { offered, admitted, rejected, rightCensored: admissionRightCensored, conserved: admissionConserved },
    runner: { entered: runnerEntered, completed: runnerCompleted, canceled: runnerCanceled, rightCensored: runnerRightCensored, conserved: runnerConserved },
    review: {
      initial: initialReviewQueue,
      entered: reviewEntered,
      completed: reviewCompleted,
      canceled: reviewCanceled,
      abandoned: reviewAbandoned,
      rightCensored: reviewRightCensored,
      conserved: reviewConserved,
    },
    timeDecomposition: { maxElapsedDiscrepancy, conserved: timeDecompositionConserved },
    littlesLaw: {
      samplePathQueue: {
        observedLq: queueSeries.timeWeightedMean,
        lambdaAllPerHour: lambdaAll,
        meanWaitAllHours: meanWaitAll,
        predictedLq: predictedLqAll,
        absoluteError: lqAbsError,
        relativeError: lqRelError,
        verified: lqRelError < 1e-9,
      },
      samplePathWip: {
        observedL: queueSeries.timeWeightedMean + serviceSeries.timeWeightedMean,
        lambdaAllPerHour: lambdaAll,
        meanElapsedAllHours: meanElapsedAll,
        predictedL: predictedLAll,
        absoluteError: lAbsError,
        relativeError: lRelError,
        verified: lRelError < 1e-9,
      },
      completedOnlyQueue: {
        observedLq: queueSeries.timeWeightedMean,
        lambdaCompletedPerHour: lambdaCompleted,
        meanWaitCompletedHours: meanWaitCompleted,
        predictedLq: predictedLqCompleted,
        relativeError: completedLqRelError,
      },
      stationaryWindow: stationaryCheck,
    },
  };
}

/**
 * Reduce post-surge recovery trajectory and unfinished obligations.
 * Strictly evaluates recovery AFTER the surge window ends, separating genuine
 * service-based drain from cancellation-based clearing.
 * @param {readonly Record<string, any>[]} reviewItems
 * @param {readonly Record<string, any>[]} runnerItems
 * @param {ReturnType<typeof buildOccupancySeries>} reviewQueueSeries
 * @param {ReturnType<typeof buildOccupancySeries>} reviewServiceSeries
 * @param {{ horizonHours: number, surgeWindowHours: [number, number], debt?: number }} options
 */
export function reduceRecoveryTrajectory(reviewItems, runnerItems, reviewQueueSeries, reviewServiceSeries, options) {
  const { horizonHours, surgeWindowHours, debt = 0 } = options;
  const [surgeStart, surgeEnd] = surgeWindowHours;

  // Peak review queue during the surge window
  let peakDuringSurge = 0;
  for (const seg of reviewQueueSeries.segments) {
    if (seg.end > surgeStart && seg.start < surgeEnd && seg.count > peakDuringSurge) {
      peakDuringSurge = seg.count;
    }
  }

  // Surge cohort: items entering review during [surgeStart, surgeEnd]
  const surgeCohort = reviewItems.filter(it =>
    it.enteredAt !== null && it.enteredAt >= surgeStart && it.enteredAt <= surgeEnd);
  const surgeCohortCompleted = surgeCohort.filter(it => it.status === "completed");
  const surgeCohortCanceled = surgeCohort.filter(it => it.status === "canceled");
  const surgeCohortRightCensored = surgeCohort.filter(it => it.status === "right_censored");

  // Unfinished items just before surgeEnd (surgeEnd - 1e-6) so Sunday-night cancellations
  // at surgeEnd do not conceal the backlog that accumulated during the surge.
  const probeBeforeEnd = Math.max(0, surgeEnd - 1e-6);
  const unfinishedAtSurgeEnd = sampleOccupancyAt(reviewQueueSeries.segments, probeBeforeEnd) +
    sampleOccupancyAt(reviewServiceSeries.segments, probeBeforeEnd);
  const unfinishedAfterSurgeEnd = sampleOccupancyAt(reviewQueueSeries.segments, surgeEnd) +
    sampleOccupancyAt(reviewServiceSeries.segments, surgeEnd);

  // Post-surge service recovery: time after surgeEnd until every item that was waiting at
  // probeBeforeEnd has been completed by service. Right-censored (-1) if any such item was
  // canceled instead of served, or remained unfinished at horizonHours.
  const surgeEndBacklogItems = reviewItems.filter(it =>
    it.enteredAt !== null && it.enteredAt <= probeBeforeEnd &&
    (it.exitedAt === null || it.exitedAt > probeBeforeEnd));

  let postSurgeRecoveryHours = 0;
  if (surgeEndBacklogItems.length > 0) {
    if (surgeEndBacklogItems.some(it => it.status !== "completed")) {
      postSurgeRecoveryHours = -1; // right-censored or discarded via cancellation
    } else {
      const lastFinish = Math.max(...surgeEndBacklogItems.map(it => it.exitedAt ?? horizonHours));
      postSurgeRecoveryHours = Math.max(0, lastFinish - surgeEnd);
    }
  }

  // Also track raw queue-clear time (first hour >= surgeEnd where Q+S == 0, regardless of cause)
  let postSurgeClearHours = -1;
  const startDay = Math.floor(surgeEnd / 24);
  const endDay = Math.floor(horizonHours / 24);
  /** @type {Array<{ day: number, hour: number, queue: number, inService: number, remainingSurgeCohort: number }>} */
  const dailyTrajectory = [];
  for (let h = Math.ceil(surgeEnd); h <= Math.floor(horizonHours); h++) {
    const q = sampleOccupancyAt(reviewQueueSeries.segments, h);
    const s = sampleOccupancyAt(reviewServiceSeries.segments, h);
    if (postSurgeClearHours < 0 && q + s === 0) {
      postSurgeClearHours = h - surgeEnd;
    }
  }
  for (let d = startDay; d <= endDay; d++) {
    const h = Math.min(horizonHours, d * 24);
    const q = sampleOccupancyAt(reviewQueueSeries.segments, h);
    const s = sampleOccupancyAt(reviewServiceSeries.segments, h);
    const remainingSurgeCohort = surgeCohort.filter(it => it.exitedAt === null || it.exitedAt > h).length;
    dailyTrajectory.push({ day: d, hour: h, queue: q, inService: s, remainingSurgeCohort });
  }

  const rightCensoredReview = reviewItems.filter(it => it.status === "right_censored").length;
  const rightCensoredRunner = runnerItems.filter(it => it.status === "right_censored").length;
  return {
    surgeWindowHours: [surgeStart, surgeEnd],
    peakDuringSurge,
    unfinishedAtSurgeEnd,
    unfinishedAfterSurgeEnd,
    surgeCohortTotal: surgeCohort.length,
    surgeCohortCompleted: surgeCohortCompleted.length,
    surgeCohortCanceled: surgeCohortCanceled.length,
    surgeCohortRightCensored: surgeCohortRightCensored.length,
    surgeCohortCompletionRate: surgeCohort.length > 0 ? surgeCohortCompleted.length / surgeCohort.length : 1,
    postSurgeRecoveryHours,
    postSurgeClearHours,
    unfinishedObligationsAtCutoff: {
      reviewQueueAndService: rightCensoredReview,
      runnerInFlight: rightCensoredRunner,
      totalWorkItems: rightCensoredReview + rightCensoredRunner,
      maintenanceDebtHours: debt,
    },
    dailyTrajectory,
  };
}

/**
 * Master reusable enterprise flow reducer converting a canonical stage-level lifecycle log
 * into time-weighted occupancy, backlog age, P50/P75/P90/P99 wait/service times,
 * resource utilization & saturation, throughput/WIP, cross-team displacement,
 * recovery trajectories, survival/censoring accounting, and conservation/Little's Law checks.
 *
 * @param {readonly Record<string, any>[]} events
 * @param {{
 *   horizonHours: number,
 *   teams?: readonly string[],
 *   runnerCapacity?: number,
 *   reviewerCapacity?: number,
 *   reviewerShiftHoursPerDay?: number,
 *   reviewerCalendar?: boolean,
 *   reviewSaturationHours?: number,
 *   initialReviewQueue?: number,
 *   surgeWindowHours?: [number, number],
 *   debt?: number,
 *   budgetExhaustionDay?: number,
 *   stationaryWindow?: [number, number] | null,
 * }} options
 */
export function reduceEnterpriseFlow(events, options) {
  const {
    horizonHours,
    teams = [],
    runnerCapacity = 1,
    reviewerCapacity = 1,
    reviewerShiftHoursPerDay = 6,
    reviewerCalendar = true,
    reviewSaturationHours = 0,
    initialReviewQueue = 0,
    surgeWindowHours = [14 * 24, 21 * 24],
    debt = 0,
    budgetExhaustionDay = -1,
    stationaryWindow = null,
  } = options;

  const T = Math.max(1e-9, horizonHours);
  const items = reconstructItemLifecycles(events, horizonHours);
  const runnerItems = items.filter(it => it.stage === "runner" || it.stage === "ci");
  const reviewItems = items.filter(it => it.stage === "review");

  const reviewQueueSeries = buildOccupancySeries(reviewItems.flatMap(it => it.queueIntervals), horizonHours);
  const reviewServiceSeries = buildOccupancySeries(reviewItems.flatMap(it => it.serviceIntervals), horizonHours);
  const runnerLeaseSeries = buildOccupancySeries(runnerItems.flatMap(it => it.resourceIntervals), horizonHours);

  const completedReview = reviewItems.filter(it => it.status === "completed");
  const completedRunner = runnerItems.filter(it => it.status === "completed");

  const reviewWaitDist = summarizeDistribution(completedReview.map(it => it.waitHours));
  const reviewServiceDist = summarizeDistribution(completedReview.map(it => it.serviceHours));
  const reviewEffortDist = summarizeDistribution(completedReview.map(it => it.effortHours));
  const reviewElapsedDist = summarizeDistribution(completedReview.map(it => it.elapsedHours));

  const runnerWaitDist = summarizeDistribution(completedRunner.map(it => it.waitHours));
  const runnerServiceDist = summarizeDistribution(completedRunner.map(it => it.serviceHours));
  const runnerElapsedDist = summarizeDistribution(completedRunner.map(it => it.elapsedHours));
  const runnerLeaseDist = summarizeDistribution(completedRunner.map(it => it.leaseHours));

  const backlogAge = reduceBacklogAge(reviewItems, horizonHours);
  const displacement = reduceCrossTeamDisplacement(events, runnerItems, reviewItems, {
    horizonHours,
    teams,
    runnerCapacity,
  });

  // Available reviewer hours across working days in [0, horizonHours]
  const totalDays = Math.floor(horizonHours / 24);
  let workingDays = 0;
  for (let d = 0; d < totalDays; d++) {
    if (!reviewerCalendar || d % 7 < 5) workingDays++;
  }
  const availableReviewerHours = Math.max(1e-9, workingDays * reviewerCapacity * reviewerShiftHoursPerDay);
  const totalReviewerEffort = reviewItems.reduce((s, it) => s + it.effortHours, 0);
  const totalRunnerService = runnerItems.reduce((s, it) => s + it.serviceHours, 0);
  const availableRunnerHours = Math.max(1e-9, runnerCapacity * T);

  const reviewInterruptions = reviewItems.reduce((s, it) => s + it.interruptions, 0);
  const reviewKm = kaplanMeier(
    reviewItems.map(it => ({
      duration: it.waitHours,
      event: it.status === "completed",
    })),
    Math.max(1, ...reviewItems.map(it => it.waitHours), 1),
  );

  const recovery = reduceRecoveryTrajectory(
    reviewItems,
    runnerItems,
    reviewQueueSeries,
    reviewServiceSeries,
    { horizonHours, surgeWindowHours, debt },
  );

  const conservation = validateConservationAndLittlesLaw(events, items, {
    horizonHours,
    initialReviewQueue,
    stationaryWindow,
  });

  const conformance = checkLogConformance(events);
  const totalReviewEntered = reviewItems.length;
  const canceledCount = reviewItems.filter(it => it.status === "canceled").length;
  const abandonedCount = reviewItems.filter(it => it.status === "abandoned").length;
  const rightCensoredReview = reviewItems.filter(it => it.status === "right_censored").length;
  const rightCensoredRunner = runnerItems.filter(it => it.status === "right_censored").length;

  const runnerSaturationHours = displacement.fleetSaturationHours +
    (displacement.strandedRejections > 0
      ? new Set(events.filter(e => e.type === "rejected" && e.reason === "team capacity").map(e => Math.floor(e.at))).size
      : 0);

  return {
    contract: MEASUREMENT_CONTRACT_VERSION,
    horizonHours,
    occupancy: {
      reviewQueueTw: reviewQueueSeries.timeWeightedMean,
      reviewServiceTw: reviewServiceSeries.timeWeightedMean,
      reviewWipTw: reviewQueueSeries.timeWeightedMean + reviewServiceSeries.timeWeightedMean,
      reviewPeak: reviewQueueSeries.peak,
      reviewCongestedHours: reviewQueueSeries.congestedHours,
      reviewCongestedShare: reviewQueueSeries.congestedShare,
      reviewEpisodeCount: reviewQueueSeries.episodes.length,
      runnerWipTw: runnerLeaseSeries.timeWeightedMean,
      runnerPeak: runnerLeaseSeries.peak,
      runnerCongestedHours: runnerLeaseSeries.congestedHours,
    },
    backlogAge,
    waitingTimes: {
      review: reviewWaitDist,
      runner: runnerWaitDist,
    },
    serviceTimes: {
      review: reviewServiceDist,
      reviewEffort: reviewEffortDist,
      runner: runnerServiceDist,
    },
    elapsedTimes: {
      review: reviewElapsedDist,
      runner: runnerElapsedDist,
      runnerLease: runnerLeaseDist,
    },
    utilization: {
      runnerServiceUtilization: totalRunnerService / availableRunnerHours,
      runnerLeaseUtilization: runnerLeaseSeries.timeWeightedMean / Math.max(1, runnerCapacity),
      runnerFleetSaturationHours: displacement.fleetSaturationHours,
      runnerSaturationHours,
      reviewUtilization: totalReviewerEffort / availableReviewerHours,
      reviewSaturationHours,
      reviewInterruptions,
      availableReviewerHours,
      availableRunnerHours,
    },
    throughput: {
      reviewPerHour: completedReview.length / T,
      reviewPerDay: (completedReview.length / T) * 24,
      runnerPerHour: completedRunner.length / T,
      runnerPerDay: (completedRunner.length / T) * 24,
      budgetExhaustionDay,
    },
    displacement,
    recovery,
    survival: {
      counts: {
        enteredReview: totalReviewEntered,
        completed: completedReview.length,
        canceled: canceledCount,
        abandoned: abandonedCount,
        rightCensoredReview,
        rightCensoredRunner,
        rightCensoredTotal: rightCensoredReview + rightCensoredRunner,
      },
      rates: {
        completionRate: totalReviewEntered > 0 ? completedReview.length / totalReviewEntered : 0,
        cancellationRate: totalReviewEntered > 0 ? canceledCount / totalReviewEntered : 0,
        censoringRate: totalReviewEntered > 0 ? (canceledCount + abandonedCount + rightCensoredReview) / totalReviewEntered : 0,
      },
      reviewKaplanMeier: reviewKm,
      naiveVsKmBiasHours: reviewKm.rmstHours !== null && reviewWaitDist.mean !== null
        ? reviewKm.rmstHours - reviewWaitDist.mean
        : 0,
    },
    conservation,
    conformance,
    /** Flat numeric scalar summary directly consumable by CracktroSim worker `State`. */
    scalars: {
      reviewQueueTw: reviewQueueSeries.timeWeightedMean,
      reviewWipTw: reviewQueueSeries.timeWeightedMean + reviewServiceSeries.timeWeightedMean,
      reviewWaitMean: reviewWaitDist.mean ?? 0,
      reviewWaitP50: reviewWaitDist.p50 ?? 0,
      reviewWaitP75: reviewWaitDist.p75 ?? 0,
      reviewWaitP90: reviewWaitDist.p90 ?? 0,
      reviewWaitP99: reviewWaitDist.p99 ?? 0,
      reviewServiceMean: reviewServiceDist.mean ?? 0,
      reviewServiceP90: reviewServiceDist.p90 ?? 0,
      backlogAgeMean: backlogAge.timeWeightedMeanHours,
      backlogAgeP90: backlogAge.snapshotDistribution.p90 ?? 0,
      reviewUtilization: totalReviewerEffort / availableReviewerHours,
      reviewSaturationHours,
      reviewInterruptions,
      runnerWaitMean: runnerWaitDist.mean ?? 0,
      runnerWaitP90: runnerWaitDist.p90 ?? 0,
      runnerWaitP99: runnerWaitDist.p99 ?? 0,
      runnerServiceMean: runnerServiceDist.mean ?? 0,
      runnerLeaseUtilization: runnerLeaseSeries.timeWeightedMean / Math.max(1, runnerCapacity),
      runnerServiceUtilization: totalRunnerService / availableRunnerHours,
      runnerSaturationHours,
      throughputPerDay: (completedReview.length / T) * 24,
      crossTeamDisplacementHours: displacement.crossTeamExcessRunnerHours,
      displacedAdmissions: displacement.displacedAdmissions,
      strandedRejections: displacement.strandedRejections,
      postSurgeRecoveryHours: recovery.postSurgeRecoveryHours,
      unfinishedAtSurgeEnd: recovery.unfinishedAtSurgeEnd,
      budgetExhaustionDay,
      rightCensoredItems: rightCensoredReview + rightCensoredRunner,
      reviewRmstHours: reviewKm.rmstHours ?? 0,
      littleLawRelError: conservation.littlesLaw.samplePathQueue.relativeError,
    },
  };
}

/**
 * Compute FHWA-inspired time-dependent variation envelopes (diurnal hour-of-day
 * and day-of-week P10/P50/P90 spreads) from sampled timestamped observations.
 * @param {readonly { at: number, value: number }[]} samples
 */
function computeFhwaEnvelopes(samples) {
  /** @type {number[][]} */
  const byHour = Array.from({ length: 24 }, () => []);
  /** @type {number[][]} */
  const byDow = Array.from({ length: 7 }, () => []);
  for (const s of samples) {
    const h = ((Math.floor(s.at) % 24) + 24) % 24;
    const d = ((Math.floor(s.at / 24) % 7) + 7) % 7;
    byHour[h].push(s.value);
    byDow[d].push(s.value);
  }
  const bucketStats = buckets => buckets.map(vals => {
    if (!vals.length) return null;
    const sorted = [...vals].sort((a, b) => a - b);
    const p10 = percentile(sorted, 0.1) ?? 0;
    const p50 = percentile(sorted, 0.5) ?? 0;
    const p90 = percentile(sorted, 0.9) ?? 0;
    return { n: sorted.length, p10, p50, p90, width: p90 - p10 };
  });
  const diurnal = bucketStats(byHour);
  const weekly = bucketStats(byDow);
  const observedHours = diurnal.filter(Boolean);
  const observedDays = weekly.filter(Boolean);
  const diurnalRange = observedHours.length > 1
    ? Math.max(...observedHours.map(b => b.p50)) - Math.min(...observedHours.map(b => b.p50))
    : 0;
  const weeklyRange = observedDays.length > 1
    ? Math.max(...observedDays.map(b => b.p50)) - Math.min(...observedDays.map(b => b.p50))
    : 0;
  const meanDiurnalWidth = observedHours.length > 1
    ? observedHours.reduce((s, b) => s + b.width, 0) / observedHours.length
    : 0;
  const meanWeeklyWidth = observedDays.length > 1
    ? observedDays.reduce((s, b) => s + b.width, 0) / observedDays.length
    : 0;
  return {
    observedHourBuckets: observedHours.length,
    observedDayBuckets: observedDays.length,
    diurnalRange,
    weeklyRange,
    meanDiurnalWidth,
    meanWeeklyWidth,
    diurnal,
    weekly,
  };
}

/**
 * Compute exact L1 trajectory reconstruction error between a ground-truth continuous
 * piecewise-constant occupancy series `trueSeries` and a coarse periodic observation
 * grid with step `stepHours` (using backward-held / last-observation-carried-backward
 * over each observation window `((k-1)*step, k*step]`).
 * @param {ReturnType<typeof buildOccupancySeries>} trueSeries
 * @param {readonly { at: number, value: number }[]} snapshots
 * @param {number} stepHours
 */
function computeZhoL1Error(trueSeries, snapshots, stepHours) {
  const T = trueSeries.horizonHours;
  if (T <= 0 || stepHours <= 0 || !snapshots.length) return 0;
  let errorIntegral = 0;
  let snapIdx = 0;
  for (const seg of trueSeries.segments) {
    let cur = seg.start;
    while (cur < seg.end) {
      while (snapIdx + 1 < snapshots.length && cur >= snapshots[snapIdx].at) {
        snapIdx++;
      }
      const winEnd = Math.min(seg.end, snapshots[snapIdx].at);
      const dt = Math.max(0, winEnd - cur);
      if (dt > 0) {
        errorIntegral += Math.abs(snapshots[snapIdx].value - seg.count) * dt;
      }
      cur = winEnd > cur ? winEnd : seg.end;
    }
  }
  return errorIntegral / T;
}

/**
 * Project one identical simulation trajectory's canonical lifecycle event log onto
 * `event`, `hourly`, `daily`, and `weekly` observation resolutions.
 * Quantifies aggregation bias, peak attenuation, transient-congestion miss rate,
 * L1 trajectory error, variance retention, and FHWA variation-envelope collapse
 * while keeping simulation resolution completely invariant.
 *
 * @param {readonly Record<string, any>[]} events
 * @param {{ horizonHours: number }} options
 */
export function projectTemporalResolution(events, options) {
  const horizonHours = Math.max(1e-9, options.horizonHours);
  const items = reconstructItemLifecycles(events, horizonHours);
  const reviewItems = items.filter(it => it.stage === "review");
  const runnerItems = items.filter(it => it.stage === "runner");

  const reviewTruth = buildOccupancySeries(reviewItems.flatMap(it => it.queueIntervals), horizonHours);
  const runnerTruth = buildOccupancySeries(runnerItems.flatMap(it => it.resourceIntervals), horizonHours);

  // Fine reference samples (midpoint of each segment + hourly marks) for event-level FHWA envelope
  const eventReviewSamples = [];
  for (let h = 0; h < Math.floor(horizonHours); h++) {
    // Use midpoint h + 0.5 so intra-hour bursts and pre-shift queues are captured cleanly
    eventReviewSamples.push({ at: h + 0.5, value: sampleOccupancyAt(reviewTruth.segments, h + 0.5) });
  }
  const truthEnvelope = computeFhwaEnvelopes(eventReviewSamples);

  /**
   * Project both review and runner occupancy onto one resolution.
   * @param {"event" | "hourly" | "daily" | "weekly"} resolution
   */
  function evaluate(resolution) {
    const meta = OBSERVATION_RESOLUTIONS[resolution];
    if (!meta) throw new RangeError(`Unknown observation resolution: ${resolution}`);
    if (meta.stepHours === 0) {
      return {
        resolution,
        stepHours: 0,
        sampleCount: reviewTruth.segments.length,
        reviewQueueMean: reviewTruth.timeWeightedMean,
        reviewQueueTrue: reviewTruth.timeWeightedMean,
        reviewQueueBias: 0,
        reviewQueueAbsBias: 0,
        reviewQueueRelBias: 0,
        reviewQueuePeak: reviewTruth.peak,
        reviewQueuePeakTrue: reviewTruth.peak,
        reviewPeakAttenuation: 0,
        reviewCongestedShare: reviewTruth.congestedShare,
        reviewCongestedShareTrue: reviewTruth.congestedShare,
        reviewEpisodesTrue: reviewTruth.episodes.length,
        reviewEpisodesDetected: reviewTruth.episodes.length,
        reviewTransientMissRate: 0,
        reviewL1Error: 0,
        reviewVarianceRetention: 1,
        runnerOccupancyMean: runnerTruth.timeWeightedMean,
        runnerOccupancyTrue: runnerTruth.timeWeightedMean,
        runnerPeak: runnerTruth.peak,
        runnerPeakTrue: runnerTruth.peak,
        runnerPeakAttenuation: 0,
        runnerEpisodesTrue: runnerTruth.episodes.length,
        runnerEpisodesDetected: runnerTruth.episodes.length,
        runnerTransientMissRate: 0,
        runnerL1Error: 0,
        diurnalEnvelopeRange: truthEnvelope.diurnalRange,
        weeklyEnvelopeRange: truthEnvelope.weeklyRange,
        envelopeRetention: 1,
        fhwaEnvelope: truthEnvelope,
      };
    }

    const step = meta.stepHours;
    /** @type {Array<{ at: number, value: number }>} */
    const revSnaps = [];
    /** @type {Array<{ at: number, value: number }>} */
    const runSnaps = [];
    for (let t = step; t <= horizonHours + 1e-9; t += step) {
      const probe = Math.min(horizonHours, t);
      revSnaps.push({ at: probe, value: sampleOccupancyAt(reviewTruth.segments, probe) });
      runSnaps.push({ at: probe, value: sampleOccupancyAt(runnerTruth.segments, probe) });
    }

    const n = revSnaps.length;
    const revMean = n ? revSnaps.reduce((s, x) => s + x.value, 0) / n : 0;
    const revPeak = n ? Math.max(...revSnaps.map(x => x.value)) : 0;
    const revCongestedShare = n ? revSnaps.filter(x => x.value > 0).length / n : 0;
    const revVar = n ? revSnaps.reduce((s, x) => s + (x.value - revMean) ** 2, 0) / n : 0;

    // Count true transient congestion episodes detected by at least one snapshot strictly inside [start, end)
    // (or at end when episode extends to horizonHours).
    const countDetected = (episodes, snaps) => {
      let detected = 0;
      for (const [epStart, epEnd] of episodes) {
        const hit = snaps.some(s =>
          s.value > 0 && s.at >= epStart && (s.at < epEnd || (epEnd === horizonHours && s.at <= epEnd)));
        if (hit) detected++;
      }
      return detected;
    };
    const revDetected = countDetected(reviewTruth.episodes, revSnaps);
    const runDetected = countDetected(runnerTruth.episodes, runSnaps);

    const runMean = n ? runSnaps.reduce((s, x) => s + x.value, 0) / n : 0;
    const runPeak = n ? Math.max(...runSnaps.map(x => x.value)) : 0;

    // For FHWA envelope on end-of-interval snapshots (e.g. t=24, 48, ...), shift bucket index
    // by -1e-6 so t=24 belongs to day 0 hour 23 (end of Monday) rather than day 1 hour 0!
    const envSamples = revSnaps.map(s => ({ at: Math.max(0, s.at - 1e-6), value: s.value }));
    const env = computeFhwaEnvelopes(envSamples);
    const truthCombinedRange = truthEnvelope.diurnalRange + truthEnvelope.weeklyRange;
    const obsCombinedRange = env.diurnalRange + env.weeklyRange;

    const revBias = revMean - reviewTruth.timeWeightedMean;
    const revRelBias = reviewTruth.timeWeightedMean > 1e-12 ? revBias / reviewTruth.timeWeightedMean : 0;
    const revPeakAtten = reviewTruth.peak > 0 ? Math.max(0, 1 - revPeak / reviewTruth.peak) : 0;
    const runPeakAtten = runnerTruth.peak > 0 ? Math.max(0, 1 - runPeak / runnerTruth.peak) : 0;

    return {
      resolution,
      stepHours: step,
      sampleCount: n,
      reviewQueueMean: revMean,
      reviewQueueTrue: reviewTruth.timeWeightedMean,
      reviewQueueBias: revBias,
      reviewQueueAbsBias: Math.abs(revBias),
      reviewQueueRelBias: revRelBias,
      reviewQueuePeak: revPeak,
      reviewQueuePeakTrue: reviewTruth.peak,
      reviewPeakAttenuation: revPeakAtten,
      reviewCongestedShare: revCongestedShare,
      reviewCongestedShareTrue: reviewTruth.congestedShare,
      reviewEpisodesTrue: reviewTruth.episodes.length,
      reviewEpisodesDetected: revDetected,
      reviewTransientMissRate: reviewTruth.episodes.length > 0
        ? 1 - revDetected / reviewTruth.episodes.length
        : 0,
      reviewL1Error: computeZhoL1Error(reviewTruth, revSnaps, step),
      reviewVarianceRetention: reviewTruth.variance > 1e-12 ? revVar / reviewTruth.variance : 1,
      runnerOccupancyMean: runMean,
      runnerOccupancyTrue: runnerTruth.timeWeightedMean,
      runnerPeak: runPeak,
      runnerPeakTrue: runnerTruth.peak,
      runnerPeakAttenuation: runPeakAtten,
      runnerEpisodesTrue: runnerTruth.episodes.length,
      runnerEpisodesDetected: runDetected,
      runnerTransientMissRate: runnerTruth.episodes.length > 0
        ? 1 - runDetected / runnerTruth.episodes.length
        : 0,
      runnerL1Error: computeZhoL1Error(runnerTruth, runSnaps, step),
      diurnalEnvelopeRange: env.diurnalRange,
      weeklyEnvelopeRange: env.weeklyRange,
      envelopeRetention: truthCombinedRange > 1e-12 ? Math.min(1, obsCombinedRange / truthCombinedRange) : 1,
      fhwaEnvelope: env,
    };
  }

  return {
    contract: MEASUREMENT_CONTRACT_VERSION,
    horizonHours,
    event: evaluate("event"),
    hourly: evaluate("hourly"),
    daily: evaluate("daily"),
    weekly: evaluate("weekly"),
  };
}
