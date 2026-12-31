// A revision can be under repair while the last published version still
// serves traffic. Do not use lifecycle labels as a substitute for admission.
export function operational(asset) {
  return !!asset && !!(asset.head ?? asset.version ?? asset.installed) && !asset.disabled && !asset.retired && asset.stage !== "retired";
}

export function automationAsset(asset) {
  const { id, owner, dependencies, pending, stage, repo, kind } = asset;
  const version = asset.head ?? asset.version ?? null;
  const obligations = asset.backlog ?? [];
  const status = asset.retired || stage === "retired" ? "retired" :
    asset.disabled ? "suspended" :
    stage === "testing" ? "under-verification" :
    pending ? version ? "under-repair" : "under-development" :
    obligations.length || stage === "degraded" ? "degraded" :
    !version && !asset.installed ? "proposed" :
    asset.plan?.rollout === "shadow" ? "shadow" :
    asset.plan?.rollout === "canary" ? "canary" : "active";
  return { id, repository: repo, kind, owner: owner ?? null, version, dependencies: dependencies ?? null,
    status, operational: operational(asset), obligations, debtHours: asset.debt == null ? null : asset.debt / 60,
    runs: asset.runs ?? null, failures: asset.failures ?? null };
}
