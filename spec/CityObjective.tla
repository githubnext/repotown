-------------------------- MODULE CityObjective --------------------------
EXTENDS Naturals
\* A -> B, independent C. No further changes after A lands. Fair progress
\* abstracts sufficient staffing, budget and eventual green approvals.
VARIABLES upstream, child, independent, invalidations, settlements
vars == <<upstream, child, independent, invalidations, settlements>>
Init == /\ upstream = FALSE /\ child = "new" /\ independent = FALSE
        /\ invalidations = 0 /\ settlements = 0
Speculate == /\ ~upstream /\ child = "new" /\ child' = "tentative"
             /\ UNCHANGED <<upstream, independent, invalidations, settlements>>
Land == /\ ~upstream /\ upstream' = TRUE
        /\ IF child = "tentative"
           THEN \/ /\ child' = "stale" /\ invalidations' = invalidations + 1
                \/ /\ child' = "valid" /\ UNCHANGED invalidations
           ELSE UNCHANGED <<child, invalidations>>
        /\ UNCHANGED <<independent, settlements>>
Validate == /\ upstream /\ child \in {"new", "stale"} /\ child' = "valid"
            /\ UNCHANGED <<upstream, independent, invalidations, settlements>>
Other == /\ ~independent /\ independent' = TRUE
         /\ UNCHANGED <<child, upstream, invalidations, settlements>>
Ready == upstream /\ child = "valid" /\ independent
Deliver == /\ Ready /\ settlements = 0 /\ settlements' = settlements + 1
           /\ UNCHANGED <<upstream, child, independent, invalidations>>
Progress == Land \/ Validate \/ Other \/ Deliver
Next == Progress \/ Speculate \/ (settlements = 1 /\ UNCHANGED vars)
Spec == Init /\ [][Next]_vars /\ WF_vars(Progress)
Ordering == child = "valid" => upstream
Bounded == invalidations <= 1
JoinSafety == settlements <= 1 /\ (settlements > 0 => Ready)
EventuallyDelivered == <>(settlements = 1)
=============================================================================
