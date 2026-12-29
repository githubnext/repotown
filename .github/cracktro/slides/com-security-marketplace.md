### Count recoveries, not just reports {#com-security-marketplace}

#### Notes

illustrative

#### Summary

Try sharing part of a security budget with the projects your town depends on. Compare reports and work still on the desk with recoveries that someone independently verified.

#### Keywords

The Security Marketplace, bug bounties, upstream funding, reports, pending tasks, verified recoveries, enterprise credits, synthetic study

#### Captions

- My town has credits for bug bounties. Should I share some with the projects we depend on?
- Make a prediction. Will Shared finish with more verified recoveries than Hybrid? Then step through a day.
- Why not just count the reports we get for our credits?
- Two people can report the same problem. And even a good report leaves work for the desk. Check the pending tasks.
- What gets us across the finish line?
- Someone has to independently verify the recovery. Run to day 30 and compare the two totals. That’s one synthetic example, not a forecast for your team.

#### Reading

[
  {"type":"text","text":"Will Shared finish with more independently verified recoveries than Hybrid? Choose Yes or No. A tie counts as No."},
  {"type":"text","text":"None is the reference policy. Fixed offers a flat bounty. Compare Hybrid with Shared, which pools part of the Hybrid budget with upstream projects that the town depends on."},
  {"type":"text","text":"Step advances all four policies one day. Run continues to day 30. Stop freezes the comparison. Rerun repeats the same seed from the beginning. Reset clears the prediction and starts fresh."},
  {"type":"text","text":"Compare each column down the table. Reports can include duplicates. Pending counts tasks still on the desk, not just reports. Verified counts recoveries checked independently. Spending is in enterprise credits. Each bar scale runs from zero to that column’s largest current count."},
  {"type":"text","text":"The matched study also tried adding one person or agent at a time to Shared. An extra engineer at the desk reduced average customer exposure most, but left more repairs waiting. A local repair agent left the smallest backlog. The study did not establish which hire was best overall."},
  {"type":"text","text":"Choose Play in the separate live town to inspect a report and the pull request that proposes a repair. Shift+Esc returns to the slide. The town does not supply the results. The workers rerun one synthetic example on seed 7. No real systems are tested."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, intervention
narrative-pattern: contrast
techniques: bar-chart, table
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After checking the report inbox, follow the work beyond intake to independent verification.

#### Evidence

code: public/cracktro/studies/security-marketplace.json
code: public/cracktro/studies/security-marketplace.js
docs: spec/empirical/security-marketplace.md
