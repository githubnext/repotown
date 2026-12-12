------------------------- MODULE CityReplication -------------------------
EXTENDS Naturals, Sequences
CONSTANTS Clients, Limit

\* One shared row, initially present. Zero denotes deletion. History is a
\* reference snapshot at each server revision, not part of the wire format.
VARIABLES history, tombstone, ack, sent, confirmed, seen, pending
vars == <<history, tombstone, ack, sent, confirmed, seen, pending>>
Rev == Len(history)
Row == history[Rev]
RowRev(r) == IF history[r] = 0 THEN 0 ELSE r
Idle == [seq |-> 0, base |-> 0, value |-> 0]
Uniform(x) == [c \in Clients |-> x]

\* Start immediately after each full Watch response.
Init ==
    /\ history = <<1>>
    /\ tombstone = 0
    /\ ack = Uniform(0)
    /\ sent = Uniform(1)
    /\ confirmed = Uniform(1)
    /\ seen = Uniform(0)
    /\ pending = Uniform(Idle)

Predict(c) ==
    /\ pending[c] = Idle
    /\ seen[c] < Limit
    /\ \E v \in 0..2 :
         pending' = [pending EXCEPT ![c] =
           [seq |-> seen[c] + 1, base |-> RowRev(sent[c]), value |-> v]]
    /\ UNCHANGED <<history, tombstone, ack, sent, confirmed, seen>>

\* Server.transact: even stale compare-and-set and no-op requests advance
\* the high-water mark. Only a changed row consumes a revision.
Process(c) ==
    LET p == pending[c]
        change == p.base = RowRev(Rev) /\ p.value # Row
    IN /\ p.seq > ack[c]
       /\ ack' = [ack EXCEPT ![c] = p.seq]
       /\ history' = IF change THEN Append(history, p.value) ELSE history
       /\ tombstone' = IF change THEN (IF p.value = 0 THEN Rev + 1 ELSE 0)
                                  ELSE tombstone
       /\ UNCHANGED <<sent, confirmed, seen, pending>>

\* A delayed watcher may skip revisions. Combine ordered send and receipt;
\* a rejection can remain predicted until the acknowledgement arrives.
Deliver(c) ==
    /\ sent[c] < Rev \/ seen[c] < ack[c]
    /\ confirmed' = [confirmed EXCEPT ![c] =
         IF RowRev(Rev) > sent[c] THEN Row
         ELSE IF tombstone > sent[c] THEN 0 ELSE @]
    /\ sent' = [sent EXCEPT ![c] = Rev]
    /\ seen' = [seen EXCEPT ![c] = ack[c]]
    /\ pending' = [pending EXCEPT ![c] = IF pending[c].seq <= ack[c] THEN Idle ELSE @]
    /\ UNCHANGED <<history, tombstone, ack>>

Collect ==
    /\ tombstone > 0
    /\ \A c \in Clients : sent[c] >= tombstone
    /\ tombstone' = 0
    /\ UNCHANGED <<history, ack, sent, confirmed, seen, pending>>

Next == Collect \/ (\E c \in Clients : Predict(c) \/ Process(c) \/ Deliver(c))
Drain == \E c \in Clients : Process(c) \/ Deliver(c)
Spec == Init /\ [][Next]_vars /\ WF_vars(Drain)

ReplicaSafety ==
    \A c \in Clients :
        /\ sent[c] \in 1..Rev
        /\ confirmed[c] = history[sent[c]]
        /\ seen[c] <= ack[c] /\ ack[c] <= Limit
        /\ IF pending[c] = Idle THEN seen[c] = ack[c]
           ELSE pending[c].seq = seen[c] + 1 /\ ack[c] <= pending[c].seq

Convergence == <>[](\A c \in Clients :
    pending[c] = Idle /\ sent[c] = Rev /\ confirmed[c] = Row /\ seen[c] = ack[c])
==========================================================================
