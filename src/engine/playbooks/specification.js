import { fail, isObject, random } from "../util.js";
import { workflowTestSteps } from "../actions.js";
import { MAX_RETRIES } from "./recovery.js";

export const SPEC_ACTIONS = ["specify", "clarify", "reviewSpec", "writeTests", "checkBehavior", "explore", "commitPush", "stabilizeTests"];
export const DEVELOPMENT = ["code-first", "spec-first", "test-first"];
export const ARTIFACTS = ["code", "spec", "tests"];
const MAX_BEHAVIORS = 32, MAX_EVIDENCE = 32;
const text = (value, at) => {
  if (typeof value !== "string" || !value.trim() || value.length > 120) fail(`${at} needs text of 1 to 120 characters`);
};
const keys = (value, names, at) => {
  if (!isObject(value) || Object.keys(value).some(k => !names.includes(k))) fail(`Invalid ${at}`);
};
const integer = (value, at) => {
  if (!Number.isSafeInteger(value) || value < 0) fail(`Invalid ${at}`);
};
const percent = (value, at) => {
  if (!Number.isInteger(value) || value < 0 || value > 100) fail(`${at} must be an integer from 0 to 100`);
};
const chance = (percent, ...key) => random(JSON.stringify(["specification", 1, ...key]))() * 100 < percent;
const draw = (size, ...key) => Math.floor(random(JSON.stringify(["specification", 1, ...key]))() * size);
const initialStability = (...key) => 95 + draw(6, ...key, "initial-stability");
const list = (rows, max, at) => {
  if (!Array.isArray(rows) || rows.length > max) fail(`Invalid ${at}`);
};

export function specificationSettings(input = []) {
  list(input, 128, "simulation.specifications");
  const issues = new Set();
  for (const feature of input) {
    keys(feature, ["issue", "behaviors"], "specification feature");
    text(feature.issue, "specification issue");
    if (issues.has(feature.issue)) fail("Duplicate specification issue");
    issues.add(feature.issue);
    list(feature.behaviors, MAX_BEHAVIORS, "specification behaviors");
    if (!feature.behaviors.length) fail("A specification needs behaviors");
    const ids = new Set();
    for (const b of feature.behaviors) {
      keys(b, ["id", "title", "expected", "assumed", "specified", "question", "implementation", "tests"], "specification behavior");
      text(b.id, "behavior ID");
      text(b.expected, "intended result");
      if (ids.has(b.id)) fail("Duplicate behavior ID");
      ids.add(b.id);
      for (const k of ["title", "assumed"]) if (k in b) text(b[k], k);
      for (const k of ["specified", "implementation"]) if (b[k] != null) text(b[k], k);
      if ("question" in b && typeof b.question !== "boolean") fail("Behavior question must be boolean");
      validateTests(b.tests ?? [], true);
    }
  }
  return structuredClone(input);
}

export function specificationTree(base, entries, head) {
  const tree = new Map(base);
  for (const p of entries) if (p.specification) tree.set(p.specification.issue, { id: p.id, specification: p.specification });
  return structuredClone([...tree.values()]).map(row => {
    row.specification.head = head;
    row.specification.dirty = false;
    return row;
  });
}

export function validateSpecificationTree(rows) {
  list(rows, 128, "saved specification tree");
  const issues = new Set();
  for (const row of rows) {
    keys(row, ["id", "specification"], "saved tree feature");
    text(row.id, "tree target");
    validateSpecification(row.specification);
    if (issues.has(row.specification.issue) || row.specification.dirty) fail("Invalid saved specification tree");
    issues.add(row.specification.issue);
  }
}

function validateTests(tests, defaults = false) {
  list(tests, 8, "behavior tests");
  const ids = new Set();
  for (const t of tests) {
    keys(t, ["id", "expected", "reaches", "stability"], "behavior test");
    text(t.id, "test ID");
    text(t.expected, "assertion");
    if (ids.has(t.id) || typeof t.reaches !== "boolean") fail("Invalid or duplicate behavior test");
    if (!defaults || t.stability !== undefined) percent(t.stability, "Test stability");
    ids.add(t.id);
  }
}

