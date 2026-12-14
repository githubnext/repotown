------------------------- MODULE PolicyGovernance -------------------------
EXTENDS Naturals
\* PLANNED design (V16-V20), not implemented: champion-challenger replacement,
\* rollback drills, holdout retirement, revalidation and exploratory synthesis.
\* Gates V1-V11 and qualify are one Evaluate step on an independent holdout.
CONSTANTS Revs, Syn, Holdouts, MaxEnv, Utility, None
VARIABLES st, qby, qenv, won, seen, env, champ, fb, serve
vars == <<st, qby, qenv, won, seen, env, champ, fb, serve>>
others == <<qby, qenv, won, seen, env, champ, fb, serve>>
All == Revs \cup Syn

Deployed == {"Qualified", "Shadow", "Active"}
\* V20 synthesis entries are exploratory: they may suggest hypotheses, never qualify.
Kind(r) == IF r \in Syn THEN "exploratory" ELSE "confirmatory"
\* A superseded champion stays a fallback until retired, faulted or expired.
Valid(r) == st[r] \in Deployed \cup {"Deprecated"} /\ qenv[r] = env
Rescue(r) == IF fb \notin {None, r} /\ Valid(fb) THEN fb ELSE Utility

Init ==
  /\ st = [r \in All |-> "Candidate"] /\ qby = [r \in All |-> None]
  /\ qenv = [r \in All |-> None] /\ won = [r \in All |-> None]
  /\ seen = {} /\ env = 0 /\ champ = None /\ fb = None /\ serve = Utility

\* Final evaluation on an unseen holdout. Seeing its results exposes the holdout.
Evaluate(r, h, ok) ==
  /\ Kind(r) = "confirmatory" /\ st[r] \in {"Candidate", "Requalify"} /\ h \notin seen
  /\ st' = [st EXCEPT ![r] = IF ok THEN "Qualified" ELSE "Rejected"]
  /\ qby' = [qby EXCEPT ![r] = IF ok THEN h ELSE @]
  /\ qenv' = [qenv EXCEPT ![r] = IF ok THEN env ELSE @]
  /\ seen' = seen \cup {h}
  /\ UNCHANGED <<won, env, champ, fb, serve>>
\* V18: test results that influenced development retire the set as a holdout.
Leak(h) == h \notin seen /\ seen' = seen \cup {h}
  /\ UNCHANGED <<st, qby, qenv, won, env, champ, fb, serve>>
\* V16 paired comparison with the serving revision. A win is evidence, not promotion.
Challenge(r, ok) ==
  /\ serve \in All \ {r} /\ st[r] \in {"Qualified", "Shadow"}
  /\ won' = [won EXCEPT ![r] = IF ok THEN serve ELSE None]
  /\ st' = IF ok THEN st ELSE [st EXCEPT ![r] = "Rejected"]
  /\ UNCHANGED <<qby, qenv, seen, env, champ, fb, serve>>
Shadow(r) == st[r] = "Qualified" /\ st' = [st EXCEPT ![r] = "Shadow"] /\ UNCHANGED others
\* Explicit operator step. The superseded champion becomes the fallback.
Promote(r) ==
  /\ st[r] = "Shadow" /\ Valid(r) /\ (serve = Utility \/ won[r] = serve)
  /\ st' = [x \in All |-> IF x = r THEN "Active" ELSE IF x = champ THEN "Deprecated" ELSE st[x]]
  /\ fb' = IF champ = None THEN fb ELSE champ
  /\ champ' = r /\ serve' = r
  /\ UNCHANGED <<qby, qenv, won, seen, env>>
\* V17: a failed drill or runtime constraint quarantines the revision. Its cohort
\* falls back to the last superseded champion, or the policy is disabled.
Fault(r) ==
  /\ Valid(r)
  /\ st' = [st EXCEPT ![r] = "Quarantined"]
  /\ champ' = IF champ = r THEN None ELSE champ
  /\ serve' = IF serve = r THEN Rescue(r) ELSE serve
  /\ UNCHANGED <<qby, qenv, won, seen, env, fb>>
\* V19: an engine, feature-schema or contributions change expires qualification.
Upgrade ==
  /\ env < MaxEnv /\ env' = env + 1
  /\ st' = [x \in All |-> IF st[x] \in Deployed THEN "Requalify" ELSE st[x]]
  /\ champ' = None /\ serve' = Utility
  /\ UNCHANGED <<qby, qenv, won, seen, fb>>
\* V18 retires a superseded revision unless it is the serving fallback.
Retire(r) == st[r] = "Deprecated" /\ r # serve
  /\ st' = [st EXCEPT ![r] = "Retired"] /\ UNCHANGED others

Next ==
  \/ \E r \in All : Shadow(r) \/ Promote(r) \/ Fault(r) \/ Retire(r)
  \/ \E r \in All, ok \in BOOLEAN : Challenge(r, ok) \/ \E h \in Holdouts : Evaluate(r, h, ok)
  \/ \E h \in Holdouts : Leak(h)
  \/ Upgrade
Spec == Init /\ [][Next]_vars

\* Only the champion or a still-valid fallback decides; one Active revision.
Serving ==
  /\ champ # None => st[champ] = "Active" /\ serve = champ
  /\ serve # Utility => Valid(serve)
  /\ \A r \in All : st[r] = "Active" => r = champ
\* Each holdout qualified at most one revision and is exposed from then on.
Distinct == \A r, x \in All : qby[r] # None => qby[r] \in seen /\ (x # r => qby[x] # qby[r])
Expiry == \A r \in All : st[r] \in Deployed => qenv[r] = env
Synthesis == \A s \in Syn : st[s] \notin Deployed \cup {"Deprecated"} /\ serve # s

Exposed == [][seen \subseteq seen']_vars
\* A qualification is granted only on a holdout nobody has seen.
FreshHoldout == [][\A r \in All : qby'[r] # qby[r] => qby'[r] \notin seen]_vars
\* Active is entered only by Promote, from Shadow, after beating the incumbent.
NoAutoPromotion == [][\A r \in All : st'[r] = "Active" /\ st[r] # "Active" => Promote(r)]_vars
Replacement == [][\A r \in All : st'[r] = "Active" /\ st[r] # "Active" =>
  /\ st[r] = "Shadow" /\ qby[r] # None /\ qenv[r] = env
  /\ serve = Utility \/ won[r] = serve]_vars
Rollback == [][serve' # serve /\ serve' # Utility => serve' \in {champ', fb}]_vars
===========================================================================
