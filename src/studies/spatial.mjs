import { indivisible, portfolio, twin } from "../engine/convergence-aggregate.js";
import { handoffs, spatialPanels } from "../engine/convergence-spatial.js";
import { completionCounts, measureReviews, reviewKey, reviewPanel } from "../engine/convergence-workload.js";
import { mean } from "../engine/experiment-statistics.js";
import { HOUR } from "../engine/playbooks/calendar.js";
import { canonical } from "../engine/util.js";
import { compareConvergence, pairedDifference } from "./convergence.mjs";

const byKey = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));
const means = (rows, read) => byKey(Object.keys(read(rows[0])), k => mean(rows.map(r => read(r)[k])));
const paired = (rows, key, a, b, tolerance = .25) =>
  pairedDifference(rows.map(a), rows.map(b), tolerance, `spatial:${key}`);
const count = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const factors = ["shared", "dedicated", "generalist", "specialist", "fragmented", "split"];

function audit({ seed, arm, fixed, spatial: s }) {
  const panel = reviewPanel(seed, arm);
  const { requested, requestedHours, eligibleHours } = fixed.models.native.values;
  function check(cell, dose = 0, repos = 1, n = requested, physical = false) {
    if (!cell || Object.values(cell).some(v => !Number.isFinite(v) || v < 0) ||
        cell.requested !== n || cell.eligibleHours !== eligibleHours || cell.requestedHours !== requestedHours ||
        !count(cell.started, n) || !count(cell.completed, cell.started) || !count(cell.partial, cell.started - cell.completed) ||
        !count(cell.transitions, Number.MAX_SAFE_INTEGER) || !count(cell.crossRepository, repos === 1 ? 0 : cell.transitions) ||
        !count(cell.repositoriesServed, repos) || !count(cell.interrupted, cell.transitions) ||
        !(cell.coordinationHours <= dose * cell.transitions / 60 &&
          cell.physicalHours <= (physical ? eligibleHours : 0) && cell.presentationHours >= 0 &&
          cell.deliveredHours <= requestedHours && cell.occupiedHours <= eligibleHours &&
          cell.deliveredHours + cell.coordinationHours + cell.physicalHours <= cell.occupiedHours + 1e-8))
      throw new Error("Unreconciled spatial service");
  }
  check(s.remote);
  const receipts = new Map(s.work.map(([key, start, end, delivered]) =>
    [key, { start, end, delivered, complete: end != null }]));
  const { values } = measureReviews({ ...panel, cutoff: 15 }, fixed.rows, receipts, eligibleHours, s.remote.occupiedHours);
  if (s.work.length !== requested || !count(s.extended, requested) ||
      ["started", "completed", "deliveredHours"].some(k => values[k] !== s.remote[k]) ||
      s.remote.partial !== [...receipts.values()].filter(r => !r.complete && r.delivered).length)
    throw new Error("Unmatched spatial receipts");
  for (const dose of handoffs) check(s.coordination[dose], dose);
  if (arm === "D") {
    check(s.multi, 0, 2);
    for (const name of factors) for (const dose of handoffs)
      check(s.factors[name][dose], dose, ["shared", "dedicated"].includes(name) ? 2 : 1,
        name === "fragmented" ? requestedHours : requested);
    for (const name of ["compact", "dispersed"]) check(s.physical[name], 0, 1, requested, true);
    const { compact, dispersed, reordered, meeting } = s.layouts;
    if (s.physical.secondsPerTile !== 120 || !(dispersed.roadLength > compact.roadLength && compact.roadLength > 0) ||
        compact.pulls.length !== requested || canonical(compact.pulls.toReversed()) !== canonical(reordered.pulls) ||
        !meeting.compact.room || !meeting.alternate.room || !(meeting.attendeeSeconds > 0) ||
        canonical(meeting.compact.room) === canonical(meeting.alternate.room) ||
        canonical(meeting.compact.pulls) !== canonical(meeting.alternate.pulls) ||
        [dispersed, reordered, meeting.alternate].some(c => typeof c.exact !== "boolean"))
      throw new Error("Unmatched spatial controls");
  }
  return { panel, receipts };
}

