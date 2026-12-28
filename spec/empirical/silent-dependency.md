# The Silent Dependency — ODD+D

## Purpose and patterns

Does requiring publication evidence reduce customer exposure, or merely
delay updates? Can a reviewer recover the chain when records are missing?
Compare the same synthetic enterprise with and without the check, with a
held final rollout, and with incomplete investigator coverage. An equal or
larger exposure under verification counts against the first hypothesis.
Lower coverage need not change outcomes, but should sometimes hide a route.
This is a conditional incident study, **not** an estimate of incident frequency.

## Entities, state and scales

The [fixture](../../src/engine/ecosystem/silent-dependency.js) spans three
organizations. Port publishes Anchor; Harbor builds Ferry and pins Anchor;
Market runs Tickets with a transitive lock. Identities include the delegated
release agent, maintainers, CI and deployment workflows. A service has a
customer cohort, not individual customer histories. Time is integer minutes,
with the [ecosystem calendar](ecosystem.md)'s insertion order within a minute.
The [portfolio adapter](../../src/engine/portfolio-provenance.js) independently
uses integer service slots. Never join the clocks by numeric equality.

## Scheduling

Start from 1.0.0, no warm-up. A synthetic fault belongs to Anchor 1.0.1's
source. A delegated publication still needs permission and registry success.
Wait 30 minutes for registry propagation. Dependabot, checks, review, merge,
Ferry republishing and automatic Ferry deployments use the ordinary calendar.
Tickets deploys its then-current lock at minute 720. Discovery is private;
disclosure follows 180 minutes later. A notified publisher requests a costed
repair; notified operators request verification. The resolver can select an
earlier safe version before a fix arrives. At 2400 the rollout arm redeploys
Tickets; both arms inspect again. Stop at 2880 without draining unfinished
work. Never count a pending release as available or an image as activated.

## Design concepts and decisions

The researcher controls the input tape and intervention, not the outcomes.
The adoption rule still uses reputation, confidence, debt, adopter counts,
known defects and workload. A missing attestation is observable; it is not a
fault label. Requiring evidence spends 15 maintainer minutes on the same
queue as other maintenance. A runtime inspection costs 30 and tests the
active image at completion. This first inspection is idealized; telemetry
can still miss its result. A clean replacement stops current exposure but
does not verify recovery. Verification is specific to an activation.
Operator policies see public disclosure via their own projection, not
research findings. Compare a held deployment even when the lock is clean.

The separate `securityReview` propensity function is an **unconnected
hypothesis**, not a decision made by these NPCs. It combines verification,
literacy, vigilance, authority sensitivity, automation bias, fatigue, reporting
and psychological safety with release reputation and queued work. Neither
`securityReview` nor `attest` in a repository policy activates behavior here.
Only `verifyArtifacts` gates adoption. The current repair policy restores
the previous release's metadata, including its synthetic evidence flag;
this is not a new independent attestation.

## Initialization and inputs

Each seed independently draws 100–500 customers, discovery in minutes
900–1140 and 480–720 maintenance minutes/day, all discrete uniform. Use
identical ordered seeds and draws for every policy. All numbers, the
missing attestation, susceptibility (default 1), perfect inspection, distinct
customers and the fault itself are **exploratory assumptions**. No newly
calibrated rates, real packages, payloads, messages or network access.

## Submodels and measurement

