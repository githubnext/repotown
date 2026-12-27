# Offline architecture evidence and chronological validation

**Knowing which files changed together helped find the next three files to inspect.**
Adding shared ownership to a structural and co-change model improved overall
ranking in this sample, but not top-three recall. This is a conditional
prediction check, not evidence that a simulated intervention works. It is
separate from the [existing empirical benchmark](README.md).

## Reproduce locally

Run from a trusted RepoTown development checkout with its own TypeScript
dependency, Node 26.15.1+ and Git supporting `--no-lazy-fetch` and
`--attr-source`. The input is a local repository root or bare Git directory.
Nothing in the target needs installing or building.

```sh
node scripts/architecture-import.mjs /path/to/local/repository
node scripts/architecture-import.mjs --rev 4b86fcd8 --limit 240 --report .
node scripts/architecture-import.mjs --rev 4b86fcd8 --limit 240 --holdout 60 .
node --test test/architecture-import.test.mjs
```

By default stdout is only the portable version-1 JSON accepted by
[`architectureSettings`](../../src/engine/software/graph.js). Set
`game.simulation.architecture` to that object, not to the report. `--report`
adds evidence in a separate `{snapshot, observations}` envelope. A positive
`--holdout` implies a report, adds `validation` and **freezes the returned
snapshot and observations at the training cutoff**, not at the requested tip.
For a smaller view of the comparison:

```sh
node --input-type=module -e '
  import { importArchitecture } from "./scripts/architecture-import.mjs";
  const { validation } = importArchitecture(".", { rev: "4b86fcd8", limit: 240, holdout: 60 });
  console.log(validation.comparison);'
```

The [Git reader](../../scripts/architecture-git.mjs) selects `HEAD` or a
hexadecimal commit ID (8+ digits). It uses bare, explicitly scoped Git
plumbing, no checkout, hooks, external diffs, textconv, lazy fetches or
protocols. It reads tree entries and raw blobs by object ID, not through
working files or symlinks. For churn, `diff-tree` uses the window's last
tree as its attribute source. Project files, including scripts and compiler
configuration, are **data only**. The importer does not load project modules,
resolve installed packages, run tests or contact GitHub. Use a trusted local
Git executable and object store; these bounds are not a process sandbox.

- Per endpoint: at most 4,096 tree entries and 64 MiB of candidate blobs.
  Skip non-regular modes, paths over 512 characters or 32 segments, unsafe
  path segments, blobs over 1 MiB, NUL-bearing or invalid UTF-8 contents.
  See `observations.skipped`. Git commands time out after 30 seconds;
  metadata batches are capped at 8 MiB and individual commits at 1 MiB.
- Default 240, maximum 500 first-parent changes. Limits include 50,000
  diff records including headers, 100,000 literal imports and 100,000
  dependency declarations, 250,000 workspace checks, 256 supported
  CODEOWNERS rules, 50,000 structural links, 500,000 ordered pair updates
  per window and 10 million anchor × component positions. Exceeding a
  budget fails rather than silently sampling relationships.
- IDs are snapshot-local ordinals, not reusable account hashes. Neither
  output includes actual paths, source, commit IDs, subjects, timestamps,
  package names, emails or logins. Keep detailed reports local: topology,
  file sizes and rare combinations can still identify activity.

## What the snapshot means

Each retained text file is a component. Its synthetic `paths` encode the
directory hierarchy, `region` the immediate directory and `package` the
nearest parsed `package.json` component (inferred, confidence 0.8). `size`
counts physical lines, including blanks and comments. `frequency` counts
touching commits. `observations.files` joins by `id` for byte size, added
and removed lines, touches with unmeasurable churn, ownership and knowledge.

Structural edges point **consumer → provider**. `source` distinguishes
`observed:` from `inferred:` evidence. The latter also sets `implicit`.
Confidence records rule strength, **not** a calibrated chance of breaking.
For repeated edges of the same kind the strongest evidence wins.

| Evidence | Interpretation | Confidence |
|---|---|---:|
| Exact relative literal in JS/TS syntax | `import` or `test`; explicit re-exports set `propagate` | 1 |
| Workspace glob, `workspace:` or local `file:` declaration | `compose` membership or `build` dependency | 1 |
| Unique extension/index or JS-to-TS substitution | Likely local target | 0.8 |
| Bare import matching a unique local package; declaration matching only by name | Possible local binding, not a resolved installation | 0.7; 0.6 |
| Test matching a unique module stem within its package | Possible test association, not coverage | 0.35 |
| First-parent changes touching both retained paths | `evolution` count in **both** directions; not a structural dependency | 1 |

TypeScript parses JS, JSX, TS and TSX syntax, including literal `require`,
dynamic imports, type references and re-exports. We do not evaluate path
aliases, package exports, version resolution, shadowed bindings or conditional
execution. Unresolved literals, nonliteral calls and parse failures are
counted, not guessed. `behavioral` is empty and runtime behavior **unobserved**,
not known to be absent. Tests are recognized from test/spec filenames or
directories. External packages are not synthesized as local components.

CODEOWNERS uses `.github/`, root, then `docs/` precedence and the last
matching supported rule, including empty ownership. Supported patterns use
simple path segments, `*`, `?`, `**` and trailing directory slashes; escaped
spaces, negation and character classes are unsupported. Up to 32 handles,
teams or emails per rule become aliases. A declared owner is an observed
rule (confidence 1), not a verified reviewer or permission. When no
CODEOWNERS exists a strict majority author can seed a synthetic owner.
For `n` author touches among `k` touches, knowledge share is `n/k` and
confidence `n/(k+2)` to discount small samples. Matching lowercased author
emails cannot establish identity, availability or expertise.

