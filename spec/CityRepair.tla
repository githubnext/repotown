-------------------------- MODULE CityRepair --------------------------
EXTENDS Integers, FiniteSets

\* One PR. Two repair offers compete for the same seat as independent review.
CONSTANTS MaxRounds, MaxArrivals, Cap
Initial == {1, 2}
Edit(r) == 2 + r
BaseQuality == 6
Maintenance == {2, Edit(1)}
Nonblocking == {2}
Fixers == {"builtin", "custom"}
Workers == Fixers \cup {"reviewer"}

VARIABLES stage, head, quality, created, live, detected, generations, removals,
          jobs, flow, focus, parked, arrivals, charges, debt
ledger == <<created, live, detected, generations, removals>>
pull == <<stage, head, quality, ledger, charges, debt>>
attention == <<flow, focus, parked, arrivals>>
vars == <<pull, jobs, attention>>

Closed == stage \in {"merged", "abandoned"}
Known == live \cap detected
Hidden == live \ detected
Blockers == Known \ Nonblocking
Waiting == stage = "ready" /\ jobs = {} /\ (Blockers = {} \/ head < MaxRounds)
Assigned == jobs # {}
Idle == [kind |-> "idle", left |-> 0]
Paused == Assigned /\ flow # Idle /\ ~parked
Required(j) == IF j.who = "reviewer" THEN "review" ELSE "coding"
Min(a, b) == IF a < b THEN a ELSE b
Max(a, b) == IF a > b THEN a ELSE b
Units(ids) == Cap * Cardinality(ids \ {2}) + Cardinality(ids \cap {2})
Remaining(j) == Cardinality({p \in j.targets \X (1..Cap) : p[2] <= j.left[p[1]]})
Score(all, pending) ==
  LET original == all \cap Initial
      gain == ((100 - BaseQuality) * Cardinality(original \ pending)) \div (1 + Cardinality(original))
      harm == 4 * Cardinality(pending \ Initial)
  IN Max(0, Min(100, BaseQuality + gain - harm))

Init ==
  /\ stage = "new" /\ head = 0 /\ quality = BaseQuality
  /\ created = {} /\ live = {} /\ detected = {}
  /\ generations = 0 /\ removals = 0 /\ charges = 0 /\ debt = 0
  /\ jobs = {} /\ flow = Idle /\ focus = "none" /\ parked = FALSE /\ arrivals = 0

Produce ==
  /\ stage = "new" /\ stage' = "checks"
  /\ created' \in SUBSET Initial /\ live' = created'
  /\ generations' = generations + 1
  /\ UNCHANGED <<head, quality, detected, removals, charges, debt, jobs, attention>>

\* Test tickets are stable: only a new behavior gets its first observation.
Check ==
  LET fresh == IF head = 0 THEN Initial ELSE {Edit(head)} IN
  /\ stage = "checks" /\ stage' = "ready"
  /\ \E hits \in SUBSET (Hidden \cap fresh) : detected' = detected \cup hits
  /\ UNCHANGED <<head, quality, created, live, generations, removals, charges,
                debt, jobs, attention>>

\* An existing personal task may run to a boundary or be parked by a fix.
\* A meeting can instead interrupt a task that already owns the PR.
Arrive ==
  /\ ~Closed /\ flow = Idle /\ arrivals < MaxArrivals
  /\ flow' \in [kind : IF Assigned THEN {"meeting"} ELSE {"coding", "review"}, left : {2}]
  /\ focus' = "none" /\ arrivals' = arrivals + 1 /\ UNCHANGED <<pull, jobs, parked>>
OtherWork ==
  /\ ~parked /\ flow # Idle
  /\ flow' = IF flow.left = 1 THEN Idle ELSE [flow EXCEPT !.left = @ - 1]
  /\ UNCHANGED <<pull, jobs, parked, arrivals, focus>>

\* A rule may choose a single blocker or a batch, not set its work to zero.
Scopes(w) ==
  IF w = "reviewer" THEN {{}}
  ELSE IF flow # Idle THEN {{b} : b \in Blockers}
  ELSE {{b} : b \in Blockers} \cup {Known}
