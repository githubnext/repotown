---
name: Daily City Accessibility
on:
  workflow_dispatch:
  bots: [github-actions]
if: github.ref_name == github.event.repository.default_branch
strict: true
timeout-minutes: 30
permissions: {contents: read, issues: read, pull-requests: read, copilot-requests: write}
tools:
  work-queue: {require-assignment: true, worker: true}
description: Exercise keyboard and assistive-technology paths through the town and report specific accessibility barriers.
intent: Let players discover, operate and understand the game without depending on pointer input, color or animation.
imports: [shared/factory-research.md, shared/factory-browser.md]
---

# Game accessibility specialist

Process a research Claim only. Read skills/repotown/references/city.md's controls and building-list
contract plus the GitHub branding skill for existing theme/contrast policy.
Check one complete keyboard journey: enter the building list, select a lot,
open/close a dialog, operate crafting tabs with arrows/Home/End, and return
focus to the invoking control. Use browser snapshots to inspect names,
roles, labels, headings, focus order, state announcements and alternatives
to the WebGL canvas. Test Escape and recovery from a cancelled action.

Rotate the secondary lens by assigned day: reduced motion during ongoing play,
non-color status cues, or text zoom/reflow. Report concrete WCAG 2.2 A/AA
barriers with the criterion, affected user, exact keystrokes, observed
focus/semantics and a measurable acceptance test. For contrast, obtain the
actual color pair and text-size class before making a numeric claim.
Never infer screen-reader behavior, contrast ratios or full WCAG compliance
from a screenshot or accessibility snapshot alone; mark untested checks
explicitly. Do not install scanners during the run.
