### Stacked extensions turn the stock town into a security desk {#ext-combined}

#### Notes

illustrative

#### Summary

This slide closes the Extending RepoTown band by putting several extensions together in one town. The synthetic town demo/security-desk has three issues, four pull requests (three of them fixes, one with failing checks), four code scanning alerts (a critical SQL injection, a high cross-site scripting alert, medium hard-coded credentials and a fixed low finding) and three npm packages (one with a critical alert, one moderate, one current). Both variants use the same data and seed. Stock shows RepoTown's built-in HUD, Map and inspector. Security desk adds three Planetarium buildings to the town data. Each building carries one manifest, and together they make 13 contributions on 10 points from all five groups of the band.

- Watchtower (desk.watch): Vulnerable packages and Critical and high findings saved searches, a HUD counter that reads 1 vulnerable package, and an alert badge shown while a critical or high finding is open.
- Map room (desk.map): a Security exposure Map layer that grades findings by severity in words and brightness, Attention rules that put security alerts first and give a reason, and a Fixes in flight street layer that wires each fix PR to its finding.
- Triage desk (desk.triage): Security findings first in the Buildings list with severity and location, a Response window row in the alert inspector (1 day for critical), Fix and Upgrade issue templates, hazard-striped terrain in the findings district and rails at the docks.

The Manifests tab shows each building's JSON in its own tab. Its Look buttons drive the town: Map layer (applied to the town, with its list), Attention, Inspect #21, Draft fix and Draft upgrade. Drafts are never filed. The Planetariums tab opens each building's summary and Extension JSON. It can also remove a building from the town data and add it back, which uninstalls or reinstalls only that concern. Clover authoring is described but not run because it needs the local Copilot SDK preview (live). Clover reads the contribution points and diagnostics and proposes a manifest. The same validator checks it, and a separate session summarizes the change. The player installs, reloads or dismisses it. Approval saves locally and commits nothing. Takeaway: small declarative manifests compose into a town for one role.

Gaps:
- Synthetic towns offer only GitHub's default labels in the issue form, so a template cannot suggest a custom label such as security.
- An extension cannot reuse a saved search that another extension owns, such as the built-in code scanning pack's critical search. Each manifest defines its own search.
- Clover authoring and Edit with Clover need the local Copilot SDK preview (live).

#### Keywords

extensions, composition, Planetarium, security desk, code scanning, Dependabot, picker.views, hud.widgets, alerts, minimap.layers, minimap.attention, city.layers, navigation.groups, inspector.sections, issue.templates, lots, Extension JSON, uninstall, reinstall, Clover, Edit with Clover, live, takeaway

#### Captions

- Can I use all of these extensions at once?
- Yes. This is the same town twice: stock, then as a security desk. Three Planetarium buildings each carry one manifest. One handles the HUD, one the map and streets, one the inspector, issue drafts and terrain.
- What changes when I switch?
- A counter for vulnerable packages and a red badge appear. The issues district gets hazard stripes, and green wires link each fix to its finding. The map grades findings by severity, and the alert shows a response window.
- And if the security team wants the HUD part gone?
- Remove the Watchtower building. The counter and badge disappear, and the map and triage desk keep working. Add it back and it installs again.
- Can Clover write one for me?
- In the local SDK preview, yes. You get a validated proposal and a separate summary, and you approve or dismiss it. The deck doesn't show that part.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/security-desk: three issues, four pull requests, four code scanning alerts (critical, high, medium open; one low fixed) and three packages (critical, moderate, current). Variants: Stock and Security desk (three Planetarium buildings in town data). Values are synthetic."},
  {"type":"table","caption":"Security desk: three Planetariums, 13 contributions on 10 points","columns":["Planetarium","Points","Visible effect"],"rows":[
    ["Watchtower (desk.watch)","picker.views ×2, hud.widgets, alerts","1 vulnerable packages counter; critical or high finding badge"],
    ["Map room (desk.map)","minimap.layers, minimap.attention, city.layers","Security exposure layer by severity; security-first Attention reasons; Fixes in flight wires"],
    ["Triage desk (desk.triage)","navigation.groups, inspector.sections, issue.templates ×2, lots ×2","Security findings list first; Response window row; Fix and Upgrade drafts; hazard-striped findings district"]]},
  {"type":"table","caption":"Ways to get an extension into a town, as shown in this band","columns":["Route","Status"],"rows":[
    ["Planetarium building in town data (remove to uninstall)","implemented"],["config.extensions","implemented"],["Clover authoring and Edit with Clover","live"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/ui/planetariums.js
code: src/engine/model.js
code: src/engine/catalog.js
code: src/engine/issues.js
code: src/engine/ui/code-scanning.json
code: src/engine/ui/extension.schema.json
code: src/engine/view.js
code: src/engine/clover.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/city.md

#### Rank

total: 74.2
scores: thesis 3, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 1021103f775f
rubric: 1
ranked: 2026-12-18
why: The live finale shows Stock beside the Clover checklist, leaving the security-desk payoff behind a toggle.
fix: End with Security desk selected, then remove the Watchtower to show what stays. Title: Remove the Watchtower; the rest of the security desk keeps working.

