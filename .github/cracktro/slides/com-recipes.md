### Split 250 developers across 20 repositories {#com-recipes}

#### Notes

illustrative

#### Summary

Explore 250 developers and 50 Waypoint PMs on three maps of eight, eight and four islands. Only the active repository runs. Its live playbook census sits beside the starting totals for the whole recipe. Switch to Review rush to see a separate synthetic profile with ten open pull requests and three reviewers per repository. Neither demo reads GitHub.

#### Keywords

town recipes, random town, seed 42, repository islands, playbook census, Copilot delegation, affinity, experience, workload, Review rush, reviewers, scan-town, synthetic communities

#### Captions

- Where do 250 developers fit?
- Across 20 repositories, alongside 50 Waypoint PMs. On the first island, three PMs place backlog issues before the 13 developers start coding.
- Ten delegate to Copilot, three code manually and all 13 review. Are we counting people twice?
- Yes. One person can hold several playbooks. Try the last map, then switch to Review rush.
- Now I see just three reviewers for ten pull requests. Did that come from a real team?
- No, both recipes are synthetic. A separate tool can estimate a recipe from GitHub activity, but posting more pull requests doesn’t prove someone’s skill.

#### Reading

[
  {"type":"text","text":"Seed 42 splits 250 developers across 20 repositories. Each team of up to six developers gets a Waypoint PM. The first ten repositories get 13 developers and three PMs each; the rest get 12 developers and two PMs each. PMs place backlog issues before coding starts, with two issues per developer. Choose Repos 1–8, 9–16 or 17–20. Click or Tab into the town. Q and E switch islands, G opens the map and Shift+Esc returns to the selected map choice."},
  {"type":"table","caption":"Starting assignments in the first repository and across the full recipe","columns":["Roster & roles","Repo 1","All 20 repos"],"rows":[["Developers","13","250"],["Waypoint PMs","3","50"],["Delegate to Copilot","10","188"],["Experienced delegates","5","94"],["Code manually","3","62"],["Review","13","250"]]},
  {"type":"text","text":"The generator rounds 75% of developers to 188 delegates and marks half of them experienced. The active column reads current assignments, not current tasks. Review overlaps with both Delegate and Code."},
  {"type":"text","text":"Review rush starts two repositories with eight developers and two Waypoint PMs each. Each gets four issues, ten open pull requests and three reviewers. Population and workload change too, so this is not a controlled test of reviewer count."},
  {"type":"text","text":"Outside the demo, an authenticated, read-only scan pools recent GitHub activity and exports numbers, not identities. Copilot’s share of pull requests estimates delegation. The share of human pull request authors who submitted more than once estimates experience. Neither proxy validates the simulation."}
]

#### Evidence

verified: 3b008ec48f019377230ba559a3e97340ac3dcc0a 2026-12-13
code: public/random-world.js
code: public/play.js
code: src/engine/random-recipe.js
code: recipes/
code: scripts/scan-town.mjs
docs: skills/repotown/references/city.md

#### Rank

total: 83.3
scores: thesis 2, arc 2, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: 79e0193dff66
rubric: 1
ranked: 2026-12-18
why: The authored 3/3 step contrasts a new profile after browsing repositories, but the 250-developer headline persists into the separate Review rush profile.
fix: Use a focus-and-context map with a profile-specific title and callout for the first review claim. Title: Pick an island and watch its repository come to life.

