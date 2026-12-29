# The Security Economy · ODD+D and prospective analysis

**Purpose and falsifiers.** Does locally attractive protection reduce five-year
ecosystem damage? Compare physical loss, not payouts, against Self. Reject a
win if productive output or welfare falls. A cheap signal without lower loss
is not prevention. A solvent aggregate is not proof every carrier can pay.
All scenarios are hypothetical; none describes a jurisdiction or a provider.

**Entities and scales.** A seed identifies a market, not a claim. Eight
producer/operators of different sizes sell services to customers and buy
versioned inputs from three suppliers. Foundations maintain upstream roots.
Two competing carriers share a reinsurer. One credit is both a cost and a
unit of output value; no currency conversion or discounting. Time is in
quarters, four per underwriting year. Customer and carrier accounts are
inside the welfare boundary. Product value enters from outside.

**Schedule.** Start without prior claims or certificates. Each quarter settle
due contracts first. At annual boundaries procure, commission evidence,
underwrite, renew or decline, and allocate scarce credits. Apply delayed
governance decisions, deliver work and realize losses, observe and update.
Historical incident contracts survive renewal, transfer and exit. Stop after
20 quarters without warm-up, replacements or claim runoff. Report unfinished
obligations separately. No decision uses future settlements or ground truth.

**Design and decisions.** Independent, boundedly rational agents use private
monitoring or public signals and prior experience, not a common omniscient
optimizer. Finance values retained loss; procurement trades price against
perceived reliability and switching costs. Auditors can share blind spots;
customers can reward certificates over prevention. Insurers ration capital.
Public goods have non-paying beneficiaries. Demand, common factors and
measurement draws are keyed by seed, period, purpose and entity, never by
the number of purchases. Exit can reduce service, not offered workload.

**Initialization and inputs.** Freeze the [recipe](../../public/cracktro/studies/security-economy.json)
before observing outcomes. Equal annual credit ceilings per size, independently
drawn opening risks. All rates, costs, weights and elasticities are assumptions.
Use all 16 arms × eight seeds. Cross five indicated arms with the full binary
factorial on the first four seeds. Run each named scenario against Risk on
all eight seeds. Compare each sensitivity endpoint on Combined with the other
settings held fixed. No optional stopping or seed selection.

**Submodels and estimands.** [Model](../../src/engine/ecosystem/security-economy.js)
and [worker](../../public/cracktro/studies/security-economy.js). Bootstrap
whole paired market differences (2,000 draws, seed 9213; percentile 95%,
descriptive, no multiplicity correction). Report annual damage, private profit,
delivery, spending, welfare, carrier default and mean worst 5% quarterly loss.
Compare marginal avoided damage with added outlay; do not label an undefined
ratio zero. Use full pooled maintenance as a coordinated spending reference,
not a proven optimum.

**Prediction rule.** Simulate the three population strata with weights 5:3:2.
Select the highest weighted mean welfare on training seeds only; retain the
four-objective nondominated set (maximize private risk-adjusted profit and
delivery, minimize security expenditure and shortfall). Freeze that choice
and its predictive distribution before scoring new enterprises and a separate
structural break. Compare annual loss against the unconditional training
baseline by continuous ranked probability score and central 90% coverage.
Abstain unless coverage reaches 85%, skill beats baseline and welfare gains
over Self are positive in both panels with paired intervals excluding zero.
Even passing is within-generator evidence only: no external calibration.

## Reproduce and investigate

From this checkout with Node 26.15.1+, use the checked-in
[observations and forecast](security-economy-results.json) as the comparison
target. The [analysis](../../scripts/security-economy.mjs) can run directly,
or check the ordered worker output and a separately frozen training fit:

```sh
npm run build
node scripts/security-economy.mjs --freeze > /tmp/market-fit.json
node scripts/study.mjs run security-economy --jobs 2 > /tmp/market.jsonl
node scripts/security-economy.mjs /tmp/market.jsonl /tmp/market-fit.json > /tmp/market-results.json
cmp /tmp/market-results.json spec/empirical/security-economy-results.json
node --test test/security-economy.test.mjs test/invisible-enterprise.test.mjs
```

