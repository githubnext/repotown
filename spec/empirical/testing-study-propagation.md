# Testing-study limitation propagation contract

## Decision

Do not automatically propagate a testing-model validation result or evidence
limitation into Study measurements yet. Current sources support study-level
and explicitly measurement-scoped caveats, but do not provide a complete,
versioned link from a validation result through a model mechanism to the
actual metric IDs emitted by each Study recipe. Inferring that link from a
shared worker, similar metric names, or broad study membership could annotate
unrelated measurements or miss affected ones.

This is a linkage limitation, not a finding that the Studies or model are
globally invalid.

## What the authoritative sources establish

- [`testing-evidence.json`](testing-evidence.json) is the source for evidence
  classes, source references, scenario checks, and seven POM patterns. Its
  `patterns[].studyIds` and `studies[].targetPatterns` identify relevant
  studies, and pattern `metrics` / study `primaryMetrics` describe the
  evidence model's intended quantities.
- [`testing-effectiveness.md`](testing-effectiveness.md) defines the ODD,
  pattern interpretation, model measurements, and epistemic scope.
- The Studies catalog in `public/studies.json` is authoritative for each
  runnable recipe's output metric IDs, worker path, and recipe-specific
  fidelity profile. Those profiles describe the executed recipe; they are
  not validation results.
- A persisted Study manifest records the definition and metadata used for
  that run. Existing measurement-scoped limitations are explicit lists of
  metric IDs in the definition; they are not inferred from other metadata.

The canonical validation evidence is deliberately bounded. The five
`scenarioChecks` are scenario diagnostics, not matched external observations.
The catalog says there are no matched independent validation data; disjoint
synthetic seeds establish reproducibility, not external validity. Evidence
classes such as `direct`, `derived`, `transferred`, `synthetic`, `qualitative`,
and `hypothesis` describe provenance, not validation success. The ODD also
distinguishes empirical patterns from assumed mechanisms and unvalidated
hypotheses. A passing scenario check therefore cannot be promoted into a
field-validity claim.

## Missing link

Study and evidence IDs currently establish broad pattern-to-study
associations, but not a complete pattern-to-output-measurement dependency.
For example, the `weak-oracle-coverage-gap` pattern names
`structuralCoverage` and `conditionalOracleSensitivity`; the runnable
strategy and saturation recipes expose `codeCoverage` and
`actualDefectDetection` instead. They also expose some exact-name matches,
such as `uniqueConfirmedDefects` and `marginalDiscoveryValue`. Exact-name
matches alone do not establish that a failed check invalidates those
measurements, nor do they identify which effects are direct, downstream, or
unaffected. Other patterns have similar conceptual-to-output naming gaps.

The A–G recipes call the shared `testingSimulation` implementation, but each
selects different arms, settings, horizons, and reported metric sets. Sharing
an implementation path is not a measurement dependency map. Their current
`fidelityProfile.limitations` are recipe-level prose; they do not carry
machine-readable measurement scopes or a validation-result reference.
Likewise, a pattern's `studyIds` says where it is relevant, not which outputs
depend on it.

Finally, the Studies run manifest fingerprints the resolved study definition,
worker, recipe, ODD, and run inputs, but does not record a versioned result
from the canonical testing validation suite or a link from that result to
specific output measurements. Current `measurementVersion` values version
measurement semantics, not this missing validation-to-output relationship.
Changing only discovery metadata cannot supply historical validation
provenance.

## Authoritative ownership and migration

Keep the existing authorities; do not create a second mechanism registry:

1. `testing-evidence.json` remains authoritative for evidence IDs, evidence
   classes, pattern IDs, supporting references, and any versioned validation
   result.
2. The ODD remains authoritative for the causal mechanism and the meaning of
   its model-side observables.
3. Each Study definition remains authoritative for its actual output metric
   IDs and any caveats that apply to that recipe.
4. The persisted Study manifest remains authoritative for what a historical
   run actually declared and measured.

A future scoped-propagation change must first establish explicit, reviewed
links using those existing sources: a stable evidence/pattern ID and
validation version; the mechanism and its observable quantities in the ODD;
and the exact emitted Study metric IDs that depend on the result, declared
beside that Study's existing limitations. Where one conceptual quantity maps
to a differently named output, the mapping must be documented and tested in
the owning definition, not inferred from string similarity. A missing link
means unknown/no propagation, not a clean result.

Only newly resolved definitions may receive new annotations. The resulting
definition fingerprint must distinguish that metadata from earlier
definitions; if measurement calculations change, use the appropriate
measurement-version transition as well. Never rewrite saved manifests,
historical annotations, or fingerprints. Comparisons should report the
limitation only for explicitly linked metrics and runs; keep unscoped
limitations at study scope.

Acceptance tests for that later migration must cover a failing linked
mechanism, an unaffected measurement in the same Study, an unlinked Study,
and a historical manifest that still verifies with its original metadata.
Until these links and versioned validation results exist, keep validation
findings in the canonical evidence and ODD documents and do not propagate
them automatically.
