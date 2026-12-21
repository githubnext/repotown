### Related work runs along the streets, and releases sail between repositories {#world-links}

#### Notes

illustrative

#### Summary

RepoTown shows how work connects: Layers draw closing PRs, blockers, parent issues, mentions and run or agent targets as wires along the streets, the river carries dependency boats and Shipyard releases, and each repository becomes an island that boats sail between.

#### Keywords

related work, Layers, city layers, closing pull request, closes, blocked by, blocks, sub-issue, parent issue, mentions, feature stack, stacked PR, runs and agents, streets, walking routes, patrol, river, cargo boat, dependency, outdated, Dependabot alert, Shipyard, release, deployment airport, flows, extension, repository islands, repository map, world recipe URL, upstream, minimap, districts

#### Captions

- When one issue is waiting on another, how would I even notice that in a town?
- Turn on a layer. The blocker gets a wire running along the roads to the work it holds up, and sub-issues wire up to their parent.
- And pull requests that close issues?
- They get their own layer. Pick any building and its wires stay bright while the rest dim, so you can trace one chain without the noise.
- What about the code you depend on?
- That arrives by water. Dependencies are cargo boats on the river, releases leave from the Shipyard, and each repository is an island, so a release can sail across to the towns that use it.

#### Reading


[
  {"type":"text","text":"One live RepoTown with three synthetic variants. Every value is simulated."},
  {"type":"table","caption":"Variants","columns":["Variant","Town","What connects"],"rows":[
    ["Related work","demo/offline-mode","Epic #10 with sub-issues #11 and #12; #12 blocked by #13; PRs #21 and #22 close issues; #14 mentions #21; feature stack #23–#25 where #25 waits on #24; a CI run and a triage agent with targets. Slide toggles switch the built-in Layers: Closing PRs (3 wires), Blockers (2), Parent issues (2), Mentions (1), Runs and agents (2)."],
    ["Streets & river","demo/harbor","Two residents patrol fixed routes; healthy, outdated and alert dependency boats; Shipyard docks for a release and a prerelease; two deployment airports; an extension from the URL config adds layers that draw the deploy and publish flows."],
    ["Islands","demo/harbor on the repository map","The slide adds a simulated neighbour island that depends on demo/harbor; a boat carries release v2.3.0 to it. Keys: G map, E or Q next or previous island, Escape back to town."]
  ]},
  {"type":"text","text":"Use a world recipe to preload up to eight generated islands per map. This custom harbour uses the map to add a neighbour instead. Related work supports closes, blocks, parent and mentions, but not duplicate-of."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/related.js
code: src/engine/render/layers.js
code: src/engine/ui/layers.js
code: src/engine/islands.js
code: public/random-world.js
code: src/engine/mount.js
code: public/engine/modules/ui/hud.json
docs: skills/repotown/references/city.md
docs: skills/repotown/references/contributes.md

#### Rank

total: 78.8
scores: thesis 2, arc 2, focus 2, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: d8a4e2cc5677
rubric: 1
ranked: 2026-12-18
why: Selected wires and boats distinguish local and cross-repo links, but the last frame only tees up a crossing.
fix: Use semantic zoom from one blocker to a cross-island release delivery. Title: Trace a blocker by road and a release by river.

