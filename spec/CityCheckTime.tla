------------------------ MODULE CityCheckTime ------------------------
EXTENDS Naturals
\* One local build, automated test and PR run. Jump to completion boundaries.
VARIABLES product, base, phases, phase, quoted, due, elapsed, attempts, lost
vars == <<product, base, phases, phase, quoted, due, elapsed, attempts, lost>>
Products == [files : {0, 1, 3}, debt : {0, 1, 3, 30, 90}]
Overhead(p) == p.files + ((p.debt + 2) \div 3)
Seconds(kind, p) == IF kind = "ci" THEN base + phases * Overhead(p)
                    ELSE 60 + Overhead(p)
Init ==
  /\ product \in Products /\ base \in {180, 240, 600} /\ phases \in 0..2
  /\ phase = "build" /\ quoted = product /\ due = Seconds(phase, product)
  /\ elapsed = 0 /\ attempts = 0 /\ lost = 0

\* Another merge can add files, borrow or repay without repricing current work.
Merge ==
  /\ phase # "done" /\ product' \in Products /\ product'.files >= product.files
  /\ UNCHANGED <<base, phases, phase, quoted, due, elapsed, attempts, lost>>
Local ==
  /\ phase \in {"build", "test"}
  /\ phase' = IF phase = "build" THEN "test" ELSE "ci"
  /\ elapsed' = due /\ quoted' = product /\ due' = due + Seconds(phase', product)
  /\ UNCHANGED <<product, base, phases, attempts, lost>>
Finish(retry) ==
  /\ phase = "ci" /\ (retry => attempts = 0)
  /\ attempts' = attempts + 1 /\ elapsed' = due
  /\ lost' = lost + (IF attempts # 0 THEN due - elapsed
                     ELSE IF due > elapsed + 240 THEN due - elapsed - 240 ELSE 0)
  /\ phase' = IF retry THEN "ci" ELSE "done"
  /\ due' = IF retry THEN due + Seconds("ci", quoted) ELSE due
  /\ UNCHANGED <<product, base, phases, quoted>>
Advance == Local \/ Finish(TRUE) \/ Finish(FALSE)
Spec == Init /\ [][Merge \/ Advance]_vars /\ WF_vars(Advance)
Frozen == IF phase = "done" THEN due = elapsed
          ELSE due = elapsed + Seconds(phase, quoted)
Accounting ==
  LET cost == Seconds("ci", quoted) IN
  /\ lost \in Nat
  /\ lost = IF attempts = 0 THEN 0 ELSE attempts * cost - (IF cost < 240 THEN cost ELSE 240)
Requote == [][phase' # phase /\ phase \in {"build", "test"} => quoted' = product]_vars
NoFeedback == [][elapsed' # elapsed => product' = product]_vars
Done == <>(phase = "done")
=======================================================================
