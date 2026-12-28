import { advanceProduction, createProduction } from "./production.js";

let runtime;
self.onmessage = ({ data }) => {
  if (data.init) runtime = createProduction(data.init);
  for (const command of data.commands) {
    if ("weather" in command) runtime.setWeather(command.weather);
    else if ("hold" in command) runtime.hold(command.hold);
    else if ("owner" in command) runtime.assign(command.owner);
    else if ("workload" in command) runtime.load(command.workload, command.capacity);
    else if ("decision" in command) runtime.decide(...command.decision);
    else if ("observe" in command) runtime.observe(command.observe);
    else if ("ingest" in command) runtime.ingest(...command.ingest);
    else runtime.request(command.artifact, command.success);
  }
  self.postMessage(advanceProduction(runtime, data.steps, false));
};
