----------------------- MODULE PolicyQualification -----------------------
EXTENDS Naturals, Sequences
\* Decision-policy qualification (scripts/policy/registry.mjs, lifecycle.mjs).
\* An experiment selects at most one revision at tune; every entry names the
\* revision it evaluated. A changed revision needs a new experiment.
CONSTANTS Exps, Revs, Utility, None
VARIABLES state, kind, prod, parent, ev, on, model, q, level, serve, everQ
vars == <<state, kind, prod, parent, ev, on, model, q, level, serve, everQ>>

Chain == <<"Draft", "Data validated", "Trained", "Validation passed",
  "Independent test passed", "Simulation passed", "Robustness passed",
  "Numerical qualification passed", "Qualified", "Shadow", "Active">>
Terminal == {"Rejected", "Quarantined", "Retired"}
Inactive == Terminal \cup {"Deprecated"}
Deployed == {"Qualified", "Shadow", "Active"}
\* V1-V11 in run() order. Status phases advance the chain; the others only reject.
Phases == <<"acquire", "validate", "analyze", "split", "baselines", "train",
  "tune", "evaluate", "simulate", "stress-test", "benchmark">>
N == 11
Tune == 7
Advance(op) == CASE op = "validate" -> 1 [] op = "train" -> 2 [] op = "tune" -> 3
  [] op = "evaluate" -> 4 [] op = "simulate" -> 5 [] op = "stress-test" -> 6
  [] op = "benchmark" -> 7 [] op = "qualify" -> 8 [] op = "shadow" -> 9
  [] op = "activate" -> 10 [] OTHER -> 0
\* registry.mjs transition(). "error" means record() throws and appends nothing.
Transition(s, op, passed, k) ==
  IF op = "retire" THEN "Retired"
  ELSE IF s \in Terminal \/ op = "retrain" THEN s
  ELSE IF op = "deprecate" THEN (IF s \in Deployed THEN "Deprecated" ELSE "error")
  ELSE IF s = "Deprecated" THEN s
  ELSE IF op = "quarantine" \/ (passed = "false" /\ op \in {"drift", "activate", "shadow"})
       THEN "Quarantined"
  ELSE IF passed = "false" THEN "Rejected"
  ELSE IF Advance(op) = 0 THEN s
  ELSE IF passed # "true" \/ (op = "qualify" /\ k # "confirmatory") THEN "Rejected"
  ELSE IF op = "activate" /\ s = "Active" THEN s
  ELSE IF s # Chain[Advance(op)] THEN "error"
  ELSE Chain[Advance(op) + 1]

NoEvidence == [i \in 1..N |-> "none"]
Bound(e, i) == IF i >= Tune THEN model[e] ELSE None
\* lifecycle.mjs qualify(): every mandatory phase passed for this exact revision.
Passes(e) == model[e] # None /\ kind[e] = "confirmatory" /\
  \A i \in 1..N : ev[e][i] = "pass" /\ on[e][i] = Bound(e, i)
\* lifecycle.mjs production(): a utility baseline or a still-qualified revision.
Qualified(p) == IF p = Utility THEN TRUE ELSE state[p] \in Deployed
Usable(e) == Qualified(prod[e])
Authority(e) == IF serve[e] = e THEN level[e] ELSE 0

Init ==
  /\ state = [e \in Exps |-> None] /\ kind = [e \in Exps |-> None]
  /\ prod = [e \in Exps |-> None] /\ parent = [e \in Exps |-> None]
  /\ ev = [e \in Exps |-> NoEvidence] /\ on = [e \in Exps |-> [i \in 1..N |-> None]]
  /\ model = [e \in Exps |-> None] /\ q = [e \in Exps |-> "none"]
  /\ level = [e \in Exps |-> 0] /\ serve = [e \in Exps |-> None]
  /\ everQ = {}

Register(e, k, p) ==
  /\ state[e] = None /\ Qualified(p)
  /\ state' = [state EXCEPT ![e] = "Draft"] /\ kind' = [kind EXCEPT ![e] = k]
  /\ prod' = [prod EXCEPT ![e] = p]
  /\ UNCHANGED <<parent, ev, on, model, q, level, serve, everQ>>