Enable `game.simulation.ecosystem.provenance` with an object. `observe` maps
`telemetry`, `investigator`, `public` and `npc` to `coverage` and `uncertainty`
in [0,1], and integer `latency` and `retention` in minutes. Defaults are
full coverage, known actor, immediate delivery and unlimited retention.
Uncertainty redacts the actor; an NPC sees only witnessed, own or public
events. Query `graph.investigation.observe(audience, minute, actor)` or use
the [replay](../../skills/repotown/references/ecosystem-map.md#investigate-the-silent-dependency).
With `enforceAuthority: true`, maintainers start with `publish`, `deploy`
and `verify`; auto-deploy delegates to `deployment workflow`. Explicitly
grant `production` a deploy right before submitting a production build.
Use `permission("delegated", repo, agent, right, sponsor)` on `investigation`;
the scenario's `organization` can issue `granted` or `revoked` changes.
These are synthetic actor names, not authentication. Normal board merge and
production gates remain in force. `investigation.verify(repo, actor)` queues
an inspection. Audit history fails closed at 100,000 events.

`createEcosystem(config, null, [{ name, version, stage }])` accepts private
faults separately. Do not pass `save()` to operational models. To grade a
prefix call `integrityReport(graph.save(), minute)`. For enterprise work use
`portfolioProvenance(portfolio.snapshot())` to replay actual governance,
work and notifications; a possible document revision is an inference.
Use `observeProvenance`, `authorityAt` and `traceProvenance` on these records
as on the ecosystem graph. A channel read never grants the author write access.

[Provenance](../../src/engine/provenance.js) distinguishes causal parents
from material inputs, correlation and inference. In the [integrity model](../../src/engine/ecosystem/integrity.js)
source, build and artifact faults enter at different stages. A versioned
dependency is a declaration, not bundled code. Only the resolved runtime
closure enters service images. A development dependency, proposal, report,
advisory or blocked update cannot infect a service. A fork copies a specific
artifact. Existing services may remain exposed after a withdrawal. Initial
versions are exogenous roots with unknown prehistory.

Report repository-minutes of exposure before disclosure and in total,
deployment-to-detection dwell capped at replacement or cutoff, customer-minutes
of compromise, distinct exposed services, maximum affected dependency depth,
first-to-last exposure span, still compromised and independently verified
services. A new activation ends the previous interval. `loss` is a sensitivity
proxy in labor minutes: developer minutes + 0.1 × CI minutes + customer-minutes
/ 1000. Its paired mean is conditional expected loss at these weights; report
merges, deployments and backlog alongside it, not as causal productivity gains.

Reconstruction starts from observed releases matching an observed disclosure,
not from the answer key. Follow only observed material edges from availability
through consumption. Compare these edges to actual affected material edges
from availability: precision = intersection / proposed, recall = intersection
/ actual. Attribution is the fraction of affected released versions with
correctly observed publisher (not intent). Completeness counts observed
affected events including pre-publication stages. Reconstruction time runs
from first exposure to evidence for every affected activation in the retained
snapshot. Missing denominators and incomplete times are null, not zero.
Retention can erase evidence of an earlier reconstruction.

## Matched experiment

Run the [recipe](silent-dependency.json) from a clean committed checkout:

```sh
node scripts/experiments.mjs record spec/empirical/silent-dependency.json
node scripts/experiments.mjs show 2026-12-27-silent-dependency
node scripts/experiments.mjs replay 2026-12-27-silent-dependency
```

For replication, change the ID; for more Monte Carlo units extend the seed
list; for sensitivity vary `coverage` or `latency` one at a time. Freeze the
eight units and five arms before measurement. Use the registry's paired
1,000-resample percentile intervals and report complete pairs. Do not tune
or stop early. These are illustrative, not independent validation.

## Formal invariants

1. For every link `p → e`, `p.id < e.id` and `p.at ≤ e.at`. Material edges
   are causal; inferred and correlated edges never propagate integrity.
2. At cutoff `t`, retain only eligible rows with `latency ≤ t − at < retention`
   passing the stable audience draw. Restrict every link to retained endpoints.
   A delegation requires its exact still-active grant, not a later regrant.
3. `affected(e) = injected(e) ∨ ∃ p ∈ materials(e): affected(p)`. For
   activation `d`, `compromised(d) = affected(d) ∧ susceptible(service)`.
   Each service has at most one active deployment interval. Historical
   intervals cannot be rewritten by remediation or verification.
4. Holding observations constant, changing only hidden inputs cannot change
   an operational decision until an explicit measurement produces evidence.
   Restore and uninterrupted execution must agree at the same cutoff.

## Evidence and next increments

[W3C PROV](https://www.w3.org/TR/prov-dm/) and [OpenTelemetry links](https://opentelemetry.io/docs/specs/otel/trace/api/#link)
motivate typed attribution and multiple predecessors. [SLSA](https://slsa.dev/spec/v1.1/provenance),
[in-toto](https://in-toto.io/) and [CycloneDX](https://cyclonedx.org/)
motivate material identity and evidence, not conformance or cryptographic
verification. [NIST 800-161](https://doi.org/10.6028/NIST.SP.800-161r1),
[800-218](https://doi.org/10.6028/NIST.SP.800-218) and
[800-115](https://doi.org/10.6028/NIST.SP.800-115) inform supply chain,
development and authorized assessment boundaries.

| Next comparison | Extend this mechanism, not the incident script |
| --- | --- |
| The Trusted Maintainer | Cross contributor standing, trust, verification, authority sensitivity, overload and psychological safety against observed review decisions. Ohm et al., *Backstabber's Knife Collection* (2020) and the [XZ incident](https://www.cve.org/CVERecord?id=CVE-2024-3094) motivate the question, not base rates. |
| The Friday Release | Match staff calendars to abstract pressure populations varying objectives, budgets, persistence, concurrency and hours. |
| The Phishing Epidemic | Use private channel witnesses, literacy, vigilance, fatigue, uncertain reporting and collective learning, including false suspicion and underreporting. Compare champions and responders. See Lain et al., [*Phishing in Organizations*](https://doi.org/10.1109/SP46214.2022.9833766) (2022). |
| The Shared Build | Distinguish correlated infrastructure from a consumed common build input. |
| The Blind Investigator | Vary retention, delay and attribution uncertainty against the same saved incident. |
| The Incomplete Recovery | Extend the held rollout to partial fleets and independent, fallible recovery checks. |
| The Agent Arms Race | Compare delegated work, automation bias and marginal costs of continuous abstract pressure with identity, monitoring, bounty, assessment and remediation budgets. Use composable researcher, bounty, authorized testing, red/blue and response responsibilities. [Microsoft Threat Intelligence on ARTEX](https://www.microsoft.com/en-us/security/blog/2026/11/25/what-defenders-need-to-know-artex-agentic-ai-framework-threat-actors-abuse/) motivates timing and scale only. |

These are subsequent studies, not implemented attack behaviors or calibrated
population models. Keep participation synthetic and non-executable.
