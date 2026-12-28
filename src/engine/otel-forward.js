import { otlp } from "./otel.js";

// The collector delivers whole intervals in order, but metrics, traces, logs
// and collector health can each reach a different point in simulation time.
export function forwardOtel(world, key, signals) {
  const controller = new AbortController(), busy = new Set(), cursor = new Map();
  function delta(store, name) {
    const rows = store[name].filter(row => row.at > (cursor.get(name) ?? -1));
    if (rows.length) cursor.set(name, rows.at(-1).at);
    return rows;
  }
  async function send(store, signal) {
    if (busy.has(signal)) return;
    const name = signal === "traces" ? "spans" : signal;
    const rows = delta(store, name);
    const healthHistory = signal === "metrics" ? delta(store, "healthHistory") : [];
    if (!rows.length && !healthHistory.length) return;
    busy.add(signal);
    try {
      const body = otlp({ ...store, [name]: rows, healthHistory }, signal);
      const response = await fetch(`/.repotown/otel/${signal}`, {
        method: "POST", mode: "same-origin", redirect: "error", signal: controller.signal,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      if (!controller.signal.aborted) console.warn(`Simulated OTLP ${signal} batch dropped: ${error.message}`);
    } finally {
      busy.delete(signal);
    }
  }
  const timer = setInterval(() => {
    const store = world.production?.otel;
    if (!store || world.live || world.replay) return;
    for (const signal of signals) void send(store, signal);
  }, 1000);
  return () => { clearInterval(timer); controller.abort(); };
}
