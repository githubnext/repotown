# Structural audit: independent falsification and holdout boundary

The [Phase 2G.3 split](adoption-falsification.md) is historical. **All**
830001–830004 and 830101–830104 towns, including old controls, quarantine
and intervention arms, are now development. The same applies to every
public observation and reference distribution already inspected. Replaying
or relabelling a town does not restore blindness. Do not rerun calibration,
refit priors or select a model on these diagnostics.

## Development diagnostics

After the Studies checkpoint audit, `qualification(panels)` accepts only
development panels. It rejects the `challenge-regular` and
`challenge-compressed` blocks and their seeds (831201–831208), including
rows mixed into a development panel. Score synthetic challenges separately
after freezing the comparison; they are not external evidence.

Before reading **any** outcomes, `checkStructuralPanel(name, rows, spec)`
validates each supplied block: complete unique seed × arm coverage,
requested and resolved treatment, effective assignments, and the exact
input and population records rebuilt from the declared seed and treatment.
This reconstructs the design, not the trial. A consistent replacement
across all arms with recomputed fingerprints is still invalid. Only then
does the reducer check realized horizon, testing mode, production and seat
accounting. Manual
arms must not delegate or submit agent PRs; traditional testing must not
generate candidates. Within each regular and compressed grid, compare
manual outcomes to hazard ratio one at fixed quotation and compare A/E
to 15 minutes at fixed hazard. Never compare across intake schedules.
An incomplete design cannot earn internal qualification.
A contradiction is retained, never repaired or
excluded. These negative controls do not establish mechanism accuracy.

Keep the [strict direction tests](adoption-falsification.md) in
`predictions` on the unchanged native A–H block (830001–4): implementation falls, other
occupied work rises, initial faults per assessment rise, and offered seats,
unassigned seats and wait hours each rise. Contrast B−A, D−C, F−E and H−G;
test positive staffing interactions on clean merges within seed for both
prices. A tied or opposite four-seed mean refutes strict persistence here;
any missing denominator withholds the mean. Neither success nor failure is
independent workplace evidence. D5 requires a separate transfer model.

`stressTests` repeats those 26 tests separately at each regular and
compressed hazard × quotation point on the four spent seeds (830101–4).
Each `panels[name]` stores `deltas`, `counterexamples` and `missingSeeds`
indexed by the zero-based position in `predictions`. A null delta is
inconclusive, not a counterexample. Count failures across the 28 points
without pooling the repeated towns, ranking settings or selecting a
survivor. A missing panel is listed under `development.missingPanels`;
no absent point is counted as a success.

`studyQualification` scopes registered metrics only; zero use stays in
assignment effects. A row audit does not attest execution or replay.

## Prospective external reservations

No protected observations are supplied. Reserve these three **disjoint**
blocks before the next fit. A custodian must preregister a private manifest
of actual organization, repository, cohort, task and window IDs, measurement
definitions, exclusions and missingness, and record its digest before
outcomes are disclosed. `holdouts.preregistration.sha256` fingerprints
the public selection and disclosure `rules` only. It is **not** the
private `manifestDigest` (still null) or proof of an access history.
The following are selection rules, not data:

| Block | Withhold in full | Prediction to challenge |
| --- | --- | --- |
| Organization | First consenting eligible organization not used in any development source; all its repositories and windows | Transport of the PR opening-count distribution and outstanding unreviewed work |
| Time | First complete prospective seven-day window after freeze in a development organization; exclude overlapping follow-up and previously observed tasks | Next-window opening counts and elapsed first-verdict distribution, retaining censoring |
| Intervention | A different unseen organization’s first independently assigned reviewer-capacity change, including contemporaneous controls and the full pre/post windows | Change in outstanding unreviewed work relative to controls, with assignment and actual coverage recorded separately |

Freeze implementation, inputs, estimands, discrepancy measures, numerical
tolerances, prediction intervals and stopping rule before unsealing any
block. Reject overlaps, incompatible measurements, post-selection, missing
controls or an unverifiable access log. Do not substitute convenient
organizations or seeds. Report every failure and missing denominator,
including null and opposite effects. Spend the entire block on disclosure;
any revision requires new reservations. Synthetic seeds cannot fill these
slots. Without a sealed manifest and independent observations the empirical
and intervention decisions remain unqualified. History matching and
ABC-SMC remain blocked.
