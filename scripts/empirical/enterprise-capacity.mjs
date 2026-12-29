import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { timestamp } from "../policy/history.mjs";
import { counts, distance, group, mean, pearson, sum, variance } from "../policy/statistics.mjs";
import { calibrateRunnerCommons } from "./runner-commons.mjs";

const named = s => typeof s === "string" && s.trim() && s === s.trim();
const lower = s => s.toLowerCase();
const HOUR = 3600e3;

// Enterprise configuration and billing are observable; GitHub-hosted fleet internals are not.
export const OBSERVABILITY = {
  observable: ["runner group visibility and repository access", "self-hosted runner and ARC scale-set telemetry",
    "billed usage quantity, gross and net amount by organization, repository and SKU",
    "job attempt timestamps, runner labels and conclusions", "authorized GH-AW UAS/CAO lineage and agent usage"],
  unobservable: ["GitHub-hosted fleet capacity and provisioning latency", "GitHub-hosted scheduling order",
    "larger-runner platform concurrency beyond the configured maximum", "internal chargeback rates",
    "workflow-author intent and response to chargeback"],
};

function directoryOf(rows) {
  assert(Array.isArray(rows) && rows.length, "Expected an authorized repository directory");
  const repos = new Map();
  for (const row of rows) {
    assert(named(row.repository) && named(row.organization) && (row.team == null || named(row.team)),
      "Invalid directory row");
    const repo = lower(row.repository);
    assert(!repos.has(repo), "Duplicate directory repository");
    assert(repo.startsWith(`${lower(row.organization)}/`), "Repository outside its organization");
    repos.set(repo, { organization: lower(row.organization), team: row.team ?? null });
  }
  return repos;
}

/** Observable runner-group configuration, projected onto the kernel's enterprise group schema. */
function groupsOf(rows = [], repos) {
  const seen = new Set();
  return rows.map(row => {
    assert(named(row.name) && (row.organization == null || named(row.organization)), "Invalid runner group");
    const owner = row.organization == null ? "enterprise" : lower(row.organization);
    const key = JSON.stringify([owner, row.name]);
    assert(!seen.has(key), "Duplicate runner group");
    seen.add(key);
    assert(["all", "selected", "private"].includes(row.visibility), "Unsupported runner group visibility");
    const listed = (row.repositories ?? []).map(r => { assert(named(r)); return lower(r); });
    const organizations = (row.organizations ?? []).map(o => { assert(named(o)); return lower(o); });
    for (const repo of listed) {
      assert(repos.has(repo), "Runner group grants an unknown repository");
      assert(owner === "enterprise" || repos.get(repo).organization === owner, "Group grants another organization");
    }
    assert(Array.isArray(row.runners) && row.runners.every(named), "Expected runner pools");
    return { id: row.name, owner, runners: row.runners, visibility: row.visibility,
      organizations: owner === "enterprise" ? row.visibility === "all" ? "all" : organizations : [owner],
      repositories: row.visibility === "all" ? "all" : listed,
      allowsPublicRepositories: row.allowsPublicRepositories === true,
      restrictedToWorkflows: Array.isArray(row.selectedWorkflows) && row.selectedWorkflows.length > 0 };
  });
}

// Billing usage rows follow the enhanced billing usage report; net is billing, gross minus discount is included usage.
function usageOf(rows = [], repos) {
  return rows.map(row => {
    assert(named(row.organization) && named(row.sku) && named(row.unitType), "Invalid usage row");
    for (const k of ["quantity", "grossAmount", "netAmount"])
      assert(Number.isFinite(row[k]) && row[k] >= 0, "Invalid usage amount");
    assert(row.netAmount <= row.grossAmount + 1e-9, "Net billing exceeds gross");
    const repo = row.repository == null ? null : lower(row.repository);
    const organization = lower(row.organization);
    assert(repo == null || repos.get(repo)?.organization === organization, "Usage repository outside organization");
    return { at: timestamp(row.date), organization, repo, sku: row.sku, unitType: row.unitType,
      quantity: row.quantity, gross: row.grossAmount, net: row.netAmount, workflow: row.workflow ?? null };
  });
}

function hourly(rows, start, end) {
  const n = Math.max(1, Math.ceil((end - start) / HOUR)), xs = new Array(n).fill(0);
  for (const r of rows) if (r.at >= start && r.at < end) xs[Math.floor((r.at - start) / HOUR)]++;
  return xs;
}

function workload(runs, start, end) {
  const series = hourly(runs, start, end), rate = mean(series);
  const scheduled = runs.filter(r => r.event === "schedule");
  return { runs: runs.length, hours: series.length, series, ratePerHour: rate,
    dispersion: rate ? variance(series) / rate : null,
    scheduledShare: runs.length ? scheduled.length / runs.length : null,
    topOfHourShare: scheduled.length ? scheduled.filter(r => new Date(r.at).getUTCMinutes() < 5).length /
      scheduled.length : null,
    agentShare: runs.length ? runs.filter(r => r.agent).length / runs.length : null };
}

function correlations(byOrg, start, end) {
  const ids = Object.keys(byOrg).sort(), series = Object.fromEntries(ids.map(id => [id, hourly(byOrg[id], start, end)]));
  const pairs = ids.flatMap((a, i) => ids.slice(i + 1).map(b => ({ a, b, r: pearson(series[a], series[b]) })));
  const finite = pairs.map(p => p.r).filter(Number.isFinite);
  return { pairs, mean: finite.length ? mean(finite) : null };
}

