/* global CracktroSim */
CracktroSim.simulator({
  service: "repotown.study.v1.InvisibleEnterpriseChallenge",
  model: "event-driven",
  capabilities: { deterministic: true, replay: true },
  types: {
    Config: {},
    State: {
      alertsA: [1, "double"], alertsB: [2, "double"], estimateA: [3, "double"], estimateB: [4, "double"],
      lowerA: [5, "double"], upperA: [6, "double"], lowerB: [7, "double"], upperB: [8, "double"],
      auditA: [9, "double"], auditB: [10, "double"], measurement: [11, "string"],
      backlogA: [12, "double"], backlogB: [13, "double"], coverageA: [14, "double"], coverageB: [15, "double"],
      throughputA: [16, "double"], throughputB: [17, "double"], verifiedA: [18, "double"], verifiedB: [19, "double"],
      spent: [20, "double"], hoursUsed: [21, "double"], remainingCredits: [22, "double"],
      remainingHours: [23, "double"], samples: [24, "double"], committed: [25, "double"],
      revealed: [26, "double"], truthA: [27, "double"], truthB: [28, "double"], correct: [29, "double"],
      purchased: [30, "string"],
    },
    MeasureRequest: { measurement: [1, "string"] },
    CommitRequest: { choice: [1, "string"] },
  },
  config: "Config",
  state: "State",
  async init(_config, { seed }) {
    const { invisibleChallenge } = await import("../../engine/modules/ecosystem/invisible-enterprise.js");
    return invisibleChallenge(seed);
  },
  step() { return false; },
  publicState(challenge) { return challenge.current(); },
  commands: {
    Measure: {
      request: "MeasureRequest",
      response: "State",
      handle(challenge, request) {
        return challenge.purchase(request.measurement);
      },
    },
    Commit: {
      request: "CommitRequest",
      response: "State",
      handle(challenge, request) {
        return challenge.commit(request.choice);
      },
    },
  },
});
