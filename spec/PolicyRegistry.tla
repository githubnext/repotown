--------------------------- MODULE PolicyRegistry ---------------------------
EXTENDS Naturals, Sequences
\* Local policy registry (scripts/policy/registry.mjs create(), record(), publish()).
\* A design is its own content address, so changed criteria, hypotheses or seeds
\* are a different experiment. Each process appends from a possibly stale view.
CONSTANTS Procs, None
VARIABLES log, lock, pend, view
vars == <<log, lock, pend, view>>

\* xb changes x's criteria after the fact on the same holdout seeds. c and c2
\* confirm x on fresh seeds; cb changes the hypothesis it claims to confirm.
Designs == {"x", "xb", "c", "c2", "cb"}
Kind(d) == IF d \in {"x", "xb"} THEN "exploratory" ELSE "confirmatory"
Hypothesis(d) == IF d = "cb" THEN "h2" ELSE "h1"
Prior(d) == IF Kind(d) = "confirmatory" THEN "x" ELSE None
Seeds(d) == CASE d = "c" -> {2} [] d = "c2" -> {3} [] d = "cb" -> {4} [] OTHER -> {1}
\* V0, V4 split manifest, V7 selection, V8 independent test.
Ops == <<"design", "split", "tune", "evaluate">>
\* Split and test results are deterministic for a prefix; tuning records timings.
Values(i) == IF Ops[i] = "tune" THEN {1, 2} ELSE {1}
Registered == {d \in Designs : log[d] # <<>>}
Has(s, op) == \E i \in 1..Len(s) : s[i].op = op

Init == /\ log = [d \in Designs |-> <<>>] /\ lock = None
        /\ pend = [p \in Procs |-> None] /\ view = [p \in Procs |-> None]

\* Identity and prior checks precede the exclusive registration.lock.
Begin(p, d) ==
  /\ pend[p] = None /\ d \notin Registered /\ lock = None
  /\ Kind(d) = "confirmatory" =>
       Prior(d) \in Registered /\ Kind(Prior(d)) = "exploratory" /\ Hypothesis(Prior(d)) = Hypothesis(d)
  /\ lock' = p /\ pend' = [pend EXCEPT ![p] = [d |-> d, checked |-> FALSE]]
  /\ UNCHANGED <<log, view>>
\* Under the lock, every seed of every other registered design stays reserved.
Check(p) ==
  /\ pend[p] # None /\ ~pend[p].checked
  /\ \A o \in Registered \ {pend[p].d} : Seeds(o) \cap Seeds(pend[p].d) = {}
  /\ pend' = [pend EXCEPT ![p].checked = TRUE]
  /\ UNCHANGED <<log, lock, view>>
\* Publish 0000.json (an identical file may exist) and release the lock.
End(p) ==
  /\ pend[p] # None /\ pend[p].checked
  /\ log' = [log EXCEPT ![pend[p].d] = IF @ = <<>> THEN <<[op |-> "design", v |-> 1]>> ELSE @]
  /\ lock' = None /\ pend' = [pend EXCEPT ![p] = None]
  /\ UNCHANGED view
\* A rejected registration unlinks the lock in finally.
Abort(p) ==
  /\ pend[p] # None /\ ~pend[p].checked
  /\ lock' = None /\ pend' = [pend EXCEPT ![p] = None]
  /\ UNCHANGED <<log, view>>
Open(p, d) ==
  /\ d \in Registered /\ view' = [view EXCEPT ![p] = [d |-> d, n |-> Len(log[d])]]
  /\ UNCHANGED <<log, lock, pend>>
\* run() skips recorded phases and first runs the prerequisite. publish() links
\* slot n: it may reuse an identical file but never replaces a different one.
Record(p, i, v) ==
  LET d == view[p].d
      n == view[p].n
      e == [op |-> Ops[i], v |-> v] IN
  /\ view[p] # None
  /\ ~Has(SubSeq(log[d], 1, n), Ops[i]) /\ Has(SubSeq(log[d], 1, n), Ops[i - 1])
  /\ IF n = Len(log[d]) THEN log' = [log EXCEPT ![d] = Append(@, e)]
     ELSE log[d][n + 1] = e /\ UNCHANGED log
  /\ view' = [view EXCEPT ![p].n = n + 1]
  /\ UNCHANGED <<lock, pend>>
\* reproduce() recomputes every artifact and compares digests without writing.
Reproduce(p) == view[p] # None /\ UNCHANGED vars

Next == \E p \in Procs :
  \/ \E d \in Designs : Begin(p, d) \/ Open(p, d)
  \/ Check(p) \/ End(p) \/ Abort(p) \/ Reproduce(p)
  \/ \E i \in 2..Len(Ops) : \E v \in Values(i) : Record(p, i, v)
Spec == Init /\ [][Next]_vars

\* Criteria precede every result. Each phase is recorded once, after its prerequisite.
WellFormed == \A d \in Registered :
  /\ log[d][1].op = "design"
  /\ \A i, j \in 1..Len(log[d]) : i # j => log[d][i].op # log[d][j].op
  /\ \A j \in 1..Len(log[d]) : \A k \in 2..Len(Ops) :
       log[d][j].op = Ops[k] => \E i \in 1..(j - 1) : log[d][i].op = Ops[k - 1]
\* Holdouts are never shared, so exposed or retired test sets cannot qualify anything else.
Reserved == \A a, b \in Registered : a # b => Seeds(a) \cap Seeds(b) = {}
Confirmed == \A d \in Registered : Kind(d) = "confirmatory" =>
  /\ Prior(d) \in Registered /\ Kind(Prior(d)) = "exploratory"
  /\ Hypothesis(Prior(d)) = Hypothesis(d)
\* Failed, inconclusive and qualified histories are only ever extended.
AppendOnly == [][\A d \in Designs :
  Len(log'[d]) >= Len(log[d]) /\ SubSeq(log'[d], 1, Len(log[d])) = log[d]]_vars
ReadOnly == [][\A p \in Procs : Reproduce(p) => log' = log]_vars
===========================================================================
