--------------------------- MODULE CityClover ----------------------------
EXTENDS Naturals
CONSTANT Generations

\* Zero means disabled or hosted. Positive generations have distinct private
\* keys. A copied bearer key is indistinguishable from the original.
Private(n) == <<"clover", n>>
OtherKeys == {<<"missing", 0>>, <<"join", 0>>, <<"presenter", 0>>, <<"chat", 0>>}
PrivateKeys == {Private(n) : n \in 1..Generations}
VARIABLES generation, links, busy, proposal, safe
vars == <<generation, links, busy, proposal, safe>>
Init ==
    /\ generation = 0
    /\ links = [operator |-> {}, shared |-> {}]
    /\ busy = FALSE
    /\ proposal = FALSE
    /\ safe = TRUE

Launch ==
    /\ generation < Generations
    /\ generation' = generation + 1
    /\ LET invitation == {<<"join", 0>>}
       IN links' = [operator |-> invitation \cup {Private(generation')}, shared |-> invitation]
    /\ busy' = FALSE
    /\ proposal' = FALSE
    /\ UNCHANGED safe

\* One representative chat. The caller can present any key on each turn,
\* even when continuing a chat or using a different listener.
Dispatch(listener, peer, key, originOK, method) ==
    IF listener # "preview" \/ generation = 0 THEN "absent"
    ELSE IF peer # "direct" THEN "forbidden"
    ELSE IF key # Private(generation) THEN "unauthorized"
    ELSE IF ~originOK THEN "forbidden"
    ELSE IF method = "GET" THEN "catalog"
    ELSE IF busy THEN "conflict"
    ELSE "send"

Request(listener, peer, key, originOK, method) ==
    LET result == Dispatch(listener, peer, key, originOK, method)
        owner == /\ listener = "preview" /\ peer = "direct" /\ originOK
                 /\ generation > 0 /\ key[1] = "clover" /\ key[2] = generation
    IN /\ busy' = (busy \/ result = "send")
       /\ UNCHANGED <<generation, links, proposal>>
       /\ safe' = IF owner THEN
                      IF method = "GET" THEN result = "catalog" /\ busy' = busy
                      ELSE IF busy THEN result = "conflict"
                      ELSE result = "send" /\ busy'
                  ELSE result \in {"absent", "forbidden", "unauthorized"} /\ busy' = busy

\* A reply may offer a plan. Creating work is a separate player decision,
\* not an SDK effect or a City RPC. Abstract acceptance and dismissal alike.
Finish ==
    /\ busy
    /\ busy' = FALSE
    /\ proposal' \in {proposal, TRUE}
    /\ UNCHANGED <<generation, links, safe>>
Decide ==
    /\ proposal
    /\ proposal' = FALSE
    /\ UNCHANGED <<generation, links, busy, safe>>

Next ==
    \/ Launch
    \/ Finish
    \/ Decide
    \/ \E listener \in {"preview", "room", "multiplayer"},
          peer \in {"direct", "remote", "forwarded"},
          key \in PrivateKeys \cup OtherKeys, originOK \in BOOLEAN, method \in {"GET", "POST"} :
           Request(listener, peer, key, originOK, method)

LocalAuthority ==
    /\ safe
    /\ (busy \/ proposal) => generation > 0
    /\ links.shared \cap PrivateKeys = {}
    /\ links.operator \cap PrivateKeys = (IF generation = 0 THEN {} ELSE {Private(generation)})
==========================================================================
