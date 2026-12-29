### Green checks don’t guarantee a clean build {#com-shared-build}

#### Notes

illustrative

#### Summary

Unrelated repositories can share a point of failure in their build runners. Compare one persistent pool with a pool per repository. Count affected repositories, then check how long customers were exposed and how long builds waited.

#### Keywords

The Shared Build, GitHub Actions, runner pools, build integrity, green checks, shared caches, isolation, customer-minutes, queue time, synthetic study

#### Captions

- Our services don’t use each other’s code. Why would a bad build in another organization worry me?
- Look at where you build. Six unrelated repositories can send jobs to the same pool of runners. What happens if that pool briefly produces compromised builds?
- Even when my checks are green?
- Green tells you the checks passed. It doesn’t prove the build produced what you reviewed. Predict whether sharing runners will affect more repositories.
- Does giving each repository its own pool mean buying more runners?
- No. Split the same six runners. Compare customer exposure, then see how much time the jobs that started spent waiting.

#### Reading

[
  {"type":"text","text":"Six unrelated services in two organizations face a brief failure of build integrity in one runner pool. Predict whether more repositories will have a compromised build under Shared than under Isolated."},
  {"type":"text","text":"Shared puts six runners in one persistent pool. Isolated gives each repository its own pool of one. Both use shared caches and the same selective containment policy."},
  {"type":"text","text":"Step advances both workers one hour. Run plays all 14 hours of synthetic seed 6. Stop pauses the pair. Rerun repeats the seed. Reset clears the comparison and prediction."},
  {"type":"text","text":"Count each repository with a compromised build once, even if several builds were affected. Each minute a customer spends on a compromised release adds one customer-minute. Queue minutes sum the waits of jobs that started, not jobs still waiting."},
  {"type":"text","text":"Across eight paired synthetic enterprises, isolation spared an average of 4.88 repositories over 14 hours (95% paired interval: 4.63 to 5). In a separate shared-pool test, shifting one of five build slots to verification reduced exposure but increased waiting time. Some services still needed recovery at the cutoff."},
  {"type":"text","text":"Inspect the successful workflow in the separate live town. Green checks show what passed, not whether the artifact matches the reviewed code. The town is not a study result, and one synthetic seed cannot predict production risk."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, intervention
narrative-pattern: contrast
techniques: bar-chart, table, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After tracing a release through dependencies, look for a link between services that share no code.

#### Evidence

code: public/cracktro/studies/shared-build.json
code: public/cracktro/studies/shared-build.js
docs: spec/empirical/shared-build.md
