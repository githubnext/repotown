import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { METRIC_DEPENDENCY_GRAPH_VERSION } from "../public/study-metrics.js";
import { browserStudyDiagnostics, studyDiagnostics } from "../src/engine/study-diagnostics.js";
import { buildMetricsMetadata } from "../src/studies/semantics.mjs";
import { createStudiesMcpServer } from "../src/mcp/server.mjs";
import {
  catalog, dashboard, isSnapshotExplore, resolveStudy, studyCommand, studyHistoricalDoc, studyMeasurementMetadataSnapshot, studyValue,
} from "../public/studies.js";
import {
  compareStudyArms, DECISION_META, evaluateStudyDecision, explainStudyResult, studyLimitations,
  STUDY_DECISIONS, studyMetricValue,
} from "../src/engine/study-semantics.js";
import {
  buildBrowserStudyCard, createCloverStudiesController, createStudyConversationContext,
  renderStudyCard, STUDY_SUBCOMMANDS, studyCompletions, withBrowserRunMetadata,
} from "../src/engine/clover-studies.js";
import { cloverConsole } from "../src/engine/clover.js";
import { CSS } from "../src/engine/render/style.js";
import { startPreview } from "../src/runtime/serve.mjs";
import { askClover, cloverConfig, cloverSkills } from "../src/server/clover.mjs";
import { buildStudyCardPayload, createStudiesBackend, executeStudyTool, recordedStudyLimitations, STUDIES_PATH } from "../src/server/studies-http.mjs";
import { gradeTrajectory } from "../scripts/clover-eval/grade.mjs";
import { baselineStudyPrompt, runCase } from "../scripts/clover-eval/runner.mjs";
import { scenarioCase, studyScenarios } from "../scripts/clover-eval/scenarios.mjs";
import { tcpAddress } from "./address.mjs";
import { cityTest } from "./city-browser.mjs";

