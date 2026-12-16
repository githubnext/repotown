--------------------------- MODULE CityFlow ---------------------------
EXTENDS Naturals
\* One resident, one implementation and one unrelated review. Integer
\* levels abstract threshold crossings, not elapsed time or probabilities.
VARIABLES task, state, level, saved, request, done, event
vars == <<task, state, level, saved, request, done, event>>
Tasks == {"code", "review"}
Threshold(t) == IF t = "code" THEN 3 ELSE 2
Init ==
    /\ task = "code" /\ state = "concentrating" /\ level = 0
    /\ saved = 0 /\ request = "none" /\ done = {} /\ event = "start"
Notify ==
    /\ task = "code" /\ request = "none" /\ "review" \notin done
    /\ request' \in {"deferred", "urgent"} /\ event' = "notify"
    /\ UNCHANGED <<task, state, level, saved, done>>
Related ==
    /\ task \in Tasks /\ event' = "related"
    /\ UNCHANGED <<task, state, level, saved, request, done>>
Pause ==
    /\ task = "code" /\ request # "none" /\ state # "interrupted"
    /\ state' = "interrupted" /\ saved' = level \div 2
    /\ level' = 0 /\ event' = "suspend"
    /\ UNCHANGED <<task, request, done>>
Accept ==
    /\ request # "none" /\ state \in {"interrupted", "available"}
    /\ task' = "review" /\ level' = 0 /\ request' = "none"
    /\ state' = "concentrating" /\ event' = "accept"
    /\ UNCHANGED <<saved, done>>
Decay ==
    /\ task = "review" /\ saved > 0 /\ saved' = saved - 1
    /\ event' = "decay" /\ UNCHANGED <<task, state, level, request, done>>
Resume ==
    /\ state = "available" /\ "code" \notin done
    /\ task' = "code" /\ level' = saved /\ saved' = 0
    /\ state' = "recovering" /\ event' = "resume" /\ UNCHANGED <<request, done>>
Acquire ==
    /\ state \in {"concentrating", "recovering"} /\ level' = level + 1
    /\ state' = IF level' >= Threshold(task) THEN "inFlow" ELSE state
    /\ event' = "focus" /\ UNCHANGED <<task, saved, request, done>>
Eligible(t) == task = t /\ state = "inFlow" /\ level >= Threshold(t)
\* Even an adversarial playbook can propose unrelated or premature work.
Reject(t) ==
    /\ ~Eligible(t) /\ event' = "blocked"
    /\ UNCHANGED <<task, state, level, saved, request, done>>
Execute(t) ==
    /\ Eligible(t)
    /\ done' = done \cup {t} /\ state' = "available" /\ task' = "none"
    /\ level' = 0 /\ event' = t /\ UNCHANGED <<saved, request>>
Schedule ==
    IF request = "urgent" THEN Pause \/ Accept
    ELSE Accept \/ Resume \/ Acquire \/ (\E t \in Tasks : Execute(t))
Finished == done = Tasks \/ (done = {"code"} /\ request = "none")
Next == Schedule \/ (request # "urgent" /\ (Notify \/ Related \/ Pause \/ Decay))
        \/ (~Finished /\ request # "urgent" /\ \E t \in Tasks : Reject(t))
        \/ (Finished /\ UNCHANGED vars)
Safety == Init /\ [][Next]_vars
Fair == Safety /\ WF_vars(Schedule)
Bounds ==
    /\ level \in 0..3 /\ saved \in 0..3 /\ done \subseteq Tasks
    /\ (state = "available") = (task = "none")
    /\ task \notin done /\ (state = "inFlow" => level >= Threshold(task))
    /\ (~Finished => ENABLED Schedule)
    /\ (request = "urgent" => ENABLED (Pause \/ Accept))
Guarded ==
    /\ \A t \in Tasks : t \in (done' \ done) =>
        (task = t /\ level >= Threshold(t) /\ state = "inFlow" /\ done' = done \cup {t})
    /\ (event' = "related" => UNCHANGED <<task, level, state>>)
    /\ (event' = "blocked" => UNCHANGED <<task, state, level, saved, request, done>>)
    /\ (request = "urgent" => event' \in {"accept", "suspend"})
ActionSafety == [][Guarded]_vars
Progress ==
    /\ \A t \in Tasks : (task = t /\ state \in {"concentrating", "recovering"})
                         ~> (task = t /\ state = "inFlow")
    /\ (state = "interrupted" ~> state = "recovering")
    /\ (request # "none" ~> "review" \in done)
    /\ <>Finished
=======================================================================