\* V15 clones the design with fresh seeds. The parent keeps its state and revision.
Retrain(e, c) ==
  /\ model[e] # None /\ state[c] = None /\ Usable(e) /\ \A x \in Exps : parent[x] # e
  /\ state' = [state EXCEPT ![c] = "Draft"] /\ kind' = [kind EXCEPT ![c] = kind[e]]
  /\ prod' = [prod EXCEPT ![c] = prod[e]] /\ parent' = [parent EXCEPT ![c] = e]
  /\ UNCHANGED <<ev, on, model, q, level, serve, everQ>>
\* One run() phase. accept() fixes the revision after tune; failures are recorded.
Gate(e, i, passed, r) ==
  LET s == Transition(state[e], Phases[i], passed, kind[e]) IN
  /\ state[e] \notin Inactive \cup {None}
  /\ ev[e][i] = "none" /\ IF i = 1 THEN TRUE ELSE ev[e][i - 1] = "pass"
  /\ IF i = Tune THEN r \in Revs \/ (passed = "false" /\ r = None) ELSE r = model[e]
  /\ s # "error"
  /\ state' = [state EXCEPT ![e] = s]
  /\ ev' = [ev EXCEPT ![e][i] = IF passed = "false" THEN "fail" ELSE "pass"]
  /\ on' = [on EXCEPT ![e][i] = r] /\ model' = [model EXCEPT ![e] = r]
  /\ UNCHANGED <<kind, prod, parent, q, level, serve, everQ>>
Qualify(e) ==
  LET passed == IF Passes(e) THEN "true" ELSE "false"
      s == Transition(state[e], "qualify", passed, kind[e]) IN
  /\ state[e] \notin Inactive \cup {None} /\ ev[e][N] # "none" /\ q[e] = "none"
  /\ state' = [state EXCEPT ![e] = s]
  /\ q' = [q EXCEPT ![e] = IF passed = "true" THEN "pass" ELSE "fail"]
  /\ everQ' = IF s = "Qualified" THEN everQ \cup {e} ELSE everQ
  /\ UNCHANGED <<kind, prod, parent, ev, on, model, level, serve>>
\* V12 computes the candidate without applying it. A lost baseline quarantines.
Shadow(e, passed) ==
  /\ state[e] = "Qualified"
  /\ state' = [state EXCEPT ![e] = IF Usable(e)
       THEN Transition("Qualified", "shadow", passed, kind[e]) ELSE "Quarantined"]
  /\ serve' = [serve EXCEPT ![e] = IF Usable(e) THEN prod[e] ELSE serve[e]]
  /\ UNCHANGED <<kind, prod, parent, ev, on, model, q, level, everQ>>
\* V13: explicit next registered level after a fresh qualify(). Failed activation
\* windows fall back to utility and quarantine the revision.
Activate(e, a, passed) ==
  /\ state[e] \in {"Shadow", "Active"} /\ q[e] = "pass" /\ Passes(e)
  /\ a = level[e] + 1 /\ a <= 4
  /\ state' = [state EXCEPT ![e] = Transition(state[e], "activate", passed, kind[e])]
  /\ level' = [level EXCEPT ![e] = IF passed = "true" THEN a ELSE level[e]]
  /\ serve' = [serve EXCEPT ![e] = IF passed = "true" THEN e ELSE Utility]
  /\ UNCHANGED <<kind, prod, parent, ev, on, model, q, everQ>>
\* V14: an alert alone is a stutter step. A runtime violation, or a baseline that
\* is no longer qualified, quarantines and hands the cohort to the fallback.
Monitor(e) ==
  /\ state[e] = "Active" /\ q[e] = "pass" /\ Passes(e)
  /\ state' = [state EXCEPT ![e] = Transition("Active", "drift", "false", kind[e])]
  /\ serve' = [serve EXCEPT ![e] = IF Usable(e) THEN prod[e] ELSE Utility]
  /\ UNCHANGED <<kind, prod, parent, ev, on, model, q, level, everQ>>
Withdraw(e, op) ==
  LET s == Transition(state[e], op, "none", kind[e]) IN
  /\ state[e] # None /\ s \notin {"error", state[e]}
  /\ state' = [state EXCEPT ![e] = s]
  /\ serve' = [serve EXCEPT ![e] = IF serve[e] = e THEN Utility ELSE serve[e]]
  /\ UNCHANGED <<kind, prod, parent, ev, on, model, q, level, everQ>>

