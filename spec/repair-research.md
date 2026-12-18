# PR repair workload: evidence and assumptions

**Count active work separately from elapsed time.** A change after submission
is not necessarily a repair. A review comment is not necessarily a defect.
None of these studies directly calibrates RepoTown's minutes per finding.
For the executable assumptions see the [repair parameters](../skills/repotown/references/playbooks.md#repair-parameters).
The [paired town experiments](repair-study.md) test their consequences;
the [bounded model](CityRepair.md) checks transition rules, not empirical fit.

## What the studies measured

1. Kansab et al. (2025), [An Empirical Study on the Amount of Changes Required for Merge Request Acceptance](https://arxiv.org/abs/2507.23640).
   Four GitLab projects show both unchanged submissions and revisions exceeding
   1,000 lines. **The abstract and results disagree:** the abstract says up
   to 71% changed and no correlation with review time; [RQ1, p. 4](https://arxiv.org/pdf/2507.23640#page=4)
   reports 66–73% and Spearman correlations of 0.42–0.48 with duration.
   Post-submission churn includes continued implementation, not just fixes.
2. Fregnan, Petrulio & Bacchelli (2022), [The evolution of the code during review: an investigation on review changes](https://doi.org/10.1007/s10664-022-10205-7).
   Across three Gerrit projects, initial patch size and added lines predicted
   change counts. About 90% of changes concerned maintainability; 60.7–80.7%
   had no identifiable comment trigger. Discussions outside Gerrit could be missed.
3. Beller et al. (2014), [Modern Code Reviews in Open-Source Projects: Which Problems Do They Fix?](https://doi.org/10.1145/2597073.2597082).
   In two projects, higher churn and more altered files went with more changes.
   The maintainability/functional split was roughly 75/25. **Unlike [2],**
   only 10–22% lacked an explicit comment trigger. Neither sample counts
   problems that went unnoticed.
4. Hamill & Goseva-Popstojanova (2017), [Analyzing and predicting effort associated with finding and fixing software faults](https://doi.org/10.1016/j.infsof.2017.01.002).
   A NASA project recorded investigation and implementation hours separately.
   The most expensive 20% of failure reports accounted for 83% of implementation
   effort; fixes spanning components and artifact types cost more.
   [§4.1 and appendix](https://community.wvu.edu/~kagoseva/Papers/IST-2017.pdf)
   show skew, even after log transformation, not a fitted PR repair distribution.
5. Sadowski et al. (2018), [Modern Code Review: A Case Study at Google](https://doi.org/10.1145/3183519.3183525).
   The [Google study](https://research.google/pubs/modern-code-review-a-case-study-at-google/)
   combined 12 interviews, a survey of 44 respondents and analysis of nine
   million reviewed changes. Median size was 24 lines and over
   80% had at most one author comment-resolution iteration. That is not a
   count of review passes. Median review latency under four hours includes waiting.
6. Akbarinasaji, Caglayan & Bener (2018), [Predicting bug-fixing time: A replication study using an open source software project](https://doi.org/10.1016/j.jss.2017.02.021).
   The [indexed abstract](https://api.openaire.eu/search/publications?doi=10.1016/j.jss.2017.02.021&format=json)
   reports consistent replication results on Firefox Bugzilla, including
   simulation of total fixing time and fast/slow classification. **Unverified:**
   exact timing boundaries and distribution fit. Do not infer active PR minutes.
7. Parnin & Rugaber (2011), [Resumption strategies for interrupted programming tasks](https://doi.org/10.1007/s11219-010-9104-9).
   In sessions with edits, only 10% reached the first edit in under a minute
   ([Fig. 3](https://www.chrisparnin.me/pdf/parnin-sqj11.pdf)). The interval
   can include productive debugging, not just recovery.
8. Ma, Huang & Leach (2024), [Breaking the Flow: A Study of Interruptions During Software Engineering Activities](https://doi.org/10.1145/3597503.3639079).
   In a 20-person experiment, effects on review time varied with the
   combination of interruptions. This does not establish a fixed switching cost.

## RepoTown modeling choices, not empirical estimates

- **Size and quality.** Draw one defect count per contribution. Changed
  lines set exposure; contribution quality and [recent change bursts](change-risk.md)
  scale the expected count. Regions affect repair complexity, not the number
  of independent draws. Studies 1–3 describe edits, not a quality score or
  a causal defect rate.
- **Latent categories and detection.** Distinguish maintainability work from
  behavioral faults. Neither observed split in 2–3 gives the hidden category
  mix. Tests and reviewers can miss the same fault or report it twice; count
  one underlying repair, not one per signal. Detection rates are assumptions.
- **Active minutes.** Allow zero repair work. For positive work, a lognormal
  draw by category models many small fixes and a long right tail (4).
  Its arithmetic mean and log-scale spread are tuning choices. Track queues,
  CI waits and time away separately; compare elapsed time with 5–6, not
  with labor hours.
- **Repeat reviews and context.** Recheck revisions without inventing new
  faults just because another review ran. Charge for regaining context when
  returning to work through [task-specific flow](developer-flow.md), not
  per finding in one sitting. Any familiarity discount or decay interval
  is a hypothesis (5, 7–8), not a universal penalty.
