# Software architecture and change propagation: evidence and validation targets

**A dependency exposes a consumer to change. It does not require an edit.**
Suppose a report calls a formatter that calls a date parser. Replacing the
parser's cache and changing its return type have the same structural reach.
The first change may stop at the parser. The formatter may absorb the second
without changing the report. Neither path by itself implies a failed check.

This is a targeted review, not a meta-analysis or a calibration. Publication
links identify the primary sources; identifiers were checked against public
records and findings against indexed paper excerpts or authors' abstracts.
**Model** labels proposed measurement choices or assumptions for RepoTown.
**H1-H6** are hypotheses to test, not findings or prescribed game outcomes.

## Information hiding and software evolution

**Design argument.** [Parnas (1972), *On the Criteria To Be Used in
Decomposing Systems into Modules*](https://doi.org/10.1145/361598.361623),
Communications of the ACM 15(12), 1053-1058, compares two designs for a
keyword-in-context index. One follows processing steps; the other hides
decisions likely to change, such as storage representation. This illustrates
a mechanism for localizing edits, not a measured benefit per new module.

**Software evolution.** [Lehman (1980), *Programs, Life Cycles, and Laws
of Software Evolution*](https://doi.org/10.1109/PROC.1980.11805), Proceedings
of the IEEE 68(9), 1060-1076, describes how changes in real-world activities
create pressure to adapt the systems embedded in them (E-type software).
[Lehman et al. (1997),
*Metrics and Laws of Software Evolution: The Nineties View*](https://doi.org/10.1109/METRIC.1997.637156),
METRICS, 20-32, Table 1, propose system-level regularities: continuing
change and growth, self-regulation, limits on organizational activity and
familiarity, feedback, and tendencies toward increasing complexity and
declining quality unless maintained. Their Fastwire size trend alone could
not distinguish adaptation from functional growth.

Across 810 Linux kernel versions over 14 years, [Israeli and Feitelson
(2010), *The Linux Kernel as a Case Study in Software Evolution*](https://doi.org/10.1016/j.jss.2009.09.042),
Journal of Systems and Software 83(3), 485-501, found that median cyclomatic
complexity per function fell even as the count of highly complex functions
grew. A larger system need not have a more complex typical function.

**Model.** Record the requested change, its intended targets and the
contract each consumer uses before examining the patch. Track functionality,
size, complexity distributions and maintenance effort separately by release.
Do not increment complexity just because a pull request (PR) merged.

**H1.** Under the same requests, hiding a volatile representation should
reduce edits outside its module more for representation changes than for
changes to the promised behavior. Equal reductions for both weaken the
information-hiding explanation.

## Design structure matrices: potential exposure

[Steward (1981), *The Design Structure System: A Method for Managing the
Design of Complex Systems*](https://doi.org/10.1109/TEM.1981.6448589),
IEEE Transactions on Engineering Management EM-28, 71-74, treats cycles in
design tasks as a planning problem. [MacCormack, Rusnak and Baldwin (2006),
*Exploring the Structure of Complex Software Designs: An Empirical Study of
Open Source and Proprietary Code*](https://doi.org/10.1287/mnsc.1060.0552),
Management Science 52(7), 1015-1030, instead map dependencies between source
files. In their comparison of similarly sized Mozilla versions before and
after redesign, propagation cost fell from 17.35% to 2.78%. This measures
potential reach, not observed maintenance savings.

**Model.** In a design structure matrix (DSM), let a row depend on a column.
From the direct links, build a visibility matrix marking all reachable
elements, including each element itself.
Propagation cost is the fraction of all ordered pairs marked, weighting
each possible origin equally. The report, formatter and parser give six
marked cells out of nine. Read the parser's column for its two potential
downstream consumers, excluding itself. Count a consumer once across cycles
and converging paths. Keep this metric distinct from exposure weighted by
actual demand; changing file boundaries or the edge definition changes it.

## Coupling, change impact analysis and ripple effects

**Structural coupling** records a relation such as an import at a revision.
In Java histories, [Geipel and Schweitzer (2012), *The Link between
Dependency and Cochange: Empirical Evidence*](https://doi.org/10.1109/TSE.2011.91),
IEEE Transactions on Software Engineering (TSE) 38(6), 1432-1444, found
dependency and co-change associated, yet about half the dependencies never
participated in an observed co-change.

**Logical and evolutionary coupling overlap in the literature.** [Gall,
Hajek and Jazayeri (1998), *Detection of Logical Coupling Based on Product
Release History*](https://doi.org/10.1109/ICSM.1998.738508), ICSM, 190-197,
inferred candidate links from 20 releases of a telecommunications system
and checked change reports. [Zimmermann et al. (2005), *Mining Version
Histories to Guide Software Changes*](https://doi.org/10.1109/TSE.2005.72),
TSE 31(6), 429-445, used associations in change sets to recommend further
edits in eight open-source projects, including links beyond static analysis.

**Impact depends on the question.** [Law and Rothermel (2003), *Whole
Program Path-Based Dynamic Impact Analysis*](https://doi.org/10.1109/ICSE.2003.1201210),
ICSE, 308-318, use execution profiles to narrow possible behavioral effects;
unexecuted paths remain uncertain. [Hassan and Holt (2004), *Predicting
Change Propagation in Software Systems*](https://doi.org/10.1109/ICSM.2004.1357812),
ICSM, 284-293, evaluated edit predictions on five open-source histories.
Static call/use/definition relations alone missed many co-edits captured
by layout or history. An executed path and an edited file are different
outcomes.

**Model.** Distinguish a shared logical obligation (e.g. two independent
readers of the same date format) from evolutionary evidence for it. Record
how many earlier change sets touched both files and what fraction of those
touching the first also touched the second. No prior touches means unknown.
Compare with the second file's base rate; flag bulk formatting, generated
files and bundled requests. Do not count co-change twice as evidence for
two independent mechanisms.

**H2.** Adding prior co-change to structure and edit frequency should improve
precision at fixed recall for future extra edits. Score predictions against
independently attributed ripple edits, excluding initial targets. Also report
misses by dependency distance and outside the graph. With only PR file lists,
the test predicts co-edits, not which edit caused another.

## Complexity, cohesion and maintainability

[McCabe (1976), *A Complexity Measure*](https://doi.org/10.1109/TSE.1976.233837),
TSE SE-2(4), 308-320, quantifies control-flow structure. [Chidamber and
Kemerer (1994), *A Metrics Suite for Object Oriented Design*](https://doi.org/10.1109/32.295895),
TSE 20(6), 476-493, measure lack of cohesion through pairs of methods and
their use of instance variables. Neither measures developer time. [Li and
Henry (1993), *Object-Oriented Metrics That Predict Maintainability*](https://doi.org/10.1016/0164-1212(93)90077-B),
Journal of Systems and Software 23(2), 111-122, predicted maintenance in
two commercial systems using lines changed per class as the effort proxy.

**Model.** A synthetic module's concentration of related responsibilities
is a cohesion proxy, not the class metric. Measure maintainability by
active implementation, review and repair minutes on a subsequent task at
a common acceptance standard. Report waiting time and failures separately.

**H3.** At comparable size, prior activity, task scope and author familiarity,
lower complexity and higher cohesion should each predict fewer follow-up
minutes. No improvement over that baseline on held-out tasks argues against
using those proxies as effort multipliers.

## Architectural erosion, technical debt and refactoring economics

**Concepts.** [Perry and Wolf (1992), *Foundations for the Study of Software
Architecture*](https://doi.org/10.1145/141874.141884), ACM SIGSOFT Software
Engineering Notes 17(4), 40-52, distinguish erosion through violations of
architectural constraints from drift away from a coherent design. A new
dependency is not a violation without an intended boundary. [Cunningham's
1992 experience report, *The WyCash Portfolio Management System*](https://doi.org/10.1145/157710.157715),
ACM SIGPLAN OOPS Messenger 4(2), 29-30, offers debt as an analogy for early
delivery followed by design repair, not a universal interest rate.

**Evidence and estimates.** [Xiao et al. (2016), *Identifying and Quantifying
Architectural Debt*](https://doi.org/10.1145/2884781.2884822), ICSE, 488-498,
found that the top five identified debts per project accounted for 20-61%
of bug-fixing churn across seven Apache projects. Concentrated churn is not
necessarily avoidable work. [Kazman et al. (2015), *A Case Study in Locating
the Architectural Roots of Technical Debt*](https://doi.org/10.1109/ICSE.2015.146),
ICSE vol. 2, 179-188, projected returns from proposed refactorings in one
industrial system; the after-state was a forecast. In Windows 7, [Kim,
Zimmermann and Nagappan (2014), *An Empirical Study of Refactoring Challenges
and Benefits at Microsoft*](https://doi.org/10.1109/TSE.2014.2318734),
TSE 40(7), 633-649, found larger reductions in dependencies but more size
growth among preferentially refactored modules. Selection was not random.

**Model.** Version the intended constraints. Distinguish the cost to repair
a violation (principal) from extra work on later touches relative to a
repaired alternative (interest). Do not charge the same effort again through
RepoTown's [regional debt ledger](../../skills/repotown/references/playbooks.md#manage-technical-debt).

**H4.** The same refactoring should break even earlier under frequent
relevant changes than under rare ones. Break-even is the first point when
cumulative effort saved versus deferral covers the refactoring, migration,
review, testing and regression repairs for equivalent delivered work.
Report displaced deliveries, unfinished work and remaining principal at
cutoff. A quieter queue or fewer edges alone is not payback.

## Conway's law and socio-technical congruence

[Conway (1968), *How Do Committees Invent?*](https://www.melconway.com/Home/Committees_Paper.html),
Datamation 14(4), 28-31, argues that communication paths constrain the
interfaces teams can negotiate. [Cataldo, Herbsleb and Carley (2008),
*Socio-Technical Congruence: A Framework for Assessing the Impact of Technical
and Work Dependencies on Software Development Productivity*](https://doi.org/10.1145/1414004.1414008),
ESEM, 2-11, associated better coordination alignment with shorter resolution
times across 2,375 multi-team modification requests. [Mauerer et al. (2022),
*In Search of Socio-Technical Congruence: A Large-Scale Longitudinal Study*](https://doi.org/10.1109/TSE.2021.3082074),
TSE 48(8), 3159-3184, found no significant relation between their network
motif measure and bugs or churn in 25 open-source projects. Neither the
alignment measures nor the outcomes are interchangeable.

**Model.** Infer required owner pairs from assignments and dependencies
before observing responses. Measure the fraction with a linked handoff or
review; no required pairs means not applicable. Unrecorded conversations
limit inference from public events.

**H5.** At fixed staffing, skills and access, aligning assignments with
dependencies should reduce handoff delays more for coupled than independent
work. Shuffling assignments on a fixed graph tests coordination, not
Conway's direction of causation. The latter requires observing later design
choices as communication opportunities change.

## AI-generated code and long-term maintainability

**Initial work.** [Peng et al. (2023), *The Impact of AI on Developer
Productivity: Evidence from GitHub Copilot*](https://arxiv.org/abs/2302.06590v1),
arXiv:2302.06590v1, randomized 95 developers. Among completers of a JavaScript
HTTP server, mean time was 55.8% lower with access. [Becker et al. (2025),
*Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer
Productivity*](https://arxiv.org/abs/2507.09089v1), arXiv:2507.09089v1, randomized
access across 246 tasks for 16 experienced contributors in familiar projects.
Allowing AI increased time by 19%. Different tools, tasks and populations
can yield opposite signs. Neither experiment measured the next maintainer.

**Subsequent work.** [Borg et al. (2026), *Echoes of AI: Investigating the
Downstream Effects of AI Assistants on Software Maintainability*](https://doi.org/10.1007/s10664-026-10889-1),
Empirical Software Engineering 31(6), article 161, studied 151 participants
across two phases. New developers randomly assigned to extend Java solutions
without AI showed no significant overall difference in time or code quality
by prior assistance. One follow-up task does not establish equivalence.

[Kraishan (2026), *Not All Agents Are Equal: Code Quality and Post-Merge
Maintenance Across Five Autonomous Coding Agents in the Wild*](https://arxiv.org/abs/2609.17598),
arXiv:2609.17598, followed 26,283 merged PRs for 90 days. Revert differences
went in both directions across agents; task selection and merge filtering
matter. [Pan et al. (2026), *Do Modifications Made by Coding Agents Make
Subsequent Software Maintenance Harder?*](https://arxiv.org/abs/2610.14768),
arXiv:2610.14768, found 5.6 percentage points lower later-task resolution
when agents built on their own rather than developer histories in 50 Python
repositories. Many histories already failed earlier tests. This benchmark
is not a measure of human effort on reviewed, merged code. The arXiv links
above identify preprint versions.

**Model.** Separate access, actual use, agent authorship, human revision and
review. Vary initial effort and later maintenance independently, including
zero and reversed effects. Do not assign debt by author label.

**H6.** Assistance should reduce total human minutes through review and
repeated independent maintenance at equal correctness. An initial saving
that reverses after handoff defeats that prediction. Randomize access,
include all assigned tasks even if unfinished, and give later maintainers
matched requests without revealing provenance. Report regressions and tool
costs separately. The studies do not identify a multi-year effect.

## Identifiability and validation

Even with no false positives, detecting failures on 10% of exposed changes
fits both 10% incompatibility with perfect detection and 20% incompatibility
with half detected. Audit a sample of passing and untested changes against
independent contracts. Likewise, a shared request and a causal ripple can
produce the same diff. Without intent, trace or review evidence, report
predictive associations and sensitivity ranges, not fitted causal edge rates.

Freeze definitions, history windows, follow-up and baselines before fitting.
Hold out later periods and entire repositories. Treat incomplete follow-up
as censored, not zero maintenance. In [paired town studies](studies.md),
match incoming requests and resources, not the edits or outcomes they
produce. Report uncertainty across repositories separately from variation
across simulation seeds. Reproducing an assumed effect in a simulator is
not independent evidence for it.
