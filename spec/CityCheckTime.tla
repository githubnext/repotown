------------------------ MODULE CityCheckTime ------------------------
EXTENDS Naturals
\* One local build, automated test and PR run. Jump to service boundaries.
CONSTANT MaxWait
VARIABLES product, base, suite, phase, quoted, due, elapsed, attempts, lost
vars == <<product, base, suite, phase, quoted, due, elapsed, attempts, lost>>
Suites == {s \in [phases : 0..2, result : {"noTest", "build", "test", "pass"}] :
             (s.phases = 0 => s.result = "noTest") /\ (s.phases = 2 => s.result # "noTest")}
Products == [files : {0, 1, 3}, debt : {0, 1, 3, 30, 90}]
Overhead(p) == p.files + ((p.debt + 2) \div 3)
Seconds(kind, p) == IF kind = "ci" THEN base + suite.phases * Overhead(p)
                    ELSE 60 + Overhead(p)
Init ==
  /\ product \in Products /\ base \in {180, 240, 600} /\ suite \in Suites
  /\ phase = "build" /\ quoted = product /\ due = Seconds(phase, product)
  /\ elapsed = 0 /\ attempts = 0 /\ lost = 0

\* Another merge can add files, borrow or repay without repricing current work.
Merge ==
  /\ phase # "done" /\ product' \in Products /\ product'.files >= product.files
  /\ UNCHANGED <<base, suite, phase, quoted, due, elapsed, attempts, lost>>
Local ==
  /\ phase \in {"build", "test"}
  /\ phase' = IF phase = "build" THEN "test" ELSE "queued"
  /\ elapsed' = due /\ quoted' = product
  /\ due' = IF phase' = "queued" THEN 0 ELSE due + Seconds(phase', product)
  /\ UNCHANGED <<product, base, suite, attempts, lost>>
\* No deadline while waiting. Elapsed becomes the service origin on grant.
Grant ==
  /\ phase = "queued" /\ phase' = "ci"
  /\ \E wait \in 0..MaxWait : elapsed' = elapsed + wait
  /\ due' = elapsed' + Seconds("ci", quoted)
  /\ UNCHANGED <<product, base, suite, quoted, attempts, lost>>
Finish(flake) ==
  /\ phase = "ci" /\ (flake => suite.result = "pass")
  /\ attempts' = attempts + 1 /\ elapsed' = due
  /\ lost' = lost + (IF attempts # 0 THEN due - elapsed
                     ELSE IF due > elapsed + 240 THEN due - elapsed - 240 ELSE 0)
  /\ phase' = IF flake THEN "failed" ELSE "done"
  /\ UNCHANGED <<product, base, suite, quoted, due>>
\* A completed NPC investigation may request a rerun. No fairness assumption on this action.
RequestRerun ==
  /\ phase = "failed" /\ attempts = 1
  /\ phase' = "queued" /\ due' = 0
  /\ UNCHANGED <<product, base, suite, quoted, elapsed, attempts, lost>>
Advance == Local \/ Finish(TRUE) \/ Finish(FALSE)
Settled == phase \in {"done", "failed"}
Next == Merge \/ Advance \/ Grant \/ RequestRerun \/ (Settled /\ UNCHANGED vars)
Spec == Init /\ [][Next]_vars /\ WF_vars(Advance) /\ WF_vars(Grant)
Frozen == CASE Settled -> due = elapsed
            [] phase = "queued" -> due = 0
            [] OTHER -> due = elapsed + Seconds(phase, quoted)
RetryPolicy == /\ attempts <= 2
               /\ (attempts > 1 \/ (phase \in {"queued", "ci"} /\ attempts > 0) \/ phase = "failed") =>
                    suite.phases > 0 /\ suite.result = "pass"
OnlyByRequest == [][Settled /\ ~Settled' => RequestRerun]_vars
Accounting ==
  LET cost == Seconds("ci", quoted) IN
  /\ lost \in Nat
  /\ lost = IF attempts = 0 THEN 0 ELSE attempts * cost - (IF cost < 240 THEN cost ELSE 240)
Requote == [][IF phase' # phase /\ phase \in {"build", "test"}
              THEN quoted' = product ELSE quoted' = quoted]_vars
NoFeedback == [][elapsed' # elapsed \/ phase' # phase => product' = product]_vars
Done == <>[]Settled
=======================================================================
