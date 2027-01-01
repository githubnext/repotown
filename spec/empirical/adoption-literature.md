# Software adoption: evidence and validation targets

**A star is not a user, and silence is not abandonment.** A project can
gain attention while losing active users. It can receive more bug reports
because more people use it, even if each person encounters fewer failures.
The [outside community model](../community-model.md) describes people who
participate in repository work. Its contributor return rate does not measure
retention of everyone who uses the software.

This is a targeted review, not a meta-analysis or a calibration. The links
identify the original publications and the text checked (indexed excerpts
of the papers or book, or authors' abstracts where noted). The studies use
different units: people, devices, dependent projects, repositories and
events. **Measured** below means reported for that source population, not
measured in RepoTown. **Inferred** means estimated under a model or
classification rule. **Assumed** means a proposed mechanism or setting
that still needs evidence. No study below supplies a default town rate.

For **developers delegating work to coding agents**, see the
[separate parameter review](#coding-agent-adoption). Its unit is a work
attempt, not a new user of the software.

## Discovery and first adoption

**Everett M. Rogers (2003), [Diffusion of Innovations, 5th ed.](https://www.simonandschuster.com/books/Diffusion-of-Innovations-5th-Edition/Everett-M-Rogers/9780743222099)**,
Free Press, ISBN 9780743222099 (publisher's book excerpt). This synthesis
distinguishes knowledge, persuasion, decision, implementation and
confirmation. A decision can be reversed. Relative advantage, compatibility,
complexity, trialability and observability concern what potential adopters
perceive. Publicity can create awareness without convincing anyone to use
the product. The framework supplies neither conversion rates nor quotas
for how many people in a software community must adopt early.

**Frank M. Bass (1969), [A New Product Growth for Model Consumer Durables](https://doi.org/10.1287/mnsc.15.5.215)**,
*Management Science* 15(5), 215–227 ([paper](https://www.jstor.org/stable/pdf/2628128)).
The model concerns initial purchase, tested on eleven consumer durables.
In continuous time the first-adoption rate per remaining prospect is
`p + q * A / M`, where `M` is the fixed potential market and `A` counts
distinct prior adopters. Multiply by `M - A` for expected new adopters
per unit time. Both `p` (external influence) and `q` (imitation) are rates
per unit time, not percentages per simulation step. Values of `p`, `q`
and `M` fitted to an uptake series are inferred, not directly observed.

**Assumed extension:** letting only *active* users spread the word, varying
the market, or letting quality affect conversion changes the Bass model.
Count returning users separately; churn cannot subtract from cumulative
first use. Even a good fit to aggregate uptake does not identify peer
influence: publicity and shared demand can produce similar growth.

## Continued use, abandonment and replacement

**Stephan Sigg, Eemil Lagerspetz, Ella Peltonen, Petteri Nurmi and Sasu
Tarkoma (2016), [Sovereignty of the Apps: There's more to Relevance than Downloads](https://arxiv.org/abs/1611.10161)**,
arXiv:1611.10161 ([manuscript](https://arxiv.org/pdf/1611.10161), titled
*Sovereignty of the People* in the PDF). The authors observed 339,842
Android devices from June 2012 to July 2015. Using first and last observed
launches, they report average first-week user loss of about 70% across
apps versus 45% for the top 100. This is a contrast between selected
groups, not a causal effect of popularity. A launch span is not daily use,
uninstallation or permanent departure. A rarely needed developer tool
could be useful throughout a long gap.

**Hao He, Runzhi He, Haiqiao Gu and Minghui Zhou (2021), [A Large-Scale
Empirical Study on Java Library Migrations: Prevalence, Trends, and Rationales](https://doi.org/10.1145/3468264.3468571)**,
ESEC/FSE, 478–490 ([authors' abstract](https://hehao98.github.io/publication/2021-migration-empirical);
[replication package](https://zenodo.org/records/5091384)). Of 19,652 Java
GitHub projects, 8,065 had at least one library removal. The authors infer
that between 1,564 and 5,004 projects migrated at least once. Those are
classification bounds over project histories, not a confidence interval
or a weekly switching probability. Removing a dependency need not mean
adopting a substitute; neither event counts individual users.

## Acceptance, switching costs and satisfaction

**Fred D. Davis (1989), [Perceived Usefulness, Perceived Ease of Use, and
User Acceptance of Information Technology](https://doi.org/10.2307/249008)**,
*MIS Quarterly* 13(3), 319–340 ([abstract](https://misq.umn.edu/misq/article/13/3/319/191/Perceived-Usefulness-Perceived-Ease-of-Use-and)).
Across two studies of 152 users and four applications, usefulness correlated
more strongly with use than ease did. In study 1 the correlations with
self-reported current use were 0.63 and 0.45 respectively. Study 2 asked
about predicted future use. Neither correlation is an adoption probability
or a weight to apply to a feature.

**Greta L. Polites and Elena Karahanna (2012), [Shackled to the Status Quo:
The Inhibiting Effects of Incumbent System Habit, Switching Costs, and
Inertia on New System Acceptance](https://aisel.aisnet.org/misq/vol36/iss1/5/)**,
*MIS Quarterly* 36(1), 21–42 ([paper](https://www.jstor.org/stable/41410404)).
In the final sample of 334 students considering Google Docs instead of
email for group work, the results linked incumbent habit and perceived
transition and sunk costs to inertia and lower acceptance of a replacement.
A dissatisfied user may stay. Migration effort, prior investment and
perceived benefit are different constructs; a fixed penalty per month
of tenure would be an assumption.

**Barbara H. Wixom and Peter A. Todd (2005), [A Theoretical Integration of
User Satisfaction and Technology Acceptance](https://doi.org/10.1287/isre.1050.0042)**,
*Information Systems Research* 16(1), 85–102 ([paper](https://www.jstor.org/stable/23015766)).
In a survey of 465 data warehouse users at seven organizations, reliability
and accessibility were prominent predictors of perceived system quality.
The fitted model distinguishes satisfaction with the system from beliefs
about using it. Passing CI is not a survey of users; an unreleased fix may
not yet have changed anyone's experience.

**Anol Bhattacherjee (2001), [Understanding Information Systems Continuance:
An Expectation-Confirmation Model](https://doi.org/10.2307/3250921)**,
*MIS Quarterly* 25(3), 351–370 ([paper](https://www.jstor.org/stable/3250921)).
Among 122 online banking survey respondents (about 12% of those sampled),
confirmation of expectations and perceived usefulness were associated
with satisfaction. Satisfaction and usefulness predicted intention to
continue, not observed churn. An expectation gap could explain different
reactions to the same release, but its scale, memory and effect on actual
return are unmeasured here.

## Popularity, reporting and community growth

**Hudson Borges and Marco Túlio Valente (2018), [What's in a GitHub Star?
Understanding Repository Starring Practices in a Social Coding Platform](https://doi.org/10.1016/j.jss.2018.09.016)**,
*Journal of Systems and Software* 146, 112–129 ([paper, RQ4](https://arxiv.org/pdf/1811.07643)).
About three quarters of 791 survey respondents considered stars before
using or contributing to a project. The authors also examined the 5,000
most starred repositories on 23 January 2017. They selected 1,539 that used
semantic versioning for release analysis. The median ratio of weekly star
gains after major releases to weekly gains at other times was **1.49**,
with quartiles **0.83 and 3.37**. Yet the
median share of total stars acquired in those post-major-release weeks was
only **1.2%**. A high short-term rate can coexist with a small total share.
This selected sample does not establish an effect on usage or a guaranteed
boost even for stars.

**Sanjiv Das, Andrii Ieroshenko, Piyush Jain, David Qiu, Michael Chin and
Brian Granger (2026), [Project Life Cycles in Open-Source Software](https://arxiv.org/abs/2605.12738)**,
arXiv:2605.12738 ([preprint, Table I and Figures 6–7](https://arxiv.org/pdf/2605.12738)).
The authors fit Bass curves to monthly counts of developers committing
code, alongside growth measured by cumulative lines added and deleted.
Their full-history fits through January 2026 illustrate a different unit:
one person active in three months contributes three developer-months,
not three new adopters. A fit to these histories does not establish that
the same parameters forecast new users or even new contributors.

**Audris Mockus, Roy T. Fielding and James D. Herbsleb (2002), [Two Case
Studies of Open Source Software Development: Apache and Mozilla](https://doi.org/10.1145/567793.567795)**,
*ACM TOSEM* 11(3), 309–346 ([paper](https://herbsleb.org/web-pubs/pdfs/mockus-two-2002.pdf)).
In the Apache archives, about 3,060 people filed 3,975 problem reports;
591 reports led to code or documentation changes. Separately, 182 people
contributed to 695 fixes. These groups can overlap. Reports included
duplicates and configuration problems; the paper's “PR” means problem
report, not pull request. There is no denominator of all users or all
encountered defects from which to estimate the probability of filing.

**Assumed reporting mechanism:** if each failure encounter can yield one
report, expected reports depend on active user-days, failures per user-day
and the chance of reporting a failure. Issue counts alone cannot separate
these factors. Feature requests and support questions need different
denominators; counting them as failures would make quality look worse as
the community grows.

**Kazi Amit Hasan, Marcos Macedo, Yuan Tian, Bram Adams and Steven H. H. Ding
(2023), [Understanding the Time to First Response in GitHub Pull Requests](https://doi.org/10.1109/MSR59073.2023.00015)**,
MSR, 1–11 ([paper, RQ4, Table VIII](https://ar5iv.labs.arxiv.org/html/2304.08426)).
The study examined 111,094 closed pull requests in ten popular projects.
In all ten, newcomers receiving a first human response within one day
were more likely to contribute again than those receiving one later.
Bot replies can precede human attention. Task difficulty and contributor
motivation may affect both response and return; the closed sample also
omits still-open work. This is evidence about repeat contribution, not
conversion from user to contributor.

## Release bursts and self-excitation

**Dennis Pagano and Walid Maalej (2013), [User Feedback in the AppStore:
An Empirical Study](https://doi.org/10.1109/RE.2013.6636712)**,
IEEE Requirements Engineering Conference, 125–134 ([paper](https://ase.in.tum.de/lehrstuhl_1/images/people/pagano/RE2013PaganoMaalej.pdf)).
The 1,126,453 Apple App Store reviews of 1,100 apps covered only the
latest release of each app. Feedback concentrated in the first days
with a long tail; the authors rejected an exponential distribution.
This was not a controlled before/after comparison. Like the star study,
this supports looking for time-local changes, not applying the same pulse
to reviews, stars, issues and adoptions.

**Alan G. Hawkes (1971), [Spectra of Some Self-Exciting and Mutually
Exciting Point Processes](https://doi.org/10.1093/biomet/58.1.83)**,
*Biometrika* 58(1), 83–90 ([paper](https://www.jstor.org/stable/pdf/2334319.pdf)).
In a self-exciting process, past events raise the conditional arrival
rate of later events. Hawkes gives an example with the same second-order
properties as a process driven by a random external rate. Clustering or
autocorrelation alone cannot identify contagion.

**Assumed alternatives:** a dated release can temporarily raise baseline
attention even if no user has acted. Self-excitation instead predicts extra
arrivals after *events*, including outside release windows. Estimate the
two separately. A fixed decay time, pulse amplitude and expected number
of follow-on events are assumptions until fitted. A release may itself
respond to rising issue volume, so neither timing nor a better forecast
alone establishes causality.

## What would validate the model?

These are proposed comparisons, **not observed RepoTown results**. Choose
the product and adoption unit first. For example, track first successful
use by a person for an application, or first direct dependency declaration
by a project for a library. Do not pool those cohorts.

| Target | Comparison on independent observations |
| --- | --- |
| Uptake | Compare weekly first uses, cumulative penetration where the market is known, and peak week against constant-hazard and Bass baselines. If only early growth is observed, vary market size rather than claiming to have identified saturation. |
| Retention and switching | Among first-use cohorts with full follow-up, compare activity on days 7 and 30, gap lengths and returns after inactivity. Report last-seen spans separately. For libraries, compare removals with and without a linked replacement. Censor incomplete follow-up rather than counting it as loss. |
| Experience | Compare repeated usefulness, ease, reliability and satisfaction ratings with later observed use, stratified by incumbent use and migration burden. Check whether dissatisfied users sometimes stay. Without surveys, leave beliefs unvalidated. |
| Participation | Compare weekly distinct first-time and repeat reporters and pull request authors, one-time author share and time to a second contribution. Separate human, bot and absent replies. Count an issue created to support a pull request separately from unsolicited demand. Only compute reports per active user-day with independent usage data. |
| Bursts | For each event type compare the seven days following a release with matched non-release weekdays, report pre-release trends, and compare daily excess counts and time back to baseline. Separate major releases, overlapping windows and zero baselines. Check both the rate ratio and share of total activity. |

Freeze definitions, horizon, error metrics and splits before fitting.
Hold out later windows and entire projects, including quiet ones. Compare
daily count errors and predictive interval coverage against a weekday
baseline, then add release dates, then event history. If event history
does not improve held-out forecasts over the release-aware baseline, the
extra feedback mechanism lacks predictive support. Report uncertainty
across projects separately from simulation seed variation.

Public repository history can test attention and participation patterns,
not the size or satisfaction of the silent user base. Use consented
aggregate usage and survey data for those outcomes or mark them unknown.
Matching synthetic curves to a published example checks model behavior,
not empirical validity. Follow the [study protocol](studies.md) for paired
simulation comparisons.

## Coding agent adoption

The [native mechanism audit](../agent-adoption-mechanisms.json) separates
two questions. `parameterEvidence` records where the **numbers in the
model** came from: nine hypothetical and six convenience assumptions.
Eight entries already linked contextual catalogs. `parameterLiterature`
is a separate review. Join its `parameters` by `identity`, then resolve
`sourceIds` against its `sources`. Twelve inputs have context only; three
have explicit gaps. **None of the 15 has an applicable empirical estimate
here.** No model input, support bound, prior, historical receipt or
validation status changed.

This targeted review checked indexed excerpts of primary papers, authors'
abstracts and a research update, plus one provider billing reference. Direct
full-text downloads were unavailable. The map identifies the text checked,
sample, observation and uncertainty for each source. It does not certify
other claims in the older catalogs. A gap means this review found no
applicable source, not that no study exists.

### What to measure first

The [recovered four-day screen](adoption-qualification.md) motivates the
order below. For balanced clean merges the largest supported mean absolute
effects per unit of prior quantile were initial defects (1.000),
implementation (0.875) and verification minutes (0.719). Each had only
two of four valid transitions, on different backgrounds. **Only verification
minutes directly varies one of the 15 inputs.** The first two comparisons
switch modes, not individual coefficients. These are measurement priorities,
not a stable ranking of real-world effects.

**Initial defects: producer health and defect density.**
In [SWE-bench Verified](https://arxiv.org/html/2503.15223), running the
full developer suites exposed failures in 7.2–8.4% of patches that had
passed the benchmark checks, depending on the tool. This is a between-tool
range among selected patches, not a confidence interval or a count of
distinct introduced faults. In [1,210 merged agent bug fixes across 206
Python repositories](https://arxiv.org/html/2601.20109v1), most newly
reported static-analysis issues were code smells. Neither source sees all
first attempts. Retain rejected and unfinished attempts, adjudicate faults
blind to origin, and link introductions to revision, changed size and later
repairs. Without an independent health scale, a higher generation coefficient
and worse producer health can explain the same defect counts.

**Implementation: manual work, delegated work and speed.**
[Peng et al.](https://arxiv.org/pdf/2302.06590v1) recruited 95 programmers
for a JavaScript HTTP server task. Among completers, mean time with Copilot
access was 55.8% lower (reported 95% CI for reduction 21–89%).
[METR](https://arxiv.org/pdf/2507.09089v2) randomized AI permission across
246 tasks from 16 experienced open-source contributors on familiar projects.
Time was 19% higher (confidence interval 2–39% higher per the
[authors' update](https://metr.org/blog/2026-02-24-uplift-update/)).
The estimates concern different tasks, tools and selection rules. Neither
is a machine-speed multiplier. Even [timed agent sessions](https://arxiv.org/html/2610.09944v2)
across 222 mixed benchmark tasks include harness behavior. Measure active
human work, machine service, waits and CI separately, including concurrent
attempts; anchor demand before estimating a speed ratio.

**Verification: perceived minutes, quoted minutes and baseline review.**
In a [survey of 203 developers](https://arxiv.org/pdf/2611.10058), 38%
cited excessive guidance and correction effort as a reason to avoid
delegation. That is neither a percentage of tasks nor expected review
minutes. METR participants forecast a speedup despite the observed slowdown.
Elicit expected review cost **before** each decision, including refusals.
Independently time inspection per reviewer and revision by size and route.
In [72 experimental reviews](https://arxiv.org/pdf/2411.11401), median total
sessions were 37 minutes manually and 42 with an automated starting review.
Reviewer assistance is not agent authorship; session totals include comments.
At [Google](https://storage.googleapis.com/gweb-research2023-media/pubtools/4476.pdf),
median delay to initial feedback rose from under an hour for small changes
to about five hours for very large ones. Delay is not active service. Neither
result identifies the baseline work distribution or an override per size unit.

### Other inputs and gaps

* **Session limit, supervision capacity and steering.** In a
  [16-person crossover study](https://arxiv.org/abs/2609.33113), participants
  supervised about one more concurrent agent at peak with coordination
  support. Peak use is not entitlement or a saturation threshold. Obtain
  configured caps and blocked claims, then vary active load at fixed tooling.
  In [about 15 hours of shadowing 11 developers](https://arxiv.org/abs/2610.33588v1),
  prompting and checking occupied 33.4% of time on average. Measure stage
  frequency and duration separately by proficiency; neither can be recovered
  from that combined share.
* **Oracle quality.** [EvoSuite experiments](https://www.evosuite.org/wp-content/papercite-data/pdf/tosem_userstudy.pdf)
  found coverage gains without consistent fault-detection gains. Check that
  the generic asset fallback was actually used, then observe trigger,
  visibility and recognition on known faults. No testing-strategy transition
  qualified in the historical balanced screen; missing support is not zero.
* **Four valuations.** [GitHub Actions rates](https://docs.github.com/en/billing/reference/actions-runner-pricing)
  vary by runner class and round usage per job. Match billable units to
  invoices rather than multiplying queue time by a list price. The remaining
  gaps are loaded engineering cost (needs payroll and scheduled hours),
  token-equivalent cost (needs conversion to metered usage) and clean-merge
  value (needs downstream outcomes and a counterfactual). Specify these for
  the scenario, not by fitting to simulated delivery.
