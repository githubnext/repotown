# The Friday Release (ODD+D)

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
Both repositories designate Sam, Bea and Lee (UTC−05:00) as operators.
Each deployment hour requires one of them to be authorized and available,
independently of desk staffing and release-window exemptions. Their operator
hours compete with their other portfolio work, including any reconstruction
and runner-wait attempts. The rotating desk on-call policy does not itself
put anyone on call for deployments. Sam and Bea earn one hour of recovery
per hour worked outside their shifts. The separate desk rotation represents
extra reserved coverage, not a claim that a person works 168 hours straight.

## Initialization and inputs

Start Friday 2026-12-18 at 16:00 UTC. Run 14 weeks: two warm-up weeks,
ten measured weeks and two follow-up weeks with no new independent arrivals.
Previously submitted release candidates may deploy during follow-up.
Each of the first 12 weeks adds four overnight dependency updates to the
Monday Morning surge (hours 81, 105, 129 and 153), a release candidate and an
independent shared-infrastructure event. Candidate times rotate across 28
weekday × six-hour strata with seed-addressed offsets. A candidate's incident
starts only if its actual deployment occurs. Shared-infrastructure events
start at their scheduled time regardless of releases and affect both
application and platform populations until the shared incident is contained.
Reports and inspection
draws are keyed by seed and case, not by policy or execution order. One
predeclared sentinel (`case-3-1`) starts Friday January 15 at 14:00 UTC and
normally reports at 16:30; the faster monitor can change discovery, not onset.

The paired clean enterprise uses the same exogenous work and observation
draws; release-triggered observations move with the actual deployment, and
reports actually submitted after a reopening can differ. The
inspection is concerning with assumed probability .9 for an incident and .1
for its benign twin. These are pedagogical signal rates, not calibrated
detector performance. Additional independent observations recur weekly
through the horizon under either label. The configured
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

## Registered comparison

Run the [catalog entry](../../public/studies.json) and [worker](../../public/cracktro/studies/friday-release.js)
once on the ten new ordered seeds 112, 115, 118, 121, 124, 127, 130,
133, 136 and 139 crossed with all twelve [recipe](../../public/cracktro/studies/friday-release.json)
arms. No interim looks, seed replacement, policy selection or dropping
unfinished cases. This is an in-repository protocol, not external registration.
Primary contrast: Friday cutoff minus continuous, measured customer-minutes.
Nonnegative differences count against a reduction. Guardrails: unrecovered
cases at week 14, deferred repairs, benign holds, displaced ordinary releases,
backlog drift, overtime and defensive person-minutes. Compare emergency
exemption with cutoff; all other secondary comparisons use continuous. Use
2,000 percentile bootstrap draws of entire paired seed blocks, seed
`friday-registered-v1`, nominal 95% intervals. These are small-sample,
descriptive intervals, not multiplicity-adjusted tests. Do not report
enterprise tail losses below the thresholds below. The two historical pilots,
demo seeds 1 and 42 and the independent forecast are not study observations.

```sh
node scripts/study.mjs run friday-release --jobs 2 > friday.jsonl
node scripts/friday-release.mjs friday.jsonl
```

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
`batchSize` is deployments per active UTC date. `defensiveMinutes` sums
incident work, review, reconstruction and operator attempts in person-minutes
plus actual desk effort. `displacedDeployments` is ordinary deliveries in
the benign twin minus ordinary deliveries in the incident enterprise.
`operatorHours` counts attempted operator deployment hours, including attempts
that did not obtain an Actions runner. `operatorWaitHours` counts deployment
slots blocked by the operator gate, repository switching, shared deployment
capacity or runner contention; it is a sum across work items, not distinct
wall-clock time. Release-window waits are separate.
The [analysis script](../../scripts/friday-release.mjs) validates complete
arm/seed blocks and reports descriptive paired differences. It withholds
p95 and CVaR95 below 100 independent enterprise blocks and p99 below 1,000.
It also groups incidents by source, severity, and onset and discovery phase
in UTC, retaining censored recoveries. These groupings are descriptive, not
causal estimates; incidents within one enterprise are not independent blocks.
It additionally groups onset and discovery in the hour immediately before
and after weekday 09:00 and 17:00 UTC and Friday 15:00 UTC. These are fixed
reference boundaries, not all employees' local shifts; the windows can
overlap other phase groups and are not estimates of a causal discontinuity.

