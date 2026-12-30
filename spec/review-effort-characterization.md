# Native review effort: quote and assignment

The board selects the verification override once, only for a review with
`identity.engine`, configured AI trust and `reviewEffort: "verification"`
(also the default when omitted). M0 retains it; an author named
`copilot` alone does not qualify. The selected minutes travel on the offer:
assignment does not re-read identity or trust configuration. Repricing and
assigning an already quoted offer can therefore observe different settings.

`reviewEffort: "baseline"` uses ordinary playbook work for both agent and
human submissions. It does not remove `verificationMinutes` from perceived
delegation cost. Native AI trust defaults to 60 productive minutes per size
unit (1–1440). The AI Trust scenario starts at 30, then applies its policy
and a positive worker `minutes` override; zero inherits the policy. Study H
specifies 15. These are different configuration layers, not three estimates
of elapsed service time. Inspect them with
`./repotown studies schema developer-assistance-productivity --json`.

The board uses the distribution's expected work in hundredths of minutes;
assignment draws keyed work in minutes unless the offer contains the override.
Both multiply by the offered size, which uses the last revision's size when
available. Assignment multiplies by 60 for seconds. The keyed start delay is
also sampled at assignment, while its expectation is used in the quote.
Replacing these paths with one work calculation would either remove stochastic
variation or change historical quotes. The shared `reviewEffort` already owns
the architectural formula; the quote includes it when architecture evidence
is present, but assignment reads the current item's plan even after quotation.
Freezing or unconditionally including this value would change behavior.

The quote includes a fixed 60-minute term and 432 minutes per reported
conflict, plus setup and manual overhead. Assignment instead adds the item's
current `extra` seconds to work units, and uses sampled delay, setup and manual
overhead in separate phases. Execution rate, availability and interruptions
further separate productive budget from elapsed service time. These terms are
not interchangeable costs and should not be consolidated merely because
both paths mention review effort.

`test/developer-model.test.mjs` replays both [archived Study H treatments](empirical/verification-paradox.md)
through the Node worker. The contract is exact equality at the recorded
cutoff for all 15 published measurements, not internal event histories.
`test/review-effort-characterization.test.mjs` covers the override's enablement,
M0, identity, re-review size, expected versus sampled work and delay, and
the quoted budget versus current assignment state. Existing
`test/reviewer-assignment.test.mjs` also characterizes shared architecture
effort, revision size and conflict units. No additional duplicated policy
calculation was found that can be shared without altering these boundaries.
