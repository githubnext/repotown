// Filing new issues from the city: validation of a new issue, the suggestion the issue tool prefills from the building
// it points at, and the GitHub "new issue" URL that files the same issue for real. Pure; the form lives in issue-form.js.
import { fail, text, isObject } from "./util.js";
import { AVATARS, ENGINES, HALL } from "./catalog.js";
import { resolveRef } from "./refs.js";

// GitHub's default repository labels and colours: the permit's label stickers.
const LABELS = {
  bug: "#d73a4a", enhancement: "#a2eeef", documentation: "#0075ca", question: "#d876e3",
  "good first issue": "#7057ff", "help wanted": "#008672",
};
const MAX_LABELS = 8, MAX_TITLE = 160, MAX_BODY = 4000, MAX_TIMELINE = 12;
const CLOSE_REASONS = ["completed", "not planned"];

function githubCloseReason(reason) {
  if (reason === "NOT_PLANNED" || reason === "not_planned") return "not planned";
  if (reason === "COMPLETED" || reason === "completed") return "completed";
}

function issueActivity(state, closeReason, createdAt, updatedAt) {
  if (state === "closed") return closeReason ? `closed as ${closeReason}` : "closed";
  return createdAt === updatedAt ? "opened" : "updated";
}

function issueBody(value, where) {
  const body = typeof value === "string" ? value.replace(/\r\n?/g, "\n") : value ?? "";
  if (typeof body !== "string" || body.length > MAX_BODY)
    fail(`${where} must be text of at most ${MAX_BODY} characters`);
  return body;
}

function issueTimeline(value, where) {
  if (value == null) return [];
  if (!Array.isArray(value)) fail(`${where} must be an array`);
  return value.slice(-MAX_TIMELINE).map((entry, i) => {
    if (!isObject(entry)) fail(`${where}[${i}] must be an object`);
    const summary = text(entry.text, `${where}[${i}].text`, 200);
    if (!summary) fail(`${where}[${i}].text is required`);
    return { time: text(entry.time, `${where}[${i}].time`, 40), text: summary,
      ...(entry.body != null ? { body: issueBody(entry.body, `${where}[${i}].body`) } : {}) };
  });
}

/**
 * Validates a new or edited issue: { title, body, labels, assignee, about }. about is an id or GitHub reference of
 * the building it is about (resolved against model). where prefixes errors.
 */
function defineIssue(input, model, where = "fileIssue") {
  if (!isObject(input)) fail(`${where}: the issue must be an object`);
  const title = text(input.title, `${where}: title`, MAX_TITLE);
  if (!title) fail(`${where}: title is required`);
  if (input.labels != null && !Array.isArray(input.labels)) fail(`${where}: labels must be an array`);
  const labels = [...new Set((input.labels || []).map((l, i) => text(l, `${where}: labels[${i}]`, 40)).filter(Boolean))];
  if (labels.length > MAX_LABELS) fail(`${where}: at most ${MAX_LABELS} labels`);
  const assignee = input.assignee == null || input.assignee === "" ? "" : String(input.assignee);
  if (assignee && ![...AVATARS, ...ENGINES].includes(assignee)) fail(`${where}: assignee is ${JSON.stringify(assignee)}; expected one of ${[...AVATARS, ...ENGINES].join(", ")}`);
  let about = "";
  if (input.about != null && input.about !== "") {
    const e = resolveRef(model, input.about);
    if (!e || e.kind === "person") fail(`${where}: about references unknown building ${input.about}`);
    about = e.id;
  }
  return { title, body: issueBody(input.body, `${where}: body`), labels, assignee, about };
}

/** The id of the building an issue is about (its first "about" flow), or "". */
const aboutOf = (model, id) => model.flows.find(f => f.from === id && f.label === "about" && model.byId.get(f.to)?.kind !== "person")?.to || "";

/**
 * What the issue tool prefills when it points at an entity (or null for open ground): { title, labels, assignee,
 * about }. Pointing at a person or an agent factory assigns the issue to them, so a click hands the work over.
 */
function suggestIssue(e) {
  const base = { title: "", labels: [], assignee: "", about: "" };
  if (!e) return base;
  if (e.kind === "person") return { ...base, assignee: e.avatar };
  const about = e.id, name = e.label;
  if (e.kind === "hall") return e.state === "failure" ? { ...base, about, title: `Fix the failing ${name} build`, labels: ["bug"] } : { ...base, about: HALL };
  if (e.kind === "run") return e.state === "failure" ? { ...base, about, title: `Fix failing run: ${name}`, labels: ["bug"] } : { ...base, about, title: `Investigate run: ${name}` };
  if (e.kind === "pull") {
    if (e.health != null && e.health < 50) return { ...base, about, title: `Rework: ${name}`, labels: ["bug"] };
    if (e.state === "closed") return { ...base, about, title: `Retry: ${name}` };
    return { ...base, about, title: `Follow-up: ${name}` };
  }
  if (e.kind === "feature") return { ...base, about, title: `${name}: next step`, labels: ["enhancement"] };
  if (e.kind === "agent") return { ...base, about, title: `Improve the ${name} workflow`, assignee: e.engine, labels: ["enhancement"] };
  if (e.kind === "issue") return { ...base, about, title: `Follow-up: ${name}` };
  return base;
}

/** The GitHub URL that opens the "new issue" page prefilled with the issue, or "" without a linked repository. */
function newIssueUrl(model, issue) {
  if (!model.url) return "";
  const about = issue.about && model.byId.get(issue.about);
  const related = about && (about.ref || about.url);
  const body = [issue.body, related && `Related to ${related}`].filter(Boolean).join("\n\n");
  const q = [["title", issue.title || ""], ...(issue.labels?.length ? [["labels", issue.labels.join(",")]] : []), ...(body ? [["body", body]] : [])];
  return `${model.url}/issues/new?${q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
}

export { CLOSE_REASONS, LABELS, MAX_TITLE, MAX_BODY, MAX_TIMELINE, githubCloseReason, issueActivity, defineIssue, issueBody, issueTimeline, aboutOf, suggestIssue, newIssueUrl };