export function createSpecification(config, entity, key = "") {
  const feature = config.find(f => f.issue === (entity.kind === "issue" ? entity.id : entity.closes));
  if (!feature) return null;
  const state = {
    issue: feature.issue, head: entity.work?.head ?? entity.branch ?? "", dirty: false,
    specRevision: 0, testRevision: 0, codeRevision: 0, intentRevision: 0,
    reference: feature.behaviors.map(b => ({ id: b.id, expected: b.expected, assumed: b.assumed ?? b.expected })),
    behaviors: feature.behaviors.map(b => ({
      id: b.id, title: b.title ?? b.id, specified: b.specified ?? null, question: b.question ?? false,
      implementation: b.implementation ?? null, tests: (b.tests ?? []).map(t => ({
        ...t, stability: t.stability ?? initialStability(key, feature.issue, b.id, t.id),
      })),
    })),
    specAuthor: null, reviews: [], explorations: [], evidence: [], findings: [], findingSerial: 0,
    seconds: { specify: 0, clarify: 0, reviewSpec: 0, writeTests: 0, checkBehavior: 0, explore: 0, commitPush: 0, stabilizeTests: 0, code: 0, repair: 0 },
  };
  validateSpecification(state);
  return state;
}

const cut = s => JSON.stringify([s.specRevision, s.testRevision, s.codeRevision, s.intentRevision]);
const unresolved = s => s.findings.filter(f => !f.resolved && !f.withdrawn);
const testsOf = s => s.behaviors.flatMap(b => b.tests.map(t => ({ behavior: b.id, ...t })));
const hasTest = b => b.tests.some(t => t.reaches);
const reviewed = s => s.reviews.some(r => r.revision === s.specRevision);
export const specificationBlocked = (s, required = true) => !!s && unresolved(s).some(f =>
  f.source !== "test" || required && s.evidence.some(e => e.source === "ci" && specificationCurrent(s, e) &&
    e.results.some(r => r.behavior === f.behavior && !r.pass)));
export const specificationFindings = s => s ? unresolved(s) : [];
export const specificationCurrent = (s, e) => e.cut === cut(s) && e.head === s.head;

function target(s, action, actor) {
  switch (action) {
    case "specify": return s.behaviors.find(b => b.specified == null);
    case "clarify": return s.behaviors.find(b => b.question);
    case "writeTests": return s.behaviors.find(b => b.specified != null && !b.tests.length);
    case "stabilizeTests": return s.behaviors.find(b => b.tests.some(t => t.stability < 100));
    case "reviewSpec": return !reviewed(s) && s.specAuthor !== actor && s.behaviors.some(b => b.specified != null);
    case "checkBehavior": return testsOf(s).length && !s.evidence.some(e => e.source === "local" && specificationCurrent(s, e));
    case "explore": return !s.explorations.some(e => e.cut === cut(s) && e.actor === actor);
    case "commitPush": return s.dirty;
  }
}

export function specificationBlocker(s, action, actor, development = "code-first", artifact = "code") {
  if (SPEC_ACTIONS.includes(action)) {
    if (!s) return "No specification scenario";
    return target(s, action, actor) ? null : `No ${action} work on this revision`;
  }
  if (!s) return development === "code-first" ? null : "No specification scenario";
  if (action === "code" || action === "delegate") {
    if (development === "code-first") return null;
    if (s.behaviors.some(b => b.specified == null || b.question)) return "Specification is incomplete or has open questions";
    if (development === "test-first") {
      if (s.behaviors.some(b => !hasTest(b))) return "Write requirement-linked tests first";
      if (!s.evidence.some(e => e.source === "local" && specificationCurrent(s, e) && e.results.some(r => !r.pass && !r.flaky)))
        return "Run a relevant failing assertion before implementation";
    }
  }
  if (action === "repair" && artifact !== "code" && !unresolved(s).some(f => f.artifact === artifact))
    return `No observed ${artifact} findings`;
  return null;
}

