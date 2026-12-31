# Software Testing Effectiveness and Automation Economics (ODD)

[Empirical studies guide](studies.md) · [Core ODD+D protocol](odd.md) ·
[Structured calibration catalog](testing-evidence.json) ·
[The Automation Tax](automation-economics.md) ·
[The Monoculture](monoculture.md) ·
[AI trust and delegation](ai-trust-odd.md) ·
[Modeling ownership and measurement boundaries](../modeling-inventory.md)

This document specifies RepoTown's agent-based scientific model of software testing effectiveness, oracle fidelity, flakiness, agentic test generation, and lifecycle automation economics following the Overview, Design concepts, and Details (ODD+D) protocol and Pattern-Oriented Modeling (POM). Machine-readable reference metadata, scenario calibration targets, and reproducible validation patterns live in [`spec/empirical/testing-evidence.json`](testing-evidence.json).

---

## 1. Scientific foundations

Software engineering evidence consistently rejects two naive simulation shortcuts: treating structural code coverage as proportional to defect detection, and treating automated tests as zero-marginal-cost substitutes for human testing once written. RepoTown grounds its testing model in nine primary empirical sources spanning systematic meta-analysis, controlled human-subject experiments, longitudinal industrial ROI analysis, operational CI telemetry, LLM test-generation funnels, and hybrid human-seeded web exploration.

**Evidence boundary.** The five executable calibration checks are scenario diagnostics. None measures the same population and estimand as an independent empirical sample. The catalog distinguishes **direct** source measurements, **derived** arithmetic summaries, **transferred** proxies needing additional assumptions, **synthetic** numerical benchmarks, **qualitative** directions, and **hypotheses** without a direct estimate. These labels describe provenance, independently of the model's four claim categories in §13.2.

### 1.1 Empirical reference corpus