Next == \E e \in Exps :
  \/ \E k \in {"exploratory", "confirmatory"}, p \in (Exps \ {e}) \cup {Utility} : Register(e, k, p)
  \/ \E c \in Exps : Retrain(e, c)
  \/ \E i \in 1..N, passed \in {"true", "false", "none"}, r \in Revs \cup {None} :
       /\ (passed = "none") = (Phases[i] \in {"acquire", "analyze", "split"} /\ passed # "false")
       /\ Gate(e, i, passed, r)
  \/ Qualify(e) \/ Monitor(e)
  \/ \E passed \in {"true", "false"} : Shadow(e, passed) \/ \E a \in 1..4 : Activate(e, a, passed)
  \/ \E op \in {"deprecate", "retire", "quarantine"} : Withdraw(e, op)
Spec == Init /\ [][Next]_vars

\* Each pre-qualification state is backed by exactly the status evidence before it.
Backed == \A e \in Exps : \A j \in 1..8 : state[e] = Chain[j] =>
  \A i \in 1..N : Advance(Phases[i]) > 0 => (ev[e][i] = "pass" <=> Advance(Phases[i]) < j)
\* Qualified, Shadow and Active need passing V1-V11 for this revision and a confirmatory design.
Qualification == \A e \in Exps : state[e] \in Deployed \cup {"Deprecated"} =>
  /\ model[e] # None /\ kind[e] = "confirmatory" /\ q[e] = "pass" /\ e \in everQ
  /\ \A i \in 1..N : ev[e][i] = "pass" /\ on[e][i] = Bound(e, i)
FailureFinal == \A e \in Exps : (q[e] = "fail" \/ \E i \in 1..N : ev[e][i] = "fail") =>
  state[e] \in {"Rejected", "Retired"} /\ e \notin everQ
Exploratory == \A e \in Exps : kind[e] = "exploratory" => e \notin everQ
\* Checkpoints before selection carry no revision and cannot pass later gates.
Checkpoint == \A e \in Exps : model[e] = None =>
  state[e] \notin Deployed \cup {"Deprecated"} /\ \A i \in Tune..N : ev[e][i] # "pass"
\* Only an Active revision decides with authority; fallbacks were qualified or utility.
Authorized == \A e \in Exps :
  /\ serve[e] = e => state[e] = "Active" /\ level[e] > 0
  /\ serve[e] \in Exps => serve[e] \in everQ
  /\ state[e] = "Shadow" => serve[e] # e /\ level[e] = 0
  /\ level[e] > 0 => e \in everQ

Absorbing == [][\A e \in Exps :
  /\ state[e] \in Terminal => state'[e] \in {state[e], "Retired"}
  /\ state[e] = "Deprecated" => state'[e] \in {"Deprecated", "Retired"}]_vars
Forward == [][\A e \in Exps : state[e] # None /\ state'[e] # state[e] /\ state'[e] \notin Inactive =>
  \E j \in 1..10 : state[e] = Chain[j] /\ state'[e] = Chain[j + 1]]_vars
\* No automatic promotion: authority rises one level, only by an explicit activation.
Promotion == [][\A e \in Exps :
  Authority(e)' > Authority(e) \/ (state'[e] = "Active" /\ state[e] # "Active") =>
    \E a \in 1..4 : Activate(e, a, "true") /\ level'[e] = level[e] + 1]_vars
\* A new experiment, including a retrained child, starts in Draft without evidence.
Fresh == [][\A c \in Exps : state[c] = None /\ state'[c] # None =>
  /\ state'[c] = "Draft" /\ ev'[c] = NoEvidence /\ model'[c] = None /\ q'[c] = "none"
  /\ level'[c] = 0 /\ serve'[c] = None
  /\ parent'[c] # None => LET e == parent'[c] IN
       <<state'[e], model'[e], ev'[e], q'[e], level'[e], serve'[e]>> =
       <<state[e], model[e], ev[e], q[e], level[e], serve[e]>>]_vars
\* Incumbents and fallbacks are qualified when they take over.
Fallback == [][\A e \in Exps : serve'[e] # serve[e] /\ serve'[e] \in Exps \ {e} =>
  state[serve'[e]] \in Deployed]_vars
Immutable == [][\A e \in Exps :
  /\ model[e] # None => model'[e] = model[e]
  /\ \A i \in 1..N : ev[e][i] # "none" => ev'[e][i] = ev[e][i] /\ on'[e][i] = on[e][i]]_vars
===========================================================================
