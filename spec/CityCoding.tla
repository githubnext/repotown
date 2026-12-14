-------------------------- MODULE CityCoding --------------------------
EXTENDS Naturals
\* Two independent developers, each writing one file directly off main.
\* A file records the first failing check, or "ok".
VARIABLES jobs, main, merged
vars == <<jobs, main, merged>>
Devs == 1..2
Files == 1..2
Results == {"ok", "build", "test", "use"}
Init ==
  /\ merged = {}
  /\ main = [i \in Files |-> "ok"]
  /\ jobs \in [Devs -> [phase : {"think"}, file : Files, result : {"ok"}, retry : {FALSE},
                         checks : {"test", "use", "both"}]]

Advance(j) ==
  CASE j.phase = "think" -> "edit"
    [] j.phase = "edit" -> "build"
    [] j.phase = "debug" -> "think"
    [] j.phase = j.result -> IF j.retry THEN "submitted" ELSE "debug"
    [] j.phase = "build" -> IF j.checks = "use" THEN "use" ELSE "test"
    [] j.phase = "test" -> IF j.checks = "both" THEN "use" ELSE "submitted"
    [] OTHER -> "submitted"

Step(d) ==
  LET j == jobs[d] IN
  /\ j.phase # "submitted"
  /\ \E r \in IF j.phase = "edit" THEN Results ELSE {j.result} :
       jobs' = [jobs EXCEPT ![d].phase = Advance(j), ![d].result = r,
                            ![d].retry = j.retry \/ j.phase = "debug"]
  /\ UNCHANGED <<main, merged>>
Coding == \E d \in Devs : Step(d)

\* Optional environment event. CI and review are outside this model.
ExternalMerge(d) ==
  LET j == jobs[d] IN
  /\ j.phase = "submitted" /\ d \notin merged
  /\ main' = [main EXCEPT ![j.file] = j.result]
  /\ merged' = merged \cup {d}
  /\ UNCHANGED jobs
Next == Coding \/ (\E d \in Devs : ExternalMerge(d))
Spec == Init /\ [][Next]_vars /\ WF_vars(Coding)
Ordered == \A d \in Devs :
  /\ (jobs[d].phase \in {"test","use"} => jobs[d].result # "build")
  /\ (jobs[d].phase = "test" => jobs[d].checks # "use")
  /\ (jobs[d].phase = "use" => jobs[d].checks # "test" /\
        (jobs[d].checks = "both" => jobs[d].result # "test"))
  /\ (jobs[d].phase = "debug" => ~jobs[d].retry)
Isolation == [][\A i \in Files : main'[i] # main[i] =>
  \E d \in merged' \ merged : jobs[d].phase = "submitted" /\ jobs[d].file = i /\
                              main'[i] = jobs[d].result]_vars
Done == <>(\A d \in Devs : jobs[d].phase = "submitted")
=======================================================================
