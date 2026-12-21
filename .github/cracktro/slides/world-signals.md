### Every signal has a shape, so the town reads without colour or motion {#world-signals}

#### Notes

illustrative

#### Summary

RepoTown shows the state of a repository at a glance: an Octicon state badge floats over every building, and shapes add meaning on top of colour: cranes on open pull requests, a tape band on ones awaiting approval, a cross on a merge conflict, cracks and dark windows on low-health merges, rubble for closed pull requests, factory smoke for running workflows, a sinking boat and oil slick for dependency alerts, barriers for code scanning alerts, and the Advisor ticker in words. The in-game Legend explains each, and the same signals survive four themes and motion off.

#### Keywords

legend, state badge, Octicons, CI badge, Town Hall, crane, barrier tape, awaiting approval, merge conflict, health bar, cracks, rubble, smoke, Actions run, Dependabot alert, oil slick, outdated dependency, code scanning, Advisor ticker, theme, night, daylight, dimmed, high contrast, reduced motion, view.motion, sound, accessibility, non-colour encoding

#### Captions

- How do I know what's going on without clicking every building?
- Look up. Every building carries a GitHub state badge: a check, a cross, a spinning sync, a slashed circle, an hourglass. They're the same icons you know from GitHub.
- And if I can't tell red from green?
- The badge shape still says it, and the building adds its own: a crane while a pull request is open, a tape band until someone approves, a cross over a conflicting floor, cracks and dark windows on a shoddy merge, rubble when it's closed.
- What about motion, if animation bothers me?
- Turn it off. Smoke freezes into two puffs, pulses hold steady and the Advisor keeps the newest event. Every badge and shape stays, in any of the four themes.

#### Reading


[
  {"type":"text","text":"One synthetic town, demo/signals, on a paused clock, with the in-game Legend opened. Cards select an example of each signal. Variants reload the same town with theme night, daylight, dimmed or contrast, and with view.motion false."},
  {"type":"table","caption":"Signals and their non-colour encodings","columns":["Signal","Example","Badge","In town","Without colour or motion"],"rows":[
    ["CI badge","Town Hall","check-circle, sync, clock, x-circle","Octicon over the Hall for the default branch","each state is its own icon"],
    ["Running workflow","CI run","sync","smoke from the factory stack","motion off: two still puffs"],
    ["Failed run","Lint run","x-circle","stack glows in the failure colour","cross badge"],
    ["Open PR","Faster startup","git-pull-request","crane over the construction","crane and beams are shapes"],
    ["Awaiting approval","Add a dark theme","circle-slash","tape band around the base","slashed circle and band"],
    ["Merge conflict","Search results page floor","x-circle","a cross over the floor's walls","X shape and cross badge"],
    ["Low health","Quick cache hack (health 28)","git-merge + health bar","walls crack, windows go dark below 50","bar length and cracks"],
    ["Closed PR","Abandoned redesign","git-pull-request-closed","rubble beside the lot","rubble shape"],
    ["Dependency alert","tiny-parser (critical)","zap","boat sinks and leaks oil","sinking shape, oil pool"],
    ["Outdated dependency","left-pad","hourglass","docked boat","hourglass icon"],
    ["Code scanning alert","Reflected XSS","shield","barriers and beacons","shield icon"],
    ["Advisor ticker","HUD","text","latest town events in words","motion off: holds the newest event"]
  ]},
  {"type":"text","text":"All states are simulated. Sound cues exist for town events but the deck mutes them."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/catalog.js
code: src/engine/render/atlas.js
code: src/engine/render/buildings.js
code: src/engine/model.js
code: src/engine/view.js
code: src/engine/ui/hud.json
code: src/engine/ui/render.js
code: src/engine/sound.js
code: public/examples/index.js
code: public/play.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/design.md

#### Rank

total: 77.3
scores: thesis 3, arc 2, focus 2, encoding 3, evidence 1, voice 3, memorability 2
fingerprint: 72014849d02f
rubric: 1
ranked: 2026-12-18
why: Tape plus a badge is convincing, but the final frame doesn't establish equivalent cues in all four themes.
fix: Use matched small multiples for the same approval tape and workflow smoke in color, grayscale and motion off. Title: Spot the approval hold with color and motion off.

