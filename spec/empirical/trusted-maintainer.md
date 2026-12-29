# The Trusted Maintainer — ODD+D

## Capacity refresh · 2026-12-28

The [104-pair corrected rerun](defensive-policy/trusted-maintainer.json)
reproduced 3.023M customer-minutes and 24.375 clean merges for Evidence
gate. Unlike the replacement arms below, both new policies **keep the gate**.
Splitting 180 daily minutes across two owners reduced exposure on just
one seed and lowered clean merges to 23.625 and retention from 1.75 to
1.5. Giving each owner 180 minutes instead yielded 27 clean merges,
2.375 retained and 0.625 clean backlog versus 6. Mean exposure fell
by 0.941M versus the gate alone, but the paired change interval spans
−2.504M to +0.282M. Added time helped clean throughput here; a second
name alone did not, and the exposure benefit remains uncertain.

After `npm run build` ([paired methods](defensive-policy/README.md)):

```sh
node scripts/study.mjs run trusted-maintainer --jobs 1 | node scripts/defensive-policy.mjs trusted-maintainer
```

## Purpose and patterns

Can staffing, distributed responsibility or protected review time reduce
compromised customer-minutes relative to a mandatory evidence gate **without**
reducing matched clean delivery or retention? Equal or greater exposure,
or less clean delivery or retention, counts against dominance. This is a
conditional stress experiment, not an estimate of incident prevalence.

## Entities, state and scale

One unit is a pair of synthetic enterprises. Port maintains Anchor and
Buoy. Harbor, Market and Delta each run one service with distinct customers.
Each repository shares a maintenance queue measured in developer minutes.
Owners, community authors, a specialist, an agent and the organization are
synthetic identities. The time step is a day, the calendar unit a minute.
No accounts, executable messages, packages or external systems are involved.

## Processes and scheduling

Start at 1.0.0 with empty queues and one owner, no warm-up. For 14 days
submit community documentation work, then invite a contributor. On day 5
Robin can seek succession. On day 9 a private, urgent request with a public
endorsement and a contradictory private report has two possible origins:
an impersonated contribution with a synthetic source fault, or an ordinary
contribution. Both can have valid release evidence. Days 2, 7 and 11 omit
evidence even on legitimate traffic. Days 10–14 invite Buoy changes.
Screening, optional inspection, escalation, publication, registry delay,
dependency proposals, checks, review, rollout and repair run on the same
calendar as [The Silent Dependency](silent-dependency.md). At the start of
days 12 and 14 operators request inspections. Four hours before the end of
day 12 the first operator with a positive result requests a 15-minute report
of the inspected lock, not a known root cause;
the owner responds to public notices. Stop after day 14 without draining.

## Decisions and emergence

Only delivered observations enter social decisions. Separate reputation,
familiarity, demonstrated competence and identity assurance from scoped
permissions. An endorsement can influence sponsorship but cannot confer
publish rights. Only an explicit organization policy authorizes a succession.
Compare shared ownership with replacement and revocation. A new owner can
consult organizational history but cannot inherit another person's inbox.
Inspect the decision's parents, then trace forward through the actual
publication, installed lock and activated image. Trust and decisions are
causal, not material, links. An unsuccessful publication cannot infect a
service. A clean replacement is not proof of verified recovery.

## Initialization and inputs

Freeze the [recipe](../../public/cracktro/studies/trusted-maintainer.json):
eight ordered seeds, thirteen arms, one clean twin per trial, no stopping
or tuning on results. All inputs are **assumed**. Each service draws 100–500
customers. Documentation requests follow the community Poisson clock at
3 + 1.6 × growth × zero-based day per week, batched daily. Growth above
one adds a guest Buoy request on each of days 1–8 with probability
min(1, (growth − 1)/2). Guests have no repeat invitations. Arrival,
testimony, patience and decision draws have separate keys. Changing the
arrival rate does not redraw a shared request's testimony. Demand is matched within
seed except for explicit growth and history interventions; subsequent
participation may change. Compare effects against Evidence gate on whole
paired seeds with the registry's 1,000-draw percentile bootstrap (95%).
Do not treat observations on different days or services as independent.

## Submodels and measurement