function finding(s, behavior, artifact, expected, actual, source) {
  const existing = unresolved(s).find(f => f.behavior === behavior && f.artifact === artifact);
  if (existing) {
    // Independent observations can correct a misleading test oracle.
    if (source !== "test") Object.assign(existing, { expected, actual, source });
    return;
  }
  if (s.findings.length === 256) {
    const old = s.findings.findIndex(f => f.resolved || f.withdrawn);
    if (old < 0) fail("Specification finding capacity exceeded");
    s.findings.splice(old, 1);
  }
  s.findings.push({ id: String(s.findingSerial++),
    behavior, artifact, expected, actual, source, resolved: false, withdrawn: false });
}

function reconcile(s, artifact) {
  for (const f of unresolved(s)) {
    if (f.artifact !== artifact) continue;
    const b = s.behaviors.find(b => b.id === f.behavior);
    f.resolved = artifact === "code" ? b.implementation === f.expected :
      artifact === "spec" ? b.specified === f.expected :
        b.tests.length > 0 && b.tests.every(t => t.expected === f.expected && t.reaches && t.stability === 100);
  }
  if (artifact === "tests") for (const f of unresolved(s)) {
    const b = s.behaviors.find(b => b.id === f.behavior);
    if (f.source === "test" && !b.tests.some(t => t.reaches && t.expected === f.expected)) f.withdrawn = true;
  }
}

export function checkSpecification(s, source, head, now, actions = null, key = "") {
  const results = testsOf(s).map(t => {
    const b = s.behaviors.find(b => b.id === t.behavior);
    const assertion = !t.reaches || b.implementation === t.expected;
    const flaky = assertion && !actions?.imported &&
      chance(100 - t.stability, key, s.issue, source, head, cut(s), now, actions, t.behavior, t.id, "stability");
    if (!assertion) finding(s, b.id, "code", t.expected, b.implementation, "test");
    return { behavior: b.id, test: t.id, exercised: t.reaches, pass: assertion && !flaky, flaky };
  });
  const evidence = { source, head, at: now, cut: cut(s), results, ...(actions && { actions }) };
  s.evidence.push(evidence);
  if (s.evidence.length > MAX_EVIDENCE) s.evidence.shift();
  return results.some(r => !r.pass);
}

export function receiveSpecificationEvidence(s, observations) {
  for (const e of observations) {
    if (s.evidence.some(old => old.actions?.run === e.actions?.run && old.actions?.workflow === e.actions?.workflow &&
        old.actions?.job === e.actions?.job && old.actions?.step === e.actions?.step && old.head === e.head)) continue;
    s.evidence.push(structuredClone(e));
    if (s.evidence.length > MAX_EVIDENCE) s.evidence.shift();
    if (specificationCurrent(s, e)) for (const r of e.results) if (!r.pass && !r.flaky) {
      const b = s.behaviors.find(b => b.id === r.behavior), t = b.tests.find(t => t.id === r.test);
      if (t) finding(s, b.id, "code", t.expected, b.implementation, "test");
    }
  }
}

// One observation per actual test step, retaining its event and frozen run identity.
export function runSpecificationActions(s, run, head, now, activity = "opened", files = [], key = "") {
  if (!run?.test) return null;
  let failed = null;
  workflowTestSteps(run, files, execution => {
    const failure = checkSpecification(s, "ci", head, now, {
      event: run.event, activity: run.activity ?? (run.event === "pull_request" ? activity : null),
      run: run.serial ?? null, attempt: run.attempt ?? 0, ...execution,
      imported: run.serial == null,
    }, key);
    if (failure) {
      const result = s.evidence.at(-1).results.some(r => !r.pass && !r.flaky) ? "test" : "flake";
      if (result === "test" || !failed) failed = result;
    }
    return failure;
  });
  return failed;
}

export function runSpecificationTree(rows, run, now, files, key) {
  let failed = null;
  for (const row of rows) {
    const failure = runSpecificationActions(row.specification, run, row.specification.head, now, "opened", files, key);
    if (failure === "test" || !failed) failed = failure;
  }
  return failed;
}

