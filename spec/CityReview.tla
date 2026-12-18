--------------------------- MODULE CityReview ---------------------------
EXTENDS Naturals, FiniteSets, Sequences
CONSTANTS Humans, Quorums, Routes, Budget, Slots
VARIABLES head, seat, paid, votes, changes, fixer, cash, duty, phase, coding,
          quorum, route, bids, bot, merged, draft
policy == <<quorum, route>>
work == <<head, seat, paid, votes, changes, fixer, cash, duty, phase, coding>>
vars == <<work, policy, bids, bot, merged, draft>>
HumanGoal == IF quorum = 0 /\ route \in {"human", "mixed"} THEN 1 ELSE quorum
BotRequired == route \in {"bot", "mixed"}
InitialBot == IF BotRequired THEN "pending" ELSE "off"
None == [who |-> 0, rev |-> 0]
Init ==
    /\ quorum \in Quorums /\ route \in Routes /\ draft \in BOOLEAN
    /\ bids = {} /\ bot = InitialBot /\ merged = FALSE
    /\ head = 1 /\ seat = None /\ votes = {} /\ paid = <<>> /\ cash = Budget
    /\ changes = FALSE /\ fixer = 0
    /\ duty = TRUE /\ coding = {}
    /\ phase = [s \in Slots |-> "empty"]

\* A separate, optional action. No fairness assumption makes a draft ready.
ReadyForReview ==
    /\ draft /\ draft' = FALSE
    /\ UNCHANGED <<work, policy, bids, bot, merged>>

Eligible(h) ==
    /\ ~draft
    /\ duty /\ cash > 0 /\ seat = None /\ h \notin coding
    /\ ~changes /\ Cardinality(votes) < HumanGoal /\ h \notin votes /\ h # fixer
Propose(h) ==
    /\ Eligible(h) /\ h \notin bids /\ bids' = bids \cup {h}
    /\ UNCHANGED <<work, bot, merged>>
\* All first choices use one snapshot. Abstract over score order but not
\* reservations: only one winner takes the shared seat and its coin.
Arbitrate(h) ==
    /\ h \in bids /\ Eligible(h) /\ bids' = {}
    /\ seat' = [who |-> h, rev |-> head] /\ cash' = cash - 1
    /\ UNCHANGED <<head, paid, votes, changes, fixer, duty, phase, coding, bot, merged>>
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
    /\ changes' = FALSE /\ bot' = InitialBot
    /\ UNCHANGED <<cash, seat, paid, fixer, duty, phase, coding>>
\* A submitted fix is paid regardless of success. Its author cannot approve the new revision.
Repair(h, resolved) ==
    /\ duty /\ changes /\ head = 1 /\ seat = None /\ cash > 0 /\ h \notin coding
    /\ head' = 2 /\ votes' = {} /\ changes' = ~resolved /\ fixer' = h
    /\ bot' = InitialBot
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
BotPost == bot = "pending" /\ bot' = "posted" /\ UNCHANGED work
Notify == bot = "posted" /\ bot' = "notified" /\ UNCHANGED work
Merge ==
    /\ ~changes /\ seat = None /\ Cardinality(votes) >= HumanGoal
    /\ bot # "pending" /\ merged' = TRUE /\ UNCHANGED <<work, bot>>
OutsideBid ==
    \/ Merge
    \/ /\ UNCHANGED merged
       /\ \/ BotPost \/ Replace
          \/ \E h \in Humans, ok \in BOOLEAN : Repair(h, ok)
          \/ /\ UNCHANGED bot
             /\ \/ Cancel \/ Shift
                \/ \E ok \in BOOLEAN : Settle(ok)
                \/ \E h \in Humans : Code(h)
                \/ \E s \in Slots : Session(s)
Next ==
    \/ ReadyForReview
    \/ /\ UNCHANGED <<policy, draft>>
       \* Deliver the notice synchronously: no replacement can receive an
       \* earlier head's post between publication and notification.
       /\ CASE merged -> UNCHANGED vars
            [] bot = "posted" -> Notify /\ UNCHANGED <<merged, bids>>
            [] OTHER -> \/ \E h \in Humans : Propose(h) \/ Arbitrate(h)
                        \/ bids = {} /\ UNCHANGED bids /\ OutsideBid
Spec == Init /\ [][Next]_vars
Ledger == cash \in 0..Budget /\ cash + Len(paid) + (IF seat = None THEN 0 ELSE 1) = Budget
Policy ==
    /\ (draft => (seat = None /\ votes = {} /\ ~changes /\ paid = <<>>))
    /\ Cardinality({<<paid[i].who, paid[i].rev, paid[i].repair>> : i \in DOMAIN paid}) = Len(paid)
    /\ votes = {paid[i].who : i \in {j \in DOMAIN paid : paid[j].rev = head /\ paid[j].yes}}
    /\ fixer \notin votes /\ seat.who \notin coding
    /\ (changes => (seat = None /\ Cardinality(votes) < HumanGoal))
    /\ Cardinality(votes) <= HumanGoal /\ votes \subseteq Humans
    /\ \A h \in bids : Eligible(h)
    /\ (bot = "off") = ~BotRequired
BotCannotVote == [][head' = head /\ bot' # bot =>
                     UNCHANGED <<votes, changes, seat, paid, cash, coding>>]_vars
LosingBidFree == [][bids' # bids =>
    IF bids' # {} THEN UNCHANGED work
    ELSE /\ seat'.who \in bids /\ seat'.rev = head /\ cash' + 1 = cash
         /\ UNCHANGED <<paid, votes, changes, fixer, coding, phase, duty>>]_vars
ProtectedMerge == [][~merged /\ merged' =>
    /\ ~changes /\ seat = None /\ Cardinality(votes) >= quorum
    /\ (route \in {"human", "mixed"} => votes # {})
    /\ (BotRequired => bot = "notified")]_vars
Payment == [][Len(paid') > Len(paid) =>
    LET entry == paid'[Len(paid')] IN
    /\ duty /\ entry.rev = head /\ Len(paid') = Len(paid) + 1
    /\ IF entry.repair THEN changes /\ entry.who = fixer' /\ head' # head
       ELSE seat.who = entry.who /\ seat.rev = head /\ cash' = cash /\ seat' = None]_vars
OffDuty == [][~duty => (UNCHANGED <<paid, coding>> /\
    (seat' = seat \/ seat' = None) /\
    (\A s \in Slots : phase[s] # "running" => phase'[s] = phase[s]))]_vars
=========================================================================
