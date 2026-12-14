-------------------------- MODULE CityCoding --------------------------
EXTENDS Naturals
\* Two independent developers, each writing one file directly off main.
\* A file records the first failing check, or "ok".
VARIABLES main, jobs
vars == <<main, jobs>>
Devs == 1..2
Files == 1..2
Results == {"ok", "build", "test", "use"}
Init ==
  /\ main = [i \in Files |-> "ok"]
  /\ jobs \in [Devs -> [phase : {"edit"}, file : Files, result : {"ok"}, retry : {FALSE}, manual : BOOLEAN]]

Advance(j) ==
  CASE j.phase = "edit" -> "build"
    [] j.phase = "debug" -> "edit"
    [] j.phase = "submitted" -> "merged"
    [] j.phase = j.result -> IF j.retry THEN "submitted" ELSE "debug"
    [] j.phase = "build" -> "test"
    [] j.phase = "test" -> IF j.manual THEN "use" ELSE "submitted"
    [] OTHER -> "submitted"

Step(d) ==
  LET j == jobs[d] IN
  /\ j.phase # "merged"
  /\ \E r \in IF j.phase = "edit" THEN Results ELSE {j.result} :
       jobs' = [jobs EXCEPT ![d].phase = Advance(j), ![d].result = r,
                            ![d].retry = j.retry \/ j.phase = "debug"]
  /\ main' = IF j.phase = "submitted" THEN [main EXCEPT ![j.file] = j.result] ELSE main
Next == \E d \in Devs : Step(d)
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
Ordered == \A d \in Devs :
  /\ (jobs[d].phase \in {"test","use"} => jobs[d].result # "build")
  /\ (jobs[d].phase = "use" => jobs[d].manual /\ jobs[d].result # "test")
  /\ (jobs[d].phase = "debug" => ~jobs[d].retry)
Isolation == [][\A i \in Files : main'[i] # main[i] =>
  \E d \in Devs : jobs[d].phase = "submitted" /\ jobs[d].file = i /\
                  jobs'[d].phase = "merged" /\ main'[i] = jobs[d].result]_vars
Done == <>(\A d \in Devs : jobs[d].phase = "merged")
=======================================================================