function residuals({ fixed: f, spatial: s }, { panel, receipts }) {
  const { rows, requested: { reviewers } } = panel;
  const { native, twin: t, portfolio: p } = f.models;
  const counts = (n, a = t, b = p) => completionCounts(n, a.values.completed, b.values.completed, rows.length);
  const replay = (input, n, seats = reviewers) => counts(n, twin(input, seats), portfolio(input, seats));
  const at = row => receipts.get(reviewKey(row)).start ?? Infinity;
  const ordered = { ...panel, rows: rows.toSorted((a, b) => at(a) - at(b)) };
  const { extended, multi } = spatialPanels(panel);
  const partial = records => Object.values(records).filter(r => !r.complete && r.delivered > 0).length;
  const a = f.aggregate;
  const diagnostics = {
    historical: counts(native.values.completed), remote: counts(s.remote.completed),
    remoteOrder: replay(ordered, s.remote.completed), eightHourShift: replay(extended, s.extended),
    aggregateAuthorIncluded: replay(panel, s.remote.completed, reviewers + 1),
    pooling: { fluid: t.values.completed, indivisible: a.indivisibleCompleted,
      indivisibleRemoteOrder: indivisible(ordered, reviewers) },
    partial: { historical: partial(native.receipts), remote: s.remote.partial, twin: partial(t.receipts),
      portfolio: partial(p.receipts), remoteUnfinishedHours: s.remote.requestedHours - s.remote.deliveredHours },
    quantization: { matchedExtraHours: p.values.requestedHours - s.remote.requestedHours,
      smallStressExtraHours: a.smallRoundingHours, largeStressExtraHours: a.largeRoundingHours,
      smallStressCompletionDelta: a.smallRoundedCompleted - a.smallExactCompleted,
      largeStressCompletionDelta: a.largeRoundedCompleted - a.largeExactCompleted },
  };
  if (s.multi) diagnostics.sharedRepositories = replay(multi, s.multi.completed);
  return diagnostics;
}

function byArm(rows, arm) {
  const diagnostics = byKey(Object.keys(rows[0].diagnostics), name => means(rows, r => r.diagnostics[name]));
  const delta = (name, a, b) => paired(rows, `${arm}:${name}`, a, b);
  return {
    historical: means(rows, ({ fixed: f }) => {
      const { values, service } = f.models.native;
      return { completed: values.completed, eligibleHours: values.eligibleHours, occupiedHours: values.occupiedHours,
        inspectionHours: values.deliveredHours, travelHours: service.organization.travelSeconds / HOUR,
        preparationHours: service.organization.preparationSeconds / HOUR, noTransitCompleted: f.mechanisms.noTransit.completed };
    }),
    remote: means(rows, r => r.spatial.remote),
    remoteMinusHistorical: delta("completed", r => r.spatial.remote.completed, r => r.fixed.models.native.values.completed),
    spreadChange: delta("spread", r => r.diagnostics.remote.spread, r => r.diagnostics.historical.spread),
    diagnostics,
    coordination: byKey(handoffs, dose => ({
      ...means(rows, r => r.spatial.coordination[dose]),
      minusZero: byKey(["completed", "deliveredHours"], k => delta(`dose:${dose}:${k}`,
        r => r.spatial.coordination[dose][k], r => r.spatial.coordination[0][k])),
    })),
  };
}

