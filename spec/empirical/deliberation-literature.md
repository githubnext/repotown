# Why might a pull request stay open?

Two reviewers can agree on every test result yet disagree about who should
pay for compatibility. Conversely, a unanimous vote can rest on a single
bad test. Record **evidence, interpretation, preferences, public commitments,
authority and downstream results** separately. A merge measures none of
the first five by itself.

This is a targeted review of indexed paper excerpts, abstracts and project
documents, not a systematic review or an effect-size synthesis. Links point
to the texts or publication records checked. **Evidence** describes a source
population, **models** are conditional arguments, **practice** describes
rules or advice. The implications for this simulation are **assumptions**,
not estimated developer traits. The [holdout](deliberation-validation.md)
checks a much narrower set of public observations. The [matched synthetic
study](endless-pull-request.md) examines one disputed design, not all of
the hypotheses below.

## Evidence from software work

| Source and unit | What was observed | What to keep separate |
|---|---|---|
| [Bacchelli & Bird, ICSE 2013, *Expectations, Outcomes, and Challenges of Modern Code Review*](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/ICSE202013-codereview.pdf), Microsoft observations, interviews, survey and review comments | Defect finding was a leading motivation, but understanding, knowledge transfer, awareness and alternative solutions also featured in review. | Questions and explanations need not request an edit. A comment count is not a bug count. |
| [Gousios, Pinzger & van Deursen, ICSE 2014, RQ2–4](https://pinzger.github.io/papers/Gousios2014-pullbasedmodel.pdf), GHTorrent and 291 selected projects | Most PRs had few discussion participants. Supersession, concurrent work and obsolescence accounted for some nonintegration. | Preserve the zero-comment denominator. Distinguish delay, conflict in code and rejection of an idea. Historical discussion is not today's submitted-review API. |
| [Hirao et al., *Code Reviews with Divergent Review Scores*, abstract](https://arxiv.org/abs/2104.01537v1), OpenStack and Qt | Divergence occurred on 15–37% of **multiply scored** patches; more divergent patches integrated than were abandoned. Some concerns were handled without a patch edit. | Don't turn disagreement into a guaranteed rejection, extra revision or defect. Gerrit scores are not GitHub votes. |
| [*Interpersonal Conflicts During Code Review*, 2022](https://doi.org/10.1145/3512945), interviews with 22 developers | Participants described conflict as normal; issues included design and readability. | An objection can concern requirements, facts, costs, risk predictions, priorities, authority or values. These are explicit scenario labels, not sentiment inferred from prose. |
| [Li et al., TSE 2022, RQ1](https://whystar.github.io/res/paper/abPR_TSE2021.pdf), 321 abandoned GitHub PRs and a survey of 710 developers | Integrator silence and contributor time were prominent; updating a patch and reaching agreement could also be barriers. | Waiting at the end of a window is censoring. It neither proves abandonment nor implies consent. |
| [Herbsleb & Mockus, TSE 2003](https://herbsleb.org/web-pubs/pdfs/Herbsleb-Empirical-2003.pdf), distributed modification requests | Cross-site changes took longer; the number of people involved mattered. [Cataldo et al., ESEM 2008](https://doi.org/10.1145/1414004.1414008) associated alignment of coordination with dependency needs with shorter resolution. | Vary routes and expertise access with scope held fixed. Do not add a universal distance penalty or assume more messages always help; see [counterevidence](portfolio-literature.md#organization-architecture-and-coordination). |
| [Parnin & Rugaber, 2011, *Resumption Strategies*](https://www.chrisparnin.me/pdf/parnin-sqj11.pdf), programming sessions | Programmers often navigated before editing after interruption. | Account for reacquiring context separately from sending, reading, meeting, waiting and testing. Edit lag is not a per-notification penalty. |
| [Faraj & Sproull, Management Science 2000, abstract](https://econpapers.repec.org/RePEc:inm:ormnsc:v:46:y:2000:i:12:p:1554-1568), 69 software teams | Knowing where expertise is needed, locating it and using it were associated with performance beyond merely having expertise. | Access, relevant skill, reputation, availability and decision rights are different. Routing everyone to the same expert may produce a queue. |
| [Scholtes et al., 2016, *From Aristotle to Ringelmann*](https://www.sg.ethz.ch/publications/2016/scholtes2016from-aristotle-to/paper_bQeEC8G.pdf), OSS co-editing networks | Larger teams showed lower average individual productivity; co-editing was a proxy for coordination needs. | Brooks's ramp-up and communication arguments do not imply all `n(n−1)/2` possible pairs interact. Count actual paths and effort; check onboarding separately. |

## Communication, coordination and learning

[Schmidt & Bannon, CSCW 1 (1992), 7–40](https://doi.org/10.1007/BF00752449)
call attention to *articulation work*: coordinating interdependent tasks
is itself work. [Hutchins, *Cognition in the Wild*, MIT Press, 1995](https://doi.org/10.7551/mitpress/1881.001.0001)
analyzes navigation as computation distributed across a team and its tools.
The analogy here is a CLI owner, an architectural graph, a test and a
decision record. None alone has to contain the whole answer. A bounded
simulation can track who saw which artifact instead of constructing an
omniscient team agent. Navigation is not evidence for a GitHub effect size.

**Models.** [Clark & Brennan, *Grounding in Communication*, 1991](https://web.stanford.edu/~clark/1990s/Clark.Brennan.91.pdf)
describe joint work to establish understanding adequate for the task.
Formulation, transmission, turn taking and repair costs vary by medium.
[Dennis, Fuller & Valacich, MISQ 2008](https://doi.org/10.2307/25148857)
distinguish conveying information from converging on meaning. A persistent
thread supports rereading; a meeting can shorten clarification loops yet
occupy everyone simultaneously. [Weick, Sutcliffe & Obstfeld, 2005](https://www.jstor.org/stable/25145979)
describe retrospective sensemaking from selected cues. A plausible shared
explanation need not be correct. [Halpern & Moses, JACM 1990](https://doi.org/10.1145/79147.79161)
distinguish information distributed across agents from common knowledge.
A broadcast, receipt, read, acknowledgment and correct interpretation are
not interchangeable. A finite read log does not establish common knowledge.

**Evidence.** In [Mathieu et al., 2000, abstract](https://pubmed.ncbi.nlm.nih.gov/10783543/),
56 student pairs in a flight simulation showed associations between shared
task/team representations and performance. [Lewis, 2003](https://alnap.hacdn.io/media/documents/10-1-1-483-8560.pdf)
measured transactive memory through specialization, credibility and
coordination: knowing *who knows* can complement shared knowledge.
[Stasser & Titus, 1985](https://www.uni-muenster.de/imperia/md/content/psyifp/aeechterhoff/vorlesungkommunikation/stasser_titus_unsharedinfogroupdisc_jpsp1985.pdf)
distributed candidate information so that pooling unique facts could change
the choice. Discussion often preserved initial preferences. These tasks
do not measure comprehension of software specifications.

**Assumptions.** Score agreement between actors only on overlapping claims;
show coverage, error against independently known facts, and interpretation
of requirements alongside it. Keep unknown truth unscored. A shared but
wrong requirement can coordinate incorrect work. A summary can reduce
reading work while omitting a minority concern; it is not a new source.
Forgetting by age, inversion on misreading, message costs, visibility and
context limits need separate interventions. None of the sources estimates
their values for GitHub.

## Competing models of belief revision

| Model and reference | Mechanism | Discriminating test or limitation |
|---|---|---|
| [Bayesian odds, MIT 18.05 reading 12b](https://ocw.mit.edu/courses/18-05-introduction-to-probability-and-statistics-spring-2022/mit18_05_s22_class12-prep-b.pdf) | Posterior log odds equal prior log odds plus log likelihood ratios **conditional on earlier evidence**. | Independent conflicting tests can offset; a deterministic copy supplies no new information. Credibility times a signed opinion is a heuristic, not an estimated likelihood ratio. |
| [Alchourrón, Gärdenfors & Makinson, JSL 1985](https://fitelson.org/piksi/piksi_22/agm.pdf) | Contraction removes commitments; revision accommodates new propositions in a logically closed theory. | Withdrawing one observation need not imply its negation. A bounded numerical ledger is not an AGM reasoner. |
| [DeGroot, *Reaching a Consensus*, 1974, theorem 1](https://www.jstor.org/stable/2285509) | Repeat `x′ = W x` with nonnegative row weights summing to one. A common positive column in a power of `W` suffices for consensus. | Disconnected groups or alternating influence can defeat convergence. Even convergence says nothing about truth. |
| [Friedkin & Johnsen, 1990](https://doi.org/10.1080/0022250X.1990.9990069) | `x′ = S W x + (I−S)x₀` retains some initial position according to diagonal susceptibilities `S`. | With equal exposure, vary commitment to priors; persistent disagreement can occur without communication failure. |
| [Deffuant et al., 2000, Eqs. 1–2](https://www.researchgate.net/profile/Guillaume-Deffuant/publication/235737446_Mixing_Beliefs_Among_Interacting_Agents/links/00b4951b0a7f004bc1000000/Mixing-Beliefs-Among-Interacting-Agents.pdf) and [Hegselmann & Krause, JASSS 2002, §§2–3](https://www.jasss.org/5/3/2.html) | Bounded confidence restricts interaction by opinion distance. One uses random pairs moving partway; the other averages over each agent's neighborhood. | Compare schedules and radii. Distinguish fragmentation into internally similar groups from movement toward extremes. Radius is not certainty of correctness. |
| [Dung, Artificial Intelligence 1995](https://jmvidal.cse.sc.edu/library/dung95a.pdf) | Abstract argumentation represents attacks and defense; a defended argument is not just the most repeated one. | Track which objection a reply answers and what remains unsupported. A reply edge alone proves neither defeat nor acceptability. |
| [Mäs & Flache, PLOS ONE 2013](https://doi.org/10.1371/journal.pone.0074516) | In simulations and experimental interactions, exchanging persuasive arguments among similar participants could intensify opinions; cross-group contact could moderate them. | Compare relaying a position to sending previously unseen arguments, holding partner selection fixed. |
| [Axelrod, 1997](https://econpapers.repec.org/RePEc:sae:jocore:v:41:y:1997:i:2:p:203-226) and [Granovetter, 1978](https://www.jstor.org/stable/2778111) | In one model similarity promotes adoption of neighbors' traits; in the other a participation threshold depends on others' choices. | Local agreement need not imply a global consensus. A sudden jump in commitments need not mean new evidence arrived. |

RepoTown's [belief rules](../../src/engine/playbooks/deliberation-beliefs.js)
combine selected ideas: a weighted mean or signed log-odds heuristic,
prior weight, evidence provenance, freshness and a distance cutoff.
They are not exact implementations of the theories above. Identical roots
can be detected, but distinct roots can still be correlated, e.g. two
tests using the same flawed fixture. Compare known-root count, exposure,
confidence and realized error, not just the number of speakers.

## Influence, dissent and collective decisions

**Evidence.** [Tversky & Kahneman, Science 1974](https://pubmed.ncbi.nlm.nih.gov/17835457/)
describe anchoring in numerical judgment. [Lord, Ross & Lepper, 1979](https://doi.org/10.1037/0022-3514.37.11.2098)
found more favorable ratings of evidence consistent with prior views in
a controversial-policy task. [Enke & Zimmermann, *Correlation Neglect in
Belief Formation*](https://www.jstor.org/stable/26611514) found experimental
double counting of correlated signals. [Lorenz et al., PNAS 2011](https://doi.org/10.1073/pnas.1008636108)
observed numerical estimates becoming more similar and confidence rising
without comparable accuracy improvement. No experiment establishes a bias
coefficient for a reviewer or proves why an individual agreed.

[Edmondson, ASQ 1999](https://web.mit.edu/curhan/www/docs/Articles/15341_Readings/Leadership/Edmondson_1999_Psychological_safety.pdf)
associated team psychological safety with learning behavior in 51
manufacturing teams. [Woolley et al., Science 2010](https://pubmed.ncbi.nlm.nih.gov/20929725/)
associated collective performance across tasks with, among other measures,
more equal conversational turns. Neither establishes that forcing equal
turns improves a design. [Esser's 1998 review of groupthink](https://www.sciencedirect.com/science/article/abs/pii/S0749597898927583)
distinguishes historical cases from laboratory tests. Unanimity alone
cannot diagnose groupthink.

**Models.** In [Bikhchandani, Hirshleifer & Welch, JPE 1992](https://doi.org/10.1086/261849)
an informational cascade can arise from observing earlier actions rather
than their underlying signals. This differs from knowing better but going
along publicly. In the elementary [Condorcet jury model](https://philarchive.org/rec/DIEJT-5),
adding independent, equally competent voters above chance helps binary
accuracy. Shared evidence, common failures, strategic abstentions and
value tradeoffs violate the simple argument. [Simon, QJE 1955](https://doi.org/10.2307/1884852)
allows a restricted search and stopping at a satisfactory option. Ranking
only seen proposals is bounded choice, not necessarily satisficing.
[March, Organization Science 1991](https://doi.org/10.1287/orsc.2.1.71)
models learning between individuals and an organization; exploiting a
common solution can crowd out exploration. Compare early and late outcomes
rather than assigning an automatic reward for consensus or experimentation.

**Human–AI and multi-agent work.** [Buçinca et al., 2021](http://www.eecs.harvard.edu/~kgajos/papers/2021/bucinca21trust.pdf)
found that requiring deliberation reduced, but did not eliminate,
overreliance in a food-choice task. See also [developer evidence and
reliance denominators](ai-trust-developers.md). [*Debate or Vote?*, 2025
preprint, Table 1](https://arxiv.org/abs/2508.17536v2) found that voting
on initial answers accounted for much of the gain from multi-agent debate
on seven NLP benchmarks. That is not a result about software delivery.
Keep independent human judgment, repeated samples from one model, independent
verification and inter-agent discussion as separate contrasts. A fast
proposal is not fast verification. Charge generation, reading, review
capacity and downstream remediation separately.

## Governance and durable design rationale

[Dalkey & Helmer, Management Science 9(3), 1963, 458–467](https://doi.org/10.1287/mnsc.9.3.458)
interleaved expert questionnaires and controlled feedback in an early
Delphi experiment. A bounded comparison can freeze independent estimates
before sharing an aggregate, then allow one revision. Simultaneous ballots
alone do not reproduce the anonymity, iteration or feedback of Delphi.
Compare attrition, dispersion and forecast error before and after feedback;
convergence by itself is not validation.

**Practice and models, not effect estimates.** The [Apache voting
process](https://www.apache.org/foundation/voting) distinguishes procedural
majority, code-modification veto and release approval. [RFC 7282, §§2–4](https://datatracker.ietf.org/doc/rfc7282/)
emphasizes addressing substantive objections over counting heads. A
numeric rough-consensus threshold is a **simulation proxy**, not the IETF
process. Record absent, abstaining, dissenting and delegated voters
separately. Consent without a blocking objection differs from unanimity.
Leadership can settle a dispute without changing anyone's mind. None of
these protocols grants repository privileges or overrides branch rules.

**Evidence.** [*Influence of Roles in Decision-Making during OSS Development*](https://doi.org/10.1145/3463274.3463326)
examined discussion of 466 Python Enhancement Proposals over two decades.
Community views often aligned with the final decision, but the historical
leader also decided split cases. This is not a description of governance
in every OSS project. Test whether the same authority gets the same result
with and without discussion.

[Smith's Contract Net, 1980](https://doi.org/10.1109/TC.1980.1675516)
separates offering work, bidding and awarding a task in a distributed
problem solver. [*Argumentation-based negotiation*](https://scispace.com/pdf/argumentation-based-negotiation-49y6ojkxwb.pdf)
distinguishes the external dialogue protocol, available information and
internal proposal evaluation. A counterproposal is not yet a commitment.
[IBIS and Questions–Options–Criteria](https://doi.org/10.1080/07370024.1991.9667167)
distinguish capturing a debate from reconstructing the design space.
[Nygard's ADR practice, 2011](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
preserves context, decision, status and consequences including supersession.
[A GitHub mining study, 2023](https://ieeexplore.ieee.org/document/10155430)
found about half of repositories **with ADRs** had just one to five.
Absence of an ADR does not imply absence of reasoning. Reuse of a decision
can preserve knowledge or perpetuate an obsolete assumption.

## Phenomena to look for, not outcomes to implement

These are **falsifiable synthetic hypotheses**, not observed effects or
requirements that every run display them. Pair seeds, demand, architecture,
available evidence and actors; vary the named mechanism. Report differences
over seeds and include undecided cases at cutoff. Where a contrast requires
additional instrumentation it is a proposed experiment, not a shipped
statistic. A null or reversed contrast counts against the prediction.

| Candidate phenomenon | Matched contrast and evidence that would support it |
|---|---|
| Silent misunderstanding, lost context | Increase channel error or remove clarification. More incorrect requirement interpretations despite similar read counts, followed by more work that must be revised. |
| Productive disagreement, minority expertise | Give one specialist contrary evidence, randomize whether it reaches others before the vote. More initial objections **and** fewer later faults when heard, at a measured deliberation cost. |
| False consensus, groupthink, status pressure | Reveal the leader's choice before vs after independent judgments. Public convergence rises while private support or accuracy does not. Swap status while preserving expertise and evidence. |
| Information cascade, anchoring, polarization | Reverse presentation order while keeping sources fixed. Compare final choices, prior-to-final movement and between-group distances. Growing separation, not simply two different choices, indicates polarization. |
| Echo chamber, automation bias, confident error | Replace independent sources with relays or common-model answers at equal volume. Compare errors conditional on initial correctness, calibration and independent roots. Duplicate delivery alone must not add evidence. |
| Bikeshedding, analysis paralysis, endless review | Increase access to low-impact alternatives; compare discussion effort per independently estimated stake, repeated objections without new evidence, decision age and proportion unresolved. Distinguish waiting on a required check or absent owner. |
| Bottlenecks, meeting overload, communication debt | Centralize review, increase fan-out or substitute meetings for asynchronous exchanges. Compare queued requests per expert, person-minutes, unanswered questions, elapsed time and completed work. Lower latency may cost more total time. |
| Deadlock, veto, escalation, disagree and commit | Replay the same ballots under different quorum and authority rules. Count blocked/deferred decisions, changes after escalation, dissent at acceptance and later execution by dissenters. A ballot does not demonstrate implementation. |
| Premature closure vs useful experimentation | Vary the deadline and price of one independent probe. Compare time to commitment, later reversals and avoided loss net of probe cost. Separate unresolved cases from rejections. |
| Decision churn, path dependence, organizational forgetting | Change a requirement after handoff with and without a retained rationale. Count repeated work, challenges with and without new evidence, migration cost, reversals and stale decisions left unchanged. |
| Short-term win, long-term debt | Hold the future request stream fixed across designs. Compare first delivery, cumulative effort, backlog and escaped faults at short and long horizons. Lower spending with fewer deliveries does not establish a better design. |

For all contrasts, distinguish what a participant could know when acting
from what an evaluator can score afterward. Never assign a person a belief,
motivation or diagnosis from a public event stream.
