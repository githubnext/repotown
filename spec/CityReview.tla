--------------------------- MODULE CityReview ---------------------------
EXTENDS Naturals, FiniteSets, Sequences
CONSTANTS Humans, Quorum, Budget, Slots
VARIABLES head, seat, paid, votes, changes, fixer, cash, duty, phase, coding, draft
work == <<head, seat, paid, votes, changes, fixer, cash, duty, phase, coding>>
vars == <<work, draft>>
None == [who |-> 0, rev |-> 0]
Init ==
    /\ draft \in BOOLEAN
    /\ head = 1 /\ seat = None /\ votes = {} /\ paid = <<>> /\ cash = Budget
    /\ changes = FALSE /\ fixer = 0
    /\ duty = TRUE /\ coding = {}
    /\ phase = [s \in Slots |-> "empty"]

\* A separate, optional action. No fairness assumption makes a draft ready.
ReadyForReview ==
    /\ draft /\ draft' = FALSE
    /\ UNCHANGED work
Claim(h) ==
    /\ ~draft
    /\ duty /\ cash > 0 /\ seat = None /\ h \notin coding
    /\ ~changes /\ Cardinality(votes) < Quorum /\ h \notin votes /\ h # fixer
    /\ seat' = [who |-> h, rev |-> head] /\ cash' = cash - 1
    /\ UNCHANGED <<head, paid, votes, changes, fixer, duty, phase, coding>>
Settle(approve) ==
    /\ duty /\ seat.rev = head /\ seat # None
    /\ votes' = IF approve THEN votes \cup {seat.who} ELSE votes
    /\ changes' = ~approve
    /\ paid' = Append(paid, [who |-> seat.who, rev |-> head, repair |-> FALSE, yes |-> approve])
    /\ seat' = None
    /\ UNCHANGED <<cash, head, fixer, duty, phase, coding>>
Cancel ==
    /\ seat # None
    /\ seat' = None /\ cash' = cash + 1
    /\ UNCHANGED <<head, paid, votes, changes, fixer, duty, phase, coding>>
\* Allow a stale seat to await cancellation. It can never settle on the new head.
Replace ==
    /\ head = 1 /\ head' = 2 /\ votes' = {}
    /\ changes' = FALSE
    /\ UNCHANGED <<cash, seat, paid, fixer, duty, phase, coding>>
\* A submitted fix is paid regardless of success. Its author cannot approve the new revision.
Repair(h, resolved) ==
    /\ duty /\ changes /\ head = 1 /\ seat = None /\ cash > 0 /\ h \notin coding
    /\ head' = 2 /\ votes' = {} /\ changes' = ~resolved /\ fixer' = h
    /\ paid' = Append(paid, [who |-> h, rev |-> head, repair |-> TRUE, yes |-> FALSE])
    /\ cash' = cash - 1
    /\ UNCHANGED <<seat, duty, phase, coding>>
Free(h) == duty /\ seat.who # h
Code(h) ==
    /\ Free(h)
    /\ coding' = IF h \in coding THEN coding \ {h} ELSE coding \cup {h}
    /\ UNCHANGED <<head, seat, paid, votes, changes, fixer, cash, duty, phase>>
\* Developer 1's autonomous slots. Human interactions are exclusive actions,
\* not additional coding assignments; completion may happen off shift.
Session(s) ==
    /\ (phase[s] = "running" \/ Free(1))
    /\ phase' = [phase EXCEPT ![s] = CASE @ = "empty" -> "running"
          [] @ = "running" -> "ready" [] @ = "ready" -> "empty"]
    /\ UNCHANGED <<head, seat, paid, votes, changes, fixer, cash, duty, coding>>
Shift == duty' = ~duty /\ UNCHANGED <<head, seat, paid, votes, changes, fixer, cash, phase, coding>>
WorkStep == Cancel \/ Replace \/ Shift
        \/ (\E ok \in BOOLEAN : Settle(ok) \/ (\E h \in Humans : Repair(h, ok)))
        \/ (\E h \in Humans : Claim(h) \/ Code(h))
        \/ (\E s \in Slots : Session(s))
Next == ReadyForReview \/ (WorkStep /\ UNCHANGED draft)
Spec == Init /\ [][Next]_vars
Ledger == cash \in 0..Budget /\ cash + Len(paid) + (IF seat = None THEN 0 ELSE 1) = Budget
Policy ==
    /\ (draft => (seat = None /\ votes = {} /\ ~changes /\ paid = <<>>))
    /\ Cardinality({<<paid[i].who, paid[i].rev, paid[i].repair>> : i \in DOMAIN paid}) = Len(paid)
    /\ votes = {paid[i].who : i \in {j \in DOMAIN paid : paid[j].rev = head /\ paid[j].yes}}
    /\ fixer \notin votes /\ seat.who \notin coding
    /\ (changes => (seat = None /\ Cardinality(votes) < Quorum))
    /\ Cardinality(votes) <= Quorum
Payment == [][Len(paid') > Len(paid) =>
    LET entry == paid'[Len(paid')] IN
    /\ duty /\ entry.rev = head /\ Len(paid') = Len(paid) + 1
    /\ IF entry.repair THEN changes /\ entry.who = fixer' /\ head' # head
       ELSE seat.who = entry.who /\ seat.rev = head /\ cash' = cash /\ seat' = None]_vars
OffDuty == [][~duty => (UNCHANGED <<paid, coding>> /\
    (seat' = seat \/ seat' = None) /\
    (\A s \in Slots : phase[s] # "running" => phase'[s] = phase[s]))]_vars
=========================================================================
