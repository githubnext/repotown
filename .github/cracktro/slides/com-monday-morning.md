### Bots can fill Monday’s review queue while people sleep {#com-monday-morning}

#### Notes

illustrative

#### Summary

Choose when three bots work across a synthetic organization. Step from Friday afternoon through an unattended weekend, then replay the same assignments under another schedule to compare Monday’s review queue.

#### Keywords

Monday morning, automation, GitHub Actions, pull requests, work calendars, weekend, reviewers, on-call recovery, portfolio

#### Captions

- It’s Friday afternoon. Should I leave the bots running?
- First, guess how many pull requests will be waiting when the reviewers come back. Then jump to Saturday.
- The bots can still run checks. Who’s reviewing their work?
- Look at the review queue. A passing check doesn’t give a pull request human approval.
- What if I wait for a reviewer before starting more work?
- Try Reviewer available on Monday. It replays the same weekend. Compare credits too: a shorter queue can mean less work started.

#### Reading

[
  {"type":"text","text":"Each island represents a repository. Three bots receive maintenance, dependency and test assignments. GitHub Actions checks their pull requests, but people still need to review them. An on-call incident can interrupt the weekend."},
  {"type":"text","text":"Choose a schedule on Friday at 16:00 UTC. Advance to Saturday at 02:00 UTC and inspect the queue. Jump to Monday at 09:00 UTC, 65 hours after the start. Choose another schedule to replay the same assignments up to the same hour."},
  {"type":"text","text":"Continuous lets bots work around the clock. Business hours and Outside business hours use opposite windows. Reviewer available checks whether an eligible reviewer has capacity. Compare pending reviews with credits spent, not just queue length."},
  {"type":"text","text":"This is one synthetic weekend with seed 42. The longer study reproduced Monday’s queue and completion counts on the same workloads. Continuous schedules again left more requests waiting than business hours, but some review times and staff hours changed. The old timings are historical, not exact predictions."}
]

#### Visualization

slide-type: guide
techniques: timeline, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After sharing runners across repositories, test what happens when the reviewers go home.

#### Evidence

code: public/portfolio.html
code: public/portfolio.js
code: src/engine/enterprise-example.js
code: src/engine/portfolio-calendars.js
code: src/engine/portfolio.js
docs: spec/empirical/monday-morning.md

#### Rank

total: 86.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 2
fingerprint: 2f3b0bf96967
rubric: 3
ranked: 2026-12-27
why: The synthetic weekend makes the backlog tangible, but small island labels compete with dashboard controls.
fix: Use timeline progressive reveal with larger direct labels for each checkpoint’s queue and credits. Title: “Running bots through the weekend leaves 14 PRs waiting.”