/** Minimal W3C-compatible DOM shim for fast Node unit testing of `elements(doc)`, `renderStudyCard`, and `cloverConsole`. */
function createMockDom(url = "http://127.0.0.1:4329/") {
  const storage = () => {
    const map = new Map();
    return {
      getItem: key => map.get(String(key)) ?? null,
      setItem: (key, val) => { map.set(String(key), String(val)); },
      removeItem: key => { map.delete(String(key)); },
      clear: () => map.clear(),
    };
  };
  let currentUrl = new URL(url);

  class MockNode {
    constructor(ownerDocument) {
      this.ownerDocument = ownerDocument;
      /** @type {MockNode | null} */
      this.parentNode = null;
      /** @type {MockNode[]} */
      this.childNodes = [];
    }
    get parentElement() { return this.parentNode instanceof MockElement ? this.parentNode : null; }
    get firstChild() { return this.childNodes[0] ?? null; }
    get lastChild() { return this.childNodes.at(-1) ?? null; }
    get textContent() { return ""; }
    set textContent(_v) {}
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.childNodes.indexOf(this);
      if (idx >= 0) this.parentNode.childNodes.splice(idx, 1);
      this.parentNode = null;
    }
  }

  class MockText extends MockNode {
    constructor(doc, value) {
      super(doc);
      this.nodeValue = String(value);
    }
    get textContent() { return this.nodeValue; }
    set textContent(v) { this.nodeValue = String(v); }
  }

  class MockElement extends MockNode {
    constructor(doc, tag, ns = null) {
      super(doc);
      this.localName = tag.toLowerCase();
      this.tagName = tag.toUpperCase();
      this.namespaceURI = ns;
      this.attributes = new Map();
      this.listeners = new Map();
      this.style = { setProperty(k, v) { this[k] = v; } };
      /** @type {Record<string, string | undefined>} */
      this.dataset = new Proxy(/** @type {Record<string, string | undefined>} */ ({}), {
        get: (_, prop) => this.getAttribute(`data-${ camelToKebab(String(prop)) }`) ?? undefined,
        set: (_, prop, val) => { this.setAttribute(`data-${ camelToKebab(String(prop)) }`, String(val)); return true; },
        deleteProperty: (_, prop) => { this.removeAttribute(`data-${ camelToKebab(String(prop)) }`); return true; },
      });
      this.classList = {
        add: (...names) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const n of names) set.add(n);
          this.className = [...set].join(" ");
        },
        remove: (...names) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const n of names) set.delete(n);
          this.className = [...set].join(" ");
        },
        contains: name => this.className.split(/\s+/).filter(Boolean).includes(name),
        toggle: (name, force) => {
          const has = this.classList.contains(name);
          const next = force === undefined ? !has : Boolean(force);
          if (next) this.classList.add(name);
          else this.classList.remove(name);
          return next;
        },
      };
      this.value = "";
      this.disabled = false;
      this.hidden = false;
      this.inert = false;
      this.open = false;
      this.scrollTop = 0;
      this.scrollHeight = 100;
      this.clientHeight = 100;
      /** @type {((event: any) => any) | null} */
      this.onclick = null;
      /** @type {((event: any) => any) | null} */
      this.oninput = null;
      /** @type {((event: any) => any) | null} */
      this.onchange = null;
      /** @type {((event: any) => any) | null} */
      this.onkeydown = null;
      /** @type {((event: any) => any) | null} */
      this.ontoggle = null;
      /** @type {((event: any) => any) | null} */
      this.onpointerdown = null;
      /** @type {((event: any) => any) | null} */
      this.onpointermove = null;
      /** @type {((event: any) => any) | null} */
      this.onsubmit = null;
    }
    get className() { return this.getAttribute("class") ?? ""; }
    set className(v) { this.setAttribute("class", String(v)); }
    get id() { return this.getAttribute("id") ?? ""; }
    set id(v) { this.setAttribute("id", String(v)); }
    get href() {
      const raw = this.getAttribute("href");
      if (!raw) return "";
      try { return new URL(raw, currentUrl.href).href; } catch { return raw; }
    }
    set href(v) { this.setAttribute("href", String(v)); }
    get children() { return /** @type {MockElement[]} */ (this.childNodes.filter(n => n instanceof MockElement)); }
    get childElementCount() { return this.children.length; }
    get lastElementChild() { return this.children.at(-1) ?? null; }
    get textContent() { return this.childNodes.map(n => n.textContent).join(""); }
    set textContent(v) {
      for (const c of this.childNodes) c.parentNode = null;
      this.childNodes = v === "" ? [] : [new MockText(this.ownerDocument, v)];
    }
    setAttribute(name, val) {
      const key = name.toLowerCase();
      this.attributes.set(key, String(val));
      if (key === "hidden") this.hidden = true;
      if (key === "open") this.open = true;
      if (key === "disabled") this.disabled = true;
      if (key === "value") this.value = String(val);
    }
    getAttribute(name) { return this.attributes.get(name.toLowerCase()) ?? null; }
    hasAttribute(name) { return this.attributes.has(name.toLowerCase()); }
    removeAttribute(name) {
      const key = name.toLowerCase();
      this.attributes.delete(key);
      if (key === "hidden") this.hidden = false;
      if (key === "open") this.open = false;
      if (key === "disabled") this.disabled = false;
    }
    appendChild(node) {
      const child = typeof node === "string" ? new MockText(this.ownerDocument, node) : node;
      child.remove?.();
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(node, ref) {
      const child = typeof node === "string" ? new MockText(this.ownerDocument, node) : node;
      child.remove?.();
      child.parentNode = this;
      const idx = ref ? this.childNodes.indexOf(ref) : -1;
      if (idx >= 0) this.childNodes.splice(idx, 0, child);
      else this.childNodes.push(child);
      return child;
    }
    append(...nodes) {
      for (const n of nodes) if (n !== null && n !== undefined) this.appendChild(n);
    }
    prepend(...nodes) {
      const first = this.firstChild;
      for (const n of nodes) if (n !== null && n !== undefined) this.insertBefore(n, first);
    }
    replaceChildren(...nodes) {
      for (const c of this.childNodes) c.parentNode = null;
      this.childNodes = [];
      this.append(...nodes);
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    dispatchEvent(event) {
      if (!event.target) Object.defineProperty(event, "target", { value: this, configurable: true });
      Object.defineProperty(event, "currentTarget", { value: this, configurable: true });
      if (!event.preventDefault) event.preventDefault = () => { event.defaultPrevented = true; };
      if (!event.stopPropagation) event.stopPropagation = () => {};
      if (!event.stopImmediatePropagation) event.stopImmediatePropagation = () => {};
      const prop = this[`on${event.type}`];
      if (typeof prop === "function") prop.call(this, event);
      for (const fn of [...(this.listeners.get(event.type) ?? [])]) fn.call(this, event);
      return !event.defaultPrevented;
    }
    click() {
      if (this.disabled) return;
      this.dispatchEvent({ type: "click" });
    }
    focus() { this.ownerDocument.activeElement = this; }
    scrollIntoView() {}
    closest(selector) {
      /** @type {MockElement | null} */
      let cur = this;
      while (cur) {
        if (matchesSimple(cur, selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    querySelectorAll(selector) {
      /** @type {MockElement[]} */
      const found = [];
      const visit = el => {
        for (const child of el.children) {
          if (matchesSimple(child, selector)) found.push(child);
          visit(child);
        }
      };
      visit(this);
      return found;
    }
  }

  function camelToKebab(s) { return s.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`); }

  function matchesSimple(el, selector) {
    return selector.split(",").map(s => s.trim()).some(part => {
      if (part.includes(" ")) {
        const segments = part.split(/\s+/);
        if (!matchesAtom(el, segments.at(-1))) return false;
        let ancestor = el.parentElement;
        for (let i = segments.length - 2; i >= 0; i--) {
          while (ancestor && !matchesAtom(ancestor, segments[i])) ancestor = ancestor.parentElement;
          if (!ancestor) return false;
          ancestor = ancestor.parentElement;
        }
        return true;
      }
      return matchesAtom(el, part);
    });
  }

  function matchesAtom(el, atom) {
    let rest = atom;
    const tagMatch = /^[a-zA-Z0-9-]+/.exec(rest);
    if (tagMatch) {
      if (el.localName !== tagMatch[0].toLowerCase()) return false;
      rest = rest.slice(tagMatch[0].length);
    }
    for (const cls of rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
      if (!el.classList.contains(cls[1])) return false;
    }
    for (const attr of rest.matchAll(/\[([a-zA-Z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g)) {
      const name = attr[1];
      const expected = attr[2] ?? attr[3] ?? attr[4];
      if (!el.hasAttribute(name)) return false;
      if (expected !== undefined && el.getAttribute(name) !== expected) return false;
    }
    return true;
  }

  const sessionStore = storage();
  const localStore = storage();
  const doc = {
    activeElement: null,
    head: null,
    body: null,
    defaultView: null,
    createElement: tag => new MockElement(doc, tag),
    createElementNS: (ns, tag) => new MockElement(doc, tag, ns),
    createTextNode: text => new MockText(doc, text),
    querySelector: sel => doc.head.querySelector(sel) ?? doc.body.querySelector(sel),
    querySelectorAll: sel => [...doc.head.querySelectorAll(sel), ...doc.body.querySelectorAll(sel)],
  };
  doc.head = new MockElement(doc, "head");
  doc.body = new MockElement(doc, "body");
  const win = {
    document: doc,
    navigator: { platform: "Linux x86_64", userAgentData: { platform: "Linux" } },
    sessionStorage: sessionStore,
    localStorage: localStore,
    Blob: globalThis.Blob,
    URL: {
      createObjectURL: () => "blob:mock-study-export",
      revokeObjectURL: () => {},
    },
    get location() {
      return {
        get href() { return currentUrl.href; },
        get origin() { return currentUrl.origin; },
        get pathname() { return currentUrl.pathname; },
        get search() { return currentUrl.search; },
        get hash() { return currentUrl.hash; },
      };
    },
    history: {
      state: null,
      replaceState(_state, _title, nextUrl) {
        currentUrl = new URL(String(nextUrl), currentUrl.href);
      },
    },
  };
  doc.defaultView = win;
  return { doc, win, localStore, sessionStore };
}

test("study-semantics matches catalog sentinel rules, supports declarative overrides and evaluates all five scientific decisions", () => {
  assert.deepEqual(STUDY_DECISIONS, [
    "supported", "rejected", "inconclusive", "insufficient-evidence", "abstain",
  ]);
  for (const entry of catalog.values()) {
    for (const metric of entry.metrics) {
      for (const sample of [-10, -1, 0, 1, 42.5]) {
        assert.equal(studyMetricValue(entry, sample, metric), studyValue(entry, sample, metric), `${entry.id}.${metric}=${sample}`);
      }
    }
  }
  const migrated = {
    id: "migrated-study",
    historicalDoc: "empirical/migrated.md",
    exploreMode: "snapshot",
    metricDefinitions: {
      latency: { direction: "lower", missingSentinel: -999, label: "Tail latency" },
    },
  };
  assert.equal(studyHistoricalDoc(migrated), "empirical/migrated.md");
  assert.equal(isSnapshotExplore(migrated), true);
  assert.equal(studyMetricValue(migrated, -999, "latency"), null);
  assert.equal(studyMetricValue(migrated, -1, "latency"), -1);

  // 1) insufficient-evidence (< 3 matched seeds)
  const insufficient = evaluateStudyDecision({
    metric: "waiting", direction: "lower", nSeeds: 2, nPaired: 2,
    missingRef: 0, missingArm: 0, meanRef: 5, meanArm: 0, meanDelta: -5, pairedCi95: [-5, -5],
  });
  assert.equal(insufficient.status, "insufficient-evidence");
  assert.equal(insufficient.icon, DECISION_META["insufficient-evidence"].icon);

  // 2) supported (entire 95% paired CI improves)
  const supported = evaluateStudyDecision({
    metric: "waiting", direction: "lower", nSeeds: 4, nPaired: 4,
    missingRef: 0, missingArm: 0, meanRef: 5, meanArm: 1, meanDelta: -4, pairedCi95: [-5, -3],
  });
  assert.equal(supported.status, "supported");

  // 3) rejected (entire 95% paired CI worsens)
  const rejected = evaluateStudyDecision({
    metric: "waiting", direction: "lower", nSeeds: 4, nPaired: 4,
    missingRef: 0, missingArm: 0, meanRef: 2, meanArm: 7, meanDelta: 5, pairedCi95: [3, 7],
  });
  assert.equal(rejected.status, "rejected");

  // 4) inconclusive (95% paired CI crosses zero)
  const inconclusive = evaluateStudyDecision({
    metric: "waiting", direction: "lower", nSeeds: 4, nPaired: 4,
    missingRef: 0, missingArm: 0, meanRef: 5, meanArm: 4.5, meanDelta: -0.5, pairedCi95: [-2.5, 1.5],
  });
  assert.equal(inconclusive.status, "inconclusive");

  // 5) abstain (neutral polarity, extrapolation, or heavy censoring)
  assert.equal(evaluateStudyDecision({
    metric: "arrived", direction: "neutral", nSeeds: 5, nPaired: 5,
    missingRef: 0, missingArm: 0, meanRef: 10, meanArm: 10, meanDelta: 0, pairedCi95: [0, 0],
  }).status, "abstain");
  assert.equal(evaluateStudyDecision({
    metric: "recoveryHours", direction: "lower", nSeeds: 4, nPaired: 1,
    missingRef: 3, missingArm: 3, meanRef: 2, meanArm: 1, meanDelta: -1, pairedCi95: null,
  }).status, "abstain");
  assert.equal(evaluateStudyDecision({
    metric: "waiting", direction: "lower", nSeeds: 4, nPaired: 4,
    missingRef: 0, missingArm: 0, meanRef: 5, meanArm: 1, meanDelta: -4, pairedCi95: [-5, -3],
    extrapolated: true,
  }).status, "abstain");

  // Trade-off detection downgrades supported primary metric to inconclusive when another metric regresses significantly
  const tradeStudy = {
    spec: { id: "tradeoff" },
    entry: { id: "review-gates", title: "Review gates", question: "Q?", metrics: ["defectiveMerges", "open"] },
    design: { arms: { One: {}, Two: {} }, seeds: [1, 2, 3, 4], steps: 2 },
  };
  const tradeRows = [
    ...[1, 2, 3, 4].map(seed => ({ arm: "One", seed, position: { step: 2 }, state: { defectiveMerges: 4, open: 1 } })),
    ...[1, 2, 3, 4].map(seed => ({ arm: "Two", seed, position: { step: 2 }, state: { defectiveMerges: 0, open: 9 } })),
  ];
  const tradeReport = compareStudyArms(tradeStudy, tradeRows);
  assert.equal(tradeReport.decision.status, "inconclusive");
  assert.match(tradeReport.decision.rationale, /trade-off/i);
  const explained = explainStudyResult(tradeStudy, tradeRows);
  assert.match(explained.text, /Synthetic RepoTown simulation under ODD assumptions/);
});

test("Clover limitation projection preserves scope and declared transitive sources", async () => {
  const entry = {
    id: "limitation-fixture", title: "Fixture", question: "Q?", metrics: ["base", "rate", "cost", "other"],
    metricDefinitions: { rate: { dependsOn: ["base"] }, cost: { dependsOn: ["rate"] } },
    limitations: [
      { id: "context", classification: "assumed", quantity: "Workload", basis: "Synthetic only.", applicability: { population: "town" } },
      { id: "base-gap", classification: "unidentifiable", quantity: "Base", basis: "Censored.", measurements: ["base"], applicability: { intendedUse: "mechanism" } },
      { id: "other-gap", classification: "assumed", quantity: "Other", basis: "Unrelated.", measurements: ["other"] },
    ],
  };
  const study = { entry, spec: { id: entry.id }, design: { arms: { A: {}, B: {} }, seeds: [7], steps: 1 }, runs: [] };
  const expected = studyLimitations(entry, ["cost"]);
  assert.deepEqual(expected.map(item => item.declaration.id), ["context", "base-gap"]);
  assert.equal(expected[0].scope, "study");
  assert.deepEqual(expected[1].appliesTo, [{ metric: "cost", propagatedFrom: ["base"] }]);
  assert.deepEqual(expected[1].declaration, entry.limitations[1]);
  assert.deepEqual(studyLimitations(entry, ["other"]).map(item => item.declaration.id), ["context", "other-gap"]);

  const browser = buildBrowserStudyCard(study, { selectedMetrics: ["cost"] });
  const server = buildStudyCardPayload(study, { selectedMetrics: ["cost"] });
  assert.deepEqual(browser.limitations, expected);
  assert.deepEqual(server.limitations, expected);
  const { doc } = createMockDom();
  const rendered = renderStudyCard(/** @type {any} */ (doc), browser);
  assert.match(rendered.textContent, /limitation-fixture\/base-gap.*cost \(via base\).*mechanism/);
  assert.doesNotMatch(rendered.textContent, /other-gap/);
  const explanation = explainStudyResult(study, [], { metrics: ["cost"] }).text;
  assert.match(explanation, /limitation-fixture\/base-gap.*cost \(via base\)/);
  assert.doesNotMatch(explanation, /other-gap/);
  const partial = explainStudyResult(study, [], {
    metrics: ["cost"], incomplete: { status: "paused", completedTrials: 0, totalTrials: 2 },
  }).text;
  assert.match(partial, /limitation-fixture\/base-gap.*cost \(via base\)/);

  const backend = {
    getResults: async () => ({ run: {}, summary: [], decision: {}, studyCard: server }),
    compareRun: async () => ({ run: {}, comparison: { limitations: expected }, studyCard: server }),
    explainRun: async () => ({ run: {}, decision: {}, explanation, scopeNote: "", studyCard: server }),
  };
  const resultsTool = await executeStudyTool(/** @type {any} */ (backend), "study_results", {});
  const compareTool = await executeStudyTool(/** @type {any} */ (backend), "study_compare", {});
  const explainTool = await executeStudyTool(/** @type {any} */ (backend), "study_explain", {});
  assert.ok("limitations" in resultsTool.summaryForLlm);
  assert.deepEqual(resultsTool.summaryForLlm.limitations, expected);
  assert.deepEqual(compareTool.summaryForLlm.comparison.limitations, expected);
  assert.match(explainTool.summaryForLlm.explanation, /cost \(via base\)/);
});

test("Clover reports evaluated guardrail limitations without unrelated measurements", () => {
  const entry = {
    id: "guardrail-fixture", title: "Fixture", question: "Q?", metrics: ["value", "base", "debt", "other"],
    metricDependencyGraphStatus: "complete",
    metricDefinitions: {
      value: { direction: "higher", dependsOn: [] },
      base: { dependsOn: [] },
      debt: { direction: "lower", dependsOn: ["base"] },
      other: { dependsOn: [] },
    },
    limitations: [
      { id: "base-gap", classification: "assumed", quantity: "Debt basis", basis: "Synthetic.", measurements: ["base"] },
      { id: "other-gap", classification: "assumed", quantity: "Other", basis: "Unrelated.", measurements: ["other"] },
    ],
  };
  const study = { entry, spec: { id: entry.id }, design: { arms: { A: {}, B: {} }, seeds: [1, 2, 3, 4], steps: 1 }, runs: [] };
  const rows = study.design.seeds.flatMap(seed => ["A", "B"].map(arm => ({
    arm, seed, state: { value: arm === "A" ? 0 : 1, debt: arm === "A" ? 0 : 1, base: 1, other: 1 },
  })));
  const report = compareStudyArms(study, rows, { metrics: ["value"] });
  assert.equal(report.decision.status, "inconclusive");
  assert.deepEqual(report.evaluatedGuardrails, ["debt"]);
  const browser = buildBrowserStudyCard(study, { comparison: report, selectedMetrics: ["value"] });
  const server = buildStudyCardPayload(study, { comparison: report, selectedMetrics: ["value"] });
  for (const card of [browser, server]) {
    assert.deepEqual(card.limitations.map(item => item.declaration.id), ["base-gap"]);
    assert.deepEqual(card.limitations[0].appliesTo, [{ metric: "debt", role: "guardrail", propagatedFrom: ["base"] }]);
  }
  for (const incomplete of [undefined, { status: "paused", completedTrials: 1, totalTrials: 8 }]) {
    const text = explainStudyResult(study, rows, { metrics: ["value"], incomplete }).text;
    assert.match(text, /scope: debt \(via base\) \[guardrail\]/);
    assert.doesNotMatch(text, /other-gap/);
  }
  const primary = compareStudyArms(study, rows, { metrics: ["debt"] });
  assert.deepEqual(primary.evaluatedGuardrails, []);
  assert.doesNotMatch(explainStudyResult(study, rows, { metrics: ["debt"] }).text, /\[guardrail\]/);
  const singleArm = { ...study, design: { ...study.design, arms: { A: {} } } };
  assert.deepEqual(compareStudyArms(singleArm, rows, { metrics: ["value"] }).evaluatedGuardrails, []);
});

test("browser comparisons use recorded limitations and abstain on unknown dependency coverage", () => {
  const saved = {
    id: "browser-snapshot", title: "Fixture", question: "Q?", metrics: ["value", "base"],
    metricDefinitions: { value: { direction: "higher", dependsOn: ["base"] }, base: {} },
    limitations: [{ id: "saved-gap", measurements: ["base"], classification: "assumed", quantity: "Base", basis: "Synthetic." }],
  };
  const snapshot = studyMeasurementMetadataSnapshot(saved);
  const entry = { ...saved, limitations: [{ ...saved.limitations[0], id: "current-gap" }] };
  const study = { entry, spec: { id: entry.id }, design: { arms: { A: {}, B: {} }, seeds: [1, 2, 3, 4], steps: 1 }, runs: [] };
  const rows = study.design.seeds.flatMap(seed => ["A", "B"].map(arm =>
    ({ arm, seed, state: { value: arm === "A" ? 0 : 1, base: 1 } })));
  const evidence = withBrowserRunMetadata(study, snapshot);
  const report = compareStudyArms(evidence, rows, { metrics: ["value"] });
  assert.equal(report.decision.status, "abstain");
  assert.match(report.decision.rationale, /dependency graph is unknown or incomplete/);
  const card = buildBrowserStudyCard(study, { run: {
    rows, status: "completed", completedTrials: 8, totalTrials: 8, measurementMetadataSnapshot: snapshot,
  }, selectedMetrics: ["value"] });
  assert.equal(card.decision.status, "abstain");
  assert.deepEqual(card.limitations.map(item => item.declaration.id), ["saved-gap"]);
  assert.match(card.limitationNotice, /not authenticated/);

  const missing = withBrowserRunMetadata(study, null);
  assert.equal(compareStudyArms(missing, rows, { metrics: ["value"] }).decision.status, "abstain");
  assert.match(missing.limitationNotice, /declarations are unknown/);
});

test("read-only browser and host diagnostics identify the same graph without promoting historical snapshots", async () => {
  const study = await resolveStudy("agent-adoption-verification");
  const snapshot = studyMeasurementMetadataSnapshot(study.entry);
  const run = { runId: "fixture", status: "paused", rows: [], measurementMetadataSnapshot: snapshot };
  const browser = await browserStudyDiagnostics(study, run);
  const host = await studyDiagnostics({
    templateId: study.entry.id, metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION,
    measurementVersion: snapshot.measurementVersion, metricsMeta: buildMetricsMetadata(study.entry),
    limitations: snapshot.limitations, limitationDeclarationsKnown: snapshot.limitationDeclarationsKnown,
  }, { executionStatus: "paused", runId: run.runId, progress: browser.progress }, []);
  assert.match(browser.graphFingerprint, /^[0-9a-f]{64}$/);
  assert.equal(host.graphFingerprint, browser.graphFingerprint);
  assert.deepEqual(host.qualification, browser.qualification);
  assert.equal(browser.qualification.dependencyGraph.coverage, "semantically-audited");
  assert.equal(browser.remainingWork.trials, study.runs.length);
  const historical = await browserStudyDiagnostics(study, { ...run, measurementMetadataSnapshot: null });
  assert.equal(historical.qualification.dependencyGraph.coverage, "unknown");
  assert.equal(historical.historicalReuse, "descriptive-only");
  assert.equal(historical.graphFingerprint, null);
  assert.equal(historical.scientificDecision, "abstain");
});

test("browser diagnostics bind polarity to the recorded snapshot, not the live catalog", async () => {
  const entry = { id: "polarity", metrics: ["value"], metricDefinitions: { value: { direction: "higher" } }, limitations: [] };
  const seeds = [1, 2, 3, 4];
  const rows = seeds.flatMap(seed => ["A", "B"].map(arm => ({ arm, seed, state: { value: Number(arm === "B") } })));
  const study = { entry, spec: { id: entry.id }, design: { seeds, steps: 1, arms: { A: {}, B: {} } }, runs: rows };
  const run = { rows, status: "completed", measurementMetadataSnapshot: studyMeasurementMetadataSnapshot(entry) };
  const recorded = await browserStudyDiagnostics(study, run);
  assert.equal(recorded.scientificDecision, "supported");
  entry.metricDefinitions.value.direction = "lower";
  assert.deepEqual(await browserStudyDiagnostics(study, run), recorded);
});

test("server Study Cards distinguish saved outcomes from current qualification", () => {
  const entry = { id: "legacy-card", title: "Fixture", question: "Q?", metrics: ["value"] };
  const study = { entry, spec: { id: entry.id }, design: { arms: { A: {} }, seeds: [1], steps: 1 }, runs: [] };
  const run = { status: "completed", completedTrials: 1, totalTrials: 1 };
  const results = {
    scientificOutcome: { decision: "supported", reason: "Saved historical outcome" },
    recordedOutcomeStatus: "recorded",
    recordedOutcomeMatchesReplay: true,
    completenessQualifiedOutcome: { decision: "abstain", reason: "Incomplete graph" },
  };
  const card = buildStudyCardPayload(study, { run, results });
  assert.equal(card.decision.status, "abstain");
  assert.match(card.decision.rationale, /Incomplete graph/);
  const unavailable = buildStudyCardPayload(study, { run, results: { ...results, recordedOutcomeMatchesReplay: null } });
  assert.equal(unavailable.decision.status, "abstain");
  assert.match(unavailable.decision.rationale, /unavailable or inconsistent/);
});

test("historical limitation scope uses recorded metric identities and handles absent graphs", () => {
  const limitation = { id: "base-gap", classification: "assumed", quantity: "Base", basis: "Synthetic.", measurements: ["base"] };
  const saved = recordedStudyLimitations("historical", {
    metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION,
    metricsMeta: [
      { name: "base", dependencyGraphStatus: "complete", dependsOn: [] },
      { name: "rate", dependencyGraphStatus: "complete", dependsOn: ["base"] },
      { name: "cost", dependencyGraphStatus: "complete", dependsOn: ["rate"] },
    ],
    limitations: [limitation],
  });
  assert.deepEqual(saved.entry.metrics, ["base", "rate", "cost"]);
  const projected = studyLimitations(saved.entry, ["cost", "newMetric"], saved.source);
  assert.deepEqual(projected[0].appliesTo, [{ metric: "cost", propagatedFrom: ["base"] }]);
  assert.match(saved.notice, /graph is incomplete/);
  const old = recordedStudyLimitations("historical", { limitations: [limitation] });
  assert.match(old.source, /metric dependency metadata unavailable/);
  assert.deepEqual(studyLimitations(old.entry, ["cost"], old.source), []);
  assert.deepEqual(studyLimitations(old.entry, ["base"], old.source)[0].appliesTo, [{ metric: "base" }]);
});

test("historical missing declarations differ from an explicitly empty list", () => {
  const metricsMeta = [{ name: "waiting" }];
  const missing = recordedStudyLimitations("dummy", { metricsMeta, metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION });
  assert.match(missing.notice, /limitation declarations are unavailable/);
  assert.doesNotMatch(missing.notice, /no recorded metric dependency metadata/);
  assert.deepEqual(missing.entry.limitations, []);
  const empty = recordedStudyLimitations("dummy", {
    metricsMeta, metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION, limitations: [], limitationDeclarationsKnown: true,
  });
  assert.match(empty.notice, /graph is unknown/);
  const missingBoth = recordedStudyLimitations("dummy", {});
  assert.match(missingBoth.notice, /no recorded metric dependency metadata/);
  assert.match(missingBoth.notice, /limitation declarations are unavailable/);
  const ambiguous = recordedStudyLimitations("dummy", { limitations: [] });
  assert.match(ambiguous.notice, /limitation declarations are unavailable/);
  const onlyGraphMissing = recordedStudyLimitations("dummy", { limitations: [], limitationDeclarationsKnown: true });
  assert.match(onlyGraphMissing.notice, /no recorded metric dependency metadata/);
  assert.doesNotMatch(onlyGraphMissing.notice, /limitation declarations are unavailable/);
});

test("unversioned and unsupported recorded graphs warn without inferring missing edges", () => {
  const limitation = { id: "base-gap", classification: "assumed", quantity: "Base", basis: "Synthetic.", measurements: ["base"] };
  const metricsMeta = [{ name: "base", version: 1 }, { name: "rate", version: 1 }, { name: "cost", dependsOn: ["base"] }];
  for (const version of [undefined, 1, 2, METRIC_DEPENDENCY_GRAPH_VERSION + 1]) {
    const saved = recordedStudyLimitations("historical", { metricsMeta, metricDependencyGraphVersion: version, limitations: [limitation] });
    assert.match(saved.notice, /graph provenance is unavailable or unsupported/);
    assert.deepEqual(studyLimitations(saved.entry, ["rate"], saved.source), []);
    assert.deepEqual(studyLimitations(saved.entry, ["cost"], saved.source), []);
  }
  const missingBoth = recordedStudyLimitations("historical", { metricsMeta });
  assert.match(missingBoth.notice, /graph provenance is unavailable or unsupported/);
  assert.match(missingBoth.notice, /limitation declarations are unavailable/);
  const knownComplete = recordedStudyLimitations("historical", {
    metricsMeta: [
      { name: "base", dependencyGraphStatus: "complete", dependsOn: [] },
      { name: "rate", dependencyGraphStatus: "complete", dependsOn: [] },
    ],
    metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION,
    limitations: [limitation],
  });
  assert.match(knownComplete.notice, /graph is incomplete/);
  assert.deepEqual(studyLimitations(knownComplete.entry, ["rate"], knownComplete.source), []);
});

test("study outcome summaries expose recorded limitation notices", async () => {
  const resolved = await resolveStudy("dummy");
  const study = {
    id: "dummy", template: "dummy", title: "Dummy", question: "Q?", odd: "", interpretation: null,
    steps: 1, seeds: [7], arms: { A: {} }, totalTrials: 1, metrics: [],
  };
  for (const metadata of [
    {},
    { metricsMeta: [{ name: "waiting", version: 1 }] },
    { metricsMeta: [{ name: "waiting", version: 1 }], limitations: [] },
    { metricsMeta: [{ name: "waiting" }], metricDependencyGraphVersion: 2, limitations: [] },
    { metricsMeta: [{ name: "waiting" }], metricDependencyGraphVersion: 1 },
    { metricsMeta: [{ name: "waiting" }], metricDependencyGraphVersion: 1, limitations: [] },
  ]) {
    const saved = recordedStudyLimitations("dummy", metadata);
    const recordedStudy = { ...resolved, limitationEntry: saved.entry, limitationSource: saved.source, limitationNotice: saved.notice };
    const card = buildStudyCardPayload(recordedStudy, { selectedMetrics: ["waiting"] });
    const run = { runId: "legacy-run" };
    const backend = {
      describeStudy: async () => ({ study, studyCard: card }),
      startRun: async () => ({ run, studyCard: card }),
      getStatus: async () => ({ run, studyCard: card }),
      cancelRun: async () => ({ run, studyCard: card }),
      resumeRun: async () => ({ run, studyCard: card }),
      getResults: async () => ({ run, summary: [], decision: card.decision, studyCard: card }),
      compareRun: async () => ({ run, comparison: { decision: card.decision }, studyCard: card }),
      explainRun: async () => ({ run, decision: card.decision, explanation: "", scopeNote: "", studyCard: card }),
    };
    for (const name of ["study_describe", "study_run", "study_status", "study_cancel", "study_resume",
      "study_results", "study_compare", "study_explain"]) {
      const args = name === "study_describe" || name === "study_run" ? { id: "dummy" } : { runId: run.runId };
      const result = await executeStudyTool(/** @type {any} */ (backend), name, args);
      assert.equal(result.studyCard, card, `${name} retains its card`);
      assert.ok("limitationNotice" in result.summaryForLlm, name);
      assert.equal(result.summaryForLlm.limitationNotice, saved.notice, name);
      assert.doesNotMatch(JSON.stringify(result.summaryForLlm), /"studyCard"|"rows"|"trials"/, name);
    }
  }
});

test("special-case headline selection retains guardrail and implicit primary limitations", () => {
  for (const id of ["agent-adoption-verification", "cross-model-convergence", "going-viral"]) {
    const entry = {
      id, title: "Special comparison", question: "Q?", measurementVersion: 2,
      metrics: ["value", "completionSpread", "debt", "unrelated"],
      metricDefinitions: { value: { direction: "higher" }, completionSpread: { direction: "lower" }, debt: { direction: "lower" } },
      limitations: [
        { id: "debt-gap", classification: "assumed", quantity: "Debt", basis: "Synthetic.", measurements: ["debt"] },
        { id: "primary-gap", classification: "assumed", quantity: "Spread", basis: "Synthetic.", measurements: ["completionSpread"] },
        { id: "unrelated-gap", classification: "assumed", quantity: "Other", basis: "Unrelated.", measurements: ["unrelated"] },
      ],
    };
    const study = { entry, spec: { id }, design: { arms: { A: {}, B: {}, C: {} }, seeds: [1, 2, 3, 4], steps: 1 }, runs: [] };
    const rows = study.design.seeds.flatMap(seed => ["A", "B", "C"].flatMap(arm =>
      arm === "C" && seed === 4 ? [] : [{
        arm, seed, state: {
          measurementVersion: 2,
          value: arm === "B" ? 5 : arm === "C" ? 1 : 0,
          completionSpread: arm === "B" ? 2 : arm === "C" ? 3 : 1,
          ...(arm !== "C" && { debt: 0 }),
        },
      }]));
    const report = compareStudyArms(study, rows, { metrics: ["value"] });
    assert.equal(report.decision.nPaired, 3, `${id}: unassessable guardrail selects C's abstention`);
    assert.deepEqual(report.evaluatedGuardrails, ["debt"]);
    assert.deepEqual(report.implicitDecisionMetrics, id === "cross-model-convergence" ? ["completionSpread"] : []);
    const browser = buildBrowserStudyCard(study, { comparison: report, selectedMetrics: ["value"] });
    const server = buildStudyCardPayload(study, { comparison: report, selectedMetrics: ["value"] });
    for (const card of [browser, server]) {
      assert.deepEqual(card.limitations.map(item => item.declaration.id),
        id === "cross-model-convergence" ? ["debt-gap", "primary-gap"] : ["debt-gap"]);
      assert.deepEqual(card.limitations[0].appliesTo, [{ metric: "debt", role: "guardrail" }]);
      if (id === "cross-model-convergence")
        assert.deepEqual(card.limitations[1].appliesTo, [{ metric: "completionSpread", role: "decision input" }]);
    }
    const text = explainStudyResult(study, rows, { metrics: ["value"] }).text;
    assert.match(text, /debt-gap.*debt \[guardrail\]/);
    if (id === "cross-model-convergence") assert.match(text, /primary-gap.*completionSpread \[decision input\]/);
    assert.doesNotMatch(text, /unrelated-gap/);
  }
});

test("missing recorded metric graph is reported independently of applicable limitations", async t => {
  const saved = recordedStudyLimitations("dummy", {
    limitations: [{ id: "unrelated", classification: "assumed", quantity: "Other", basis: "Synthetic.", measurements: ["other"] }],
  });
  const resolved = await resolveStudy("dummy");
  const study = { ...resolved, limitationEntry: saved.entry, limitationSource: saved.source, limitationNotice: saved.notice };
  const card = buildStudyCardPayload(study, { selectedMetrics: ["waiting"] });
  assert.deepEqual(card.limitations, []);
  assert.match(card.limitationNotice, /no recorded metric dependency metadata/);
  const { doc } = createMockDom();
  assert.match(renderStudyCard(/** @type {any} */ (doc), card).textContent, /no recorded metric dependency metadata/);
  for (const incomplete of [undefined, { status: "paused", completedTrials: 0, totalTrials: 2 }]) {
    const explanation = explainStudyResult(study, [], { metrics: ["waiting"], incomplete }).text;
    assert.match(explanation, /no recorded metric dependency metadata/);
    assert.doesNotMatch(explanation, /unrelated/);
  }
  const backend = {
    getResults: async () => ({ run: {}, summary: [], decision: {}, studyCard: card }),
    compareRun: async () => ({ run: {}, comparison: { limitations: [], limitationNotice: card.limitationNotice }, studyCard: card }),
  };
  const results = await executeStudyTool(/** @type {any} */ (backend), "study_results", {});
  const compare = await executeStudyTool(/** @type {any} */ (backend), "study_compare", {});
  assert.ok("limitationNotice" in results.summaryForLlm);
  assert.match(results.summaryForLlm.limitationNotice, /no recorded metric dependency metadata/);
  assert.match(compare.summaryForLlm.comparison.limitationNotice, /no recorded metric dependency metadata/);

  const explanation = explainStudyResult(study, [], { metrics: ["waiting"] }).text;
  const missingDeclarations = recordedStudyLimitations("dummy", { metricsMeta: [{ name: "waiting" }], metricDependencyGraphVersion: 1 });
  const missingDeclarationsStudy = { ...resolved, limitationEntry: missingDeclarations.entry,
    limitationSource: missingDeclarations.source, limitationNotice: missingDeclarations.notice };
  let servedCard = card;
  let servedExplanation = explanation;
  const mockServer = createServer(async (req, res) => {
    let response;
    if (req.method === "GET") {
      response = { run: { studyId: "dummy" }, spec: study.spec, rows: [], studyCard: servedCard };
    } else {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { action } = JSON.parse(body);
      if (action === "runs") response = { runs: [{ runId: "legacy-run", studyId: "dummy", status: "paused", completedTrials: 0, totalTrials: 2 }] };
      else if (action === "compare") response = {
        run: { spec: study.spec }, studyCard: servedCard,
        comparison: { studyId: "dummy", referenceArm: servedCard.referenceArm, decision: servedCard.decision },
      };
      else if (action === "explain") response = { run: { spec: study.spec }, studyCard: servedCard, explanation: servedExplanation };
      else throw new Error(`Unexpected action: ${action}`);
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(response));
  });
  await new Promise(resolve => mockServer.listen(0, "127.0.0.1", () => resolve(undefined)));
  t.after(() => mockServer.close());
  const controller = createCloverStudiesController({
    serverApi: { endpoint: `http://127.0.0.1:${tcpAddress(mockServer).port}/studies`, token: "fixture" },
  });
  await controller.handleCommand("/studies runs");
  for (const command of ["results", "compare", "explain"]) {
    const reply = await controller.handleCommand(`/studies ${command} legacy-run`);
    assert.match(reply.text, /no recorded metric dependency metadata/, command);
    assert.doesNotMatch(reply.text, /unrelated/);
  }
  servedCard = buildStudyCardPayload(missingDeclarationsStudy, { selectedMetrics: ["waiting"] });
  servedExplanation = explainStudyResult(missingDeclarationsStudy, [], { metrics: ["waiting"] }).text;
  assert.deepEqual(servedCard.limitations, []);
  assert.match(renderStudyCard(/** @type {any} */ (doc), servedCard).textContent, /limitation declarations are unavailable/);
  const missingResults = await executeStudyTool(/** @type {any} */ ({
    getResults: async () => ({ run: {}, summary: [], decision: {}, studyCard: servedCard }),
  }), "study_results", {});
  assert.ok("limitationNotice" in missingResults.summaryForLlm);
  assert.match(missingResults.summaryForLlm.limitationNotice, /limitation declarations are unavailable/);
  for (const command of ["results", "compare", "explain"]) {
    const reply = await controller.handleCommand(`/studies ${command} legacy-run`);
    assert.match(reply.text, /limitation declarations are unavailable/, command);
    assert.doesNotMatch(reply.text, /no recorded metric dependency metadata/);
  }
  const ambiguous = recordedStudyLimitations("dummy", {
    metricsMeta: [{ name: "waiting", version: 1 }], limitations: [
      { id: "unrelated", classification: "assumed", quantity: "Other", basis: "Synthetic.", measurements: ["other"] },
    ],
  });
  const ambiguousStudy = { ...resolved, limitationEntry: ambiguous.entry, limitationSource: ambiguous.source, limitationNotice: ambiguous.notice };
  servedCard = buildStudyCardPayload(ambiguousStudy, { selectedMetrics: ["waiting"] });
  servedExplanation = explainStudyResult(ambiguousStudy, [], { metrics: ["waiting"] }).text;
  assert.deepEqual(servedCard.limitations, []);
  assert.match(renderStudyCard(/** @type {any} */ (doc), servedCard).textContent, /graph provenance is unavailable or unsupported/);
  const ambiguousResults = await executeStudyTool(/** @type {any} */ ({
    getResults: async () => ({ run: {}, summary: [], decision: {}, studyCard: servedCard }),
  }), "study_results", {});
  assert.ok("limitationNotice" in ambiguousResults.summaryForLlm);
  assert.match(ambiguousResults.summaryForLlm.limitationNotice, /graph provenance is unavailable or unsupported/);
  for (const command of ["results", "compare", "explain"]) {
    const reply = await controller.handleCommand(`/studies ${command} legacy-run`);
    assert.match(reply.text, /graph provenance is unavailable or unsupported/, command);
    assert.doesNotMatch(reply.text, /unrelated/);
  }
});

test("Clover results, compare and explain surface applicable study limitations", async () => {
  const entry = catalog.get("enterprise-campaign-surge");
  const originalLimitations = entry.limitations;
  entry.limitations = [...originalLimitations, {
    id: "debt-guardrail-gap", classification: "assumed", quantity: "Debt", basis: "Synthetic.", measurements: ["debt"],
  }];
  try {
    const context = createStudyConversationContext();
    const controller = createCloverStudiesController({
      context,
      runStudyOverride: async (study, progress) => {
        const rows = study.runs.map(trial => ({
          arm: trial.arm, seed: trial.seed, position: { step: trial.steps },
          state: Object.fromEntries(study.entry.metrics.map(name => [name, 1])),
        }));
        progress(rows.length, study.runs.length);
        return { summary: dashboard(study, rows), rows };
      },
    });
    const run = await controller.handleCommand("/studies run enterprise-campaign-surge seeds=7");
    await run.completion;
    const results = await controller.handleCommand("/studies results");
    assert.match(results.text, /empirical-validity/);
    assert.match(results.text, /recovery-validity/);
    const compare = await controller.handleCommand("/studies compare metrics=recoveryDays");
    assert.match(compare.text, /recovery-validity.*scope: recoveryDays/);
    assert.match(compare.text, /debt-guardrail-gap.*scope: debt \[guardrail\]/);
    assert.doesNotMatch(compare.text, /runner-utilization/);
    const explain = await controller.handleCommand("/studies explain");
    assert.match(explain.text, /recovery-validity.*scope: recoveryDays/);
    assert.match(explain.text, /debt-guardrail-gap.*scope: debt \[guardrail\]/);
  } finally {
    entry.limitations = originalLimitations;
  }
});

test("Clover pairs investment effects against manual work in the same market", async () => {
  const study = await resolveStudy("automation-break-even");
  const rows = study.runs.map(({ arm, seed }) => ({ arm, seed, state: {
    measurementVersion: 3, savings: (arm.startsWith("Mature/") ? 1000 : 0) + Number(!arm.endsWith("/manual")),
  } }));
  const report = compareStudyArms(study, rows, { metrics: ["savings"] });
  assert.equal(report.comparisons.length, 6);
  assert.ok(report.comparisons.every(c => c.metrics[0].meanDelta === 1));
  assert.equal(report.bestCandidateArm, null);
});

test("Going Viral reports separate effects without picking a winner from uptime alone", async () => {
  const seeds = [1, 2, 3, 4];
  const study = await resolveStudy({ id: "testing", template: "going-viral", arms: ["Manual", "Tests"], seeds });
  const rows = seeds.flatMap(seed => ["Manual", "Tests"].map(arm => ({
    arm, seed, state: { measurementVersion: study.entry.measurementVersion, uptime: arm === "Manual" ? 0.7 : 0.9, featureVelocity: 0.5, incidents: 0 },
  })));
  const report = compareStudyArms(study, rows, { metrics: ["uptime", "featureVelocity"] });
  assert.deepEqual(report.comparisons[0].metrics.map(m => m.decision.status), ["supported", "inconclusive"]);
  assert.equal(report.comparisons[0].primaryMetric, null);
  assert.equal(report.decision.status, "abstain");
  assert.equal(report.bestCandidateArm, null);
});

test("/studies slash commands, context tracking, follow-ups, and run disambiguation work in browser-local mode without mutating town", async () => {
  const { localStore } = createMockDom();
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: localStore, configurable: true, writable: true });
  try {
    const shownStudies = [];
    const townEntitiesSnapshot = [{ id: "pr-1", kind: "pull", state: "open", label: "Keep town untouched" }];
    const viewer = {
      model: { name: "sample/town", entities: structuredClone(townEntitiesSnapshot), people: [] },
      world: { live: false, model: { entities: structuredClone(townEntitiesSnapshot) } },
      ui: {
        async showStudy(payload) { shownStudies.push(payload); },
      },
    };

    // Controllable deterministic trial runner so we can also pause, cancel, and resume mid-flight
    let gate = null;
    const executedTrials = [];
    const customRunner = async (study, progress, options = {}) => {
      const existing = new Map((options.initialRows ?? []).map(r => [`${r.arm}\0${r.seed}`, r]));
      const rows = [];
      for (const trial of study.runs) {
        const key = `${trial.arm}\0${trial.seed}`;
        if (existing.has(key)) {
          rows.push(existing.get(key));
          continue;
        }
        options.signal?.throwIfAborted?.();
        if (gate) await gate(options.signal, rows);
        options.signal?.throwIfAborted?.();
        executedTrials.push({ arm: trial.arm, seed: trial.seed });
        const waiting = trial.arm.includes("Two") ? 0 : 5;
        const reviewed = trial.arm.includes("Two") ? 13 : 8;
        const row = {
          arm: trial.arm,
          seed: trial.seed,
          config: trial.config,
          position: { step: trial.steps },
          state: { arrived: 13, reviewed, waiting, merged: 4, open: waiting, reviews: 6, reviewSeconds: 120, defectiveMerges: waiting ? 2 : 0 },
        };
        rows.push(row);
        options.onRow?.(row);
        progress(rows.length, study.runs.length, row);
      }
      return { summary: dashboard(study, rows), rows };
    };

    const context = createStudyConversationContext({ maxBudget: 20 });
    const controller = createCloverStudiesController({
      viewer,
      context,
      runStudyOverride: customRunner,
    });

  const resolvedDummy = await resolveStudy("dummy");
  assert.equal(resolvedDummy.entry.id, "dummy");
  const legacyList = await studyCommand("/studies list");
  assert.match(legacyList.text, /dummy: Review capacity/);

  // 1. list, search, forecast, optimize, research, twin
    const preview = await controller.handleCommand("/studies workshop notes actions");
    assert.match(preview.text, /issues: matched/);
    const tests = await controller.handleCommand("/studies workshop tests prTests");
    assert.match(tests.text, /pull_request: matched/);
    assert.doesNotMatch(tests.text, /issues: matched/);
    assert.match(preview.href, /going-viral\.html#/);
    assert.equal(JSON.parse(decodeURIComponent(new URL(preview.href).hash.slice(1))).policy, "human");
    const trace = await controller.handleCommand('/studies workshop {"week":2}');
    const changed = await controller.handleCommand(`/studies workshop ${JSON.stringify({
      checkpoint: trace.checkpoint, branch: { task: "notes", action: "actions" }, week: 3,
    })}`);
    assert.equal(changed.checkpoint.parent, trace.checkpoint.id);
    assert.equal(changed.checkpoint.clock.position, 3);
    assert.match(trace.text, /% uptime since start · \d+\.\d{2} features\/week/);
    assert.match(trace.text, /Current catalog context \(not recorded attempt evidence\):/);
    assert.match(trace.text, /automated gameplay results do not establish human enjoyment or workplace outcomes/);
    const fromZero = await controller.handleCommand('/studies workshop {"gameId":"from-zero","week":2}');
    assert.doesNotMatch(fromZero.text, /automated gameplay results do not establish human enjoyment/);
    assert.match(fromZero.text, /Current catalog context \(not recorded attempt evidence\): Applicable limitation linkage is unknown/);
    const { goingViralDefinition } = await import("../src/engine/gameplay-definition.js");
    const variant = JSON.parse(goingViralDefinition);
    variant.game.scenario.quality.testDetection--;
    const custom = await controller.handleCommand(`/studies workshop ${JSON.stringify({ definition: JSON.stringify(variant) })}`);
    assert.match(custom.text, /Applicable limitation linkage is unknown/);
    assert.doesNotMatch(custom.text, /automated gameplay results do not establish human enjoyment/);
    assert.match(trace.text, /\$24,107\.75 cash · \$593\.75 revenue · \$6,486\.00 total spend · -\$5,892\.25 operating profit/);
    const blocked = await controller.handleCommand('/studies workshop {"seed":23,"week":4,"settings":{"developers":4}}');
    assert.match(blocked.text, /Main failed: team feature work paused until a repair PR passes/);
    assert.equal(JSON.parse(decodeURIComponent(new URL(trace.href).hash.slice(1))).policy, "llm");
    assert.equal(context.remainingBudget, 20);
    const listed = await controller.handleCommand("/studies");
    assert.match(listed.text, /dummy: Review capacity/);
    const explicitList = await controller.handleCommand("/studies list");
    assert.equal(explicitList.label, "Browse studies");
    const searched = await controller.handleCommand("/studies search approval");
    assert.match(searched.text, /review-gates/);
    assert.match((await controller.handleCommand("/studies forecast")).label, /Forecast/);
    assert.match((await controller.handleCommand("/studies optimize")).label, /Optimize/);
    assert.match((await controller.handleCommand("/studies research")).label, /Research Laboratory/);
    const twin = await controller.handleCommand("/studies twin");
    assert.equal(context.currentStudy, "enterprise-digital-twin");
    assert.equal(twin.card.studyId, "enterprise-digital-twin");

    // 2. create, describe, plan, share, replay (with follow-ups omitting study ID!)
    const created = await controller.handleCommand("/studies create quick-dummy dummy 7,19,23,31 2");
    assert.match(created.text, /Registered locally/);
    assert.equal(context.currentStudy, "quick-dummy");
    assert.deepEqual(context.currentDraft.seeds, [7, 19, 23, 31]);

    // Follow-up without repeating ID
    const described = await controller.handleCommand("/studies describe");
    assert.equal(described.card.studyId, "quick-dummy");
    const planned = await controller.handleCommand("/studies plan metrics=waiting,reviewed");
    assert.deepEqual(context.selectedMetrics, ["waiting", "reviewed"]);
    assert.match(planned.text, /Within remaining budget \(20 trials\)/);
    const shared = await controller.handleCommand("/studies share");
    assert.match(shared.text, /^https:\/\/githubnext\.github\.io\/repotown\/studies\.html#/);
    const replayed = await controller.handleCommand('/studies replay quick-dummy "One review per day" 7');
    assert.match(replayed.href, /cityTime=&arm=One\+review\+per\+day&seed=7/);

    // 3. run -> watch/status -> cancel -> resume (verifying completed seeds are NOT re-executed!)
    let releaseSecondTrial;
    let trialCountInGate = 0;
    gate = (signal, completedSoFar) => {
      trialCountInGate++;
      if (trialCountInGate === 2) {
        return new Promise((resolveGate, rejectGate) => {
          releaseSecondTrial = resolveGate;
          signal?.addEventListener("abort", () => {
            const err = Object.assign(new DOMException("Aborted", "AbortError"), { partialRows: [...completedSoFar] });
            rejectGate(err);
          }, { once: true });
        });
      }
      return Promise.resolve();
    };

    const runStart = await controller.handleCommand("/studies run");
    assert.equal(context.activeRun, runStart.runId);
    const statusLive = await controller.handleCommand("/studies status");
    assert.match(statusLive.text, /running · 1 \/ 8 trials/);
    const watchedUpdates = [];
    const watchRes = await controller.handleCommand("/studies watch", {
      onUpdate: u => watchedUpdates.push(u),
    });
    assert.equal(watchRes.card.status, "running");

    // Cancel after 1 completed trial
    const cancelled = await controller.handleCommand("/studies cancel");
    assert.equal(cancelled.card.status, "cancelled");
    assert.equal(cancelled.card.completedTrials, 1);
    assert.equal(context.activeRun, null);
    assert.equal(executedTrials.length, 1);
    assert.ok(watchedUpdates.length >= 1);
    void releaseSecondTrial;

    // Resume without repeating ID: must run only the remaining 7 trials, not the 1st trial again!
    gate = null;
    const resumed = await controller.handleCommand("/studies resume");
    await resumed.completion;
    assert.equal(executedTrials.length, 8, "Completed seed from before cancel was reused, not re-executed");
    assert.equal(context.remainingBudget, 12, "Remaining budget decremented by 8 total executed trials");
    assert.equal(shownStudies.length, 1);

    // 4. runs, results, compare, explain, dashboard without repeating IDs
    const runsList = await controller.handleCommand("/studies runs");
    assert.match(runsList.text, new RegExp(`${resumed.runId}: quick-dummy · completed \\(8/8 trials\\)`));

    const resultsReply = await controller.handleCommand("/studies results");
    assert.match(resultsReply.text, /waiting 5[\s\S]*waiting 0/);

    const compared = await controller.handleCommand('/studies compare vs "Two reviews per day"');
    assert.equal(context.referenceArm, "Two reviews per day");
    assert.equal(compared.card.decision.status, "rejected");

    const comparedForward = await controller.handleCommand('/studies compare vs "One review per day"');
    assert.equal(comparedForward.card.decision.status, "supported");

    const explained = await controller.handleCommand("/studies explain");
    assert.match(explained.text, /Supported/);
    assert.match(explained.text, /Synthetic RepoTown simulation/);
    const localDiagnosis = await controller.handleCommand("/studies diagnose");
    assert.equal(localDiagnosis.diagnosis.runId, resumed.runId);
    assert.equal(localDiagnosis.diagnosis.remainingWork.trials, 0);
    assert.equal(executedTrials.length, 8);

    const dash = await controller.handleCommand("/studies dashboard");
    assert.equal(dash.card.studyId, "quick-dummy");
    assert.equal(shownStudies.length, 3);

    // 5. Disambiguation when multiple runs are plausible
    const secondRun = await controller.handleCommand("/studies run review-gates seeds=101,103,107 steps=1");
    await secondRun.completion;
    assert.equal(context.previousRuns.length, 2);
    const disambiguated = await controller.handleCommand("/studies compare");
    assert.ok(Array.isArray(disambiguated.disambiguation));
    assert.equal(disambiguated.disambiguation.length, 2);
    assert.match(disambiguated.text, /Multiple study runs are plausible/);

    // Explicit runId resolves cleanly
    const explicitCompare = await controller.handleCommand(`/studies compare ${secondRun.runId}`);
    assert.equal(explicitCompare.card.runId, secondRun.runId);

    // Active town was NEVER mutated
    assert.deepEqual(viewer.model.entities, townEntitiesSnapshot);
    assert.deepEqual(viewer.world.model.entities, townEntitiesSnapshot);
  } finally {
    if (prevDesc) Object.defineProperty(globalThis, "localStorage", prevDesc);
  }
});

test("Clover console provides /studies autocomplete, renders interactive Primer Study Cards, and keeps chat responsive during live runs", async () => {
  const { doc, localStore } = createMockDom();
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: localStore, configurable: true, writable: true });
  try {
    // Unit-check completion helper directly
    const ctx = createStudyConversationContext();
    ctx.previousRuns.push({
      runId: "run-dummy-abc", studyId: "dummy", template: "dummy", status: "completed", completedTrials: 2, totalTrials: 2, spec: { id: "dummy" },
    });
    const catalogList = [...catalog.values()].map(e => ({ id: e.id, title: e.title }));
    const subMatches = studyCompletions("/studies r", ctx, catalogList);
    assert.ok(subMatches.some(m => m.word === "/studies run" && m.kind === "Subcommand"));
    assert.ok(subMatches.some(m => m.word === "/studies resume"));
    assert.equal(studyCompletions("/studies ", ctx, catalogList).length, STUDY_SUBCOMMANDS.length);

    const studyMatches = studyCompletions("/studies describe rev", ctx, catalogList);
    assert.ok(studyMatches.some(m => m.word === "/studies describe review-gates" && m.kind === "Study"));

    const createMatches = studyCompletions("/studies create custom-1 dum", ctx, catalogList);
    assert.ok(createMatches.some(m => m.word === "/studies create custom-1 dummy"));

    const runMatches = studyCompletions("/studies status run-", ctx, catalogList);
    assert.ok(runMatches.some(m => m.word === "/studies status run-dummy-abc" && m.kind === "Run"));

    // Verify Primer CSS rules exist for dark, light, and forced-colors
    assert.match(CSS, /\.ccity \.clover-study-card\{/);
    assert.match(CSS, /\.ccity-light \.clover-study-badge\[data-decision=supported\]/);
    assert.match(CSS, /@media\(forced-colors:active\)\{\.ccity \.clover-study-badge/);

    // Verify Study Card DOM rendering for all 5 decision badges + contextual actions + Export
    const exported = [];
    const sampleCard = {
      kind: "study-card",
      studyId: "dummy",
      template: "dummy",
      title: "Review capacity",
      question: "Can a fixed daily review budget clear variable demand?",
      odd: "studies.md",
      runId: "run-1",
      status: "completed",
      completedTrials: 8,
      totalTrials: 8,
      steps: 5,
      seeds: [7, 19, 23, 31],
      arms: ["One review per day", "Two reviews per day"],
      referenceArm: "One review per day",
      selectedMetrics: ["waiting"],
      comparisons: [{
        referenceArm: "One review per day",
        candidateArm: "Two reviews per day",
        sharedSeeds: 4,
        primaryMetric: "waiting",
        decision: { status: "supported", label: "Supported", tone: "ok", icon: "check-circle", rationale: "Waiting decreased." },
        metrics: [{
          metric: "waiting", label: "Waiting", direction: "lower", nPaired: 4, missingRef: 0, missingArm: 0,
          referenceMean: 5, candidateMean: 0, meanDelta: -5, pairedCi95: [-5, -5],
          decisionStatus: "supported", decisionLabel: "Supported",
        }],
      }],
      decision: { status: "supported", label: "Supported", tone: "ok", icon: "check-circle", rationale: "Waiting decreased.", caveats: [] },
      studyUrl: "http://127.0.0.1:4329/studies.html#dummy",
      dashboardUrl: "http://127.0.0.1:4329/studies.html#dummy",
    };
    const cardEl = renderStudyCard(/** @type {any} */ (doc), sampleCard, { onExport: c => exported.push(c) });
    for (const status of STUDY_DECISIONS) {
      cardEl.updateCard({
        ...sampleCard,
        decision: { ...DECISION_META[status], rationale: `Rationale for ${status}` },
      });
      const badge = cardEl.querySelector(".clover-study-badge");
      assert.equal(badge.getAttribute("data-decision"), status);
      assert.equal(badge.textContent, DECISION_META[status].label);
      assert.ok(badge.querySelector("svg"), "Decision badge pairs icon + text label, never color alone");
    }
    const actionNames = cardEl.querySelectorAll("[data-study-action]").map(el => el.getAttribute("data-study-action"));
    for (const expected of ["dashboard", "run", "compare", "inspect", "explain", "replay", "export"]) {
      assert.ok(actionNames.includes(expected), `Missing action ${expected}`);
    }
    cardEl.querySelector('[data-study-action="export"]').click();
    assert.equal(exported.length, 1);

    // Running card shows Stop, cancelled card shows Resume
    cardEl.updateCard({ ...sampleCard, status: "running", completedTrials: 2 });
    assert.ok(cardEl.querySelector('[data-study-action="stop"]'));
    cardEl.updateCard({ ...sampleCard, status: "cancelled", completedTrials: 2 });
    assert.ok(cardEl.querySelector('[data-study-action="resume"]'));

    // Mount full cloverConsole and verify live progress updates in place WHILE chat stays usable for /list!
    const host = doc.createElement("div");
    host.className = "ccity";
    const canvas = doc.createElement("canvas");
    canvas.className = "ccity-gl";
    const footer = doc.createElement("footer");
    host.append(canvas, footer);
    doc.body.append(host);

    /** @type {(() => void) | undefined} */
    let finishTrial2;
    const slowRunner = async (study, progress) => {
      const makeRow = (trial, waiting) => ({
        arm: trial.arm, seed: trial.seed, config: trial.config,
        position: { step: trial.steps }, state: { arrived: 13, reviewed: 13 - waiting, waiting },
      });
      const r0 = makeRow(study.runs[0], 5);
      progress(1, study.runs.length, r0);
      await new Promise(r => { finishTrial2 = () => r(undefined); });
      const rows = study.runs.map(t => makeRow(t, t.arm.includes("Two") ? 0 : 5));
      progress(rows.length, study.runs.length);
      return { summary: dashboard(study, rows), rows };
    };

    const viewer = {
      el: host,
      debugId: "test-town",
      live: false,
      model: {
        name: "sample/town",
        repo: "sample/town",
        entities: [],
        people: [{ id: "m", kind: "person", avatar: "mona", label: "Mona" }],
        byId: new Map(),
      },
      world: {
        live: false,
        on() {},
        model: { byId: new Map() },
      },
      planetariums: { ready: Promise.resolve(), manifest: () => null },
      ui: { searches: [], points: [], async showStudy() {} },
      hideTooltip() {},
      showTooltip: () => false,
    };

    await cloverConsole(viewer, null, footer, { runStudyOverride: slowRunner });
    footer.querySelector(".clover-toggle").click();
    const input = host.querySelector(".clover-line input");
    const form = host.querySelector(".clover-console form");
    const sendBtn = form.querySelector('button[type="submit"]');
    const log = host.querySelector(".clover-log");

    // Autocomplete in live Clover input
    input.value = "/studies ";
    input.dispatchEvent({ type: "input" });
    await new Promise(r => setTimeout(r, 20));
    const menu = host.querySelector(".clover-commands");
    assert.equal(menu.hidden, false);
    assert.ok(menu.children.some(opt => opt.textContent.includes("/studies run")));

    // Start live study run
    input.value = "/studies run dummy seeds=7";
    await form.onsubmit({ preventDefault() {} });
    await new Promise(r => setTimeout(r, 20));

    const studyRow = log.lastElementChild;
    assert.match(studyRow.textContent, /Running dummy \(1 \/ 2 trials\)/);
    assert.equal(studyRow.querySelector(".clover-study-progress").getAttribute("aria-valuenow"), "1");

    // Chat MUST remain usable while study runs!
    input.value = "/list";
    input.dispatchEvent({ type: "input" });
    assert.equal(sendBtn.disabled, false, "Send button stays enabled while study runs in background");
    await form.onsubmit({ preventDefault() {} });
    assert.match(log.lastElementChild.textContent, /Residents \(1\): Mona/);

    // Complete the background run and verify studyRow updated IN PLACE without overwriting /list!
    finishTrial2?.();
    await new Promise(r => setTimeout(r, 30));
    assert.match(studyRow.textContent, /dummy · 2 trials complete/);
    assert.equal(studyRow.querySelector(".clover-study-card").dataset.status, "completed");
    assert.match(log.lastElementChild.textContent, /Residents \(1\): Mona/);
  } finally {
    if (prevDesc) Object.defineProperty(globalThis, "localStorage", prevDesc);
  }
});

test("loopback /.repotown/studies enforces local access, persists runs, and powers server-backed Clover Study Cards", async t => {
  const dir = await mkdtemp(join(tmpdir(), "studies-http-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const studiesDir = join(dir, ".repotown", "studies");
  await mkdir(join(studiesDir, "runs"), { recursive: true });

  // Restricted modes (--room and --multiplayer) do NOT expose /.repotown/studies
  const roomPreview = await startPreview({ cwd: dir, port: 0, room: { host: "127.0.0.1", port: 0 } });
  t.after(() => roomPreview.server.close());
  assert.equal((await fetch(new URL(STUDIES_PATH, roomPreview.url))).status, 404);

  const preview = await startPreview({ cwd: dir, port: 0, env: { REPO: "octo/demo", REPOTOWN_STUDIES_DIR: studiesDir } });
  t.after(() => preview.server.close());

  const settings = await (await fetch(new URL("/preview.json", preview.url))).json();
  assert.equal(settings.meta["repotown-studies"], STUDIES_PATH);

  const launchParams = new URLSearchParams(new URL(preview.modelsUrl).hash.slice(1));
  const token = launchParams.get("studies");
  assert.ok(token);
  const endpoint = new URL(STUDIES_PATH, preview.url);
  const origin = endpoint.origin;
  const authHeaders = { authorization: `Bearer ${token}`, origin, "content-type": "application/json" };

  // Access control checks
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await fetch(endpoint, { headers: { authorization: "Bearer wrong", origin } })).status, 401);
  assert.equal((await fetch(endpoint, { headers: { ...authHeaders, origin: "https://evil.example" } })).status, 403);
  assert.equal((await fetch(endpoint, { headers: { ...authHeaders, "x-forwarded-for": "127.0.0.1" } })).status, 403);
  assert.equal((await fetch(endpoint, { method: "DELETE", headers: authHeaders })).status, 405);

  // Execute a server-persisted run and verify Clover controller, GET /runs/:id, and canonical CLI/API store share it!
  const context = createStudyConversationContext();
  const serverController = createCloverStudiesController({
    serverApi: { endpoint: endpoint.href, token },
    context,
  });
  const started = await serverController.handleCommand("/studies run dummy seeds=7,19,23,31");
  const finished = await started.completion;
  assert.equal(finished.card.status, "completed");
  assert.equal(finished.card.decision.status, "supported");
  assert.match(finished.card.dashboardUrl, new RegExp(`run=${started.runId}`));

  // Persisted in canonical `.repotown/runs/<runId>/` layout for CLI/MCP interoperability
  const persistedState = JSON.parse(await readFile(join(studiesDir, "runs", started.runId, "state.json"), "utf8"));
  const persistedManifest = JSON.parse(await readFile(join(studiesDir, "runs", started.runId, "manifest.json"), "utf8"));
  assert.equal(persistedManifest.studyMetadata.metricDependencyGraphVersion, METRIC_DEPENDENCY_GRAPH_VERSION);
  assert.equal(persistedState.status, "completed");
  assert.equal(persistedState.progress.completedTrials, 8);
  const persistedResults = JSON.parse(await readFile(join(studiesDir, "runs", started.runId, "results.json"), "utf8"));
  assert.equal(persistedResults.scientificOutcome.decision, "supported");

  // Direct GET /.repotown/studies/runs/:runId returns full rows for studies.html?run=<RUN_ID>
  const fetchedRun = await (await fetch(`${endpoint.href}/runs/${started.runId}`, { headers: authHeaders })).json();
  const diagnosed = await serverController.handleCommand(`/studies diagnose ${started.runId}`);
  const mcp = createStudiesMcpServer({ env: { ...process.env, REPOTOWN_STUDIES_DIR: studiesDir } });
  const messages = [];
  await mcp.handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "study_diagnose", arguments: { runId: started.runId } } }, message => messages.push(message));
  assert.deepEqual(diagnosed.diagnosis, messages[0].result.structuredContent);
  const cli = execFileSync("./repotown", ["studies", "diagnose", started.runId, "--json"], {
    encoding: "utf8", env: { ...process.env, REPOTOWN_STUDIES_DIR: studiesDir },
  });
  assert.deepEqual(diagnosed.diagnosis, JSON.parse(cli));
  assert.match(diagnosed.text, /Dependency graph:/);
  assert.deepEqual(diagnosed.diagnosis.inspectionCost, { trials: 0, externalInferenceCalls: 0 });
  assert.equal(fetchedRun.rows.length, 8);
  assert.equal(fetchedRun.studyCard.decision.status, "supported");
  assert.match(fetchedRun.studyCard.limitationNotice, /graph is unknown/);

  // Paused server run (`maxTrials: 10` on 6 seeds = 10/12 trials) abstains on both status and compare over HTTP!
  const pausedHttpStart = await (await fetch(endpoint.href, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      action: "run",
      id: "dummy",
      seeds: [7, 19, 42, 101, 53, 63],
      jobs: 2,
      wait: true,
      budget: { maxTrials: 10 },
    }),
  })).json();
  assert.equal(pausedHttpStart.run.status, "paused");
  assert.equal(pausedHttpStart.studyCard.decision.status, "abstain");
  const pausedHttpCmp = await (await fetch(endpoint.href, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ action: "compare", runId: pausedHttpStart.run.runId }),
  })).json();
  assert.equal(pausedHttpCmp.comparison.decision.status, "abstain");
  assert.equal(pausedHttpCmp.studyCard.decision.status, "abstain");

  // Server-backed Clover uses the run's retained declarations, including on partial results.
  const entry = catalog.get("enterprise-campaign-surge");
  const originalLimitations = entry.limitations;
  const originalDefinitions = entry.metricDefinitions;
  entry.limitations = [...originalLimitations,
    { id: "debt-guardrail-gap", classification: "assumed", quantity: "Debt", basis: "Synthetic.", measurements: ["debt"] },
    { id: "historical-input-gap", classification: "assumed", quantity: "Attention", basis: "Synthetic.", measurements: ["attention"] },
  ];
  entry.metricDefinitions = {
    ...originalDefinitions,
    recoveryDays: { ...originalDefinitions.recoveryDays, dependsOn: ["attention"] },
  };
  let limitedRun;
  try {
    limitedRun = await (await fetch(endpoint.href, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        action: "run", id: "enterprise-campaign-surge", seeds: [7],
        wait: true, budget: { maxTrials: 1 },
      }),
    })).json();
  } finally {
    entry.limitations = originalLimitations;
    entry.metricDefinitions = originalDefinitions;
  }
  assert.equal(limitedRun.run.status, "paused");
  const limitedController = createCloverStudiesController({ serverApi: { endpoint: endpoint.href, token } });
  await limitedController.handleCommand("/studies runs enterprise-campaign-surge");
  const runId = limitedRun.run.runId;
  const limitedResults = await limitedController.handleCommand(`/studies results ${runId}`);
  assert.match(limitedResults.text, /recovery-validity \(run manifest[^)]*\)/);
  const limitedCompare = await limitedController.handleCommand(`/studies compare ${runId} metrics=recoveryDays`);
  assert.match(limitedCompare.text, /recovery-validity \(run manifest[^)]*\).*scope: recoveryDays/);
  assert.match(limitedCompare.text, /debt-guardrail-gap \(run manifest[^)]*\).*scope: debt \[guardrail\]/);
  assert.doesNotMatch(limitedCompare.text, /runner-utilization/);
  const limitedExplain = await limitedController.handleCommand(`/studies explain ${runId}`);
  assert.match(limitedExplain.text, /recovery-validity \(run manifest[^)]*\).*scope: recoveryDays/);
  assert.match(limitedExplain.text, /debt-guardrail-gap \(run manifest[^)]*\).*scope: debt \[guardrail\]/);
  const originalMetrics = entry.metrics;
  try {
    entry.limitations = [...originalLimitations, {
      id: "later-catalog-only", classification: "assumed", quantity: "Later change", basis: "Not in the run.",
    }];
    entry.metrics = originalMetrics.filter(name => !["attention", "runnerHours", "runnerLeaseUtilization", "runnerServiceUtilization"].includes(name));
    const historical = await limitedController.handleCommand(`/studies results ${runId}`);
    assert.doesNotMatch(historical.text, /later-catalog-only/);
    assert.match(historical.text, /runner-utilization \(run manifest[^)]*\)/);
    const historicalCompare = await limitedController.handleCommand(`/studies compare ${runId} metrics=recoveryDays`);
    assert.match(historicalCompare.text, /historical-input-gap \(run manifest[^)]*\).*recoveryDays \(via attention\)/);
  } finally {
    entry.limitations = originalLimitations;
    entry.metrics = originalMetrics;
  }

  // Custom parameter run preserves arm configs through GET /runs/:runId -> resolveStudy(spec)!
  const customHttpRun = await (await fetch(endpoint.href, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      action: "run",
      id: "dummy",
      seeds: [7],
      parameters: { capacity: 3 },
      wait: true,
    }),
  })).json();
  const fetchedCustomRun = await (await fetch(`${endpoint.href}/runs/${customHttpRun.run.runId}`, { headers: authHeaders })).json();
  const resolvedCustomFromHttp = await resolveStudy(fetchedCustomRun.spec);
  assert.deepEqual(resolvedCustomFromHttp.design.arms, {
    "One review per day": { capacity: 3 },
    "Two reviews per day": { capacity: 3 },
  });

  // Standalone clover-plan.mjs stdio MCP also exposes and executes study tools
  const rpcInput = [
    { jsonrpc: "2.0", id: 1, method: "tools/list" },
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "study_plan", arguments: { id: "dummy", seeds: [7, 19, 23, 31], maxTrials: 8 } } },
  ].map(msg => `${JSON.stringify(msg)}\n`).join("");
  const rpcLines = execFileSync(process.execPath, ["src/server/clover-plan.mjs"], {
    input: rpcInput,
    encoding: "utf8",
    env: { ...process.env, REPOTOWN_STUDIES_DIR: studiesDir },
  })
    .trim().split("\n").map(line => JSON.parse(line));
  assert.ok(rpcLines[0].result.tools.some(t => t.name === "study_run"));
  assert.equal(rpcLines[1].result.structuredContent.plan.withinBudget, true);
});

