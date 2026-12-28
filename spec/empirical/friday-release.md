# The Friday Release (ODD+D, in development)

## Purpose and patterns

How do release windows and human response schedules redistribute exposure and
work across an enterprise? Compare matched synthetic incident and ordinary-work
tapes. A smaller Friday exposure without faster verified recovery or with
growing unreleased work is not necessarily an improvement.

## Entities, state and scales

The model uses one hourly portfolio with two production repositories,
shared developers and runners, and a quarter-hour response desk. Separate
mixed and benign enterprises receive the same exogenous tape. The desk,
portfolio and incident records use a common minute clock. Each affected
service has a fixed customer population; overlapping incidents do not
multiply the population.

## Processes and scheduling

The portfolio advances one hour while the desk advances four quarter-hours.
Reports, triage, inspection, a separately authorized containment request,
containment work, repair, deployment and recovery verification are distinct.
The deployment freeze affects releases, not report intake or investigation.
Infrastructure and arrivals continue outside human shifts. Unfinished work
is retained at every boundary.

## Decisions and emergence

Synthetic reports and inspection findings, not private fault labels, drive
the desk and configured response policy. An authorized employee must perform
the approval task unless the selected policy explicitly delegates bounded
containment. A hold is not a repaired or verified deployment. Security work
uses the same portfolio workforce and capacity as ordinary development.

## Initialization and inputs

Start Friday 2026-12-18 at 16:00 UTC. Run 14 weeks: two warm-up weeks,
ten measured weeks and two follow-up weeks with no new independent arrivals.
Previously submitted release candidates may deploy during follow-up.
Each of the first 12 weeks contributes a routine release candidate and an
independent shared-infrastructure event. Candidate times rotate across 28
weekday × six-hour strata with seed-addressed offsets. A candidate's incident
starts only if its actual deployment occurs. Shared-infrastructure events
start at their scheduled time regardless of releases and affect both
application and platform populations until the shared incident is contained.
Reports and inspection
draws are keyed by seed and case, not by policy or execution order.

The paired clean enterprise uses the same exogenous work and observation
draws; release-triggered observations move with the actual deployment, and
reports actually submitted after a reopening can differ. The
inspection is concerning with assumed probability .9 for an incident and .1
for its benign twin. These are pedagogical signal rates, not calibrated
detector performance. Additional independent observations are scheduled
one and two weeks after the first report under either label. The configured
monitor reopens a cleared case only when fresh evidence arrives; every
inspection uses its own seed-addressed finding. Evidence arriving before an
inspection clears or after containment is recorded but not submitted again.
Three desk responders work 40 scheduled hours each
per week in the equal-budget local and follow-the-sun comparisons; a
continuous desk is incremental coverage. On-call responses incur the
portfolio's existing compensatory-rest accounting.

Compare continuous releases with a Friday 15:00 UTC cutoff, a weekday
09:00–17:00 UTC release window, and a window exempting classified low-risk
changes. A separate cutoff arm allows explicitly incident-labelled repairs
through the window. Response restrictions remain independent. Compare three
local desk shifts against three equally long follow-the-sun or overlapping
shifts; these also shift the two portfolio responders' calendars. A rotating
three-person on-call desk adds one continuously staffed slot rather than
redistributing the same hours; the portfolio authorization and verification
on-call assignment alternates weekly between Sam and Bea. A separate arm
closes the local desk and those two employees' calendars for one holiday. Other
arms shorten monitoring delay, combine automated triage with subject-scoped
autonomous containment, or reserve the existing compliance engineer for
security work. These are bundled, illustrative policies, not isolated causal
estimates for individual features.

Run eight fixed seeds and every declared arm once; do not stop early or
select a winner on these data. Compare matched seed differences. Report
unfinished cases at the follow-up cutoff. Sample sizes are too small for
credible organization-level p99 or CVaR estimates; do not report them as
stable estimates.

## Submodels and observations

Reuse the [production calendar](../portfolio.md), the
[Monday Morning](monday-morning.md) workload, the
[response desk](phishing-epidemic.md#reusing-the-desk) and
[enterprise provenance](silent-dependency.md). At minimum, report customer
exposure, censored response stages, unreleased and incident queues, developer
time and displaced work. Compare equal-labor staffing separately from
incremental coverage. Do not treat desk availability as maintainer,
approver or deployment-operator availability.

Exposure is the union of affected customer populations per service, counted
until containment or verified recovery. A clear inspection can leave an incident unresolved at the horizon if later
evidence is exhausted, arrives while the desk is still investigating, or is
itself cleared. Long-lived false negatives can saturate service-level exposure
and mask policy differences. Detection is the first
synthetic report, not independent proof of compromise. Incident stage durations use the
measured-onset cohort and may complete during follow-up; unfinished cases
remain censored. Workforce flow and queue counts are captured at the end of
the measurement period; follow-up queue and exposure are separate.
Each measured-onset incident also exposes its source, severity, scheduled
intake and observed stage timestamps; `-1` denotes a stage not observed by
the current horizon. Release intake is not deployment or discovery.
Unattended exposure counts customer-minutes when no desk responder is on
duty; it does not assert that every other defensive role was unavailable.
The [analysis script](../../scripts/friday-release.mjs) validates complete
arm/seed blocks and reports descriptive paired differences. It withholds
p95 and CVaR95 below 100 independent enterprise blocks and p99 below 1,000.
It also groups incidents by source, severity, and onset and discovery phase
in UTC, retaining censored recoveries. These groupings are descriptive, not
causal estimates; incidents within one enterprise are not independent blocks.

## Exploratory prototype check

The [pilot archive](friday-release-pilot.json) contains 96 synthetic
observations: twelve proposed arms and eight matched seeds at revision
`66ee98dba9415c0764d258e24556836410009b86`. This is a model check, not the
requested registered study or evidence about actual organizations. Inspect it
with `node scripts/friday-release.mjs spec/empirical/friday-release-pilot.json`.
Rerun the worker with `node scripts/study.mjs public/cracktro/studies/friday-release.json --jobs 3`.
The sample is too small to report credible p95, p99 or CVaR.

## Implementation status

The model and [worker](../../public/cracktro/studies/friday-release.js) are
exploratory and are not yet a registered study. The
[prospective recipe](../../public/cracktro/studies/friday-release.json) has
only been run as the exploratory panel above. Critical-path and earliest-feasible analysis,
explicit production-operator scheduling, forecast, interactive calendar,
Episodes integration and narrative have not yet been implemented. Deployment
uses the portfolio's pooled deployment capacity, not a separately staffed
human operator. Results from this prototype must not be presented as the
requested complete study.
This document is a design constraint, not a result or a completed study.