export function workSpecification(s, action, actor, skill, key, head, now, seconds) {
  const b = target(s, action, actor);
  if (!b) fail(`No ${action} work on this revision`);
  if (action === "commitPush") fail("Commit & push requires the Git publication operation");
  s.seconds[action] += seconds;
  if (["specify", "clarify", "writeTests"].includes(action)) s.dirty = true;
  if (action === "specify") {
    b.specified = s.reference.find(r => r.id === b.id).assumed;
    s.specRevision++;
    s.specAuthor = actor;
  } else if (action === "clarify") {
    const expected = s.reference.find(r => r.id === b.id).expected;
    b.specified = expected;
    b.question = false;
    s.specRevision++;
    s.specAuthor = actor;
    reconcile(s, "spec");
  } else if (action === "writeTests") {
    const id = `test-${b.id}`;
    b.tests.push({ id, expected: b.specified, reaches: chance(skill, key, b.id, "reach"),
      stability: initialStability(key, s.issue, b.id, id) });
    // An ineffective test remains visible and can be found by exploration.
    s.testRevision++;
  } else if (action === "stabilizeTests") {
    const t = b.tests.find(t => t.stability < 100);
    const ticket = [key, s.issue, b.id, t.id, actor, cut(s), now, s.seconds.stabilizeTests];
    if (chance(skill, ...ticket, "stabilize")) {
      t.stability += 1 + draw(100 - t.stability, ...ticket, "stabilize-gain");
      s.dirty = true;
      s.testRevision++;
      reconcile(s, "tests");
    }
  } else if (action === "checkBehavior") {
    checkSpecification(s, "local", head, now, null, key);
  } else {
    for (const behavior of s.behaviors) {
      if (!chance(skill, key, actor, cut(s), behavior.id, action)) continue;
      const expected = s.reference.find(r => r.id === behavior.id).expected;
      if (behavior.specified !== expected) {
        finding(s, behavior.id, "spec", expected, behavior.specified, action);
        behavior.question = true;
      }
      if (action === "explore") {
        if (!behavior.tests.length || behavior.tests.some(t => !t.reaches || t.expected !== expected || t.stability < 100))
          finding(s, behavior.id, "tests", expected, behavior.tests[0]?.expected ?? null, action);
        if (behavior.implementation !== expected)
          finding(s, behavior.id, "code", expected, behavior.implementation, action);
      }
    }
    if (action === "reviewSpec") {
      s.reviews.push({ revision: s.specRevision, actor });
      if (s.reviews.length > MAX_EVIDENCE) s.reviews.shift();
    } else {
      s.explorations.push({ cut: cut(s), actor });
      if (s.explorations.length > MAX_EVIDENCE) s.explorations.shift();
    }
  }
}

export function implementSpecification(s, skill, key, seconds, interpretations = undefined) {
  s.seconds.code += seconds;
  s.dirty = true;
  s.codeRevision++;
  for (const b of s.behaviors) {
    const intended = interpretations?.get(b.id) ?? b.specified ?? s.reference.find(r => r.id === b.id).assumed;
    b.implementation = chance(skill, key, b.id, "implementation") ? intended : intended === "incorrect" ? "different" : "incorrect";
  }
  reconcile(s, "code");
}

export function repairSpecification(s, artifact, actor, seconds) {
  s.seconds.repair += seconds;
  const findings = unresolved(s).filter(f => f.artifact === artifact);
  if (!findings.length) return;
  s.dirty = true;
  for (const f of findings) {
    const b = s.behaviors.find(b => b.id === f.behavior);
    if (artifact === "code") b.implementation = f.expected;
    else if (artifact === "spec") {
      b.specified = f.expected;
      b.question = false;
    } else {
      b.tests = [{ id: `test-${b.id}`, expected: f.expected, reaches: true, stability: 100 }];
    }
  }
  s[artifact === "code" ? "codeRevision" : artifact === "spec" ? "specRevision" : "testRevision"]++;
  if (artifact === "spec") s.specAuthor = actor;
  reconcile(s, artifact);
}