Claim(w, targets) ==
  /\ Waiting
  /\ IF w = "reviewer" THEN Blockers = {} ELSE Known # {} /\ head < MaxRounds
  /\ flow = Idle \/ w \in Fixers
  /\ parked' = (flow # Idle)
  /\ jobs' = jobs \cup {[who |-> w, rev |-> head, targets |-> targets, spent |-> 0,
                         left |-> [i \in targets |-> Units({i})],
                         phase |-> IF w = "reviewer" THEN "review" ELSE "prepare"]}
  /\ UNCHANGED <<pull, flow, arrivals, focus>>

\* Only one PR seat: focus is local to its worker and head. A meeting
\* clears it without resetting either the claim or completed work.
Concentrate(j) ==
  /\ ~Paused /\ j.phase \in {"edit", "review"} /\ focus = "none"
  /\ focus' = Required(j)
  /\ UNCHANGED <<pull, jobs, flow, parked, arrivals>>

EditStep(j, capacity) ==
  LET pending == {i \in j.targets : j.left[i] > 0}
      candidates == IF pending \cap Blockers # {} THEN pending \cap Blockers ELSE pending
      i == CHOOSE b \in candidates : \A c \in candidates : b <= c
      used == Min(capacity, j.left[i])
  IN [j EXCEPT !.left[i] = @ - used, !.spent = @ + used,
               !.phase = IF Remaining(j) = used THEN "verify" ELSE "edit"]
Advance(j, capacity) ==
  /\ ~Paused /\ j.phase # "done"
  /\ (j.phase \in {"edit", "review"} => focus = Required(j))
  /\ LET next == IF j.phase = "edit" THEN EditStep(j, capacity)
                 ELSE [j EXCEPT !.phase = IF @ = "prepare" THEN "edit" ELSE "done",
                                !.spent = @ + 1]
     IN jobs' = (jobs \ {j}) \cup {next}
  /\ UNCHANGED <<pull, attention>>

Review ==
  /\ \E hits \in SUBSET Hidden :
       /\ detected' = detected \cup hits
       /\ stage' = IF hits \ Nonblocking = {} THEN "approved" ELSE "ready"
  /\ UNCHANGED <<head, quality, created, live, generations, removals>>

