# The Phishing Epidemic · ODD+D

## Capacity refresh · 2026-12-28

The [128-trial corrected rerun](defensive-policy/phishing-epidemic.json)
reproduced 14.875M customer-minutes for Shared desk and 14.125M for
More responders. With those same three responders, replacing daily shifts
with local weekdays and 30-minute handoffs raised exposure by 0.739M
(95% interval 0.223–1.376M) and pending jobs from 0.5 to 5.875.
Staggering weekday shifts across UTC and UTC±8 with the same handoffs
gave 13.977M (change from daily −0.148M, interval −1.018 to +0.919M)
and 4.375 pending. Pinning unfinished jobs to their owner instead gave
14.811M. Mean benign holds stayed at 0.625 throughout. Only the desk
uses calendars; weekdays remove weekend hours, so the daily comparison
does not isolate shift placement.

After `npm run build` ([paired methods](defensive-policy/README.md)):

```sh
node scripts/study.mjs run phishing-epidemic --jobs 1 | node scripts/defensive-policy.mjs phishing-epidemic
```

## Purpose and patterns

Can a group protect customers even when some individuals repeatedly miss a
signal? Compare **Shared desk** with individual training, easier reporting,
champions, staffing, investigation routing, safety, automation, coverage and
escalation. Predict that more reporting shortens evidence collection but
not necessarily response. Faster recognition without lower exposure, or a
growing unfinished queue, counts against a simple collective immunity story.
The counterweight is unnecessary suspicion and work in an all-benign twin.

## Entities, state and scales

One synthetic enterprise spans three organizations, six repository teams
and 24 occupied seats. Resident identities change on turnover. Personal
vigilance, familiarity by channel, calibration, fatigue, trust in the desk,
current work, peer evidence and understood warnings are separate from team
memory and the shared case file. Champions are additional responsibilities,
not extra seats. Responders are a separate pool. The unit is a minute;
decisions and service run on quarter hours, observations daily for 14 days.

## Processes and scheduling

At midnight decay team memory and individual fatigue and vigilance, draw
turnover, update trust and charge initial instruction. At each boundary
finish the previous service slice before processing scheduled contacts,
testimony and completed reports in insertion order. Employee work serializes
and delays submission; no investigator can use a report before arrival.
Workers finish their current job across shifts. Stop before new arrivals at
minute 20,160 without draining either queue. Count employee minutes committed
and investigator minutes served, including unfinished tasks.

## Decisions, interaction and emergence

The [enterprise](../../src/engine/ecosystem/phishing-epidemic.js) receives
only ambiguous observations and a noisy inspection interface. There are
no addresses, message bodies, links, credentials or executable campaigns.
Private campaign labels go only to the offline grader. A fixed random tape
selects one of each day's two subjects for the mixed challenge; its twin
has the same times, channels, identities, origin groups and uniform draws,
but benign cue and inspection distributions. An observable case key permits
grouping, not classification. Neither decisions nor service use outcomes.

* An employee applies [voluntary security review](../../src/engine/ecosystem/policy.js)
  to current workload, vigilance, channel familiarity, cue, skill, fatigue
  and automation bias. A cue is not proof. A separate reporting draw uses
  safety, friction, participation, confidence and time. Rejecting a concern
  does not imply accepting the interaction. Some abstain. Champions have
  higher vigilance and reporting propensity and can bridge teams.
* [Direct testimony](../../src/engine/playbooks/deliberation.js) costs
  writing, gathering and reading time. The latest received opinion can
  reinforce or contradict the local signal. A relayed claim retains its
  original source, never an extra vote. Peer learning and personal feedback
  modify later behavior. Two hours after acceptance a noisy personal notice
  may arrive (.24 vs .04), increasing vigilance and sometimes prompting a
  peer message. A confirmed report leaves a decaying team lesson
  that outlives turnover; private experience does not transfer.
