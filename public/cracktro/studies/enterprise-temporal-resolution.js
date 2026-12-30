/* global CracktroSim */
const metrics = [
  "day",
  "reviewQueueAbsBias",
  "reviewQueueBias",
  "reviewQueueRelBias",
  "reviewQueueMean",
  "reviewQueueTrue",
  "reviewQueuePeak",
  "reviewPeakAttenuation",
  "reviewTransientMissRate",
  "reviewL1Error",
  "reviewVarianceRetention",
  "runnerPeakAttenuation",
  "runnerTransientMissRate",
  "runnerL1Error",
  "envelopeRetention",
];

CracktroSim.simulator({
  service: "repotown.study.v1.EnterpriseTemporalResolution",
  model: "fixed-step",
  dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: {
      mask: [1, "uint32"],
      resolution: [2, "string"],
    },
    State: Object.fromEntries(metrics.map((name, i) => [name, [i + 1, "double"]])),
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    const { campaignSurgeTrial } = await import("../../engine/modules/enterprise-twin.js");
    const trial = campaignSurgeTrial(seed, { mask: config.mask ?? 0 });
    return { trial, resolution: config.resolution || "event" };
  },
  step(ctx) {
    ctx.trial.step();
  },
  publicState(ctx) {
    const { day } = ctx.trial.read();
    const { temporal } = ctx.trial.inspect({ includeTemporal: true });
    const proj = temporal?.[ctx.resolution] ?? temporal?.event ?? {};
    return Object.fromEntries(metrics.map(name => [name, name === "day" ? day : (proj[name] ?? 0)]));
  },
});
