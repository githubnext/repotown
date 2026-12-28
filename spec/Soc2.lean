import Lean.Data.Json

/- Executable, finite evidence semantics. Inputs are data, not generated Lean.
   The adapter, truth of receipts and completeness of capture are outside the proof. -/
namespace Soc2
open Lean

inductive Verdict where
  | supported | gap | violation
  deriving DecidableEq, Repr
open Verdict

def requireEvidence : Option Bool → Verdict
  | some true => supported
  | some false => violation
  | none => gap

def both : Verdict → Verdict → Verdict
  | violation, _ | _, violation => violation
  | gap, _ | _, gap => gap
  | _, _ => supported

theorem supported_iff (a b : Verdict) :
    both a b = supported ↔ a = supported ∧ b = supported := by
  cases a <;> cases b <;> decide

theorem missing_never_masks (a : Verdict) : both a violation = violation := by
  cases a <;> rfl

structure RequiredCheck where
  workflow : String
  job : String
  deriving FromJson

structure Receipt extends RequiredCheck where
  head : String
  conclusion : Option String
  deriving FromJson

def named (check : RequiredCheck) (head : Option String) (jobs : List Receipt) : Verdict :=
  let current := jobs.filter fun j =>
    j.workflow == check.workflow && j.job == check.job && some j.head == head
  if current.any (·.conclusion == some "failure") then violation
  else if !current.isEmpty && current.all (·.conclusion == some "success") then supported
  else gap

theorem aggregate_is_insufficient (check : RequiredCheck) (head : Option String) :
    named check head [] = gap := by rfl

theorem missing_head (check : RequiredCheck) (jobs : List Receipt) :
    named check none jobs = gap := by simp [named]

structure Merge where
  ref : String
  repo : String
  id : String
  atMerge : Bool
  head : Option String
  jobChecks : List Receipt
  checks : Option String
  review : Option String
  author : Option String
  reviewer : Option String
  pin : Option (List String)
  reviewedPin : Option (List String)
  deriving FromJson

def approval (m : Merge) :=
  both (requireEvidence (m.review.map (· == "approved")))
    (requireEvidence (do return (← m.pin) == (← m.reviewedPin)))

def separation (m : Merge) :=
  requireEvidence (do return (← m.author) != (← m.reviewer))

def atGate (m : Merge) (v : Verdict) := if m.atMerge then v else gap

def mergeHead (m : Merge) : Option String :=
  if m.pin.any (fun p => p[1]? == m.head) then m.head else none

theorem unpinned_job (m : Merge) (c : RequiredCheck) (h : m.pin = none) :
    named c (mergeHead m) m.jobChecks = gap := by simp [mergeHead, h, missing_head]

theorem snapshot_is_unknown (m : Merge) (h : m.atMerge = false) (v : Verdict) :
    atGate m v = gap := by simp [atGate, h]

theorem stale (m : Merge) (p q : List String) (hp : m.pin = some p)
    (hq : m.reviewedPin = some q) (hne : p ≠ q) : approval m = violation := by
  have mismatch : (p == q) = false := beq_eq_false_iff_ne.mpr hne
  simp [approval, hp, hq, mismatch, requireEvidence, missing_never_masks]

theorem unpinned (m : Merge) (h : m.pin = none ∨ m.reviewedPin = none) :
    approval m ≠ supported := by
  rcases h with h | h
  · simp [approval, supported_iff, h, requireEvidence]
  · cases hp : m.pin <;> simp [approval, supported_iff, h, hp, requireEvidence]

structure Push where
  ref : String
  repo : String
  head : String
  jobChecks : List Receipt
  checks : Option String
  authorized : Option Bool
  verified : Option Bool
  approved : Option Bool
  linked : Option Bool
  deriving FromJson

def green (checks : Option String) := requireEvidence (checks.map (· == "success"))

-- The direct route has no PR or reviewer premise.
def direct (p : Push) :=
  both (green p.checks) (both (requireEvidence p.authorized)
    (both (requireEvidence p.verified) (both (requireEvidence p.approved) (requireEvidence p.linked))))

