---
name: cracktro-refresh-matched-studies
description: Check the recorded conflict, approval, mentoring, growth, dependency and investigation comparisons against their synthetic sources.
---

Data delivery: snapshot. These comparisons use synthetic towns, not GitHub
activity. Do not copy an estimate into a live worker. For a new snapshot,
record the date, engine and Node version. Run `npm run build` first.

## Three pairs in the browser

`#com-study` was run on 2026-12-29 UTC at `121bb1fe` with Node 26.15.1.
Serve the deck as in [the layout](../../cracktro.md). Choose **Run 3 pairs**
and wait for **Mean change**. Read conflicts, open and merged PRs at Tuesday
17:00 for each seed, 0% then 30%. Average the three within-seed differences
in merges. Rerun before updating the Reading table. This small example is
not a statistical estimate. [Earlier designs](../../../spec/empirical/older-experiments.md)
use their own workloads and seeds, not these three pairs.

## Matched reports

The 2026-12-28 reports use engine `84e69f2cb2f0c4764ba1825af7bb616c5176c70e`
and Node 26.15.1. Use the report's analysis scripts with the recorded
simulation sources. These are reruns of existing seeds, not independent
validation. On a newer checkout, report any differences as a new snapshot.

| Slide | Reproduction and checks |
| --- | --- |
| [The Monoculture](../slides/com-monoculture.md) | After `npm run build`, compare month 24 with **Shared evidence** and **Independent stacks** for seed 7 from `node scripts/study.mjs run monoculture --jobs 2`. Match `effective`, `joint`, `miss`, `probes`, `modelHHI` and `evidenceHHI`. The parcel town illustrates a mechanism, not a measurement. Do not substitute the eight-enterprise means from the [ODD+D](../../../spec/empirical/monoculture.md). |
| [Enterprise Commons](../slides/com-enterprise-capacity.md) | Run `node scripts/enterprise-capacity.mjs` and check `panels.adoption.differences.dedicated.criticalMisses` over seeds 151–156, dedicated minus shared. For the separate live pair use `node scripts/study.mjs run enterprise-capacity --jobs 2` and compare seed 41 only at two hours, including Research's delivered share. [Report](../../../spec/empirical/enterprise-capacity.md). |
| [Approval gates](../slides/com-review-gates.md) | Follow the [staffing recipe](../../../spec/empirical/review-gates.md#staffing-sensitivity-28-december-2026) for 40 matched seeds. At Tuesday 17:00 compare two approvals minus one within each roster. The live pair uses four reviewers, not six. |
| [Mentoring](../slides/com-community-resilience.md) | `node scripts/community-resilience.mjs --jobs 1`: use `primary.contrasts.Mentoring.differences.merges` versus Delivery, not the separate `succession` panel. [Report](../../../spec/empirical/community-resilience.md). |
| [Growth](../slides/com-price-of-success.md) | `node scripts/price-of-success.mjs --jobs 1`: select Viral minus Growth in `primary.contrasts`. Read `active` and `open`, not acquisitions or the separate night paging test. [Report](../../../spec/empirical/price-of-success.md). |
| [Dependencies](../slides/com-fragile-ecosystem.md) | `node scripts/fragile-ecosystem.mjs --jobs 1 --sensitivity`: check completed recoveries and incidents at day 14, Automated minus Manual on eight networks. Compare Grouped versus Automated separately by [network shape](../../../spec/empirical/fragile-ecosystem.md). |
| [Investigation](../slides/com-blind-investigator.md) | Follow the [incident replay](../../../spec/empirical/blind-investigator.md#current-engine-replay-and-exploratory-analyst-constraint). Check 12 histories after 14 rounds. Compare Complete minus Audit only for passive link recall in percentage points and closed-loop exposure in customer-minutes. |

For mentoring and growth, verify seeds 101–108 at day 28, then round
paired means and bootstrap endpoints only after reduction. Keep the sign
and any interval crossing zero. Check the revealed estimate and Reading
together. For all slides, keep exploratory staffing, workload and resource
changes separate from the baseline and the selected live example.

## Institutional memory

The [two-year study](../../../spec/empirical/digital-immune-system.md) was run
on 2026-12-29 UTC with Node 26.15.1 and simulation `d4f830c1`. From a built
checkout run `node scripts/study.mjs run digital-immune-system --jobs 2`
and `node scripts/digital-immune-system.mjs`. Match all 15 arms × 8 seeds
at day 730. Read `summary.Validated.contrast` against None and the last
`curve` window's `hazardChange`, not an average over alerts. Check `frontier`
against the locked boundedness rule. Preserve the distinction between
`prediction` and the independently drawn `confirmation` against Governed.
Do not tune to either or describe a rerun as a new confirmation. Verify
the slide's separate seed 7 pair and the review, migration and alert dates
in **Institutional memory** before updating Reading.
