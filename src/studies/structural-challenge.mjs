import { isDeepStrictEqual as same } from "node:util";
import frozen from "../../spec/empirical/fixtures/agent-adoption-structural-v1.json" with { type: "json" };
import { mean } from "../engine/experiment-statistics.js";
import { challengeSeeds, structuralPanels } from "./adoption-structural.mjs";
import { sha256Hex } from "./provenance.mjs";
import { checkStructuralPanel } from "./structural-qualification.mjs";
import { staffingPair } from "./structural-staffing.mjs";

const digest = "1ec8c54aa5cdcd38ed1d0deff00069d3351b5c893f75851e9800a1c6179cbbc2";
const by = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));
const contrasts = ["E-A", "F-B", "G-C", "H-D"];
const endpoints = Object.keys(frozen.scorecard.replay.predictions.regular.checks.E);
const blocks = challengeSeeds.filter((_, i) => i % 2 === 0).map((_, i) => challengeSeeds.slice(2 * i, 2 * i + 2));

function ranking(read) {
  const values = [...new Set(contrasts.map(read))].sort((a, b) => b - a);
  return values.map(v => contrasts.filter(k => read(k) === v));
}

function observations(rows) {
  const cells = new Map(rows.map(row => [`${row.seed}/${row.arm}`, row]));
  return by(contrasts, ([high, , low]) => {
    const effects = challengeSeeds.map(seed => {
      const { delta } = staffingPair(cells.get(`${seed}/${low}`), cells.get(`${seed}/${high}`));
      if (endpoints.some(k => !Number.isFinite(delta[k]))) throw new Error("Missing challenge endpoint");
      return delta;
    });
    return by(endpoints, k => effects.map(effect => effect[k]));
  });
}

// The historical check is a joint event, not coverage of the two-town mean.
export function scoreBlocks(values, { predicted, interval }) {
  const [lo, hi] = interval;
  if (values.length !== challengeSeeds.length || !values.every(Number.isFinite))
    throw new Error("Incomplete challenge outcomes");
  const misses = [], residuals = [];
  for (const [i, seeds] of blocks.entries()) {
    const pair = values.slice(i * 2, i * 2 + 2);
    if (pair.some(x => x < lo || x > hi)) misses.push(seeds);
    residuals.push(mean(pair) - predicted);
  }
  return { residuals, misses, mae: mean(residuals.map(Math.abs)) };
}

function score(observed, schedule) {
  const { checks } = frozen.scorecard.replay.predictions[schedule];
  const effects = by(contrasts, c => by(endpoints, k => scoreBlocks(observed[c][k], checks[c[0]][k])));
  const meanAbsoluteResidual = by(endpoints, k => mean(contrasts.map(c => effects[c][k].mae)));
  const failed = contrasts.flatMap(c => endpoints.flatMap(k => effects[c][k].misses)).length;
  const predicted = ranking(c => checks[c[0]].cleanMerges.predicted);
  const realized = ranking(c => mean(observed[c].cleanMerges));
  return { schedule, effects, meanAbsoluteResidual, failed, total: blocks.length * contrasts.length * endpoints.length,
    cleanGainRanking: { predicted, realized, agreement: same(predicted, realized) } };
}

export function staffingChallenge(regular, compressed) {
  if (sha256Hex(frozen) !== digest) throw new Error("Frozen structural forecasts changed");
  const { specs } = structuralPanels();
  checkStructuralPanel("challenge-regular", regular, specs["challenge-regular"]);
  checkStructuralPanel("challenge-compressed", compressed, specs["challenge-compressed"]);
  const observed = { regular: observations(regular), compressed: observations(compressed) };
  const replication = score(observed.regular, "regular");
  const blind = score(observed.compressed, "regular");
  const conditioned = score(observed.compressed, "compressed");
  const lowerWaitError = conditioned.meanAbsoluteResidual.reviewWaitingHours < blind.meanAbsoluteResidual.reviewWaitingHours;
  const moreCovered = conditioned.failed < blind.failed;
  return { source: digest, scope: "Synthetic only; spent on disclosure", blocks, observed, replication, blind, conditioned,
    prediction: { lowerWaitError, moreCovered, survived: lowerWaitError && moreCovered } };
}