The lock contains only the training distribution, selected policy and
frontier. A changed fit, duplicate, missing or mismatched arm, short horizon,
nonfinite endpoint or worker disagreement fails the run. JSON `observations`
uses `seeds` row order and `fields` column order; `means` retains all metrics.
Summary numbers are rounded to four decimals **after** reduction. Workers
with one and four jobs produced byte-identical JSONL. There is no fitting to
private repositories, insurance filings or earlier study results.

[Play the narrative](https://githubnext.github.io/repotown/cracktro/#com-security-economy)
or [investigate the shared root](https://githubnext.github.io/repotown/security-economy.html).
The live receipt shop illustrates the mechanism, not the worker's events.
On Flat, seed 7, Q20, predict the split before stepping: damage 2,209,
paid 851, retained by everyone else 1,358, outstanding 168. Of the retained
amount, customers bear 767, upstream suppliers 89 and operators 502.
In **Enterprise → Security finance**
the separate stress illustration uses seed 23, one root and a Q9 shock.
Trace Pier: Oak and Elm share Core-1. Of 88 damaged, 53 falls downstream.
At Q11 Oak pays 31 to Pier, Pier pays its customer 27, Beacon pays Pier
25 after six deductible, and Mutual reimburses Beacon six. Garden gets
only 14 of 72. Switch to separate roots, reprice, and compare the same
quarter. Changing terms replays from inception, not after seeing the loss.

## Decision details and lineage

The [contract primitives](../../src/engine/security-contracts.js) separate
observations, liability, claim eligibility and cash settlement. Profiles are
composable roles, not a second GitHub workflow engine. This model uses the
following reduced-form counterparts to earlier experiments:

| Role | Information and rule |
|---|---|
| Producer/operator, finance | Opening capital 160 and annual ceiling 100 per size unit. Size 1–3 times the population scale. No borrowing to plan below 60. Fixed annual outlays precede four quarters of sales. The cheapest affordable quote must fit willingness to pay, coverage and a 35% remaining-budget limit. |
| Customer, procurement | The customer observes public counts; a current credential commands a price premium. Procurement compares input prices 6–8, observed reliability, perceived risk, four credits of migration and any maintenance requirement. Opaque histories withhold report counts from both the filter and the price penalty. An unavailable supplier cannot win. Failed renewals preserve the last signed allocation, not unused cover beyond expiry. |
| Legal, compliance | Legal estimates exposure under the hypothetical rule and decides whether to disclose when not forced. Compliance can buy a signal rather than increase prevention. Mandatory audit requires independent evidence for coverage, not automatic acceptance. |
| Assurance | Registry and Verifier have separate outage paths shared by their clients. Assessment informs finance without certifying. Certification lasts eight quarters, other evidence four; continuous monitoring extends internal sampling and provenance changes reviewer independence. Fees 2–8 per size unit, plus compliance work. A credential with ≥4 of 8 defective controls at issue is scored as false reassurance, not disclosed to bidders. |
| Carriers and treaty | Each starts with 90. Underwriters can pay for separate samples. Experience loading uses cumulative paid claims divided by elapsed years plus four prior years. Premiums can reward prior prevention; discounts are not proof that a control works. Insurers decline for evidence, default or insufficient surplus over reserves. A common excess treaty receives 15% rounded up and pays half the excess over 12, limited by its balance. First due, then stable firm order; no bailout or pro-rata bankruptcy court. |
| Suppliers, foundations and maintainers | Annual supplier effort depends on client count, reports, liability and available capital. Work can release a new version. Foundation and maintenance team allocate donated funds against user count and perceived need. Every user benefits from the same root's maintenance, regardless of payment. Acquisitions redirect new business, not past agreements. |

**Asymmetry.** Each `economicActor` has an objective, delegated budget,
tolerance and finite history. The [#565 measurement and causal filter](invisible-enterprise.md)
receives counts or missing values, not true defects. Risk is the filtered
mean plus one minus tolerance times its standard deviation. The assumed
sensitivity omits some sampling losses on purpose. Independent inspectors
can disagree; scarce evidence, incomplete reporting and common outages break
identification. The separate **Automation control room → The Invisible
Enterprise** replay joins retained reports to assessments, decisions and
repair attempts in Episodes and exports observed enterprise telemetry.

**Adaptation.** The [Governor](security-governor.md) actuator clock meters
changes and delays them a quarter. Annual plans blend the active prevention
level with an exposure target. Coverage reduces the privately retained
fraction; past experience, liability and prevention rewards push back.
Product is the residual after insurance, assurance, switching, sponsorship,
verification, detection, investigation, learning and repair capacity.
High estimated risk without independent checks throttles delivery through
portfolio admission. [Institutional memory](digital-immune-system.md) records
funded lessons from incidents, decaying with a 52-week half-life. Entry is
staggered under growth; bankruptcy or inability to fund a plan stops new
production, not prior obligations. These are heuristics, not equilibrium
proofs. Exit and consolidation are stylized, not a complete capital market.

**Exposure.** [Marketplace](security-marketplace.md) cost centers and pooled
sponsorship become a multi-beneficiary fund. [Centralization](centralization-dividend.md)
informs the separate owner, supplier and version identities. The
[Monoculture](monoculture.md) Gaussian common-factor model shares library,
family, version, infrastructure and evidence ancestry beneath vendor labels.
The quarterly propagation test falls with upstream maintenance. A separate
local hazard rises with latent defects and automation and falls with
prevention, verification and remembered practice. Severity is 20–58 before
size and mitigation, with a 12% heavy branch multiplied by twice the
severity setting. A prescribed shock replaces the base severity with 110
on the first root. Quiet periods suppress loss events, not work or learning
decay. Work offered is 14–26 per unit per active cohort quarter even after exit.

## Accounting invariants

- Every posting is a nonnegative integer. Sales, premiums, sponsorship,
  assurance fees, indemnity, subsidies, recourse, compensation and treaty
  flows have equal opposite entries. Real labor is expensed once by its
  provider. A certificate changes the sale price, **not** the value delivered.
- At every cutoff, **sum of balances − opening capital = welfare =
  2 × delivered − development − other real expenditure − physical loss**.
  `investment` includes administration and maintenance but not risk transfers.
  Opportunity cost is the value of forgone output at the same demand and
  admission rule if all plan funds went to product. Never subtract it again.
- Damage = recovery + residual + downstream externality = small + medium +
  large loss = retained + paid primary indemnity. The last split is before
  premium, net of neither treaty nor further liability transfers. Downstream
  uncompensated damage subtracts **paid** compensation only. Gross contingent
  obligations and pending awards are separate stocks. Uninsured measures
  operator exposure after contractual recourse not eligible at filing;
  subsequent insurer short payments remain retained.
- Consumer, shared, supplier and strict allocate 0%, 50%, 80% and 100%
  respectively before caps. Negligence tests prevention or upstream effort.
  Service credits and stale-version warranty floors never exceed harm or cap.
  Recourse applies one more hop only on systemic events. Agreements bind
  occurrence owner, customer, software version and carrier. A deductible
  applies per loss; a shared annual limit is consumed once, at filing.
  Investigation adds a quarter if capacity is low. Carrier shortfalls are
  recorded, not erased. Non-carrier deficits represent debt to the modeled
  sector; the model does not haircut those obligations a second time.
- Loss ratio = eligible incurred claims / written premium. Combined adds
  investigation, underwriting and subsidy expenses, gross of reinsurance.
  Volatility is mean within-firm coefficient of variation on bound unit
  premiums. Exhaustion is any carrier unable to pay a due award in full.
  HHI is sum of squared shares: contracts by owner, limits by carrier, or
  within-carrier root limits weighted by book size. Tail dependence here
  is a finite-threshold conditional co-exceedance (≥60 credits for a second
  of eight operators in the same quarter), **not** an asymptotic coefficient.
  Private risk-adjusted profit subtracts one quarter of the worst 5% mean
  quarterly net operator losses from cash profit. Payouts are attributed
  to occurrence for that penalty, not backdated in the cash ledger.
  Missing ratios use −1; missing selection uses −10, outside the feasible
  defect difference. Neither is included in means.

## Results · synthetic credits, 29 December 2026

Five-year means over eight matched markets. Negative profit means the
operators consumed capital. An exit may lower loss by stopping delivery.

| Policy | Damage | Paid | Prevention | Delivered | Operator profit | Welfare |
|---|---:|---:|---:|---:|---:|---:|
| Self | 1,963 | 0 | 890 | 4,479 | −247 | 90 |
| Flat | 2,422 | 758 | 754 | 4,028 | −632 | −743 |
| Risk | 2,307 | 580 | 764 | 4,097 | −519 | −575 |
| Incentives | 2,122 | 479 | 956 | 4,356 | −197 | −226 |
| Consumer | 3,249 | 602 | 624 | 4,174 | −449 | −1,269 |
| Strict | 1,726 | 562 | 899 | 4,014 | −480 | −182 |
| Combined | 1,340 | 84 | 879 | 3,393 | −1,159 | −681 |

1. **Insurance transferred more than it prevented.** Flat paid 758 yet added
   459 damage versus Self (paired 95% interval +308 to +619). Retained
   fell to 1,663. Mean incurred loss and combined ratios were 1.53 and 1.58.
   Risk cut the excess but still added 344. Self damage was 308, 730 and
   924 across small, medium and large firms; those are totals, not per-firm rates.
2. **Strict had the highest mean welfare among the tested risk-priced liability
   rules**, not an identified optimum. Its downstream uncompensated loss was
   95 versus 1,967 under Consumer. Negligence delivered 4,037 at welfare −262;
   the low strict cap left 2,524 damage. Strict still delivered less than Self
   and averaged 2.38 exits versus 1.5.
3. **Selection was possible, not inevitable.** Bound flat-rate firms averaged
   0.35 more defective controls than applicants. Risk's difference was −0.23.
   In the opaque low-quality scenario Risk was near zero (−0.01). A follow-up
   flat comparison at the same quality found +0.32 [+0.10,+0.56]. This
   composition statistic mixes take-up and rationing; measurement alone
   cannot be assigned the effect.
4. **Signals can pay without protection.** In an exploratory opaque, low-quality
   comparison, certificates versus no assurance raised mean profit 151
   [−20,+301], changed damage by −22 [−128,+102], and cost 198 welfare.
   Over half of credentials were falsely reassuring. The private gain is
   uncertain. Independent mandates reduced recorded losses but left only
   5.9 bound firm-years per market and 3.5 exits.
5. **Beneficiaries can close the maintenance gap together.** Voluntary Risk
   left 127 credits unfunded relative to four per live user-year. Equal
   pooling and procurement requirements closed it; proportional payment
   left 2.6 and insurer subsidy 12.8. Pool reduced damage by 128 versus
   Risk but lowered welfare by 141. Funding the assumed target is not
   proof that the target is efficient.
6. **A common shock can destabilize the book.** The Q9 stress raised joint
   tail exposure from 0.10 to 0.45 and worst-quarter loss from 326 to
   1,503. All eight stressed markets had a default. Concentrated versus
   balanced pricing produced book HHI 0.64 versus 0.59 and defaults in
   eight versus six markets. In the factorial, one root did **not**
   consistently increase defaults (Risk 89% versus 92% for three).
   Premium response, coverage refusal and exposure all changed.
7. **No package cleared all guardrails.** Against Risk, prevention incentives
   improved mean private profit by 323, welfare by 349 and damage by 185,
   but carriers defaulted in every market. Against Self, mean private gain
   was only 50 [−107,+225], welfare fell 316 [−510,−125]. Combined cut
   damage by 623 [484,765] but delivered 1,085 fewer units. Lower losses
   through exit and loss of coverage are not collective resilience.

Risk left 28 pending; six-quarter delays left 93. Under twelve quiet
quarters there were no defaults but 134 pending. Growth adds cohorts
without changing existing firms' tapes. The 32-cell factorial uses four
matched seeds per cell, not 128 independent seeds per policy.

### Forecast, sensitivity and abstention

High minus low within Combined; endpoint differences, not universal slopes.
Quality changes measurement and audit reliability together.

| Parameter | Change | Damage (paired 95% interval) | Welfare |
|---|---|---:|---:|
| Deductible | 2 → 16 | −8 [−16,−2] | −24 |
| Liability cap | 8 → 60 | −540 [−673,−414] | +338 |
| Prevention discount | 0 → 40% | −54 [−103,−11] | −12 |
| Quality | 25 → 95% | −243 [−326,−136] | −11 |
| Prevention subsidy | 0 → 5 | −13 [−32,0] | −47 |

The four-objective frontier retained 10 of 16 arms, excluding Flat, Risk,
Pool, Proportional and both portfolio pricing variants. Maximizing weighted training
welfare selected **Self**, so its paired gain over Self is identically zero,
not independent evidence of superiority. Twelve Monte Carlo markets per
stratum predict 513 annual damage (pooled central 90%: 287–987). The
weights are declared frequencies, not additional independent replicates.

| Separate panel | Observed annual | Conditional CRPS | Pooled CRPS | Conditional 90% coverage |
|---|---:|---:|---:|---:|
| 12 new seeds | 453 | 80.5 | 118.8 | 70% |
| 8 structural seeds | 953 | 377.2 | 375.1 | 0% |

**Abstain.** Lower CRPS is better. Size and automation strata improve
ordinary predictions over the pooled empirical distribution, but intervals
undercover and skill reverses under the break. Brier scores for ≥500 are
0.108 and 0.481. Following [enterprise calibration](enterprise-calibration.md),
[reconstruction](reconstructed-enterprise.md) and [predictive checks](predictive-calibration.md),
do not infer real prices, optimal deductibles or legal advice. No loss tape
identifies reporting propensity, hazard, risk preference and assurance
reliability separately. This is a model check, not external validation.

## Empirical and theoretical bibliography

These sources motivate mechanisms and possible failure modes, **not** the
numerical parameters or synthetic observations.

- Romanosky, Ablon, Kuehn & Jones (2019), [Content analysis of cyber insurance policies](https://doi.org/10.1093/cybsec/tyz002):
  filings, rating schedules, questionnaires and exclusions; not paid-claim experience.
- Biener, Eling & Wirfs (2015), [Insurability of Cyber Risk: An Empirical Analysis](https://doi.org/10.1057/gpp.2014.19):
  operational-loss data, severity and dependence; reporting thresholds preclude direct transfer.
- Böhme & Kataria (WEIS 2006), *Models and Measures for Correlation in
  Cyber-Insurance*: within-firm and across-firm correlation are distinct.
- Anderson (ACSAC 2001), [Why Information Security Is Hard](https://doi.org/10.1109/ACSAC.2001.991552);
  Gordon & Loeb (2002), [The Economics of Information Security Investment](https://doi.org/10.1145/581271.581274):
  who bears the cost, marginal returns and diminishing effectiveness.
- Akerlof (1970), [The Market for “Lemons”](https://doi.org/10.2307/1879431);
  Rothschild & Stiglitz (1976), [Equilibrium in Competitive Insurance Markets](https://doi.org/10.2307/1885326);
  Shavell (1979), *On Moral Hazard and Insurance*: private information,
  contract selection and behavior after binding.
- Kunreuther & Heal (2003), *Interdependent Security*; Samuelson (1954),
  *The Pure Theory of Public Expenditure*; Holmström (1979), *Moral Hazard
  and Observability*: beneficiary funding, mechanism design and agency.
- Bühlmann (1967), *Experience Rating and Credibility*; Klugman, Panjer &
  Willmot, *Loss Models: From Data to Decisions*; Eisenberg & Noe (2001),
  *Systemic Risk in Financial Systems*: sparse experience, collective
  frequency/severity and contagion. The treaty is not network clearing.
