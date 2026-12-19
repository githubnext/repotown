// The page a synthetic city's items link to (see city.md): it names the item, says it is fictional and shows where a
// real repository's link would go. The values come from the URL, so they are only ever written as text.
import { OCTICONS } from "./modules/octicons.js";

const ICONS = {
  "Default branch": ["git-branch", "ok"], Issue: ["issue-opened", "ok"], "Pull request": ["git-pull-request", "ok"], Feature: ["stack", "done"],
  "Actions run": ["play", "run"], "Agentic workflow": ["workflow-ai", "agent"], Dependency: ["package", "warn"], "Repo memory": ["database", "info"],
  "Work queue": ["stack", "info"], Person: ["smiley", "run"],
};
const q = new URLSearchParams(location.search), get = (key, n) => String(q.get(key) || "").slice(0, n);
const kind = get("kind", 40), name = get("name", 200) || "Synthetic item", repo = get("repo", 120), real = get("real", 500);
const $ = id => document.getElementById(id);

if (kind) {
  $("kind").lastElementChild.textContent = `Fictional ${kind.toLowerCase()}`;
  const [icon, tone] = ICONS[kind] || [];
  const svg = $("kind").querySelector("svg");
  for (const d of OCTICONS[icon] || []) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  if (tone) $("kind").style.setProperty("--tone", `var(--${tone})`);
}
$("name").textContent = name;
if (repo) $("repo").textContent = repo;
if (/^https:\/\/github\.com\//.test(real)) $("real").textContent = real;
else $("real").textContent = repo ? `https://github.com/${repo}` : "https://github.com/OWNER/REPO";
document.title = `${name} (fictional) \u00B7 RepoTown`;
