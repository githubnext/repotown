import { advanceProduction, createProduction, productionCommand, restoreProduction } from "./production.js";

let runtime;
self.onmessage = ({ data }) => {
  if (data.init) runtime = data.init.commands ? restoreProduction({ ...data.init, journal: false }) :
    createProduction({ ...data.init, journal: false });
  for (const command of data.commands) productionCommand(runtime, command);
  self.postMessage(advanceProduction(runtime, data.steps, false));
};
