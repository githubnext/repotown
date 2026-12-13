import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createAnalytics } from "../engine/ui/analytics.js";

let active = 0;
const MAX_ACTIVE = 4;

if (!isMainThread) {
  try {
    createAnalytics().dispatch({ op: "replaceExtension", ...workerData });
    parentPort.postMessage({ ok: true });
  } catch (error) {
    parentPort.postMessage({ error: error.message });
  }
}

/** Validate dashboard contributions off the server's event loop. */
export async function validateDashboards(extension, dashboards, metrics = []) {
  if (!dashboards.length && !metrics.length) return;
  if (active >= MAX_ACTIVE) throw new Error("Too many concurrent dashboard validations; try again");
  active++;
  let worker;
  try {
    worker = new Worker(new URL(import.meta.url), { workerData: { extension, dashboards, metrics } });
    const result = await new Promise((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
      worker.once("exit", code => reject(new Error(`dashboard validation worker exited before responding (${code})`)));
    });
    if (result.error) throw new TypeError(`dashboard contribution: ${result.error}`);
  } finally {
    try { if (worker) await worker.terminate(); }
    finally { active--; }
  }
}