theorem direct_requires_all (p : Push) : direct p = supported ↔
    p.checks = some "success" ∧ p.authorized = some true ∧ p.verified = some true ∧
    p.approved = some true ∧ p.linked = some true := by
  have yes (x : Option Bool) : requireEvidence x = supported ↔ x = some true := by
    cases x with
    | none => decide
    | some b => cases b <;> decide
  simp [direct, supported_iff, green, yes, Option.map_eq_some_iff]

structure Delivery where
  ref : String
  output : String
  target : String
  configured : Option (List String)
  failed : Option Bool
  outputs : Option (List (String × String))
  deriving FromJson

def permitted (d : Delivery) := requireEvidence (d.configured.map (·.contains d.output))
def completed (d : Delivery) :=
  both (requireEvidence (d.failed.map (!·)))
    (requireEvidence (d.outputs.map (·.contains (d.output, d.target))))

theorem failed_never_delivers (d : Delivery) (h : d.failed = some true) :
    completed d = violation := by simp [completed, h, requireEvidence, both]

structure Job where
  ref : String
  permissions : Option (List String)
  deriving FromJson

def leastPrivilege (j : Job) :=
  let restricted := ["contents:write", "actions:write", "deployments:write", "packages:write", "pages:write"]
  requireEvidence (j.permissions.map fun ps => !ps.any (restricted.contains ·))

structure Access where
  ref : String
  id : Nat
  repo : String
  right : String
  type : String
  actor : Option String
  subject : Option String
  parents : List Nat
  complete : Bool
  deriving FromJson

-- Newest first. Regranting the delegator does not renew an old delegation.
def grants (history : List Access) (use : Access) :
    Nat → Option String → Option (List Nat) → Bool
  | 0, _, _ | _, none, _ => false
  | n + 1, some who, parents =>
    match history.find? (fun g => g.repo == use.repo && g.right == use.right && g.subject == some who) with
    | none => false
    | some g =>
      (parents.all (·.contains g.id)) &&
      (g.type == "granted" || (g.type == "delegated" && grants history use n g.actor (some g.parents)))

def authority (history : List Access) (use : Access) :=
  if !use.complete || use.actor.isNone then gap
  else if grants history use history.length use.actor none then supported else violation

theorem partial_is_unknown (history : List Access) (use : Access) (h : use.complete = false) :
    authority history use = gap := by simp [authority, h]

structure Edge where
  ref : String
  «from» : String
  to : String
  source : Option Nat
  target : Option Nat
  deriving FromJson

-- In a run graph the next source must be the exact preceding target run.
-- Declared graphs have no run identifiers. Never join different graphs.
def follows (a b : Edge) : Bool := a.to == b.from && a.target == b.source

def returnsTo (graph : List Edge) (origin : String) : Nat → List Edge → List String → Bool
  | 0, _, _ => false
  | _ + 1, [], _ => false
  | n + 1, frontier, visited =>
    frontier.any (·.to == origin) ||
    let seen := frontier.map (·.ref) ++ visited
    let next := graph.filter fun b => !seen.contains b.ref && frontier.any (follows · b)
    returnsTo graph origin n next seen

structure ExpectedChange where
  repo : String
  kind : String
  id : String
  deriving FromJson

structure Period where
  «from» : String
  through : String
  asOf : String
  deriving FromJson

structure Review where
  reviewedOn : String
  authorized : Option Bool
  scopeAccepted : Option Bool
  opinionAccepted : Option Bool
  exceptionsAddressed : Option Bool
  customerControlsMapped : Option Bool
  subservicesAssessed : Option Bool
  deriving FromJson

structure Report where
  «from» : String
  through : String
  review : Option Review
  deriving FromJson

-- The adapter validates a contiguous, ordered set of listed report months.
def listed (period : Period) (reports : List Report) : Verdict :=
  if reports.any (·.from <= period.from) && reports.any (·.through >= period.through)
  then supported else gap

def reviewed (period : Period) : Option Review → Verdict
  | none => gap
  | some r =>
    if r.reviewedOn > period.asOf then gap else
      [r.authorized, r.scopeAccepted, r.opinionAccepted, r.exceptionsAddressed,
       r.customerControlsMapped, r.subservicesAssessed].foldl (fun v b => both v (requireEvidence b)) supported

