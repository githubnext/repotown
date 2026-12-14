----------------------------- MODULE CityWatch -----------------------------
EXTENDS Naturals, Sequences
CONSTANTS Clients, Keys, Window, MaxChanges

\* Each changed row carries its revision as a unique abstract value; 0 means
\* absent. History is an oracle for checking the receiver, not server storage.
\* Full images also carry immutable game/map/features configuration, which
\* does not participate in row revisions or delta coalescing.
\* Project onto either whole public sample (production or the episode
\* graph of work components and run handoffs). Each has its own cursor:
\* a sampled graph can change after the originating row has been applied.
\* 0 means not sent, 1 is the initial observation and 2 a later one.
VARIABLES history, tomb, watch, observation
vars == <<history, tomb, watch, observation>>
Rev == Len(history)
Rows == history[Rev]
Uniform(S, x) == [i \in S |-> x]
Empty == Uniform(Keys, 0)
Offline == [sent |-> 0, wire |-> <<>>, credit |-> 0, owed |-> 0,
            applied |-> 0, rows |-> Empty, sampled |-> 0, observed |-> 0]
Live(c) == watch[c].sent # 0

Init ==
    /\ history = <<Uniform(Keys, 1)>>
    /\ tomb = Empty
    /\ watch = Uniform(Clients, Offline)
    /\ observation = 1

\* Either a client commit or syncWorld. A recreation supersedes the marker.
Change(k, v) ==
    /\ Rev + observation - 1 <= MaxChanges
    /\ Rows[k] # v
    /\ history' = Append(history, [Rows EXCEPT ![k] = v])
    /\ tomb' = [tomb EXCEPT ![k] = IF v = 0 THEN Rev + 1 ELSE 0]
    /\ UNCHANGED <<watch, observation>>

Observe ==
    /\ Rev <= MaxChanges /\ observation = 1
    /\ observation' = 2
    /\ UNCHANGED <<history, tomb, watch>>

\* A partial function: a missing key is unchanged, a zero is a removal.
Capture(w) ==
    LET keys == {k \in Keys : Rows[k] > w.sent \/ (w.sent > 0 /\ tomb[k] > w.sent)}
        msg == [rev |-> Rev, full |-> w.sent = 0,
                sample |-> IF observation # w.sampled THEN observation ELSE 0,
                patch |-> [k \in keys |-> Rows[k]]]
    IN [w EXCEPT !.wire = Append(@, msg), !.sent = Rev, !.sampled = observation, !.credit = @ - 1]

Open(c) ==
    /\ ~Live(c)
    /\ watch' = [watch EXCEPT ![c] = Capture([Offline EXCEPT !.credit = Window])]
    /\ UNCHANGED <<history, tomb, observation>>

\* Closing discards this endpoint's outstanding frames and credit. A new
\* Watch of the same id starts with a full image, not the previous cursor.
Close(c) ==
    /\ Live(c)
    /\ watch' = [watch EXCEPT ![c] = Offline]
    /\ UNCHANGED <<history, tomb, observation>>

Due(c) == Live(c) /\ watch[c].credit > 0 /\ (watch[c].sent < Rev \/ watch[c].sampled # observation)
Needed(ws, k) == \E c \in Clients : ws[c].sent > 0 /\ ws[c].sent < tomb[k]

\* Capture all eligible streams from one cut, then collect using the SENT
\* cursors. A slow stream with no credit still participates in collection.
Flush ==
    LET next == [c \in Clients |-> IF Due(c) THEN Capture(watch[c]) ELSE watch[c]]
    IN /\ (\E c \in Clients : Due(c)) \/
          (\E k \in Keys : tomb[k] > 0 /\ ~Needed(watch, k))
       /\ watch' = next
       /\ tomb' = [k \in Keys |-> IF Needed(next, k) THEN tomb[k] ELSE 0]
       /\ UNCHANGED <<history, observation>>

Apply(rows, msg) ==
    [k \in Keys |-> IF k \in DOMAIN msg.patch THEN msg.patch[k]
                    ELSE IF msg.full THEN 0 ELSE rows[k]]

Receive(c) ==
    /\ watch[c].wire # <<>>
    /\ LET msg == Head(watch[c].wire)
       IN watch' = [watch EXCEPT ![c].wire = Tail(@), ![c].owed = @ + 1,
                    ![c].observed = IF msg.sample = 0 THEN @ ELSE msg.sample,
                    ![c].applied = msg.rev, ![c].rows = Apply(@, msg)]
    /\ UNCHANGED <<history, tomb, observation>>

