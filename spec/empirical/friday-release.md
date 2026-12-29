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

**Exploratory human decisions, outside the registered panel.** Choose
**Discretionary review** in the calendar or `--policy discretionary` in the
replay. After completing her authorization work, Bea uses the
[Trusted Maintainer](trusted-maintainer.md) `securityReview` choice to
either proceed or ask Sam to cross-check. An independent check is a real
security work item; it must consume Sam's time and pass the same authority
gate. Episodes records the choice, context, grants and subsequent work.
Inputs are a neutral trust prior (.5), no external pressure, Bea's work
streak at service divided by eight and other pending authorizations divided
by eight (both capped at one). Verification, literacy, vigilance and
authority sensitivity use the Trusted Maintainer values .95, .9, .95 and
.45; there is no delegation. The draw uses seed, repository, actor and
subject, never the private incident label. This is a sensitivity analysis,
not a change to the registered approval rule.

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

### Registered results

The [120 observations](friday-release-registered.json) come from the
[frozen protocol and worker](https://github.com/githubnext/repotown/tree/3bb3801961e6ebeb958be56078e1901ace4435d5).
Reproduce the analysis with
`node scripts/friday-release.mjs spec/empirical/friday-release-registered.json`.
After a worker initialization timeout the panel was restarted with
per-trial checkpoints, retaining the same ordered design. No partial run
was pooled with the completed panel.

**The cutoff reduced measured exposure but left more repairs unfinished.**
Mean exposure fell from 25,926,000 to 24,441,000 customer-minutes, a
paired difference of -1,485,000 (95% interval -2,787,000 to -385,350).
Eight of ten enterprises improved. The cutoff also left 19.4 more items
open at week 12 and 30.2 more after follow-up. Monday backlog averaged
140.69 instead of 127.85; growth between the first and last Mondays rose
by 14.5 items. The cutoff deferred 0.6 more fixes and used 699 fewer
defensive person-minutes, with 0.9 fewer benign holds and no overtime
change. Ordinary deliveries fell by 15.3 even though the gap to the
**also restricted** benign twin narrowed by 5.3.

The table shows **mean paired changes per enterprise**. The emergency
exemption is relative to the cutoff; all other rows use continuous
releases. Open work and ordinary deployments cover the measurement period;
unverified cases are counted after follow-up.

| Policy | Million customer-minutes (95% interval) | Open work | Ordinary deployments | Unverified cases |
| --- | ---: | ---: | ---: | ---: |
| Friday cutoff | -1.49 (-2.79 to -0.39) | +19.4 | -15.3 | +1.3 |
| Staffed-window release | -2.20 (-4.13 to -0.39) | +61.5 | -48.9 | +3.1 |
| Risk-dependent release | -1.54 (-2.76 to -0.49) | +1.1 | +1.2 | +0.2 |
| Emergency repair exemption vs cutoff | +0.63 (-0.02 to +1.38) | -10.0 | +1.5 | -6.7 |
| On-call desk | -10.19 (-11.49 to -8.95) | +3.0 | -1.8 | -0.4 |
| Follow-the-sun | -1.59 (-2.44 to -0.78) | -20.7 | +15.8 | -2.4 |
| Overlapping shifts | +0.37 (-0.92 to +1.71) | -27.6 | +22.8 | -1.8 |
| Holiday | +0.47 (-0.65 to +1.56) | +5.9 | -5.8 | +0.2 |
| Autonomous monitoring | -0.73 (-1.28 to -0.22) | +1.7 | -0.5 | -0.1 |
| Autonomous containment | -3.49 (-4.92 to -2.15) | -9.6 | +9.1 | -0.9 |
| Protected capacity | -6.45 (-10.29 to -3.64) | +60.2 | -46.2 | -5.4 |

All 150 continuous and 145 cutoff incidents were detected, acknowledged
and contained. Mean minutes from onset to those stages were 267, 1,546
and 3,263 under continuous releases versus 272, 1,434 and 3,044 under
cutoff. Only 96/150 and 78/145, respectively, reached verified recovery.
Exempting repairs brought all 146 measured cases to verification in that
arm, not necessarily the same cohort. On-call added 30.2 overtime hours
on top of its reserved desk coverage. At equal scheduled desk hours,
follow-the-sun reduced unattended exposure by 10,270,500 customer-minutes
but increased total authorization waiting by 12,922.5 minutes. Moving the
desk does not guarantee the right approver is free.

**Supplementary timing analysis.** Of 144 shared cases, 44 came from
releases. Their mean intake-to-deployment delay grew by 9,345 minutes
under cutoff. Six cases appeared only under continuous releases and one
only under cutoff. Across the 144 pairs discovery latency did not change,
and discovery-to-containment fell by 155 minutes on average. Among the 77
pairs verified in both arms, containment-to-verification took 9,122 more
minutes on average under cutoff. For the 100 matched infrastructure cases
the two arms differed in mean time to containment by just 1.8 minutes.
Lower aggregate exposure is not evidence of uniformly faster response.

The fixed Friday incident gives a clearer comparison than pooling all
Friday reports. For `case-3-1` all ten pairs reached verification. The
mean time saved relative to continuous releases depended on the stage:

| Change | Detection | Acknowledgment | Containment | Verified recovery |
| --- | ---: | ---: | ---: | ---: |
| Friday cutoff | 0 h | 0 h | 0 h | -195.4 h |
| Faster monitor | 2 h | 66 h | 1.3 h | -22.4 h |
| Follow-the-sun | 0 h | 63.5 h | 10.1 h | 197.5 h |
| Rotating on-call | 0 h | 63.5 h | 62.7 h | 197.4 h |

Positive values here mean **earlier** (the negative of the analyzer's
`matchedTiming.fridaySentinel` differences, converted to hours). Moving
the first report from 16:30 to 14:30 let the desk acknowledge it before
closing, but did not move the authorization and deployment shifts. The
two staffing changes saved the same time at acknowledgment but not at
containment. These are conditional results for one scheduled incident
per enterprise, not an average over incident times.

The continuous arm had only one discovery in the hour before Friday 15:00
UTC and five in the hour after. Around weekday 17:00 UTC there were 15
before and nine after, with mean onset-to-containment times of 5,544 and
3,613 minutes. These small, differently composed groups cannot establish
a causal jump. Ten blocks also cannot support the registered tail estimates.

## Current-engine replay and exploratory verification

```sh
npm run build
node scripts/study.mjs run friday-release --jobs 1 > friday-replay.jsonl
node scripts/friday-release.mjs friday-replay.jsonl
node scripts/incident-sensitivity.mjs friday-release friday-replay.jsonl
```

At `84e69f2c` (Node 26.15.1) all 120 rows, including incident milestones,
matched the registered observations. The cutoff again saved 1,485,000
customer-minutes on average over ten pairs but left 30.2 more open items
after follow-up. This reuses the original seeds; it adds no independent
evidence for the tails and does not repeat the forecast.

**Exploratory, ten additional trials.** On the continuous schedule, enable
the discretionary verification rule described above. Cumulative authorization
wait increased in every enterprise (mean 4,126.5 to 6,148.5 minutes).
Exposure rose in nine of ten, from 25,926,000 to 28,236,000 customer-minutes
on average. Benign holds fell from 8.6 to 8.4, with only one pair changing.
This tests the cost of the modeled second check under shared staffing,
not whether independent review prevents real incidents.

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
The supplementary `matchedTiming` decomposition joins incidents by seed
and case ID, checking scheduled intake, source, severity and independent
onset. It reports the number entering only one measurement cohort, then
separates intake-to-release, onset-to-discovery, discovery-to-containment,
and containment-to-verification differences for pairs with both endpoints.
These conditional means do not recover effects on censored or displaced cases.
`monday` is mean open work at Monday 09:00 UTC. `mondayDrift` is the last
minus the first of ten such samples, so divide by nine for the average
weekly change. `fatigue` sums each human's most recent consecutive work
streak, not a medical measure. Active service is counted in minutes or
hours, not currency. The three regular desk schedules each reserve 120
person-hours/week; on-call adds 168 hours of standby coverage weekly. A
reserved hour is not automatically counted as an hour of service.

The forecast dashboard preset and CLI run the same registered worker and forecast
kernel with matched enterprise seeds:

```sh
npm run build
node scripts/build.mjs --check
node scripts/study.mjs forecast friday --jobs 2 --checkpoint friday-progress.json > friday-forecast.json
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

### Independent stress projection

The [48-path forecast](forecast/v1/friday.json) uses the same model revision
as the registration. Each row is the mean shift from continuous operation
over eight independent matched blocks. Intervals here use the forecast
kernel's block-normal method, not the registered paired bootstrap.

| Intervention | Change in million customer-minutes (95% interval) | Open work | Human hours | Desk minutes | Unrecovered |
| --- | ---: | ---: | ---: | ---: | ---: |
| On-call | -8.18 (-9.82 to -6.53) | +5.38 | +10.75 | -28.13 | -0.25 |
| Overlap | -1.10 (-2.08 to -0.12) | -24.75 | +20.88 | +202.50 | -1.13 |
| Monitoring | -0.79 (-1.31 to -0.28) | +1.13 | +2.38 | +35.63 | 0 |
| Bounded containment | -2.25 (-3.68 to -0.81) | -8.88 | -10.88 | -1895.63 | -0.13 |
| Protected capacity | -4.31 (-6.71 to -1.90) | +61.00 | -244.63 | -1078.13 | -5.00 |

The on-call policy projects about 4,867 fewer customer-minutes per extra
scheduled desk hour over ten measured weeks. This is a bundled comparison:
it also changes who can authorize work after hours. Overlap redistributes
the existing hours instead. The protected arm's lower active labor and
larger queue are consistent with work displaced, not free capacity. Fewer
deployed candidates can also mean fewer incidents enter the cohort.

For an in-process replay, `fridayPair(...).explain(caseId)` flushes the
current desk and deployment spans and returns observed detection,
acknowledgment, containment and recovery events where available. Each stage
includes the recorded causal intervals from the incident signal, with
overlaps and unexplained time preserved. `activity` instead joins the
signal's observed descendants at the current cutoff so that an unresolved
case still has a bounded timeline. Its cutoff is a synthetic observation,
not a completed response or proof that every activity delayed recovery.
Reading an explanation does not itself advance the simulation.

## Investigate a case

The replay's `critical` object uses the shared provenance
`temporalCriticalPath(rows, from, to)`. Starting at the signal, follow only
explicit causal edges to a completed milestone. At a join of required inputs
the last finished prerequisite binds, using the end of each recorded span,
not its later flush time. Equal finishes retain alternative event IDs; the
display prefers a concrete decision over a concurrent wait, then greater
path depth and then lower ID. This is one observed critical chain, not an
estimate of time saved by deleting a node. Handoffs and wait intervals are
counted once. Hourly portfolio events mark slot starts; work, review, CI and
context reconstruction consume a slot, and a completion becomes actionable
at the next boundary. The `delays` partition separates initial discovery,
corroboration, triage, inspection, escalation, authorization, containment,
repair, review, deployment and verification. Unobserved endpoints have no
completed critical path. Use the full `activity` and `episodes` traces to
inspect parallel contributions, nonbinding branches and unfinished waits.

`earliest` is an **isolated, earliest-dispatch replay** under the configured
dispatch algorithm. Start a fresh enterprise at the same calendar origin,
fix actual incident onset (including any release delay), retain report
times, inspection draws, shifts, absences, roster, access, handoff, rest,
CI and release rules, and admit no competing work or other incidents.
Execute the same desk and portfolio at the first eligible slots through
the same cutoff. It is feasible in that isolated system, not a global
optimum over arbitrary schedules, a promise about the loaded enterprise,
or a bound when prior work changes context, duty rotation or decisions.
Reopening still requires fresh evidence. A missing time means the replay
did not reach that stage. It never replaces the actual observations.

Open `/friday-release.html` from the portfolio's **Security calendar**
link to compare two policies at a synchronized hourly cutoff. The worker
runs the paired model locally; the slider shows the preceding hour's
scheduled coverage, queues, deployments and exposure alongside the case's
observed timeline. Its rolling seven-day UTC grid summarizes six-hour blocks up to the
selected cutoff. Select a block or a timeline timestamp to rewind both arms
to the end of the corresponding hour. Handoff entries show both responders.
Ongoing recorded spans
are clipped at the selected cutoff. **Episodes** uses the Layers investigation
controls and audience-filtered causal graph, including grant and release
ancestors. Rewinding limits both columns and their evidence selectors.
**Explore** in the study and forecast opens this same calendar with the
selected policy, seed and horizon. The [Cracktro story](https://githubnext.github.io/repotown/cracktro/#com-friday-release)
runs the study worker alongside an illustrative town.

For the demonstration seed 42, `case-3-1` begins Friday January 15 at
14:00 UTC. First report 16:30; the second arrives at 17:15 after the local
shift has closed. The first report got 30 minutes of triage, but recognition
requires both. The binding report waits 63 hours 45 minutes for Monday
09:00. Triage and inspection finish by 10:45. Dispatch, context switching,
authorization and containment take until 15:00. Even in isolation the local
desk cannot contain before Monday 14:00 under this policy. The extra on-call
rotation handles the handoff and contains by Saturday 00:00, 63 hours sooner.
Neither hold demonstrates that the repair has deployed.

Replay a synthetic incident under two policies at the same cutoff with:

```sh
node scripts/friday-release-replay.mjs --seed 42 --case case-3-1 \
  --policy continuous --policy oncall --hours 2352
```

The JSON contains each arm's stage explanation and case-related event
timeline. `not-observed` means the case had not started by the cutoff;
release-triggered cases can start at different times or not start in an arm.
The `-1` case in each week is an independently scheduled infrastructure
incident, while `-0` follows a release candidate. This is the headless
counterpart to the calendar.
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
