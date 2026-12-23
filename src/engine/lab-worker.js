import { runLabSwarm } from "./lab.js";

self.onmessage = ({ data }) => {
  try {
    const report = runLabSwarm(data, (day, days) => self.postMessage({ day, days }));
    self.postMessage({ report });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
