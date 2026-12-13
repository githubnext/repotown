---------------------------- MODULE Production ----------------------------
EXTENDS Naturals, Sequences
CONSTANTS Shift, Stability, Requests, MaxRequests
ASSUME Shift > 0 /\ Stability > 0 /\ Requests > 1 /\ MaxRequests > 1

People == {1, 2}
Health == {"healthy", "degraded", "unavailable"}
Weather == {"clear", "rain", "storm"}
Stages == <<"resolved", "detected", "acknowledged", "investigating", "mitigating">>
Versions == 0..(MaxRequests + 1)
Fix == MaxRequests + 1
None == MaxRequests + 2

VARIABLES slot, owner, assigned, responding, weather, health, batch, page, stage,
          affected, budgetPolicy, frozen, stable, live, previous, submitted,
          pending, emergency, attempt
vars == <<slot, owner, assigned, responding, weather, health, batch, page, stage,
          affected, budgetPolicy, frozen, stable, live, previous, submitted,
          pending, emergency, attempt>>
Traffic(h) ==
    LET errors == CASE h = "healthy" -> 0 [] h = "degraded" -> 1
                       [] h = "unavailable" -> Requests
    IN [failed |-> errors, success |-> Requests - errors]

Init ==
    /\ slot = 0 /\ owner = 1 /\ assigned = 0 /\ responding = {}
    /\ weather = "clear" /\ health = "healthy" /\ batch = Traffic(health)
    /\ page = FALSE /\ stage = "resolved" /\ affected = None
    /\ budgetPolicy \in BOOLEAN /\ frozen = FALSE /\ stable = 0
    /\ live = 0 /\ previous = None /\ submitted = 0 /\ pending = 0
    /\ emergency = "none" /\ attempt = "none"

\* Only normal requests may enter from outside. The latest snapshot replaces
\* earlier candidates, but all unshipped changes contribute to its batch size.
Request ==
    /\ submitted < MaxRequests
    /\ submitted' = submitted + 1 /\ pending' = pending + 1
    /\ UNCHANGED <<slot, owner, assigned, responding, weather, health, batch,
                   page, stage, affected, budgetPolicy, frozen, stable, live,
                   previous, emergency, attempt>>

Rotate ==
    /\ slot' = (slot + 1) % Shift
    /\ owner' = IF slot' = 0 THEN 3 - owner ELSE owner

Deploy ==
    /\ attempt' \in (IF emergency # "none" THEN {emergency}
                     ELSE IF ~frozen /\ pending > 0 THEN {"normal", "failed"}
                     ELSE {"none"})
    /\ pending' = IF attempt' \in {"normal", "failed"} THEN 0 ELSE pending
    /\ submitted' = submitted
    /\ live' = CASE attempt' = "normal" -> submitted
                 [] attempt' = "rollback" -> previous
                 [] attempt' = "fix" -> Fix
                 [] OTHER -> live
    /\ previous' = CASE attempt' = "rollback" -> None
                     [] attempt' \in {"normal", "fix"} -> live
                     [] OTHER -> previous

\* Abstract all nonzero transition probabilities as choices. An observation
\* lags by one tick: decisions consume batch, never the new health or batch'.
Runtime ==
    /\ weather' \in Weather
    /\ health' \in (IF health = "unavailable" THEN {"unavailable", "healthy"} ELSE Health)
    /\ batch' = Traffic(health')
Critical == batch.failed = Requests
Block == Critical \/ (budgetPolicy /\ batch.failed > 0)
Policy ==
    /\ UNCHANGED budgetPolicy
    /\ stable' = IF ~frozen \/ page' THEN 0 ELSE stable + 1
    /\ frozen' = (Block \/ (frozen /\ stable' < Stability))

