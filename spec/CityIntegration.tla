------------------------ MODULE CityIntegration ------------------------
EXTENDS Naturals, Sequences, FiniteSets
CONSTANTS Entries, Credits, Slots, MinMerge, MaxMerge, Fill, Timeout, Horizon, Closed
Ids == 1..Entries
VARIABLES todo, waiting, queue, heads, groups, issued, slots, clock, fill,
          base, wrote, landed, charged, cost, meter
vars == <<todo, waiting, queue, heads, groups, issued, slots, clock, fill,
          base, wrote, landed, charged, cost, meter>>
Take(s, n) == SubSeq(s, 1, n)
Drop(s, n) == SubSeq(s, n + 1, Len(s))
RemoveAt(s, i) == Take(s, i - 1) \o Drop(s, i)
Members(s) == {s[i] : i \in DOMAIN s}
H(p) == <<p, heads[p]>>
Prefix(i) == [j \in 1..i |-> H(queue[j])]
Serials(gs) == {gs[i].id : i \in DOMAIN gs}
Running == {r.id : r \in slots}
Due == {r.id : r \in {s \in slots : s.due = clock}}
Keep(gs) == {r \in slots : r.id = 0 \/ r.id \in Serials(gs)}
Green(gs, i) == i \in DOMAIN gs /\ gs[i].phase = "green"
Building == {i \in DOMAIN groups : ~Green(groups, i)}
K == Cardinality({i \in 1..MaxMerge : \A j \in 1..i : Green(groups, j)})
CanLand == K >= MinMerge \/ (K > 0 /\ clock >= fill)
CanBuild == Cardinality(Building) < Credits /\
            (Len(groups) < Len(queue) \/ waiting # <<>>)
Queued == {i \in Building : groups[i].phase = "queued"}
CanGrant == Cardinality(slots) < Slots /\ Queued # {}
Expired == {i \in Building : groups[i].expires <= clock /\ groups[i].id \notin Due}
Settled == Due = {} /\ Expired = {}

\* Input order breaks symmetry among otherwise identical pulls. Serial 0
\* is unrelated PR CI already occupying a runner, not a build credit.
Init ==
    /\ todo = IF Closed THEN <<>> ELSE [i \in Ids |-> i]
    /\ waiting = IF Closed THEN [i \in Ids |-> i] ELSE <<>>
    /\ queue = <<>> /\ heads = [p \in Ids |-> 1]
    /\ groups = <<>> /\ issued = 0 /\ slots = {[id |-> 0, due |-> 1]}
    /\ clock = 0 /\ fill = 0 /\ base = 0 /\ wrote = FALSE
    /\ landed = <<>> /\ charged = {} /\ cost = 0
    /\ meter = [grants |-> 1, revoked |-> 0, occupied |-> 0, idle |-> 0]
Retire == meter' = [meter EXCEPT !.revoked = @ + Cardinality((Running \ Due) \ {r.id : r \in slots'})]
Request ==
    /\ todo # <<>> /\ waiting' = Append(waiting, Head(todo)) /\ todo' = Tail(todo)
    /\ UNCHANGED <<queue, heads, groups, issued, slots, clock, fill, base, wrote, landed, charged, cost, meter>>
Dispatch ==
    /\ Settled /\ CanBuild /\ ~CanLand
    /\ IF Len(groups) = Len(queue)
       THEN queue' = Append(queue, Head(waiting)) /\ waiting' = Tail(waiting)
       ELSE UNCHANGED <<waiting, queue>>
    /\ issued' = issued + 1
    /\ \E phase \in (IF Closed THEN {"queued"} ELSE {"queued", "missing"}) :
        groups' = Append(groups, [id |-> issued', base |-> base, phase |-> phase,
                                 prefix |-> [j \in 1..(Len(groups)+1) |-> H(queue'[j])],
                                 expires |-> clock + Timeout])
    /\ UNCHANGED <<todo, heads, slots, clock, fill, base, wrote, landed, charged, cost, meter>>
