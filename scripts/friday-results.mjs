import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import recipe from "../public/cracktro/studies/friday-followup.json" with { type: "json" };
import original from "../public/cracktro/studies/friday-release.json" with { type: "json" };
import { factors, stages } from "../public/cracktro/studies/friday-followup-model.js";
import { binaryContrast, mean, percentile } from "../src/engine/experiment-statistics.js";
import { survival } from "../src/engine/temporal-analysis.js";
import { inference, tail } from "../public/forecast/statistics.js";
import { allocations, baselines, enterprises, information, loss, metrics, readArchive } from "./friday-followup.mjs";
import { isMain } from "../src/is-main.mjs";

const lines = name => readFileSync(new URL(`../spec/empirical/friday-followup-${name}.jsonl`, import.meta.url),
  "utf8").trim().split("\n").map(line => JSON.parse(line));
const map = (keys, fn) => Object.fromEntries(keys.map(k => [k, fn(k)]));
const means = rows => map(metrics, k => rows.every(r => r[k] != null) ? mean(rows.map(r => r[k])) : null);
const paired = (blocks, contrast) => inference(blocks.map(contrast).filter(x => x != null));

function observation(v) {
  assert.equal(v.length, metrics.length);
  return Object.fromEntries(metrics.map((key, i) => {
    assert.ok(Number.isFinite(v[i]) || key === "sentinel" && v[i] === null);
    return [key, v[i]];
  }));
}

export function panel(rows, seeds, arms) {
  assert.equal(rows.length, seeds.length * arms.length);
  const keys = new Map(rows.map(r => [`${r.seed}:${r.policy}`, r]));
  return seeds.map(seed => map(arms, arm => {
    const row = keys.get(`${seed}:${arm}`);
    assert.ok(row, `Missing ${seed}:${arm}`);
    return row;
  }));
}

function recovery(row, cutoff, kind, unit) {
  const sample = row.incidents.filter(c => c.kind === kind && c.onset != null && c.onset < cutoff && c.onset >= 336 * unit)
    .map(c => ({ time: (Math.min(c.recoveredAt ?? cutoff, cutoff) - c.onset) / unit,
      event: c.recoveredAt != null && c.recoveredAt <= cutoff }));
  return { sample, rmst: survival(sample, 168).rmst };
}

// Integrate the union separately for each service. A late deployment
// belongs to its submission cohort, even if it missed the calendar cut.
function portfolioExposure(row, start, arrival) {
  const incidents = row.incidents.filter(c => c.at >= arrival && c.onset != null);
  let total = 0;
  for (const [service, users] of Object.entries({ application: 500, platform: 250 })) {
    let through = start;
    for (const c of incidents.filter(c => c.services.includes(service)).sort((a, b) => a.onset - b.onset)) {
      const end = c.contained ?? row.final.minute;
      total += users * Math.max(0, end - Math.max(c.onset, through));
      through = Math.max(through, end);
    }
  }
  return total;
}

function lifetime(blocks) {
  for (const b of blocks) for (const row of Object.values(b))
    assert.equal(portfolioExposure(row, 20160, 0), row.final.exposure);
  return map(["all", "postWarmupIntake"], cohort => {
    const value = row => portfolioExposure(row, 0, cohort === "all" ? 0 : 20160);
    return { continuous: mean(blocks.map(b => value(b.continuous))), cutoff: mean(blocks.map(b => value(b.cutoff))),
      difference: paired(blocks, b => value(b.cutoff) - value(b.continuous)) };
  });
}

