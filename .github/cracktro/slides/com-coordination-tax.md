### Does the outage need a developer or a runner? {#com-coordination-tax}

#### Notes

illustrative

#### Summary

In The Coordination Tax, an incident interrupts a platform migration across three repositories. Move a developer or change how teams share GitHub Actions runners, then check which work had to wait.

#### Keywords

The Coordination Tax, organization, portfolio, platform migration, incident, team restructuring, shared runners, GitHub Actions, management, history

#### Captions

- An incident just landed. Should I borrow a developer from the town with the shortest queue?
- Check what’s in that queue first. One unfinished change could hold up the migration for all three towns.
- What if the team has already written the fix?
- Check whether it’s waiting for a GitHub Actions runner. Moving another developer won’t give you another runner.
- How do I know whether the move paid off?
- Compare the incident and the migration in the history. Did you finish both, or did you just move the wait to another town?

#### Reading

[
  {"type":"text","text":"The Coordination Tax is a synthetic organization simulation. Each town represents a repository: platform, application or infrastructure. An infrastructure outage interrupts the migration. The rollout needs the outage fixed before it can proceed."},
  {"type":"text","text":"Select Play and use Step until the outage appears. Predict which change would help more: reassigning work or adding a GitHub Actions runner. Look at switches in People & attention and queued checks in Runners & credits."},
  {"type":"text","text":"Run 10 steps and check Activity and Objectives. Note which of recovery and migration finished. Restart, repeat the same steps and change one decision at the outage. For example, choose Manage capacity under Runners & credits and add one shared runner. Compare at the same clock time."},
  {"type":"text","text":"The original migration study stopped at approval. A separate test added deployment and required an available operator. Teams delivered less value on average than with unattended deployment. Letting teammates cover for the operator helped some migrations more than others."},
  {"type":"text","text":"Press Shift+Esc to return to the slide. Open starts a separate simulation in a new tab."}
]

#### Visualization

slide-type: guide
techniques: map, timeline
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Move from one team working independently to three teams sharing a migration and responding to an interruption.

#### Evidence

code: public/portfolio.html
code: public/portfolio.js
code: src/engine/portfolio-migration.js
docs: spec/empirical/coordination-tax.md