function consumption(usage, runs) {
  const bySku = group(usage, u => u.sku, rows => ({ quantity: sum(rows.map(r => r.quantity)),
    gross: sum(rows.map(r => r.gross)), net: sum(rows.map(r => r.net)), unitType: rows[0].unitType }));
  const quantity = sum(usage.map(u => u.quantity));
  const agent = runs.filter(r => r.usage);
  return { bySku, quantityPerRun: runs.length ? quantity / runs.length : null,
    gross: sum(usage.map(u => u.gross)), net: sum(usage.map(u => u.net)),
    included: sum(usage.map(u => u.gross - u.net)),
    agent: { linked: agent.length, premiumRequests: sum(agent.map(r => r.usage.premiumRequests ?? 0)),
      tokens: sum(agent.map(r => r.usage.tokens ?? 0)) } };
}

function shift(reference, observed) {
  const d = distance(reference, observed);
  assert("wasserstein" in d);
  return d.wasserstein;
}

export function calibrateEnterpriseCapacity(panel) {
  const { design } = panel;
  assert(named(design?.provenance) && Array.isArray(design.organizations) && design.organizations.length &&
    design.organizations.every(named), "Expected provenance and held-out organizations");
  const repos = directoryOf(panel.directory), at = timestamp(design.cutoff);
  const heldOrgs = new Set(design.organizations.map(lower));
  for (const org of heldOrgs) assert([...repos.values()].some(r => r.organization === org), "Unknown held-out organization");
  const heldRepos = [...repos].filter(([, r]) => heldOrgs.has(r.organization)).map(([repo]) => repo);
  // Whole organizations are withheld by withholding every repository they own.
  const commons = calibrateRunnerCommons({ ...panel, design: { ...design, repositories: heldRepos } });

  const runs = panel.attempts.filter(a => a.run.run_attempt === 1).map(a => {
    const repo = lower(a.run.repository.full_name), org = repos.get(repo);
    assert(org, "Attempt repository missing from directory");
    assert(a.agentUsage == null || design.authorizedLineage === true && (a.uas != null || a.cao != null),
      "Agent usage requires authorized GH-AW lineage");
    return { repo, organization: org.organization, team: org.team, at: timestamp(a.run.created_at),
      event: a.run.event ?? null, agent: a.uas != null || a.cao != null, usage: a.agentUsage ?? null };
  });
  const usage = usageOf(panel.usage, repos);
  const groups = groupsOf(panel.runnerGroups, repos);
  const start = Math.min(...runs.map(r => r.at)), end = Math.max(...runs.map(r => r.at)) + 1;
  const split = rows => ({ train: rows.filter(r => !heldOrgs.has(r.organization) && r.at < at),
    organizations: rows.filter(r => heldOrgs.has(r.organization)),
    later: rows.filter(r => !heldOrgs.has(r.organization) && r.at >= at) });
  const R = split(runs), U = split(usage);
  const fitOrgs = (rows, use, from, to) => group(rows, r => r.organization, sample => ({
    ...workload(sample, from, to), resources: consumption(use.filter(u => u.organization === sample[0].organization), sample),
  }));
  const fit = fitOrgs(R.train, U.train, start, at);
  const pooled = Object.values(fit);
  const reference = { ratePerHour: pooled.map(o => o.ratePerHour), dispersion: pooled.map(o => o.dispersion).filter(Number.isFinite),
    quantityPerRun: pooled.map(o => o.resources.quantityPerRun).filter(Number.isFinite),
    hourly: pooled.flatMap(o => o.series) };
  const validate = (rows, use, from, to) => {
    const orgs = fitOrgs(rows, use, from, to);
    return Object.fromEntries(Object.entries(orgs).map(([id, o]) => {
      const { series, ...summary } = o;
      return [id, { ...summary, hourlyWasserstein: shift(reference.hourly, series),
        rateWithinTraining: o.ratePerHour >= Math.min(...reference.ratePerHour) &&
          o.ratePerHour <= Math.max(...reference.ratePerHour),
        quantityPerRunWasserstein: o.resources.quantityPerRun == null ? null :
          shift(reference.quantityPerRun, [o.resources.quantityPerRun]) }];
    }));
  };
  const pools = new Set(groups.flatMap(g => g.runners));
  const jobs = panel.attempts.flatMap(a => a.jobs.map(j => j.runner_pool).filter(named));
  const access = groups.length ? { grouped: jobs.filter(p => pools.has(p)).length, ungrouped: counts(jobs.filter(p => !pools.has(p))) } : null;
  const sources = { ...commons.sources, ...Object.fromEntries(["directory", "usage", "runnerGroups"].map(source => {
    const label = design.sources?.[source] ?? design.provenance;
    assert(named(label), "Expected source provenance");
    return [source, { provenance: label, records: panel[source]?.length ?? null }];
  })) };
  return {
    provenance: design.provenance, sources, cutoff: design.cutoff, ...OBSERVABILITY,
    billing: { semantics: "net amount is billed; gross minus net is included or discounted usage; chargeback is not observable",
      gross: sum(usage.map(u => u.gross)), net: sum(usage.map(u => u.net)) },
    configuration: { groups, access },
    holdout: { organizations: [...heldOrgs].sort(), repositories: heldRepos.sort(), after: design.cutoff },
    fit: { organizations: Object.fromEntries(Object.entries(fit).map(([id, { series, ...o }]) => [id, o])),
      temporal: correlations(group(R.train, r => r.organization, rows => rows), start, at),
      reference: { ratePerHour: reference.ratePerHour, dispersion: reference.dispersion, quantityPerRun: reference.quantityPerRun } },
    validation: { organizations: validate(R.organizations, U.organizations, start, end),
      later: validate(R.later, U.later, at, end) },
    runnerCommons: commons,
  };
}

if (import.meta.main) {
  const panel = JSON.parse(readFileSync(process.argv[2], "utf8"));
  console.log(JSON.stringify(calibrateEnterpriseCapacity(panel), null, 2));
}