## Historical check: RepoTown, 14–27 December 2026 UTC

Recorded with Git 2.56.1, TypeScript 5.9.3 and Node 26.13.1. The local
first-parent chain contained 241 trees. `84f41eec` is context only, never
a fictitious repository-wide commit at a shallow boundary. The first 180
changes end at `18ca5001` (22 Dec 05:19:17); the next 60 start at 05:25:33
and end at `4b86fcd8` (27 Dec 03:06:05). The split rejects absent training
changes or overlapping committer times. Merges count once against their
first parent. Renames count as deletion plus addition.

The separate **full-tip** import found 1,177 components in 72 directories,
307,084 lines and 2,292 structural links (2,284 literal and 8 inferred
test-name links). It skipped 117 binary and 3 oversized files. Of 3,064
literals, 771 were unresolved; 50 nonliteral calls and no parse failures
were recorded. The 240 changes gave 68,664 directed co-change entries and
179,314 added / 26,254 removed lines on retained paths. Four author aliases
accounted for knowledge on 981 files; 973 had a strict majority.

Only the two **graph endpoints** below use their respective tree contents.
All history measurements and predictions use the frozen training path
universe. Later additions, missing paths and exclusions stay in the raw
footprint and unmapped counts. No later names, owners, sizes, graph edges,
labels or co-change counts enter a score.

| Measure | Training | Holdout |
|---|---:|---:|
| Components / distinct directed structural pairs | 918 / 1,694 | 1,177 / 2,292 |
| LOC median / p95 | 108 / 898.6 | 107 / 870.2 |
| Fan-in p95 / max | 8 / 86 | 8 / 114 |
| Fan-out p95 / max | 8 / 73 | 8 / 79 |
| Cyclic strongly connected groups / largest | 6 / 3 | 7 / 8 |
| Raw files per commit median / p95 | 9 / 46 | 7 / 51.1 |
| Mapped touches / all touches | 2,302 / 2,515 | 614 / 970 |
| Mapped components per commit median / p95 | 9 / 39.15 | 5 / 29.05 |
| Mean amplification, additional components when ≥1 mapped | 11.86 | 10.37 |
| Unordered co-touches / distinct pairs | 32,329 / 23,658 | 5,963 / 3,751 |
| Refactoring keyword hits | 0 / 180 | 0 / 60 |
| Defect proxy commits / touch HHI | 21 / 0.0145 | 4 / 0.0219 |
| Maintenance proxy commits / touch HHI | 7 / 0.0073 | 2 / 0.0463 |
| Cross-team commits | unavailable | unavailable |
| Cross-majority-author commits / eligible | 1 / 160 | 3 / 50 |

The training sparse matrix is `snapshot.evolution`; `validation.holdout.matrix`
stores one `[from,to,count]` per unordered pair. Previously seen pairs
accounted for 57.54% of held-out co-touches. The endpoint gained 260 files
and lost one; 598 typed links appeared and none disappeared. Empirical
Wasserstein-1 shifts for LOC, fan-in, fan-out and cyclic group sizes were
13.66, 0.134, 0.151 and 1.095 respectively. Empty comparisons return `null`.

### Conditional prediction, not a forecast of the initial change

Given one known touched component, rank **all other training components**
for inclusion in the same change. Use each touched component as anchor,
average within each commit, then weight eligible commits equally. Of 60
later changes, 50 had both a mapped partner and a negative candidate
(610 anchors). ROC AUC gives ties half credit; recall at three divides
available slots uniformly within ties. No weights were fitted to outcomes.

| Training-only score | ROC AUC | Recall at 3 |
|---|---:|---:|
| Change frequency | 0.8393 | 0.1156 |
| Component size | 0.7658 | 0.0831 |
| Structural: reciprocal shortest distance to a dependent, zero if unreachable | 0.5537 | 0.0357 |
| Evolutionary: co-touches divided by anchor touches, zero if unseen | 0.8270 | **0.1425** |
| Equal mean of structural and evolutionary | 0.8301 | 0.1379 |
| Equal mean including a shared-owner indicator | **0.8480** | 0.1370 |

Adding ownership raised paired AUC by 0.0179 (descriptive 95% interval
0.0099–0.0259; 1,000 resamples of consecutive five-commit eligible blocks,
seed 42), but slightly lowered recall. Frequency alone beat the unaugmented
combination on AUC. There was **no CODEOWNERS** here: the added indicator
can distinguish previously active files rather than coordination. Crossings
require two mapped files with known labels; different majority authors are
not evidence of teams or communication.

### Limits

Subject keywords such as `fix`, `bug`, `chore`, `deps` and `refactor`
are overlapping proxies. HHI sums squared component shares of labeled
touches. No refactoring hits does not establish no refactoring. Bundled
commits, generated changes, author concentration, time trends, left
censoring, survival to the cutoff and the 356 unmapped later touches
confound inference. Co-change does not identify the originating file,
necessary edits, defects or causal propagation. One short window cannot
separate ownership from activity, identify runtime mechanisms or validate
simulation timing, costs or counterfactuals. Use fresh windows and other
repositories before selecting policies or changing these rules.
