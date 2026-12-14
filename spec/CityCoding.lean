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
end CityCoding
