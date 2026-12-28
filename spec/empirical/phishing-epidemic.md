# The Phishing Epidemic · ODD+D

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
  recognition after review. Policy can request inspection at one, two or
  three. An uncertain result leaves suspicion unresolved. A concern queues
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
node scripts/experiments.mjs replay 2026-12-28-phishing-epidemic
node scripts/study.mjs forecast epidemic --jobs 2
```

Record once from a clean revision; after publication use `show` or `replay`.
The [worker](../../public/cracktro/studies/phishing-epidemic.js) also drives
the [slide](https://githubnext.github.io/repotown/cracktro/#com-phishing-epidemic).
In [Studies](https://githubnext.github.io/repotown/studies.html#phishing-epidemic),
run the panel and **Explore** Shared desk, seed 7. Compare the two twins at
the same cutoff. Trace a report back to the original interaction before
treating another reporter as corroboration.

## Reusing the desk

`responseDesk` owns case state, staffing and work, not the scenario or
oracle. Supply stable observable subjects and original observation IDs,
not confidential case labels. Call `submit` after reporting work, then
`serve` once per elapsed quarter-hour. Only a completed request calls
`inspect`, which returns `concern`, `clear` or `uncertain`. Use `hold`
at the relevant boundary, and route `notify` and `feedback` through the
host's visibility rules. Friday Release can vary the duty calendar,
Blind Investigator can project the same log with `observeProvenance`,
and Agent Arms Race can submit agent observations retaining their shared
origin. No study-specific ground truth is needed in the queue.
