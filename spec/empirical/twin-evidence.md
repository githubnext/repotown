# Enterprise observation contract and CAO coverage matrix · v2

Source audit: [githubnext/gh-cao at e19a77b](https://github.com/githubnext/gh-cao/tree/e19a77b04c6f7e961065594065085a05e27f87f9),
2026-12-29. Paths below are relative to that immutable tree. This is an
implementation audit, **not** a claim that a given deployment collected or
retained these records. No private Activity database, session archive,
Parquet object, dashboard instance or ADX cluster was queried. The earlier
[portfolio audit](campaign-portfolio.md) used `ecc3a00`; preserve that
revision for its results. Current adapter: [twin-evidence.mjs](../../scripts/empirical/twin-evidence.mjs).
For model, forecasts and operators see [the ODD](enterprise-digital-twin.md).

## Source of truth by observable

Available means a source defines a direct observation; derivable requires
explicit linkage or complete coverage. Ambiguous means a plausible proxy
is not the estimand. Missing means not guaranteed by this source contract.

| Observable | Status | Authority, grain and limit |
| --- | --- | --- |
| Declared policy and revision | Available | Git blob and commit of the deployment's `cao.json`, `.github/workflows/shared/cao.schema.json` v1. A catalog example does not prove installation. |
| Effective worker authority | Derivable | `shared/policy.mjs:effectivePolicy`, `authority.mjs:resolveAuthority`, `control.mjs`. Campaign overrides defaults; target replaces mode, worker ceiling narrows it. Manual requests, debug runs and signed dispatch envelopes require their own receipts. |
| Campaign graph, workflow version, cadence | Available | Installed manifests such as `repo-assist/cao.json`, `.github/workflows/repo-assist.md`, worker sources and compiled workflow SHA. The sampled orchestrator schedules every six hours, `dispatch_max: 3`; this is not a global default. |
| Inventory and partitions | Derivable | `shared/control.mjs:createInventory`, `server/internal/collectnative/inventory.go`. Visibility, owner/repo scope, archive status and enrollment precede ID ordering, modulo cell and batch. Current inventory cannot establish past eligibility. |
| Consideration, rank, skips and dispatch | Ambiguous | `shared/control.md` orchestrator report and precompute totals distinguish selected, skipped and deferred. A submitted safe output is not proof that its worker started. A complete machine-readable frame and stable propensities are missing. |
| Admission and remaining allowance | Available with grant | `server/internal/admission/policy.go` snapshot v1 has enrollment, workflow identity, window, observed usage and limit; `service.go` and `telemetry.go` record decisions. Distinct from pre-activation authority. `effectivePolicy` returns monthly budget **0** even when configured: do not treat it as the enforced wallet. |
| Submitted, started, finished, retried, cancelled | Available | GitHub Actions run/attempt, jobs and timestamps. `docs/dashboard-data-ingestion.md` documents replacement of repeated run snapshots, retention and the retired Activity job graph. Duration is elapsed time, not necessarily billable runner time. |
| Sessions, models, tools, requests | Available with grant | `usage/aw_session.jsonl`, `server/internal/collectnative/session_metadata.go` and `session_routing.go`. A shutdown, tool failure or individual job is not the workflow conclusion. Legacy or unsupported headers may have only partial detail. |
| AI credits and tokens | Derivable | Native metadata totals per phase: prefer `usage.report`, then `firewall.token_usage`, then root `session.result`, per measure. Deduplicate request IDs. Cumulative `totalAic` supersedes summed `aic`; never add normalized and raw totals. Input/output, cache, reasoning, premium requests, USD and billed AIC are different measures. |
| Safe-output delivery and subsequent adoption | Ambiguous | `dashboard/report/collections.mjs`, `server/internal/collectnative/projection.go` and `evidence.go`: `runs`, `outputLifecycles`, `operationalValues`, `operationalValueEvidence` are different entities. Require linked issue/PR timeline and review decisions. A bundle, open PR or merge alone is not sustained benefit. |
| Dashboard aggregates | Derivable | `dashboard/report/canonical-query.mjs`, `normalized-shards.mjs`, `server/internal/collectnative/projection_contract.gen.json` and `docs/dashboard-data-architecture.md`. Rebuildable normalized collections and named query results are projections, not independent samples. Check grain: daily logical-run counters cannot replace retry histories. |
| Historical storage and traces | Available with grant | `docs/dashboard-data-ingestion.md`, `server/internal/sessionarchive/native_parquet.go`, `server/internal/adxtrace/{capture,evidence,storage}.go`. Canonical PostgreSQL, optional direct ADX projections and the private immutable Parquet lake are distinct. Local DuckDB or hosted generation-bound Blob/ADX readers require separate grants. Exposure to an external table does not establish archive completeness. |
| Campaign memory and experience | Ambiguous | `server/internal/repositorymemory/memory.go` and `remote.go` expose bounded manifests/files. A dated object ID proves availability, not retrieval, correctness or avoided work. Only retain opaque IDs. |
| Teams, human action, repair, regression | Ambiguous | Dated membership, GitHub timeline, explicit intervention, incident and maintenance records. A review timestamp does not measure attention hours; an unchanged issue is not zero repair effort. |
| Lost demand, untreated outcomes, causal contribution | Missing | No selected-run query recovers never-considered work, spillovers or the unobserved potential outcome. Preserve unknowns and run independent controls. |

## Import contract

Use **authorized offline NDJSON**, one bounded page per line. This is a
projection contract, not a reader for arbitrary raw databases, profile
includes or Parquet. Resolve deployment imports and validate upstream schema
before export. Minimize data before transfer. Use the same key and stable
canonical `owner/repository` across sources; resolve aliases in the private
exporter. Never send prompts, free text, tool arguments, secrets or URLs.
The legacy `campaignEvidence` v1 portfolio input remains separate. V2 API:
`campaignEvidence({version:2,authorized:true,until,exports:[page,...]}, key)`.
For volume use `twin import`, not the array API.

Each page requires `version:2`, `authorized:true`, `enterprise`, `ingestedAt`
and observation clocks. All times are UTC hours or explicitly zoned ISO
timestamps except numeric Activity/UAS timestamps, which use milliseconds
per the [receipts v2 adapters](reconstructed-enterprise.md). A page is an
atomic ingestion unit. Split pages at distinct ingestion instants. Record
clocks must represent when facts were knowable, **not** a backdated creation
timestamp. Use separate observations for a proposal and its later adoption.
The example contains fabricated identifiers.

```json
{
  "version": 2, "authorized": true, "enterprise": "example",
  "observedAt": 25, "ingestedAt": 26,
  "inventory": [{"repo":"north/a","ordinal":1,"at":0,"enrolled":true,"team":"tools","size":1}],
  "windows": [{"at":0,"end":24,"status":"complete","reviewQueue":0,"saturation":0}],
  "dashboard": [{
    "at":2,"eventId":"candidate-1","target":"north/a","campaign":"repair","version":"1",
    "worker":"fix","workflow":"repair-fix","operation":"cycle-1","opportunity":"work-1",
    "inventory":true,"eligible":true,"considered":true,"selected":false,
    "deferred":true,"dispatched":false,"executed":false,"rejected":false
  }]
}
```

- `batches`: existing receipts for GitHub issues, PRs, reviews, timeline,
  workflows, jobs, assets and runners; enterprise events with `namespace:
  "github"` for shared identities. `cao.attempts` and `uas.recordings` also
  require batch `authorized:true`. Use the existing `workflow.info` adapter
  projection, not unrestricted trace payloads. Link by runtime repository,
  run and positive attempt only. UAS `usage.report` with a request ID can
  fill missing totals on completed attempts. Include complete per-phase
  reports only. Exporter must resolve other usage formats, missing requests,
  phase routing, partial traces and units upstream. Dashboard totals win.
- `inventory`: full upserts keyed by repository and event time; provide a
  positive private surrogate `ordinal` preserving source sort **and cell
  remainder** for the configured partitions. Never publish the identity
  map. Explicitly mark departed repositories unenrolled. `team`, `size`
  stratum, `archived`, `disabled` are optional. Dated roster and policy
  revisions are distinct from actual decision and execution receipts.
- `policies`: `{at,revision,cao,environment}`. `cao` is the resolved v1
  control-plane campaign subset with `gh-aw-version`, scope, inventory,
  defaults, campaign mode, enabled, targets, rollout and worker workflow,
  enabled and max-mode. Scope defaults to the control owner. Debug, standalone
  workflows, manual narrowing and target envelopes are not inferred.
  Presentation and publishing settings do not authorize work.
  `environment` has `control`, `budget` (credits since revision),
  `concurrency`, `reviewers`, optional boolean `admission` and `campaigns`
  keyed by campaign. Each needs `version`, `environment` (execution image
  or model revision), `workers` (worker-to-workflow map), `every` (hours)
  and `dispatches`. Optional `orchestrator`, `start` offset, `cooldown`,
  `perTarget`, `overhead` credits, `suspended`, `budget`, `reservation` and
  `concurrency` describe operational constraints, **not** extra `cao.json`
  keys. Wallet units are integer millicredits. See
  [fixtureControl](../../scripts/empirical/twin-reference.mjs) for an example.
  The differential test records four results from upstream `effectivePolicy`
  at the pinned SHA; the importer is not a general upstream validator.
- `dashboard`: one decision observation per opportunity and worker, including
  negatives. Record actual `mode`, `admitted`, `override`, `busy`, `rank`,
  `reason`, `actor`, `memory`, `model`, `session`, `tools`, `evidence`,
  `outcome` and explicit `pull` where known. Link `repository`, `run`,
  `attempt` separately from target. Use boolean stages and flags as in
  [the projector](../../scripts/empirical/twin-evidence.mjs); measures are
  nonnegative, durations in hours. `propensity` and `expectedAdoption` are
  probabilities, not scores. Never infer `accepted` from `success`.
  Supply an immutable `eventId` when identity changes during enrichment.
- `windows`: enterprise-wide campaign-decision coverage, half-open `at`
  through `end`, `complete`, `partial` or `unavailable`. Only assert complete
  after reconciliation through the end. A complete empty window means zero
  flows; missing or partial means no score. Optional end queue and saturation
  (fraction rejected) are daily observations. Use explicit zeros for measured
  fields, null/omission for unobserved ones.

All three clocks must precede the initialization origin. Reveal can use a
later knowledge clock for matured observations. Same-ID full replacements
use latest observation time; tied contradictions are quarantined. Keep the
same identity when retracting (`retracted:true`). Raw projected pages are
append-only; the prefix is not a correction archive. HMAC identities remain
linkable, not anonymous. Missing joins are quarantined, not fuzzy-matched.
One run linked to multiple opportunities is charged once; cross-campaign
value remains unidentified. Complete business outcomes and explicit closures
require linked adjudication **before** importing a resolved decision row.

## Smallest follow-up signals for gh-cao

No changes to gh-cao are included. Prefer bounded keyed facts with retention
and coverage metadata over prompts, source code or individual productivity logs.

| Signal | Question enabled | Cost / privacy | Identification gain |
| --- | --- | --- | --- |
| Inventory digest, visible count and exclusion counts per cell | Which repositories could participate? | Low / fleet shape | Eligibility denominator |
| Opportunity ID, rank, reason code and selection probability | Why this candidate? | Medium / priorities | Overlap and weighting |
| Deferred/rejected candidates with constraint code | Is capacity hiding demand? | Medium / queue pressure | Negative and censored examples |
| Effective policy hash, version, narrowed mode, budget and lease | Which policy actually ran? | Low / operational limits | Exposure and compliance |
| Explicit no-op and failure phase | Did a successful run help? | Low / failure class | Separate activation from usefulness |
| Stable opportunity-to-attempt and cross-campaign parent IDs | Duplicate work or complementarity? | Medium / linkage | Avoid duplicate credit |
| Output-to-proposal and adoption/rejection timestamps | Was a proposal used? | Medium / collaboration graph | Adoption and censoring |
| Aggregate intervention, review and repair minutes by team/window | Whose effort moved? | High / sensitive labor data; coarse opt-in only | Substitution and burden |
| Recurrence, incident and repair links with follow-up horizon | Did value persist? | Medium / incident sensitivity | Delayed harm and survival |
| Collection watermark, expected/received counts, loss and correction IDs | Is absence meaningful? | Low / retention metadata | Missingness, lag and valid zeroes |
