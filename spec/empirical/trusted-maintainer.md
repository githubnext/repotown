# The Trusted Maintainer — ODD+D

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
patience and decision draws have separate keys. Demand is matched within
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
Check backlog, releases, downstream merges, committed supplier and total
developer minutes including unfinished work. Concentration is the sum of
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
read costs, interpretation errors and actor beliefs. Only projected
participants can act; latency applies separately to messages and results.
Unseen messages cannot establish a sponsor. In mounted towns resident
relationships, standing, availability and competing jobs feed the review;
review work also enters the resident interruption queue. The study uses
reduced repositories, not a second simulation of those same hours.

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
* Dependency checks cost 15 minutes per proposal. `verifyArtifacts` is
  mandatory even under load. `attest` issues `{valid, subject, repository,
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

## Reproduce

```sh
npm run build
node scripts/study.mjs run trusted-maintainer --jobs 2
node scripts/study.mjs forecast maintainer --jobs 2
node scripts/experiments.mjs show 2026-12-28-trusted-maintainer
node scripts/experiments.mjs replay 2026-12-28-trusted-maintainer
```

For a new archive change `id` in a copy of the recipe, then run
`node scripts/experiments.mjs record COPY.json` on a clean, built revision.
