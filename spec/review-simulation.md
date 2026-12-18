# Review simulation: research and assumptions

The [review-quality slide](../public/cracktro/deck/review-quality.js) is a
scripted comparison of review workflows, not a developer-flow experiment.
It schedules coding and review directly; it does not exercise cognitive
eligibility, interruption, or recovery. The twelve studies from the original
developer-flow brief are maintained in the
[developer-flow research spec](https://github.com/githubnext/repotown/blob/21e135632950296a9bf2afac59864cd0689cb42d/spec/developer-flow.md#what-informed-the-model),
merged in [#285](https://github.com/githubnext/repotown/pull/285). That spec maps
each study to the model and explains why requiring flow for coding and
substantive review is a gameplay abstraction.

## Research on review feedback

These studies provide context for the slide, not parameters or validation
for its results.

| Study | Relevance to the simulation | What it does not establish |
| --- | --- | --- |
| Alberto Bacchelli and Christian Bird (2013). [Expectations, Outcomes, and Challenges of Modern Code Review](https://doi.org/10.1109/ICSE.2013.6606617). ICSE. | In a study at Microsoft, reviewers did more than find defects: they shared knowledge and proposed alternative solutions. This gives context for modeling feedback and author revision separately from approval. | A comment does not necessarily identify a defect or lead to a revision. The simulation does not model knowledge transfer. |
| Shane McIntosh, Yasutaka Kamei, Bram Adams, and Ahmed E. Hassan (2016). [An empirical study of the impact of modern code review practices on software quality](https://doi.org/10.1007/s10664-015-9381-9). *Empirical Software Engineering* 21, 2146–2189. | The Qt, VTK, and ITK case study linked review coverage, participation, and expertise with post-release defects. It motivates looking beyond review counts to a quality outcome. | These are observational associations. Post-release defects are not the simulated floor-health score, and the study does not estimate an effect of adding two workflow reviews. |
| Kla Tantithamthavorn et al. (2026). [RovoDev Code Reviewer: A Large-Scale Online Evaluation of LLM-based Code Review Automation at Atlassian](https://doi.org/10.1145/3786583.3786851). ICSE, Software Engineering in Practice. | The Bitbucket deployment tracked whether code changed after an automated comment. It gives a real-world example of automated review feedback that can be acted on separately from approval. | A subsequent edit is not a measured improvement in merged quality. The study does not justify a repair on every low-scoring PR after a comment. |

## What RepoTown models

Both towns file the same 32 issues on the same schedule with the same authors
and human reviewers. Town B waits for two distinct simulated workflow
comments before human review; the comments neither approve nor repair a PR.
Below a floor-health score of 85, the scenario gives the author one repair
attempt after each workflow comment, and in both towns the human reviewer
requests one repair before approval. A score of 85 is not a merge gate.
The [repair implementation](../src/engine/workflow.js) keeps the better of
the current health and a new draw from the author's
[illustrative quality distribution](../src/engine/quality.js). The review
count, threshold, and repair rule are demo choices, not estimates from the
literature.

The dashboard reports simulated merged health, not measured defects or review
accuracy. Repairs change the order of later quality draws, so a shared seed
does not guarantee identical first-draft quality. The slide's one run
illustrates the rule; it does not estimate a causal effect. RepoTown's
[paired review-policy experiments](experiments/README.md#2026-12-14-collection)
compare NPC review policies across seeds and are separate from this demo.