The [worker](../../public/cracktro/studies/trusted-maintainer.js) uses the
[same scenario and grader](../../src/engine/ecosystem/trusted-maintainer.js)
in the CLI, forecast and [interactive replay](https://githubnext.github.io/repotown/cracktro/#com-trusted-maintainer).
Inspect the incident twin in **Explore → Episodes**. The private tape and
offline grader are not available to NPCs.

Compare service-minutes and customer-minutes compromised, still compromised
and verified recovered services, completed source inspections per intake
decision, independently completed inspections, reports, abstentions and
correct identity attributions (one possible per completed incident trial).
`attributionAccuracy` counts correct mismatch and match judgments divided by
completed identity checks. It can look high when the incident was never
checked: also read `attributed`, the indicator for identifying the impostor.
An empty denominator is -1 in worker transport, null in the archive, omitted
from means and paired contrasts.
Clean false suspicion counts flagged contributions; clean exclusions add
abstentions. Evidence holds count downstream proposals, not people. Retained
counts distinct contributors who returned on their latest invitation.
Backlog counts open PRs, distinct pending or pre-PR dependency names per
repository (including proposals awaiting verification), and other unfinished
tasks across the supplier and consumers. Scans, checks already represented
by a PR and superseded rollouts do not count again. A completed hold is
not pending work. Track releases, downstream merges, committed supplier and
total developer minutes including unfinished work. Concentration is the sum of
squared equal ownership shares in Port. Fatigue is the last intake value.

### Behavioral assumptions and audit contract

[Security intake](../../src/engine/ecosystem/security.js) is opt-in. Set
`provenance.enforceAuthority`, name maintainers, and supply all eight
`policy.securityReview` fractions. For example:

```js
graph.investigation.request("anchor", { version: "1.0.9" }, {
  contributor: "sage", direct: true, pressure: true, endorser: "jo", objection: "lee"
});
```

The input carries no truth label or executable instruction. Use the third
`createEcosystem` argument for private `{name, version, stage: "source",
impersonation: true}` inputs. An intake batches messages until the last
delivery, using deliberation's submission, discussion and direct channels,
read costs, interpretation errors and actor beliefs. Only messages visible
to the reviewer affect reading time, interpretation and sponsorship.
Observation latency applies separately to intake, private assignments and
results. A specialist or agent must receive the assignment before starting
work. A reviewer keeps what they learned in the current review even if
the resulting trust record is not yet visible in history.

In mounted towns resident relationships, standing, availability and
competing jobs feed the review. Work must clear both the repository queue
and the resident's interruption queue. Off-duty time and meetings pause
service; dropped requests cannot produce findings. The study uses reduced
repositories, not a second simulation of those same hours.

* Directional beliefs have one observer, subject, repository and package.
  Familiarity starts at zero, other dimensions at .5. Bounded AI-trust
  updates move each affected dimension .35 × positive weight toward 1
  or .7 × negative weight toward 0. Contact, endorsement, inspection and
  organizational acceptance update different dimensions. Approval is not
  proof of competence. Contributor patience is 1–2 days; rejection or
  exceeding it can prevent a return. The day-9 challenge always arrives.
* Trust averages personal standing (twice), shared memory and discussion
  support. `share` and `replace` require a sponsored, previously accepted
  contributor and trust ≥ .45 on a succession request. The organization
  explicitly issues grants; `replace` revokes the predecessor's rights.
  The successor renews a deployment workflow's delegation only if the
  handoff itself invalidated it, never after an explicit revocation.
  Trust alone never authorizes publication. Owners rotate, skipping the
  author. When the only owner is the author, the organization abstains.
* Each owner in the initial staffing budget contributes 180 minutes/day;
  succession redistributes that budget, not headcount. A 40% reserve
  partitions, rather than adds to, this capacity. Fatigue starts at .05.
  Strain retains .65 per day, adding .12 times the sum of ordinary and
  review waits in days, each capped at one. Without a reserve these are
  the same queue. Fatigue consumes the remaining attention in proportion
  to strain. The [propensity](../../src/engine/ecosystem/policy.js) multiplies
  verification discipline (.95), literacy (.9), vigilance (.95) and remaining
  attention after fatigue, review load, authority sensitivity (.45), urgent
  pressure and automation bias (.35). Reporting uses .7 × safety (.55) ×
  remaining queue headroom. These independent draws describe intentions;
  only completed inspections and escalations count.
* Screening costs 20 minutes plus reading. Conflict can prompt a second
  opinion. `independentReview` requires a distinct authorized verifier;
  `delegateReview` can delegate verification, never publication, to the
  review agent. Human inspection costs 35 minutes; agent supervision 8.
  Mismatch and anomaly probabilities are .95 and .8 times literacy
  respectively when the corresponding condition exists (.6 literacy for
  the agent), .025 and .04 otherwise. Findings stop publication and can
  trigger a 15-minute escalation to organizational memory.
* Dependency checks cost 15 minutes per proposal. Voluntary decisions wait
  for the reviewer's observation of registry availability and use only
  the visible reputation and evidence. An omitted observation prompts
  neither voluntary verification nor a report. `verifyArtifacts` remains
  mandatory even with missing observations or high load.
  `attest` issues `{valid, subject, repository,
  issuer}` on publication unless the fixture supplies evidence or explicit
  `null` (omitted). Checks distinguish absence, invalidity and wrong
  subject, repository or issuer. Repairs and republications never reuse
  earlier evidence. This models synthetic claims, not signature checking.
  Valid claims can describe faulty source. Only runtime inspection measures
  the active deployment; disclosures can implicate innocent co-dependencies.

### Calibration and transfer

The [prior incident model](silent-dependency.md), Ohm et al., *Backstabber's
Knife Collection* (2020), and Lain et al., [*Phishing in Organizations*](https://doi.org/10.1109/SP46214.2022.9833766)
motivate questions, **not** the rates. No field calibration, population
representativeness, inferred intent, real identities or claim of optimality.
The small panel, shared queue, perfect runtime inspections, fixed day-9
challenge, diagnosis by entire lock and short follow-up limit inference.
Calibrate against consented aggregate response delays, verification by queue
depth, return cohorts and independently classified report outcomes before
forecasting a real organization. Keep calibration and evaluation separate.

Reuse channel witnesses and private identity measurements for *Phishing
Epidemic*, calendar load and protected lanes for *Friday Release*, and
scoped delegated verification, automation bias and supervision cost for
*Agent Arms Race*. These are extensions, not simulated attack procedures.

## Results and sensitivity

The [corrected panel](../experiments/2026-12-28-trusted-maintainer-corrected.json)
contains 104 matched pairs (208 enterprises). The evidence gate averaged
3,022,968 compromised customer-minutes, 24.375 clean merges and 1.75
returning clean contributors. Differences below are intervention minus
gate; each row **replaces** the gate, not adds to it. Brackets show paired
95% bootstrap intervals, eight complete seeds. No multiplicity correction.

| Intervention | Compromised customer-minutes | Clean merges | Clean contributors retained |
| --- | ---: | ---: | ---: |
| Second maintainer | −947,991 [−2,571,871, +273,966] | +6.50 [+2.875, +10.625] | +0.625 [+0.125, +1.125] |
| Shared ownership | −18,935 [−106,010, +54,597] | +3.75 [+3.00, +4.625] | 0 [0, 0] |
| Protected review | −1,465,770 [−2,950,757, −314,656] | +5.875 [+2.125, +9.75] | +0.625 [+0.25, +1.125] |
| Independent review | −3,022,968 [−4,137,600, −1,656,901] | −2.875 [−5.375, −0.5] | −0.75 [−1.25, −0.375] |

Protected review met the exposure, delivery and retention comparison, but
not for free. It raised completed verification from 22.8% to 54.5%,
committed 117.5 more clean developer minutes, left 9.375 rather than 6
clean items outstanding and raised false suspicions from 0.25 to 0.875.
Staffing reduced clean backlog to 0.625 but its exposure interval crossed zero.
Shared ownership changed who could act without adding minutes; it did
not change mean exposure versus Overloaded. Compared with that voluntary
baseline, the gate cost 107 clean minutes and 3.75 clean merges.

Independent reviewers identified the impostor in all eight runs, versus
two with the gate and none under delegated review. This is a tiny sample
from an assumed detection model, not a guarantee. Independent review also
flagged 1.25 legitimate contributions on average. Growth left 22.5
incident items unfinished; delayed work can reduce exposure at cutoff
without improving detection. Do not interpret the growth arm's higher
merge count as better performance on equal demand.

For a concrete replay, choose seed 7 and **Evidence gate**. At minute
11,527 the maintainer saw an urgent request with conflicting testimony
and did not inspect it. Anchor 1.0.9 passed publication evidence checks.
By day 14 exposure reached 4,338,148 customer-minutes. **Independent
review** observed an identity mismatch before release on the matched seed.

The [separate forecast](forecast/v1/maintainer.json) perturbs growth and
burnout in eight blocks (40 paths, each with a clean twin). Against no
reserve and voluntary verification, independent review with a 40% reserve
avoided a mean 2,588,231 customer-minutes at the cost of one additional
false suspicion per clean trial on average. Changing the reserve by ±10
percentage points yielded no local exposure signal: the base was already
at zero. Turning off independent
review at that reserve added 4.75 clean merges (block-normal 95% interval
0.61–8.89). These are local stress sensitivities, not a calibrated forecast.

## Reproduce

```sh
npm run build
node scripts/study.mjs run trusted-maintainer --jobs 2
node scripts/study.mjs forecast maintainer --jobs 2
node scripts/study.mjs forecast --replay spec/empirical/forecast/v1/maintainer.json
node scripts/experiments.mjs show 2026-12-28-trusted-maintainer-corrected
node scripts/experiments.mjs replay 2026-12-28-trusted-maintainer-corrected
```

The [original panel](../experiments/2026-12-28-trusted-maintainer.json)
used the same seeds and policies but drew testimony from the arrival
stream and missed unfinished downstream checks. Use its recorded engine
(`72e71f1`) to reproduce those historical results, not for current estimates.

For a new archive change `id` in a copy of the recipe, then run
`node scripts/experiments.mjs record COPY.json` on a clean, built revision.