export function changeRequirement(s, behavior, expected) {
  text(expected, "intended result");
  const r = s.reference.find(r => r.id === behavior);
  if (!r) fail("Unknown specification behavior");
  if (r.expected === expected) return false;
  r.expected = expected;
  s.intentRevision++;
  s.behaviors.find(b => b.id === behavior).question = true;
  return true;
}

export function publicSpecification(s) {
  if (!s) return null;
  const { reference: _reference, ...data } = s;
  return structuredClone({ ...data, testing: specificationTesting(s),
    behaviors: s.behaviors.map(b => ({ ...b, tests: b.tests.map(t => ({
      ...t, behaviorCoverage: t.reaches ? 100 / s.behaviors.length : 0, stabilityDebt: 100 - t.stability,
    })) })),
    evidence: s.evidence.map(e => ({ ...e, current: specificationCurrent(s, e) })) });
}

export function specificationTesting(s) {
  const tests = testsOf(s), coveredBehaviors = s.behaviors.filter(hasTest).length;
  const stability = tests.length ? 100 * tests.reduce((p, t) => p * t.stability / 100, 1) : null;
  return { tests: tests.length, coveredBehaviors, behaviorCoverage: 100 * coveredBehaviors / s.behaviors.length,
    stability, stabilityDebt: stability == null ? null : 100 - stability };
}

export function specificationMetrics(s, state, id) {
  const fulfilled = s.behaviors.filter(b => b.implementation === s.reference.find(r => r.id === b.id).expected).length;
  const current = s.evidence.filter(e => specificationCurrent(s, e));
  return { id, issue: s.issue, state, behaviors: s.behaviors.length, fulfilled, violations: s.behaviors.length - fulfilled,
    specGaps: s.behaviors.filter(b => b.specified !== s.reference.find(r => r.id === b.id).expected).length,
    testGaps: s.behaviors.filter(b => !b.tests.some(t => t.reaches && t.expected === s.reference.find(r => r.id === b.id).expected)).length,
    misleadingGreen: Number(fulfilled < s.behaviors.length && current.some(e => e.results.length && e.results.every(r => r.pass))),
    staleEvidence: s.evidence.length - current.length, questions: s.behaviors.filter(b => b.question).length,
    findings: unresolved(s).length, testing: specificationTesting(s),
    seconds: Object.values(s.seconds).reduce((a, b) => a + b, 0), ...s.seconds };
}

export function validateArtifacts(s) {
  text(s.issue, "specification issue");
  for (const k of ["specRevision", "testRevision", "codeRevision"]) integer(s[k], k);
  list(s.behaviors, MAX_BEHAVIORS, "saved behaviors");
  if (!s.behaviors.length) fail("Invalid saved behaviors");
  const ids = new Set();
  for (const b of s.behaviors) {
    keys(b, ["id", "title", "specified", "question", "implementation", "tests"], "saved behavior");
    text(b.id, "behavior ID");
    text(b.title, "behavior title");
    if (ids.has(b.id) || typeof b.question !== "boolean") fail("Invalid saved behavior");
    ids.add(b.id);
    for (const k of ["specified", "implementation"]) if (b[k] !== null) text(b[k], k);
    validateTests(b.tests);
  }
  return ids;
}

