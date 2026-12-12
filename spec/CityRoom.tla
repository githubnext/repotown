---------------------------- MODULE CityRoom -----------------------------
EXTENDS Naturals
CONSTANTS Participants, Limit

\* The pipe authenticates the sender. A request may omit its clientId.
\* Model one bound endpoint per participant, after hostRoom routing.
VARIABLES server, safe
vars == <<server, safe>>
Init ==
    /\ server = [watch |-> {}, ack |-> [p \in Participants |-> 0],
                 row |-> <<"initial", 0>>, event |-> "none", revision |-> 1]
    /\ safe = TRUE

\* A transaction stages a changed row and an emit. A reserved event or
\* invalid resulting world rejects the whole batch, not just the last op.
Handle(sender, claim, method, n, kind) ==
    LET id == IF claim = "omitted" THEN sender ELSE claim
        staged == [server EXCEPT !.ack[id] = n]
    IN IF id # sender THEN server
       ELSE IF method = "Watch" THEN
           [server EXCEPT !.watch = @ \cup {id}]
       ELSE IF n <= server.ack[id] THEN server
       ELSE IF kind \in {"reserved", "invalid"} THEN staged
       ELSE [staged EXCEPT !.row = <<id, n>>, !.event = id, !.revision = @ + 1]

\* Check effects against the authenticated participant, independently of
\* the identity used for dispatch. Include positive obligations so that
\* denying every request cannot satisfy the model.
Allowed(sender, claim, method, n, kind, result) ==
    IF claim \notin {sender, "omitted"} THEN result = server
    ELSE IF method = "Watch" THEN result = [server EXCEPT !.watch = @ \cup {sender}]
    ELSE IF n <= server.ack[sender] THEN result = server
    ELSE /\ result.watch = server.watch
         /\ result.ack = [server.ack EXCEPT ![sender] = n]
         /\ IF kind = "valid" THEN
                /\ result.row = <<sender, n>>
                /\ result.event = sender
                /\ result.revision = server.revision + 1
            ELSE <<result.row, result.event, result.revision>> =
                 <<server.row, server.event, server.revision>>

Call(sender, claim, method, n, kind) ==
    LET result == Handle(sender, claim, method, n, kind)
    IN /\ server' = result
       /\ safe' = Allowed(sender, claim, method, n, kind, result)

Next ==
    \E sender \in Participants, claim \in Participants \cup {"omitted"} :
        \/ Call(sender, claim, "Watch", 0, "valid")
        \/ \E n \in 1..Limit, kind \in {"valid", "reserved", "invalid"} :
               Call(sender, claim, "Transact", n, kind)

Authority == safe /\ server.watch \subseteq Participants
==========================================================================