theorem listing_is_not_review (period : Period) : reviewed period none = gap := by rfl

theorem later_review_is_unknown (p : Period) (r : Review) (h : r.reviewedOn > p.asOf) :
    reviewed p (some r) = gap := by simp [reviewed, h]

structure Policy where
  requiredChecks : List RequiredCheck
  expectedChanges : List ExpectedChange
  ghec : Option Period
  deriving FromJson

structure Artifact where
  schema : String
  policy : Policy
  providerReports : List Report
  gaps : List String
  routes : Option (List (String × String))
  merges : List Merge
  pushes : List Push
  deliveries : List Delivery
  jobs : List Job
  access : List Access
  graphs : List (List Edge)
  deriving FromJson

def result (ref rule : String) (v : Verdict) : List String :=
  [ref, rule, match v with
    | supported => "supported"
    | gap => "gap"
    | violation => "violation"]

def accessResults (events : List Access) :=
  let (_, out) := events.foldl (fun (history, rows) e =>
    if ["granted", "delegated", "revoked"].contains e.type then (e :: history, rows)
    else (history, result e.ref "authority" (authority history e) :: rows)) ([], [])
  out.reverse

def observed (a : Artifact) (c : ExpectedChange) : Bool :=
  if c.kind == "merge" then a.merges.any fun m => m.atMerge && m.repo == c.repo && m.id == c.id
  else a.pushes.any fun p => p.repo == c.repo && p.head == c.id

def evaluate (a : Artifact) : List (List String) :=
  let rows :=
    (a.merges.flatMap fun m =>
      (a.policy.requiredChecks.map fun c => result m.ref "namedCheck" (atGate m (named c (mergeHead m) m.jobChecks))) ++
      [result m.ref "checks" (atGate m (green m.checks)), result m.ref "approval" (atGate m (approval m)),
       result m.ref "separation" (atGate m (separation m))]) ++
    (a.pushes.flatMap fun p =>
      (a.policy.requiredChecks.map fun c => result p.ref "namedCheck" (named c (some p.head) p.jobChecks)) ++
      [result p.ref "checks" (green p.checks), result p.ref "access" (requireEvidence p.authorized),
       result p.ref "signature" (requireEvidence p.verified), result p.ref "gate" (requireEvidence p.approved),
       result p.ref "record" (requireEvidence p.linked)]) ++
    (a.deliveries.flatMap fun d =>
      [result d.ref "output" (permitted d), result d.ref "completion" (completed d)]) ++
    (a.jobs.map fun j => result j.ref "privilege" (leastPrivilege j)) ++ accessResults a.access ++
    (a.graphs.flatMap fun g => g.flatMap fun e =>
      [result e.ref "reentry" (if returnsTo g e.from g.length [e] [] then violation else supported)] ++
      match a.routes with
      | none => []
      | some rs => [result e.ref "route" (requireEvidence (some (rs.contains (e.from, e.to))))])
  let missing := a.policy.expectedChanges.zipIdx.filterMap fun (c, i) =>
    if observed a c then none else some s!"/policy/expectedChanges/{i}"
  let coverage := ((if rows.isEmpty then ["no-observations"] else []) ++ a.gaps ++ missing).map fun s =>
    result s "coverage" gap
  rows ++ coverage ++ match a.policy.ghec with
    | none => []
    | some p =>
      result "/policy/ghec" "providerPeriod" (listed p a.providerReports) ::
        (a.providerReports.zipIdx.map fun (r, i) => result s!"/providerReports/{i}" "providerReview" (reviewed p r.review))

end Soc2

def main (args : List String) : IO Unit := do
  let [path] := args | throw (IO.userError "lean --run spec/Soc2.lean evidence.json")
  let json ← IO.ofExcept (Lean.Json.parse (← IO.FS.readFile path))
  let a : Soc2.Artifact ← IO.ofExcept (Lean.fromJson? json)
  unless a.schema == "repotown.soc2/v2" do throw (IO.userError "Unexpected evidence schema")
  IO.println (Lean.toJson (Soc2.evaluate a)).compress
