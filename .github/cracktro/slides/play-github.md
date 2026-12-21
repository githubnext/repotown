### A repository becomes a town you can explore, select and inspect {#play-github}

#### Notes

illustrative

#### Summary

RepoTown maps each GitHub object to a place in a town, so players explore the map, select an item to centre it and inspect it for details.

#### Keywords

isometric city, camera controls, pan, zoom, rotate, keyboard shortcuts, Town Hall, zoned plot, construction, resident, details dialog, building list

#### Captions

- So where does someone start when they open their repository as a town?
- With the map itself. The repository is the plaza and Town Hall, open issues are plots marked out for future work, and pull requests are buildings going up.
- And the people who work on it?
- They walk around as residents, heading to whatever they're touching. You drag and scroll to look around, click something to centre on it, and click again to read its details.

#### Reading


[
  {"type":"text","text":"A small synthetic town with three issues, two pull requests, one CI run and two residents. Each card selects and centres its item; Inspect opens the item's details."},
  {"type":"table","caption":"GitHub concept to town object","columns":["GitHub","Town"],"rows":[["Repository and default branch","Town Hall (icon shows default-branch CI)"],["Issue","Zoned plot"],["Pull request","Construction scaled by lines changed"],["Person","Resident who walks to their work"],["Actions run","Factory"],["Deployment","Airport"],["Release","Cargo boat"],["Agentic workflow","Farm or agent factory"]]},
  {"type":"table","caption":"How to play","columns":["Action","Controls"],"rows":[["Explore","Drag or arrow keys to pan; scroll or + and - to zoom; R and Shift+R to rotate; 0 fits the town"],["Select","Click an item to centre it; [ and ] step through buildings; Esc clears"],["Inspect","Click the centred item again, or press Enter"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/ui/shortcuts.json
code: src/engine/view.js
docs: skills/repotown/references/city.md
docs: README.md

#### Rank

total: 74.2
scores: thesis 3, arc 2, focus 1, encoding 3, evidence 2, voice 2, memorability 2
fingerprint: dd4dded5a33b
rubric: 1
ranked: 2026-12-18
why: The full legend and shortcut list compete with the first click.
fix: Highlight one issue plot before showing the legend. Title: Click an empty plot to see what needs building.

