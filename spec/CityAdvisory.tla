--------------------------- MODULE CityAdvisory ---------------------------
\* Repository security advisories (src/engine/workflow.js advisory and reviewCves).
\* A maintainer accepts a triaged report as a draft, closes, reopens or publishes it,
\* and requests a CVE. GitHub, the CNA, reserves the id after its review and publishes
\* it with the advisory. Withdrawal is GitHub's alone. Draft advisories are private, so
\* a shared (room or multiplayer) or live city never changes them.
EXTENDS Naturals
CONSTANTS Advisories, Review
VARIABLES mode, state, cve, age
vars == <<mode, state, cve, age>>
Modes == {"local", "shared", "live"}
States == {"triage", "draft", "published", "closed", "withdrawn"}
Cves == {"none", "requested", "reserved", "published"}

Init ==
    /\ mode \in Modes
    /\ state \in [Advisories -> {"triage", "draft"}]
    /\ cve = [a \in Advisories |-> "none"] /\ age = [a \in Advisories |-> 0]

\* Maintainer transitions, the table in ADVISORY_ACTIONS.
Move(a, from, to) ==
    /\ mode = "local" /\ state[a] \in from /\ state' = [state EXCEPT ![a] = to]
Accept(a) == Move(a, {"triage"}, "draft") /\ UNCHANGED <<mode, cve, age>>
Close(a) == Move(a, {"triage", "draft"}, "closed") /\ UNCHANGED <<mode, cve, age>>
Reopen(a) == Move(a, {"closed"}, "draft") /\ UNCHANGED <<mode, cve, age>>
\* Publishing also publishes a reserved CVE.
Publish(a) ==
    /\ Move(a, {"draft"}, "published")
    /\ cve' = [cve EXCEPT ![a] = IF @ = "reserved" THEN "published" ELSE @]
    /\ UNCHANGED <<mode, age>>
RequestCve(a) ==
    /\ mode = "local" /\ state[a] \in {"draft", "published"} /\ cve[a] = "none"
    /\ cve' = [cve EXCEPT ![a] = "requested"] /\ age' = [age EXCEPT ![a] = 0]
    /\ UNCHANGED <<mode, state>>

\* GitHub's side: game time passes for pending requests, then the CNA review reserves
\* an id, published at once when the advisory already was (withdrawal implies publication).
Wait(a) ==
    /\ cve[a] = "requested" /\ age[a] < Review
    /\ age' = [age EXCEPT ![a] = @ + 1] /\ UNCHANGED <<mode, state, cve>>
Assign(a) ==
    /\ cve[a] = "requested" /\ age[a] = Review
    /\ cve' = [cve EXCEPT ![a] = IF state[a] \in {"published", "withdrawn"} THEN "published" ELSE "reserved"]
    /\ age' = [age EXCEPT ![a] = 0] /\ UNCHANGED <<mode, state>>
Withdraw(a) ==
    /\ mode = "local" /\ state[a] = "published"
    /\ state' = [state EXCEPT ![a] = "withdrawn"] /\ UNCHANGED <<mode, cve, age>>

Next == \E a \in Advisories :
    Accept(a) \/ Close(a) \/ Reopen(a) \/ Publish(a) \/ RequestCve(a) \/ Wait(a) \/ Assign(a) \/ Withdraw(a)
Spec == Init /\ [][Next]_vars /\ \A a \in Advisories : WF_vars(Wait(a)) /\ WF_vars(Assign(a))

TypeOK ==
    /\ mode \in Modes /\ state \in [Advisories -> States]
    /\ cve \in [Advisories -> Cves] /\ age \in [Advisories -> 0..Review]
\* The invariants model.js normalize enforces on any saved state.
CveConsistent == \A a \in Advisories :
    /\ cve[a] = "published" => state[a] \in {"published", "withdrawn"}
    /\ cve[a] = "reserved" => state[a] # "published"
    /\ cve[a] # "requested" => age[a] = 0
\* A non-local city never edits an advisory.
Private == [][mode # "local" => UNCHANGED <<state, cve>>]_vars
\* Disclosure is permanent: a published advisory is only ever withdrawn, never redrafted,
\* a triaged report never returns to triage, and a CVE is never revoked.
OneWay == [][\A a \in Advisories :
    /\ (state[a] \in {"published", "withdrawn"} => state'[a] \in {"published", "withdrawn"})
    /\ (state[a] = "withdrawn" => state'[a] = "withdrawn")
    /\ (state[a] # "triage" => state'[a] # "triage")
    /\ (cve[a] # "none" => cve'[a] # "none")
    /\ (cve[a] = "published" => cve'[a] = "published")]_vars
\* GitHub always answers a CVE request, and a published advisory's CVE is published.
Answered == \A a \in Advisories :
    /\ cve[a] = "requested" ~> cve[a] \in {"reserved", "published"}
    /\ (state[a] \in {"published", "withdrawn"} /\ cve[a] # "none") ~> cve[a] = "published"
=========================================================================
