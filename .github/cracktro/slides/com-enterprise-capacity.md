### Who loses when Payments gets its own runners? {#com-enterprise-capacity}

#### Notes

illustrative

#### Summary

Compare shared and dedicated GitHub Actions runners as four organizations adopt agent workflows. Check the Payments deadline, then look for a loss that the enterprise total can hide.

#### Keywords

The Enterprise Commons, GitHub Actions, self-hosted runners, runner groups, enterprise, adoption, deadlines, delivered value, fairness

#### Captions

- Payments needs its checks back in seven minutes. Should we give each organization its own runners?
- Try it. Four organizations share eight runners in one experiment. In the other, we split ten runners among them. Both get the same incoming work.
- So if fewer Payments checks run late, everyone wins?
- Look below the total. Each percentage shows how much of that organization’s incoming value it delivered. Which one slipped?
- Could we get the same result just by separating the runners?
- We can’t tell from this pair. We added two machines as well. The full study lets you try other policies on synthetic workloads.

#### Reading

[
  {"type":"text","text":"The Enterprise Commons. Predict who might lose when organizations stop sharing runners. Step 30 minutes or finish two hours on seed 41. Both synthetic enterprises receive the same work as agent workflows spread across twelve repositories."},
  {"type":"text","text":"The shared pool has eight self-hosted runners. The dedicated groups have ten in total. Both access and capacity change. The separate live Payments town illustrates competition for a runner, not the enterprise results."},
  {"type":"text","text":"Late runs are non-cancelled Payments CI runs past seven minutes, including unfinished ones already over the limit. Value points are synthetic weights on work. Each organization’s percentage is delivered value divided by incoming value. Fleet cost counts internal credits for online self-hosted runners, not a GitHub bill."},
  {"type":"text","text":"Separate recorded study: Over six paired adoption scenarios (seeds 151–156), dedicated groups averaged 9.5 fewer late Payments runs after two hours (95% interval: 2.8 to 16.2 fewer). These simulated results do not predict production performance."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast
techniques: table, map
composition: juxtaposed
animation: progressive-reveal
continuity: After sizing a shared pool, ask who benefits when organizations stop sharing it.

#### Evidence

code: public/cracktro/studies/enterprise-capacity.js
code: public/cracktro/studies/enterprise-capacity.json
code: public/cracktro/studies/enterprise-workload.js
code: spec/empirical/enterprise-capacity-results.json
docs: spec/empirical/enterprise-capacity.md