Grant ==
    /\ Settled /\ CanGrant /\ ~CanLand
    /\ meter' = [meter EXCEPT !.grants = @ + 1]
    /\ LET i == CHOOSE j \in Queued : \A k \in Queued : j <= k
       IN /\ groups' = [groups EXCEPT ![i].phase = "running"]
          /\ \E ticks \in 1..2 :
              slots' = slots \cup {[id |-> groups[i].id, due |-> clock + ticks]}
    /\ UNCHANGED <<todo, waiting, queue, heads, issued, clock, fill, base, wrote, landed, charged, cost>>

\* Charge all simultaneous completions first, even if an earlier failure
\* or timeout cancels their evidence. Success wins an exact deadline tie.
Passes == [i \in DOMAIN groups |->
    IF groups[i].id \in Due THEN [groups[i] EXCEPT !.phase = "green"] ELSE groups[i]]
Finish ==
    /\ ~Settled
    /\ charged' = charged \cup Due /\ cost' = cost + Cardinality(Due)
    /\ LET failures == IF Closed THEN {} ELSE {i \in Building : groups[i].id \in Due}
       IN \E cut \in (failures \cup Expired \cup {Len(groups)+1}) :
          /\ \A j \in Expired : cut <= j
          /\ groups' = Take(Passes, cut - 1)
          /\ queue' = IF cut \in DOMAIN groups THEN RemoveAt(queue, cut) ELSE queue
    /\ slots' = {r \in Keep(groups') : r.id \notin Due}
    /\ Retire
    /\ fill' = IF ~Green(groups', 1) THEN 0
               ELSE IF Green(groups, 1) THEN fill ELSE clock + Fill
    /\ UNCHANGED <<todo, waiting, heads, issued, clock, base, wrote, landed>>

\* Retire the tail and invalidate its entire dependent suffix. A replacement
\* may make a fresh request but never inherits the old head's position.
Remove(i, replace) ==
    /\ ~Closed /\ Settled /\ i \in DOMAIN queue
    /\ LET p == queue[i] IN
       /\ replace => (\A q \in Ids : heads[q] = 1)
       /\ heads' = IF replace THEN [heads EXCEPT ![p] = 2] ELSE heads
       /\ todo' = IF replace THEN Append(todo, p) ELSE todo
    /\ queue' = RemoveAt(queue, i)
    /\ groups' = IF i <= Len(groups) THEN Take(groups, i-1) ELSE groups
    /\ fill' = IF i = 1 THEN 0 ELSE fill
    /\ slots' = Keep(groups')
    /\ Retire
    /\ UNCHANGED <<waiting, issued, clock, base, wrote, landed, charged, cost>>
Invalidate ==
    /\ ~Closed /\ Settled /\ ~wrote /\ groups # <<>>
    /\ wrote' = TRUE /\ base' = base + 1
    /\ groups' = <<>> /\ slots' = Keep(<<>>) /\ fill' = 0
    /\ Retire
    /\ UNCHANGED <<todo, waiting, queue, heads, issued, clock, landed, charged, cost>>