export function validateSpecification(s) {
  keys(s, ["issue", "head", "dirty", "specRevision", "testRevision", "codeRevision", "intentRevision", "reference", "behaviors",
    "specAuthor", "reviews", "explorations", "evidence", "findings", "findingSerial", "seconds"], "saved specification");
  const ids = validateArtifacts(s);
  if (typeof s.head !== "string" || typeof s.dirty !== "boolean") fail("Invalid specification head or working tree");
  integer(s.intentRevision, "intentRevision");
  list(s.reference, MAX_BEHAVIORS, "reference behaviors");
  if (s.reference.length !== s.behaviors.length) fail("Invalid specification reference");
  for (const [i, b] of s.behaviors.entries()) {
    const r = s.reference[i];
    keys(r, ["id", "expected", "assumed"], "saved reference");
    if (r.id !== b.id) fail("Invalid reference identity");
    text(r.expected, "intended result");
    text(r.assumed, "assumed result");
  }
  if (s.specAuthor !== null) text(s.specAuthor, "specification author");
  list(s.reviews, MAX_EVIDENCE, "specification reviews");
  for (const r of s.reviews) {
    keys(r, ["revision", "actor"], "specification review");
    integer(r.revision, "review revision");
    if (r.revision > s.specRevision) fail("Future specification review");
    text(r.actor, "review actor");
  }
  const validCut = value => {
    let parts;
    try { parts = JSON.parse(value); } catch { fail("Invalid evidence revision"); }
    if (!Array.isArray(parts) || parts.length !== 4 || parts.some((v, i) =>
      !Number.isSafeInteger(v) || v < 0 || v > [s.specRevision, s.testRevision, s.codeRevision, s.intentRevision][i]))
      fail("Invalid evidence revision");
  };
  list(s.explorations, MAX_EVIDENCE, "explorations");
  for (const e of s.explorations) { keys(e, ["cut", "actor"], "exploration"); validCut(e.cut); text(e.actor, "explorer"); }
  list(s.evidence, MAX_EVIDENCE, "specification evidence");
  for (const e of s.evidence) {
    keys(e, ["source", "head", "at", "cut", "results", "actions"], "specification evidence");
    if (!["local", "ci"].includes(e.source) || typeof e.head !== "string") fail("Invalid evidence source");
    validCut(e.cut);
    integer(e.at, "evidence time");
    if (e.actions !== undefined) {
      const a = e.actions;
      keys(a, ["event", "activity", "run", "attempt", "workflow", "job", "step", "imported"], "Actions test evidence");
      if (e.source !== "ci" || !["pull_request", "push", "merge_group"].includes(a.event) ||
          (a.event === "pull_request" ? !["opened", "synchronize", "reopened", "ready_for_review"].includes(a.activity) : a.activity !== null) ||
          !["test", "pytest", "go-test", "playwright"].includes(a.step) ||
          typeof a.imported !== "boolean" || a.imported !== (a.run === null)) fail("Invalid Actions test evidence");
      if (a.run !== null) { integer(a.run, "Actions run"); if (!a.run) fail("Invalid Actions run"); }
      integer(a.attempt, "Actions attempt");
      if (a.attempt > MAX_RETRIES) fail("Invalid Actions attempt");
      text(a.workflow, "Actions workflow");
      text(a.job, "Actions job");
    }
    list(e.results, MAX_BEHAVIORS * 8, "assertion results");
    for (const r of e.results) {
      keys(r, ["behavior", "test", "exercised", "pass", "flaky"], "assertion result");
      if (!ids.has(r.behavior) || typeof r.exercised !== "boolean" || typeof r.pass !== "boolean" ||
          typeof r.flaky !== "boolean" || r.flaky && r.pass || !r.exercised && !r.pass && !r.flaky ||
          e.actions?.imported && r.flaky) fail("Invalid assertion result");
      text(r.test, "result test");
    }
  }
  list(s.findings, 256, "specification findings");
  integer(s.findingSerial, "finding serial");
  const findings = new Set();
  for (const f of s.findings) {
    keys(f, ["id", "behavior", "artifact", "expected", "actual", "source", "resolved", "withdrawn"], "specification finding");
    text(f.id, "finding ID");
    text(f.expected, "finding expected");
    if (f.actual !== null) text(f.actual, "finding actual");
    if (!ids.has(f.behavior) || !ARTIFACTS.includes(f.artifact) || !["test", "explore", "reviewSpec"].includes(f.source) ||
        typeof f.resolved !== "boolean" || typeof f.withdrawn !== "boolean" || f.resolved && f.withdrawn ||
        !/^\d+$/.test(f.id) || Number(f.id) >= s.findingSerial || findings.has(f.id)) fail("Invalid specification finding");
    findings.add(f.id);
  }
  keys(s.seconds, [...SPEC_ACTIONS, "code", "repair"], "specification time");
  for (const action of [...SPEC_ACTIONS, "code", "repair"]) integer(s.seconds[action], "specification time");
}
