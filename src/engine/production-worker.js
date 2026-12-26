import { createProduction } from "./production.js";

let runtime;
self.onmessage = ({ data }) => {
  if (data.init) runtime = createProduction(data.init);
  for (const command of data.commands) {
    if ("weather" in command) runtime.setWeather(command.weather);
    else if ("hold" in command) runtime.hold(command.hold);
    else if ("owner" in command) runtime.assign(command.owner);
    else if ("decision" in command) runtime.decide(...command.decision);
    else runtime.request(command.artifact, command.success);
  }
  for (let i = 0; i < data.steps; i++) runtime.step();
  self.postMessage({ state: runtime.snapshot(false), truth: runtime.truth() });
};
