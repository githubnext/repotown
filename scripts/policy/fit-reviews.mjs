import RepoTown from "../../src/engine/index.js";
import { decisions } from "./data.mjs";
import { scenario, simulate } from "./simulator.mjs";
import { mean } from "./statistics.mjs";
import { train } from "./train.mjs";

const horizons = [8, 24, 48];
const hour = 3600000;
const followup = horizons.at(-1) * hour;
const starter = RepoTown.playbooks.find(book => book.id === "town.review");

function timestamp(value) {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(ms) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) ||
      new Date(ms).toISOString().slice(0, 19) !== value.slice(0, 19)) throw new Error("Expected a UTC GitHub timestamp");
  return ms;
}

// Use only complete follow-up windows. A missing review is not a missing PR.
export function reviewTargets(history) {
  const split = timestamp(history.split), end = timestamp(history.asOf);
  if (split + followup > end || !Array.isArray(history.pulls)) throw new Error("Invalid review history window");
  const development = [], holdout = [], seen = new Set();
  let censored = 0;
  for (const pull of history.pulls) {
    if (!Number.isSafeInteger(pull?.number) || pull.number < 1 || seen.has(pull.number) || !Array.isArray(pull.reviews))
      throw new Error("Expected unique PR numbers and review arrays from one repository");
    seen.add(pull.number);
    const opened = timestamp(pull.createdAt);
    let first = Infinity;
    for (const review of pull.reviews) {
      if (review?.state === "PENDING") continue;
      if (!["APPROVED", "CHANGES_REQUESTED", "COMMENTED", "DISMISSED"].includes(review?.state))
        throw new Error("Unknown GitHub review state");
      const at = timestamp(review.submittedAt);
      if (at < opened) throw new Error("Review predates PR");
      if (review.state === "APPROVED" || review.state === "CHANGES_REQUESTED") first = Math.min(first, at - opened);
    }
    if (opened + followup > (opened < split ? split : end)) censored++;
    else (opened < split ? development : holdout).push(first);
  }
  function summarize(times) {
    if (!times.length) throw new Error("Need fully observed PRs on both sides of the split");
    return { pulls: times.length, reviewed: horizons.map(h => times.filter(ms => ms < h * hour).length / times.length) };
  }
  return { development: summarize(development), holdout: summarize(holdout), censored };
}

function towns(phase, policy = "utility", reviewBook) {
  return Array.from({ length: 3 }, (_, i) => {
    const input = scenario(`fit-reviews-${phase}-${i}`, "standard", 10, i);
    const { run, windows, violations } = simulate(input, { horizons, policy, reviewBook });
    if (violations.length) throw new Error(`Invalid review simulation: ${violations[0].reason}`);
    return { run, reviewed: windows.map(w => 1 - w.unreviewed / input.data.pulls.length) };
  });
}

const distance = (a, b) => mean(a.map((v, i) => Math.abs(v - b[i])));
function score(rows, target) {
  const reviewed = horizons.map((_, i) => mean(rows.map(row => row.reviewed[i])));
  return { reviewed, error: distance(reviewed, target.reviewed) };
}

function playbook(priority, timing) {
  const book = structuredClone(starter);
  book.id = "fitted.review";
  const rule = book.contributes.find(row => row.rule).rule;
  rule.priority = priority;
  if (timing === "quick") {
    rule.model.startDelayHours = [[0, 80], [1, 20]];
    rule.model.workHours = [[1, 80], [2, 20]];
  } else if (timing === "delayed") {
    rule.model.startDelayHours = [[8, 50], [24, 50]];
  }
  return RepoTown.definePlaybook(book);
}

export function fitReviews(history) {
  const targets = reviewTargets(history);
  // GitHub exposes no rejected offers. Learn utility from synthetic choices,
  // then fit the bounded review preference by matching aggregate behavior.
  const training = decisions(towns("train").map(row => row.run));
  const { model, alerts } = train(training, null, {}, "fit-reviews");
  const candidate = review => ({ ...model, preferences: { review } });
  const neural = ["standard", "quick", "delayed"].flatMap(timing => [0, -4, 4].map(review => ({
    timing, review, ...score(towns("development", candidate(review), playbook(5, timing)), targets.development),
  }))).sort((a, b) => a.error - b.error);
  const { timing, review } = neural[0], policy = candidate(review);

  // Keep the neural winner's timing and refit priority without a neural runtime.
  const books = [5, 0, 10, -5, 20].map(priority => {
    const result = score(towns("development", "utility", playbook(priority, timing)), targets.development);
    return { priority, ...result, neuralError: distance(result.reviewed, neural[0].reviewed) };
  }).sort((a, b) => a.error - b.error || a.neuralError - b.neuralError);
  const book = playbook(books[0].priority, timing), neuralBook = playbook(5, timing);
  return { version: 1, strategy: "first-review", exploratory: true, horizons, split: history.split, asOf: history.asOf,
    targets, alerts, policy, neuralBook, playbook: book, development: { neural, books },
    holdout: {
      baseline: score(towns("holdout"), targets.holdout),
      neural: score(towns("holdout", policy, neuralBook), targets.holdout),
      playbook: score(towns("holdout", "utility", book), targets.holdout),
    } };
}