Revise(j) ==
  /\ head' = head + 1 /\ stage' = "checks"
  /\ \E fixed \in SUBSET j.targets, added \in SUBSET {Edit(head')} :
       /\ removals' = removals + Cardinality(fixed)
       /\ live' = (live \ fixed) \cup added
       /\ created' = created \cup added
       /\ quality' = Score(created', live')
  /\ UNCHANGED <<detected, generations>>

Submit(j) ==
  /\ ~Paused /\ j.phase = "done"
  /\ IF j.who = "reviewer" THEN Review ELSE Revise(j)
  /\ jobs' = {} /\ parked' = FALSE /\ focus' = "none" /\ UNCHANGED <<charges, debt, flow, arrivals>>

Merge ==
  /\ stage = "approved" /\ Blockers = {} /\ stage' = "merged"
  /\ charges' = charges + 1 /\ debt' = debt + Units(live \cap Maintenance)
  /\ UNCHANGED <<head, quality, ledger, jobs, attention>>
Abandon ==
  /\ ~Closed /\ stage # "new" /\ stage' = "abandoned" /\ jobs' = {}
  /\ parked' = FALSE /\ focus' = "none" /\ UNCHANGED <<head, quality, ledger, charges, debt, flow, arrivals>>

Service == Produce \/ Check \/ Merge
           \/ (\E w \in Workers : \E targets \in Scopes(w) : Claim(w, targets))
           \/ (\E j \in jobs : Concentrate(j) \/ (\E capacity \in {1, 2} : Advance(j, capacity)) \/ Submit(j))
           \/ (stage = "ready" /\ Blockers # {} /\ head = MaxRounds /\ Abandon)
Next == Arrive \/ OtherWork \/ Service \/ Abandon \/ (Closed /\ UNCHANGED vars)
Spec == Init /\ [][Next]_vars /\ WF_vars(OtherWork) /\ WF_vars(Service)

Ledger ==
  /\ generations = (IF stage = "new" THEN 0 ELSE 1)
  /\ head \in 0..MaxRounds /\ quality \in 0..100
  /\ created \subseteq (Initial \cup {Edit(r) : r \in 1..head})
  /\ live \subseteq created /\ detected \subseteq created
  /\ (created \ live) \subseteq detected
  /\ removals = Cardinality(created \ live)
  /\ charges = (IF stage = "merged" THEN 1 ELSE 0)
  /\ debt = (IF stage = "merged" THEN Units(live \cap Maintenance) ELSE 0)
  /\ (stage \in {"approved", "merged"} => Blockers = {} /\ jobs = {})

Ownership ==
  /\ Cardinality(jobs) <= 1
  /\ (focus # "none" => ~Paused /\ \E j \in jobs : focus = Required(j))
  /\ (parked => Assigned /\ flow.kind \in {"coding", "review"})
  /\ (Paused => flow.kind = "meeting")
  /\ \A j \in jobs :
       /\ stage = "ready" /\ j.rev = head
       /\ DOMAIN j.left = j.targets
       /\ \A i \in j.targets : j.left[i] \in 0..Units({i})
       /\ j.spent \in 0..(Cap * (2 + MaxRounds) + 2)
       /\ IF j.who = "reviewer"
          THEN /\ Blockers = {} /\ ~parked /\ j.targets = {}
               /\ j.spent = (IF j.phase = "done" THEN 1 ELSE 0)
          ELSE /\ j.targets # {} /\ j.targets \subseteq Known
               /\ (Blockers # {} => j.targets \cap Blockers # {})
               /\ (j.phase \in {"verify", "done"} <=> Remaining(j) = 0)
               /\ j.spent + Remaining(j) = Units(j.targets) +
                    (CASE j.phase = "prepare" -> 0 [] j.phase = "done" -> 2 [] OTHER -> 1)

\* Inspect the old job and observations, not just the post-revision totals.
NoBypass == [][
  /\ (~Assigned /\ Assigned' => \A j \in jobs' :
       j.spent = 0 /\ (j.who \in Fixers => j.phase = "prepare"))
  /\ (Assigned /\ ~Assigned' /\ stage' # "abandoned" =>
       ~Paused /\ \A j \in jobs : j.phase = "done")
  /\ (Assigned /\ Assigned' => \A j \in jobs, k \in jobs' :
       /\ j.who = k.who /\ j.rev = k.rev /\ j.targets = k.targets
       /\ \A i \in j.targets : k.left[i] <= j.left[i]
       /\ j # k => /\ k.spent - j.spent \in 1..2
                   /\ (j.phase \in {"edit", "review"} => ~Paused /\ focus = Required(j))
                   /\ CASE j.phase = "prepare" -> k.phase = "edit" /\ j.left = k.left
                        [] j.phase = "edit" -> k.phase \in {"edit", "verify"}
                        [] OTHER -> j.phase \in {"review", "verify"} /\ k.phase = "done")
  /\ (head' = head /\ stage # "new" => UNCHANGED <<created, live, removals, quality>>)
  /\ detected \subseteq detected']_vars
Revision == [][head' # head =>
  /\ head' = head + 1 /\ stage' = "checks" /\ ~Paused
  /\ \E j \in jobs :
       /\ j.who \in Fixers /\ j.phase = "done" /\ Remaining(j) = 0
       /\ j.spent = 2 + Units(j.targets) /\ (live \ live') \subseteq j.targets
  /\ (live \ live') \subseteq Known /\ detected' = detected
  /\ (live' \ live) = (created' \ created)
  /\ (created' \ created) \subseteq {Edit(head')}
  /\ created \subseteq created']_vars
Continuity == [][
  /\ (Paused /\ ~Closed' => UNCHANGED <<jobs, head>>)
  /\ (parked \/ parked' => flow' = flow)
  /\ (parked /\ ~Assigned' => ~parked')
  /\ (stage' = "approved" /\ stage # "approved" =>
        \E j \in jobs : j.who = "reviewer" /\ j.phase = "done")
  /\ (stage' = "merged" /\ stage # "merged" => stage = "approved" /\ Blockers = {})
  /\ (Closed => UNCHANGED pull)]_vars

Deferred == (Waiting /\ flow # Idle) ~> (Assigned \/ stage = "abandoned")
Progress == Assigned ~> ((\E j \in jobs : j.phase = "done") \/ stage = "abandoned")
Released == Assigned ~> ~Assigned
Resumed == parked ~> (flow = Idle)
ReReview == (stage = "ready" /\ head > 0 /\ Blockers = {}) ~>
            ((\E j \in jobs : j.who = "reviewer" /\ j.phase = "done") \/
             stage \in {"abandoned", "checks"})
Terminal == <>[]Closed
=======================================================================
