import { HALL, MEETING_ROOM } from "./catalog.js";
import { HOUR } from "./playbooks/calendar.js";
import { lengthOf, route } from "./layout.js";
import { reviewKey, specialistPanels } from "./convergence-workload.js";
import { fail } from "./util.js";

export const spatialProtocol = Object.freeze({
  version: 1, historical: "legacy",
  policies: Object.freeze(["legacy", "instant", "remote", "coordination", "physical"]),
  handoffMinutes: Object.freeze([0, 5, 15, 30, 60]), adoptionHandoffMinutes: 15,
  incidentEscalationMinutes: 5, geographySecondsPerTile: 120,
});
export const handoffs = spatialProtocol.handoffMinutes;
const secondsPerTile = spatialProtocol.geographySecondsPerTile;

export function spatialPolicy(mode, handoff = 0) {
  return { version: spatialProtocol.version, mode, ...(mode === "coordination" && { minutes: { handoff } }),
    ...(mode === "physical" && { secondsPerTile }) };
}

export function activityPolicy(mode) {
  const policy = spatialPolicy(mode, spatialProtocol.adoptionHandoffMinutes);
  return policy.minutes ? { ...policy, minutes: { ...policy.minutes, incidentEscalation: spatialProtocol.incidentEscalationMinutes } } : policy;
}

export function spatialPanels(panel) {
  return {
    extended: { ...panel, cutoff: 18, calendar: { shifts: [{ day: 0, start: 540, end: 1020 }] } },
    multi: { ...panel, rows: panel.rows.map((row, i) => ({ ...row, repository: `enterprise/r${1 + i % 2}` })) },
  };
}

// Move buildings, not the queue.
function layout(rows, name) {
  return Object.fromEntries(rows.map(({ id }, index) => {
    const i = name === "reordered" ? rows.length - index - 1 : index;
    return [id, name === "dispersed" ? { bx: i % 2 ? 8 : -8, bz: i - 4, slot: 0 } :
      { bx: Math.floor(i / 4), bz: 1, slot: i % 4 }];
  }));
}

function geometry({ world }, rows) {
  const plan = world.plan;
  const point = id => {
    const lot = plan.lots.get(id);
    return lot ? [lot.x, lot.z] : null;
  };
  return { pulls: rows.map(row => point(row.id)), room: point(MEETING_ROOM),
    roadLength: rows.reduce((n, r) => n + (point(r.id) ? lengthOf(route(plan, HALL, r.id)) : 0), 0) };
}

// Compare the complete board save (including pending jobs and random
// streams), observation and repository state before discarding the runs.
function scientificState({ world, snapshot }) {
  const save = world.playbooks.save();
  save.actors = save.actors.map(([id]) => id);
  delete save.humanAccounting.transitions.presentationSeconds;
  const observation = structuredClone(snapshot);
  delete observation.humanAccounting.transitions.presentationSeconds;
  return [save, observation, world.model.entities];
}

function exact(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" ||
      Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Map || a instanceof Set) return exact([...a], [...b]);
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && exact(a[k], b[k]));
}

function evidence({ observation, humanAccounting: accounting, reviewLedger }) {
  const { completed, started, requested, requestedHours, eligibleHours, deliveredHours, occupiedHours } = observation.values;
  const t = accounting.transitions;
  if (t.unattributedSeconds || t.waitingSeconds || t.occupiedSeconds !== accounting.occupiedSeconds ||
      t.physicalSeconds !== accounting.byActivity.travel ||
      t.coordinationSeconds !== (accounting.byActivity.coordination ?? 0))
    fail("Unreconciled spatial transition");
  return { completed, started, requested, requestedHours, eligibleHours, deliveredHours, occupiedHours,
    partial: Object.values(observation.receipts).filter(r => !r.complete && r.delivered > 0).length,
    repositoriesServed: new Set(reviewLedger.requests.filter(r => r.activeInspectionSeconds).map(r => r.repo)).size,
    transitions: t.count, crossRepository: t.crossRepository, interrupted: t.interrupted,
    coordinationHours: t.coordinationSeconds / HOUR, physicalHours: t.physicalSeconds / HOUR,
    presentationHours: t.presentationSeconds / HOUR };
}

