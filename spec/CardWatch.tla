----------------------------- MODULE CardWatch -----------------------------
EXTENDS Naturals
CONSTANT Limit

\* A single projected stream. The history suffix is represented by its
\* length. Hidden identities never enter this model: projection precedes
\* both snapshot and delta construction. A reconnect resets the base.
VARIABLES rev, applied, base, sent, online
vars == <<rev, applied, base, sent, online>>
Init == rev = 0 /\ applied = 0 /\ base = 0 /\ sent = 0 /\ online = TRUE
Commit == /\ rev < Limit /\ rev' = rev + 1
          /\ UNCHANGED <<applied, base, sent, online>>
Send == /\ online /\ sent = applied /\ sent < rev
        /\ base' = sent /\ sent' = rev
        /\ UNCHANGED <<rev, applied, online>>
Receive == /\ online /\ applied < sent
           /\ applied' = applied + (sent - base)
           /\ UNCHANGED <<rev, base, sent, online>>
Leave == /\ online /\ online' = FALSE /\ UNCHANGED <<rev, applied, base, sent>>
Snapshot == /\ ~online /\ online' = TRUE /\ applied' = rev /\ sent' = rev
            /\ base' = rev /\ UNCHANGED rev
Next == Commit \/ Send \/ Receive \/ Leave \/ Snapshot
Spec == Init /\ [][Next]_vars /\ WF_vars(Send) /\ WF_vars(Receive) /\ WF_vars(Snapshot)
Prefix == base <= applied /\ applied <= sent /\ sent <= rev /\ (applied < sent => applied = base)
Convergence == <>([](applied = rev))
=============================================================================
