import { runCardExperiments } from "./experiments.js";

let controller;
self.onmessage = ({ data }) => {
  if (data?.type === "cancel") controller?.abort();
  else if (data?.type === "run" && !controller) {
    controller = new AbortController();
    runCardExperiments(data.definition, data.players, { ...data.options, signal: controller.signal }).then(
      result => self.postMessage({ type: "result", result }),
      error => self.postMessage({ type: "error", name: error.name, message: error.message }),
    );
  }
};
