import { createMachine } from "./runtime.js";

// One dedicated MessagePort per subscription isolates stale deliveries after a ref change.
export function createTownByteHost() {
  const runs = new Map();
  function start(run) {
    run.generation++;
    run.paused = false;
    run.failure = null;
    try { run.machine = createMachine(run.source, run.revision); }
    catch (err) {
      if (!(err instanceof SyntaxError)) throw err;
      run.failure = err;
    }
  }
  function send(run, viewer) {
    if (viewer.pending) return;
    const m = run.machine, error = run.failure ?? m.error;
    const state = error ? "Broken" : m.finished ? "Finished" : run.paused ? "Paused" : "Playing";
    const control = run.viewers.values().next().value === viewer;
    const changed = viewer.generation !== run.generation || viewer.frame !== m?.frame;
    const image = changed && m && (!viewer.last || !viewer.last.every((v, i) => v === m.pixels[i]));
    viewer.frame = m?.frame;
    if (!image && viewer.generation === run.generation && viewer.state === state && viewer.control === control &&
        viewer.step === run.step) return;
    Object.assign(viewer, { generation: run.generation, state, control, step: run.step, pending: true });
    const pixels = image ? m.pixels.slice() : null;
    if (image) {
      viewer.last ??= new Uint8Array(pixels.length);
      viewer.last.set(pixels);
    }
    viewer.port.postMessage({ generation: run.generation, seq: ++viewer.seq, revision: run.revision,
      state, control, frame: viewer.frame, pixels, debug: state === "Paused" ? m.inspect() : null,
      error: error && { ...error, message: error.message } }, pixels ? [pixels.buffer] : []);
  }
  function publish(run) {
    for (const viewer of run.viewers) send(run, viewer);
  }
  function subscribe({ repo, revision, source }, port) {
    const key = JSON.stringify([repo, revision, source]);
    let run = runs.get(key);
    if (!run) {
      run = { revision, source, generation: 0, step: 0, viewers: new Set() };
      start(run);
      runs.set(key, run);
    }
    const viewer = { port, seq: 0, input: 0 };
    run.viewers.add(viewer);
    port.onmessage = ({ data }) => {
      const { type, generation, mask } = data;
      if (type === "close") {
        if (run.viewers.values().next().value === viewer) run.machine?.release();
        run.viewers.delete(viewer);
        port.close();
        if (!run.viewers.size) runs.delete(key);
        else publish(run);
      } else if (type === "ack") {
        if (data.seq !== viewer.seq) return;
        viewer.pending = false;
        send(run, viewer);
      } else if (run.generation === generation && run.viewers.values().next().value === viewer) {
        if (!Number.isSafeInteger(data.seq) || data.seq <= viewer.input) return;
        viewer.input = data.seq;
        if (type === "restart") start(run);
        else if (type === "input") run.machine?.input(mask & 63);
        else if (type === "release") run.machine?.release();
        else if (type === "pause" || type === "resume") run.paused = type === "pause";
        else if (type === "step" && run.paused) { run.machine?.step(); run.step++; }
        publish(run);
      }
    };
    send(run, viewer);
  }
  function tick() {
    for (const run of runs.values()) {
      const m = run.machine;
      if (run.paused || !m || m.finished || m.error) continue;
      const before = m.frame;
      m.tick();
      if (m.frame !== before || m.finished || m.error) publish(run);
    }
  }
  return { subscribe, tick };
}
