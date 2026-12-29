import assert from "./assert.js";
import { draw } from "../playbooks/manifest.js";
import { mapProfile, recipe, samplePull } from "../random-recipe.js";
import { series } from "../experiment-statistics.js";

const bands = ["small", "medium", "large"];
const repos = 6, days = 30;

// Two frozen, non-overlapping synthetic months. Every band includes two
// right-censored pulls. Retain the event-level values only in this process.
export function fixture(later = false) {
  const events = bands.flatMap((band, index) => Array.from({ length: 36 }, (_, i) => {
    const bot = i < 14, offset = later ? 1 : 0;
    const seconds = i >= 34 ? null : bot ? (10 + i + offset) * (index + 1) :
      (i - 10 + offset) ** 2 * (index + 1) * 60;
    return { band, lines: [5, 120, 550][index] + i * (index + 1), bot, seconds };
  }));
  const rows = Object.fromEntries([...bands, "all"].map(band => {
    const selected = events.filter(e => band === "all" || e.band === band);
    const served = selected.filter(e => e.seconds != null);
    const times = bot => series(served.filter(e => e.bot === bot).map(e => e.seconds));
    const humanFirst = times(false), botFirst = times(true);
    assert(humanFirst.n >= 10 && botFirst.n >= 10);
    return [band, { n: selected.length, open: selected.length, incomplete: 0, closedUnmerged: 0,
      noResponseOpen: selected.length - served.length, noResponseEnded: 0, lines: series(selected.map(e => e.lines)),
      botFirst, humanFirst, firstHuman: humanFirst, firstReview: humanFirst, merge: series([]) }];
  }));
  const responses = Object.fromEntries([...bands, "all"].map(band => [band,
    series(events.filter(e => e.seconds != null && (band === "all" || e.band === band)).map(e => e.seconds))]));
  const activity = {
    human: { issues: 144, pulls: 108, openIssues: 144, openPulls: 108 },
    copilot: { issues: 0, pulls: 36, openIssues: 0, openPulls: 12 },
    bot: { issues: 24, pulls: 72, openIssues: 24, openPulls: 12 },
    unknown: { issues: 0, pulls: 0, openIssues: 0, openPulls: 0 },
  };
  const observed = { truncatedRepos: 0, activity, people: 60, coders: 48, regulars: 30,
    issueRate: 144 / (days * repos), pullRate: 108 / (days * repos), sampled: events.length, unknownSize: 0, bands: rows };
  return { asOf: later ? "2026-12-01T00:00:00.000Z" : "2026-11-01T00:00:00.000Z", observed, responses };
}

const training = fixture(), holdout = fixture(true);

export function recipeWorkload(seed, workload, { timing = "reference", mapping = "human", tailCap = 2, distribution = "mixture" }) {
  assert(["human", "pooled"].includes(mapping) && ["median", "human", "mixture"].includes(distribution));
  const { observed, asOf } = training;
  const { size, experience, affinity, profile } = mapProfile(observed, repos);
  // The old mapping included non-human submissions in the delegation
  // denominator and all open issues in the starting stock.
  const pooled = mapping === "pooled";
  const activity = Object.values(observed.activity);
  const config = recipe({ seed: draw(2 ** 32, seed, "world"), repos, size, experience,
    affinity: pooled ? 5 * Math.round(20 * observed.activity.copilot.pulls / activity.reduce((n, a) => n + a.pulls, 0)) : affinity,
    profile: { ...profile, issues: pooled ? activity.reduce((n, a) => n + a.openIssues, 0) / repos : profile.issues },
    scan: { version: 2, asOf, days, observed, gameplay: { mapping: "profile-v2", timing, tailCap } } });
  if (!("scan" in config)) throw new Error("Missing synthetic scan");
  const town = workload(false, config.profile.issues);
  const residents = Object.keys(town.developers);
  const delegates = residents.filter(id => town.developers[id].sessionLimit !== 0)
    .slice(0, Math.round(residents.length * config.affinity / 100));
  const sampler = structuredClone(config);
  if (distribution === "human") for (const row of Object.values(sampler.scan.observed.bands)) row.botFirst = series([]);
  const draws = [];
  town.pulls = town.pulls.slice(0, profile.pulls).map((pull, i) => {
    const sample = samplePull(sampler, 1, pull.id);
    if (distribution === "median") {
      sample.first = "human";
      sample.seconds = training.responses.all.p50;
    }
    draws.push(sample);
    const work = { ...pull.work, authorId: residents[i % residents.length] };
    if (timing === "offers" && sample.seconds != null) work.responsePlan = { first: sample.first, seconds: sample.seconds };
    return { id: pull.id, checks: pull.checks, size: sample.size, work };
  });
  assert.equal(draws.length, 16);
  const metrics = {
    responseSamples: draws.filter(d => d.seconds != null).length,
    botSamples: draws.filter(d => d.first === "bot" && d.seconds != null).length,
    fallbackSamples: draws.filter(d => d.pairBand === "all" || d.timingBand === "all").length,
    fixturePulls: observed.sampled, fixtureCensored: observed.bands.all.noResponseOpen,
  };
  const samples = bands.map(band => series(draws.filter(d => d.band === band && d.seconds != null).map(d => d.seconds)));
  for (const [i, band] of bands.entries()) metrics[`${band}Samples`] = samples[i].n;
  for (const q of ["p50", "p75", "p90"]) {
    const errors = samples.map((s, i) => s.n ? Math.abs(s[q] - holdout.responses[bands[i]][q]) : null);
    metrics[`${q}ErrorSeconds`] = errors.includes(null) ? null : errors.reduce((a, b) => a + b, 0) / bands.length;
  }
  return { ...town, seed: config.seed, reviewers: residents.slice(0, profile.reviewers), delegates, metrics };
}