function followup(blocks, reference, unit) {
  const differences = (b, k) => b.cutoff[k].exposure - b[reference][k].exposure;
  const fixed = paired(blocks, b => differences(b, "fixed"));
  const boundary = paired(blocks, b => differences(b, "final") - differences(b, "fixed"));
  const origins = ["infrastructure", "release"];
  const paths = map(["fixed", "follow", "final"], key => {
    const times = map([reference, "cutoff"], arm => blocks.map(b => {
      const row = b[arm], cut = row[key], at = cut.minute ?? cut.week * 168;
      return map(origins, kind => recovery(row, at, kind, unit));
    }));
    return { exposure: paired(blocks, b => differences(b, key)),
      inventory: map([reference, "cutoff"], arm => {
        const first = blocks[0][arm][key];
        return map(Object.keys(first), k => mean(blocks.map(b => b[arm][key][k])));
      }),
      recovery: map(origins, kind => ({
        rmst: paired(blocks.map((_, i) => [times[reference][i][kind].rmst, times.cutoff[i][kind].rmst]),
          ([a, b]) => a == null || b == null ? null : b - a),
        pooled: map([reference, "cutoff"], arm => survival(times[arm].flatMap(t => t[kind].sample), 168)),
      })) };
  });
  const activation = map([reference, "cutoff"], arm => {
    const releases = blocks.flatMap(b => b[arm].incidents.filter(c => c.kind === "release"));
    return { candidates: releases.length, delayed: releases.filter(c => c.onset >= 12 * 168 * unit).length,
      prevented: releases.filter(c => c.prevented).length,
      unactivated: releases.filter(c => c.onset == null && !c.prevented).length };
  });
  const matched = map(origins, kind => {
    const pairs = blocks.map(b => b[reference].incidents.filter(c => c.kind === kind).map(c =>
      [c, b.cutoff.incidents.find(t => t.id === c.id)]).filter(pair => pair.every(c => c.onset != null)));
    return { count: pairs.flat().length, ...map(["onset", "contained", "recoveredAt"], key =>
      paired(pairs, cases => mean(cases.filter(pair => pair.every(c => c[key] != null)).map(([a, b]) =>
        (key === "onset" ? b.onset - a.onset : b[key] - b.onset - (a[key] - a.onset)) / unit)))) };
  });
  return { paths, matched, activation, boundary, fraction: fixed.estimate < 0 ? boundary.estimate / -fixed.estimate : null };
}

function effects(blocks, names) {
  const contrasts = {};
  for (const [i, a] of names.entries()) for (let j = i; j < names.length; j++) {
    const label = i === j ? a : `${a} × ${names[j]}`;
    contrasts[label] = map(["exposure", "ack", "contain", "verify", "authorityWait", "attributed", "scoped", "delivered"], key =>
      paired(blocks, rows => binaryContrast(rows, names, a, names[j], row => row[key])));
  }
  return contrasts;
}

function mechanisms(data) {
  assert.deepEqual(data.metrics, metrics);
  assert.deepEqual(data.mechanisms.map(r => r.seed), enterprises("dev").slice(0, 8).map(t => t.seed));
  const budget = data.mechanisms.map(r => map(Object.keys(allocations), k => observation(r.allocations[k])));
  return { factorial: effects(data.mechanisms.map(r => r.factorial.map(observation)), factors),
    information: effects(data.mechanisms.map(r => r.information.map(observation)), information),
    allocations: map(Object.keys(allocations), k => means(budget.map(b => b[k]))),
    perSlot: map(stages, stage => map(["exposure", "verify", "delivered"], key =>
      paired(budget, b => (b[stage][key] - b.local[key]) / 26))),
    frontier: data.frontier.map(i => data.search.history[i]).map(({ id, means, parameters, score }) =>
      ({ id, means, parameters, score })), selected: data.selected };
}

export function distribution(values) {
  if (values.some(x => x == null)) return { n: values.length, censored: values.filter(x => x == null).length,
    median: null, p95: null, cvar95: null, p99: null };
  const xs = values.toSorted((a, b) => a - b);
  return { ...inference(xs), median: percentile(xs, .5), p95: xs.length >= 100 ? percentile(xs, .95) : null,
    cvar95: xs.length >= 100 ? tail(xs, .95, "min").shortfall : null,
    p99: xs.length >= 1000 ? percentile(xs, .99) : null };
}