\* Promotion is atomic with landing: preserve the run id and strip exactly
\* the tested prefix, including from queued and still-running builds.
Promote(g, n) == [g EXCEPT !.base = base + 1, !.prefix = Drop(@, n)]
Commit ==
    /\ Settled /\ CanLand
    /\ landed' = landed \o Prefix(K) /\ queue' = Drop(queue, K)
    /\ groups' = [i \in 1..(Len(groups)-K) |-> Promote(groups[i+K], K)]
    /\ base' = base + 1 /\ fill' = IF Green(groups', 1) THEN clock + Fill ELSE 0
    /\ UNCHANGED <<todo, waiting, heads, issued, slots, clock, wrote, charged, cost, meter>>
Tick ==
    /\ Settled /\ ~CanLand /\ ~CanBuild /\ ~CanGrant /\ clock < Horizon
    /\ clock' = clock + 1
    /\ meter' = [meter EXCEPT !.occupied = @ + Cardinality(slots), !.idle = @ + (Slots - Cardinality(slots))]
    /\ UNCHANGED <<todo, waiting, queue, heads, groups, issued, slots, fill, base, wrote, landed, charged, cost>>
\* Late delivery for an invalidated generation is discarded, never applied
\* to the same tail's new run.
StaleResult ==
    /\ \E serial \in 1..issued : serial \notin Serials(groups) /\ serial \notin charged
    /\ UNCHANGED vars
Next ==
    \/ Request \/ Dispatch \/ Grant \/ Finish \/ Commit \/ Tick
    \/ \E i \in DOMAIN queue, replace \in BOOLEAN : Remove(i, replace)
    \/ Invalidate \/ StaleResult
    \/ clock = Horizon /\ Settled /\ UNCHANGED vars
Spec == Init /\ [][Next]_vars
Fair == Spec /\ WF_vars(Dispatch) /\ WF_vars(Grant) /\ WF_vars(Finish)
             /\ WF_vars(Tick) /\ WF_vars(Commit)
Drains == <>(Len(landed) = Entries)

Capacity ==
    /\ clock \in 0..Horizon /\ Cardinality(Building) <= Credits
    /\ meter.occupied + meter.idle = clock * Slots
    /\ meter.grants = cost + meter.revoked + Cardinality(slots)
    /\ Cardinality(slots) <= Slots /\ Cardinality(Running) = Cardinality(slots)
    /\ Running \ {0} = {groups[i].id : i \in {j \in Building : groups[j].phase = "running"}}
    /\ IF Green(groups, 1) THEN fill \in 1..(clock + Fill) ELSE fill = 0
UniquePrefix ==
    LET live == todo \o waiting \o queue IN
    /\ heads \in [Ids -> 1..2] /\ Cardinality(Members(live)) = Len(live)
    /\ Len(groups) <= Len(queue) /\ Cardinality(Serials(groups)) = Len(groups)
    /\ Members(live) \cap {landed[i][1] : i \in DOMAIN landed} = {}
CurrentEvidence == \A i \in DOMAIN groups :
    /\ groups[i].base = base /\ groups[i].prefix = Prefix(i)
    /\ Green(groups, i) = (groups[i].id \in charged)
Once ==
    /\ Cardinality({landed[i][1] : i \in DOMAIN landed}) = Len(landed)
    /\ cost = Cardinality(charged) /\ charged \cap Running = {}
PrefixOnly == [][landed' # landed =>
    LET n == Len(landed') - Len(landed) IN
    /\ n \in 1..MaxMerge /\ (n >= MinMerge \/ clock >= fill)
    /\ (n = MaxMerge \/ ~Green(groups, n+1))
    /\ landed' = landed \o Prefix(n) /\ queue' = Drop(queue, n)
    /\ \A i \in 1..n : Green(groups, i) /\ groups[i].prefix = Prefix(i)
                       /\ groups[i].base = base /\ groups[i].id \in charged
]_vars
NoStaleCommit == [][
    /\ charged' \ charged \subseteq Due
    \* Even an already-green serial cannot be reassigned to a rebuilt
    \* suffix. Only a real landing may shorten its tested composition.
    /\ \A j \in DOMAIN groups' :
        LET n == Len(landed') - Len(landed)
            g == groups'[j]
        IN IF g.id > issued THEN g.id = issued' /\ g.phase # "green"
           ELSE /\ j+n \in DOMAIN groups /\ g.id = groups[j+n].id
                /\ g.prefix = Drop(groups[j+n].prefix, n)
                /\ g.base = (IF n = 0 THEN groups[j+n].base ELSE groups[j+n].base + 1)
    /\ (landed' # landed => base' = base + 1 /\ Settled)
    /\ (base' # base /\ landed' = landed => groups' = <<>>)
]_vars
=========================================================================
