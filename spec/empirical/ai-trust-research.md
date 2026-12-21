# Trust, distrust and adoption of AI in software work

**Trust is not use.** A developer might expect good test suggestions, worry
about subtle bugs and still choose to delegate a change with review. These
are three different observations: a positive expectation, a concern and a
decision. The literature below gives reasons to distinguish them, not a way
to recover any one of them from the other two.

This review has two parts. Continue to [R5–R7: reliance, developer studies
and external population observations](ai-trust-developers.md) for the rest
of the bibliography. The [evidence map and parameter catalogue](ai-trust-parameters.md)
distinguish original measurements from proposed mechanisms, and the
[ODD](ai-trust-odd.md) describes what was simulated.

## Reading the evidence

R1–R4 describe the cited studies, not observations of RepoTown. Access is
reported per paper: **abstract** means indexed text of the authors' abstract;
**excerpts** means indexed passages from the paper itself, not an end-to-end
reading. Direct retrieval of the journal sites was unavailable. DOI links
identify the publications; the accompanying links identify the text checked.
Study counts, samples and reported contrasts describe the original research.
The software examples are **directional hypotheses**, not measured effects
on developers, fitted coefficients or instructions to automate decisions.

## R1 — Can trust and distrust coexist?

### Lewicki, McAllister & Bies (1998)

