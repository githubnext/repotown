import { fileURLToPath } from "node:url";
import { findChrome, launch, serve } from "../../src/runtime/browser.mjs";
import { random } from "../../src/engine/util.js";
import { actions, QUANTUM, rank, schema } from "../../src/engine/playbooks/decision.js";
import { infer, bound, nearBoundary, quantize } from "../../src/engine/playbooks/inference.js";
import { webgpu } from "../../src/engine/playbooks/webgpu.js";
import { mean } from "./statistics.mjs";

async function browserInference(cases) {
  const chrome = findChrome();
  if (!chrome) throw new Error("WebGPU requires a compatible browser or native adapter");
  const server = await serve(fileURLToPath(new URL("../../src/engine/", import.meta.url)));
  const browser = launch(chrome, []);
  try {
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params = {}) => browser.send(method, params, sessionId);
    await send("Page.enable");
    const loaded = new Promise(resolve => browser.on(e => {
      if (e.sessionId === sessionId && e.method === "Page.loadEventFired") resolve(true);
    }));
    await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/playbooks/inference.js` });
    await loaded;
    const context = await send("Runtime.evaluate", { expression: "globalThis" });
    const { result, exceptionDetails } = await send("Runtime.callFunctionOn", { objectId: context.result.objectId,
      functionDeclaration: "async function(cases) { return (await import('/playbooks/webgpu.js')).webgpu(cases); }",
      arguments: [{ value: cases }], awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description?.split("\n", 1)[0] ?? exceptionDetails.text);
    return result.value;
  } finally {
    await browser.close();
    server.close();
  }
}

function inputs(model, rows, seed) {
  const rng = random(seed), offers = [], vectors = [];
  for (const row of rows.filter(d => d.offers.length > 1).slice(0, 12)) {
    const group = row.offers;
    offers.push({ start: vectors.length, group, source: "mined" });
    vectors.push(...group.map(o => o.features));
  }
  if (!offers.length) throw new Error("No mined alternatives for backend qualification");
  const mined = vectors.length;
  for (let i = 0; i < 32; i++) {
    const action = i % actions.length;
    vectors.push(schema.features.map(({ min, max, nullable }, j) => {
      if (j < actions.length) return Number(j === action);
      if (i === 0 || i === 1) return i ? max : min;
      if (i === 2 && nullable) return null;
      return Math.floor(min + rng() * (Math.min(max, 1000) - min + 1));
    }));
  }
  // Bisect a continuous feature until the model straddles a half-quantum boundary.
  let boundary = false;
  for (let i = actions.length; i < schema.features.length && !boundary; i++) {
    const { min, max } = schema.features[i], base = vectors[0];
    if (base[i] === null || max <= 1) continue;
    let lo = min, hi = Math.min(1000, max);
    const tick = x => quantize(infer(model, base.with(i, x)), bound(model)), first = tick(lo);
    if (first === tick(hi)) continue;
    for (let j = 0; j < 24; j++) {
      const mid = (hi + lo) / 2;
      if (tick(mid) === first) lo = mid;
      else hi = mid;
    }
    const group = offers[0].group.slice(0, 2).map((o, j) => ({ ...o, numerator: j, expectedMinutes100: QUANTUM * 2 }));
    offers.push({ start: vectors.length, group, source: "boundary" });
    vectors.push(base.with(i, lo), base.with(i, hi));
    boundary = true;
  }
  // Also exercise exact and near ties without relying on naturally occurring close offers.
  for (const delta of [0, 1, -1]) {
    const group = offers[0].group.slice(0, 2).map((o, j) => ({ ...o, numerator: delta * j, expectedMinutes100: QUANTUM * 2 }));
    offers.push({ start: vectors.length, group, source: delta ? "near-tie" : "tie" });
    vectors.push(vectors[0], vectors[0]);
  }
  return { vectors, offers, mined, boundary };
}

function disagreement(test, reference, ticks) {
  const bySource = {};
  let ranking = 0, selected = 0;
  for (const { start, group, source = "custom" } of test.offers) {
    const left = rank(group, reference.slice(start)), right = rank(group, ticks.slice(start));
    const counts = bySource[source] ??= { decisions: 0, rankingChanges: 0, arbitrationChanges: 0 };
    counts.decisions++;
    if (left.some((i, j) => i !== right[j])) { ranking++; counts.rankingChanges++; }
    if (left[0] !== right[0]) { selected++; counts.arbitrationChanges++; }
  }
  return { quantizationRate: mean(reference.map((v, i) => Number(v !== ticks[i]))), rankingRate: ranking / test.offers.length,
    arbitrationRate: selected / test.offers.length, bySource };
}

// Raw float32 ticks are reported; gates apply after outputs inside the declared error band are recomputed in float64.
export function equivalence(model, test, cpu, gpu, thresholds) {
  if (gpu.length !== cpu.length || !gpu.every(Number.isFinite)) throw new Error("Incomplete or non-finite GPU output");
  const limit = bound(model), a = cpu.map(x => quantize(x, limit)), raw = gpu.map(x => quantize(x, limit));
  // Only the GPU value decides a fallback, so a GPU runtime can apply the rule without a CPU reference.
  const fallback = gpu.map(x => nearBoundary(x, thresholds.absoluteError));
  const final = disagreement(test, a, raw.map((v, i) => fallback[i] ? a[i] : v));
  const errors = cpu.map((v, i) => Math.abs(v - gpu[i]));
  const relative = cpu.flatMap((x, i) => Math.abs(x) >= .01 ? [errors[i] / Math.abs(x)] : []);
  const maxAbsolute = Math.max(...errors), maxRelative = relative.length ? Math.max(...relative) : null;
  const fallbackRate = test.mined ? mean(fallback.slice(0, test.mined).map(Number)) : null;
  const failures = [];
  if (maxAbsolute > thresholds.absoluteError) failures.push("absolute error");
  if (maxRelative !== null && maxRelative > thresholds.relativeError) failures.push("relative error");
  if (final.quantizationRate > thresholds.quantizationRate) failures.push("quantization disagreement");
  if (final.rankingRate > thresholds.rankingRate) failures.push("ranking disagreement");
  if (final.arbitrationRate) failures.push("arbitration disagreement");
  if (fallbackRate === null || fallbackRate > thresholds.fallbackRate) failures.push("CPU fallback frequency");
  return { count: cpu.length, mined: test.mined, boundary: test.boundary, maxAbsolute, meanAbsolute: mean(errors), maxRelative,
    ...final, raw: disagreement(test, a, raw), fallbacks: fallback.filter(Boolean).length, fallbackRate,
    decisions: test.offers.length, failures, passed: !failures.length };
}

export async function benchmark(models, rows, design, timings = []) {
  const tests = Object.entries(models).map(([name, model]) => {
    const test = inputs(model, rows, design.seeds.search);
    const start = performance.now(), cpu = test.vectors.map(f => infer(model, f));
    timings.push({ name, backend: "cpu-f64", count: cpu.length, durationMs: performance.now() - start });
    return { name, model, test, cpu };
  });
  const cases = tests.map(({ model, test }) => ({ model, vectors: test.vectors, batches: [1, 16, 128] }));
  const records = [];
  try {
    const result = await (globalThis.navigator?.["gpu"] ? webgpu(cases) : browserInference(cases));
    if (result.outputs.length !== cases.length) throw new Error("Missing WebGPU model");
    for (const [i, outputs] of result.outputs.entries()) {
      const { name, model, test, cpu } = tests[i];
      for (const { precision, batch, output, durationMs } of outputs) {
        timings.push({ name, backend: `webgpu-${precision}`, batch, count: cpu.length, durationMs });
        records.push({ name, hidden: model.hidden, precision, batch, ...equivalence(model, test, cpu, output, design.thresholds) });
      }
    }
    const required = records.filter(r => r.precision === "f32" && r.name === "candidate");
    const failures = required.flatMap(r => r.failures.map(reason => `f32 batch ${r.batch}: ${reason}`));
    if (!cases.at(-1).batches.every(batch => required.some(r => r.batch === batch))) failures.push("Incomplete WebGPU evidence");
    const fallbackFrequency = required.length ? Math.max(...required.map(r => r.fallbackRate ?? 1)) : 1;
    return { version: 1, records, adapter: result.adapter, softwareAdapter: result.softwareAdapter, half: result.half, fallbackFrequency,
      failures, passed: !failures.length };
  } catch (error) {
    return { version: 1, records, fallbackFrequency: 1, error: error.message, failures: [error.message], passed: false };
  }
}
