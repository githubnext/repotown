# Ecosystem dependency resolution

`src/engine/ecosystem/resolver.js` is an offline, deterministic model, not an
npm client. `resolveDependencies(packages, declarations, { lock, update, limit, rules, advisories })`
reads a `Map` of package names to `{ name, versions }`. Callers supply only
published releases. Each `{ version, dependencies?, channel?, withdrawn? }`
has its own declarations. No network lookup, publication, repair or update
is triggered by resolution. `rules` entries `{name, ignore}` exclude matching
ranges only for packages explicitly selected for update; they do not evict
an unrelated installed lock. Public `advisories` (`{name, range}`) exclude
affected candidates **before** selecting the greatest version. For a package
not targeted by the update, versions already in the lock remain eligible.
If a required package with an advisory has no candidate, `blocked` lists
its name so the request can be retried when a patch arrives.

- `validateVersion` and `validateRange` return the input string or throw.
  `compareVersions` returns −1, 0 or 1 in SemVer precedence order. Versions
  require three safe-integer components, optionally prerelease and build
  identifiers (256 characters total). Build metadata does not affect
  precedence. `satisfies` accepts exact versions, partials, `x`/`X`/`*`,
  `=`, `<`, `<=`, `>`, `>=`, `~`, `^`, space-separated intersections,
  `||` alternatives and standalone `A - B` intervals (512 characters total).
  A prerelease needs a prerelease comparator with the same major, minor and
  patch in the matching alternative. Use `*`, not an empty range.
- A declaration is `{ name, range, kind?, requires?, channel? }`. `packageName`
  accepts lowercase unscoped and `@scope/name` identifiers (214 characters
  total). Channels are case-sensitive identifiers up to 64 characters.
  Omitted channels and `latest` mean `stable`; other channels match exactly
  and also admit prereleases within the specified bounds. Withdrawn releases
  are ineligible. Select the greatest matching version, breaking precedence
  ties by greatest raw version string in ASCII order.
- `lock` is an earlier `edges` array. Prefer eligible locked versions for the
  same source, package name and kind, unless the name occurs in `update`. Both
  lists default to empty. Pins do not override changed constraints. Different
  parents can install different versions; there is no hoisting, peer solving,
  backtracking, alias, dist-tag lookup, URL or filesystem support.
- `edges` are breadth-first in declaration order. Each unique `(from, name,
  version, kind)` has minimum `depth` (direct = 1), sorted union of `requires`
  labels, and `runtime`. `from` is `null` at the root, otherwise `name@version`.
  Cyclic edges are retained; each release expands once. `runtime` is true if
  a path ending in that edge contains only `runtime` (default) or `optional`
  declarations. `development` and `build` edges are still resolved. A missing
  optional target is skipped; required misses, including children of installed
  optional packages, produce diagnostic strings in `conflicts`.
- Invalid visited input throws. A declaration has at most 64 required labels
  of 1–128 characters. The traversal counts every declaration, including
  duplicates and misses, against `limit` (default 512, allowed 1–4,096).
  Lock and update lists each allow 4,096 entries. At most 65,536 release
  candidates are examined across all lookups. Exhaustion stops traversal
  with a conflict; **do not install the partial result**.

Run `node --test test/ecosystem-resolver.test.mjs` to replay the fixtures.