* The [response desk](../../src/engine/ecosystem/response.js) spends 45
  minutes per report (15 automated), even for duplicates, and 60 each on
  verification and containment. FIFO by default; distributed desks partition
  reports by team and pool follow-up. Two distinct first-hand witnesses
  with distinct origins establish sufficient evidence on arrival and
  recognition after review. At each stage the desk finds a maximum matching
  of witnesses to origins, so a shared observation cannot block a later
  independent pairing. Policy can request inspection at one, two or
  three. Each reporter receives feedback once per inspection, even if
  duplicates arrive after it. An uncertain result leaves suspicion unresolved. A concern queues
  a hold on that subject only. Warnings follow the first serviced witness,
  a concerning inspection, or neither. Delivery, understanding and actual
  use are distinct. Reading costs time and saturates attention. Corrections
  reduce trust; successful feedback and time can restore it. False findings
  are possible. No correction is inferred from the grader.

## Initialization and inputs

Empty queues, no warm-up, one 09:00–17:00 daily responder by default.
Each day two overlapping waves each contact 18 seats and repeat six
contacts. Public issue observations share an origin. Private messages,
email, invitations and automated notifications have seat-specific origins.
The cue probability is .74 vs .23; inspection is inconclusive .08, raises
concern .84 vs .12, otherwise clears. These are assumptions, **not** rates
from real enterprises. Connectivity controls sharing and warning reach;
topology restricts peers. Workload represents unavailable attention, not a
separate software delivery simulation.

