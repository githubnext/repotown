# CAO compatibility · offline projection v1

Reviewed `githubnext/gh-cao` at
[`e19a77b`](https://github.com/githubnext/gh-cao/tree/e19a77b04c6f7e961065594065085a05e27f87f9/server/internal/simulator).
Its [architecture](https://github.com/githubnext/gh-cao/blob/e19a77b04c6f7e961065594065085a05e27f87f9/docs/architecture-at-a-glance.md)
separates bounded observation from policy-governed execution, and review
from live output. The security workers are RepoTown inventions, not claims
about workflows installed by CAO. The earlier portfolio pins still identify
the worker contracts they modeled.

[Mapping](../../scripts/empirical/security-evidence.mjs) ·
[Synthetic fixture](../../test/fixtures/security-campaigns.json) ·
[Checks](../../test/security-campaigns.test.mjs). This is a projection of
selected fields at one cutoff, not an API server, git client or import of
production data. No network, identity lookup, deployment or active testing.

| Class | Simulator contract | Interpretation |
| --- | --- | --- |
| Direct | `history_workflow_runs_test.go`: repository, run, attempt, status and completion time | Count finished executions, including failure. In the reverse direction, `securityEvidence` projects metered worker executions through the existing v1 campaign receipt join. Namespace run IDs by week; synthetic attempt 1, milliseconds since synthetic origin, observed at settlement in hours. Start is approximate from usage, not an observed queue timestamp. No inferred acceptance. |
| Direct | `history_memory.go`: control `memory/<campaign>/dispatch-state.json` v1, `last_run.considered`, `decisions[].decision` | Considered and deferred counts are advisory. Absent memory, including never-written state, is unknown. It grants no rights. |
| Equivalent | `history_work_queue.go`: `work-queue/work-queue.jsonl`, v6 `previous` chain, `Work`, `Claim`, `ClaimCancellation`, `Completion` | Count unfinished work once across claim retries. Cancellation releases a claim. Completed queue work is neither accepted remediation nor deployment. Missing branch differs from an empty ledger. |
| Equivalent | `history_dependabot_alerts.go`: alert `number`, `state` | Count open manifest alerts, not distinct incidents. Dismissal or fixed state is not independent recovery. Aggregate portfolio alerts do not reconstruct individual GHSA histories. |
| Equivalent | `user_memberships.go`: active versus pending membership | A roster signal, not scope authorization, provider independence or human attendance. |
| Missing instrumentation | Cross-campaign condition key, private consolidation and validation lineage, human effort, ownership changes, deployment and independent retest linkage | Require explicit receipts before assigning credit. Missing values stay null; no denominator for never-observed demand. |
| RepoTown only | Latent arrivals, missed reports, imposed source families, actual repair success, matched counterfactual damage, customer-weeks | Score after the trial; excluded from execution exports and allocation. |
| CAO only | Git branch SHA and history retention, OAuth identity, pagination, dispatch claims, artifact URLs, reruns and exact GitHub run identities | Do not synthesize these from a weekly simulation. Ledger fixtures cover a structural subset, not arbitrary live protocols. |

The snapshot expects complete preselected arrays for one scope and time.
Its counts are not calibration data. The simulator itself labels alert and
membership populations structural fixtures, not empirical fits.