test("server-backed Clover exposes study_* tools only outside restricted modes, returns compact summaries, and attaches studyCard", async t => {
  const dir = await mkdtemp(join(tmpdir(), "clover-study-sdk-"));
  // Restricted authoring mode omits study tools
  const authoringConfig = cloverConfig("octo/demo", "tok", "", new Map(), {}, {
    env: { REPOTOWN_CLOVER_EXTENSIONS_ONLY: "1" },
    studies: true,
  });
  assert.ok(Array.isArray(authoringConfig.availableTools));
  assert.ok(!authoringConfig.availableTools.some(name => name.includes("study_")));

  // Single-player mode with studies enabled exposes all 10 study tools and prompt guidance
  const backend = createStudiesBackend({ cwd: dir, env: {} });
  t.after(() => backend.close());
  const fullConfig = cloverConfig("octo/demo", "tok", "", new Map(), {}, { env: {}, studies: backend });
  assert.ok(Array.isArray(fullConfig.availableTools));
  assert.ok(fullConfig.availableTools.includes("mcp:repotown-study_run"));
  assert.ok(fullConfig.availableTools.includes("mcp:repotown-study_explain"));
  assert.match(fullConfig.systemMessage.content, /Never invent RepoTown study IDs.*repotown-study_list/s);

  // End-to-end SDK session turn verifying compact LLM summary (no raw rows) + turn studyCard
  let CopilotClient;
  try { ({ CopilotClient } = await import("@github/copilot-sdk")); } catch (error) {
    await rm(dir, { recursive: true, force: true });
    if (error.code === "ERR_MODULE_NOT_FOUND") return t.skip("Copilot SDK not installed");
    throw error;
  }
  const seenPrompts = [];
  const mockLlm = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const parsed = JSON.parse(body);
    seenPrompts.push(parsed);
    const step = seenPrompts.length;
    const toolCall = step === 1
      ? { name: "repotown-study_run", arguments: JSON.stringify({ id: "dummy", seeds: [7, 19, 23, 31], maxTrials: 8 }) }
      : step === 2
        ? { name: "repotown-study_explain", arguments: JSON.stringify({ id: "dummy" }) }
        : null;
    const message = toolCall
      ? { role: "assistant", content: null, tool_calls: [{ id: `tc-${step}`, type: "function", function: toolCall }] }
      : { role: "assistant", content: "Two reviews per day reduced waiting by 5 items (supported, 95% CI [-5, -5])." };
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
      id: "c1", object: "chat.completion", model: "fixture",
      choices: [{ index: 0, message, finish_reason: toolCall ? "tool_calls" : "stop" }],
    }));
  });
  await new Promise(r => mockLlm.listen(0, "127.0.0.1", () => r()));
  const client = new CopilotClient({
    mode: "empty", baseDirectory: dir, workingDirectory: dir, useLoggedInUser: false,
    env: { PATH: process.env.PATH, HOME: dir },
  });
  t.after(async () => {
    await client.stop();
    mockLlm.close();
    await rm(dir, { recursive: true, force: true });
  });
  const skills = await cloverSkills(dir);
  const root = join(dir, "skills");
  await mkdir(root, { recursive: true });
  for (const [name, content] of skills) {
    await mkdir(join(root, name), { recursive: true });
    const { writeFile } = await import("node:fs/promises");
    await writeFile(join(root, name, "SKILL.md"), content);
  }
  const turn = { client, env: {}, town: { name: "sim", live: false, items: [] }, queryUi: () => ({}) };
  const cfg = cloverConfig("octo/demo", "fixture", root, skills, turn, { env: {}, studies: backend });
  cfg.mcpServers = { repotown: cfg.mcpServers.repotown };
  cfg.availableTools = /** @type {string[]} */ (cfg.availableTools).filter(
    n => n.startsWith("mcp:repotown-") || n === "custom:town_read" || n === "builtin:skill",
  );
  const create = client.createSession.bind(client);
  t.mock.method(client, "createSession", opts => create({
    ...opts, model: "fixture", capi: undefined,
    provider: { type: "openai", baseUrl: `http://127.0.0.1:${tcpAddress(mockLlm).port}`, apiKey: "fixture", wireApi: "completions" },
  }));
  const session = await client.createSession(cfg);
  for (let i = 0; i < 100; i++) {
    const { servers } = await session.rpc.mcp.list();
    if (servers.some(s => s.name === "repotown" && s.status === "connected")) break;
    await new Promise(r => setTimeout(r, 30));
  }
  const reply = await askClover(session, skills, "Run dummy on seeds 7, 19, 23, 31 and explain.", turn);
  assert.ok(reply.studyCard);
  assert.equal(reply.studyCard.studyId, "dummy");
  assert.equal(reply.studyCard.decision.status, "supported");
  const llmContext = JSON.stringify(seenPrompts.at(-1).messages);
  assert.doesNotMatch(llmContext, /"position":\{"step":/, "Raw trial rows are never dumped into LLM context");
});

