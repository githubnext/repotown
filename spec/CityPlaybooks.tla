------------------------- MODULE CityPlaybooks -------------------------
EXTENDS Naturals, FiniteSets
CONSTANTS People, Pulls
VARIABLES board, cooldown, claimed, enabled
vars == <<board, cooldown, claimed, enabled>>

\* Two overlapping rules. The preference ticket belongs to the episode, not
\* to a rule. Samples are finite inputs; probabilities are checked separately.
Empty == [phase |-> "absent", owner |-> 0, ticket |-> 0, delay |-> 0]
Busy == {"preparing", "traveling", "working"}
Init ==
    /\ board = [p \in Pulls |-> Empty]
    /\ cooldown = [p \in Pulls |-> 0]
    /\ claimed = {}
    /\ enabled = TRUE

Fail(p, t) ==
    /\ board[p].phase = "absent"
    /\ board' = [board EXCEPT ![p].phase = "pending", ![p].ticket = t]
    /\ UNCHANGED <<claimed, cooldown, enabled>>
Recover(p) ==
    /\ board[p].phase # "absent"
    /\ board' = [board EXCEPT ![p] = Empty]
    /\ claimed' = claimed \ {p}
    /\ UNCHANGED <<cooldown, enabled>>

Free(d) == \A p \in Pulls : board[p].owner # d
Eligible(d, p, r) ==
    /\ enabled /\ Free(d) /\ board[p].phase = "pending" /\ cooldown[p] = 0
    /\ (r = 1 \/ d = 2)
Score(p, r) == r + board[p].ticket
Pick(d, p, r, delay) ==
    /\ Eligible(d, p, r)
    /\ \A q \in Pulls, s \in 1..2 : Eligible(d, q, s) =>
          (Score(p, r) > Score(q, s) \/ (Score(p, r) = Score(q, s) /\ p <= q))
    /\ board' = [board EXCEPT ![p].owner = d, ![p].delay = delay,
                    ![p].phase = IF delay = 0 THEN "traveling" ELSE "preparing"]
    /\ claimed' = claimed \cup {p}
    /\ UNCHANGED <<cooldown, enabled>>
Advance(p) ==
    /\ board[p].phase \in {"preparing", "traveling"}
    /\ board' = [board EXCEPT ![p].phase = IF @ = "preparing" THEN "traveling" ELSE "working"]
    /\ UNCHANGED <<claimed, cooldown, enabled>>
Finish(p, cancel) ==
    /\ IF cancel THEN board[p].phase \in Busy ELSE board[p].phase = "working"
    /\ board' = [board EXCEPT ![p].phase = "handled", ![p].owner = 0]
    /\ cooldown' = [cooldown EXCEPT ![p] = 2]
    /\ UNCHANGED <<claimed, enabled>>
Clock ==
    /\ cooldown' = [p \in Pulls |-> IF cooldown[p] > 0 THEN cooldown[p] - 1 ELSE 0]
    /\ UNCHANGED <<board, claimed, enabled>>
Toggle == enabled' = ~enabled /\ UNCHANGED <<board, claimed, cooldown>>
Next == Clock \/ Toggle \/ \E p \in Pulls :
    \/ Recover(p) \/ Advance(p) \/ Finish(p, TRUE) \/ Finish(p, FALSE)
    \/ \E t \in 0..1 : Fail(p, t)
    \/ \E d \in People, r \in 1..2, delay \in 0..1 : Pick(d, p, r, delay)
Spec == Init /\ [][Next]_vars

Ownership ==
    /\ \A d \in People : Cardinality({p \in Pulls : board[p].owner = d}) <= 1
    /\ \A p \in Pulls :
        /\ (board[p].phase \in Busy) = (board[p].owner \in People)
        /\ (p \in claimed) = (board[p].phase \in Busy \cup {"handled"})
        /\ board[p].phase = "preparing" => board[p].delay > 0
ClaimOnce == [][\A p \in Pulls :
    /\ (board[p].owner = 0 /\ board'[p].owner # 0) =>
         (enabled /\ p \notin claimed /\ cooldown[p] = 0)
    /\ (board[p].owner # 0 /\ board'[p].owner # 0) =>
         (board'[p].owner = board[p].owner /\ board'[p].ticket = board[p].ticket
          /\ board'[p].delay = board[p].delay)]_vars
=========================================================================