ReturnCredit(c) ==
    /\ watch[c].owed > 0
    /\ watch' = [watch EXCEPT ![c].owed = @ - 1, ![c].credit = @ + 1]
    /\ UNCHANGED <<history, tomb, observation>>

Next ==
    \/ \E k \in Keys, v \in {0, Rev + 1} : Change(k, v)
    \/ Observe
    \/ \E c \in Clients : Open(c) \/ Close(c) \/ Receive(c) \/ ReturnCredit(c)
    \/ Flush

Spec == Init /\ [][Next]_vars /\ WF_vars(Flush)
        /\ \A c \in Clients : WF_vars(Receive(c)) /\ WF_vars(ReturnCredit(c))

\* Derive the expected keys from history, independently of the sender's
\* revision filter. A create followed by a delete still leaves a removal.
Changed(prev, rev) ==
    IF prev = 0 THEN {k \in Keys : history[rev][k] # 0}
    ELSE {k \in Keys : \E r \in (prev + 1)..rev : history[r][k] # history[prev][k]}

StreamSafety ==
    \A c \in Clients :
        LET w == watch[c] IN
        IF ~Live(c) THEN w = Offline
        ELSE /\ w.credit \in 0..Window /\ w.owed \in 0..Window
             /\ w.credit + Len(w.wire) + w.owed = Window
             /\ w.applied \in 0..w.sent /\ w.sent \in 1..Rev
             /\ w.rows = IF w.applied = 0 THEN Empty ELSE history[w.applied]
             /\ w.sampled \in 1..observation
             /\ w.observed \in 0..w.sampled
             /\ (w.observed = 0) = (w.applied = 0)
             /\ (w.sampled # w.observed) =
                (\E i \in DOMAIN w.wire : w.wire[i].sample = w.sampled)
             /\ w.sent = IF w.wire = <<>> THEN w.applied ELSE w.wire[Len(w.wire)].rev
             /\ \A i \in DOMAIN w.wire :
                    LET prev == IF i = 1 THEN w.applied ELSE w.wire[i-1].rev
                        msg == w.wire[i]
                    IN /\ msg.full = (prev = 0)
                       /\ prev <= msg.rev /\ msg.rev <= w.sent
                       /\ prev = msg.rev => msg.sample # 0
                       /\ msg.full => msg.sample # 0
                       /\ msg.sample # 0 =>
                          /\ msg.sample \in (w.observed + 1)..w.sampled
                          /\ \A j \in 1..(i-1) : w.wire[j].sample < msg.sample
                       /\ DOMAIN msg.patch = Changed(prev, msg.rev)
                       /\ Apply(IF prev = 0 THEN Empty ELSE history[prev], msg)
                          = history[msg.rev]

\* If a sent image still contains a now-absent key, its deletion must
\* survive even when another watcher has already received that deletion.
DeletionSafety ==
    \A c \in Clients, k \in Keys :
        Live(c) /\ Rows[k] = 0 /\ history[watch[c].sent][k] # 0
        => tomb[k] > watch[c].sent

\* Changes are finite. Other endpoints can still disconnect indefinitely.
Convergence ==
    \A c \in Clients : (<>[]Live(c)) =>
        <>[](watch[c].applied = Rev /\ watch[c].rows = Rows /\ watch[c].observed = observation
             /\ watch[c].credit = Window)
=============================================================================
