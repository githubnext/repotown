import { parentPort, workerData } from "node:worker_threads";
import "../public/cracktro/sim.js";

// Cracktro's simulator listens on a DedicatedWorkerGlobalScope message port.
Object.assign(globalThis, {
  postMessage: parentPort.postMessage.bind(parentPort),
  addEventListener: parentPort.addEventListener.bind(parentPort),
  removeEventListener: parentPort.removeEventListener.bind(parentPort),
});
await import(workerData);
