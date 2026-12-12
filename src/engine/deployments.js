import { STATES } from "./catalog.js";
import { hash } from "./util.js";

const PAGES = "github-pages";
const isPages = environment => /^github[- ]pages$/i.test(environment);
const deploymentState = state => state === "in_progress" ? "running" : state === "error" ? "failure" : state;

// Only a published site belongs in the viewer, never the REST resource, status log or payload.
function siteUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return "";
  const url = URL.parse(value);
  return url && !url.username && !url.password ? url.href : "";
}

// GitHub lists newest first. Keep the same lot across redeploys and reserve a place for Pages.
function latestEnvironments(deployments, hasPages) {
  const latest = new Map();
  for (const d of deployments || []) {
    if (typeof d?.environment !== "string") continue;
    const name = d.environment.trim();
    const key = isPages(name) ? PAGES : name.toLowerCase();
    if (key && !latest.has(key)) latest.set(key, d);
  }
  const pages = latest.get(PAGES) || (hasPages && { environment: PAGES });
  latest.delete(PAGES);
  return [...(pages ? [pages] : []), ...latest.values()].slice(0, 3);
}

// Bound the extra reads: one list, at most three status lists and an optional Pages lookup.
async function readDeployments(call, hasPages) {
  const latest = latestEnvironments(await call("/deployments?per_page=30"), hasPages);
  const deployments = await Promise.all(latest.map(async d => {
    if (!Number.isSafeInteger(d.id) || d.id <= 0) return d;
    const statuses = await call(`/deployments/${d.id}/statuses?per_page=1`);
    return { ...d, latest_status: statuses?.[0] };
  }));
  const pagesDeployment = deployments.find(d => isPages(d.environment));
  // gh repo view has no has_pages flag. Check for a legacy branch-published site as well.
  const pages = (pagesDeployment || hasPages == null) && !siteUrl(pagesDeployment?.latest_status?.environment_url)
    ? await call("/pages") : null;
  return { deployments, pages };
}

function cityDeployments({ deployments, pages, repo }) {
  return latestEnvironments(deployments, repo?.has_pages || pages?.html_url).map(d => {
    const environment = d.environment.trim(), pagesSite = isPages(environment), key = pagesSite ? PAGES : environment.toLowerCase();
    // Leave room for the prefix within the 120-character entity id limit.
    const id = key.length <= 109 ? `deployment-${key}` : `deployment-${key.slice(0, 100)}-${Math.floor(hash(key) * 2 ** 32).toString(16)}`;
    const url = siteUrl(d.latest_status?.environment_url) || siteUrl(d.environment_url) || (pagesSite && siteUrl(pages?.html_url));
    const status = deploymentState(d.latest_status?.state) || (pagesSite ? { built: "success", building: "running", errored: "failure" }[pages?.status] : null);
    return { id, environment, status: STATES.deployment.includes(status) ? status : "unknown", ...(url ? { url } : {}) };
  });
}

export { readDeployments, cityDeployments, siteUrl, isPages, deploymentState };
