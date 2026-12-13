------------------------- MODULE ProductionStaff -------------------------
EXTENDS Naturals
CONSTANTS Limit, Tired, RestTicks, Shift
ASSUME Limit > Tired /\ Tired > 0 /\ RestTicks > 0 /\ Shift >= 3
People == {1, 2}
Quiet == {"sleeping", "resting"}
Work == {"developing", "monitoring"}
Roles == Quiet \cup Work \cup {"responding", "resuming"}
VARIABLES slot, hour, owner, incident, role, fatigue, owed, interrupted
vars == <<slot, hour, owner, incident, role, fatigue, owed, interrupted>>
Init ==
    /\ slot = 0 /\ hour = 0 /\ owner = 1 /\ incident = FALSE
    /\ role = [p \in People |-> "developing"]
    /\ fatigue = [p \in People |-> 0] /\ owed = [p \in People |-> 0]
    /\ interrupted = [p \in People |-> FALSE]

\* Two working slices, an evening off and two night slices so that a page
\* can interrupt sleep already in progress. Staff after handoff.
Night == hour \in {3, 4}
Respond(p) == incident /\ p = owner
Wake(p) == Night' /\ Respond(p)' /\ role[p] # "responding"
Decrease(n) == IF n = 0 THEN 0 ELSE n - 1
Cap(n) == IF n > Limit THEN Limit ELSE n
Duty(p) ==
    CASE Respond(p)' -> "responding"
      [] hour' >= 2 \/ fatigue[p] >= Tired \/ owed[p] > 0 ->
           IF Night' THEN "sleeping" ELSE "resting"
      [] interrupted[p] -> "resuming"
      [] owner' = p -> "monitoring"
      [] OTHER -> "developing"
Load(p) ==
    CASE role'[p] = "responding" -> Cap(fatigue[p] + (IF Wake(p) THEN 2 ELSE 1))
      [] role'[p] \in Quiet -> Decrease(fatigue[p])
      [] OTHER -> fatigue[p]
Tick ==
    /\ slot' = (slot + 1) % Shift /\ hour' = (hour + 1) % 5
    /\ owner' = IF slot' = 0 THEN 3 - owner ELSE owner
    /\ incident' \in BOOLEAN
    /\ role' = [p \in People |-> Duty(p)]
    /\ fatigue' = [p \in People |-> Load(p)]
    /\ owed' = [p \in People |->
         CASE Respond(p)' /\ fatigue'[p] >= Tired -> RestTicks
           [] role'[p] \in Quiet -> Decrease(owed[p])
           [] OTHER -> owed[p]]
    /\ interrupted' = [p \in People |->
         Respond(p)' \/ (interrupted[p] /\ role'[p] # "resuming")]
Spec == Init /\ [][Tick]_vars /\ WF_vars(Tick)
Capacity ==
    /\ owner \in People /\ role \in [People -> Roles]
    /\ fatigue \in [People -> 0..Limit] /\ owed \in [People -> 0..RestTicks]
    /\ \A p \in People :
        /\ (role[p] = "responding") = Respond(p)
        /\ (role[p] = "sleeping") = (Night /\ ~Respond(p))
        /\ (role[p] \in Work => ~interrupted[p] /\ owed[p] = 0 /\ fatigue[p] < Tired)
        /\ (Respond(p) /\ fatigue[p] >= Tired => owed[p] = RestTicks)

\* Check each person's own balance across every step, including handover.
Continuity == [][\A p \in People :
    /\ (Respond(p)' => interrupted'[p] /\ fatigue'[p] >= Cap(fatigue[p] + 1))
    /\ (Wake(p) => fatigue'[p] = Cap(fatigue[p] + 2))
    /\ (role'[p] \in Quiet => fatigue'[p] = Decrease(fatigue[p]))
    /\ (role'[p] \in Work \cup {"resuming"} => fatigue'[p] = fatigue[p])
    /\ (interrupted[p] /\ ~interrupted'[p] => role'[p] = "resuming")
    /\ (owed[p] > 0 /\ ~Respond(p)' =>
         role'[p] \in Quiet /\ owed'[p] = owed[p] - 1)
    /\ (owner' # owner /\ incident' =>
         role'[owner] # "responding" /\ role'[owner'] = "responding")]_vars
RestOpportunity == \A p \in People : []<>(role[p] \in Quiet)
Recovery == (<>[](~incident)) =>
    <>[](\A p \in People : fatigue[p] = 0 /\ owed[p] = 0 /\ ~interrupted[p])
===========================================================================
