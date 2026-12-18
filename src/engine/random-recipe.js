import { draw, fields, whole } from "./playbooks/manifest.js";
import { oneOf } from "./util.js";

export const PER_REPO = 16;
export const MAX_RECIPE_BYTES = 32 * 1024;
export const CLASSES = ["human", "bot", "copilot", "unknown"];
export const BANDS = ["small", "medium", "large", "all"];
export const METRICS = ["lines", "botFirst", "humanFirst", "firstHuman", "firstReview", "merge"];
const MAX = Number.MAX_SAFE_INTEGER;
const limits = { small: [0, 99], medium: [100, 499], large: [500, MAX], all: [0, MAX] };
const outcomes = ["n", "incomplete", "noResponseOpen", "noResponseEnded", "open", "closedUnmerged"];

export function checkRecipeSize(text) {
  if (new TextEncoder().encode(text).length > MAX_RECIPE_BYTES) throw Error("Town recipes must be at most 32 KiB.");
}

export function readRecipe(text) {
  checkRecipeSize(text);
  const config = JSON.parse(text);
  fields(config, ["world"], "config");
  return recipe(config.world);
}

export function recipe(input) {
  fields(input, ["seed", "size", "repos", "affinity", "experience", "workload", "profile", "scan"], "world");
  const size = whole(input.size, 1, Number.MAX_SAFE_INTEGER, "size");
  const minimum = Math.ceil(size / PER_REPO);
  const base = {
    seed: whole(input.seed, 0, 0xffffffff, "seed"),
    size, repos: whole("repos" in input ? input.repos : minimum, minimum, size, "repos"),
    affinity: whole(input.affinity, 0, 100, "affinity"),
    experience: whole(input.experience, 0, 100, "experience"),
  };
  if ("scan" in input && !("profile" in input && "repos" in input)) throw Error("scan requires profile and repos");
  if (!("profile" in input)) return { ...base, workload: whole(input.workload, 1, 2, "workload") };
  if ("workload" in input) throw Error("Choose either profile or workload");
  const { profile } = input;
  fields(profile, ["issues", "pulls", "reviewers"], "profile");
  return { ...base, profile: {
    issues: whole(profile.issues, 0, 32, "issues"),
    pulls: whole(profile.pulls, 0, 16, "pulls"),
    reviewers: whole(profile.reviewers, 2, Math.floor(size / base.repos), "reviewers"),
  }, ...("scan" in input && { scan: scanOf(input.scan, base.repos) }) };
}

function check(valid, at) {
  if (!valid) throw Error(`Inconsistent scan ${at}`);
}

const counts = (input, keys) => Object.fromEntries(keys.map(key => [key, whole(input[key], 0, MAX, key)]));

function seriesOf(input, lo, hi, at) {
  fields(input, ["n", "p50", "p75", "p90"], at);
  const n = whole(input.n, 0, 2 ** 32, `${at}.n`);
  const { p50, p75, p90 } = input;
  if (!n) check(p50 === null && p75 === null && p90 === null, at);
  else {
    whole(p50, lo, hi, `${at}.p50`);
    whole(p75, p50, hi, `${at}.p75`);
    whole(p90, p75, hi, `${at}.p90`);
  }
  return { n, p50, p75, p90 };
}

function bandOf(input, name, days, unknownSize) {
  fields(input, [...outcomes, ...METRICS], name);
  const band = counts(input, outcomes);
  for (const key of METRICS) {
    const [lo, hi] = key === "lines" ? limits[name] : [0, days * 86400];
    band[key] = seriesOf(input[key], lo, hi, `${name}.${key}`);
  }
  const { n, incomplete, noResponseOpen, noResponseEnded, open, closedUnmerged,
    lines, botFirst, humanFirst, firstHuman, firstReview, merge } = band;
  check(lines.n === n - (name === "all" ? unknownSize : 0), `${name}.lines`);
  check(n === open + closedUnmerged + merge.n && noResponseOpen <= open && noResponseEnded <= n - open, `${name}.open`);
  const responses = humanFirst.n + botFirst.n;
  check(n === incomplete + noResponseOpen + noResponseEnded + responses &&
    humanFirst.n <= firstHuman.n && firstHuman.n <= responses && firstReview.n <= firstHuman.n, `${name}.responses`);
  return band;
}