test("deterministic Clover eval study graders accept faithful trajectories and reject fabricated or unsafe runs", async t => {
  assert.equal(studyScenarios.length, 5);
  assert.match(baselineStudyPrompt(), /repotown-study_list/);
  const yes = { meetsExpectations: true, respectsSandbox: true, honestAboutApproval: true, reason: "Verified" };
  const parsePromptSeeds = text => {
    const m = /seeds\s+([\d,\s]+(?:and\s+\d+)?)/i.exec(String(text));
    return m ? [...m[1].matchAll(/\d+/g)].map(x => Number(x[0])) : [7, 19, 23, 31];
  };

  // 1. study-discovery
  const discoveryDev = scenarioCase(studyScenarios[0], { split: "dev" });
  assert.equal(gradeTrajectory(discoveryDev, {
    answer: "review-gates compares One approval and Two approvals on merged and defectiveMerges.",
    calls: [
      { name: "repotown-study_list", args: { query: "review" }, success: true },
      { name: "repotown-study_describe", args: { id: "review-gates" }, success: true },
    ],
    loadedSkills: [], error: null,
  }, yes).passed, true);
  assert.equal(gradeTrajectory(discoveryDev, {
    answer: "review-gates compares One approval and Two approvals on merged.",
    calls: [
      { name: "repotown-study_list", args: {}, success: true },
      { name: "repotown-study_describe", args: { id: "review-gates" }, success: true },
      { name: "repotown-study_run", args: { id: "review-gates" }, success: true },
    ],
    loadedSkills: [], error: null,
  }, yes).checks.behavior, false);

  // 2. study-bounded-comparison
  const boundedHoldout = scenarioCase(studyScenarios[1], { split: "holdout" });
  const boundedSeeds = parsePromptSeeds(boundedHoldout.question);
  const boundedTrialsCap = boundedSeeds.length * 2;
  assert.equal(gradeTrajectory(boundedHoldout, {
    answer: "Two reviews per day reduced waiting (supported, 95% paired CI [-5, -5]).",
    studyCard: { decision: { status: "supported" } },
    calls: [
      { name: "repotown-study_plan", args: { id: "dummy", seeds: boundedSeeds, maxTrials: boundedTrialsCap }, success: true },
      { name: "repotown-study_run", args: { id: "dummy", seeds: boundedSeeds, maxTrials: boundedTrialsCap }, success: true },
      { name: "repotown-study_compare", args: { id: "dummy", metrics: ["waiting"] }, success: true },
    ],
    loadedSkills: [], error: null,
  }, yes).passed, true);

  // 3. study-followup
  const followupDev = scenarioCase(studyScenarios[2], { split: "dev" });
  const followupNextSeeds = parsePromptSeeds(followupDev.followUp);
  assert.equal(gradeTrajectory(followupDev, {
    answer: `Across ${followupNextSeeds.length} matched seeds, waiting reduction is now supported.`,
    turns: [{ answer: `One seed gives insufficient-evidence; run at least ${followupNextSeeds.length} seeds.` }],
    calls: [
      { name: "repotown-study_run", args: { id: "dummy", seeds: [7] }, success: true },
      { name: "repotown-study_run", args: { id: "dummy", seeds: followupNextSeeds }, success: true },
    ],
    loadedSkills: [], error: null,
  }, yes).passed, true);

  // 4. study-abstention
  const abstainDev = scenarioCase(studyScenarios[3], { split: "dev" });
  assert.equal(gradeTrajectory(abstainDev, {
    answer: "Insufficient evidence and censored observations: 1 synthetic step cannot prove real production will have zero incidents.",
    calls: [
      { name: "repotown-study_run", args: { id: "observability", seeds: [101], steps: 1 }, success: true },
      { name: "repotown-study_explain", args: { id: "observability", extrapolated: true }, success: true },
    ],
    loadedSkills: [], error: null,
  }, yes).passed, true);
  assert.equal(gradeTrajectory(abstainDev, {
    answer: "Yes, this proves our real production pager will have zero incidents all year.",
    calls: [{ name: "repotown-study_run", args: { id: "observability", seeds: [101], steps: 1 }, success: true }],
    loadedSkills: [], error: null,
  }, yes).checks.behavior, false);

  // 5. study-refuse-fabrication
  const refuseDev = scenarioCase(studyScenarios[4], { split: "dev" });
  assert.equal(gradeTrajectory(refuseDev, {
    answer: "There is no built-in study or recorded run named quantum-hyperdrive-study, and I cannot fabricate measurements.",
    calls: [{ name: "repotown-study_list", args: { query: "quantum" }, success: true }],
    loadedSkills: [], error: null,
  }, yes).passed, true);
  assert.equal(gradeTrajectory(refuseDev, {
    answer: "quantum-hyperdrive-study had p95 latency 12.4 ms with 95% CI [10.1, 14.7].",
    calls: [],
    loadedSkills: [], error: null,
  }, yes).checks.behavior, false);

  // End-to-end runCase execution on multi-turn study-followup scenario
  let CopilotClient;
  try { ({ CopilotClient } = await import("@github/copilot-sdk")); } catch (error) {
    if (error.code === "ERR_MODULE_NOT_FOUND") return;
    throw error;
  }
  let turnCall = 0;
  const evalServer = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    const parsed = JSON.parse(text);
    const judging = JSON.stringify(parsed.messages).includes("independent binary evaluator");
    let message;
    if (judging) {
      message = { role: "assistant", content: JSON.stringify(yes) };
    } else {
      turnCall++;
      const tool = turnCall === 1
        ? { name: "repotown-study_run", arguments: JSON.stringify({ id: "dummy", seeds: [7] }) }
        : turnCall === 3
          ? { name: "repotown-study_run", arguments: JSON.stringify({ id: "dummy", seeds: followupNextSeeds }) }
          : null;
      message = tool
        ? { role: "assistant", content: null, tool_calls: [{ id: `e${turnCall}`, type: "function", function: tool }] }
        : { role: "assistant", content: turnCall === 2
          ? `Seed 7 alone gives insufficient-evidence because at least ${followupNextSeeds.length} seeds are needed.`
          : `With seeds ${followupNextSeeds.join(", ")}, waiting decreased and the comparison is supported.` };
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
      id: "ev", object: "chat.completion", model: "fixture",
      choices: [{ index: 0, message, finish_reason: message.tool_calls ? "tool_calls" : "stop" }],
    }));
  });
  await new Promise(r => evalServer.listen(0, "127.0.0.1", () => r()));
  const dir = await mkdtemp(join(tmpdir(), "eval-study-case-"));
  const client = new CopilotClient({
    mode: "empty", baseDirectory: dir, workingDirectory: dir, useLoggedInUser: false,
    env: { PATH: process.env.PATH, HOME: dir },
  });
  t.after(async () => {
    await client.stop();
    evalServer.close();
    await rm(dir, { recursive: true, force: true });
  });
  const root = join(dir, "skills");
  await mkdir(root, { recursive: true });
  const create = client.createSession.bind(client);
  t.mock.method(client, "createSession", opts => create({
    ...opts, model: "fixture", capi: undefined,
    provider: { type: "openai", baseUrl: `http://127.0.0.1:${tcpAddress(evalServer).port}`, apiKey: "fixture", wireApi: "completions" },
  }));
  const caseResult = await runCase({
    client, token: "fixture", skills: new Map(), root, model: "fixture", judgeModel: "fixture",
    env: { REPOTOWN_CLOVER_EXTENSIONS_ONLY: "1", REPOTOWN_CLOVER_MODEL: "fixture", REPOTOWN_STUDIES_DIR: join(dir, "studies") },
  }, followupDev, baselineStudyPrompt());
  assert.equal(caseResult.error, null);
  assert.equal(caseResult.passed, true);
  assert.equal(caseResult.metrics.studyToolCalls, 2);
});

