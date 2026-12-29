# Validate a neural decision policy

Use a **source checkout**, Node.js 26.15.1+ and synthetic playbook towns. The
experiment runner uses native JavaScript, typed arrays, Node built-ins and
the existing engine. It does not train in the viewer or connect to GitHub.
The numerical gate needs a working WebGPU adapter, either native or in
Chrome/Chromium (`CHROME_PATH`). A missing adapter is not a pass.

Keep four claims separate: **fit** means the optimizer produced weights;
**prediction** means a frozen policy generalized to unseen decisions;
**behavior** requires an improvement in paired towns; **qualification**
requires all registered gates. Lower loss, agreement with a log, more merges
or a promising shadow observation cannot substitute for any later gate.

For the opt-in [composable skills study](../../../spec/empirical/npc-skills.md),
run `node scripts/npc-skills.mjs pilot` or `node scripts/npc-skills.mjs freeze FILE`
in a source checkout. The latter writes a new research artifact and prints
its SHA-256 address. Never enable an untrusted library or treat the synthetic
use gate as permission to install it.

## Fit a playbook to repository history

Use `fit PLAYBOOK ... --file HISTORY.json [--options CONFIG.json]` for
**exploratory matching**, not optimization for faster work. Pass one or
more starter IDs or JSON paths. The [search](#search-and-results) fits
all rules together, whether they belong to one book or
[several interacting playbooks](#fit-multiple-playbooks-together).

For contributor personas, incoming work over time and whole-town convergence,
use the separate [repository fitter](#watch-a-repository-fit). The `fit`
command below still uses synthetic batches and does not call an LLM.

To **fit and apply in one step**, put the history file first:

```sh
npm run fit -- /tmp/history.json town.code town.delegate
```

This installs the [standalone winners and saves the frontiers](#apply-a-fit-and-retain-trade-offs).
Restart the local server to see the **Checkout** tiles. Assign them yourself;
the command does not start work or activate the neural policy.

### Fit a town's NPCs

Run `npm run build` once in a fresh checkout. Without a history file,
`--town` lists residents, their enabled playbooks and the event arrays
needed for fitting. It does not run a search or write any files.

```sh
npm run fit -- --town creative
npm run fit -- /tmp/history.json --town creative
node scripts/policy.mjs fit --town /tmp/town.json
node scripts/policy.mjs fit --town /tmp/town.json --file /tmp/history.json > /tmp/joint.json
```

Use `creative`, a JSON town config (`data`, optional `game`, `playbooks`
with `manifest` and `developers`), a saved city, or a `{ "world": ... }`
recipe such as `npm run scan` produces. Recipes select the home town.
The fitter uses the roster, developer profiles and assignments on the
standard synthetic workload, not the town's current work queue. It skips
disabled and unassigned books. One shared playbook is fitted once, not
once per resident; binding-level priorities still override rule priorities.
Use `--town` instead of explicit playbook IDs. Only the npm shortcut
applies results by default, and it does not edit the input town.

Creative assigns `town.codeDraft` to Ducky 1, `town.delegateDraft` to
Ducky 2, `town.ready` to both and `town.review` to Mona. Supply
`draftPulls` and `draftDelegations` on issues and `readyForReview` and
`reviews` on PRs. If only some actions have recorded history, name those
playbooks explicitly instead of supplying made-up nonresponses.

Generated and scanned towns assign specification starter playbooks only when
`game.simulation.specifications` supplies a scenario. Local specification
actions have no GitHub history collection; fit them with synthetic scenarios,
not invented repository events. Explicitly fitting those actions to GitHub
history is rejected.

### First open in the Copilot canvas

Opening a live town starts a local, exploratory fit in the background. The
plugin uses its bundled scanner and fitter, not scripts in the session
checkout. It reads recent activity with `gh` and makes no model calls or
GitHub writes. The live town stays interactive and never runs fitted NPCs.

The scanner builds a synthetic roster from the first 10 days of a 14-day
window ending at 09:00 UTC, reserving the last 4 days for evaluation.
It samples up to 500 recently updated issues and PRs. The fitter reads up
to 300 recent PRs and 300 issues. It matches first decisive reviews and
issue creation in consecutive 48-hour windows, excluding potentially
truncated review lists and incomplete windows. Only supported objectives
are fitted. Other assigned starter playbooks compete with fixed settings
so [per-NPC selectors](#compare-one-network-per-npc) can learn from choices.
The quick search uses four candidates per arm and two seeds per panel.

- `.repotown/playbooks/fit.town.*.json` contains standalone winners for
  checkout tiles. Existing files are never replaced.
- `.repotown/playbooks/.fit/canvas-<id>.json` stores the scanned `recipe`,
  roster and assignments (`design.settings.town`), shared `policy`,
  `npcSelectors`, `townSelector`, fitted variants and scores. It stores no
  contributor identities, issue text or raw activity. The ID comes from the
  GitHub host and repository, not the Canvas tab.

Reopening the checkout skips a completed fit. If `gh` fails or there
isn't enough history, the extension log explains why and the next open
retries. To refit deliberately, remove the corresponding report and reopen
the canvas. Move any existing checkout winners you want regenerated first.

### Collect review history

Pick a repository, observation window and chronological split before
looking at results. Export one repository at a time. This example keeps only
PR numbers, dates and review states; the fitter itself runs offline.

```sh
gh pr list -R cli/cli --state all --search 'created:2026-01-01..2026-02-28' \
  --limit 300 --json number,createdAt,reviews \
  --jq '{split:"2026-02-01T00:00:00Z",asOf:"2026-03-03T00:00:00Z",
    pulls:map({number,createdAt,reviews:[.reviews[] | {state,submittedAt}]})}' \
  > /tmp/reviews.json
node scripts/policy.mjs fit town.review --file /tmp/reviews.json > /tmp/fit.json
jq '{targets: .objectives.review.targets, holdout}' /tmp/fit.json
jq '.playbooks[0]' /tmp/fit.json > /tmp/review.playbook.json
```

Use UTC timestamps and an `asOf` no later than collection. Check for truncated
PR or review lists before interpreting results. `rates` gives the fraction
of PRs with a first approval or changes requested **before** 8, 24 and 48
elapsed hours from opening, including drafts and closed PRs. Comments, pending
and dismissed reviews do not count. Unreviewed PRs stay in the denominator.
PRs whose 48 hours extend past the split or observation end are excluded
(`censored`); both periods need complete observations. Current review states
cannot reconstruct historical dismissals.

### Map observations to rules

Use `split` and `asOf` as above. Each row needs a unique positive `number`,
a UTC `createdAt` for the start of observation and an array named by
`rule.fit.events`. Use an empty array for a known nonresponse, not for
missing data. The first matching event per row counts. For example, to fit
`town.code`, group linked open-at-creation PRs by originating issue:

```json
{
  "split": "2026-02-01T00:00:00Z", "asOf": "2026-03-01T00:00:00Z",
  "issues": [
    { "number": 1, "createdAt": "2026-01-02T00:00:00Z", "pulls": [{"createdAt":"2026-01-02T05:00:00Z"}] },
    { "number": 2, "createdAt": "2026-02-03T00:00:00Z", "pulls": [] }
  ]
}
```

| History array | Action → default event array |
| --- | --- |
| `pulls` | review → `reviews`, investigate → `investigations`, repair → `repairs`, ready → `readyForReview` |
| `issues` | code → `pulls` or `draftPulls`, delegate → `delegations` or `draftDelegations`, assign → `assignments`, place → `placements`, closeEpic → `closures` |
| `windows` | createIssue → `issues`, createEpic → `epics`, chat → `messages`, meeting → `meetings`, standup → `standups` |

For town hall actions each row represents one repository observation window
starting at the equivalent of 09:00 town time. Use actual event logs or
explicitly documented proxies. GitHub does not expose every simulated action;
do not infer meetings, delegation or investigation from unrelated activity.

`RepoTown.definePlaybook` fills in `rule.fit`. To use a different source and
search space, for example on a delegation rule, supply:

```json
{
  "events": "sessions", "timestamp": "startedAt", "horizons": [4, 8, 24],
  "preferences": [0, -2, 2], "priorityOffsets": [0, -5, 5],
  "timings": { "standard": {}, "fast": { "workMinutes": [[5, 70], [15, 30]] } }
}
```

`timestamp` defaults to `createdAt` (`submittedAt` for reviews). Optional
`states` accepts listed event states, `ignored` excludes listed states and
`pending` skips one state without requiring a timestamp. Unknown states
are errors when `states` is set. `horizons` are increasing whole hours
from 1 to 168. `opportunity` sets the initial batch: `standard`, `draft`
or `failing` for pulls, `standard`, `backlog` or `epic` for issues.
Each list has 1–12 distinct entries. Preferences range from -4 to 4;
priority offsets from -200 to 200 are added to the rule's priority and
clamped to [-100, 100]. Provide 1–6 named `timings` overriding only
`startDelay` and `work` distributions in hours or minutes. Calendar rules
use `starts` (minutes of day) instead of these three search fields. They
match the first attended meeting at 1, 3 and 6 hours by default and
produce no neural model because scheduled work bypasses arbitration.

The simulated cohort is the entire initial batch of PRs or issues (one window
per town for hall actions), not a reconstruction of
the repository's arrivals, staffing or working hours. Large gaps can reflect
workload mismatch. This does not identify individual behavior, measure
productivity, register a study or qualify a model.

## Watch a repository fit

Run `npm run build` in a source checkout. **Start the observer first**, open
its printed loopback URL, then run the fitter in another terminal with the
same private registry directory. Use a separate directory per concurrent run.

```sh
node scripts/policy.mjs serve repository-fit --registry .policy/local --port 0
node scripts/policy.mjs repository-fit --file /tmp/activity.json --registry .policy/local --human
```

The read-only dashboard follows the latest fit in this directory, including
the most recent 200 trials, all rounds, daily queue counts, worst remaining
gap and proposed assignments. **Copilot proposals** lists every reply by
round and proposal number, including repeats and rejections. Expand a row
to inspect the reply. A valid proposal is not necessarily the winning fit.
The `--human` report also lists every proposal. **1×** means the worst cell is right at its
tolerance. A plateau or exhausted budget is not convergence. The later
window stays sealed until a finalist is frozen. See [the scorecard and
search method](../../../spec/repository-fit.md).

### Activity export

Supply one repository's complete UTC event streams. Here is a minimal
review-only input with no historical PR backlog. It exercises the pipeline,
not a representative estimate:

```json
{
  "start": "2026-01-01T09:00:00Z", "development": "2026-01-15T09:00:00Z",
  "split": "2026-01-19T09:00:00Z", "asOf": "2026-01-23T09:00:00Z",
  "streams": ["pull", "review", "merge", "close"],
  "events": [
    {"id":"1","at":"2026-01-02T09:00:00Z","item":"p1","verb":"pull"},
    {"id":"2","at":"2026-01-02T11:00:00Z","item":"p1","verb":"review","state":"APPROVED","actor":"a","actorKind":"human"},
    {"id":"3","at":"2026-01-02T12:00:00Z","item":"p1","verb":"merge"},
    {"id":"4","at":"2026-01-15T09:00:00Z","item":"p2","verb":"pull"},
    {"id":"5","at":"2026-01-15T15:00:00Z","item":"p2","verb":"review","state":"CHANGES_REQUESTED","actor":"a","actorKind":"human"},
    {"id":"6","at":"2026-01-19T09:00:00Z","item":"p3","verb":"pull"},
    {"id":"7","at":"2026-01-20T11:00:00Z","item":"p3","verb":"review","state":"APPROVED","actor":"a","actorKind":"human"}
  ]
}
```

- Windows `[start,development)`, `[development,split)` and `[split,asOf)`
  are for profiling, search and testing respectively. Each lasts 48 hours to
  366 days in quarter-hour increments. Optional `through` is an array of
  subsequent UTC window ends for measuring drift without refitting. Include
  earlier openings and transitions to reconstruct the starting queue. On a
  PR opened before `start`, `priorReview` can supply the known boundary
  verdict (`approved` or `changes`) when earlier reviews aren't available.
- Use stable, distinct item keys and source event IDs. Array order breaks
  timestamp ties. Declare a stream only if complete. `pull` accepts `draft`;
  `review` requires a review state as in the [review fit](#collect-review-history).
  `close`, `merge`, `open` (including reopening or leaving draft), and `draft`
  update observed state. `request` records an addressed opportunity for the
  requested actor. `actorKind` is `human`, `bot` or `unknown` (default).
  Only known humans get profiles. Supply local aliases, never names or text.
- For a joint fit, add `"issue"` to `streams` and supply `issue` openings.
  Each `pull` needs either `"issue":"i1"` referencing an already open issue
  linked at creation, or `"external":true` for independent work. Only the
  latter is supplied to the simulator. Include actual issue close events.
  The pilot does not model subsequent ready-for-review transitions, repairs
  or new delegation; these can leave queues unmatched.
- Alternatively use `--file /tmp/week.sqlite --options /tmp/config.json`
  with a [replay export](city.md#replay-a-github-window). In the options put
  `"replay":{"town":0,"development":"...Z","split":"...Z"}` with full UTC
  dates. The first town is index 0. The database bounds become `start` and
  the exclusive `asOf`. Supply `replay.opened` keyed by baseline open PR IDs
  for missing creation dates. Optional `replay.humans` and `replay.bots`
  list known replay aliases. Others stay unknown. Replay v1 lacks dated
  closing links, so only review fitting is supported.

### Search settings and artifacts

Use `--options CONFIG.json` to override these defaults **before** fitting:

```json
{
  "seedPrefix":"repository", "population":10, "minimum":1,
  "rounds":8, "budget":16, "rosterBudget":8, "steps":3, "developmentSeeds":8, "holdoutSeeds":24,
  "tolerances":{"response":5,"participation":10,"staffing":1,"flow":4,"queue":4},
  "ci":false, "simulation":{}, "model":null, "proposals":2, "disclosure":5
}
```

`population` is the maximum fitted headcount (1–64). The starting roster
comes from the profile window; up to `rosterBudget` neighboring rosters per
round add or remove a slot or move one between personas. Roster changes are
scored on the same development seeds as playbook changes. `minimum` requires that many complete
openings and non-bot first responses per action and evaluation window.
Tolerances use percentage points for rates, items for flow and queues, and
distinct contributors for staffing. Staffing compares weekly contributors
overall and by action and persona. Weeks without full attribution omit the
affected staffing cells; this estimates active capacity, not real team size. `budget` is
the joint grid budget per structure per round; `steps` tunes output weights
when books compete. The first round fits starters. Set `ci` for simulated
CI and use `simulation` for `requiredReviewers`, `weeklyCoins`, `meetings`,
`buildMinutes` or `flakePercent`. The town starts at 09:00; choose matching
boundaries. Arrivals are offered on the next quarter-hour tick.

**GitHub Copilot proposals are optional.** Leave `model` null for offline
numerical fitting. To opt in, sign in with `gh auth login` on GitHub.com
or set `COPILOT_GITHUB_TOKEN` or `GH_TOKEN` with Copilot access. Set
`"model":"fusion"` or another available Copilot model ID in the options.
The Copilot SDK opens a fresh tool-free session for each uncached proposal.
Copilot usage may incur charges. Only aggregate profile statistics,
development gaps, synthetic bindings, the catalog and diagnostics are sent
with the instructions. Groups
below `disclosure` (minimum 2) are suppressed. Insufficient support skips
the call. Invalid proposals are recorded and rejected; provider failure
stops the fit.

Before fitting, Copilot can create two new personas per eligible cohort,
including in review-only studies. An actor needs at least five distinct
items across two active weeks. Each cohort needs at least `disclosure`
supported actors and a metric with at least two on each side of its mean.
Copilot selects the metric and names the personas; the fitter assigns actors
locally, freezes these labels and tunes their timings separately. Sparse
actors stay `unknown`. A small new group can be fitted locally without
being sent back to Copilot. See **Proposed assignments** for the split
or the reason no split was available.

Omit `--human` for JSON. In the printed report directory, `report.json`
contains the starting profile roster, fitted assignments, proposed books and
research weights. The **private** `profiles.json` maps input aliases to activity,
personas and initial slots, not to the fitted roster; delete it when
no longer needed. Keep the registry and input local. Rerunning the same
command resumes from matching trial and proposal files. Appending `through`
windows reuses the same development cache without requesting new proposals.
Add `--replay` to
recompute a completed run using cached LLM replies and check the report
without contacting the provider. No command activates work.

## Fit multiple playbooks together

Pass the books to `fit` together when a change to one rule affects another,
for example when coding and delegation compete for the same issue. Each
fitted rule contributes one objective. Playbook IDs must be distinct and
each fitted action may occur only once: the network scores
action preferences, not separate preferences for two versions of `code`.

```sh
node scripts/policy.mjs fit town.code town.delegate \
  --file /tmp/history.json --options /tmp/search.json > /tmp/joint.json
jq '{objectives, best: .development.books.trials[0], holdout}' /tmp/joint.json
jq '.playbooks[0]' /tmp/joint.json > /tmp/code.playbook.json
jq '.playbooks[1]' /tmp/joint.json > /tmp/delegate.playbook.json
```

Use the [same observation format](#map-observations-to-rules), combining all
required arrays in one history with a single split. For the example each
`issues` row needs **both** `pulls` and `delegations`. Supply observed
delegations, not inferred agent use. A minimal format example, much too small
to infer typical behavior:

```json
{
  "split": "2026-02-01T00:00:00Z", "asOf": "2026-03-01T00:00:00Z",
  "issues": [
    {"number": 1, "createdAt": "2026-01-02T00:00:00Z", "pulls": [{"createdAt": "2026-01-02T06:00:00Z"}], "delegations": []},
    {"number": 2, "createdAt": "2026-02-02T00:00:00Z", "pulls": [], "delegations": [{"createdAt": "2026-02-02T01:00:00Z"}]}
  ]
}
```

### Search and results

Omit `--options` for these defaults, or save a JSON object as `/tmp/search.json`:

```json
{ "seedPrefix": "fit", "budget": 256, "developmentSeeds": 8, "holdoutSeeds": 24 }
```

Fix the seed prefix, grid and budget **before** running. `budget` is 1–4096
joint settings **per search**; both seed counts are 2–256 per opportunity.
By default all books run together in ten-resident towns in place of the
corresponding stock actions. `--town` uses that town's assignments instead.
A distinct initial opportunity
(e.g. `draft` versus `standard`) needs its own panel: all rules still run,
but only rules targeting that panel contribute measurements there. Each
rule uses its own horizons and complete follow-up requirement.

GitHub does not record rejected offers. The neural search trains one
shared network on synthetic utility choices from three separate towns
per panel, then varies preferences and timings together. The standalone
search varies priorities and timings together **without** the network.
Calendar rules vary non-overlapping starts; calendar-only inputs skip the
neural search. The default coding/delegation grids cost 81 neural and 225
standalone configurations, each run on every development seed. Lower the
budget for a smoke run, not after looking at holdout results.

Each rule's error is the mean absolute difference between observed and
simulated response fractions across its horizons. Lower is closer.
Read `development.books` and, when present, `development.neural`,
`development.npc`, `development.hybrid` and `development.ensemble` separately:

- `size` is the feasible product size as a decimal string. `exhaustive: true`
  means a global optimum **on that finite development grid**. Otherwise the
  first declared combination and a seeded sample without replacement were
  scored; the winner is only best among those tried.
- `trials[0]` minimizes the largest rule error, then the next largest, and
  so on. `errors` names the rule by action; `loss` sorts those errors worst
  first. `frontier` indexes all nondominated trials, including ties.
- `holdout` gives later-history errors on fresh matched towns for the original
  books (`baseline`), exported `playbooks` (`books`) and `policy` with
  `neuralBooks` (`neural`). `paired` gives candidate minus baseline **rate**
  and its Monte Carlo standard error per horizon, not an improvement test.
  `simultaneous95Radius` bounds simulation uncertainty for all rates and
  errors under independent seed sampling, **not** uncertainty in the history.
  It can be very wide. See the [method review and assumptions](../../../spec/Policy.md#joint-history-calibration).

The exports retain the input IDs and order. Treat them as a set of inert
replacements, not extra assignments. A lower development error neither
guarantees a holdout gain nor qualifies a policy. Do not pick between
alternatives on the holdout and then report it as independent evidence.

### Compare one network per NPC

Add `--per-npc` (or `"perNpc": true` in the options file) to compare
**Per NPC**, **Town + NPC** and **Town + NPC + Shared** with the standalone
and shared-network fits:

```sh
node scripts/policy.mjs fit --town creative --file /tmp/history.json --per-npc > /tmp/npc-fit.json
node scripts/policy.mjs serve /tmp/npc-fit.json
```

Each NPC shares one selector across its playbooks. It learns from that
resident's synthetic training decisions with at least two eligible books,
not from the identities or choices of real contributors. One candidate per
book represents its best current offer. The selector adjusts the book's
score without changing the order of targets inside it.

**Town + NPC** trains one more selector on the pooled playbook choices of
all residents. It averages the town and resident adjustments equally before
rounding, so adding a network doesn't double its influence. Unlike **Shared
NN**, which scores individual offers, both selectors score playbooks.
Residents without local training choices use the town selector alone in
**Town + NPC** and utility in **Per NPC**.

**Town + NPC + Shared** adds the fitted **Shared NN** score for each
individual offer. Average the three adjustments before rounding. With no
local network the town and shared scores each get half the weight. With
only one eligible playbook, only **Shared NN** ranks its targets. If nobody
had competing books in training, the fitter skips all three extra searches.

The joint optimizer, not the network, tunes each rule's timing and priority
(or scheduled start). The selector searches and **Standalone** sample the
same fresh settings on the same development towns; each retains its own frontier.
`npcSelectors` records the training example count, alerts and model per
roster slot. For `holdout.npc`, replay `npcBooks` with `npcSelectors`.
For `holdout.hybrid`, replay `hybridBooks` with those same `npcSelectors`
and `townSelector: report.townSelector.model`. For `holdout.ensemble`, use
`ensembleBooks`, both selectors and `policy: report.policy`. Its shared
preferences are frozen from the **Shared NN** development winner.
`--apply` still installs only standalone books; the comparison archive uses the
`.per-npc.json` suffix and does not deploy a model.

### Apply a fit and retain trade-offs

`npm run fit -- HISTORY.json PLAYBOOK ...` is shorthand for `fit` with
`--apply .repotown/playbooks --human`. Use `--apply DIR` to stage the
standalone winners elsewhere, or pass a saved report without playbook
arguments to install it without running the search again:

```sh
node scripts/policy.mjs fit town.code town.delegate --file /tmp/history.json --apply /tmp/fitted
npm run fit -- /tmp/joint.json
```

The command writes one validated JSON playbook per ID. Starter IDs gain a
`fit.` prefix so their checkout tiles do not collide with built-ins.
Custom IDs stay unchanged. Use the fitted set **instead of**, not alongside,
the originals. Local edits to output files block replacement.

The printed frontier file (`DIR/.fit/town.code+town.delegate.json` in this
example) is a complete, viewable report, including the neural weights and
matching `neuralBooks` when present. Keep it private. `--frontier FILE.json`
selects another archive or saves one without applying. A saved report cannot
replace a different archive; run a new search to combine trade-offs.

On a new search with the same original books in the same order, town,
selector mode, split, development targets, `seedPrefix` and `developmentSeeds`,
each search rescores its own previous nondominated settings on the current development
towns, then ranks the union with the new sample. Overlaps run once. Only the
new sample counts against `budget`; retained settings may add work. Change
`searchSeed` in the options file (default: `seedPrefix`) to draw a different
sample without changing the towns or trained network. Repeating the same
sample is not new evidence. Plan repeats before viewing holdout results;
if those results guide another search, obtain fresh evaluation data.

### Visualize a fit

Save the JSON output of `fit`, then open it in the read-only NPC Study mode
page. Run `npm run build` first in a fresh checkout. No experiment or
registry is needed.

```sh
node scripts/policy.mjs serve /tmp/joint.json
```

Open the printed loopback URL. Select a rule to compare observed holdout
rates with the baseline, standalone and any fitted neural curves. The bars
show mean absolute error in percentage points, not response times.
Open **Fit results** to compare each rule and the worst error across models.
In **Development trade-offs**, switch searches and move the rank slider to
inspect settings and errors. For one rule the chart shows error by rank;
otherwise it plots the selected rule against the worst other rule. The
Pareto frontier uses all rules. **Best trial** returns to rank 1. Exploring
trials never recomputes the holdout. The page serves a snapshot without
model weights or playbook definitions; restart `serve` to load a new report.

## Register before collecting

First check `node scripts/experiments.mjs list` for prior [paired studies](playbooks.md#read-a-paired-study).
For a local pilot, run these commands from the checkout root:

```sh
node scripts/policy.mjs experiment template review-pilot > /tmp/review-pilot.json
# Inspect and edit the design now, not after looking at scores.
node scripts/policy.mjs experiment create /tmp/review-pilot.json
```

Copy the returned `experiment` hash into `ID`. `npm run --silent policy --`
is equivalent to `node scripts/policy.mjs`. Output is JSON by default
(`--json` is accepted). `--full` returns the report rather than its reference;
`--human` prints a card as Markdown. An invalid or explicitly failed result
exits nonzero. Read its JSON before deciding what to do next.

```sh
node scripts/policy.mjs dataset validate "$ID" --full
node scripts/policy.mjs dataset coverage "$ID" --full
node scripts/policy.mjs tune "$ID"
node scripts/policy.mjs cross-validate "$ID" --nested
node scripts/policy.mjs learning-curve "$ID"
node scripts/policy.mjs ablate "$ID"
node scripts/policy.mjs evaluate "$ID" --full
node scripts/policy.mjs qualify "$ID" --full
node scripts/policy.mjs model-card "$ID" --human
```

### Run an optimization campaign

Use `--campaign` instead of `--evolve` for continuous hyperparameter search.
For a single unattended run, review the generated design, then run:

```sh
node scripts/policy.mjs experiment template review-campaign --campaign > /tmp/review-campaign.json
node scripts/policy.mjs campaign /tmp/review-campaign.json
```

To **watch live**, register the JSON first with `experiment create`, start
`serve ID` as described [below](#watch-a-study-live), then run `campaign ID`
in another terminal. Use the same registry throughout. The dashboard tracks
the current probe, development runs and every step's leading settings,
goals and guardrail misses. `campaign ID --full`
includes all attempts. Repeating the command reuses sealed phases; an
interrupted, unsealed tuning phase restarts deterministically. The live files
are never inputs to selection.

`training.search: "spsa"` fixes one architecture. For each parameter to tune
(`learningRate`, `clip`, `decay`, `maximum`), supply a positive increasing
`[low, high]` in `training.grid`, not also in `training.base`. The remaining
settings are fixed. Set `training.configurations` to one plus three per
step (13 for four steps). Budget the shared utility reference and every
possible configuration times every training seed for each workload,
population and `seeds.evolution` development seed. Each distinct point trains
from scratch; repeated points reuse their measurements.

The first trial is the geometric midpoint. Because the simulator ranks
quantized decisions, its outcomes cannot be backpropagated directly.
[SPSA](https://doi.org/10.1109/9.119632) estimates a gradient from two
opposite seeded perturbations in normalized log space, using identical
training seeds and towns. [Adam](https://arxiv.org/abs/1412.6980) uses
bias-corrected moments to propose a bounded update, which is also evaluated.
Incomplete probe pairs skip the update, never imputing a missing outcome.
The descent loss penalizes ineligibility and guardrail misses and rewards
bounded worst and mean goal progress plus a smaller validation score term.
The final choice prioritizes eligible fits, then [goal attainment](#evolve-npc-preferences-against-simulated-goals),
not the last update or the lowest probe loss.

Failed selection stops before the independent test. Otherwise `campaign`
freezes one winner and runs the normal `qualify` chain exactly once, without
feeding any independent evidence back into optimization. `passed` and the
exit status reflect qualification, **not** loop completion. A completed pilot
returns a failed qualification by design. There is no automatic activation.

### Compare campaigns on a development panel

For an agent-guided hill climb, follow `.github/skills/campaign-climb/SKILL.md`
in the source checkout. Register one unused exploratory `--campaign` design
as a panel, then register distinct trial recipes with fresh seed prefixes.
`node scripts/policy.mjs climb PANEL_ID TRIAL1_ID TRIAL2_ID` runs each
campaign through `tune` only and scores its frozen checkpoint against utility
on the panel's `seeds.evolution`. Supply the full ordered trial list on
each call. Already sealed fits are reused; panel scores are recomputed.
Budget one reference plus one run per eligible trial for each panel seed,
workload and population per call. Keep the panel at registration only.

Change the architecture, base training settings or continuous search bounds,
not the objective, authority, thresholds or budgets. The panel may have more
development seeds than the trials. `history` reports each trial's own
validation result and costs, shared-panel improvements and rejections,
incumbent and consecutive misses. `winner` is null if nothing is eligible.
The winner is a development choice, not a deployment decision. Freeze it,
then run `campaign WINNER_ID` once. Never return a tested trial to the climb.

Start `node scripts/policy.mjs serve PANEL_ID` once to follow the active
campaign, then the latest one. **Campaign history** persists beside the
registry across page reloads and server restarts. Append trials in order;
do not drop, reorder or share a trial between panels. Pass `--reason TEXT`
to `climb` to record the newest proposal, including its parent or restart.
Expand an entry for settings, validation, costs and guardrail changes. Select
its link to pin the entire study, including every SPSA step. Return to `/`
on the panel server to follow new campaigns. Serving an individual trial
also shows its panel history. This observer data is not qualification evidence.

The template is **exploratory**. Expect qualification to fail even if the
scores look good. For confirmation generate a new template with a fresh seed
prefix, set `kind` to `confirmatory` and `prior` to the exploratory experiment
ID in the same registry. Keep its exact `hypothesis`. Specify the intended
`behavior`, `roles` and `cohort`; primary, secondary and guardrail measures;
comparisons, expected paired standard deviations, minimum improvements,
allowed regressions, architecture grid, budgets, workloads, populations,
horizons in hours, independent seed lists, invariants and thresholds.

`samplePlan` estimates the fixed number of **independent simulation seeds**
from the effect, expected variation, power and family-wise error budget. It
also checks the resolution of the paired test. The template's three seeds
are a pilot, not adequate confirmation. Increase `seeds.simulation` and
`simulation.budget` **before** registration. The budget includes all paired
arms and authority levels, candidate replay, independent stresses, shadow,
monitoring, mining, forks, challenge rounds and a rollback drill. Do not
add seeds until a comparison passes.

### Contribute policy definitions

`experiment catalog` lists the resolved [built-ins](../../../scripts/policy/catalog.contributes.json).
Use a local version 1 JSON catalog to change just one part of a study:

```json
{
  "version": 1,
  "contributes": [
    { "id": "small-team", "point": "policy.workloads", "extends": "manual",
      "workload": { "reviewers": 2, "coins": 48 } },
    { "id": "narrow", "point": "policy.architectures", "architecture": { "hidden": [8, 4] } },
    { "id": "faster", "point": "policy.objectives", "extends": "first-review",
      "objective": { "minimum": 1 } },
    { "id": "gentle", "point": "policy.ladders", "ladder": { "levels": [0, 0.05, 0.2] } }
  ]
}
```

Save this as `catalog.json`. In a fresh template, set `workloads` to
`["small-team"]`, `architectures` to `["narrow"]`, `primary` to
`["faster"]` and `authority` to `"gentle"`. Leave other fields unchanged.

```sh
node scripts/policy.mjs experiment catalog --catalog catalog.json
node scripts/policy.mjs experiment create study.json --catalog catalog.json
```

| Point | Payload | Reference in the experiment |
|---|---|---|
| `policy.workloads` | `workload` with synthetic town settings | `workloads[]`; `conditions[id]` overlays these settings |
| `policy.cohorts` | `cohort` with deployment filters | `cohort` |
| `policy.architectures` | `architecture.hidden` widths | `architectures[]` |
| `policy.objectives` | `objective` with metric, direction, minimum and expectedSD | `primary[]` |
| `policy.guardrails` | `guardrail` with metric, direction and margin | `guardrails[]` |
| `policy.ladders` | `ladder.levels` starting at zero | `authority` |
| `policy.alerts` | `alert` with sample, persistence, smoothing and shift thresholds | `thresholds.drift` |

Alternatively put the `contributes` array directly in the experiment, not
both places. IDs are unique across all points and built-ins. `extends` may
refer forward to another entry at the same point. Child fields replace
parent fields, including whole arrays. Missing references, cycles, unsupported
fields and invalid bounds fail registration. Definitions cannot replace
the engine's invariants, required comparisons or decision rules.

Registration freezes the selected definitions and their digest. Reproduction
uses that snapshot, not the original file. To check a **changed external
file**, explicitly run `audit ID --catalog catalog.json`; the runner does
not watch local files. These are study definitions, not viewer extensions.

## Evidence and commands

### Watch a study live

After registering a design, start study mode in the source checkout (after
`npm run build`) and open the printed loopback URL. Run the study in a
separate terminal with the same experiment ID and registry:

```sh
node scripts/policy.mjs serve "$ID" [--port PORT]
node scripts/policy.mjs qualify "$ID"
```

Add `--registry DIR` to both commands for a non-default registry. Agents
should follow the [study mode checklist](neural-npc-evolution.md#run-a-study-in-study-mode). The
dashboard is read only: it has no game controls, editors or write routes and
cannot start, modify, qualify or activate an experiment. It shows:

- a plain-language result and next-steps summary explaining completion status,
  why exploratory pilots cannot qualify directly, which speed or safety gates
  passed or missed, and copyable CLI follow-up commands;
- the evidence pipeline, from registration to qualification, as sealed phases arrive,
  with concept tooltips across every phase, control, policy arm, workload and metric;
- live fitting and the sealed epoch history. Scrub the loss curves to inspect
  gradient norms, clipping and the first in-cohort validation decision with
  alternatives. The replay shows up to four leading offers plus the recorded
  choice, with quantized adjustments. It never changes the checkpoint;
- for evolutionary studies, the leading genome, goals met and guardrail
  misses per generation, averaged over initializations on development towns;
- the RepoTown city of the town currently being simulated (or its final
  snapshot once all runs finish), with camera/layer toolbar buttons hidden,
  plus its arm, seed, workload and simulated hour. Snapshots come from the
  simulator and never feed back into it;
- matched-arm progress. Every arm runs a seed before the next seed starts;
- the primary metric's running candidate-minus-utility difference over
  matched towns, with a provisional normal-approximation band, and each
  town's paired difference. These are not seed-block intervals or gates;
- once sealed, the registered seed-block bootstrap comparisons, guardrails
  and held-out prediction scores.

### Phase reference

Supply the experiment ID after each command. Research commands run missing
prerequisites and reuse sealed results. A failed study may still produce
diagnostics; later successes cannot undo a mandatory failure.

| Phase | Command | Versioned evidence |
|---|---|---|
| V0 | `experiment create FILE` | Registered design, engine and sample plan |
| V1 | `dataset acquire` | Raw, grouped decision cuts and later settlements |
| V2 | `dataset validate` | Errors, unusual conditions and missingness |
| V3 | `dataset analyze` | Training distributions, conditional summaries, Pearson and rank correlations |
| V4 | `dataset split`, `dataset coverage` | Frozen membership, training marginals and joint gaps |
| V5 | `baselines` | Utility, random, contextual, linear, tiny and optional production scorecards |
| V6 | `train` | First valid checkpoint, failed attempts and epoch history |
| V7 | `tune` | All trials, costs, initialization variability and frozen winner |
| V8 | `evaluate` | Independent score, baselines and identity generalization |
| V9 | `simulate`, `counterfactual` | Paired trajectories, trade-offs and one-decision fork |
| V10 | `stress-test` | Independent stress cases, recovery, worst values and sensitivity |
| V11 | `benchmark`, `qualify` | CPU/WebGPU comparison, recorded arbitration replay and gate decision |
| V12 | `shadow` | Incumbent-only decisions, hypothetical rankings and overhead |
| V13 | `activate ID --authority 0.1` | Paired evidence for the next registered level only |
| V14 | `deploy`, `drift` | Next synthetic deployment window or remaining monitoring scorecard |
| V15 | `mine`, `retrain` | Matched mining comparison and a separate candidate experiment |
| V16 | `challenge` | Independent paired comparison against the serving revision |
| V17 | `incident`, `quarantine` | Rollback drill or operator stop, with resulting authority |
| V18 | `deprecate`, `retire` | Reason, affected revision and reserved holdout |
| V19 | `audit` | Current and registered environments, expired gates and optional replacement |
| V20 | `synthesize` | Exploratory hypotheses and mining targets from pinned histories |

### Traces and partitions

The board applies role, skills, open claims, willingness, attention, CI,
session limits and available payroll first. A decision groups every eligible
alternative, including competing uses of one seat. The neural model can
only add a bounded, quantized preference (1/1024 point ticks, at most eight
points) before exact utility ordering and the original tie-breakers. Only a
random logging arm or a counterfactual intervention can force an eligible index.
The study hook is unavailable in JSON, previews, live games and replicas.

The feature schema fixes column order, ranges, groups and nullable fields.
Only `null` represents a missing value. Names, repository and scenario IDs,
timestamps of later events, private defects and eventual outcomes are not
inputs. The observation hash precedes selection and settlement. `selected`
indexes `offers`; `reference` is logging utility, **not** the unobserved
reward of a rejected offer. Only an executed claim can have an outcome.
`null` means unresolved. Deterministic logs do not provide exploration support
for inverse-propensity estimates. `logging: "random"` records actual choice
probabilities; `loggedValue` also requires complete settlements.

The validator reconciles decision and settlement counts against the engine's
claim, completion and cancellation events for every run. Feature warnings,
exploratory analysis and coverage use the preregistered training groups. Rare roles, constant
features, outliers, correlated observations and unfinished work are reported,
not silently deleted. Changing an observation, attribution, schema, seed or
partition is different: invalid data cannot pass. Compare a prior dataset
with `validateDataset(data, manifest, reference)` to flag distribution changes.

Default split: 60/20/20 by groups, not offers. Shared seed, declared group,
ancestry or initial state joins trajectories transitively. Targeted or
reweighted groups stay in training. Ordinary development runs never include
the stress suite. Training alone determines imputations, centers and scales.
`dataset acquire ID --full` exports only training runs until explicit
`retire`. Never inspect sealed raw objects to tune a model. If test results
influence development, retire the study and use fresh independent data and
scenarios. A new revision cannot reuse the old qualification.

`dataset validate|analyze|coverage|split --file DATA.json` inspects an
external dataset without registering it as evidence. Pass `--options FILE`
to `split` with `method`, `seed`, `fractions` and, as applicable, `folds` or
`holdout`. Methods are `random`, `chronological`, `kfold`, `forward`,
`family`, `personality` and `population` (inclusive `[min,max]`). Family
holdouts name a workload or personality. A holdout that leaves no eligible
groups fails. The experiment's primary split is random or chronological;
`cross-validate [--nested]` uses only the development groups. Nested refitting
freezes the training duration before scoring an outer fold. Chronological
validation uses expanding training prefixes at **both** levels. Each fold
lists training, held-out and excluded runs: later training-only groups cannot
enter an earlier prefix. Insufficient inner history or no common finalist
across every inner fold and training seed at the final halving budget gives
an inconclusive score, not a promotion for an eliminated trial.

### Fit and interpretation

Set `architectures` to hidden-width arrays. `training.base` and
`training.grid` accept `optimizer`, `learningRate`, `batchSize`, `decay`, `clip`,
`normalization` (`standard`, `robust`, `none`), `loss`, `authority`,
`maximum`, `epochs`, `patience`, `personality` and `omit` (feature groups).
Training restores the lowest validation-loss checkpoint. `grid`, seeded
`random` and successive `halving` search use validation scores across seeds,
not the last epoch or the independent test.

Templates use `sarah` (recursive gradient descent). Each epoch starts with
the full weighted training gradient. Each remaining step adds the difference
of gradients on the same shuffled mini-batch at the current and previous
weights. Only the update is clipped. `sgd` uses a fresh mini-batch gradient
each step. Compare `cost.gradientExamples` as well as `cost.steps`: a
recursive update evaluates its batch twice.

#### Evolve NPC preferences against simulated goals

```sh
node scripts/policy.mjs experiment template npc-goals --evolve > /tmp/npc-goals.json
node scripts/policy.mjs experiment create /tmp/npc-goals.json
# Use the returned experiment ID in study mode.
node scripts/policy.mjs tune "$ID" --full
```

`training.search: "evolution"` starts with a neutral profile and a seeded
sample of the declared grid. Set `training.evolution.population` to at least
two and `training.configurations` to a larger multiple of that size.
`training.evolution.preferences` maps action names to distinct integer
levels from -4 to 4, including zero. A level adds one quarter of its value
to the neural output before the bounded tanh. It never changes eligibility,
payroll, the cohort or the authority limit. Each child changes one action
level or the neural grid entry of a leading genome. Every new genome fits
from scratch on the same initialization seeds. No genome is evaluated twice.

`seeds.evolution` is reserved separately. Each fit runs all combinations
of those seeds, workloads and populations against a shared utility reference.
Budget one reference plus one run per configuration and initialization per
combination. Missing metrics, absent cohort alternatives, divergence or
runtime violations invalidate that fit. All initializations must finish.
Among stable configurations, prefer fewer guardrail misses, then more primary
goals met, then better worst and mean progress relative to the registered
minimum improvements. Validation prediction breaks ties. The same goal
ordering selects the representative initialization. A guardrail regression
in either the pooled winner or its selected fit fails tuning. Prediction
thresholds still apply. Cross-validation diagnoses the underlying neural
grid only; it does not reuse development towns to estimate generalization.
The independent test, paired simulation and deployment gates stay separate.

`choice` learns a recorded selection, `pairwise` compares the selected offer
to others, `mse` fits known reference utilities and `outcome` fits negative
log-duration on completed selected claims only. Select by `agreement`
(top-1 with alternatives), `ndcg` (needs reference utilities) or `mae`
(negative hours, so larger is better; set nonpositive score thresholds).
Reports also separate action classification, exact decision agreement,
ranking quality and errors by available follow-up horizon. Use `calibration`
only for explicitly labeled binary probabilities, never raw residuals.

`learning-curve` samples increasing prefixes of shuffled **whole runs** for
each training seed and compares linear, tiny and declared capacities. Repeated
fractions can map to the same number of runs; a marginal gain then has no
denominator. Inspect diagnostics as hypotheses, not automatic schema changes.
`ablate` refits without each feature group and reports permutation importance,
local sensitivity and partial dependence. Correlated inputs can substitute
for each other. Importance is predictive, not causal.

### Compare towns, not individual decisions

The paired study runs the same schedules, populations, eligibility rules and
ordered seeds in all arms. `production` may reference a previously qualified
experiment; include `"production"` in both `baselines` and `comparisons`.
The default primary measure, `cappedHours`, counts unreviewed initial pulls
at the horizon. `reviewHours` excludes them. Check `unreviewed`, `outstanding`,
`unresolved`, `ciUnresolved`, pending defects and exposure alongside rates.
Zero exposure is not a zero escape rate. Inspect both cumulative `scores` and
nonoverlapping `interval` results after `warmup`; later observations do not
by themselves prove steady state.

Each paired comparison collapses repeated workload/population cells into
one difference per seed. Results include means, medians, absolute and
relative changes, variance, standardized effect when defined, a seeded
1,000-resample block bootstrap interval and a paired sign-flip test (exact
through 16 seeds, otherwise 4,096 seeded draws). Differences are candidate
minus comparator. The direction-adjusted confidence bound must meet each
primary `minimum` and the Holm-adjusted primary tests must pass. At least
one objective must be about more than output volume. Guardrails must be
non-inferior within declared `margin`s; equivalence requires both bounds.
Missing paired observations, insufficient blocks and invariant violations
fail the gate. The Pareto frontier describes trade-offs, not authority.

`counterfactual` reconstructs a decision from a separate seed and its exact
observation/adjustment prefix, then changes one eligible choice. It prefers
a model disagreement and labels a forced alternative when the model agrees.
The shared external schedule and event-keyed draws leave later claims and
resource contention free to diverge. Immediate settlements and later town
differences describe **simulator** effects, not effects in real organizations.

The stress suite covers empty, solo and large towns, outages, bursts,
turnover, exhausted funds, severe debt, limited reviewers, saturated agents,
unusual skills, playbooks, interventions, repositories, long runs and combined
stress. Each case reports actual cohort exposure. Empty towns have none;
a suite with no exposed decisions cannot pass. Include applicable stress
families in an explicit `cohort.towns` allowlist.

Numerical checks compare float64 CPU to WebGPU float32 (and float16
when supported), using mined, randomized, extreme, missing, tied and boundary
inputs at batches 1, 16 and 128. A float32 output within the declared
`absoluteError` of a rounding boundary is recomputed in float64. Only the GPU
value decides this, so if every error stays within that bound, the applied
ticks, rankings and arbitration match the CPU exactly. `raw` reports
disagreement before fallback. The gates apply after it: **zero final
arbitration disagreements**, at most `fallbackRate` fallbacks on mined inputs,
and `absoluteError` below half a quantum. `bySource` distinguishes changes on
mined decisions from constructed numerical probes. Inspect `adapter`,
`softwareAdapter`, `half` and per-batch `precision`. A software adapter is
not evidence for physical hardware, and an unavailable precision is untested.
Replay consumes recorded adjustments rather than performing floating-point
inference again.

## Control deployment

Only a confirmatory revision that passed every mandatory gate can become
`Qualified`. `shadow` is an explicit next step: the incumbent alone chooses,
and town state and outcomes must match without extra simulation randomness.
Timings, process memory samples and estimated serialized working bytes
measure overhead, not benefit. Process memory includes the town and runner;
it is not an allocation count for just the network.
`activate` must explicitly request the next level in `authority` (default
0, .1, .25, .5, 1); each nonzero level must meet the declared town criteria.
One means the full **bounded residual**, not control over eligibility.
Restrict `cohort` by `roles`, `personalities`, `owners` (or `slot-0`, etc.),
`repositories` (`home`, `neighbor-1`, etc.) and `towns` (town name or family).
This runner activates only on the registered synthetic towns.

`deploy` consumes one monitoring seed. `drift` completes the remaining fixed
windows at this authority. Compare features, adjustments, actions, rankings,
personality/action patterns and actual settlements against the candidate's
paired town runs at the **same cohort and authority**. Predictions over
historical logs and shadow rankings never supply outcome references.
Numeric bins use right-closed reference deciles, open tails and
a separate missing bin. Defaults: 0.5 pseudo-count per bin, 20 observations,
Jensen-Shannon divergence above .1 bits, PSI above .25 or KS above .2 for two
successive windows. Reports also include Wasserstein distance, mean, quantile
and frequency shifts. Intervention-associated preference shifts are labeled
separately. Drift prompts investigation; it is not evidence of harm.

### Mine and retrain

`mine ID --full` matches uniform and targeted runs on seeds, workload
families and populations. It uses training gaps and disagreements to choose
targets. A separate counterfactual fork diagnoses one valuable decision,
not extra training labels. Compare each arm with the original checkpoint,
the baselines and each other on the same **validation groups**. Inspect
the paired intervals, reasons for missing or uncertain differences and
cohort exposure: alternatives, unchosen offers and completed, cancelled or
unresolved selections. Unchosen offers have no observed reward.

The higher mean group score selects the plan; ties favor uniform. Missing
arm scores or invariant violations block selection. This is a development
choice, not evidence of superiority. `retrain ID` links a new child to the
frozen plan, generates fresh seeds and stops after selection. Mined runs
are training-only (weight 0.5 targeted, 1 uniform), not propensity estimates.
Mining forks preserve the original logging choices up to the fork and
apply the cohort filters to the candidate's proposal.
The child inherits no test evidence, qualification or authority.

### Replace or withdraw a revision

`serving` reports the registry's current synthetic policy, authority and
eligible fallback. Utility has zero residual authority. A challenger must
independently qualify and cover the same cohort. With a serving incumbent:

```sh
node scripts/policy.mjs challenge "$CHALLENGER" --full
# Only after a win and a separate decision to proceed:
node scripts/policy.mjs shadow "$CHALLENGER"
node scripts/policy.mjs activate "$CHALLENGER" --authority 0.1
node scripts/policy.mjs serving
```

Use the **first nonzero level in that design**, not necessarily 0.1.
`challenge` compares it with the incumbent at its actual serving level.
`seeds.challenge` is a prefix for `simulation.challengeRounds` fresh blocks
(default two), each the size of `seeds.simulation`. A win is evidence only.
Changing the incumbent or its authority requires another block. A loss,
missing observations or an exhausted budget cannot displace the incumbent.
Activation deprecates the prior champion and preserves its approved level
as the only potential fallback.

**`incident ID` deliberately stops the serving revision.** It injects an
inference failure in the registered cohort, checks the decision prefix and
replays the applied adjustments. Inspect `trigger`, `lastSafe`, `replay`,
`resulting` and `resultingAuthority`. Hard runtime faults also quarantine
the policy. If the previous revision is incompatible, retired, quarantined
or itself fails, utility takes over. An operator can `quarantine ID`,
`deprecate ID` or `retire ID` with `--reason TEXT`. A serving revision,
including a restored fallback, cannot be retired. Retirement never releases
registered seeds or makes an exposed holdout independent again.

`simulation.auditEvery` sets the cadence in monitoring windows (default
one). Even a batch `drift` stops for each due audit and the final window.
`audit ID` compares engine, feature schema, Node and selected definitions.
Stale evidence moves an eligible revision to `Requalify` and removes its
authority. Register a new study with fresh seeds. `audit OLD --replacement NEW`
can link a separately qualified revision for the same hypothesis and cohort;
it cannot clear the old expiry or activate the new model.

`synthesize ID` appends a registry-wide **exploratory** comparison to `ID`.
It pins each source's history, includes failed gates and missing results,
and proposes questions and coverage targets. It neither pools unlike designs
nor supplies fresh evidence. Register any follow-up hypothesis at V0.

## Inspect a study

Use one trusted, local `--registry DIR` (default `.policy/`, ignored by Git).
Its `objects/<sha256>.json` files hold immutable data, reports, cards and
timings. `experiments/<id>/` contains an append-only hash-linked history;
the ID hashes the design and the engine/source, Git and Node revision.
Publication never replaces a differing record. This is an integrity check,
not access control against a user who can rewrite the entire directory.

Use `experiment list`, `diagnostics ID`, `dataset-card ID`, `model-card ID`
and `compare ID OTHER_ID`. `compare` is descriptive, not a new paired test.
`experiment reproduce ID` checks source, schema and Node identity and reruns
the scientific operations against artifact hashes without rewriting the
study. It uses the recorded incumbents, fallbacks and synthesis sources,
not today's serving policy. Operator decisions and audits are not replayed.
`diagnostics ID --full` includes the separate `timing` objects for inference
latency, process memory and per-epoch throughput. These measurements are not
expected to be bit-reproducible. Keep failed studies too.

`dashboard ID` exports a bounded JSON snapshot, not model weights or raw
traces. Supply that object as `report` to an existing viewer:

```js
await viewer.ui.loadPolicyReport(report);
const read = query => RepoTown.query(viewer.debugId, query);
await read({ what: "policyReport" });
await read({ what: "policyReport", ref: "model" });
await read({ what: "dashboardSnapshot", ref: "policy.lab:learning" });
```

Open **Dashboards** and choose **Policy qualification**, **Policy data** or
**Policy learning** (`policy.lab:evidence`, `policy.lab:dataset`,
`policy.lab:learning`). In **Policy data**, enter a feature such as `ageHours`.
The [worker](contributes.md#dashboards-and-metrics) supplies numerical rows
and chart coordinates. Clover can inspect these snapshots and the available
`dataset`, `model`, `qualification` and `history` references. They are
read-only: importing a report cannot train or activate anything.
