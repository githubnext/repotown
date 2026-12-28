// GitHub references: link entities back to github.com (or GitHub Enterprise) and resolve "#12", "owner/repo#12" or a
// GitHub URL to the building that shows it, so maps, scripts and viewer calls can name real issues, pulls, runs and
// Dependabot and code scanning alerts and repository security advisories.
import { isPages } from "./deployments.js";

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
// A github.com login: 1-39 letters, digits or single inner hyphens.
const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const avatarURL = owner => typeof owner === "number"
  ? `https://avatars.githubusercontent.com/u/${owner}?s=96&v=4`
  : `https://avatars.githubusercontent.com/${owner}?s=96`;
const validReleaseTag = tag => typeof tag === "string" && tag.length > 0 && tag.length <= 1024 && !/[\s\p{Surrogate}]|^\.{1,2}$/u.test(tag);
const URL_PATH = /^https?:\/\/[^/?#]+\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:\/(issues|pull|actions\/runs|security\/dependabot|security\/code-scanning)\/(\d+))?\/?(?:[?#].*)?$/i;
const ADVISORY = /^(?:https?:\/\/[^/?#]+\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/security\/advisories\/)?(GHSA(?:-[23456789cfghjmpqrvwx]{4}){3})\/?(?:[?#].*)?$/i;
const KIND_OF_PATH = { issues: ["issue"], pull: ["pull"], "actions/runs": ["run", "agent"], "security/dependabot": ["dependency"], "security/code-scanning": ["scan"] };

/**
 * Parses a reference: "#12" and "owner/repo#12" name an issue or pull request; an issue, pull request, Actions run,
 * Dependabot alert or code scanning alert URL names that item, a GHSA id or security advisory URL names that advisory, and
 * a repository URL names its default branch (the town hall). Anything else is an entity id.
 * Returns { repo, number, kinds }, { repo, ghsa, kinds } or { id }.
 */
function parseRef(value) {
  const s = String(value).trim();
  let m = /^#(\d+)$/.exec(s);
  if (m) return { repo: "", number: Number(m[1]), kinds: ["issue", "pull"] };
  m = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)$/.exec(s);
  if (m) return { repo: m[1].toLowerCase(), number: Number(m[2]), kinds: ["issue", "pull"] };
  m = ADVISORY.exec(s);
  if (m) return { repo: (m[1] ?? "").toLowerCase(), ghsa: m[2].toLowerCase(), kinds: ["advisory"] };
  m = URL_PATH.exec(s);
  if (m) return m[2] ? { repo: m[1].toLowerCase(), number: Number(m[3]), kinds: KIND_OF_PATH[m[2].toLowerCase()] } : { repo: m[1].toLowerCase(), number: 0, kinds: ["hall"] };
  return { id: s };
}

/** Finds the entity a reference names in a normalized model: an exact id first, then a GitHub reference. */
function resolveRef(model, value) {
  if (value == null || value === "") return null;
  const exact = model.byId.get(String(value));
  if (exact) return exact;
  const ref = parseRef(value);
  if (ref.id != null) return null;
  const repo = ref.repo || model.repo.toLowerCase();
  if (!repo) return null;
  for (const e of model.entities) {
    if (!ref.kinds.includes(e.kind) || (e.repo || model.repo).toLowerCase() !== repo) continue;
    if (ref.ghsa ? e.ghsa.toLowerCase() === ref.ghsa : e.kind === "hall" ? ref.number === 0 : e.number === ref.number) return e;
  }
  return null;
}

/** The GitHub URL of an entity: its own url, else one derived from host, repository and number. */
function urlOf(e, host, repo) {
  if (e.url) return e.url;
  repo = e.repo || repo;
  if (!host || !repo) return "";
  const base = `${host}/${repo}`;
  if (e.kind === "release") return `${base}/releases/tag/${encodeURIComponent(e.tag)}`;
  if (e.kind === "deployment" && isPages(e.environment) && host === "https://github.com") {
    const [owner, project] = repo.split("/"), domain = `${owner.toLowerCase()}.github.io`;
    if (/^[a-z0-9-]+$/i.test(owner) && !/^\.{1,2}$/.test(project)) return `https://${domain}/${project.toLowerCase() === domain ? "" : `${project}/`}`;
  }
  if (e.kind === "advisory") return e.ghsa ? `${base}/security/advisories/${e.ghsa}` : "";
  if (e.kind === "bank") return `${base}/settings/secrets/actions`;
  if (e.kind === "hall" || e.kind === "memory") return e.label ? `${base}/tree/${e.label.split("/").map(encodeURIComponent).join("/")}` : base;
  if (!e.number) return "";
  return `${base}/${e.kind === "issue" ? "issues" : e.kind === "pull" ? "pull" : e.kind === "dependency" ? "security/dependabot" : e.kind === "scan" ? "security/code-scanning" : "actions/runs"}/${e.number}`;
}

/** The short label of a reference: "#12" in the city's repository, "owner/repo#12" elsewhere, "run 123" for runs and "alert 4" for Dependabot alerts and "code scanning 7" for code scanning alerts. */
function refOf(e, repo) {
  if (e.kind === "release") return e.tag;
  if (e.kind === "advisory") return e.ghsa ? `${e.repo && e.repo !== repo ? `${e.repo} ` : ""}${e.ghsa}` : "";
  if (!e.number) return "";
  if (e.kind === "issue" || e.kind === "pull") return `${e.repo && e.repo !== repo ? e.repo : ""}#${e.number}`;
  return `${e.repo && e.repo !== repo ? `${e.repo} ` : ""}${e.kind === "dependency" ? "alert" : e.kind === "scan" ? "code scanning" : "run"} ${e.number}`;
}

export function viewerOnly(e) {
  return e?.kind === "playbook" || e?.kind === "meeting" || e?.kind === "portal" || e?.kind === "observatory" || e?.kind === "soc2";
}

/**
 * Where an item of a normalized model leads on GitHub: { url, text, title, exact }, or null when the city has no
 * linked repository and the item no URL of its own. exact items open their own page (url, "#12" text); the rest fall
 * back to the closest GitHub page: a search for the title (issues, pull requests and features without a number), the
 * Actions tab (runs and agentic workflows without a run id) or the repository (people).
 */
function linkOf(model, e) {
  if (!e || viewerOnly(e)) return null;
  if (e.kind === "deployment" && e.url) return { url: e.url, text: "View site", title: `${e.label} site`, exact: true };
  if (e.kind === "bank" && e.url) return { url: e.url, text: "Settings", title: "Actions secrets and variables settings", exact: true };
  if (e.url) return { url: e.url, text: e.ref || (e.kind === "hall" ? e.label : "GitHub"), title: e.ref || e.label, exact: true };
  const repo = e.repo || model.repo;
  if (!model.host || !repo) return null;
  const base = `${model.host}/${repo}`;
  if (e.kind === "deployment") return { url: `${base}/deployments`, text: "Deployments", title: `${repo} deployments`, exact: false };
  if (e.kind === "issue" || e.kind === "pull" || e.kind === "feature") {
    const q = `repo:${repo} ${e.kind === "issue" ? "is:issue " : e.kind === "pull" ? "is:pr " : ""}"${e.label.replace(/"/g, "")}"`;
    return { url: `${model.host}/search?type=issues&q=${encodeURIComponent(q)}`, text: "Search", title: `a search for \u201C${e.label}\u201D in ${repo}`, exact: false };
  }
  if (e.kind === "advisory") return { url: `${base}/security/advisories`, text: "Advisories", title: `${repo} security advisories`, exact: false };
  if (e.kind === "scan") return { url: `${base}/security/code-scanning`, text: "Code scanning", title: `${repo} code scanning alerts`, exact: false };
  if (e.kind === "run" || e.kind === "agent") return { url: `${base}/actions`, text: "Actions", title: `the ${repo} Actions tab`, exact: false };
  return { url: base, text: repo, title: repo, exact: false };
}

export { REPO, GITHUB_LOGIN, avatarURL, validReleaseTag, parseRef, resolveRef, urlOf, refOf, linkOf };
