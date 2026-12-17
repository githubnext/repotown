--------------------------- MODULE CityFlow ---------------------------
EXTENDS Naturals
\* One resident, one implementation and at most two review heads. Integer
\* levels abstract threshold crossings, not elapsed time or probabilities.
VARIABLES task, state, level, saved, request, done, event, head, notice
vars == <<task, state, level, saved, request, done, event, head, notice>>
Code == <<"code", 0>>
Review(h) == <<"review", h>>
None == <<"none", 0>>
Tasks == {Code, Review(1), Review(2)}
Threshold(t) == IF t = Code THEN 3 ELSE 2
Init ==
    /\ task = Code /\ state = "concentrating" /\ level = 0
    /\ head = 1 /\ notice = "none"
    /\ saved = 0 /\ request = "none" /\ done = {} /\ event = "start"
Notify ==
    /\ task = Code /\ request = "none" /\ Review(head) \notin done
    /\ request' \in {"deferred", "urgent"} /\ event' = "notify"
    /\ UNCHANGED <<task, state, level, saved, done, head, notice>>
BotNotice ==
    /\ task \in Tasks /\ state # "interrupted" /\ notice = "none"
    /\ notice' \in {"deferred", "accepted"} /\ event' = "bot"
    /\ IF notice' = "accepted"
       THEN state' = "recovering" /\ level' = level \div 2
       ELSE UNCHANGED <<state, level>>
    /\ UNCHANGED <<task, saved, request, done, head>>
Related ==
    /\ task \in Tasks /\ event' = "related"
    /\ UNCHANGED <<task, state, level, saved, request, done, head, notice>>
Pause ==
    /\ task = Code /\ request # "none" /\ state # "interrupted"
    /\ state' = "interrupted" /\ saved' = level \div 2
    /\ level' = 0 /\ event' = "suspend"
    /\ UNCHANGED <<task, request, done, head, notice>>
Accept ==
    /\ request # "none" /\ state \in {"interrupted", "available"}
    /\ task' = Review(head) /\ level' = 0 /\ request' = "none"
    /\ state' = "concentrating" /\ event' = "accept"
    /\ UNCHANGED <<saved, done, head, notice>>
\* Cancel the occupied seat, even at the verdict boundary. The replacement
\* may request another review; it starts with none of the old head's flow.
Replace ==
    /\ head = 1 /\ task = Review(head)
    /\ head' = 2 /\ request' \in {"none", "deferred", "urgent"}
    /\ task' = None /\ state' = "available" /\ level' = 0 /\ event' = "cancel"
    /\ UNCHANGED <<saved, done, notice>>
Decay ==
    /\ task = Review(head) /\ saved > 0 /\ saved' = saved - 1
    /\ event' = "decay" /\ UNCHANGED <<task, state, level, request, done, head, notice>>
Resume ==
    /\ state = "available" /\ Code \notin done
    /\ task' = Code /\ level' = saved /\ saved' = 0
    /\ state' = "recovering" /\ event' = "resume" /\ UNCHANGED <<request, done, head, notice>>
Acquire ==
    /\ state \in {"concentrating", "recovering"} /\ level' = level + 1
    /\ state' = IF level' >= Threshold(task) THEN "inFlow" ELSE state
    /\ event' = "focus" /\ UNCHANGED <<task, saved, request, done, head, notice>>
Eligible(t) == task = t /\ t \in {Code, Review(head)}
               /\ state = "inFlow" /\ level >= Threshold(t)
\* Even an adversarial playbook can propose unrelated or premature work.
Reject(t) ==
    /\ ~Eligible(t) /\ event' = IF t = Review(1) /\ head = 2 THEN "stale" ELSE "blocked"
    /\ UNCHANGED <<task, state, level, saved, request, done, head, notice>>
Execute(t) ==
    /\ Eligible(t)
    /\ done' = done \cup {t} /\ state' = "available" /\ task' = None
    /\ level' = 0 /\ event' = t[1] /\ UNCHANGED <<saved, request, head, notice>>
Schedule ==
    IF request = "urgent" THEN Pause \/ Accept
    ELSE Accept \/ Resume \/ Acquire \/ (\E t \in Tasks : Execute(t))
Finished == Code \in done /\ task = None /\ request = "none"
Next == Schedule \/ (request # "urgent" /\ (Notify \/ Related \/ Pause \/ Decay \/ BotNotice \/ Replace))
        \/ (~Finished /\ request # "urgent" /\ \E t \in Tasks : Reject(t))
        \/ (Finished /\ UNCHANGED vars)
Safety == Init /\ [][Next]_vars
Fair == Safety /\ WF_vars(Schedule)
Bounds ==
    /\ level \in 0..3 /\ saved \in 0..3 /\ done \subseteq Tasks
    /\ (state = "available") = (task = None)
    /\ task \in {Code, Review(head), None} /\ done \subseteq {Code, Review(head)}
    /\ task \notin done /\ (state = "inFlow" => level >= Threshold(task))
    /\ (~Finished => ENABLED Schedule)
    /\ (request = "urgent" => ENABLED (Pause \/ Accept))
Guarded ==
    /\ \A t \in Tasks : t \in (done' \ done) =>
        (t \in {Code, Review(head)} /\ task = t /\ level >= Threshold(t)
         /\ state = "inFlow" /\ done' = done \cup {t})
    /\ (event' = "related" => UNCHANGED <<task, level, state>>)
    /\ (event' \in {"blocked", "stale"} =>
         UNCHANGED <<task, state, level, saved, request, done, head, notice>>)
    /\ (event' = "bot" => notice = "none" /\ UNCHANGED <<task, saved, done, request>>
         /\ IF notice' = "deferred" THEN UNCHANGED <<level, state>> ELSE level' <= level)
    /\ (event' = "resume" => task' = Code /\ state' = "recovering" /\ level' = saved)
    /\ (request = "urgent" => event' \in {"accept", "suspend"})
ActionSafety == [][Guarded]_vars
Progress ==
    /\ \A t \in Tasks : (task = t /\ state \in {"concentrating", "recovering"})
                         ~> (Eligible(t) \/ (t = Review(1) /\ head = 2))
    /\ (state = "interrupted" ~> (task = Code /\ state = "recovering"))
    /\ \A h \in 1..2 : (head = h /\ (request # "none" \/ task = Review(h)))
                         ~> (Review(h) \in done \/ head # h)
    /\ <>Finished
=======================================================================
