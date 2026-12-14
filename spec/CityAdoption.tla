-------------------------- MODULE CityAdoption --------------------------
EXTENDS Naturals, FiniteSets

\* One id per parcel, not per run or destination. The two factories may
\* finish in any order. A restored PR starts as delivered in a fresh ledger.
Effects == {"pr", "issue", "comment", "enqueue"}
Proposals == {"pr", "issue"}
Scopes == {"town", "a", "b"}
Owner(e) == IF e \in {"pr", "comment"} THEN "a" ELSE "b"
Outcomes == {"human", "fallback", "rejected", "unknown"}
Applied == Outcomes \cup {"pending"}
Fields == Outcomes \cup {"delivered"}
Empty == [s \in Scopes |-> [k \in Fields |-> 0]]
Inc(book, e, k) ==
    [book EXCEPT !["town"][k] = @ + 1, ![Owner(e)][k] = @ + 1]

VARIABLES phase, book, ready, observed
vars == <<phase, book, ready, observed>>
Init ==
    /\ phase = [e \in Effects |-> "transit"]
    /\ book = Empty /\ ready = FALSE
    /\ observed = [e \in Proposals |-> "open"]

Cancel(e) ==
    /\ phase[e] = "transit"
    /\ phase' = [phase EXCEPT ![e] = "cancelled"]
    /\ UNCHANGED <<book, ready, observed>>
Deliver(e) ==
    /\ phase[e] = "transit"
    /\ LET state == CASE e \in Proposals -> "pending"
                      [] e = "comment" -> "fallback"
                      [] OTHER -> "unknown"
           delivered == Inc(book, e, "delivered")
       IN /\ phase' = [phase EXCEPT ![e] = state]
          /\ book' = IF state = "pending" THEN delivered ELSE Inc(delivered, e, state)
    /\ UNCHANGED <<ready, observed>>

\* A decision can preempt the sampled outcome. "missing" includes a
\* closed issue without an observed reason. Blocked PRs need not progress.
Observe(e, decision) ==
    /\ phase[e] = "pending" /\ observed[e] = "open"
    /\ observed' = [observed EXCEPT ![e] = decision]
    /\ UNCHANGED <<phase, book, ready>>
Settle(e, sample) ==
    /\ phase[e] = "pending"
    /\ LET result == CASE observed[e] = "open" -> sample
                       [] observed[e] = "missing" -> "unknown"
                       [] OTHER -> observed[e]
       IN /\ (e = "pr" /\ observed[e] = "open" /\ result = "human" => ready)
          /\ phase' = [phase EXCEPT ![e] = result]
          /\ book' = Inc(book, e, result)
    /\ UNCHANGED <<ready, observed>>
Resume ==
    /\ phase["pr"] = "pending"
    /\ phase' = [e \in Effects |-> IF e = "pr" THEN "pending" ELSE "cancelled"]
    /\ book' = Inc(Empty, "pr", "delivered")
    /\ UNCHANGED <<ready, observed>>
Next ==
    \/ \E e \in Effects : Cancel(e) \/ Deliver(e)
    \/ \E e \in Proposals :
          \/ \E d \in {"human", "rejected", "missing"} : Observe(e, d)
          \/ \E d \in {"human", "rejected"} : Settle(e, d)
    \/ ready' = ~ready /\ UNCHANGED <<phase, book, observed>>
    \/ Resume
Spec == Init /\ [][Next]_vars

\* Recount independently from per-effect evidence, including the denominator.
Count(s, states) ==
    Cardinality({e \in Effects : (s = "town" \/ Owner(e) = s) /\ phase[e] \in states})
Ledger == \A s \in Scopes :
    LET b == book[s]
        adopted == b.human + b.fallback
        decided == adopted + b.rejected
    IN /\ b.delivered = Count(s, Applied)
       /\ \A k \in Outcomes : b[k] = Count(s, {k})
       /\ b.delivered = decided + b.unknown + Count(s, {"pending"})
       /\ decided = Count(s, {"human", "fallback", "rejected"})
       /\ adopted <= decided
Evidence ==
    /\ phase["comment"] \notin {"human", "pending", "rejected"}
    /\ phase["enqueue"] \notin {"human", "fallback", "pending", "rejected"}
    /\ \A e \in Proposals :
        /\ phase[e] # "fallback"
        /\ (phase[e] \in Outcomes /\ observed[e] # "open" =>
             phase[e] = IF observed[e] = "missing" THEN "unknown" ELSE observed[e])
MergeGate == [][phase["pr"] = "pending" /\ phase'["pr"] = "human" =>
                 ready \/ observed["pr"] = "human"]_vars
=========================================================================
