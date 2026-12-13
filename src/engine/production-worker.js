import { createProduction } from "./production.js";

let runtime;
self.onmessage = ({ data }) => {
  if (data.init) runtime = createProduction(data.init);
  for (const command of data.commands) {
    if ("weather" in command) runtime.setWeather(command.weather);
    else runtime.request(command.artifact, command.success);
  }
  for (let i = 0; i < data.steps; i++) runtime.step();
  self.postMessage({ state: runtime.snapshot(false), truth: runtime.truth() });
};
