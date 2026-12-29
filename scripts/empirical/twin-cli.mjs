import { closeSync, createReadStream, openSync, readFileSync, readSync, realpathSync, renameSync,
  unlinkSync, writeSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { StringDecoder } from "node:string_decoder";
import { writePrivate } from "./enterprise.mjs";
import { digest } from "./enterprise-validation.mjs";
import { hour } from "./receipts.mjs";
import { campaignPrefix, control, projectBatch, selection, twinKeys } from "./twin-evidence.mjs";
import { adequacy, changes, check, compare, forecastTwin, reveal, seal, snapshot } from "./twin.mjs";
import { fixtureDesign, freezeChange, scoreChange } from "./twin-pilot.mjs";
import { fixtureControl, fixtureOutcomes, fixtureTruth, synthetic } from "./twin-reference.mjs";
import protocol from "../../spec/empirical/twin-protocol.json" with { type: "json" };

const root = realpathSync(fileURLToPath(new URL("../../", import.meta.url)));
const read = path => JSON.parse(readFileSync(path, "utf8"));
const time = value => hour(Number.isFinite(Number(value)) ? Number(value) : value);
const fixtureKey = "public synthetic benchmark";

function destination(path) {
  if (!path) throw Error("Expected --out FILE outside the repository");
  const directory = realpathSync(dirname(resolve(path)));
  if (!relative(root, directory).startsWith(`..${sep}`) && relative(root, directory) !== "..")
    throw Error("Keep enterprise studies outside the repository");
  return join(directory, resolve(path).split(sep).at(-1));
}

// One bounded export page at a time. No full-history JSON array, raw
// spill file, or replacement of a valid store on a failed refresh.
async function writePages(file, pages) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  const fd = openSync(temporary, "wx", 0o600);
  try {
    try {
      for await (const page of pages) {
        const bytes = Buffer.from(`${JSON.stringify(page)}\n`);
        for (let i = 0; i < bytes.length;) i += writeSync(fd, bytes, i);
      }
    } finally { closeSync(fd); }
    renameSync(temporary, file);
  } catch (err) {
    unlinkSync(temporary);
    throw err;
  }
}

export function store(file) {
  return { *[Symbol.iterator]() {
    const fd = openSync(file, "r");
    try {
      const block = Buffer.alloc(65536), decoder = new StringDecoder();
      let rest = "", n;
      while ((n = readSync(fd, block))) {
        const lines = (rest + decoder.write(block.subarray(0, n))).split("\n");
        rest = lines.pop();
        for (const line of lines) yield JSON.parse(line);
      }
      if (rest || decoder.end()) throw Error("Incomplete twin store");
    } finally { closeSync(fd); }
  } };
}

async function* importPages(path, secret, previous) {
  let identity;
  function verify(page) {
    const id = digest([page.enterprise, page.study]);
    if (identity && identity !== id) throw Error("Incompatible enterprise or study key");
    identity = id;
    return page;
  }
  if (previous) for (const page of store(previous)) yield verify(page);
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    let page;
    try { page = JSON.parse(line); } catch { throw Error("Invalid export page JSON"); }
    yield verify(projectBatch(page, secret));
  }
  if (!identity) throw Error("Empty export");
}

function policy(file, key, twin) {
  if (twinKeys(key).key("study") !== twin.study) throw Error("Wrong study key");
  const input = read(file);
  return input.cao ? control(input.cao, input.environment, key) : control(input, null, key, twin.policies.at(-1).config);
}

export function drift(previous, current) {
  const a = previous.body, b = current.body;
  if (!a || !b || digest(a) !== previous.fingerprint || digest(b) !== current.fingerprint ||
    a.twin.enterprise !== b.twin.enterprise || a.twin.study !== b.twin.study || a.twin.origin >= b.twin.origin)
    throw Error("Incompatible snapshots");
  const change = (x, y) => digest(x) !== digest(y);
  const accuracy = r => r.validation?.metrics.filter(m => m.scope === "enterprise" && m.scores.feedback)
    .map(m => ({ k: m.k, h: m.h, crps: m.scores.feedback.crps })) ?? [];
  const old = accuracy(a);
  const degradation = accuracy(b).filter(m => old.some(o => o.k === m.k && o.h === m.h && m.crps > o.crps));
  const distribution = ["executions", "credits", "proposals"].filter(k => {
    const total = t => t.training.reduce((n, r) => n + r[k], 0);
    return Math.abs(total(a.twin) - total(b.twin)) > .25 * Math.max(1, total(a.twin));
  });
  return { model: change(a.revision, b.revision), configuration: change(a.twin.policy, b.twin.policy),
    distribution, degradation, evidence: change(a.twin.manifest, b.twin.manifest),
    inheritedSupport: [], decision: "abstain: refit and independently revalidate each revision" };
}

