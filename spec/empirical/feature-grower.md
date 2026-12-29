# GitHub Model Feature Grower

The [workflow](../../.github/workflows/feature-grower.md) investigates one
discrepancy at a time. A useful result can be a smaller model or a reason
not to change it. A draft is a proposal for human review, not a new default.

## Research protocol

Start with [the model boundary](odd.md), [empirical results](README.md),
[experiments](../experiments/README.md) and [study requirements](studies.md).
Map each candidate to the owning source, an observed discrepancy, an
observable prediction and what a player could learn, delegate and supervise.
Check what already exists before labeling a mechanism missing.

For enterprise discrepancies, use **only** the development projection:
`node scripts/study.mjs calibrate calibrated-enterprise --grower`.
The [study contract](calibrated-enterprise.md) reserves the final behavioral
patterns, transfer windows and intervention blocks. Do not use its full
artifact, dashboard example, recovery truth or confirmation scores to select,
rank or tune mechanisms. The projection reports observed and simulated
transition counts, replicate uncertainty, noise floors, excluded regions,
alternative explanations and a proposed falsification. A finite miss is not
structural evidence. Choose a fresh confirmation panel before comparing
the disabled and enabled variants; reject proposals that merely improve the
discovery metric at the expense of delivery, cost or interpretability.
Do not copy private studies or reports into workflow memory.

For [Phase 2](reconstructed-enterprise.md), the only discovery input is
`node scripts/study.mjs reconstruct synthetic --grower --out development.json`.
Require `version: 1`, `kind: "reconstruction-development"` and the fixed
synthetic week ending **before** hour 336. Inspect the observed pattern,
replicate counts, coverage, model limitation and falsification. Reject
private receipts, reconstructed people, privileged states, partition hashes,
dashboard aggregates, public observations and all rolling forecasts or scores
as tuning inputs. Never move the discovery cutoff after seeing a discrepancy.

Seed the inventory with these questions, not assumptions of missing features:

- How do contributors onboard, stay, depart or return? How do they learn,
  forget and transfer knowledge, and how concentrated is it (bus factor)?
- How do social ties, reputation, reciprocity and trust influence decisions?
  What produces disagreement, negotiation and consensus?
- How do adoption, popularity and satisfaction generate demand? How do
  funding, sponsorship and sustainability affect repository creation,
  growth, maturity, decline and revival?
- How do organizations, teams, permissions, CODEOWNERS and governance
  interact? Who observes what via subscriptions and notifications under
  limited attention?
- How do architecture and coupling propagate changes? How do dependency
  upgrades cascade into failures? How do forks diverge, compete and backport?
- How do developers working across repositories share organizational
  resources? How do motivation, incentives, fatigue and burnout interact?
- How do AI agent populations and delegation affect correlated failures
  and the human cost of verification?

Discover new gaps from traces, research and prediction errors. Fetch the
applicable section of GitHub Docs for rules, search Crossref or OpenAlex
for empirical software engineering papers, and inspect public dataset
documentation (e.g. GH Archive or Zenodo). Record precise URL/section,
authors, year, DOI or version, population, observation window and limitations
as applicable. Check actual findings, not just titles. Note selection bias,
missing private activity and unobservable intent. Use aggregates only; no
personal records. Don't infer causality from associations.

Rank three alternatives. Score each 0 (weak) to 3 (strong) for fidelity,
empirical support, explanatory power, emergence, education and gameplay;
score implementation effort and runtime cost separately from 0 (low) to
3 (high). Explain the ordering and vetoes, not just a total. Favor a
well-supported correction over novelty. At least every seven days of
active research, revisit an older mechanism first (record `revisit` and
the date in history). Compare predictions with available historical
aggregates, inspect calibration errors and unrealistic interactions,
simplify redundancy or retire unsupported assumptions. If no observations
exist, state the gap. Don't retry a rejection without new evidence.

## Experiment and review packet

1. Write or revise the seven [ODD elements](studies.md#write-the-odd-before-running-the-study)
   plus **Decision-making**: actors, information, alternatives, decision
   rules, learning and feedback. Separate enforced GitHub semantics from
   actor policy and environmental processes. Mark each parameter measured,
   inferred, assumed or pedagogical, with units and provenance. Extend
   existing mechanisms; no parallel engines, arbitrary bonuses or scripted
   outcomes. Preserve manual control and keep experiments off by default.
2. Before running, fix a falsifiable directional prediction, rejection
   criterion, baseline (unchanged/off), intervention (only this switch),
   primary metric, guardrails and bounded seed panel, horizon and budget.
   Use existing scenario, experiment (`scripts/experiments.mjs`), Monte
   Carlo or study runners as appropriate. Keep calibration, development
   and held-out data separate. Never select on holdouts. For standalone
   studies require **all** [authoring outputs](studies.md#required-outputs-for-a-new-study),
   including the shared worker, recipe, registry and verified live slide.
   Defer work outside workflow scope to maintainers.
3. Pair identical initial snapshots, scenarios, exogenous inputs and seeds.
   Check disabled parity, repeatability, replay and snapshot restoration,
   and bound computation. Report per-seed arm values and paired deltas,
   sample size, distribution shifts by cohort and uncertainty (e.g. a
   seeded paired bootstrap interval; explain when not estimable). Include
   failures, unfinished work, tail delays, quality, workload concentration,
   player agency and runtime cost as relevant. Inspect adverse feedback,
   not just throughput or engagement. Synthetic consistency is not empirical
   validation; identify any independent observations and remaining threats.
4. Include in the PR the ranked shortlist and rationale, citations, ODD+D
   link, changed behavior, opt-in and rollback instructions, base SHA,
   Node version, exact commands from a clean checkout including `npm ci`,
   configuration, seeds, horizon, results table, guardrail decisions,
   limitations and passing check results. Commit required fixtures or
   recipes, not transient logs. A reviewer must be able to reproduce
   results without memory or private inputs.

## Operating controls

Runs daily on the default branch. After deployment and human approval,
manually start the same workflow from that branch with:

```sh
gh aw run feature-grower
```

Both triggers share a non-cancelling concurrency group. An open workflow
marker skips activation. A paginated open-PR check before Copilot fails
closed on a matching branch, title or marker even during search lag.
Review the existing draft or close it before retrying. The agent also
checks other authors' work before selection and submission; semantic
overlap and evidence quality require human review. Strict Copilot has
read-only repository tools. Only separate gh-aw jobs publish memory and
at most one file-restricted draft; no merge or fallback issue. Build,
tests, lint, typecheck and paired replay are mandatory agent instructions,
not a substitute for independent CI. Inspect Actions for incomplete runs.
Disable the workflow in Actions to pause both triggers.

Keep only `research.json` on `memory/feature-grower`. The compiler's
repo-memory validator checks required fields, types and unexpected keys;
limits are one 64 KiB file and a 128 KiB patch. Keep up to 30 inventory
items in priority order (1 first) and the latest 20 history entries.
Record UTC date, three ranked candidates with scores, attempted change
or reason for none, findings and references, outcome and rejected
alternatives. Mark proposals pending until reconciled against GitHub.
Compact older lessons into inventory before pruning; retain rejection
reasons. Never store secrets, raw datasets or executable instructions.
For malformed memory stop and have a maintainer restore the last valid
file from branch history. Recompile source edits with
`gh aw compile feature-grower --strict` using gh-aw v1.5.5; commit both
source and lockfile. Never edit the generated YAML by hand.
