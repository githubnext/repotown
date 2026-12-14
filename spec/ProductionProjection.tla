---------------------- MODULE ProductionProjection -----------------------
EXTENDS Naturals
CONSTANT Route
ASSUME Route > 2
Artifacts == [debt : 0..1, quality : 0..1]
Empty == [debt |-> 2, quality |-> 2]
VARIABLES source, pending, live, previous, frozen, throughput, aircraft, job
vars == <<source, pending, live, previous, frozen, throughput, aircraft, job>>
Init ==
    /\ source \in Artifacts /\ live = source /\ previous = Empty /\ pending = Empty
    /\ frozen = FALSE /\ throughput = 0 /\ aircraft = 0 /\ job = "none"
Edit ==
    /\ source' \in Artifacts
    /\ UNCHANGED <<pending, live, previous, frozen, throughput, aircraft, job>>
Queue ==
    /\ pending' = source
    /\ UNCHANGED <<source, live, previous, frozen, throughput, aircraft, job>>
Tick ==
    /\ job' \in ({"none", "fix"}
                 \cup (IF previous # Empty THEN {"rollback"} ELSE {})
                 \cup (IF ~frozen /\ pending # Empty THEN {"normal", "failed"} ELSE {}))
    /\ live' = CASE job' = "rollback" -> previous
                 [] job' = "normal" -> pending
                 [] job' = "fix" -> [live EXCEPT !.quality = 1]
                 [] OTHER -> live
    /\ previous' = CASE job' = "rollback" -> Empty
                     [] job' \in {"fix", "normal"} -> live
                     [] OTHER -> previous
    /\ pending' = IF job' \in {"normal", "failed"} THEN Empty ELSE pending
    /\ UNCHANGED source
    /\ frozen' \in BOOLEAN /\ throughput' \in 0..2
    /\ aircraft' = (aircraft + throughput') % Route
Next == Edit \/ Queue \/ Tick
Spec == Init /\ [][Next]_vars
TypeOK ==
    /\ source \in Artifacts /\ live \in Artifacts
    /\ previous \in Artifacts \cup {Empty} /\ pending \in Artifacts \cup {Empty}
    /\ aircraft \in 0..(Route - 1) /\ throughput \in 0..2
Snapshots == [][
    /\ (source' # source => UNCHANGED <<live, previous, pending>>)
    /\ (pending' # pending /\ pending' # Empty =>
         pending' = source /\ UNCHANGED <<live, previous>>)
    /\ (Tick =>
         /\ (job' \in {"none", "failed"} => UNCHANGED <<live, previous>>)
         /\ (job' = "normal" => ~frozen /\ live' = pending /\ previous' = live)
         /\ (job' = "rollback" => live' = previous /\ previous' = Empty)
         /\ (job' = "fix" => live'.debt = live.debt /\ live'.quality >= live.quality
                             /\ previous' = live))]_vars
\* Every tick, including freeze entry and exit, advances by exactly the
\* observed successful throughput. A stopped service cannot move a plane.
Flight == [][Tick =>
    /\ (aircraft' = aircraft) = (throughput' = 0)
    /\ (aircraft' + Route - aircraft) % Route = throughput'
    /\ (frozen => pending' = pending)]_vars
===========================================================================