function geography(rows) {
  const { compact, dispersed, reordered, meeting } = rows[0].spatial.layouts;
  const failures = rows.flatMap(({ seed, spatial: { layouts: l } }) =>
    ["dispersed", "reordered", "meeting"].filter(k => !(k === "meeting" ? l.meeting.alternate : l[k]).exact)
      .map(layout => ({ seed, layout })));
  return {
    arm: "D", seeds: rows.length, exact: !failures.length, failures,
    comparison: "Remote end-of-shift board save, snapshot and entities; exclude poses, walks and presentation seconds.",
    roadLengthFromHall: { compact: compact.roadLength, dispersed: dispersed.roadLength, reordered: reordered.roadLength },
    briefingRooms: [meeting.compact.room, meeting.alternate.room],
    physical: { secondsPerTile: rows[0].spatial.physical.secondsPerTile,
      compact: means(rows, r => r.spatial.physical.compact), dispersed: means(rows, r => r.spatial.physical.dispersed),
      dispersedMinusCompact: byKey(["physicalHours", "deliveredHours", "completed"], k =>
        paired(rows, `physical:${k}`, r => r.spatial.physical.dispersed[k], r => r.spatial.physical.compact[k])) },
  };
}

function sensitivity(blocks) {
  const d = blocks.D;
  const curves = byKey(factors, name => byKey(handoffs, dose => means(d, r => r.spatial.factors[name][dose])));
  // Difference the dose response *within each seed*, never the published
  // means. Fragmentation changes the item denominator; compare hours only.
  const interactions = byKey(handoffs.slice(1), dose => {
    const response = (arm, factor = null) => (i, k) => {
      const s = blocks[arm][i].spatial, cells = factor ? s.factors[factor] : s.coordination;
      return cells[dose][k] - cells[0][k];
    };
    const compare = (a, b, metrics = ["completed", "deliveredHours"]) => byKey(metrics, k => pairedDifference(
      d.map((_, i) => a(i, k)), d.map((_, i) => b(i, k)), .25, `handoff:${dose}:${k}`));
    const base = response("D");
    return { highIntakeStaffing: compare(base, response("B")), lowIntakeStaffing: compare(response("C"), response("A")),
      specialization: compare(response("D", "specialist"), response("D", "generalist")),
      repositories: compare(response("D", "shared"), base),
      dedicatedTeams: compare(response("D", "dedicated"), response("D", "shared")),
      splitShift: compare(response("D", "split"), base),
      fragmented: compare(response("D", "fragmented"), base, ["deliveredHours"]) };
  });
  return { minutes: handoffs, curves, interactions,
    estimand: "Dose minus zero handoff response: two minus one reviewer; otherwise D specialist minus generalist, two repositories minus one, dedicated minus shared, split minus continuous, unit fragments minus original." };
}

export function spatialReport(rows) {
  if (!rows.length || rows.some(r => !r.spatial))
    return { status: "unsupported", reason: "Missing fixed spatial evidence; rerun complete seed blocks." };
  const data = rows.map(r => ({ ...r, diagnostics: residuals(r, audit(r)) })).sort((a, b) => a.seed - b.seed);
  const remote = compareConvergence(data.flatMap(({ seed, arm, fixed, spatial }) =>
    ["native", "twin", "portfolio"].map(model => ({ seed, arm, mode: "fixed", digest: fixed.digest, model,
      values: model === "native" ? spatial.remote : fixed.models[model].values }))),
  { completed: { tolerance: .25, direction: "higher" }, deliveredHours: { tolerance: .25, direction: "neutral" } });
  const blocks = byKey([..."ABCD"], arm => data.filter(r => r.arm === arm));
  return {
    status: "measured", seeds: blocks.D.length, geography: geography(blocks.D), remote,
    arms: byKey(Object.keys(blocks), arm => byArm(blocks[arm], arm)),
    sharedRepositories: means(blocks.D, r => r.spatial.multi),
    coordination: sensitivity(blocks),
    interpretation: "Review-only synthetic service. Physical 120 seconds/tile and handoff costs are exploratory. Spread is descriptive; use paired model differences and factorial contrasts for agreement. Order replay is conditional, not causal.",
    unsupported: ["No aggregate routes, handoffs, individual skill eligibility or within-week portfolio timing.",
      "The short native replays identify shift service only, not week-long waiting, adoption, acceptance, quality or return.",
      "Shared repositories use one board and one roster; dedicated teams are disjoint boards, not an enterprise coordination model."],
  };
}
