### Trace a failing check to the fix it delays {#clover-understand}

#### Notes

illustrative

#### Summary

Clover’s saved searches let you find a failing pull request and follow its link to the affected issue without downloading a model.

#### Keywords

/skills, /clover, Tab completion, checks, Related work, Back to PR, approval, double booking, on-device navigation

#### Captions

- Both fixes got a thumbs-up from reviewers. Are they ready to ship?
- Only one has passing checks. Pick the suggested search and you’ll see the other one, the change to seat reservations.
- What happens to customers while that fix waits?
- Follow the issue link. Two people can book the same seat. Now we know which check failure to investigate.

#### Reading


[
  {"type":"text","text":"Run /skills to discover saved searches. In Clover, type checks, then use Tab to select Pull requests with failing checks. Press Enter without editing the suggestion to open that saved search without a model."},
  {"type":"text","text":"In this synthetic town, both fixes passed review. Only PR #12, Lock seats at checkout, fails checks. PR #13, the time zone fix for issue #8, passes. Press Enter to select the result, then Enter to inspect it. Follow Related work to issue #7: two buyers can reserve the same seat. Back to PR retraces the link."},
  {"type":"text","text":"Saved searches open matching lists. They do not rerun checks or merge pull requests."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/clover.js
code: src/engine/ui/hud.json
code: src/engine/view.js
code: src/engine/related.js
code: src/engine/model.js
docs: skills/repotown/references/city.md

#### Rank

total: 84.8
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 78af678de31d
rubric: 1
ranked: 2026-12-18
why: Following the failed check to the linked issue shows why the double-booking bug persists.
fix: Carry one highlight from the failed check to its linked issue. Title: A failed check holds up the double-booking fix.