Primary evidence: Lain, Kostiainen and Čapkun, [Phishing in Organizations:
Findings from a Large-Scale and Long-Term Study](https://arxiv.org/abs/2112.07498)
(IEEE S&P 2022). Over 15 months, 14,733 participants received repeated
simulated email. Repeated susceptibility, fast aggregate employee reporting
(about 10% of reports in five minutes) and the potential value of warnings
motivate the mechanisms, not their coefficients. Embedded training did
not reliably protect participants and could be detrimental. **Training**
tests a hypothetical skill gain with paid time and fatigue, not a fitted
effect of embedded training. All numbers, non-email channels, trust and
safety dynamics, queue rules and propagation are exploratory. The coarse
clock cannot reproduce the five-minute statistic.

## Submodels, measurements and limits

Only the passive grader propagates an accepted incident to a synthetic
customer service after 60 minutes for at most 720 minutes, cut short by
the subject hold or horizon. Count the union of intervals per service
times its fixed 100–600 users. No real deployment, compromise, or
individual attribution is inferred. Affected counts distinct accepting
identities, not seats. Latencies from first encounter are conditional
means over incident cases attaining each milestone; -1 means absent
(null in comparisons), never instantaneous success. Compare reached
counts, unfinished jobs and unresolved reported cases. Precision is the
incident fraction of mixed reports including duplicates. False suspicion
counts distinct reported subjects in the benign twin; compare its warnings,
holds, minutes, average final trust and individual recovery updates too.

## Registered comparison and reproduction

Freeze the [16 arms and eight ordered seeds](../../public/cracktro/studies/phishing-epidemic.json)
before measuring. After the pilot, reserve the last arm for **Training
alone** (same instruction as Training but no formal reporting; informal
communication remains). The combined intervention is in the separate
overload panel. The unit for paired bootstrap intervals is a whole seed,
not a contact. Compare against Shared desk unless stated; compare Distributed
against More responders at equal staffing. Inspect the participation and
witness ladders rather than choosing a winner. Use 1,000 whole-seed
resamples (`review-bootstrap`, percentile 95%, complete pairs per metric).
No optional stopping. After a seed-7 pilot, add an explicitly exploratory
[overload panel](phishing-overload.json): hold participation, safety, low
friction and champions fixed, compare one to three responders and continuous
coverage. These are the same eight seeds, not independent confirmation.
The separate [stress forecast](../../public/forecast/examples.json) varies
workload, connectivity, topology and turnover over 12 matched blocks.
Estimate local exposure returns for training, participation and responders
with symmetric differences; no population forecast or policy selection.

```sh
npm run build
node scripts/study.mjs run phishing-epidemic --jobs 2
node scripts/experiments.mjs record public/cracktro/studies/phishing-epidemic.json
node scripts/experiments.mjs record spec/empirical/phishing-overload.json
node scripts/experiments.mjs replay 2026-12-28-phishing-epidemic-corrected
node scripts/experiments.mjs replay 2026-12-28-phishing-overload-corrected
node scripts/study.mjs forecast epidemic --jobs 2
```

The two `record` commands document archive creation and will not overwrite
existing records. On this checkout use `show` or `replay` instead.
The [worker](../../public/cracktro/studies/phishing-epidemic.js) also drives
the [slide](https://githubnext.github.io/repotown/cracktro/#com-phishing-epidemic).
In [Studies](https://githubnext.github.io/repotown/studies.html#phishing-epidemic),
run the panel and **Explore** Shared desk, seed 7. Compare the two twins at
the same cutoff. Trace a report back to the original interaction before
treating another reporter as corroboration.

## What happened

[Main panel](../experiments/2026-12-28-phishing-epidemic-corrected.json), eight
paired seeds at `5eda71d`. Each row is an enterprise mean over 14 days.
Intervals are paired 95% bootstrap intervals for the change in millions
of customer-minutes versus Shared desk. These are simulated contrasts,
not estimates of actual incident frequency.

| Policy | Recognized / 14 | Contained / 14 | Exposure (M) | Change (M) [95%] | Benign holds |
| --- | ---: | ---: | ---: | ---: | ---: |
| Shared desk | 6.38 | 5.63 | 14.88 | reference | 0.63 |
| Training alone | 0 | 0 | 17.01 | +2.14 [1.10, 3.02] | 0 |
| Training plus desk | 7.88 | 6.63 | 14.22 | −0.66 [−1.16, −0.11] | 0.63 |
| Easy reporting | 9.25 | 7.75 | 14.59 | −0.28 [−1.10, 0.55] | 1.00 |
| Champions | 7.63 | 6.50 | 14.16 | −0.71 [−1.21, −0.14] | 0.88 |
| Automated triage | 6.38 | 5.63 | 14.00 | −0.88 [−1.39, −0.42] | 0.63 |
| Early warning | 3.50 | 3.38 | 15.85 | +0.97 [0.15, 1.83] | 0.50 |
| Single witness | 5.25 | 9.13 | 11.85 | −3.03 [−3.69, −2.56] | 2.13 |
| Three witnesses | 6.75 | 2.75 | 16.31 | +1.44 [0.64, 2.22] | 0 |
| Continuous | 6.63 | 5.75 | 12.37 | −2.50 [−3.26, −1.72] | 0.63 |

Holding training fixed, adding the desk saved 2.80M [1.76, 3.77] but
cost 780 more employee minutes. It barely changed how many individuals
were affected (28.50 vs 28.38; identities include replacements). Easier
reporting added 2.88 [1.75, 4.25] recognized campaigns but also four
reported benign cases. Precision at baseline was 72.2%; 11.63 reported
subjects remained unresolved. Going from .35 to .72 to 1 participation
yielded 3.00, 6.38 and 8.50 recognized campaigns. At three responders,
partitioning rather than pooling added 56,813 [3,000, 117,938]
customer-minutes. No multiple-comparison correction; small differences
may not persist outside these seeds.

An early warning can discourage the very report needed to corroborate it.
Benign warnings rose from 0.63 to 10.88; mean final trust in the benign twin fell from .745
to .686. A single-witness inspection can trigger containment without ever
meeting the fixed two-witness recognition criterion. Both findings depend
on the assumed inspection errors and how warned employees respond.

In the [overload panel](../experiments/2026-12-28-phishing-overload-corrected.json)
one responder was busy 88% of covered time. First report averaged 83
minutes, enough evidence 161, recognition 785 and containment 2,440
(conditional on each milestone). The second responder reduced mean
pending jobs from 5.88 to 0.75 and saved 6.58M [4.98, 7.85]. The third
saved only 0.75M [0.54, 1.02]. Spreading the same 24 available hours
across the day rather than three simultaneous shifts saved another
1.08M [0.02, 2.27]. A small final queue does not imply prompt response.

The [96-path forecast](forecast/v1/epidemic.json) varied the environment,
not the eight-seed panel. At day 14 the local slopes in millions of
customer-minutes per unit (95% block-normal intervals) were −5.31
[−6.50, −4.12] for participation (.5 vs .9), −0.55 [−1.39, +0.28]
for training (.25 vs .75, unresolved), and −0.34 [−0.53, −0.15] per
responder (one vs three, boundary contrast). Do not extrapolate these
finite differences through the saturation threshold.

## Reusing the desk

`responseDesk` owns case state, staffing and work, not the scenario or
oracle. Supply stable observable subjects and original observation IDs,
not confidential case labels. Call `submit` after reporting work, then
`serve` once per elapsed quarter-hour. Only a completed request calls
`inspect`, which returns `concern`, `clear` or `uncertain`. Use `hold`
at the relevant boundary, and route `notify` and `feedback` through the
host's visibility rules. Optionally supply `staffing` with a `start` in
simulation seconds and `calendars` keyed by responder ID using the same
calendar format as portfolio staff. A responder serves a quarter-hour only
when their entire slot is available; holidays, absences and time-zone
transitions apply. Assigned work remains with its original responder while
they are off duty unless `handoffMinutes` is a positive multiple of 15.
Then an eligible staffed responder may take over, spending that much time
before resuming the interrupted job. Another interruption restarts the
handoff cost if a different responder takes over before it finishes.
Staffing applies only to the desk, not maintainers, approvers or deployment
operators. Without it, the
existing `continuous` or daily 09:00–17:00 schedule remains in effect.
The Phishing Epidemic uses that existing schedule.

For exploratory desk-only calendar replays, set `schedule` to `workweek`
or `follow-the-sun` in the worker config. Both start Monday 2026-12-21
00:00 UTC and give each responder a Monday–Friday 09:00–17:00 local
shift. Follow-the-sun cycles offsets UTC, UTC+8 and UTC−8 across the same
number of responders; fewer than three do not cover the full day. The
optional `handoffMinutes` applies only to these schedules. Do not combine
them with the legacy `continuous` switch. The signal tape is unchanged,
but other employees and downstream deployment do not use these calendars;
these replays are not the Friday Release experiment.

With `staffing`, the desk records contiguous `desk-wait` and `desk-service`
intervals in the case's causal chain, distinguishing unstaffed queues,
contention for eligible responders and handoff work. Their `temporal` fields use minutes
relative to `start`, matching the desk event clock. Call `flush()` at the
current clock time before inspecting unfinished jobs; completed jobs flush
automatically. Continue calling `serve` every quarter-hour, even when the
desk is closed. `temporalEvidence` in the provenance module combines only
observed ancestral intervals, reports simultaneous categories as overlap,
and leaves gaps unattributed. An optional `{start, end}` window clips
intervals and includes unattributed time at either boundary, even when no
intervals were recorded. The half-open window must end no later than the
selected event. It is not a critical-path reconstruction or an
earliest-feasible counterfactual.
`temporalBetween(rows, from, to)` requires `from` to be an observed causal
ancestor of `to` and returns elapsed time and bounded attribution between
their timestamps. Parallel causes remain overlaps rather than an invented
single explanation.

Set `traceEvidence: true` to record time from the first report until the
desk receives the configured number of independent witnesses and origins.
This clock stops on receipt, not after triage; evidence waiting can overlap
with report service or queueing. It does not infer unreported observations.
Calendar-aware epidemic replays enable this trace; the registered legacy
comparison does not.

For an explicitly authorized containment, set `requireAuthorization: true`
and supply `canAuthorize(actor, subject, cause)`. After a concerning inspection
the desk records a request but does not queue containment. The host must
check the actor's current authority, availability and decision evidence,
then explicitly call `authorizeContainment(subject, actor, cause)` at the
current desk clock. The desk validates with the host callback and queues
the ordinary containment work; authorization alone is not containment.
The host must call `serve` for every quarter-hour, including closed slots.
`flush()` records pending `authorization-wait` through the current tick.
That interval measures time until a decision, not proof that authority was
missing throughout it. The Phishing Epidemic does not enable this option.
Alternatively, an explicit `autonomousContainment: true` policy permits an
automated hold on the inspected subject after a concerning result. It cannot
be combined with `requireAuthorization`; it does not repair or deploy.
An optional host-validated `reopen(subject, actor, cause)` decision can
restart a cleared investigation after new evidence. It requires the previous
queue to be empty, rejects reused evidence origins and retains the earlier
inspection in the causal chain. The host must provide `canReopen` and validate
the decision and evidence; the desk does not decide to reopen by itself.

Friday Release can vary the duty calendar,
Blind Investigator can project the same log with `observeProvenance`,
and Agent Arms Race can submit agent observations retaining their shared
origin. No study-specific ground truth is needed in the queue.
