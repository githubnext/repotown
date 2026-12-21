# AI trust and adoption: reliance and developer evidence

**Use, trust, reliance and correctness answer different questions.** A developer
can use an assistant daily, distrust its output, verify each suggestion and
accept a correct one. None of those observations alone tells us whether they
would have caught an incorrect suggestion.

**Source access (21 December 2026).** Direct downloads were unavailable.
For each study the evidence below comes from indexed methods and results
passages of the original paper or report, supplemented by abstracts and
survey tables. This is not a complete full-text review or a reanalysis
of raw data. All six arXiv identifiers match the titles below. A preprint
and its published paper count as one study, not independent replications.
Numbers are source measurements, not estimates for RepoTown. Transfer
statements are hypotheses, not validated effects.

## R5 — Appropriate reliance and calibration

### Schemmer, Kühl, Benz, Bartos & Satzger (2023)

[Appropriate Reliance on AI Advice: Conceptualization and the Effect of Explanations](https://arxiv.org/html/2302.02187v3)
· IUI · DOI [10.1145/3581641.3584066](https://doi.org/10.1145/3581641.3584066).

- **Design.** 200 Prolific participants (one excluded) judged 16 hotel
  reviews for deception, first unaided and then with advice, with or without
  feature-importance explanations. Stratification made the AI right on
  half the trials.
- **Measured.** Relative AI reliance (RAIR) is the fraction of cases
  **initially wrong, AI right** in which the person switches to the AI.
  Relative self-reliance (RSR) is the fraction of cases **initially right,
  AI wrong** in which the person keeps their answer. With explanations
  versus control, RAIR was 38.87% vs 29.59% (reported *p* = .05); RSR was
  69.45% vs 71.87% (*p* = .54). The change from unaided to aided accuracy
  differed between conditions, but final aided accuracy did not differ
  significantly.
- **Transfer.** Reuse the definitions, not the observed percentages, for
  review decisions with an independent first judgment and known correctness.
  Count eligible cases for each rate; zero opportunities means undefined.
  Agreement without an initial answer is not identifiable as reliance.
  A binary crowd task with engineered error prevalence is not an open-ended
  patch with several valid solutions.

### Buçinca, Malaya & Gajos (2021)

[To Trust or to Think: Cognitive Forcing Functions Can Reduce Overreliance on AI in AI-assisted Decision-making](https://arxiv.org/html/2102.09692)
· PACM HCI · DOI [10.1145/3449287](https://doi.org/10.1145/3449287).

- **Design.** 199 US Mechanical Turk participants in the analysis (260
  recruited). A food substitution task compared three ways to induce
  deliberation (unaided decision first, on-demand advice or a 30-second
  wait) with two simple explanation designs and no assistance. Simulated
  advice was 75% accurate.
- **Measured.** On incorrect advice, deliberation improved correct choices
  relative to simple explanations, but unaided performance was better still.
  The reduction in following wrong advice was significant for identifying
  the carbohydrate source, **not** for the whole choice (Table 2).
  Participants gave the designs that reduced overreliance most the least
  favorable ratings. Those more inclined to think analytically benefited
  more on the overall choice.
- **Transfer.** Test the cost of asking for an independent review before
  revealing a suggestion against the errors avoided and correct suggestions
  missed. The nutrition task, participant exclusions and simulated advice
  do not establish that mandatory review delays help professional developers.

### Zhang, Liao & Bellamy (2020)

[Effect of Confidence and Explanation on Accuracy and Trust Calibration in AI-Assisted Decision Making](https://arxiv.org/pdf/2001.02114v1)
· FAT\* · DOI [10.1145/3351095.3372852](https://doi.org/10.1145/3351095.3372852).

- **Design.** Two income-classification experiments. The first recruited
  72 Mechanical Turk workers and varied model confidence display, prediction
  visibility and model information. A small follow-up (nine participants)
  examined local explanations.
- **Measured.** Displayed confidence made switching or delegating more
  sensitive to model confidence, especially above 80% (display × level
  interaction *p* < .001). No significant gain in assisted accuracy from
  display; no clear calibration benefit from local explanations.
- **Transfer.** Their probabilities tracked correctness, unlike an
  unvalidated claim of confidence in generated code. Even a useful signal
  may not help if reviewer and tool miss the same defects. Measure the
  response to evidence separately from final correctness; 80% is not a
  transferable approval threshold.

## R6 — Developers and programming assistants

### Wang, Cheng, Ford & Zimmermann (2024)

[Investigating and Designing for Trust in AI-powered Code Generation Tools](https://facctconference.org/static/papers24/facct24-99.pdf)
· FAccT · DOI [10.1145/3630106.3658984](https://doi.org/10.1145/3630106.3658984).

- **Design.** Interviews with 17 developers recruited at a large technology
  company; separate one-hour design sessions with 12 developers who had
  used Copilot, recruited through a company and social media.
- **Qualitative findings.** Participants described evaluating practical
  ability, alignment with their goals and integrity of the generation
  process. Task complexity and stakes changed these judgments. Negative
  experiences could weigh disproportionately. The design sessions explored
  ways to communicate performance, configure preferences and help evaluate
  individual suggestions.
- **Transfer.** Ask whether a failure changes expectations for that kind of
  work rather than assuming a tool-wide response. These selected developers'
  recollections do not quantify an error penalty. Feedback on interface
  concepts does not establish that they improved calibration.

### Choudhuri, Trinkenreich, Pandita, Kalliamvakou, Steinmacher, Gerosa, Sanchez & Sarma (2026)

[What Needs Attention? Prioritizing Drivers of Developers’ Trust and Adoption of Generative AI](https://arxiv.org/html/2505.17418)
· 2025 preprint · ACM TOSEM · DOI [10.1145/3842739](https://doi.org/10.1145/3842739).

- **Design.** Of 343 survey responses from professional developers, the
  [published analysis](https://dl.acm.org/doi/epdf/10.1145/3842739) retained
  238 (84 at GitHub, 154 at Microsoft). Partial least squares structural
  equation modeling related perceptions, cognitive style, trust, intention
  and reported usage.
- **Measured associations.** Perceived system/output quality, functional
  value and alignment with task goals were positively associated with
  trust; ease of use was not significant. Trust, risk tolerance, computer
  self-efficacy and enthusiasm for technology predicted intention, which
  was positively associated with reported use. The preprint reports
  R² = .68 for trust, .66 for intention and .33 for reported usage.
- **Transfer.** A reason to distinguish wanting the tool from using it,
  not evidence that trust causes use. Shared survey measurement, selection
  at two related employers and reverse causation are plausible; neither
  model coefficients nor explained variance are transition probabilities.

### Shah, Rexin, Tomson, Griswold, Porter & Soosai Raj (2025)

[Evolution of Programmers' Trust in Generative AI Programming Assistants](https://arxiv.org/pdf/2509.13253)
· Koli Calling · DOI [10.1145/3769994.3770029](https://doi.org/10.1145/3769994.3770029).

- **Design.** Repeated surveys of 71 upper-division computer science
  students using Copilot on a legacy codebase in a one-hour class, then
  a ten-day project. Some had used Copilot before.
- **Measured.** Mean reported trust rose, but trajectories diverged.
  After class, 49.3% reported higher trust and 16.9% lower. Among the
  initial risers, 48.6% rose further and 40.0% fell after the project.
  Students attributed changes in part to seeing correct or incorrect
  suggestions, learning about the model and seeing how it used context.
- **Transfer.** Look for reversals and prior-experience differences, not a
  fixed increase per use. Instruction, time, task and tool exposure changed
  together. Students' self-reports are neither observed reliance nor a
  long-run learning curve for professional developers.

### Chen, Talwalkar, Brennan & Neubig (2026)

[Code with Me or for Me? How Increasing AI Automation Transforms Developer Workflows](https://arxiv.org/pdf/2507.08149)
· 2025 preprint · CHI · DOI [10.1145/3772318.3790850](https://doi.org/10.1145/3772318.3790850).

- **Design.** Within-person comparison of GitHub Copilot and the OpenHands
  coding agent; 20 students recruited via university lists, all regular
  Copilot users with Python experience. Each had 40 minutes per condition.
- **Measured.** Task correctness averaged 60% with the agent versus 25%
  with Copilot, a **35 percentage-point** gap (*p* = .02). Estimated
  user time averaged 12.5 vs 25.1 minutes (*p* = .01), not necessarily
  faster completion. A preference for Copilot on understanding outputs
  (55%) was not statistically significant (*p* = .07).
- **Transfer.** Separate active human time from elapsed time and correctness.
  This is evidence about two workflows, not a measurement of how trust
  changes with automation. Tool, interface and prior familiarity differ.
  Short student tasks reveal little about long-term maintenance effort.

## R7 — Survey evidence

### Gillespie, Lockey, Ward, Macdade & Hassed (2025)

[Trust, attitudes and use of artificial intelligence: A global study 2025](https://figshare.unimelb.edu.au/ndownloader/files/54013232)
· University of Melbourne and KPMG · DOI [10.26188/28822919](https://doi.org/10.26188/28822919).

- **Sample and method.** Online survey of 48,340 adults in 47 countries,
  November 2024–mid-January 2025. Country samples matched national age,
  gender and region distributions. The [study record](https://figshare.unimelb.edu.au/articles/report/Trust_attitudes_and_use_of_artificial_intelligence_A_global_study_2025/28822919)
  distinguishes the 17-country comparison with 2022 from the full sample.
- **Reported.** 66% intentionally used AI regularly (including every few
  months), 72% accepted its use and 46% were willing to trust it. In the
  17-country comparison, willingness to rely fell from 52% in 2022 to
  43% in 2024 (Figure 16) despite increasing adoption. This is not
  necessarily a change within the same people.
- **Transfer.** The contrast supports measuring acceptance, frequency and
  trust separately. Online coverage, self-report, national differences and
  a broad definition of AI limit inference; these are not developer priors
  or a causal effect of exposure.

### Stack Overflow (2025) — Developer Survey

[AI results](https://survey.stackoverflow.co/2025/ai) ·
[Methodology](https://survey.stackoverflow.co/2025/methodology) · No DOI identified.

- **Sample and method.** Voluntary online survey; 49,009 responses from 177
  countries overall, recruited mainly through Stack Overflow channels, with
  a small contribution from Reddit ads. The indexed passages did not give
  verified denominators for the two items below.
- **Reported.** About 84% used **or planned to use** AI in development;
  47.1% reported daily use, 17.7% weekly, 13.7% monthly or less often
  (78.5% current use combined) and 5.3% plans only. On **accuracy of
  output**, 46% distrusted it and 33% trusted it (3.1% highly). These
  separate percentages cannot tell us how many daily users distrust AI.
- **Transfer.** Directly relevant to development, but active site users are
  more likely to see the invitation. Recall, nonresponse and differences in
  what counts as an AI tool limit interpretation. Do not turn use into a
  probability of delegating a task or accepting a patch.

### Stack Overflow (2026) — Developer Survey

[Trust item and counts](https://survey.stackoverflow.co/2026/ai/data/ai-trust) ·
[Methodology](https://survey.stackoverflow.co/2026/methodology) · No DOI identified.

- **Sample and method.** Online community survey promoted on the site, blog
  and opt-in email list; 30,903 valid responses from 169 countries overall.
  The trust item has **14,304** responses.
- **Reported.** In [separate usage questions](https://survey.stackoverflow.co/2026/ai/data),
  83% reported using at least one AI tool and 65.9% a coding assistant
  or coding agent; 73% **of users of that category** reported
  [daily use](https://survey.stackoverflow.co/2026/ai/data/ai-freq).
  On trust, 6,872 (48.0%)
  chose trust when output is easy to verify; 2,329 (16.3%) many tasks but
  not important decisions; 2,326 (16.3%) low-risk tasks only; 1,754
  (12.3%) distrust for most tasks; 949 (6.6%) many tasks including
  important decisions; 74 (0.5%) unsure or nonusers.
- **Transfer.** Verification cost and stakes are plausible moderators to
  test separately in code review. Selecting a description of one's trust
  is not a recorded verification action. Recruitment, question routing and
  incomplete response can select a different group from the overall sample.
  **Do not subtract 33% in 2025 from 48% in 2026:** accuracy ratings and
  conditions for trust use different response scales and different samples.

## What the studies support together

R5 shows why a useful explanation need not improve every outcome: accepting
more good advice, resisting bad advice and improving overall accuracy are
different tests. R6 suggests asking how prior experience, task fit and the
work of verification affect each decision. R7 supplies context for why
someone might adopt a tool but reserve judgment on what it produces.

For example, suppose an author accepts a generated fix after running tests.
Without an unaided judgment we cannot tell whether the suggestion changed
their mind. Without independent evidence about the fix, we cannot tell
whether acceptance was appropriate. A passing test may change what the
author believes, but it need not cover the defect. Keep these cases
unclassified rather than treating every merge as correct reliance or every
rejection as distrust.