export function benchmark() {
  const reports = [], cases = [];
  for (const seed of [11, 29, 43]) {
    const pages = [...synthetic({ seed })];
    const batches = pages.map(b => projectBatch(b, fixtureKey));
    for (const origin of [336, 720]) {
      const twin = snapshot(campaignPrefix(batches, origin));
      const frozen = forecastTwin(twin);
      const validation = reveal(frozen, batches, 121 * 24);
      reports.push(validation);
      const truth = fixtureTruth(pages, origin);
      const executions = twin.rows.filter(r => r.executed && !r.shared).length;
      cases.push({ origin, seed, calibration: twin.calibration.status, price: twin.calibration.population?.marginals.price,
        reconstruction: { truth, executions, missing: truth.executions - executions, spendError: twin.spent - truth.credits },
        windows: validation.metrics.filter(m => m.scope === "enterprise" && m.k === "credits")
          .map(({ h, changed, heldOut, scores }) => ({ h, changed, unseen: heldOut.length, feedback: scores.feedback,
            mean: scores.mean })) });
    }
  }
  return { cases, adequacy: adequacy(reports), decision: "abstain: synthetic panel" };
}

export function demonstration() {
  const pages = [...synthetic({ days: 61 })].map(b => projectBatch(b, fixtureKey));
  const twin = snapshot(campaignPrefix(pages, 720));
  const { cao, environment } = fixtureControl(4);
  const proposed = control(cao, environment, fixtureKey);
  const frozen = forecastTwin(twin, [1, 7, 14, 30]);
  const change = freezeChange(twin, proposed, fixtureDesign(twin.origin));
  const comparison = compare(twin, twin.policies.at(-1).config, proposed);
  const validation = reveal(frozen, pages, 61 * 24);
  const intervention = scoreChange(change, { fingerprint: change.fingerprint, ...fixtureOutcomes(change.body.plan.assignment) });
  const failure = snapshot(campaignPrefix([...synthetic({ days: 14, failure: true })].map(b =>
    projectBatch(b, fixtureKey)), 336));
  return seal({ synthetic: true, twin, validation, comparison, intervention, failure: failure.calibration.status,
    forecast: frozen.fingerprint });
}

export async function twinCLI(args) {
  const { positionals: [command, input, ...files], values } = parseArgs({ args, allowPositionals: true,
    options: Object.fromEntries(["out", "origin", "known", "previous", "horizons", "forecast", "days",
      "before", "after", "design", "arrivals"].map(k => [k, { type: "string" }])) });
  const out = destination(values.out);
  const key = process.env.REPOTOWN_STUDY_KEY;
  const send = data => writePrivate(out, `${JSON.stringify(data)}\n`);
  if (command === "generate") return writePages(out, synthetic());
  if (command === "import") return writePages(out, importPages(input, key, values.previous));
  if (command === "demo") return send(demonstration());
  if (command === "benchmark") return send(benchmark());
  if (command === "panel") return send(adequacy([input, ...files].map(file => check(read(file)).validation)));
  if (command === "rolling") {
    const pages = store(input), known = time(values.known);
    const origins = values.origin.split(",").map(time);
    const lengths = values.horizons?.split(",").map(Number) ?? protocol.horizons;
    const forecasts = origins.map(origin => forecastTwin(snapshot(campaignPrefix(pages, origin)), lengths));
    const reports = forecasts.map(f => reveal(f, pages, known));
    return send(seal({ forecasts, reports, adequacy: adequacy(reports) }));
  }
  if (command === "drift") return send(drift(read(values.previous), read(input)));
  if (command === "score-change") return send(scoreChange(read(values.forecast), read(input)));
  if (command === "score") {
    const archive = read(values.forecast);
    const validation = reveal(archive, store(input), time(values.known));
    return send(seal({ ...check(archive), validation }));
  }
  if (["inspect", "snapshot", "calibrate", "forecast"].includes(command)) {
    const evidence = campaignPrefix(store(input), time(values.origin));
    if (command === "inspect") return send({ manifest: evidence.manifest, coverage: evidence.windows,
      conflicts: evidence.conflicts, unlinked: evidence.unlinked, funnel: selection(evidence.rows),
      revisions: evidence.policies.map(({ at, revision }) => ({ at, revision })),
      changes: changes(evidence, Number(values.days ?? 7)) });
    const twin = snapshot(evidence, command !== "snapshot");
    if (command === "forecast") return send(forecastTwin(twin, values.horizons?.split(",").map(Number) ?? protocol.horizons,
      values.arrivals ? read(values.arrivals) : null));
    return send(seal({ twin }));
  }
  const archive = read(input), body = check(archive), twin = body.twin;
  if (command === "compare" || command === "freeze-change") {
    const after = policy(values.after, key, twin);
    if (command === "freeze-change") return send(freezeChange(twin, after, read(values.design)));
    const before = values.before ? policy(values.before, key, twin) : twin.policies.at(-1).config;
    return send(seal({ ...body, comparison: compare(twin, before, after, Number(values.days ?? 30)) }));
  }
  if (command === "explain") return send(body.validation.diagnostics);
  if (command === "dashboard") {
    const template = readFileSync(new URL("./twin-dashboard.html", import.meta.url), "utf8");
    return writePrivate(out, template.replace("TWIN_DATA", () => JSON.stringify(body).replaceAll("<", "\\u003c")));
  }
  throw Error("Unknown twin operation");
}
