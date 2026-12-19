export function startCardExperiments(definition, players, options) {
  const worker = new Worker(new URL("./experiment-worker.js", import.meta.url), { type: "module", name: "RepoTown card experiments" });
  let settled = false;
  const result = new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      if (data.type === "result") resolve(data.result);
      else reject(Object.assign(new Error(data.message), { name: data.name }));
    };
    worker.onerror = event => {
      if (settled) return;
      settled = true;
      worker.terminate();
      reject(new Error(event.message || "Card experiment worker failed."));
    };
    try { worker.postMessage({ type: "run", definition, players, options }); }
    catch (error) {
      settled = true;
      worker.terminate();
      reject(error);
    }
  });
  return { result, cancel() { if (!settled) worker.postMessage({ type: "cancel" }); } };
}
