### Change the skin, not the signal {#ext-themes}

#### Notes

illustrative

#### Summary

In the simulated demo/lantern-lane town, pull request #5 already has failing checks and a pending review. One extension reports that existing failure as a town alert; it does not change the check or the pull request. Four cards show that alert recorded in the live town with the same camera, in Night shift, Daylight, Dark dimmed and High contrast: the ink changes and the words stay the same. The authored beats land on Daylight, the first switch.

The manifest names the semantic tone `fail`, not a colour; RepoTown chooses the ink for whichever skin the player picks. Under each crop, a bar in that skin's fail ink shows the swatch's contrast against the skin's background, with a line at 4.5:1, the minimum RepoTown lifts every UI tone ink (alerts and HUD) to; map lot and layer inks use 3:1. The ratios cover swatches only; they are not an accessibility audit of the interface. Each card names its fail ink in hex, so the dark skins can be told apart without the bars. Dark dimmed shows the lift at work: it inherits the default dark red #f85149, which reaches only 4.4:1 on that grey, so RepoTown lifts it to #f85a52 (4.7:1); a thin bar in the original colour stops just short of the line under the lifted one. The extension never had to know. Each card is also a button that applies its skin to the smaller live town; until it loads, and in stills, a labelled recorded frame stands in.

#### Keywords

extensions, contributes, alerts, badge, failed checks, semantic tone, skins, Night shift, Daylight, Dark dimmed, High contrast, contrast swatch, 4.5:1 reference line, small multiples

#### Captions

- PR five's checks were already failing. The extension only reports that failure, and its manifest says "fail", not red.
- So who picks the red? You do. Flip your skin to Daylight and RepoTown re-inks the same words for a light background.
- High contrast pushes the ink brighter. Dark dimmed's usual red fell short of four point five to one on its grey, so RepoTown lifted it for you.
- Now it's your turn: tap any card and the live town re-inks while the words stay put.

#### Steps

- Daylight joins Night shift: a deeper red ink, same words. Each bar shows its fail swatch's contrast against a 4.5:1 line.
- Dark dimmed and High contrast join. Dark dimmed's red fell short of the 4.5:1 line, so RepoTown lifted it.
- Your turn: pick any card to apply its skin to the live town.

#### Reading

[
  {"type":"text","text":"In the simulated Lantern Lane town, PR #5 (Cluster nearby pins) already has failing checks and a pending review. The extension reports that failure as an alert; it does not change the check. In every skin the alert reads “Failing checks on an open PR: fix before merging.”"},
  {"type":"table","caption":"Contrast of the fail swatch against its skin background (RepoTown palette; not a WCAG assessment of the interface)","columns":["Skin","Contrast"],"rows":[["Night shift","5.6:1"],["Daylight","4.9:1"],["Dark dimmed","4.7:1"],["High contrast","7.4:1"]]},
  {"type":"code","text":"{\"type\":\"badge\",\"tone\":\"fail\",\"picker\":\"checksFailing\",\"visible\":{\"pickerCount\":\"checksFailing\",\"above\":0},\"value\":\"Failing checks on an open PR: fix before merging.\"}"},
  {"type":"text","text":"RepoTown lifts every UI tone ink (alerts and HUD) to at least 4.5:1 against the skin background; map lot and layer inks use 3:1. In Dark dimmed the inherited default dark red #f85149 reaches only 4.4:1, so the alert uses #f85a52 instead. A functional tone must use the schema's named tones: RGB values and hex strings such as #ff0000 are not valid tones. Decorative brand badges have separate colour and contrast rules. Other contributions can pair lot tones with paving patterns or translate UI strings with locale packs."}
]

#### Visualization

slide-type: concept
techniques: small-multiples, bar-chart, custom:recorded-crop
composition: juxtaposed
animation: custom:bar-grow, custom:direct-skin-switch

#### Evidence

verified: 56b4791e63b7749e2a30492ae6f3e28c39936c5b 2026-12-18
code: src/engine/ui/extension.schema.json
code: src/engine/ui/manifest.js
code: src/engine/ui/render.js
code: src/engine/render/palette.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/branding.md

#### Rank

total: 89.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 3
fingerprint: 0921197f2b4c
rubric: 1
ranked: 2026-12-18
why: The Daylight switch and Dark dimmed lift make the same-warning, different-ink idea stick, but repeated controls and a dense legend compete with the demo.
fix: Reveal each contrast bar at its true length, crop recorded View buttons, and tell PDF readers to open the interactive deck to try skins.