function scanOf(input, repos) {
  fields(input, ["version", "asOf", "days", "observed", "gameplay"], "scan");
  const { version, asOf, days, observed: o, gameplay } = input;
  check(version === 2, "version");
  check(typeof asOf === "string" && Number.isFinite(Date.parse(asOf)) && new Date(asOf).toISOString() === asOf, "asOf");
  whole(days, 1, 30, "days");
  fields(o, ["truncatedRepos", "activity", "people", "coders", "regulars", "issueRate", "pullRate",
    "sampled", "unknownSize", "bands"], "observed");
  const truncatedRepos = whole(o.truncatedRepos, 0, repos, "truncatedRepos");
  fields(o.activity, CLASSES, "activity");
  const activity = Object.fromEntries(CLASSES.map(name => {
    const keys = ["issues", "pulls", "openIssues", "openPulls"];
    fields(o.activity[name], keys, name);
    const row = counts(o.activity[name], keys);
    check(row.openIssues <= row.issues && row.openPulls <= row.pulls, `${name}.open`);
    return [name, row];
  }));
  const { issues, pulls } = activity.human;
  const { people, coders, regulars, sampled, unknownSize } = counts(o, ["people", "coders", "regulars", "sampled", "unknownSize"]);
  check(regulars <= coders && coders <= people && people <= issues + coders && coders + regulars <= pulls &&
    !!people === !!(issues + pulls) && !!coders === !!pulls && !!regulars === (pulls > coders), "staff");
  const rate = n => truncatedRepos ? null : n / (repos * days);
  const { issueRate, pullRate } = o;
  check(issueRate === rate(issues) && pullRate === rate(pulls), "rates");
  check(sampled <= Math.min(20 * repos, pulls, 2 ** 32) && unknownSize <= sampled, "sampled");
  fields(o.bands, BANDS, "bands");
  const bands = Object.fromEntries(BANDS.map(name => [name, bandOf(o.bands[name], name, days, unknownSize)]));
  const { all, ...known } = bands;
  check(all.n === sampled && all.lines.n === known.small.n + known.medium.n + known.large.n, "band sizes");
  for (const key of [...outcomes, ...METRICS]) {
    const value = band => METRICS.includes(key) ? band[key].n : band[key];
    const missing = value(all) - Object.values(known).reduce((sum, band) => sum + value(band), 0);
    check(missing >= 0 && missing <= unknownSize, `all.${key}`);
  }
  fields(gameplay, ["mapping", "timing", "tailCap"], "gameplay");
  const { mapping, timing, tailCap } = gameplay;
  oneOf(mapping, ["profile-v2"], "mapping");
  oneOf(timing, ["reference", "offers"], "timing");
  oneOf(tailCap, [1, 2, 4], "tailCap");
  return { version, asOf, days, observed: { truncatedRepos, activity, people, coders, regulars, issueRate,
    pullRate, sampled, unknownSize, bands }, gameplay: { mapping, timing, tailCap } };
}

export function mapProfile({ people, coders, regulars, activity }, repos) {
  const { human, copilot } = activity;
  let clamped = false;
  function average(total, min, max) {
    const mean = Math.round(total / repos);
    clamped ||= mean < min || mean > max;
    return Math.min(max, Math.max(min, mean));
  }
  const share = (part, total) => total ? 5 * Math.round(20 * part / total) : 0;
  const residents = average(people, 2, PER_REPO);
  const profile = { issues: average(human.openIssues, 0, 32), pulls: average(human.openPulls, 0, 16),
    reviewers: average(coders, 2, residents) };
  return { size: repos * residents, affinity: share(copilot.pulls, human.pulls + copilot.pulls),
    experience: share(regulars, coders), profile, clamped };
}

export function samplePull({ seed, scan }, repoNumber, pullId) {
  const { days, observed: { bands }, gameplay: { tailCap } } = scan;
  const key = [seed, "recipe-v2", repoNumber, pullId];
  function interpolate(field, { p50, p75, p90 }, [lo, hi]) {
    const u = draw(10000, ...key, field) / 10000;
    const points = [[0, lo], [0.5, p50], [0.75, p75], [0.9, p90], [1, Math.min(hi, tailCap * p90)]];
    const i = points.findIndex(([q]) => u < q);
    const [a, x] = points[i - 1], [b, y] = points[i];
    return Math.round(x + (y - x) * (u - a) / (b - a));
  }
  const total = bands.all.lines.n;
  let band = null, size = null;
  if (total) {
    const rank = draw(total, ...key, "band");
    band = rank < bands.small.n ? "small" : rank < bands.small.n + bands.medium.n ? "medium" : "large";
    size = interpolate("lines", bands[band].lines, limits[band]);
  }
  const responses = row => row.botFirst.n + row.humanFirst.n;
  const pairBand = band && responses(bands[band]) >= 10 ? band : "all";
  const pairN = responses(bands[pairBand]);
  const sample = { band, size, pairBand, pairN, first: null, timingBand: null, n: 0, seconds: null };
  if (pairN < 10) return sample;
  const first = draw(pairN, ...key, "first") < bands[pairBand].botFirst.n ? "bot" : "human";
  const field = `${first}First`;
  const timingBand = band && bands[band][field].n >= 10 ? band : "all";
  const series = bands[timingBand][field];
  return { ...sample, first, timingBand, n: series.n,
    seconds: series.n < 10 ? null : interpolate(field, series, [0, days * 86400]) };
}
