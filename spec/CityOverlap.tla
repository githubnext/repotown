--------------------------- MODULE CityOverlap ---------------------------
EXTENDS Naturals, FiniteSets
CONSTANTS Repos, Paths
Pulls == 1..2
Other(p) == 3 - p
Scopes == [repo : Repos, paths : (SUBSET Paths) \ {{}}]
Revision(s, episode, rev) ==
    [repo |-> s.repo, paths |-> s.paths, episode |-> episode, rev |-> rev]

VARIABLES status, heads, ticket, staged, retry, exposed, charged, charges, work
ledger == <<exposed, charged, charges, work>>
vars == <<status, heads, ticket, staged, retry, ledger>>
\* The tuple position identifies the pull, independent of which merges first.
Pair == <<heads[1], heads[2]>>
Overlap(pair) == pair[1].repo = pair[2].repo /\ pair[1].paths \cap pair[2].paths # {}
Coactive == \A p \in Pulls : status[p] = "open"
Hit == Coactive /\ Overlap(Pair) /\ ticket
Empty == [first |-> 0, hit |-> FALSE]
Init ==
    /\ status = [p \in Pulls |-> "new"]
    /\ \E scope \in [Pulls -> Scopes] :
        heads = [p \in Pulls |-> Revision(scope[p], 1, 1)]
    /\ ticket \in BOOLEAN /\ staged = Empty /\ retry = 0
    /\ exposed = {} /\ charged = {} /\ charges = 0
    /\ work = [p \in Pulls |-> 0]
Open(p) ==
    /\ status[p] = "new" /\ status' = [status EXCEPT ![p] = "open"]
    /\ UNCHANGED <<heads, ticket, staged, retry, ledger>>
Stage(p) ==
    /\ Coactive /\ staged = Empty /\ staged' = [first |-> p, hit |-> Hit]
    /\ UNCHANGED <<status, heads, ticket, retry, ledger>>
Invalidate ==
    /\ staged # Empty /\ staged' = Empty
    /\ UNCHANGED <<status, heads, ticket, retry, ledger>>
Retry ==
    /\ Coactive /\ retry = 0 /\ retry' = 1 /\ staged' = Empty
    /\ UNCHANGED <<status, heads, ticket, ledger>>
Change(p, replacement) ==
    /\ status[p] = "open" /\ heads[p].rev = 1 /\ heads[p].episode = 1
    /\ heads' = [heads EXCEPT ![p] = replacement]
    /\ ticket' \in BOOLEAN /\ staged' = Empty /\ work' = [work EXCEPT ![p] = 0]
    /\ UNCHANGED <<status, retry, exposed, charged, charges>>
Revise(p) == Change(p, Revision(heads[p], 1, 2))
\* External replacement may reuse the branch but starts another episode.
Replace(p) == \E s \in Scopes : Change(p, Revision(s, 2, 1))
Close(p) ==
    /\ status[p] = "open" /\ status' = [status EXCEPT ![p] = "closed"]
    /\ staged' = Empty /\ work' = [work EXCEPT ![p] = 0]
    /\ UNCHANGED <<heads, ticket, retry, exposed, charged, charges>>
Merge(p) ==
    /\ status[p] = "open" /\ work[p] = 0 /\ staged.first \in {0, p}
    /\ status' = [status EXCEPT ![p] = "merged"] /\ staged' = Empty
    /\ exposed' = IF Coactive /\ Overlap(Pair) THEN exposed \cup {Pair} ELSE exposed
    /\ IF (IF staged = Empty THEN Hit ELSE staged.hit)
       THEN /\ charged' = charged \cup {Pair} /\ charges' = charges + 1
            /\ work' = [work EXCEPT ![Other(p)] = @ + 1]
       ELSE UNCHANGED <<charged, charges, work>>
    /\ UNCHANGED <<heads, ticket, retry>>
Next ==
    \/ \E p \in Pulls : Open(p) \/ Stage(p) \/ Revise(p) \/ Replace(p) \/ Close(p) \/ Merge(p)
    \/ Invalidate \/ Retry
    \/ (\A p \in Pulls : status[p] \in {"closed", "merged"}) /\ UNCHANGED vars
Spec == Init /\ [][Next]_vars

SamePath ==
    /\ charged \subseteq exposed /\ \A pair \in exposed : Overlap(pair)
    /\ staged # Empty => Coactive /\ staged.hit = Hit
AtMostOnce ==
    /\ charges = Cardinality(charged)
    /\ \A p \in Pulls : work[p] \in 0..charges /\ (work[p] > 0 => status[p] = "open")
Lands(p) == status[p] = "open" /\ status'[p] = "merged"
MergeOnly == [][
    /\ (exposed' # exposed => Coactive /\ Overlap(Pair) /\ \E p \in Pulls : Lands(p))
    /\ (charges' # charges \/ charged' # charged =>
          Hit /\ \E p \in Pulls : Lands(p))
    /\ \A p \in Pulls :
        /\ (work'[Other(p)] > work[Other(p)] => Lands(p) /\ Hit)
        /\ (Lands(p) /\ Hit => work'[Other(p)] = work[Other(p)] + 1
                                /\ Pair \in charged' /\ charges' = charges + 1)
]_vars
RetryStable == [][Pair' = Pair => ticket' = ticket]_vars
=========================================================================