export function spatialDiagnostics(input, replay) {
  // No further qualified service is scheduled this week. Compare only
  // service through shift close, not elapsed queue residence or censor ages.
  const panel = { ...input, cutoff: 15 };
  const { rows } = panel;
  function run(p, mode, { handoff = 0, name = "compact", meetings = [], map = null,
    reviewers = ["eli", "bea"].slice(0, p.requested.reviewers), specialist = false } = {}) {
    const team = p.rows[0].team;
    const developers = { author: { team } };
    for (const id of reviewers) {
      const skills = specialist ? id === "eli" ? { api: 100 } : { ui: 100 } :
        p.rows.some(r => r.domain === "ui") ? { api: 100, ui: 100 } : { api: 100 };
      developers[id] = { skills, team };
    }
    const workTransition = spatialPolicy(mode, handoff);
    return replay(p, { reviewers, lots: layout(p.rows, name), map,
      simulation: { meetings, developers, workTransition } });
  }
  const remote = run(panel, "remote");
  const { extended, multi } = spatialPanels(panel);
  const sweep = (p, options = {}) => Object.fromEntries(handoffs.map(handoff =>
    [handoff, evidence(run(p, "coordination", { handoff, ...options }))]));
  const result = {
    remote: evidence(remote), work: rows.map(row => {
      const { start, end, delivered } = remote.observation.receipts[reviewKey(row)];
      return [reviewKey(row), start, end, delivered];
    }),
    extended: run(extended, "remote").values.completed,
    coordination: sweep(panel),
  };
  if (input.arm !== "D") return result;

  const state = scientificState(remote);
  const compare = (run, reference) => ({ ...geometry(run, rows), exact: exact(scientificState(run), reference),
    presentationHours: run.humanAccounting.transitions.presentationSeconds / HOUR });
  const meetings = [{ start: 615, minutes: 15 }];
  const compact = run(panel, "remote", { meetings });
  // Reserve the usual meeting block as parkland without moving any PR.
  const alternate = run(panel, "remote", { meetings, map: { grid: [".H.", "*.."] } });
  const domains = { ...panel, rows: rows.map((row, i) => ({ ...row, domain: i % 2 ? "ui" : "api" })) };
  // Each disjoint team owns one distinct reviewer with a full six-hour
  // calendar. Do not turn the pre-existing five-hour probe into a baseline.
  const separate = specialistPanels(panel).map((p, i) => sweep({ ...p, calendar: panel.calendar },
    { reviewers: [i ? "bea" : "eli"] }));
  const dedicated = Object.fromEntries(handoffs.map(n => [n, Object.fromEntries(Object.keys(separate[0][n])
    .map(k => [k, separate[0][n][k] + separate[1][n][k]]))]));
  const fragmented = { ...panel, rows: rows.flatMap(row => Array.from({ length: row.complexity }, (_, i) =>
    ({ ...row, id: `${row.id}-${i}`, complexity: 1, verificationHours: 1 }))) };
  return { ...result,
    layouts: {
      compact: geometry(remote, rows),
      dispersed: compare(run(panel, "remote", { name: "dispersed" }), state),
      reordered: compare(run(panel, "remote", { name: "reordered" }), state),
      meeting: { compact: geometry(compact, rows), alternate: compare(alternate, scientificState(compact)),
        attendeeSeconds: compact.snapshot.stats.meetingSeconds },
    },
    physical: { secondsPerTile, compact: evidence(run(panel, "physical")),
      dispersed: evidence(run(panel, "physical", { name: "dispersed" })) },
    multi: evidence(run(multi, "remote")),
    factors: { shared: sweep(multi), dedicated, generalist: sweep(domains), specialist: sweep(domains, { specialist: true }),
      fragmented: sweep(fragmented), split: sweep({ ...panel, cutoff: 16.5,
        calendar: { shifts: [{ day: 0, start: 540, end: 720 }, { day: 0, start: 780, end: 960 }] } }) },
  };
}
