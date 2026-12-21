### Turn a community question into a seeded, repeatable experiment {#com-experiment}

#### Notes

illustrative

#### Summary

An experiment builder for a synthetic town. Labelled sliders set the number of developers (4-64), four playbook share weights (coders on Code and Repair, reviewers on Review, generalists on Code, Review and Repair, delegators on Delegate and Review), the share of single-domain specialists, personal review and coding priorities, risk aversion, the starting backlog of issues and open pull requests, weekly coins, the agent-session limit, required reviews, and review and code coins. The seed is a number field beside Apply and Reset. Next to every control is the RepoTown config field it writes. Apply rebuilds the configuration, shows it with long arrays abbreviated and reloads the real town from it; Reset restores the defaults. Run 1 day or Run 3 days advances the paused clock in two-hour steps on shift and plots throughput (PRs merged per 2 hours), backlog (issues not yet started), WIP (open PRs) and idle residents as four labelled small multiples. Work arrival is only a fixed backlog: there is no arrival-rate generator (product gap). AI Credits don’t pay for delegation. All outcomes are simulated.

#### Keywords

experiment builder, developer communities, research environment, seeded experiment, repeatable, config fields, data.people, playbooks, playbook mix, coders, reviewers, generalists, delegators, specialists, skills, personal priority, riskAversion, backlog, work arrival, arrival rate gap, weeklyCoins, AI Credits, delegation, sessionLimit, requiredReviewers, reviewCoins, codeCoins, incentives, review policy, game.seed, throughput, WIP, idle, small multiples, simulated

#### Captions

- The last slide showed one big population. Can I ask my own question, like what happens if reviews need two approvals?
- Yes. Every slider here writes one real field of the town's configuration, and the field name sits right next to it.
- So "Required reviews" is the review policy?
- It's the simulation's required reviewers setting. Others cover the playbook mix, personal priorities, risk aversion, coins for reviews and code, the weekly coin budget and the seed.
- What happens when I press Apply?
- The configuration is rebuilt, shown on the right, and the town reloads from it. Run then advances the paused clock and samples throughput, backlog, open pull requests and idle residents every two simulated hours.
- And new issues arriving over time?
- Not yet. The backlog is fixed at the start; an arrival-rate generator is a gap. Everything you see here is simulated, so treat it as a way to explore questions, not as evidence about real teams.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/experiment-<seed>, paused clock from Monday 09:00. Defaults: 16 developers with share weights coders 4, reviewers 3, generalists 2, delegators 1 (6, 5, 3 and 2 residents), 50% single-domain specialists, review priority 5 and coding priority 7 (the starter defaults), risk aversion 1, 60 backlog issues and 12 open PRs, weeklyCoins 400, sessionLimit 2, one required reviewer, reviewCoins 2, codeCoins 5, seed 1. AI Credits don’t pay for delegation. Outcomes are simulated by RepoTown's models."},
  {"type":"table","caption":"Control to config field mapping (sim = game.simulation, dev = game.simulation.developers[id], pb[x] = playbooks entry for starter town.x)","columns":["Control","Range","Config field"],"rows":[["Developers","4-64","data.people[] and dev ids"],["Coders / Reviewers / Generalists / Delegators share","0-10 weights","pb[code,repair] / pb[review] / pb[code,review,repair] / pb[delegate,review] developers"],["Specialists","0-100%","dev.skills with a single domain (others omit skills)"],["Review priority","0-30","pb[review].developers[].priority"],["Coding priority","0-30","pb[code] and pb[delegate] developers[].priority"],["Risk aversion","0-10","dev.riskAversion"],["Backlog issues","0-150","data.issues[]"],["Open PRs","0-40","data.pulls[]"],["Weekly coins","0-2000","sim.weeklyCoins"],["Session limit","0-8","dev.sessionLimit"],["Required reviews","1-3","sim.requiredReviewers"],["Review coins","0-20","sim.reviewCoins"],["Code coins","0-20","sim.codeCoins"],["Seed","1-9999","game.seed (also seeds the generator)"]]},
  {"type":"table","caption":"Example simulated results","columns":["Experiment","Simulated time","PRs merged","Backlog not started","Open PRs","Idle"],"rows":[["Defaults, seed 1, Run 3 days","Wk 1 Wed 16:57","20","0","48","1 of 16"],["32 developers, reviewers weight 8, 2 required reviews, seed 7, Run 1 day","Wk 1 Mon 16:57","0","21","36","2 of 32"]]},
  {"type":"text","text":"Chart: four small multiples, each with its own title, 0 and maximum y labels and a direct end label: Throughput (PRs merged per 2 h, circles), Backlog (issues not started, hollow squares), WIP (open PRs, triangles), Idle residents (hollow diamonds). All lines are the same white; the panel titles and marker shapes carry the meaning. The x axis counts working days, one sample per 2 simulated hours on shift."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/board.js
code: src/engine/playbooks/manifest.js
code: src/engine/playbooks/simulation.js
code: src/engine/economy.js
code: src/engine/world.js
code: src/engine/catalog.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 63.6
scores: thesis 2, arc 1, focus 1, encoding 2, evidence 3, voice 3, memorability 2
fingerprint: 26ed1a71d0cb
rubric: 1
ranked: 2026-12-18
why: Sliders, field names, JSON and four plots appear at once rather than guiding the first experiment.
fix: Reveal Required reviews, Apply and Run first. Title: Change the approval rule and run your own town.

