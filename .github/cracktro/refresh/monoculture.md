---
name: cracktro-refresh-monoculture
description: Reproduce the synthetic loss comparison for Three reviewers, one answer sheet.
---

Data delivery: snapshot. In a built checkout run `node scripts/monoculture.mjs`
and `node scripts/study.mjs run monoculture --jobs 2`. Compare the eight
Independent and Shared evidence pairs with `panel` in the
[archive](../../../spec/empirical/monoculture-results.json). Use the negative
of `primary.peakLoss.mean` for the reduction and reverse and negate the
endpoints of `ci95`. Report `primary.spent` and `primary.delivered` without
negating. The paired unit is an enterprise, not a week. Check both live
seed 7 rows at week 104 before updating the slide and reading text. The
checkout puzzle is illustrative, not an input. Preserve the original
[design](../../../spec/empirical/monoculture.md) or date a new design.