function forecast(archive, stream) {
  const rows = archive[stream], arms = [...baselines, "selected"];
  assert.deepEqual(archive.metrics, metrics);
  assert.deepEqual(rows.map(r => [r.seed, r.env]), enterprises(stream).map(t => [t.seed, t.env]));
  const blocks = rows.map(r => map(arms, arm => observation(r.rows[arm])));
  const reference = mean(blocks.map(b => b.local.exposure));
  return map(arms, arm => {
    const risks = map(["late", "growth", "saturation"], k => inference(blocks.map(b => b[arm][k])));
    const exposure = paired(blocks, b => b[arm].exposure - b.local.exposure);
    return { means: means(blocks.map(b => b[arm])), risks,
      precision: { exposure: exposure.se * 1.96 <= .1 * reference,
        risks: Object.values(risks).every(r => r.se * 1.96 <= .035) },
      exposure: distribution(blocks.map(b => b[arm].exposure)),
      recovery: distribution(blocks.map(b => b[arm].sentinel)),
      versusLocal: { exposure, loss: paired(blocks, b => loss(b[arm]) - loss(b.local)),
        early: paired(blocks, b => b[arm].earlyLoss - b.local.earlyLoss),
        late: paired(blocks, b => b[arm].lateLoss - b.local.lateLoss),
        reversals: mean(blocks.map(b => Number(b[arm].earlyLoss < b.local.earlyLoss && b[arm].lateLoss > b.local.lateLoss))) },
      versusRested: map(["earlyDelivery", "lateDelivery", "exposure", "fatigue"], k =>
        paired(blocks, b => b[arm][k] - b.rested[k])) };
  });
}

function strata(rows) {
  const groups = {};
  for (const axis of ["zone", "cluster", "volume"]) for (const value of new Set(rows.map(r => r.env[axis]))) {
    const blocks = rows.filter(r => r.env[axis] === value).map(r => map(["local", "cutoff", "call", "selected"],
      k => observation(r.rows[k])));
    groups[`${axis}:${value}`] = map(["cutoff", "call", "selected"], k => ({
      exposure: paired(blocks, b => b[k].exposure - b.local.exposure),
      deliveries: paired(blocks, b => b[k].delivered - b.local.delivered),
      loss: paired(blocks, b => loss(b[k]) - loss(b.local)),
      lateLoss: paired(blocks, b => b[k].lateLoss - b.local.lateLoss),
    }));
  }
  return groups;
}

function outage(stress) {
  const { rows, metrics: columns } = readArchive("outage");
  assert.deepEqual(columns, metrics);
  assert.deepEqual(rows.map(r => r.seed), stress.map(r => r.seed));
  const arms = ["local", "call", "selected"];
  const blocks = rows.map(r => map(arms, k => observation(r[k])));
  return map(arms, k => ({ means: means(blocks.map(b => b[k])),
    exposureVsLocal: paired(blocks, b => b[k].exposure - b.local.exposure),
    lossVsLocal: paired(blocks, b => loss(b[k]) - loss(b.local)) }));
}

export function results() {
  const bridge = lines("bridge").map(r => ({ ...r, fixed: r.cuts[0], follow: r.cuts[1], final: r.cuts.at(-1) }));
  const arms = Object.values(recipe.arms).map(p => p.policy);
  const cohorts = panel(readArchive("cohorts"), recipe.seeds, arms);
  const workers = panel(lines("registered").map(r => ({ ...r, policy: r.config.policy })), recipe.seeds, arms);
  for (const [i, block] of cohorts.entries()) for (const k of arms) {
    const { fixed, final, stream } = block[k];
    const worker = workers[i][k];
    assert.equal(worker.position.step, recipe.steps);
    const expected = { ...stream, fixedExposure: fixed.exposure, cohortExposure: final.exposure,
      cohortWeek: final.week, cohortPending: final.dormant + final.unresolved };
    for (const [name, value] of Object.entries(worker.state)) assert.equal(value, expected[name]);
  }
  const development = readArchive("development"), validation = readArchive("forecast");
  assert.deepEqual(validation.arms.selected, development.search.history[development.selected].parameters);
  const pairs = panel(bridge, original.seeds, ["continuous", "cutoff"]);
  return { bridge: { ...followup(pairs, "continuous", 60), lifetime: lifetime(pairs) },
    extension: followup(cohorts, "local", 1), mechanisms: mechanisms(development),
    validation: forecast(validation, "validation"), stress: forecast(validation, "stress"),
    exploratory: { strata: strata(validation.validation), outage: outage(validation.stress) } };
}

if (isMain(import.meta.url)) console.log(JSON.stringify(results(), (_, v) =>
  typeof v === "number" ? Number(v.toFixed(6)) : v));
