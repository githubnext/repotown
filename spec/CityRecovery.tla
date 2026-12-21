--------------------------- MODULE CityRecovery ---------------------------
EXTENDS Naturals, FiniteSets
CONSTANTS Items, Budget, Limit, Deadline
VARIABLES phase, used, left, approved, lastGrant, now
vars == <<phase, used, left, approved, lastGrant, now>>
Terminal == {"done", "cancelled"}
Init ==
  /\ phase = [i \in Items |-> "red"] /\ now = 0 /\ left = Budget
  /\ approved = {} /\ used = [i \in Items |-> 0]
  /\ lastGrant = [i \in Items |-> 0]

Investigate(i) ==
  /\ phase[i] = "red" /\ now < Deadline
  /\ phase' = [phase EXCEPT ![i] = "authorized"]
  /\ approved' = approved \cup {i}
  /\ UNCHANGED <<used, left, lastGrant, now>>
Reserve(i) ==
  /\ phase[i] = "authorized" /\ now < Deadline /\ left > 0 /\ used[i] < Limit
  /\ phase' = [phase EXCEPT ![i] = "delayed"]
  /\ used' = [used EXCEPT ![i] = @ + 1] /\ left' = left - 1
  /\ UNCHANGED <<approved, lastGrant, now>>
Grant(i) ==
  /\ phase[i] = "delayed" /\ now < Deadline
  /\ \A j \in Items : phase[j] # "running"
  /\ phase' = [phase EXCEPT ![i] = "running"]
  /\ lastGrant' = [lastGrant EXCEPT ![i] = now]
  /\ UNCHANGED <<approved, used, left, now>>
Finish(i) ==
  /\ phase[i] = "running"
  /\ \E result \in {"red", "done"} : phase' = [phase EXCEPT ![i] = result]
  /\ approved' = approved \ {i}
  /\ UNCHANGED <<used, left, lastGrant, now>>
Cancel(i) ==
  /\ phase[i] \notin Terminal
  /\ phase' = [phase EXCEPT ![i] = "cancelled"]
  /\ approved' = approved \ {i}
  /\ UNCHANGED <<used, left, lastGrant, now>>
Tick ==
  /\ now < Deadline /\ now' = now + 1
  /\ UNCHANGED <<phase, used, left, approved, lastGrant>>
Drained == \A i \in Items : phase[i] \in Terminal
Next == Tick \/ (\E i \in Items : Investigate(i) \/ Reserve(i) \/ Grant(i) \/ Finish(i) \/ Cancel(i))
        \/ (Drained /\ UNCHANGED vars)
Expire(i) == now = Deadline /\ phase[i] # "running" /\ Cancel(i)
Spec == Init /\ [][Next]_vars /\ WF_vars(Tick) /\
        (\A i \in Items : WF_vars(Finish(i)) /\ WF_vars(Expire(i)))
Bounded == /\ left \in 0..Budget /\ used \in [Items -> 0..Limit]
           /\ left + Cardinality({p \in Items \X (1..Limit) : p[2] <= used[p[1]]}) = Budget
Authority == \A i \in Items : (phase[i] \in {"delayed", "running"}) => i \in approved
Capacity == Cardinality({i \in Items : phase[i] = "running"}) <= 1
Timely == \A i \in Items : lastGrant[i] < Deadline
TerminalSticks == \A i \in Items : [](phase[i] \in Terminal => [](phase[i] \in Terminal))
Drainage == <>Drained
=============================================================================