1. **[Human-based Test Design versus Automated Test Generation — Literature Review and Meta-Analysis](https://www.es.mdu.se/pdf_publications/6349.pdf)** — *Ted Kurmaku, Eduard Paul Enoiu, and Musa Kumrija (ISEC 2022, ACM).*
   - **Applicable population:** Systematic literature review and meta-analysis of 21 empirical studies comparing manual human test design against automated test generation tools (EvoSuite, Randoop, CodePro, CompleteTest) across Java/C open-source benchmarks and industrial modules.
   - **Evidence strength:** Systematic review and meta-analysis of 21 primary studies (moderate-to-strong directional consistency; heterogeneous fault proxies).
   - **Empirical finding:** Automated generation reduces test creation effort and increases test count and structural coverage (pooled coverage/efficiency effect $\approx 0.57$, 95% CI $[0.37, 0.76]$) without consistently improving fault detection: 14 of 21 studies found human-written tests superior in fault detection or mutation score, while only 2 favored automated generation.
   - **Transfer assumptions & limitations:** Separates structural trigger reach $P(T)$ from conditional oracle sensitivity $P(O \mid T)$ when assertions reflect existing code behavior. Limited primarily to unit-scoped artifacts, mutation or seeded faults, and pre-LLM search-based/random generators.

2. **[Does Automated Test Generation Really Help Software Testers?](https://www.evosuite.org/study/)** — *Gordon Fraser, Matt Staats, Phil McMinn, Andrea Arcuri, and Frank Padberg (ACM TOSEM 24(4), 2015).*
   - **Applicable population:** Replicated controlled laboratory experiments ($49 + 48$ student, researcher, and practitioner testers) testing Java classes (`Option`, `Rational`, `DocType`, `ArrayIntList`) manually versus assisted by EvoSuite.
   - **Evidence strength:** Replicated controlled human-subject experiment (high internal validity for tool-assisted white-box unit testing; bounded external validity).
   - **Empirical finding:** Automated generation produced relative structural coverage gains of up to ~300% (branch coverage $+1.5\%$ to $+329.2\%$, statement coverage $+6.6\%$ to $+156.3\%$) without measurable improvement in defect discovery; testers spent roughly 3 minutes per generated test (20–30 minutes upfront) inspecting machine-generated scaffolding and assertions.
   - **Transfer assumptions & limitations:** Models cognitive review overhead and weak regression assertions captured from buggy code under fixed human attention budgets. Restricted to 30–60 minute sessions on standalone Java classes without multi-sprint evolution.

3. **[Automated Unit Test Generation during Software Development](https://www.evosuite.org/files/2014/issta15_study.pdf)** — *José Miguel Rojas, Gordon Fraser, and Andrea Arcuri (ISSTA 2015, ACM).*
   - **Applicable population:** Controlled experiment with 41 graduate computer science students implementing Java classes from specifications alongside automated unit test generation, paired with think-aloud protocols.
   - **Evidence strength:** Controlled experiment with qualitative protocol analysis (moderate internal validity; student cohort on greenfield Java units).
   - **Empirical finding:** Tool assistance reduced developer time spent testing by 36% on average and increased branch coverage by $+13\%$, while yielding uncertain improvement in final implementation quality.
   - **Transfer assumptions & limitations:** Calibrates upfront authoring-cost reduction ($\Delta C_{\text{implementation}}$) and structural reach gain during initial development. Single-session greenfield student tasks omit team code review, refactoring churn, and CI runner contention.

4. **[Industrial Control Software Testing](https://ieeexplore.ieee.org/abstract/document/7927994)** — *Eduard Enoiu, Adnan Čaušević, Daniel Sundmark, and Paul Pettersson (IEEE ICST 2017).*
   - **Applicable population:** 61 real safety-critical industrial train-control programs in IEC 61131-3 comparing manual suites engineered by industrial practitioners against automated CompleteTest suites.
   - **Evidence strength:** Industrial artifact case study with professional engineer baselines (high domain realism for control logic; mutation-based fault evaluation).
   - **Empirical finding:** Automated generation cut generation time by ~90% and achieved comparable decision coverage (~97% automated vs. ~96% manual, $p = 0.192$), yet exhibited distinct fault-detection profiles: manual suites detected more faults on 56% of programs and caught 12%–13% more logical, negation, and timer-replacement faults.
   - **Transfer assumptions & limitations:** Demonstrates category-specific oracle specialization even at saturated ($\ge 96\%$) structural coverage. Cyclic PLC control programs have deterministic bounded state loops unlike asynchronous web services, and faults were evaluated via mutation operators.

5. **[Estimating ROI for GUI Test Automation](https://arxiv.org/abs/1907.03475)** — *Felix Dobslaw, Robert Feldt, David Michaëlsson, Patrick Haar, Francisco G. de Oliveira Neto, and Richard Torkar (IEEE ICST 2019 / arXiv:1907.03475).*
   - **Applicable population:** Longitudinal source-history replay across consecutive versions of an industrial commercial web/GUI system comparing DOM-based (Selenium) and visual (EyeAutomate) GUI automation with manual regression testing.
   - **Evidence strength:** Industrial longitudinal version-replay case study (empirically measured authoring and version-churn maintenance effort; single commercial product).
   - **Empirical finding:** Break-even periods depend strongly on execution cadence and interface stability (~18 weekly cycles with ~20h initial implementation for visual automation vs. ~36 weekly cycles with ~38h initial implementation for Selenium, and much longer on monthly schedules), with upfront implementation representing ~87% of early-window cost and UI input/layout changes causing sharp maintenance spikes.
   - **Transfer assumptions & limitations:** Grounds $C_{\text{implementation}}$ versus churn-coupled $C_{\text{maintenance},t}$ and finite vs. unreachable break-even horizons $T^*$. Replayed on a single commercial GUI application assuming equal per-run defect detection across GUI tools.

6. **[Exploratory Testing Effectiveness](https://torkar.github.io/pdfs/ese-exp-test.pdf)** — *Wasif Afzal, Ahmad Nauman Ghazi, Juha Itkonen, Richard Torkar, Anneliese Andrews, and Khurram Bhatti (Empirical Software Engineering 20(3), 2015).*
   - **Applicable population:** Four controlled experiments across three industrial sites (24 practitioners in Europe and Asia) and one university site (46 students; $N = 70$ total) comparing 90-minute Exploratory Testing (ET) sessions against scripted Test-Case-Based Testing (TCT).
   - **Evidence strength:** Multi-site controlled experiment including industrial practitioners (strong comparative internal and ecological validity for manual functional testing).
   - **Empirical finding:** Adaptive exploratory testing discovered significantly more defects in 90-minute sessions and outperformed scripted manual testing across detection difficulty modes, technical fault classes, and higher severity levels (normal, severe, critical) without increasing false defect reports.
   - **Transfer assumptions & limitations:** Calibrates elevated human $P(T)$ and $P(O \mid T)$ on specification-ambiguous, stateful, and UX defects during interactive exploration, while recognizing that uncodified exploratory sessions leave no persistent automated regression check.

7. **[Flaky Tests at Google](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html)** — *John Micco (Google Testing Blog, May 2016).*
   - **Applicable population:** Production continuous integration and presubmit test execution corpus at Google.
   - **Evidence strength:** Large-scale industrial operational report (massive real-world CI telemetry; descriptive single-organization observational report).
   - **Empirical finding:** Roughly 1.5% of all test runs produced flaky results, accounting for ~84% of observed pass-to-fail transitions; unreliable tests dominate red failure signals, multiply feedback latency under automatic retries (e.g., $3\times$ retries turning a 15-minute run into a 45-minute delay), erode developer trust, and create quarantine trade-offs that risk masking real concurrency regressions.
   - **Transfer assumptions & limitations:** Grounds Bayesian false-alarm dominance, rerun compute amplification, `signalTrust` erosion, and quarantine masking in $P(R \mid O, T)$. Monorepo presubmit scale and hermetic build infrastructure differ from typical polyrepo GitHub Actions setups.

8. **[TestGen-LLM at Meta](https://arxiv.org/abs/2402.09171)** — *Nadia Alshahwan, Jubin Chheda, Anastasia Finegenova, Beliz Gokkaya, Mark Harman, Inna Harper, Alexandru Marginean, Shubho Sengupta, and Eddy Wang (ACM FSE 2024 Companion / arXiv:2402.09171).*
   - **Applicable population:** Industrial deployment of TestGen-LLM extending Kotlin/Java unit test classes on Instagram and Facebook production codebases across product evaluations and three engineering test-a-thons (1,979 target test classes).
   - **Evidence strength:** Large-scale industrial field deployment (direct empirical measurement of LLM filter attrition and engineer review acceptance; no randomized defect-escape control arm).
   - **Empirical finding:** The detailed Reels/Stories evaluation counts classes with at least one extension building (75%), passing reliably (57%) or also increasing coverage (25%). Separate test-a-thons improved 11.5% of classes and reported acceptance of 73% of recommendations.
   - **Transfer assumptions & limitations:** Calibrates RepoTown's multi-stage agentic test generation funnel and paid human review stage. Evaluates offline regression hardening of existing production code rather than synchronous same-agent code-and-test authoring under specification ambiguity.

9. **[Automated Web Application Testing Driven by Pre-recorded Test Cases](https://www.sciencedirect.com/science/article/pii/S016412122200139X)** — *Nezih Sunman, Yiğit Soydan, and Hasan Sözer (Journal of Systems and Software 193, 111441, 2022).*
   - **Applicable population:** Empirical benchmark evaluation of AWET seeding automated Crawljax web exploration with human pre-recorded UI test cases and inferred event-ordering constraints.
   - **Evidence strength:** Controlled benchmark tool evaluation (moderate comparative evidence for hybrid human-seeded automated exploration).
   - **Empirical finding:** Mining valid domain inputs and event-sequence rules from human test traces substantially improves subsequent automated web exploration efficiency, state discovery, and code coverage relative to unguided crawling or static replay alone.
   - **Transfer assumptions & limitations:** Grounds positive cross-modality synergy (`hybrid-exploratory-seeded-automation`) where human exploration raises subsequent automated $P(T)$ on stateful workflows. Evaluated on bounded web benchmarks where automated crawlers still rely on crash/invariant oracles unless augmented with domain assertions.

### 1.2 Scenario calibration target summary

| ID | Reference | Applicable population | Evidence strength | Scenario calibration target | Transfer assumptions | Key limitations |
|---|---|---|---|---|---|---|
| 1 | [Kurmaku et al. (2022)](https://www.es.mdu.se/pdf_publications/6349.pdf) | 21 primary studies (Java/C units & industrial modules) | Meta-analysis & systematic review | Pooled coverage/speed gain $\approx 0.57$ ($[0.37, 0.76]$); manual fault detection superior in $14/21$ studies | Unit reach-vs-oracle gap transfers to PR checks | Mutation proxies; pre-LLM generators; unit granularity |
| 2 | [Fraser et al. (2015)](https://www.evosuite.org/study/) | $49 + 48$ testers on Java classes with EvoSuite | Replicated controlled lab experiment | Up to $+300\%$ branch coverage with $\approx 0$ net defect discovery gain; ~3 min/test review cost | Assertion inspection competes with human test design | 30–60 min lab tasks; standalone utility classes |
| 3 | [Rojas et al. (2015)](https://www.evosuite.org/files/2014/issta15_study.pdf) | 41 graduate students developing Java classes | Controlled experiment + think-aloud | $-36\%$ unit-testing time, $+13\%$ branch coverage, uncertain quality delta | Generator assistance cuts initial authoring cost | Student cohort; single-session greenfield code |
| 4 | [Enoiu et al. (2017)](https://ieeexplore.ieee.org/abstract/document/7927994) | 61 industrial IEC 61131-3 train control programs | Industrial artifact case study | $-90\%$ generation time at ~96%–97% coverage; $+12\%$–$13\%$ manual edge on logic/timer faults | Modality-specific oracle sensitivity persists at high coverage | Deterministic PLC loops; mutation-score proxy |
| 5 | [Dobslaw et al. (2019)](https://arxiv.org/abs/1907.03475) | Longitudinal version history of commercial GUI app | Industrial longitudinal replay | Break-even $T^* \in [18, 36]$ weekly cycles; upfront cost ~87% early share; churn repair spikes | Maintenance scales with interface churn $\times$ coupling | Single GUI system; equal-detection assumption |
| 6 | [Afzal et al. (2015)](https://torkar.github.io/pdfs/ese-exp-test.pdf) | 70 subjects (24 practitioners, 46 students) across 4 experiments | Multi-site controlled experiment | $1.2\times$–$1.8\times$ manual defect discovery in 90-min sessions, especially severe/ambiguous faults | Adaptive human exploration raises $P(T)$ & $P(O \mid T)$ | No persistent CI regression artifact without codification |
| 7 | [Micco (2016)](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html) | Google presubmit & CI test corpus | Large-scale operational telemetry | ~1.5% flaky run rate driving ~84% of pass-to-fail transitions; $3\times$ retry latency penalty | Bayes false-discovery ratio governs `signalTrust` & triage | Monorepo hermetic infrastructure; observational |
| 8 | [Alshahwan et al. (2024)](https://arxiv.org/html/2402.09171v1) | Reels/Stories evaluation; separate test-a-thons | Industrial field deployment | 75%, 57%, 25% of classes; 73% of recommendations | Different units and cohorts | Offline regression hardening; no escape control arm |
| 9 | [Sunman et al. (2022)](https://www.sciencedirect.com/science/article/pii/S016412122200139X) | AWET + Crawljax on web application benchmarks | Controlled benchmark evaluation | $1.15\times$–$1.55\times$ automated crawl state/coverage reach when seeded by human traces | Human exploration priors guide automated workflow reach | Benchmark web apps; crash/invariant default oracles |

---

### 1.3 What the executable checks compare

| Check | Model estimand and assumed point | Mismatch with source |
|---|---|---|
| Generated acceptance (transferred) | Accepted / raw generated candidates. 0.25 × 0.73 = 0.1825 **only if** one candidate corresponds to each class and one recommendation to each improving class, with exchangeable populations. | Neither assumption follows from Meta's two cohorts. Do not multiply the three cumulative class proportions. |
| Coverage gap (synthetic) | Mean component code coverage minus confirmed / introduced defects; 0.58. | Relative branch gains and an inconclusive detection contrast in Java sessions cannot identify this absolute difference of two proportions. |
| Payback (synthetic) | First week cumulative avoided incident value attributed to automation covers automation spend; assumed 8 weeks at eight releases/week. Report uncensored mean and count still censored at week 24; never average `-1` as a week. | Dobslaw estimated **labor-cost** parity for two GUI tools at 18 and 36 weeks of weekly manual execution. Their 27-week midpoint is derived, not a pooled estimate or a SaaS target. |
| False alarms (synthetic) | Primary flaky-test or broken-assertion failures / **all suite attempts**, including retries; 0.34. Runner, timeout and environment failures are separate. `flakinessRate` is the asset-weighted propensity, not this rate. | Google's ~1.5% is flaky results / test runs, including possible infrastructure; ~84% is transitions involving flaky tests / pass-to-fail transitions. Neither supplies the model denominator. |
| Exploratory priming (synthetic) | Mean oracle-weighted component coverage; 0.65. | Recorded traces improving crawler reach motivate a direction, not this level. |

The catalog gives assumed ranges and pairs of target/discrepancy SDs. They are not confidence intervals or empirical sampling errors. Between-seed SD describes only simulation variability. History matching screens synthetic scenarios, not a posterior fit. Held-out interventions use disjoint **synthetic** seeds from the same model, not independent field data. Direction mismatches and failed patterns are reported, not retuned away.

## 2. Overview — Purpose and scope

**Purpose and patterns.** The model explains how repository teams, NPC playbooks, and coding agents allocate finite engineering and GitHub Actions capacity across manual exploration, scripted verification, automated test suites, agentic test synthesis, failure triage, and suite maintenance—and why observable proxy metrics (line/branch coverage, nominal test counts, green check badges) routinely diverge from post-merge defect prevention and economic return across the seven POM reference patterns in Section 13.1.

**Falsifiability and disconfirming observations.** Following [RepoTown's ODD standard](odd.md), the model is structured so its mechanisms can fail:
- If coverage-maximizing weak-oracle suites eliminate escaped specification defects at the same rate as independent specification-grounded suites, the oracle separation $P(O \mid T)$ is misspecified.
- If high-coupling GUI/E2E automation monotonically outperforms manual or API-level testing under rapid interface churn and infrequent execution, the maintenance cost submodel $C_{\text{maintenance},t}$ is falsified.
- If increasing flake rates leave triage cost, merge latency, and escaped regressions unchanged without consuming extra runner or engineering capacity, the operational reporting and trust loop $P(R \mid O, T)$ is misspecified.

**Engine alignment.** In RepoTown's simulation core, specification clarity and test assertions already act on latent faults in [`src/engine/playbooks/quality.js`](../../src/engine/playbooks/quality.js) and [`src/engine/playbooks/defects.json`](../../src/engine/playbooks/defects.json) (see [Model specifications, tests and code](../../skills/repotown/references/playbooks.md)), runner queues execute workflow jobs without inspecting hidden code truth, and maintenance competes with feature throughput. This ODD formalizes the empirical submodels and validation studies without hardcoding outcomes or silently repairing red checks on an actor's behalf.

---

## 3. Overview — Entities, state variables, and scales

**Entities, state and scales.** Repositories contain modular components, latent `Defect` records with `DefectDiscoverability` profiles across 10 categories, maintained `TestAsset` cohorts, GitHub Actions runner queues, single-entry cost ledgers, and bounded-rationality NPCs whose weekly simulation steps track hours, runner-seconds, and USD lifecycle economics.

### 3.1 Latent defects and `DefectDiscoverability` across 10 categories

Each implementation change can introduce zero or more latent `Defect` entities. Latent defects are privileged simulator ground truth until discovered through testing, review, or post-merge field escape. Every defect belongs to one of **10 `DefectDiscoverability` categories** (`DEFECT_CATEGORIES` in `src/engine/testing-model.js`), each parameterized by reproducibility, observability, trigger complexity, domain knowledge required, specification ambiguity, and escape severity weight:

| # | `DefectCategory` (`testing-model.js`) | Representative fault mechanism | Automated structural reach $P(T)$ | Default generated oracle $P(O \mid T)$ | Human exploratory $P(T) \cdot P(O \mid T)$ | Escape severity weight |
|---|---|---|---|---|---|---|
| 1 | `functional-logic` | Local arithmetic, operator, negation, or business-rule branch error | High | Moderate (high only with spec assertions) | Moderate | Moderate |
| 2 | `boundary-conditions` | Null/empty payloads, off-by-one bounds, malformed input parsing | High (property/fuzz & unit) | Moderate–High (crash/exception oracle) | Moderate | Moderate |
| 3 | `integration-contract` | Schema drift, serialization mismatch, status/type contract break | Moderate–High (contract/API suites) | High when typed/schema-checked | Low–Moderate | High |
| 4 | `concurrency-timing` | Async races, lock/order inversions, non-idempotent retries | Low & intermittent | Moderate when triggered, often masked as flake | Low | High |
| 5 | `performance-resource` | Quadratic blowups, memory/handle leaks, retry storms under load | Low in functional suites, High in load/perf checks | Moderate (threshold/timeout dependent) | Low–Moderate | Moderate–High |
| 6 | `configuration-compatibility` | Workflow YAML, permissions, env wiring, service-version skew | Low in unit mocks, High in integration CI | High (deployment/check failure) | Moderate | High |
| 7 | `usability-accessibility` | DOM/visual binding regressions, broken user flows, layout/a11y traps | Moderate (E2E/GUI, high churn cost) | Low for layout/UX, High for broken selectors | High ([Afzal et al. 2015](https://torkar.github.io/pdfs/ese-exp-test.pdf)) | Moderate–High |
| 8 | `missing-requirements` | Code faithfully implements a wrong or incomplete requirement interpretation | Moderate–High (code executes cleanly) | Very low if oracle mirrors implementation; High only with independent spec oracle | High ([Afzal et al. 2015](https://torkar.github.io/pdfs/ese-exp-test.pdf)) | High |
| 9 | `cross-component` | Multi-step state ordering and architectural boundary interactions | Low–Moderate unless seeded | Low–Moderate | High ([Afzal et al. 2015](https://torkar.github.io/pdfs/ese-exp-test.pdf); [Enoiu et al. 2017](https://ieeexplore.ieee.org/abstract/document/7927994)) | High |
| 10 | `regression` | Re-introduction of previously fixed behavior after refactoring or churn | High when regression asset stays active | High when asset is maintained; decays under starvation | Moderate | High |

Playbook quality bugs retain their existing IDs in testing records: a record ID is
`<pull id>:bug:<bug id>` (with the existing array-index fallback only when a bug
has no ID). The quality save validator requires string bug IDs; the fallback
is nevertheless reachable when the testing adapter receives a no-ID bug
directly. Its `<pull id>:bug:<active-array-index>` index is not retained when
that bug moves to `resolved`, so its testing record cannot then be matched.
No historical saved no-ID quality bug has been established. Matching an
unidentified resolved bug by order or content could assign evidence and
avoided incident cost to the wrong defect. Until a versioned identity
contract is established, do not transfer or credit a positional record after
resolution. Repeated checks add evidence to the same active record; they do not
re-discover a quality bug or credit avoided incident cost more than once.
Avoided incident cost is credited only when a testing-discovered defect is
resolved. Quality and testing discoveries use the same discovery-recording
mechanism, while testing evidence remains separate from the quality finding.

### 3.2 `TestAsset` lifecycle and cohorts

Persistent executable checks and structured manual charters are represented as `TestAsset` entities grouped into **cohorts** sharing origin, target layer, and assumption lineage:

- **Cohorts:** `manual-scripted`, `exploratory-charter`, `unit-automated`, `integration-api`, `e2e-gui`, `property-fuzz`, `agent-generated`, and `hybrid-seeded`.
- **State variables per `TestAsset` / cohort:**
  - `lifecycleState`: `candidate` $\to$ `filtered` $\to$ `active` $\to$ `degraded` (broken by intentional interface change) or `flaky` (nondeterministic pass/fail) $\to$ `quarantined` (muted/non-blocking) $\to$ `retired`.
  - `targetCategories`: Vector of coverage/reach weights across the 10 `DefectDiscoverability` categories.
  - `triggerReach` $P(T) \in [0, 1]$ and `oracleFidelity` $P(O \mid T) \in [0, 1]$.
  - `flakeProbability` $\phi \in [0, 1]$: Per-execution probability of spurious failure when no covered defect or contract break is present.
  - `interfaceCoupling` $\kappa \in [0, 1]$: Sensitivity to intentional UI/API/module churn (highest for brittle DOM `e2e-gui`, lowest for contract-isolated `unit-automated` and `specification` invariants).
  - `computeCostPerRun` $c_{\text{run}} \ge 0$: GitHub Actions runner-minutes consumed per execution.
  - `maintenanceDebt` $m \ge 0$: Accumulated drift reducing effective reach or triggering false-red build failures until repaired.
  - `assumptionLineage`: Identifier of the authoring human, specification artifact, or `(agentModelFamily, promptContextId)` used to evaluate correlated specification errors.

### 3.3 NPC testing beliefs

NPC developers, reviewers, and maintainers hold bounded local beliefs updated solely from observable repository events:

- `signalTrust` $\tau_i \in [0, 1]$: Actor $i$'s subjective belief that a red CI check indicates a genuine code defect rather than flake noise or stale test scaffolding.
- `perceivedProtection` $\hat{\pi}_i \in [0, 1]$: Actor $i$'s estimate of regression safety, inferred from observable structural coverage, green check streaks, and remembered post-merge incidents.
- `perceivedAutomationRoi` $\hat{r}_i \in \mathbb{R}$: Rolling heuristic comparing remembered manual testing effort saved against recent automation authoring, rerun waiting, and suite repair effort.
- `agentTestConfidence` $\alpha_i \in [0, 1]$: Willingness to accept agent-authored test diffs with light vs. deep assertion scrutiny.

### 3.4 GitHub Actions observable symptoms vs. latent causes

Consistent with RepoTown's core GitHub fidelity policy, GitHub Actions executes workflow runs and emits **symptoms**, never privileged causal labels:

| Latent simulation state (privileged ground truth) | Observable GitHub / CI symptom (actor-visible) | Required actor action to resolve |
|---|---|---|
| Latent defect triggered & caught by valid assertion | Check run `failure` (`red-assertion`) | Triage run log, confirm bug, commit fix |
| Latent defect executed, weak oracle asserts buggy output | Check run `success` (`green`), high line/branch coverage | None triggered in CI; surfaces only via independent review, exploratory session, or post-merge escape |
| No defect; transient timing/environment flake | Check run `failure` (`red-assertion` or `timeout`), flips `green` on rerun | Rerun job, spend $C_{\text{triage},t}$, optionally deflake or quarantine |
| Intentional UI/API change breaks coupled test selector | Check run `failure` (`red-assertion` or `compile-error`) | Spend $C_{\text{maintenance},t}$ to update test asset |
| Quarantined test triggered by real regression | Check run `neutral` / `skipped` (non-blocking) | Regression merges silently unless non-quarantined check or human catches it |

### 3.5 Scales

- **Time step:** One simulation step corresponds to one pull-request / CI cycle (or one scheduled work slot of 1 hour in calibrated portfolio timelines; multi-release ROI studies span 20–104 weekly regression cycles to match [Dobslaw et al. 2019](https://arxiv.org/abs/1907.03475)).
- **Time and economic units:** Work quantities are tracked in hours and runner service in seconds; the testing ledger records modeled cost amounts, displayed as USD-valued estimates under its configured rates. These are separate measures, not a conversion of observed human hours into actual payroll.
- **Repository scope:** Single repository or multi-team shared-runner portfolio with configurable PR arrival rate, interface volatility $v_t \in [0, 1]$, specification clarity $s \in [0, 1]$, and runner concurrency pool.

---

## 4. Overview — Testing activities, composable strategies, and scheduling

### 4.1 Six core testing activities

All testing behavior in RepoTown is composed from **6 atomic activities** that compete for finite engineering time and runner capacity:

1. **`scripted-manual-execution`** — Authoring manual test checklists ($C_{\text{design}}$) and executing repeatable human verification passes ($C_{\text{execution},t}$).
2. **`exploratory-investigation`** — Time-boxed, charter-guided human exploration adapting inputs dynamically from live system behavior to uncover ambiguous, stateful, and interaction defects ([Afzal et al. 2015](https://torkar.github.io/pdfs/ese-exp-test.pdf)).
3. **`automated-suite-authoring`** — Engineering persistent unit, API/integration, property, or E2E `TestAsset` checks ($C_{\text{implementation}}$) wired into GitHub Actions workflows.
4. **`agentic-test-generation-and-review`** — Invoking an automated generator or LLM coding agent to propose candidate tests, executing automated build/determinism/reach filters, and performing human PR review before merge ([Alshahwan et al. 2024](https://arxiv.org/abs/2402.09171)).
5. **`ci-execution-and-failure-triage`** — Running active automated cohorts on GitHub Actions ($C_{\text{compute},t}$), issuing reruns on suspected flakes, and diagnosing red workflow runs ($C_{\text{triage},t}$; [Micco 2016](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html)).
6. **`suite-maintenance-and-quarantine-hygiene`** — Repairing broken selectors/contracts after intentional changes, deflaking unstable checks, and rehabilitating or retiring quarantined assets ($C_{\text{maintenance},t}$; [Dobslaw et al. 2019](https://arxiv.org/abs/1907.03475)).

### 4.2 Eight composable strategies

A testing policy composes `(design, execution, evaluation)` actors across the 6 activities (`TESTING_STRATEGIES` in `src/engine/testing-model.js`):

| # | `TestingStrategy` (`testing-model.js`) | Design / Execution / Evaluation | Primary strengths | Primary failure modes |
|---|---|---|---|---|
| 1 | `scripted-manual` | Human / Human / Human | Low upfront tooling cost; resilient to minor selector churn | Linear cumulative execution cost $\sum_t C_{\text{execution},t}$; weak regression scaling |
| 2 | `exploratory` | Adaptive human / Human / Human | Superior discovery on `missing-requirements`, `cross-component`, `usability-accessibility` | Uncodified findings do not prevent future regressions automatically |
| 3 | `traditional-ci` | Human / Automated / Assertions | High $P(T)$ and strong $P(O \mid T)$ on `functional-logic`, `integration-contract`, and `regression` | Upfront implementation effort; requires continuous maintenance under interface churn |
| 4 | `property-based` | Human properties / Generated / Invariants | Broad input-space reach on `boundary-conditions`, `concurrency-timing`, and invariants | Requires formalizable properties; weaker on subjective UX or missing requirements |
| 5 | `generative` | Algorithmic / Automated / Explicit oracles | Rapidly expands structural coverage $P(T)$ at low authoring cost | Weak assertion sensitivity $P(O \mid T)$ without explicit external oracles ([Fraser et al. 2015](https://www.evosuite.org/study/)) |
| 6 | `ai-generated` | Agent / Automated / Generated assertions | Low authoring latency; multi-gate filtering bounds build/flake noise ([Alshahwan et al. 2024](https://arxiv.org/abs/2402.09171)) | Rejected-candidate compute tax; correlated assumption blind spots when sharing implementation context |
| 7 | `agentic-exploratory` | Adaptive agent / Agent / Model-assisted | Autonomous multi-step probing across workflows and configuration states | Inference cost; lower tacit domain intuition than specialist human exploration |
| 8 | `hybrid` | Configurable / Configurable / Configurable | Combines human exploratory discovery with codified CI regression protection ([Sunman et al. 2022](https://www.sciencedirect.com/science/article/pii/S016412122200139X)) | Requires explicit budget balance across exploration, automation, and maintenance |

### 4.3 Process overview and deterministic scheduling

**Processes and scheduling.** Within every weekly simulation step $t$, exogenous revision/churn arrivals, asset deterioration, manual/exploratory/automated/agentic testing, GitHub Actions runner execution, NPC triage/trust updates, maintenance servicing, and post-merge escape accounting execute in a fixed deterministic order.

Within every simulation step $t$, phases execute in a fixed causal order so outcomes never depend on actor iteration accidents:

1. **Demand and volatility arrival:** Sample exogenous feature/change arrivals and interface volatility $v_t$ from the study's policy-independent arrival stream.
2. **Specification and implementation:** Authors (human or coding agent) produce code changes, recording specification clarity and `assumptionLineage`, and introducing latent defects across the 10 categories according to task complexity and process controls.
3. **Suite drift from intentional churn:** Interface changes of magnitude $v_t$ transition coupled `active` automated assets into `degraded` state with probability proportional to $v_t \cdot \kappa$.
4. **Testing activity execution:** Allocated manual scripted passes, exploratory charters, new test authoring, and agentic generation funnels run within available engineering and runner budgets.
5. **GitHub Actions check evaluation:** Active non-quarantined automated assets execute on queued runners, emitting observable `green`/`red` check runs from deterministic defect triggers, broken contracts, and attempt-indexed flake draws.
6. **Triage, reruns, and belief updates:** Actors inspect or rerun failing checks according to `signalTrust` $\tau_i$ and merge-gate rules, incurring $C_{\text{triage},t}$, updating $\tau_i$, and deciding whether to fix defects, quarantine noisy assets, or merge.
7. **Suite maintenance and hygiene:** Remaining maintenance budget repairs `degraded` and `flaky` assets in priority order; unserviced assets accumulate `maintenanceDebt`.
8. **Release and post-merge accounting:** Merged changes carrying undetected latent defects eventually surface as escaped field defects/incidents, updating observable escape telemetry and cumulative $C_M$, $C_A$, and $MDV$ ledgers.

---

## 5. Design concepts — Emergence, adaptation, and objectives

**Decisions and emergence.** NPCs choose testing actions from observable checks, maintenance backlogs and deadline pressure. The following are hypotheses, not guaranteed outcomes.

- **Basic principles.** Testing effectiveness is the joint product of *reaching* faulty states, *recognizing* incorrect behavior with an independent oracle, and *acting* on reliable signals inside an economic budget. Automation shifts cost from per-execution human labor to upfront implementation, runner compute, churn-driven maintenance, and flake triage.
- **Reference patterns.** Check for high coverage with weak detection, volatility-dependent payback, flaky pass-to-fail transitions, loss of regression protection under maintenance pressure, and escapes under shared assumptions. A per-run flake fraction is not a false-positive fraction among failing builds.
- **Adaptation and objectives.** Static study arms hold activity shares fixed to isolate causal effects. Adaptive NPCs and Study G (`testing-adaptive-allocation`) adjust activity weights toward estimated observable Marginal Discovery Value—shifting effort from saturated coverage generation toward exploratory charters, specification hardening, or deflaking when pass-flip noise or post-merge escapes rise.

---

## 6. Design concepts — Learning, signal trust, and sensing boundaries

- **Learning and `signalTrust` dynamics.** A completed investigation classifies an observable symptom, not the underlying cause. An assertion failure can be misdiagnosed as code even when a broken test caused it. With confidence $c$, code raises trust by $0.09c(1-\tau)$ and a suspected flake lowers it by $0.085c$, subject to bounds. Infrastructure is recorded separately. No outcome update follows an unknown, uninvestigated, incomplete, or already-settled diagnosis. The coefficients are synthetic.
- **Evidence.** A workflow and each retry have distinct check IDs. Observations retain defect, revision, actual strategy, actor, manual or automated channel, check/session, asset where applicable, observation and confirmation times, and investigation IDs. Failed attempts awaiting investigation survive log compaction and saves. Discoveries count once per defect; overlapping channels split avoided value rather than multiplying it. In town, only a successful repair earns avoided value. A detected but unresolved defect merged into production still incurs remediation. Studies assume confirmed defects are fixed before release; suspicions alone do not prevent escape.
- **Strict sensing boundary.** Neither NPCs, adaptive policies, nor GitHub Actions workflows may read `latentDefects`, true $P(O \mid T)$, or $\theta_{\text{shared}}$. All runtime decisions condition exclusively on observable check conclusions, coverage reports, rerun flip counts, maintenance queue lengths, runner wait times, and confirmed bug reports.
- **Interaction.** Testing activities share repository runner concurrency (`actions.js`) and engineering hours with feature coding and PR code review (`review-gates.md`). Heavy E2E suites or $3\times$ flake retries lengthen CI queues for every open PR in the organization.

---

### 6.1 Observations, diagnosis and replay

Quality state v2 distinguishes an **incident** from an **observation** and a
**cause**. A public report starts `unknown`, or `suspected` with a component
hint. Neither searches hidden defects. A trusted scenario may declare causes;
an explicit `confirmed`, `rejected` or `superseded` diagnosis needs an
investigation and supporting evidence IDs. Only confirmed links resolve
escaped defects, within any stated component scope. One report can link many
causes and one escape can contribute to several reports. The latest diagnosis
is separate from history: retraction is not a refund or deletion of prior
knowledge. An unsupported diagnosis cannot teach an agent failure. Incident
response itself is observable operations practice.

The reference is `{repositoryId, changeId, defectId}`. Imported GitHub node
IDs survive renaming; absent an immutable ID, the supplied repository name is
the namespace, not a rename guarantee. A fork is not its upstream. Qualify
cross-trial joins with execution/branch ID, not seed or SHA. Retain local IDs
for deterministic draws. A local lookup must be unambiguous in its view.

One observation is identified **within that defect** by revision, channel,
strategy, asset, actor, check and attempt. Explicit IDs name, but cannot
duplicate or rebind, a tuple. Receipt order need not be time order. The first
accepted confirmation earns discovery once; a later confirmation of an
archived observation restores its detail and retains the original observation
time. Exact duplicates do not resample, teach, settle or increment counters.
An attempt can complete after another actor's, with its own recorded effort.

| Retained state | Contract |
| --- | --- |
| Evidence | 64 inspection rows including the first confirmation; up to 4,096 unique tuples **including** detail per defect. No sliding time horizon. Unconfirmed signals cannot displace confirmed detail. |
| Checks and investigations | 96 recent checks plus pinned outstanding work; 512 investigation records, with cumulative measurements separate from detail. |
| Settlements | 512 resolved/escaped and 512 retired detail rows. An unresolved escaped cause stays addressable after compaction. Pending verification is censored, not silently completed. |
| Incidents | 512 reports, up to 64 attribution transitions each. Archived plain report replay is inert; a new diagnosis against expired history is explicitly unsupported. |
| Activity identity | Up to 65,536 distinct introduced defects, check outcomes, review sessions and incident IDs **per domain per town**. Ledger entry identities outlive its 512 attribution rows. |

Capacity exhaustion rejects new work rather than forgetting old receipts.
Restore via the state loader, which validates identities and rebuilds indexes.
Incomplete historical receipt windows are unsupported, not treated as fresh
events; recoverable historical facts without provenance stay unknown.
The guarantee is exact within the retained lifetime of the target, not
unlimited mutation of archived fixed or retired records.

The historical weekly A–G model assumes complete aggregate post-release
feedback at the end of each week. Its field-loss and adaptive belief updates
are a modeling approximation, not individual incident investigations. The
shared public defect view does not identify a latent cause from those totals.
The native town instead requires an observed escape for individual attribution.

## 7. Design concepts — Stochasticity and deterministic non-redraw

- **Seeded stream isolation.** Exogenous task arrivals, latent defect generation, agent candidate synthesis, and environmental flake noise draw from separate seed-addressed PRNG substreams (`splitMix64` / `mulberry32` keyed by `(studySeed, replicateId, channel, step)`), preserving common random numbers across matched policy arms.
- **Deterministic non-redraw invariant.** Whether a deterministic `TestAsset` $a$ triggers ($T$) and its assertion oracle catches ($O$) a specific latent defect $d$ on an unchanged `(codeCommit, testRevision)` pair is a **deterministic pure function** of `(studySeed, defectId, assetId, codeCommit, testRevision)`—**never** an independent Bernoulli redraw on each CI execution. Re-running the exact same commit and test suite three times cannot magically turn a weak-oracle false negative into a defect catch. Only transient environmental/timing perturbations (`flake` and `concurrency-timing` schedule interleavings, indexed by `(step, runAttempt)`) vary across reruns of identical revisions.

---

## 8. Details — Initialization and input classification

**Initialization.** Matched comparative arms start from identical seeded repository snapshots and common-random-number (CRN) revision calendars (`testingWorkloadCalendar`), either greenfield or pre-populated with organizational archetype `TestAsset` cohorts and legacy maintenance debt.

**Inputs.** Cadence, runner slots and pricing are scenario inputs. Drift, compaction and trust learning are assumed mechanisms. Shared assumptions are hypotheses. The source catalog records denominators, transformations and transfer limitations; its bounds are not mandatory parameter limits.

---

## 9. Submodel — Defect detection decomposition

**Submodels.** Four coupled submodels govern single-asset and cohort-aggregated detection $P(D)=P(T)\cdot P(O\mid T)\cdot P(R\mid O,T)$, manual and automated lifecycle cost ledgers ($C_M, C_A, T^*$), counterfactual Marginal Discovery Value ($MDV$), and the 4-gate agentic candidate funnel with correlated assumption error $\theta_{\text{corr}}$.

For a latent defect $d$ of category $k(d) \in \{1, \dots, 10\}$ evaluated under testing activity or `TestAsset` $a$, single-check discovery probability decomposes into three conditional stages:

$$
P(D_{d,a}) = P(T_{d,a}) \cdot P(O_{d,a} \mid T_{d,a}) \cdot P(R_{d,a} \mid O_{d,a}, T_{d,a})
$$

1. **Trigger reach $P(T_{d,a})$:** Probability that input generation, workflow navigation, and execution environment reach the program state and input condition required to activate defect $d$, degraded by unresolved asset drift:

$$
P(T_{d,a}) = r_{k(d), a}^{\text{base}} \cdot g_{\text{seed}}(a, k(d)) \cdot \exp(-\lambda_{\text{drift}} \, m_a)
$$

   where $g_{\text{seed}}(a, k) \ge 1$ captures human-trace seeding boosts on stateful web/UI paths ([Sunman et al. 2022](https://www.sciencedirect.com/science/article/pii/S016412122200139X)) and $m_a$ is unserviced maintenance debt.

2. **Observation $P(O \mid T)$:** Observability, environment fidelity and reproducibility determine whether the triggered symptom can be seen.

3. **Recognition $P(R \mid O,T)$:** Oracle quality, human verification and correlated assumptions determine whether the symptom is recognized as incorrect. For effective review hours $h$, human recognition is scaled once by $1-\exp(-4h)$. Actual time funds execution; effective effort does not also depress trigger reach. Scheduling, quarantine, timeouts and triage are separate from this conditional probability.

**Cohort-correlated suite aggregation.** Adding $n_c$ homogeneous assets within the same cohort $c$ does not compound independently against the same category ceiling; effective cohort reach and oracle sensitivity saturate toward cohort ceilings $(\bar{T}_{k,c}, \bar{O}_{k,c})$ with within-cohort redundancy $\rho_c \in (0, 1)$, while independent modalities $c \neq c'$ combine across distinct failure surfaces:

$$
P(D_d \mid \mathcal{S}) = 1 - \prod_{c} \bigl(1 - P_{\text{cohort}}(D_d \mid \mathcal{S}_c)\bigr), \qquad P_{\text{cohort}}(D_d \mid \mathcal{S}_c) = \bar{T}_{k,c}\bigl(1 - (1 - \tilde{r}_{k,c})^{n_{c,\text{eff}}}\bigr) \cdot \bar{O}_{k,c} \cdot \bar{R}_{c}
$$

---

## 10. Submodel — Manual and automated lifecycle economics

Over an evaluation horizon of $H$ execution cycles ($t = 1, \dots, H$), cumulative manual and automated testing costs are tracked as modeled USD-valued amounts under the configured rate policy:

Ledger snapshots retain charged entry IDs to prevent duplicate charges after
restore. Older snapshots without IDs preserve their totals but cannot
recognize a replay of a charge made before the snapshot. The restored-ID list
grows with distinct charges. Avoided incident value remains a counterfactual
benefit, not expenditure; ledger engineering estimates are not automatically
additional to observed human labor. Quality and testing share discovery-ledger
increments, but retain their distinct evidence and detection transitions.

The ledger stores per-category valued totals and charge IDs, not the labor-hour
quantity behind each engineering charge. The testing simulation separately
reports modeled workload-hour totals, while developer studies observe scheduler
time; these aggregates have no shared charge identity or transaction-level
mapping. Therefore they cannot currently be reconciled or added without
double-counting risk. A causal reconciliation needs, at minimum, a shared
transaction/charge ID, the associated activity and actor, its labor quantity
and time interval, overlap/partition rules, and a common simulation horizon
and version. Combining valuations additionally needs an explicit rate policy
for labor and non-labor entries. Until those inputs exist, report hours and
ledger costs separately; do not infer missing hours from cost totals or add
ledger estimates to observed hours.

The testing Study's `humanWorkloadHours` is modeled allocation, not scheduler
observation. Its ledger IDs sometimes encode a revision or asset, while some
live-town IDs also encode an actor; persisted IDs alone do not link individual
amounts, quantities or work intervals to scheduler transactions. Some direct
charges include implementation valuations rather than recorded labor quantities.
The available scheduler labor aggregate therefore cannot establish which
testing estimates overlap observed human work. Runner service seconds, valued
compute charges and counterfactual avoided incident cost likewise remain
separate measures, not additional human labor or realized expenditure.

The focused conservation characterization in `test/testing-model.test.mjs` and
`test/testing-quality.test.mjs` verifies that changing the avoided-value input
changes reported counterfactual benefit without mutating saved expenditure,
charged-entry counts, testing cost, or single-charge conservation. Phase 2C
extends `createTestingLedger` so every charge records explicit labor quantities
(`quantityHours`) and causal entity metadata (`defectId`, `defectIds`,
`assetId`, `checkId`, `investigationId`, `repairId`, `prId`, `incidentId`,
`actorId`, `costKind`), deduplicates shared fixed incident base remediation
cost across multi-defect incidents via `chargeIncident` (`chargedIncidentIds`),
enforces at-most-once counterfactual avoided-incident credit per defect
(`creditedAvoidedDefectIds`), and exposes `ledger.reconcile({ humanAccounting })`.
Because testing engineering valuations and town scheduler intervals price
different modeling scopes, `reconcile()` reports both quantities alongside
`overlapPolicy: "separate-domain-valuation-do-not-sum"` rather than
silently summing them into a double-counted aggregate.

`realized-incident` posts one base for a report, even with no diagnosis, then
one severity amount per distinct (incident, defect). Another incident can
incur a new charge for the same unresolved defect. Under `modeled-expected`,
merge values exposure; subsequent attribution reveals existing valuations
without paying them again. Public allocation of a shared model base follows
the first visible member, not hidden posting order. Operational payback
uses the testing expenditure timeline, not hidden incident-only buckets.
Avoided loss is a counterfactual estimate. Neither a receipt nor a change of
diagnosis creates labor. `incidentValuationsUsd` separates modeled, realized
and historically unknown amounts; these are simulator valuations, not bills.

### Break-even measurement versions

The `testing-automation-roi` Study now declares measurement version **2**.
Its version is persisted in each trial's config as well as the Study manifest,
and is transported through the worker schema to all three testing tracks.
Conflicting per-arm version overrides are rejected rather than relabeled.
Resume and deterministic replay execute the persisted trial configs, not the
current catalog definition. Historical configs without a version select **v1**;
their observations, ledger summaries and snapshots retain their original
serialized shape. V2 ledger snapshots explicitly retain `measurementVersion: 2`;
restoration rejects an explicitly conflicting version. Other testing Studies
and live-town ledgers remain v1 unless explicitly selected otherwise.

Browser presentation and share links pin this Study's persisted
`protocol.measurementVersion` in the portable spec rather than substituting the
current catalog version. V1 historical rows without a version field remain
valid v1 observations; they are not rewritten. Version-pinned links retain the
version even for a complete built-in recipe. Unsupported versions are rejected.
Unversioned catalog IDs select the current definition, not an inferred
historical protocol.

Node validation, schema discovery, planning and execution accept the same
top-level `measurementVersion: 1 | 2` pin for this Study. Normalized specs,
definition fingerprints, new manifests, portable links and Clover
seeds/steps/arms overrides retain that pin. A per-arm or parameter override
cannot contradict it. New browser registrations and run records pin their
resolved protocol explicitly.

Pre-upgrade browser-local run records are recovered on read, without rewriting
their stored rows or storage. Recovery reconciles explicit spec/protocol/design
versions with the observations: a complete versionless testing observation
shape is the legacy v1 contract, while v2 observations carry their version.
Missing metadata with no observations, malformed observations, unsupported
versions and conflicting evidence fail explicitly. A current catalog default
is never used as evidence for an old run. Clover does not substitute its
metadata-only testing fallback when this versioned Study fails resolution.

Shares of this built-in Study with seed, horizon or arm overrides receive a
valid variant ID rather than an overridden built-in ID. For an explicitly
pinned v1 browser Study, `lastRun` also checks the pre-versioning cache key when
the `.v1` key is absent. It validates the legacy observations against the
selected protocol, arms, seeds and horizon before presenting them. It neither
rewrites the old cache nor creates version metadata, and v2 never uses this
fallback. An existing versioned cache always takes precedence.

The ledger's `realizedBreakEvenTick` is a **retrospective estimate**, not a
timestamped stream of avoided incidents. It spreads the final automated avoided
incident value uniformly across ticks `0..lastChargedTick` (including empty
ticks), and compares end-of-tick benefit with cumulative automated cost after
that tick's charges. It requires positive implementation investment and
positive cumulative automated cost. V1 historically credited just one benefit
increment per charged tick and checked crossings only there. V2 finds the first
crossing anywhere in that same horizon by solving constant-cost intervals
between charges; runtime depends on charged ticks, not horizon length.
Interval boundaries use exact integer arithmetic on the binary64 cost and
benefit values, so quotient rounding cannot shift parity past a later charge.
Later costs can erase an earlier crossing; this is first parity, not sustained
payback. V2 requires finite nonnegative benefits and costs and nonnegative
integer ticks below `Number.MAX_SAFE_INTEGER`; an unsupported version fails
rather than selecting a measurement silently.

The Study's separate `breakEven` metric is unchanged: the first observed
weekly end-of-period automated avoided value covering accumulated automated
investment, no earlier than week 2. Its `projectedBreakEven` uses that observed
week once reached, otherwise the ledger projection (which uses the retrospective
crossing when available). Neither estimate implements the non-inferior-discovery
manual-versus-automated empirical criterion below. No detection, valuation,
counterfactual, allocation or random-number mechanism changes in v2.

$$
C_M = C_{\text{design}} + \sum_{t=1}^{H} C_{\text{execution},t}
$$

$$
C_A = C_{\text{implementation}} + \sum_{t=1}^{H} \left(C_{\text{compute},t} + C_{\text{maintenance},t} + C_{\text{triage},t}\right)
$$

- **Manual lifecycle components:** $C_{\text{design}}$ captures upfront test-plan and charter design; $C_{\text{execution},t} = u_{\text{exec}} \cdot |\mathcal{S}_{M,t}| \cdot \omega_t$ scales linearly with regression execution indicator $\omega_t \in \{0, 1\}$ and manual suite scope.
- **Automated upfront implementation ($C_{\text{implementation}}$):** Includes test scaffolding, fixture engineering, agent prompt/review effort, and workflow wiring ([Dobslaw et al. 2019](https://arxiv.org/abs/1907.03475); [Rojas et al. 2015](https://www.evosuite.org/files/2014/issta15_study.pdf)).
- **Automated execution compute ($C_{\text{compute},t}$):** Sum of active asset runner costs plus retry multiplier $(1 + r_{\text{retry}} \cdot \hat{p}_{\text{red},t})$ and runner-queue delay cost when concurrency saturates.
- **Interface-volatility maintenance ($C_{\text{maintenance},t}$):**

$$
C_{\text{maintenance},t} = \sum_{a \in \mathcal{S}_{A,t}} c_{\text{repair}}(a) \cdot \mathbb{I}[\text{broken}(a, v_t, \kappa_a)] + C_{\text{deflake},t}
$$

  where breakage probability increases with interface churn $v_t$ and asset coupling $\kappa_a$ ([Dobslaw et al. 2019](https://arxiv.org/abs/1907.03475)). If allocated maintenance budget $B_{\text{maint},t} < C_{\text{maintenance},t}^{\text{req}}$, unrepaired assets remain `degraded` or move to `quarantined`, driving `maintenance-starvation-decay`.
- **Failure triage cost ($C_{\text{triage},t}$):**

$$
C_{\text{triage},t} = c_{\text{inspect}} \cdot \left(N_{\text{true-red},t} + N_{\text{flake-red},t} + N_{\text{churn-red},t}\right)
$$

  Because pass-to-fail transitions in large suites can be dominated by flakes ($N_{\text{flake-red},t} \gg N_{\text{true-red},t}$ even at $\phi \approx 0.015$; [Micco 2016](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html)), $C_{\text{triage},t}$ can erase execution-time savings unless flakiness is controlled.
- **Break-even horizon $T^*$:** The smallest cycle $H$ for which $C_A(H) \le C_M(H)$ at non-inferior confirmed defect discovery. Under high $v_t$ or low execution cadence, $T^* = \infty$ (automation never amortizes within system lifetime).

---

## 11. Submodel — Marginal discovery value ($MDV$) and saturation

To evaluate incremental testing investments across heterogeneous modalities rather than raw coverage percentages, RepoTown defines **Marginal Discovery Value ($MDV$)** for adding or reallocating a testing increment $\Delta \mathcal{S}$:

$$
MDV = \frac{\Delta \text{Unique confirmed defects}}{\Delta \text{Testing cost}}
$$

where:
- $\Delta \text{Unique confirmed defects} = \bigl|\mathcal{D}_{\text{confirmed}}(\mathcal{S} \cup \Delta \mathcal{S})\bigr| - \bigl|\mathcal{D}_{\text{confirmed}}(\mathcal{S})\bigr|$ counts **deduplicated** true defects confirmed prior to post-merge escape (discovering the same bug in unit, integration, and E2E checks contributes $1$, not $3$, and false alarms contribute $0$);
- $\Delta \text{Testing cost} = \Delta C_M + \Delta C_A > 0$ includes all upfront, compute, maintenance, and triage costs induced by $\Delta \mathcal{S}$.

Severity-weighted analyses additionally report $MDV_{\text{sev}}$ weighting each unique defect by its category escape severity. Under homogeneous coverage expansion, $\Delta P(T)$ exhibits concave diminishing returns while $P(O \mid T)$ hits the cohort's oracle ceiling, driving $MDV \to 0$ even while uncovered branches remain or newly generated tests still pass build gates.

---

## 12. Submodel — Agentic test generation funnel and correlated assumptions

### 12.1 Multi-stage validation and acceptance funnel

Following [Alshahwan et al. (2024)](https://arxiv.org/abs/2402.09171), an agentic test batch generating $N_{\text{cand}}$ candidate test classes/cases passes through four sequential gates:

$$
N_{\text{cand}} \xrightarrow{p_{\text{build}}} N_{\text{build}} \xrightarrow{p_{\text{det} \mid \text{build}}} N_{\text{reliable}} \xrightarrow{p_{\text{reach} \mid \text{det}}} N_{\text{improving}} \xrightarrow{p_{\text{accept} \mid \text{reach}}} N_{\text{accepted}}
$$

- **Automated filter compute:** Every candidate consumes generation tokens/compute; compiling candidates consume repeated test executions ($k_{\text{flake}} = 5$ runs in the assured profile) to screen out immediate flakiness; surviving candidates run differential coverage/reach measurement.
- **Human review cost:** Surfaced candidates require paid inspection. The simulated conditional acceptance rate depends on review rigor and oracle errors; the published recommendation acceptance rate is not a candidate-level parameter.
- **Unfiltered failure mode:** Bypassing automated determinism or incremental-reach gates (`unfiltered-agentic-generation`) sends $N_{\text{build}}$ or $N_{\text{cand}}$ directly into PR review or the active suite, inflating reviewer fatigue, $C_{\text{triage},t}$, and suite flakiness $\phi$.

### 12.2 Correlated implementation–oracle assumption model (Research Hypothesis)

When a requirement $s^*$ contains unstated or ambiguous edge behavior (category `specification-ambiguity`, `api-contract`, or `security-authorization`), an implementing actor forms a working interpretation $A_{\text{impl}}$ and a test-authoring actor forms an oracle interpretation $A_{\text{test}}$. Let $p_{\text{mis}} = \Pr(A_{\text{impl}} \neq s^*)$ denote the specification-misinterpretation probability (reduced by explicit specification work in `quality.js`).

Conditional on $A_{\text{impl}} \neq s^*$, the probability that the test oracle encodes the **exact same erroneous assumption** ($A_{\text{test}} = A_{\text{impl}}$, producing a green passing assertion on buggy code) is modeled as:

$$
\theta_{\text{corr}}(d, a) = \Pr(A_{\text{test}} = A_{\text{impl}} \mid A_{\text{impl}} \neq s^*) = \theta_{\text{shared}}(d, a) + \bigl(1 - \theta_{\text{shared}}(d, a)\bigr)\,q_{\text{coinc}}
$$

where $q_{\text{coinc}} \in [0, 1)$ is baseline coincidental misinterpretation and $\theta_{\text{shared}} \in [0, 1]$ indexes context coupling. The following ordered regimes are illustrative scenario assumptions, not an effectiveness ranking or a rule for classifying observed confirmations:
1. **Same agent, shared prompt/diff context** (`same-agent-same-context`): $\theta_{\text{shared}} = \theta_{\text{same}}$ (highest coupling; tests often read or co-generate alongside the implementation diff).
2. **Separate session, same model family, task-only prompt** (`same-family-clean-context`): $\theta_{\text{shared}} = \theta_{\text{family}} \le \theta_{\text{same}}$ (shared pretraining priors without implementation leakage; links to [The Monoculture](monoculture.md)).
3. **Cross-family independent agent from specification only** (`cross-family-spec-only`): $\theta_{\text{shared}} = \theta_{\text{cross}} \le \theta_{\text{family}}$.
4. **Independent human exploratory or formal specification oracle** (`human-independent-spec`): $\theta_{\text{shared}} \to 0$.

Because direct empirical estimates of $\theta_{\text{same}}$, $\theta_{\text{family}}$, and $\theta_{\text{cross}}$ do not yet exist in peer-reviewed field studies, RepoTown classifies this mechanism as an **unvalidated research hypothesis** and evaluates its consequences across full parameter sweeps rather than claiming a single calibrated value.

### 12.3 Structural confirmations

Quality measurement v1 called additional distinct detectors after the first
“independent”. Keep that reading only for v1. In v2, `totalConfirmations`
counts accepted confirmed observations. `distinctConfirmations` counts
detectors (channel, strategy and asset, or actor without an asset) per defect.
`independentConfirmations + correlatedConfirmations + unknownIndependence`
equals this distinct count, **not** the observation count.

Compare each detector's first confirmed provenance against the implementation
and all earlier detectors. A known shared dependency takes precedence over
missing fields. Otherwise independence requires identified, disjoint actor or
session, organization, specification/instructions, repository context, oracle,
examples and toolchain, plus model family and version for models or
interpretation for humans. Missing sources remain unknown. CI, production
and a cohort's representative model are not identified authors. These are
conservative structural criteria over existing agent materials; they do not
turn `computeAssumptionCorrelation` into a statistical test.

For example, another session can share a family, another model can share a
specification, and another organization can reuse the same generated oracle.
A human reading generated explanations may share the interpretation. Two
humans can share institutional assumptions. Separately authored acceptance
criteria or a pre-existing regression suite offer another source only to the
extent documented. Actor, organization, model, information and oracle
separation do not establish **statistical** independence.

---

## 13. Scientific validation and epistemic separation

**Correction and Phase 2C reassessment results.** With comparable Actions
accounting in the primary and marginal tracks (`PHASE_2C_BASELINE_VALIDATION`),
4 of 7 reference patterns passed prior to Phase 2C while
`weak-oracle-coverage-gap`, `interface-volatility-maintenance`,
`maintenance-starvation-decay`, and the held-out
`independent-review-plus-exploration-for-agents` intervention failed. Phase 2C
reassessed each discrepancy strictly through bug fixes and causal accounting
without tuning any empirical coefficient (`TESTING_VALIDATION_DISCREPANCIES` in
`src/engine/testing-validation.js` and `validationDiscrepancies` in
[`testing-evidence.json`](testing-evidence.json)):

- **Resolved by consolidation (`weak-oracle-coverage-gap`):** Eliminating the
  duplicate weak-oracle recognition redraw on deterministic hits and modeling
  4-engineer exploratory squad beliefs instead of pooling 160 h/week onto one
  fatigued individual lowered generative detection at 95% coverage from `0.775`
  to `0.172` and raised exploratory detection from `0.148` to `0.198`, advancing
  POM pattern pass count from `4/7` to `5/7`.
- **Preserved with machine-readable root-cause classification (3 remaining):**
  `interface-volatility-maintenance` (cash-basis `automationRoi` omits unpaid
  `maintenanceBacklog` liability while volatility increases exogenous defect
  volume; deferred to Phase 2E), `maintenance-starvation-decay` (aggregate
  triage debt does not preempt `testingBudgetHours`, and the starved arm
  allocates $2.7\times$ more new-test creation budget; deferred to Phase 2E/2F),
  and held-out `independent-review-plus-exploration-for-agents` (`strategy: "hybrid"`
  switches `agentSharePct` from `85` to `30`, altering exogenous defect mix;
  the fixed-share alternative still changes five factors, not just identity;
  deferred to Phase 2G). Passing regression tests never hides these remaining
  `failedPatterns` or `failedInterventions`, and held-out seeds test synthetic
  replication rather than external empirical truth.

### 13.1 Seven reproducible Pattern-Oriented Modeling (POM) reference patterns

`src/engine/testing-validation.js` and the study suite validate model behavior against **7 qualitative and semi-quantitative reference patterns** cataloged in [`spec/empirical/testing-evidence.json`](testing-evidence.json). A model parameterization is admissible only when it reproduces the empirically supported patterns simultaneously under matched seeds without hardcoding any outcome:

| # | Pattern ID | Reference causal pattern | Expected emergent simulation behavior & acceptance check | Primary metrics | Epistemic status |
|---|---|---|---|---|---|
| 1 | `repeated-regression-amortization` | **Repeated regression execution $\to$ Automation amortizes initial investment under favorable conditions** | Under frequent execution, low interface churn, and bounded $\phi$, $C_A(H) < C_M(H)$ for $H > T^*$ with finite $T^*$ ([Dobslaw et al. 2019](https://arxiv.org/abs/1907.03475)). | `cumulativeManualCost`, `cumulativeAutomatedCost`, `breakEvenHorizonSteps`, `netAutomationSavings` | Empirically supported |
| 2 | `interface-volatility-maintenance` | **High interface volatility $\to$ Increased automation maintenance** | Raising interface churn $v_t$ monotonically increases $\sum_t C_{\text{maintenance},t}$, broken-asset share, and $T^*$ (or drives $T^* = \infty$) especially for high-$\kappa$ GUI suites ([Dobslaw et al. 2019](https://arxiv.org/abs/1907.03475)). | `interfaceChurnRate`, `cumulativeMaintenanceCost`, `maintenanceShareOfAutomatedCost`, `brokenAssetRate`, `breakEvenHorizonSteps` | Empirically supported |
| 3 | `weak-oracle-coverage-gap` | **Weak test oracles $\to$ High coverage can coexist with poor detection** | Increasing $P(T)$ via assertion-weak or implementation-mirroring tests pushes structural coverage $> 80\%$ while `uniqueConfirmedDefects` plateaus and `escapedDefectRate` remains high ([Kurmaku et al. 2022](https://www.es.mdu.se/pdf_publications/6349.pdf); [Fraser et al. 2015](https://www.evosuite.org/study/)). | `structuralCoverage`, `conditionalOracleSensitivity`, `uniqueConfirmedDefects`, `escapedDefectRate`, `marginalDiscoveryValue` | Empirically supported |
| 4 | `exploratory-ambiguous-defect-discovery` | **Exploratory expertise $\to$ Improved discovery of ambiguous behavioral defects** | Skilled exploratory charters yield higher `ambiguousBehavioralDefectsFound` and severe-defect share per hour than scripted manual checklists or unguided coverage generation without higher false-report rates ([Afzal et al. 2015](https://torkar.github.io/pdfs/ese-exp-test.pdf)), and boost seeded crawl reach ([Sunman et al. 2022](https://www.sciencedirect.com/science/article/pii/S016412122200139X)). | `ambiguousBehavioralDefectsFound`, `highSeverityDefectShare`, `falsePositiveReportRate`, `seededAutomationReachGain`, `marginalDiscoveryValue` | Empirically supported |
| 5 | `flakiness-triage-trust-erosion` | **Increasing flakiness $\to$ Higher investigation costs and weaker signal trust** | Increasing $\phi$ drives `flakyTransitionShare` toward dominance of pass-to-fail signals, inflates $C_{\text{triage},t}$ and rerun delay, depresses `meanNpcSignalTrust`, and lowers $P(R \mid O, T)$ via dismissal or quarantine ([Micco 2016](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html)). | `flakyTransitionShare`, `cumulativeTriageCost`, `rerunQueueDelay`, `meanNpcSignalTrust`, `quarantinedAssetShare`, `operationalReportingProbability` | Empirically supported |
| 6 | `shared-agent-assumption-correlation` | **Shared agent assumptions $\to$ Potentially correlated implementation and testing failures** | For $\theta_{\text{shared}} > 0$ on underspecified tasks, same-context code+test generation sustains high `ciGreenPassRate` while increasing `escapedSpecificationDefectRate` relative to independent specification oracles. | `sharedAssumptionParameter`, `ciGreenPassRate`, `conditionalOracleSensitivityUnderSharedContext`, `escapedSpecificationDefectRate`, `independentAuditCatchRate` | Unvalidated research hypothesis |
| 7 | `maintenance-starvation-decay` | **Maintenance starvation $\to$ Deteriorating effective regression protection** | Capping maintenance allocation below churn-induced repair demand causes `effectiveActiveTestRatio` and `regressionDetectionProbability` to decline over time even as `nominalTestAssetCount` stays constant or grows. | `maintenanceAllocationShare`, `nominalTestAssetCount`, `effectiveActiveTestRatio`, `regressionDetectionProbability`, `postMergeRegressionEscapeRate` | Assumed behavioral mechanism |

### 13.2 Explicit four-tier epistemic separation

To prevent circular reasoning or overclaiming simulation outputs as empirical fact, every claim and parameter in this model is partitioned into four disjoint epistemic categories:

1. **(a) Empirically supported patterns:**
   - Structural coverage and creation-speed gains from automated test generation do not automatically translate into higher defect detection ([Kurmaku et al. 2022](https://www.es.mdu.se/pdf_publications/6349.pdf); [Fraser et al. 2015](https://www.evosuite.org/study/); [Rojas et al. 2015](https://www.evosuite.org/files/2014/issta15_study.pdf)).
   - Manual domain tests and automated generators exhibit distinct category sensitivity even at $\ge 96\%$ decision coverage ([Enoiu et al. 2017](https://ieeexplore.ieee.org/abstract/document/7927994)).
   - Automation ROI is gated by execution frequency, upfront implementation effort, and version-to-version interface maintenance spikes ([Dobslaw et al. 2019](https://arxiv.org/abs/1907.03475)).
   - Adaptive exploratory testing outperforms scripted manual execution on functional and severe behavioral defects within matched time budgets ([Afzal et al. 2015](https://torkar.github.io/pdfs/ese-exp-test.pdf)), and human traces improve subsequent automated web exploration ([Sunman et al. 2022](https://www.sciencedirect.com/science/article/pii/S016412122200139X)).
   - Low per-test flake rates ($\sim 1.5\%$) can account for the vast majority ($\sim 84\%$) of CI pass-to-fail transitions, inflating retry latency and eroding trust ([Micco 2016](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html)).
   - Production LLM unit-test generation exhibits steep candidate attrition across build, determinism, and coverage filters before human acceptance ([Alshahwan et al. 2024](https://arxiv.org/abs/2402.09171)).

2. **(b) Scenario anchors:** Published quantities describe their original cohorts only. See §1.3 for the synthetic checks, not matched external calibration.

3. **(c) Assumed behavioral mechanisms:**
   - Exponential drift $\exp(-\lambda_{\text{drift}} m_a)$ and discrete selector breakage linking interface churn $v_t$ to `maintenanceDebt` and `maintenance-starvation-decay` (POM Pattern 7).
   - Recency-weighted `signalTrust` updating $\tau_{i,t+1}$ and threshold rules governing when NPCs rerun, quarantine, or ignore failing checks.
   - Fine-grained baseline weights across the 10 `DefectDiscoverability` categories and within-cohort saturation curvature $\rho_c$.
   - Deterministic non-redraw hashing of `(codeCommit, testRevision)` trigger/oracle outcomes paired with attempt-indexed flake draws.

4. **(d) Unvalidated research hypotheses:**
   - **Correlated agent implementation and test-oracle assumptions ($\theta_{\text{shared}}$, POM Pattern 6):** Whether, and how strongly, co-generating code and tests with the same agent session or model family suppresses $P(O \mid T)$ on real-world specification ambiguities compared with clean-context, cross-family, or human-written specification tests.
   - **Long-horizon maintenance elasticity of LLM-authored test suites:** Whether accepted AI-generated tests incur higher, equal, or lower `interfaceCoupling` $\kappa$ and maintenance effort across multi-quarter refactors than human-authored tests.
   - **Observable-symptom adaptive $MDV$ policies (Study G):** Whether heuristics steering effort from observable rerun flips and escape counts consistently outperform fixed maturity allocations under non-stationary regime shifts.

### 13.3 Parameter uncertainty and structural non-identifiability

Even with exact telemetry over observable GitHub events, several parameter combinations are **structurally non-identifiable** without targeted experimental interventions or auxiliary instrumentation:

1. **Reach vs. oracle product non-identifiability ($P(T)$ vs. $P(O \mid T)$):** From post-merge defect escape counts alone, only the product $P(T) \cdot P(O \mid T) \cdot P(R \mid O, T)$ is observed; doubling $P(T)$ while halving $P(O \mid T)$ yields identical escape rates. Separating them requires structural coverage telemetry (observing $T$) paired with mutation/seeded-fault or independent audit checks (probing $O \mid T$).
2. **Low defect arrival vs. shared-context blindness ($\lambda_{\text{defect}}$ vs. $\theta_{\text{shared}}$):** High green PR check rates and zero short-term CI failures arise identically under (i) genuinely low specification-defect introduction or (ii) frequent specification misunderstandings shared identically between implementation code and same-agent tests ($\theta_{\text{shared}} \to 1$). Only downstream field escapes or independent specification audits separate the two regimes.
3. **Flake noise vs. brittle churn failures without rerun logs ($\phi$ vs. $v_t \cdot \kappa$):** Aggregate CI failure rates confound transient nondeterminism with deterministic selector breakage unless same-SHA rerun pass-flip telemetry is recorded.

Consequently, RepoTown studies report parameter sensitivity intervals across Latin hypercube / factorial sweeps rather than claiming unique inverse point identification from aggregate pass rates.

### 13.4 Model limitations and threats to validity

- **No repository-specific point forecasting:** Simulation outputs compare counterfactual policies under explicit scenario assumptions; they do not predict exact bug counts or dollar ROI for an arbitrary external codebase without local calibration.
- **Fault-proxy heterogeneity in literature:** Several foundational unit-testing studies rely on mutation scores or small seeded fault sets whose quantitative relationship to severe production incidents remains domain-dependent.
- **Tool-generation discontinuity:** Pre-2023 search-based generators (EvoSuite, CompleteTest) synthesize inputs and capture current-code assertions mechanically, whereas modern repository agents read issue prose, comments, and existing conventions—making oracle correlation ($\theta_{\text{shared}}$) rather than syntactic assertion poverty their primary hypothesized risk.
- **Human expertise variance:** Exploratory and specification effectiveness depend heavily on practitioner domain knowledge, represented only as coarse skill tiers in NPC populations.

---

### 13.5 Paired reassessment (TRACE v2)

**Protocol.** `reassessValidationDiscrepancies` retains the historical worker
and adds controlled runs of the same weekly model, not new Study registrations.
The [catalog](testing-evidence.json) records the two disjoint eight-seed
panels. For each seed use the control calendar, initial six assets and $144
opening debt, common repository profile, revision opportunities, complexity,
categories, severity and exogenous draws. Check the consumed workload digest,
revision and defect counts, opening stock, debt, team and runner capacity.
Change only the designated overlay (e.g. authorship or interface churn).
Discovery, repairs, asset creation and workload can then diverge. These are
effects of settings conditional on fixed inputs, **not** direct effects
holding all post-treatment mediators fixed.

For the 16-week verification panel use `ai-generated`, SaaS, 85% agent share,
same actor, baseline family and spec, no property validation, review setting
15 and 24 testing hours/week. Changing identity preserves model materials.
A different family requires a separate actor and is compared to that actor,
not the same-agent arm. An independent spec changes instructions alone.
Reject duplicate seeds, overlapping panels, identical levels and infeasible
settings. `verificationLevels` varies the second level of a named pair.
Report actual exposure, not a presumption that all switches fired. Review
settings at or below 15 do not activate the human gate.

**Results.** Every verification arm averaged 73.125 introduced defects, 161
revisions and 160 candidates on 2,560 team hours and six runners. Control
escaped 41.875. Deltas are treatment minus reference escapes; intervals
resample paired seed differences 1,000 times. The last column drops each seed
in turn. These are exploratory marginal intervals, not simultaneous tests;
fewer than four pairs are insufficient and unreached gates are inactive.

| Intervention | Mean delta | 95% interval | Leave-one-out range |
| --- | ---: | ---: | ---: |
| Separate actor only | −4.125 | [−6, −2.375] | [−4.571, −3.429] |
| Family within separate actors | −7.25 | [−10, −4.875] | [−7.857, −6.143] |
| Specification only | −7.25 | [−8.75, −5.625] | [−7.857, −6.857] |
| Property gate only | −7 | [−8.25, −5.75] | [−7.429, −6.571] |
| Review 15 → 80 | −7.75 | [−10.25, −4.875] | [−8.571, −7] |
| Agent share 85 → 30 | −9.125 | [−11, −7.5] | [−9.571, −8.429] |
| More resources: 24 → 36 h/week | −2.125 | [−3.003, −1.375] | [−2.286, −1.857] |
| First five changes together | −13.5 | [−15.625, −11.747] | [−14, −12.714] |

The property arm reached 41.75 checks. Review alone reached 43.375 human
reviews; review time rose 5.46 → 13.19 h, human workload 238.31 → 252.00 h
and testing cost $30,866 → $32,574. Actual agent share fell 85.17 → 27.90%
in the participation arm, reducing agent-authored candidate exposures from
115 to 37.375. The higher budget used 308.35 h and $39,855. The five-factor
bundle used 256.73 h and $33,175. Equal allocations are not equal expenditure.

Within the two 2×2 designs, main effects average over the other factor.
Identity/specification: −3.625 and −6.75, interaction +1 [−2.378, +3.75],
inconclusive. Property/review: −4.938 and −5.688, interaction +4.125
[+1.75, +6.375]. The latter improvements overlap. Several mechanisms
contribute; the bundle has no identified unique primary cause.

**Maintenance, 20 weeks.** Same 3,200 team hours, six runners and initial
stock within each panel. Demand and closing debt are estimated obligations,
not labor payments. Opening debt + added demand − cleared − retired debt =
closing debt (up to rounding). Cash ROI uses modeled avoided value against
paid automation costs, not realized savings.

| Measure (seed means) | Stable 10% | Volatile 70% | Maintained 38% | 3%, fixed total | 3%, fixed creation |
| --- | ---: | ---: | ---: | ---: | ---: |
| Introduced / escaped | 85.25 / 26.375 | 85.25 / 27.75 | 110.25 / 42.5 | 110.25 / 39.125 | 110.25 / 49.5 |
| Maintenance demand ($) | 1,160 | 3,784 | 2,529 | 3,926 | 2,524 |
| Paid maintenance (h / $) | 33.25 / 4,264 | 63.67 / 8,166 | 65.90 / 8,452 | 14.35 / 1,840 | 14.34 / 1,839 |
| Closing debt ($) | 242 | 562 | 96 | 3,037 | 1,507 |
| Testing spend ($) | 67,292 | 72,768 | 55,512 | 78,811 | 54,413 |
| Quality of original assets | .519 | .511 | .514 | .167 | .267 |
| New assets | 100.75 | 101.125 | 61.125 | 100.875 | 61 |

Interface churn alone changed cash ROI 1.0342 → .7876 (paired delta
−.2465 [−.370, −.116]); the escape delta +1.375 [−2.125, +4.75] is
inconclusive. The published three-seed 0.948 → 1.054 comparison also added
five defects and raised backlog from about $248 to $739. It is not a pure
churn effect.

At 48% volatility the maintenance plan falls 182.4 → 14.4 h. With a fixed
480-hour allocation, creation rises 148.8 → 232.8 h and manual/exploratory
inspection rises 148.8 → 232.8 h. The escape difference −3.375
[−7.128, +1] is inconclusive: fresh assets **and** inspection can compensate.
Holding both budgets at 148.8 h instead gives +7 escapes [+3.375, +11.5].
Unused allocation is not automatic labor recovery. Triage rises 67.14 →
124.26 or 109.05 h without full competition for feature capacity. Do not
settle these obligations here (2E).

**Historical sensitivity.** Keep the published failed starvation comparison
(49 → 44.333) alongside the source rerun (44.333 → 36.667); 48.667 with
approximate equalization is not the fixed-creation experiment. The hybrid
held-out intervention (+1.333) disabled generation. The historical
same-strategy bundle was −8.667 calibration, −14.333 held out. The default
three-seed panels still yield 5/7 patterns and three unresolved discrepancies.
Using eight seeds on the *legacy* design yields 6/7, a hybrid delta of
−2.125 and a bundled delta of −13.875. A changed sign under seed expansion
does not validate a mechanism. Keep the original failures, do not tune
coefficients, and do not transfer these results to external populations.

## 14. Experimental study suite (Studies A–G)

RepoTown operationalizes this model through **seven pre-registered comparative studies** (`Studies A–G`), executed with matched seeds, isolated workers, and common exogenous task arrivals:

| Study | Study ID | Manipulated factors | Primary outcome contrasts | POM patterns probed | Epistemic scope |
|---|---|---|---|---|---|
| **A** | `testing-strategy-comparison` | 8 composable strategies $\times$ 3 repository defect-mix profiles (logic-heavy, UI/workflow-heavy, ambiguity-heavy) | `uniqueConfirmedDefects`, severity-weighted escapes, `totalTestingCost`, $MDV$ | Patterns 3, 4 | Empirically anchored comparative evaluation |
| **B** | `testing-automation-roi` | Regression execution cadence (per-PR, weekly, monthly) $\times$ interface volatility $v_t \in \{\text{low}, \text{med}, \text{high}\} \times$ suite coupling $\kappa$ | $C_M(t)$ vs. $C_A(t)$, break-even step $T^*$, maintenance cost share | Patterns 1, 2 | Calibrated economic regime sweep |
| **C** | `testing-automation-saturation` | Incremental automation budget allocated to pure branch-coverage expansion vs. specification-oracle hardening vs. exploratory seeding | Saturation curve of `uniqueConfirmedDefects` vs. `structuralCoverage`, incremental $MDV$ | Patterns 3, 4 | Saturation & oracle-ceiling analysis |
| **D** | `testing-flakiness-trust` | Baseline flake rate $\phi \in [0, 0.05] \times$ retry policy ($0\times, 1\times, 3\times$) $\times$ quarantine threshold | `flakyTransitionShare`, $C_{\text{triage},t}$, CI latency, `meanNpcSignalTrust`, escaped concurrency/regression bugs | Pattern 5 | Behavioral trust & CI queueing experiment |
| **E** | `testing-agent-independence` | Verification provenance (`same-agent-same-context`, `same-family-clean-context`, `cross-family-spec-only`, `human-independent-spec`) $\times$ filter gates (unfiltered vs. 3-gate assured) $\times$ $\theta_{\text{shared}} \in [0, 0.8]$ | `ciGreenPassRate`, reviewer effort, `escapedSpecificationDefectRate`, net $MDV$ | Patterns 3, 6 | Hypothesis-generating sensitivity sweep |
| **F** | `testing-organizational-maturity` | Runner pool capacity $\times$ required PR review gates $\times$ specification discipline $\times$ protected maintenance share ($0\%$–$30\%$) | `effectiveActiveTestRatio`, `regressionDetectionProbability`, CI queue wait, long-horizon escape drift | Patterns 2, 5, 7 | Multi-factor organizational interaction |
| **G** | `testing-adaptive-allocation` | Static strategy budgets vs. coverage-chasing allocator vs. observable-symptom $MDV$/hygiene controller across phased regime shifts (greenfield $\to$ rapid UI churn $\to$ stabilization) | Cumulative quality-adjusted net value, escaped severity, $MDV$, active healthy suite ratio | Patterns 1, 4, 7 | Partial-observability policy benchmark |

### Study design notes

- **Developer-model boundary:** Failed checks expose a symptom before an
  investigation establishes a cause. Latent `checkExec` causes remain
  privileged evaluation data and do not update NPC beliefs. Exploratory review
  testing is evaluated even when ordinary review finds a defect, preserving
  its effort and learning trace. Triage effort references the exact check
  identifier instead of whichever check was logged most recently.
- **Execution and accounting:** Both the primary and 80% marginal tracks use the same Actions scheduling, retry and billing rules: one workflow per automated attempt, one service charge at the configured runner price and one environment charge. Idle capacity is unpriced. Zero testing has no harness, seeded suite, execution or testing charges, but production incidents still cost money.
- **Study A (`testing-strategy-comparison`):** Uses equal nominal weekly testing allocations, not identical realized costs. Manual-only and exploratory-only arms do not acquire CI assets or automated regression conversion. In town use `secondaryStrategies` to request additional modalities explicitly. A configured GitHub workflow may still fail independently of the testing policy.
- **Study B (`testing-automation-roi`):** Tests whether cadence and churn change payback; see §1.3 for why this is not a replication of the weekly GUI study.
- **Study C (`testing-automation-saturation`):** The protocol proposes tracking $MDV$ step by step as automated unit coverage rises from $20\%$ past $90\%$. Its checked-in 18-week recipe is a fixed automation ladder, not a threshold-triggered budget switch; the default run returns only its terminal aggregate, while `--trajectory` opts into per-week states.
- **Study D (`testing-flakiness-trust`):** Quantifies the "retry-and-quarantine trap": automatic retries mask immediate red builds at the cost of $2\times\text{–}3\times$ tail latency and runner contention, while aggressive quarantine restores green signal trust at the cost of silently muting checks on real `concurrency-timing` and `state-transition` regressions.
- **Study E (`testing-agent-independence`):** Varies shared assumptions and independent review. The direction and threshold of any change in specification escapes remain hypotheses.
- **Study F (`testing-organizational-maturity`):** Tests whether adding automated or agent-generated tests *without* runner capacity, review gates, and maintenance allocation degrades net delivery quality via queue congestion and `maintenance-starvation-decay`.
- **Study G (`testing-adaptive-allocation`):** Restricts the adaptive controller strictly to actor-observable telemetry (rerun pass flips, broken-selector failures, coverage plateaus, and reported post-merge escapes)—verifying whether observable proxies suffice to steer testing investment without privileged ground truth.

### Executable recipe fidelity and provenance boundary

The canonical protocols above describe the intended experiments. The catalog
entries are seven distinct, runnable arm sets in
`public/cracktro/studies/testing-{strategy-comparison,automation-roi,automation-saturation,flakiness-trust,agent-independence,organizational-maturity,adaptive-allocation}.json`.
Their JavaScript wrappers use `testing-schema.js` and the shared
`testingSimulation` implementation in `src/engine/testing-study.js`; they are
not seven independent simulation engines. Read the catalog's
`fidelityProfile` for the recipe-specific execution path, factors, resources
and limitations. In particular, do not substitute the ODD factor table for
what a checked-in recipe actually varies.

Each recipe step advances the model by one week (168 hours), but default runs
return only the terminal aggregate at the registered horizon—not a weekly
time series. Use the optional `--trajectory` run flag to capture state after
each step. Neither output is a per-test or per-defect event stream. The
checked-in recipe horizons are A 16, B 24, C 18, D 18, E 16, F 20 and G 18
weeks. The synthetic calendar generates revisions and latent defects from a
seed; matched arms and the within-trial counterfactual tracks use common
seeded inputs, while recipe settings such as release cadence, volatility or
archetype can intentionally change those inputs. The modeled team is four
engineers (160 engineering hours/week); the default testing budget is 24
hours/week and default Linux runner capacity is six, with recipe-specific
overrides. These are model resources, not measured staffing or hosted-runner
observations.

Some recipe/protocol differences are material to interpretation: A uses one
default SaaS defect workload rather than the protocol's three defect-mix
profiles; B uses numeric releases-per-week and has no explicit suite-coupling
sweep; C is an 18-week fixed automation ladder rather than the protocol's
20-week horizon; D stress-tests flakiness up to 34% and uses named quarantine
policies; E is a six-arm selection, not the proposed provenance/filter/shared
assumption factorial; F is seven archetype configurations rather than an
independent runner-capacity/review-gate/specification factorial; and G does
not instantiate the protocol's phased regime shifts. These recipe runs remain
synthetic: empirical sources motivate parameter choices and questions, but
they do not calibrate these outcomes into production forecasts.

Catalog fidelity profiles are discovery metadata only. They are not trial
inputs, run provenance or retroactive claims about previously saved runs;
adding them must not alter existing definition fingerprints or manifests.
Only a newly executed run's actual resolved definition and trial manifest
describe that run.

The canonical validation catalog identifies patterns and broadly associated
Studies, but does not yet link validation outcomes through mechanisms to all
actual recipe metric IDs. Do not propagate a failed or limited pattern to
Study measurements from shared worker paths or approximate metric-name
matches. See the [testing-study limitation propagation contract](testing-study-propagation.md)
for the missing versioned linkage, authoritative owners, and migration
criteria.

### Reproduction via `./repotown`

Run and inspect the testing effectiveness studies through RepoTown's canonical CLI entry point (Node 26.15.1+):

```sh
./repotown doctor
./repotown studies list
./repotown studies run testing-strategy-comparison
./repotown studies run testing-automation-roi
./repotown studies run testing-automation-saturation
./repotown studies run testing-flakiness-trust
./repotown studies run testing-agent-independence
./repotown studies run testing-organizational-maturity
./repotown studies run testing-adaptive-allocation
```
