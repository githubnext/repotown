--------------------------- MODULE CityClover ----------------------------
EXTENDS Naturals
CONSTANT Generations

\* Zero means disabled or hosted. Positive generations have distinct private
\* keys. A copied bearer key is indistinguishable from the original.
\* Model the union of enabled local profiles. In presenter mode the city
\* API uses the presenter key in place of a single-player city key.
Scopes == {"clover", "models", "city", "presenter"}
OtherKeys == {<<"missing", 0>>, <<"join", 0>>, <<"chat", 0>>}
Issued(n) == {<<scope, n>> : scope \in Scopes}
PrivateKeys == UNION {Issued(n) : n \in 1..Generations}
Calls == {"catalog", "chat", "models", "state", "action", "presenterState", "task", "lookup"}
Scope(call) ==
    CASE call \in {"catalog", "chat"} -> "clover"
      [] call = "models" -> "models"
      [] call \in {"presenterState", "task"} -> "presenter"
      [] OTHER -> "city"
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
       IN links' = [operator |-> invitation \cup Issued(generation'), shared |-> invitation]
    /\ busy' = FALSE
    /\ proposal' = FALSE
    /\ UNCHANGED safe

\* One representative chat. The caller can present any key on each turn,
\* even when continuing a chat or using a different listener.
Dispatch(listener, peer, key, originOK, call) ==
    IF listener = "room" /\ call = "lookup" THEN "anonymous"
    ELSE IF listener # "preview" \/ generation = 0 \/ call = "lookup" THEN "absent"
    ELSE IF peer # "direct" \/ ~originOK THEN "forbidden"
    ELSE IF key # <<Scope(call), generation>> THEN "unauthorized"
    ELSE IF call = "catalog" THEN "catalog"
    ELSE IF call # "chat" THEN "gh"
    ELSE IF busy THEN "conflict"
    ELSE "send"

Request(listener, peer, key, originOK, call) ==
    LET result == Dispatch(listener, peer, key, originOK, call)
        permitted == CASE key[1] = "city" -> {"state", "action"}
                       [] key[1] = "presenter" -> {"presenterState", "task"}
                       [] key[1] = "clover" -> {"catalog", "chat"}
                       [] key[1] = "models" -> {"models"}
                       [] OTHER -> {}
        owner == /\ listener = "preview" /\ peer = "direct" /\ originOK
                 /\ generation > 0 /\ key[2] = generation /\ call \in permitted
    IN /\ busy' = (busy \/ result = "send")
       /\ UNCHANGED <<generation, links, proposal>>
       /\ safe' = IF call = "lookup" /\ listener = "room" THEN result = "anonymous" /\ busy' = busy
                  ELSE IF owner THEN
                      IF call = "catalog" THEN result = "catalog" /\ busy' = busy
                      ELSE IF call # "chat" THEN result = "gh" /\ busy' = busy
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
          key \in PrivateKeys \cup OtherKeys, originOK \in BOOLEAN, call \in Calls :
           Request(listener, peer, key, originOK, call)

LocalAuthority ==
    /\ safe
    /\ (busy \/ proposal) => generation > 0
    /\ links.shared \cap PrivateKeys = {}
    /\ links.operator \cap PrivateKeys = (IF generation = 0 THEN {} ELSE Issued(generation))
==========================================================================
