import { fail, hash } from "./util.js";
import { DAY } from "./economy.js";

// GitHub reviews a request in about 72 hours. Withdrawal is GitHub's alone.
export const reviewDelay = 3 * DAY;
export function assignCve(item, repo) {
  item.cve = `CVE-2026-${10000 + Math.floor(hash(`${repo}:${item.id}`) * 90000)}`;
  item.cveState = ["published", "withdrawn"].includes(item.state) ? "published" : "reserved";
  delete item.cveRequestedAt;
}

const actions = {
  accept: { from: ["triage"], to: "draft", verb: "accepted" },
  close: { from: ["triage", "draft"], to: "closed", verb: "closed" },
  reopen: { from: ["closed"], to: "draft", verb: "reopened" },
  publish: { from: ["draft"], to: "published", verb: "published" },
  requestCve: { from: ["draft", "published"], verb: "requested a CVE for" },
};

export function advisoryStep(item, action) {
  if (!Object.hasOwn(actions, action)) fail(`advisory: unknown action ${action}`);
  const step = actions[action];
  if (!step.from.includes(item.state) || action === "requestCve" && (item.cve || item.cveState)) return null;
  return { verb: step.verb, apply(o, now) {
    if (step.to) o.state = step.to;
    if (action === "requestCve") { o.cveState = "requested"; o.cveRequestedAt = now; }
    if (action === "publish" && o.cveState === "reserved") o.cveState = "published";
  } };
}