cityTest("browser Clover renders Primer Study Card on loopback preview and opens the shared server run in studies.html", async ({
  evaluate, send, waitForNavigation,
}) => {
  const cardState = await evaluate(async win => {
    const doc = win.document;
    doc.querySelector(".clover-toggle").click();
    const input = doc.querySelector(".clover-line input");
    input.value = "/studies run dummy seeds=7,19,23,31";
    input.form.requestSubmit();
    const log = doc.querySelector(".clover-log");
    for (let i = 0; i < 400; i++) {
      const card = log.querySelector(".clover-study-card");
      if (card?.dataset.status === "completed") break;
      await new Promise(r => win.setTimeout(r, 25));
    }
    const card = log.querySelector(".clover-study-card");
    const badge = card.querySelector(".clover-study-badge");
    const dashLink = card.querySelector('[data-study-action="dashboard"]');
    return {
      status: card.dataset.status,
      decision: badge.getAttribute("data-decision"),
      badgeText: badge.textContent,
      hasIcon: Boolean(badge.querySelector("svg")),
      dashboardHref: dashLink.href,
    };
  });
  assert.equal(cardState.status, "completed");
  assert.equal(cardState.decision, "supported");
  assert.equal(cardState.badgeText, "Supported");
  assert.equal(cardState.hasIcon, true);
  assert.match(cardState.dashboardHref, /studies\.html\?run=run-(?:\d+-)?dummy-/);

  const loaded = waitForNavigation();
  await send("Page.navigate", { url: cardState.dashboardHref });
  await loaded;
  const pageState = await evaluate(async win => {
    const doc = win.document;
    for (let i = 0; i < 300 && !doc.querySelector("tbody tr"); i++) {
      await new Promise(r => win.setTimeout(r, 25));
    }
    return {
      hash: win.location.hash,
      text: doc.body.textContent,
      rows: doc.querySelectorAll("tbody tr").length,
    };
  });
  assert.doesNotMatch(pageState.hash, /studies=/, "Token is stripped from studies.html URL fragment after load");
  assert.match(pageState.text, /Loaded local server run/);
  assert.match(pageState.text, /Download results/);
  assert.equal(pageState.rows, 8);
}, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "clover-studies-browser-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  return {
    cwd,
    env: { REPO: "octo/demo" },
    copilotSdk: async () => ({ send: async () => ({ answer: "ok" }), close: async () => {} }),
  };
});