*Trust and Distrust: New Relationships and Realities*.
[DOI 10.5465/amr.1998.926620](https://doi.org/10.5465/amr.1998.926620)
· [JSTOR paper](https://www.jstor.org/stable/259288) (excerpts).

This is a theoretical account of social and organizational relationships,
not an experiment with people or AI. The authors distinguish confident
positive expectations from confident negative ones. Their framework admits
four combinations, including low levels of both (little basis to expect
either outcome) and high levels of both (confidence in some respects,
vigilance in others). It does not measure their prevalence or establish
that the two dimensions are statistically independent.

**Software implication:** distinguish a newcomer with little evidence from
a frequent user who expects both useful output and a specific failure.
The interpersonal theory does not imply that software intends harm.

### Scharowski, Perrig, von Felten, Aeschbach, Opwis, Wintersberger & Brühlmann (2025)

*To Trust or Distrust AI: A Questionnaire Validation Study*.
[DOI 10.1145/3715275.3732025](https://doi.org/10.1145/3715275.3732025)
· [ACM paper](https://dl.acm.org/doi/epdf/10.1145/3715275.3732025)
and [university copy](https://alexandria.unisg.ch/server/api/core/bitstreams/edfaa757-745f-4ff7-bc31-5083b9dd7bd6/content)
(methods and results excerpts).

In a preregistered online experiment, 1,485 US adults recruited via Prolific
watched videos of an automated vehicle and a chatbot. Confirmatory factor
analysis of the Trust between People and Automation scale (TPA) favored
separate trust and distrust factors over the original single factor.
Trustworthy behavior yielded higher reported trust and lower reported
distrust than untrustworthy behavior. The authors recommend scoring the
five distrust items without reversal, separately from the seven trust items.

**Software implication:** separate ratings have empirical support here,
but factor structure is not a learning rule. Observing videos and rating a
system does not measure whether a developer will accept, edit or check its
work, or how fast either expectation changes.

## R2 — Trust in automation and appropriate reliance

### Lee & See (2004)

*Trust in Automation: Designing for Appropriate Reliance*.
[DOI 10.1518/hfes.46.1.50_30392](https://doi.org/10.1518/hfes.46.1.50_30392)
· [PubMed 15151155](https://pubmed.ncbi.nlm.nih.gov/15151155/) (abstract)
and [paper](https://attachments.are.na/39563478/df87f38081b750c92473a99be2726db4.pdf?1757939015)
(calibration discussion excerpts).

This multidisciplinary review considers people working with automation,
not a new participant cohort. Trust can guide reliance when complexity or
unexpected conditions prevent a full understanding of the system. The
authors describe calibration as the match between trust and capability.
Their Figure 2 calls trust below capability “distrust.” That is
**undertrust** relative to a benchmark, not necessarily the presence of
negative expectations in R1.

**Software implication:** ask whether delegation suits this change and the
tool's capabilities, not whether delegation is maximized. A high acceptance
rate alone cannot distinguish appropriate reliance from overreliance.

### Hoff & Bashir (2015)

*Trust in Automation: Integrating Empirical Evidence on Factors That
Influence Trust*.
[DOI 10.1177/0018720814547570](https://doi.org/10.1177/0018720814547570)
· [PubMed 25875432](https://pubmed.ncbi.nlm.nih.gov/25875432/) (abstract)
and [author copy](https://www.researchgate.net/profile/Kevin-Hoff-3/publication/272887576_Trust_in_Automation_Integrating_Empirical_Evidence_on_Factors_That_Influence_Trust/links/57952ba008aec89db7a8cf4f/Trust-in-Automation-Integrating-Empirical-Evidence-on-Factors-That-Influence-Trust.pdf)
(table and key points excerpts).

The systematic review included 127 experiments in 101 papers from January
2002 through June 2013. People interacted with automation to achieve a goal;
the studies related trust or trust-related behavior to another variable.
Most studied decision selection (95), not action implementation (5).
The authors distinguish three interdependent layers: **dispositional**
(person), **situational** (current conditions) and **learned** (experience).
Environmental conditions can also change the link between trust and reliance.

**Software implication:** distinguish a developer's starting inclination,
the stakes of the current task and past experience with the tool. These
are organizing concepts, not evidence for three additive terms, a common
learning rate or a measured response to coding assistants.

### Glikson & Woolley (2020)

*Human Trust in Artificial Intelligence: Review of Empirical Research*.
[DOI 10.5465/annals.2018.0057](https://doi.org/10.5465/annals.2018.0057)
· [Technion record](https://cris.technion.ac.il/en/publications/human-trust-in-artificial-intelligence-review-of-empirical-resear/)
(abstract), [paper](https://leeds-faculty.colorado.edu/dahe7472/OB%202022/glickson%202021.pdf)
and [author manuscript](https://www.researchgate.net/profile/Anita-Woolley/publication/340605601_Human_trust_in_artificial_intelligence_Review_of_empirical_research_Academy_of_Management_Annals_in_press/links/5e9460ec92851c2f529c406e/Human-trust-in-artificial-intelligence-Review-of-empirical-research-Academy-of-Management-Annals-in-press.pdf)
(excerpts).

This review synthesizes two decades of empirical research across disciplines
on people interacting with robotic, virtual and embedded AI. It identifies
how AI is presented and what it can do as important for trust development,
and distinguishes cognitive from emotional trust. For virtual and embedded
systems, reliability and transparency were particularly relevant to
cognitive trust. The reviewers sometimes inferred the kind of trust from
the study context and measures; not all studies separated the two.

**Software implication:** a developer's experience with an inline suggestion
need not carry over unchanged to a conversational assistant or an agent
submitting a pull request. The review does not rank those interfaces.

## R3 — When people avoid or prefer algorithms

### Dietvorst, Simmons & Massey (2015)

*Algorithm Aversion: People Erroneously Avoid Algorithms After Seeing Them Err*.
[DOI 10.1037/xge0000033](https://doi.org/10.1037/xge0000033)
· [PubMed 25401381](https://pubmed.ncbi.nlm.nih.gov/25401381/)
([abstract via Europe PMC](https://europepmc.org/abstract/med/25401381))
· [Wharton copy](https://marketing.wharton.upenn.edu/wp-content/uploads/2016/10/Dietvorst-Simmons-Massey-2014.pdf)
(paper excerpts; 2015 journal issue).

In five studies, participants saw forecasts by a model, a human, both
or neither, then chose whose predictions would determine their incentives.
Studies 3a and 3b, for example, recruited 410 and 1,036 Mechanical Turk
participants respectively. Those who saw the algorithm make mistakes were
less confident in it and less likely to choose it, even when they saw it
outperform the human. Some still chose it after observing an error.

**Software implication:** a visible mistake could discourage the next
delegation despite good comparative performance. Observing imperfect
forecasts is not a study of software regressions. It does not establish a
fixed penalty for each failure or a ratio of failures to successes.

### Dietvorst, Simmons & Massey (2018)

*Overcoming Algorithm Aversion: People Will Use Imperfect Algorithms If
They Can (Even Slightly) Modify Them*.
[DOI 10.1287/mnsc.2016.2643](https://doi.org/10.1287/mnsc.2016.2643)
· [Wharton copy](https://faculty.wharton.upenn.edu/wp-content/uploads/2016/08/Dietvorst-Simmons-Massey-2018.pdf)
(methods and results excerpts).

In these incentivized forecasting experiments, participants could either
use the model's predictions as given or, in other conditions, change them.
The samples included 816 Mechanical Turk participants in one study. In a
separate comparison (Figure 2, 146 participants across two conditions),
32% chose the model without editing rights versus 76% when they could
adjust forecasts by up to ten percentile points. Even limited control
increased use. This contrast measures the choice of a forecasting process,
not the value added by each adjustment.

**Software implication:** compare an editable draft with a take-it-or-leave-it
proposal. The experiment does not show that editing improves generated code,
or predict the share of developers who would select either workflow.

### Logg, Minson & Moore (2019)

*Algorithm Appreciation: People Prefer Algorithmic to Human Judgment*.
[DOI 10.1016/j.obhdp.2018.12.005](https://doi.org/10.1016/j.obhdp.2018.12.005)
· [UC record](https://escholarship.org/uc/item/9v38k9m6) and
[paper](https://escholarship.org/content/qt9v38k9m6/qt9v38k9m6.pdf)
(abstract and results excerpts).

Across six experiments on estimation and forecasting, lay participants
gave more weight to advice when told it came from an algorithm rather than
another person, even with identical advice. Appreciation weakened when the
alternative was one's own estimate rather than another person's and among
experienced forecasters.

**Software implication:** asking someone to weigh an unfamiliar suggestion
against a colleague's is different from asking them to abandon their own
solution. Source attribution in a judgment task and continued use after
seeing errors (Dietvorst et al.) test different decisions. Neither finding
supports a universal preference, or an assumption that senior developers
will always reject AI.

### Qin, X. Zhou, Chen, Wu, H. Zhou, Dong, Cao & Lu (2025)

*AI Aversion or Appreciation? A Capability–Personalization Framework and a
Meta-Analytic Review*.
[DOI 10.1037/bul0000477](https://doi.org/10.1037/bul0000477)
· [author manuscript](https://www.researchgate.net/profile/Jackson-Lu-2/publication/389780921_AI_Aversion_or_Appreciation_A_Capability-Personalization_Framework_and_a_Meta-Analytic_Review/links/67d1c441bab3d32d84414c4c/AI-Aversion-or-Appreciation-A-Capability-Personalization-Framework-and-a-Meta-Analytic-Review.pdf)
and [paper](https://bus.sysu.edu.cn/bus-prod/sites/default/files/inline-files/PB%2C%202025%2C%20AI%20Aversion%20or%20Appreciation.pdf)
(abstract, table and results excerpts).

The authors pooled 442 effects from 163 studies (82,078 participants)
comparing AI with human judgment. When AI was perceived as more capable
and personalization as unnecessary, the pooled preference favored AI
(*d* = 0.27, 95% CI [0.17, 0.37]). Across the other conditions combined
it favored humans (*d* = −0.50, 95% CI [−0.63, −0.37]). Most outcomes were
attitudinal; appreciation was weaker for behavior.

**Software implication:** perceived comparative skill and the need for
project-specific judgment may distinguish a routine conversion from a
design decision. Project context is an analogy to personalization, not
the construct as measured. These standardized differences are not choice
probabilities or changes in trust after an event.

## R4 — Acceptance, intention and actual use

### Kelly, Kaye & Oviedo-Trespalacios (2023)

*What Factors Contribute to the Acceptance of Artificial Intelligence?
A Systematic Review*.
[DOI 10.1016/j.tele.2022.101925](https://doi.org/10.1016/j.tele.2022.101925)
· [TU Delft copy](https://pure.tudelft.nl/ws/portalfiles/portal/142954578/1_s2.0_S0736585322001587_main.pdf)
(methods and results excerpts; *Telematics and Informatics* 77 is dated
2023 despite the 2022 DOI string).

The authors reviewed 60 English-language papers published in 2019–2022
across industries, covering 58,179 participants. Fifty studies used online
surveys or questionnaires. Perceived usefulness, expected performance
and expected ease of use often predicted acceptance; trust and attitudes
also featured. Intention was the most common measure, not observed use.
The results combine different populations, models and outcomes, not a
single causal estimate of adoption.

**Software implication:** even someone expecting good code might decide
that explaining the task and checking the result would take too long.
Willingness to try, choosing to delegate and returning for another task
are separate outcomes.

### Dang & Li (2026; online 2025)

*Unveiling Trust in AI: The Interplay of Antecedents, Consequences, and
Cultural Dynamics*.
[DOI 10.1007/s00146-025-02477-6](https://doi.org/10.1007/s00146-025-02477-6)
· [Springer article](https://link.springer.com/article/10.1007/s00146-025-02477-6)
and [paper](https://www.researchgate.net/journal/AI-SOCIETY-1435-5655/publication/393710641_Unveiling_trust_in_AI_the_interplay_of_antecedents_consequences_and_cultural_dynamics/links/68770551dd6b84447df8d7ec/Unveiling-trust-in-AI-the-interplay-of-antecedents-consequences-and-cultural-dynamics.pdf)
(abstract, methods and results excerpts). The
[issue listing](https://link.springer.com/journal/146/volumes-and-issues/41-1?page=2)
places the July 2025 online article in *AI & Society* 41(1), 669–692
([January 2026](https://link.springer.com/journal/146/volumes-and-issues)).

This systematic review coded relationships reported in 562 empirical
studies across countries and AI types, from chatbots to autonomous systems.
Capability, human-like presentation, individual differences and
explainability appeared among antecedents of trust. Behavioral intention
was the most common outcome studied, ahead of actual use. The authors
also report variation across countries. Counts of significant relationships
are not comparable effect sizes, and differences between country aggregates
do not predict an individual's trust.

**Software implication:** test whether visible capabilities and the
developer's circumstances matter. Do not assign trust from nationality,
treat all AI tools as equivalent or interpret an intent survey as a log
of accepted pull requests.
