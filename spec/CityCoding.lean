-- A branch contains only writes to files in its footprint.
namespace CityCoding

structure File where
  build : Bool
  test : Bool
  use : Bool

abbrev Tree := Nat → File
abbrev Branch := Nat → Option File
def merge (main : Tree) (branch : Branch) : Tree :=
  fun i => (branch i).getD (main i)

theorem untouched (m : Tree) (b : Branch) (i : Nat) (h : b i = none) :
    merge m b i = m i := by simp [merge, h]

theorem lastWriter (m : Tree) (a b : Branch) (i : Nat) (f : File) (h : b i = some f) :
    merge (merge m a) b i = f := by simp [merge, h]

theorem disjoint (m : Tree) (a b : Branch) (h : ∀ i, a i = none ∨ b i = none) :
    merge (merge m a) b = merge (merge m b) a := by
  funext i
  rcases h i with ha | hb
  · simp [merge, ha]
  · simp [merge, hb]

inductive Phase where
  | think | edit | build | test | use | debug | submitted
open Phase

inductive Checks where
  | automated | manual | both
  deriving DecidableEq

def step (p : Phase) (passed retried : Bool) (checks : Checks) : Phase :=
  let failed := if retried then submitted else debug
  match p with
  | think => edit
  | edit => build
  | build => if passed then (if checks = .manual then use else test) else failed
  | test => if passed then (if checks = .both then use else submitted) else failed
  | use => if passed then submitted else failed
  | debug => think
  | submitted => submitted

theorem editRequiresThinking (p : Phase) (ok retry : Bool) (checks : Checks) :
    step p ok retry checks = edit → p = think := by
  cases p <;> cases ok <;> cases retry <;> cases checks <;> simp [step]

theorem testRequiresBuild (p : Phase) (ok retry : Bool) (checks : Checks) :
    step p ok retry checks = test → p = build ∧ ok = true ∧ checks ≠ .manual := by
  cases p <;> cases ok <;> cases retry <;> cases checks <;> simp [step]

theorem manualAfterBuild (retry : Bool) : step build true retry .manual = use := by
  rfl

-- All times are seconds except outstanding remediation principal (minutes).
def overhead (files principal : Nat) := files + (principal + 2) / 3
def checkSeconds (base phases files principal : Nat) :=
  base + phases * overhead files principal

theorem fileGrowth (base phases files added principal : Nat) :
    checkSeconds base phases (files + added) principal =
      checkSeconds base phases files principal + phases * added := by
  unfold checkSeconds overhead
  rw [Nat.add_right_comm files added, Nat.mul_add, Nat.add_assoc]

theorem repayment (base phases files before after : Nat) (h : after ≤ before) :
    checkSeconds base phases files after ≤ checkSeconds base phases files before := by
  apply Nat.add_le_add_left
  apply Nat.mul_le_mul_left
  unfold overhead
  omega

def lostSeconds (seconds retries : Nat) := (seconds - 240) + retries * seconds

theorem retryCost (seconds retries : Nat) :
    lostSeconds seconds (retries + 1) = lostSeconds seconds retries + seconds := by
  simp [lostSeconds, Nat.add_mul, Nat.add_assoc]

def flakePercent (base principal : Nat) := min 99 (base + min 40 (principal / 15))

theorem flakeRisk (base before after : Nat) (h : before ≤ after) :
    flakePercent base before ≤ flakePercent base after ∧ flakePercent base after < 100 := by
  unfold flakePercent
  omega

-- A PR ticket of 50 passes; the independent push ticket of 18 fails only with debt.
example : 50 ≥ flakePercent 15 90 ∧ 18 ≥ flakePercent 15 0 ∧ 18 < flakePercent 15 90 := by
  decide
end CityCoding
