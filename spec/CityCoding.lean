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
  | edit | build | test | use | debug | submitted
open Phase

def step (p : Phase) (passed retried manual : Bool) : Phase :=
  let failed := if retried then submitted else debug
  match p with
  | edit => build
  | build => if passed then test else failed
  | test => if passed then (if manual then use else submitted) else failed
  | use => if passed then submitted else failed
  | debug => edit
  | submitted => submitted

theorem testRequiresBuild (p : Phase) (ok retry manual : Bool) :
    step p ok retry manual = test → p = build ∧ ok = true := by
  cases p <;> cases ok <;> cases retry <;> cases manual <;> simp [step]
end CityCoding
