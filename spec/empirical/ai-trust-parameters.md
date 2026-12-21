# What is evidence, and what is a knob?

No behavioral coefficient is estimated. **Measured** sample sizes, contrasts
and survey marginals belong to the [bibliography](ai-trust-research.md) and
[developer studies](ai-trust-developers.md), not the engine. A **direction**
is a relationship suggested in the original context. Applying it to PRs is
an **inference**. All functional forms, priors and numeric defaults below
are **unvalidated assumptions**. Scenario levels, the six population
presets, benchmark reports and coin conversions are **pedagogical**.

| Evidence | Direction or distinction | Inference tested here | Not justified |
| --- | --- | --- | --- |
| R1 Lewicki; Scharowski | separate positive and negative expectations | two state variables versus one, M1/M2 | independence or fixed negative correlation |
| R2 Lee; Hoff; Glikson | disposition, situation and learned expectations differ | profile, stakes and evidence memory | a universal forgetting curve |
| R3 Dietvorst; Logg; Qin | errors, agency and comparative capability can change choices in different directions | failure order, perceived control, task fit, E2/E3/E9 | transferring forecasting effect sizes to PRs |
| R4 Kelly; Unveiling Trust | usefulness, ease, expected performance and context are candidates | vary usefulness separately from checking effort, E1/E4 | causal weights from intention surveys |
| R5 Schemmer; Buçinca; Zhang | reliance needs denominators; deliberation costs effort | paid review, four verdict cells, E4/E5 | treating all approvals as calibrated, or attributing switches without a first answer |
| R6 Wang; Choudhuri; Shah; Chen | goal alignment, competence, divergent learning and active human time | domain-specific beliefs and actual review work, E6/E10 | developer-wide causal response rates |
| R7 Gillespie; Stack Overflow | use and reservations can coexist in populations | measure use separately from negative expectation, E1/E8 | individual joint prevalence from two marginals |
| No direct estimate in this set | one-hop peer influence, mandate withdrawal | communication and policy experiments E7/E8 | observed contagion or real mandate effects |

**Future calibration targets**, not fit criteria here: collect linked voluntary
eligible choices, independent outcomes at the same head, actual effort,
repeated two-factor ratings and pre-advice judgments. Hold out entire teams
and later time intervals. Compare out-of-sample choice log loss, conditional
verdict rates and error-recovery survival curves against simpler models.
Survey question wording and sampling frames preclude pooling yearly totals.

## Learning contract

For a witnessed report, let `P = positive × attribution × credibility` and
`N = negative × severity × attribution × credibility`. With rates `a,b,c,d`
and individual success/failure sensitivities `s,f`, update simultaneously:

```
T' = clamp(T + a s P (1-T) - b f N T)
D' = clamp(D + c f N (1-D) - d s P D)
```

Clamp to [0,1]. The request's proposed equations are a bounded prediction
error heuristic, not equations from the reviews. Early evidence can matter
through saturation, ordering and subsequent selection. Recovery need not
mirror loss. Between observations relax toward the individual's prior by
`2^(-elapsedDays/halfLifeDays)`; zero half-life disables relaxation. Compute
on read without writing. A Beta(1,1) posterior mean for **independently
labelled binary benchmark outcomes** is a separate reliability comparator;
finding counts, approval and indirect reports are not Bernoulli trials.
It ignores severity and order, unlike this psychological model. Compare
against no psychology, a single expectation, task pooling and social
ablations. Differences in synthetic behavior are not predictive validation.
