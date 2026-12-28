import { commonsWorkload } from "./runner-commons.js";

export const regimes = {
  monday: { scheduled: 5, latency: 180, surge: 0 },
  burst: { scheduled: 1, latency: 90, surge: 22, agentLimit: 6, parallel: 4, reviewFactor: 2 },
  scarce: { quota: 5, gpuMax: 1, budget: 12, latency: 180, startupFailure: .2, idlePrice: .002, outages: true },
  shift: { scheduled: 0, surge: 30, surgeAt: 2030, demand: 6, sigma: 1.2, bias: .35, spread: .6,
    agentLimit: 8, parallel: 6, integrationFactor: 2, outages: true },
  expensive: { scheduled: 3, surge: 10, surgeAt: 670, bias: 2, spread: 1.8, idlePrice: .004, budget: 85,
    service: 20, latency: 40, startupFailure: .12, reviewFactor: 2.5 },
  exercise: { scheduled: 4, surge: 20, reviewFactor: 2.4, budget: 24, latency: 150 },
  transfer: { scheduled: 1, surge: 14, surgeAt: 1170, reviewFactor: 1, integrationFactor: 3,
    budget: 24, latency: 30, idlePrice: .003, demand: 8 },
};

export function provisioningWorkload({ scenario = "monday", ...options }, seed) {
  if (!Object.hasOwn(regimes, scenario)) throw new Error("Unknown provisioning scenario");
  return commonsWorkload({ repos: 4, capacity: 2, demand: 12, amplification: 3, parallel: 2, scheduled: 2,
    agentLimit: 3, burst: 8, gpu: 1, gpuMax: 2, shared: false, policy: "fair", ...regimes[scenario], ...options }, seed);
}