The forecast dashboard preset and CLI run the same registered worker and forecast
kernel with matched enterprise seeds:

```sh
npm run build
node scripts/build.mjs --check
node scripts/study.mjs forecast public/cracktro/studies/friday-release-forecast.json --jobs 2 > friday-forecast.json
```

Its fixed eight-block stress design compares continuous operation with
on-call, overlapping shifts, faster monitoring, bounded autonomous
containment and protected capacity.
Contrasts are whole-policy differences, not smooth per-hour marginal returns:
the on-call arm adds coverage, while overlap changes desk and portfolio
calendars under the same scheduled desk hours. Monitoring changes delay and
protected capacity changes a worker's allocation. Exposure, backlog,
portfolio human-hours, desk service minutes and unrecovered cases are
contrasted separately; desk minutes are not included in portfolio human-hours.
The measurement
boundary still freezes workforce and backlog outcomes at week 12, whereas
recovery continues through week 14. Forecast intervals and tail summaries
from eight synthetic blocks are exploratory, not reliable tail estimates or
calibrated forecasts; the design is not the final registered experiment.

For an in-process replay, `fridayPair(...).explain(caseId)` flushes the
current desk and deployment spans and returns observed detection,
acknowledgment, containment and recovery events where available. Each stage
includes the recorded causal intervals from the incident signal, with
overlaps and unexplained time preserved. `activity` instead joins the
signal's observed descendants at the current cutoff so that an unresolved
case still has a bounded timeline. Its cutoff is a synthetic observation,
not a completed response or proof that every activity delayed recovery.
Reading an explanation does not itself advance the simulation. These
records are a foundation for investigation, not a critical path or an
earliest-feasible response.

Open `/friday-release.html` from the portfolio's **Security calendar**
link to compare two policies at a synchronized hourly cutoff. The worker
runs the paired model locally; the slider shows the preceding hour's
scheduled coverage, queues, deployments and exposure alongside the case's
observed timeline. Its UTC week grid summarizes six-hour blocks up to the
selected cutoff; selecting a block rewinds both arms. Ongoing recorded spans
are clipped at the selected cutoff. The view does not yet integrate Episodes
or reconstruct critical paths and earliest feasible responses.

Replay a synthetic incident under two policies at the same cutoff with:

```sh
node scripts/friday-release-replay.mjs --seed 7 --case case-5-1 \
  --policy continuous --policy sun --hours 2352
```

The JSON contains each arm's stage explanation and case-related event
timeline. `not-observed` means the case had not started by the cutoff;
release-triggered cases can start at different times or not start in an arm.
The `-1` case in each week is an independently scheduled infrastructure
incident, while `-0` follows a release candidate. This is the headless
counterpart to the exploratory calendar, not Episodes integration.
Add `--calendar` to include one hourly frame per arm: scheduled local
operator hours, desk coverage in person-minutes, queue counts at the end of
the hour, deployments during the hour and customer-minutes exposed during
the hour. Scheduled coverage does not guarantee availability after competing
work, recovery or authorization checks. Unlike the reported study outcome,
frame exposure includes warm-up. Capturing a full horizon is slower and
produces substantially more output.

## Exploratory prototype check

The [pilot archive](friday-release-pilot.json) contains 96 synthetic
observations: twelve proposed arms and eight matched seeds at revision
`66ee98dba9415c0764d258e24556836410009b86`. This is a model check, not the
requested registered study or evidence about actual organizations. Inspect it
using the analysis script at that revision. That historical model did not
include explicit production operators and cannot represent the current model.
Rerun the current worker with
`node scripts/study.mjs public/cracktro/studies/friday-release.json --jobs 3`.
The separate [operator pilot](friday-release-operators-pilot.json) contains
the same twelve arms and eight seeds at revision
`bd10bf3089b68a145e24e5d8859df0fe364872eb`. Analyze it with
`node scripts/friday-release.mjs spec/empirical/friday-release-operators-pilot.json`.
In this exploratory model operator wait is summed across queued changes;
the large total can exceed the observation horizon and does not mean a
single operator was waiting continuously.
The sample is too small to report credible p95, p99 or CVaR.

Neither pilot includes the registered weekday demand, sentinel, third
operator, recurring evidence or recovery policy. Neither is pooled with
the registered observations.
