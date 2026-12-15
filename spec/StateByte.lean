-- Semantics after StateByte validation: bounds are filled in, domains checked,
-- and each row's input interval is restricted to its event's domain.
namespace StateByte

inductive Value where
  | name (s : String)
  | flag (b : Bool)
  | number (n : Int)
  deriving DecidableEq

structure Interval where
  lo : Int
  hi : Int

def Interval.contains (r : Interval) (n : Int) : Prop := r.lo ≤ n ∧ n ≤ r.hi

-- Two numbers on the same side of both cuts agree on the inclusive test.
theorem sameCell (r : Interval) (x y : Int)
    (lower : r.lo ≤ x ↔ r.lo ≤ y) (upper : r.hi + 1 ≤ x ↔ r.hi + 1 ≤ y) :
    r.contains x ↔ r.contains y := by
  unfold Interval.contains
  omega

inductive Test where
  | equal (value : Value)
  | inside (bounds : Interval)

def Test.holds : Test → Option Value → Prop
  | .equal v, w => w = some v
  | .inside r, some (.number n) => r.contains n
  | .inside _, _ => False

structure Config where
  state : String
  data : String → Option Value

structure Pattern where
  state : Option String := none
  tests : List (String × Test) := []

def Pattern.holds (p : Pattern) (c : Config) : Prop :=
  (∀ s, p.state = some s → c.state = s) ∧
  ∀ k t, (k, t) ∈ p.tests → t.holds (c.data k)

structure Event where
  name : String
  input : Option Int := none

inductive Write where
  | keep
  | literal (value : Value)
  | capture

structure Row where
  source : String
  event : String
  target : String
  range : Option Interval := none
  guards : List (String × Test) := []
  writes : String → Write := fun _ => .keep

def accepts : Option Interval → Option Int → Prop
  | none, none => True
  | some r, some n => r.contains n
  | _, _ => False

def Row.enabled (r : Row) (c : Config) (e : Event) : Prop :=
  r.event = e.name ∧ accepts r.range e.input ∧
  (Pattern.mk (some r.source) r.guards).holds c

def Row.apply (r : Row) (c : Config) (e : Event) : Config :=
  ⟨r.target, fun k => match r.writes k with
    | .keep => c.data k
    | .literal v => some v
    | .capture => e.input.map Value.number⟩

theorem frame (r : Row) (c : Config) (e : Event) (k : String) (h : r.writes k = .keep) :
    (r.apply c e).data k = c.data k := by simp [Row.apply, h]

theorem sharedCapture (r : Row) (c : Config) (e : Event) (j k : String)
    (a : r.writes j = .capture) (b : r.writes k = .capture) :
    (r.apply c e).data j = (r.apply c e).data k := by simp [Row.apply, a, b]

structure Machine where
  initial : Config
  rows : List Row
  never : List Pattern
  reach : List Pattern

def Step (m : Machine) (c : Config) (e : Event) (d : Config) : Prop :=
  ∃ r ∈ m.rows, r.enabled c e ∧ d = r.apply c e

inductive Reachable (m : Machine) : Config → Prop where
  | start : Reachable m m.initial
  | next {c e d} : Reachable m c → Step m c e d → Reachable m d

def Safe (m : Machine) : Prop := ∀ c, Reachable m c → ∀ p ∈ m.never, ¬ p.holds c

def Goals (m : Machine) : Prop := ∀ p ∈ m.reach, ∃ c, Reachable m c ∧ p.holds c

theorem deterministic {m : Machine} {c a b : Config} {e : Event}
    (unique : ∀ r ∈ m.rows, ∀ s ∈ m.rows, r.enabled c e → s.enabled c e → r = s)
    (ha : Step m c e a) (hb : Step m c e b) : a = b := by
  obtain ⟨r, hr, er, rfl⟩ := ha
  obtain ⟨s, hs, es, rfl⟩ := hb
  rw [unique r hr s hs er es]

-- The checker collects every guard and property test before exploring.
def Observed (m : Machine) (k : String) (t : Test) : Prop :=
  (∃ r ∈ m.rows, (k, t) ∈ r.guards) ∨ (∃ p ∈ m.never ++ m.reach, (k, t) ∈ p.tests)

def Agree (m : Machine) (a b : Config) : Prop :=
  a.state = b.state ∧ ∀ k t, Observed m k t → (t.holds (a.data k) ↔ t.holds (b.data k))

theorem patternAgreement {m : Machine} {a b : Config} (h : Agree m a b)
    (p : Pattern) (seen : ∀ k t, (k, t) ∈ p.tests → Observed m k t) :
    p.holds a ↔ p.holds b := by
  unfold Pattern.holds
  rw [h.1]
  exact and_congr_right fun _ =>
    ⟨fun f k t ht => (h.2 k t (seen k t ht)).mp (f k t ht),
     fun f k t ht => (h.2 k t (seen k t ht)).mpr (f k t ht)⟩

-- A representative input must preserve every receiving register's tests.
theorem simulation {m : Machine} {a b : Config} {r : Row} {e f : Event}
    (h : Agree m a b) (hr : r ∈ m.rows) (enabled : r.enabled a e)
    (name : e.name = f.name) (input : accepts r.range f.input)
    (captures : ∀ k t, r.writes k = .capture → Observed m k t →
      (t.holds (e.input.map Value.number) ↔ t.holds (f.input.map Value.number))) :
    r.enabled b f ∧ Agree m (r.apply a e) (r.apply b f) := by
  refine ⟨⟨enabled.1.trans name, input, ?_⟩, rfl, ?_⟩
  · exact (patternAgreement h ⟨some r.source, r.guards⟩
      (fun _ _ ht => Or.inl ⟨r, hr, ht⟩)).mp enabled.2.2
  · intro k t ht
    cases w : r.writes k with
    | keep => simpa [Row.apply, w] using h.2 k t ht
    | literal => simp [Row.apply, w]
    | capture => simpa [Row.apply, w] using captures k t w ht

-- A completed search must include the initial state and cover each successor
-- up to the observations used by this model, not just up to control state.
def Closed (m : Machine) (visited : Config → Prop) : Prop :=
  visited m.initial ∧ ∀ a e b, visited a → Step m a e b → ∃ d, visited d ∧ Agree m b d

theorem coverage {m : Machine} {visited : Config → Prop} (closed : Closed m visited)
    {c : Config} (path : Reachable m c) : ∃ d, visited d ∧ Agree m c d := by
  induction path with
  | start => exact ⟨_, closed.1, rfl, fun _ _ _ => Iff.rfl⟩
  | @next a e b _ step ih =>
    obtain ⟨v, hv, agree⟩ := ih
    obtain ⟨r, hr, enabled, rfl⟩ := step
    obtain ⟨ev, same⟩ := simulation agree hr enabled (f := e) rfl enabled.2.1
      (fun _ _ _ _ => Iff.rfl)
    obtain ⟨d, hd, next⟩ := closed.2 v e (r.apply v e) hv ⟨r, hr, ev, rfl⟩
    exact ⟨d, hd, same.1.trans next.1, fun k t h => (same.2 k t h).trans (next.2 k t h)⟩

theorem checkedSafety {m : Machine} {visited : Config → Prop} (closed : Closed m visited)
    (checked : ∀ d, visited d → ∀ p ∈ m.never, ¬ p.holds d) : Safe m := by
  intro c path p hp bad
  obtain ⟨d, hd, agree⟩ := coverage closed path
  exact checked d hd p hp ((patternAgreement agree p
    (fun _ _ ht => Or.inr ⟨p, List.mem_append_left _ hp, ht⟩)).mp bad)

end StateByte