Respond ==
    /\ page' = (batch.failed > 0)
    /\ stage' = CASE stage = "resolved" -> IF page' THEN "detected" ELSE "resolved"
                  [] stage = "detected" -> "acknowledged"
                  [] stage = "acknowledged" -> "investigating"
                  [] stage = "investigating" \/ page' -> "mitigating"
                  [] OTHER -> "resolved"
    /\ assigned' = IF stage' = "resolved" THEN 0 ELSE owner'
    /\ responding' = IF page' \/ stage # "resolved" THEN {owner'} ELSE {}
    /\ affected' = CASE stage' = "detected" -> live
                     [] stage' = "resolved" -> None
                     [] OTHER -> affected
    /\ emergency' \in (IF stage # "investigating" \/ ~page' THEN {"none"}
                       ELSE IF affected = live' /\ previous' # None
                            THEN {"fix", "rollback"} ELSE {"fix"})

Tick == Rotate /\ Deploy /\ Runtime /\ Respond /\ Policy
Next == Request \/ Tick
Spec == Init /\ [][Next]_vars /\ WF_vars(Tick)

TypeOK ==
    /\ slot \in 0..(Shift - 1) /\ owner \in People /\ assigned \in People \cup {0}
    /\ responding \subseteq People /\ weather \in Weather /\ health \in Health
    /\ stage \in {Stages[i] : i \in DOMAIN Stages} /\ page \in BOOLEAN
    /\ budgetPolicy \in BOOLEAN /\ frozen \in BOOLEAN /\ stable \in 0..Stability
    /\ live \in Versions /\ previous \in Versions \cup {None}
    /\ affected \in Versions \cup {None} /\ submitted \in 0..MaxRequests
    /\ pending \in 0..submitted /\ emergency \in {"none", "fix", "rollback"}
    /\ attempt \in {"none", "normal", "failed", "fix", "rollback"}
Ownership ==
    /\ responding \subseteq {owner}
    /\ IF stage = "resolved" THEN assigned = 0 /\ affected = None
       ELSE assigned = owner /\ affected # None /\ responding = {assigned}
Telemetry ==
    /\ batch.success + batch.failed = Requests
    /\ batch.failed \in 0..Requests
    /\ (batch.failed = Requests) = (health = "unavailable")
    /\ (batch.failed = 0) = (health = "healthy")
    /\ page => stage # "resolved"
Authority ==
    /\ emergency # "none" => stage = "mitigating" /\ page
    /\ emergency = "rollback" => affected = live /\ previous # None

\* Request leaves the clock unchanged. Every Tick changes the slot or owner.
Advanced == slot' # slot \/ owner' # owner
Safety == [][Advanced =>
    /\ (owner' # owner) = (slot = Shift - 1)
    /\ page' = (batch.success < Requests)
    /\ (stage' # stage => \E i \in DOMAIN Stages :
          stage = Stages[i] /\ stage' = Stages[(i % Len(Stages)) + 1])
    /\ (stage' = "detected" => page' /\ affected' = live)
    /\ (stage' = "resolved" => ~page')
    /\ (Critical \/ (budgetPolicy /\ page') => frozen')
    /\ (frozen /\ ~frozen' => ~page' /\ stable + 1 = Stability)
    /\ (frozen /\ page' => stable' = 0)
    /\ (attempt' \in {"normal", "failed"} => ~frozen /\ pending > 0 /\ pending' = 0)
    /\ (attempt' = "normal" => live' = submitted /\ previous' = live)
    /\ (attempt' \in {"none", "failed"} => UNCHANGED <<live, previous>>)
    /\ (attempt' = "rollback" => live' = previous /\ previous' = None)
    /\ (attempt' = "fix" => live' = Fix)
    /\ (attempt' \in {"fix", "rollback"} => emergency = attempt')
    /\ (emergency # "none" => attempt' = emergency /\ pending' = pending)]_vars

Rotation == \A p \in People : []<>(owner = p)
Response == (stage = "detected") ~> (stage = "mitigating")
Recovery == (<>[](health = "healthy")) =>
            <>[](stage = "resolved" /\ ~frozen /\ pending = 0 /\ emergency = "none")
=============================================================================
