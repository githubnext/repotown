-- Numerical, split and evidence lemmas for the neural decision policy. Rationals are scaled to
-- integers: one preference point is 1024 ticks (decision.js `QUANTUM`).
namespace Policy

def limit : Int := 8 * 1024

-- inference.js `quantize` clamps rounded ticks to the authority bound `t`; board.js rejects |n| > limit.
def clamp (t v : Int) : Int := max (-t) (min t v)

theorem clampBound (t v : Int) (h : 0 ≤ t ∧ t ≤ limit) : -limit ≤ clamp t v ∧ clamp t v ≤ limit := by
  unfold clamp limit at *
  omega

theorem shadowZero (v : Int) : clamp 0 v = 0 := by
  unfold clamp
  omega

-- Authority ladder in percent; `M` is the model maximum in ticks.
def ladder : List Nat := [0, 10, 25, 50, 100]
def ticks (M p : Nat) : Nat := M * p / 100

theorem ladderBound (M p : Nat) (hM : M ≤ 8 * 1024) (hp : p ∈ ladder) : ticks M p ≤ 8 * 1024 := by
  have h100 : p ≤ 100 := by simp [ladder] at hp; omega
  have : M * p / 100 ≤ M := Nat.div_le_of_le_mul (by rw [Nat.mul_comm 100 M]; exact Nat.mul_le_mul_left M h100)
  unfold ticks
  omega

theorem ladderMonotone (M p q : Nat) (h : p ≤ q) : ticks M p ≤ ticks M q :=
  Nat.div_le_div_right (Nat.mul_le_mul_left M h)

-- decision.js `compareUtility` for utilities n/x and m/y with residual ticks l and r; negative puts n/x first.
def key (n x m y l r : Int) : Int :=
  if l = r then m * x - n * y else (m * x - n * y) * 1024 + (r - l) * (x * y)

theorem equalResidual (n x m y l : Int) : key n x m y l l = m * x - n * y := by
  simp [key]

theorem cross (n x m y l r : Int) :
    1024 * ((m * x - n * y) * 1024 + (r - l) * (x * y)) =
      (1024 * m + r * y) * (1024 * x) - (1024 * n + l * x) * (1024 * y) := by
  simp only [Int.mul_add, Int.sub_mul, Int.mul_sub, Int.mul_assoc, Int.mul_comm, Int.mul_left_comm]
  omega

-- The comparator is exact: it orders the adjusted utilities n/x + l/1024 and m/y + r/1024.
theorem keyExact (n x m y l r : Int) :
    (key n x m y l r < 0 ↔ (1024 * m + r * y) * (1024 * x) < (1024 * n + l * x) * (1024 * y)) ∧
    (key n x m y l r = 0 ↔ (1024 * m + r * y) * (1024 * x) = (1024 * n + l * x) * (1024 * y)) := by
  have e := cross n x m y l r
  unfold key
  split
  · next h =>
    subst h
    rw [Int.sub_self, Int.zero_mul, Int.add_zero] at e
    omega
  · omega

-- A residual bounded by t ticks can only overturn a strict base order within a gap of 2t ticks.
theorem flip {n x m y l r t : Int} (hx : 0 < x) (hy : 0 < y) (hl : -t ≤ l ∧ l ≤ t) (hr : -t ≤ r ∧ r ≤ t)
    (ahead : m * x - n * y < 0) (lost : 0 ≤ key n x m y l r) : (n * y - m * x) * 1024 ≤ 2 * t * (x * y) := by
  unfold key at lost
  split at lost
  · omega
  · have := Int.mul_le_mul_of_nonneg_right (show r - l ≤ 2 * t by omega) (Int.le_of_lt (Int.mul_pos hx hy))
    omega

theorem flipPoints {n x m y l r : Int} (hx : 0 < x) (hy : 0 < y) (hl : -limit ≤ l ∧ l ≤ limit)
    (hr : -limit ≤ r ∧ r ≤ limit) (ahead : m * x - n * y < 0) (lost : 0 ≤ key n x m y l r) :
    n * y - m * x ≤ 16 * (x * y) := by
  have := flip hx hy hl hr ahead lost
  unfold limit at this
  omega

theorem shadowKeeps {n x m y : Int} (hx : 0 < x) (hy : 0 < y) (ahead : m * x - n * y < 0) :
    key n x m y 0 0 < 0 := by
  have : ¬ 0 ≤ key n x m y 0 0 := fun lost => by
    have := flip (t := 0) hx hy (by omega) (by omega) ahead lost
    omega
  omega

-- Cross-multiplied comparisons of fractions with positive denominators compose.
theorem fracLe {p q r d e f : Int} (hd : 0 < d) (he : 0 < e) (hf : 0 < f)
    (h1 : p * e ≤ q * d) (h2 : q * f ≤ r * e) : p * f ≤ r * d := by
  have a := Int.mul_le_mul_of_nonneg_right h1 (Int.le_of_lt hf)
  have b := Int.mul_le_mul_of_nonneg_right h2 (Int.le_of_lt hd)
  have c : p * f * e ≤ r * d * e := by
    simp only [Int.mul_comm, Int.mul_left_comm] at a b ⊢
    omega
  exact Int.le_of_mul_le_mul_right c he

theorem fracLt {p q r d e f : Int} (hd : 0 < d) (he : 0 < e) (hf : 0 < f)
    (h1 : p * e ≤ q * d) (h2 : q * f ≤ r * e) (strict : p * e < q * d ∨ q * f < r * e) : p * f < r * d := by
  have a := Int.mul_le_mul_of_nonneg_right h1 (Int.le_of_lt hf)
  have b := Int.mul_le_mul_of_nonneg_right h2 (Int.le_of_lt hd)
  have c : p * f * e < r * d * e := by
    rcases strict with s | s
    · have := Int.mul_lt_mul_of_pos_right s hf
      simp only [Int.mul_comm, Int.mul_left_comm] at a b this ⊢
      omega
    · have := Int.mul_lt_mul_of_pos_right s hd
      simp only [Int.mul_comm, Int.mul_left_comm] at a b this ⊢
      omega
  exact Int.lt_of_mul_lt_mul_right c (Int.le_of_lt he)

-- decision.js `rank`: higher adjusted utility first, then the original tie-break order (index).
def Before (u : Nat → Int × Int) (i j : Nat) : Prop :=
  (u j).1 * (u i).2 < (u i).1 * (u j).2 ∨ ((u j).1 * (u i).2 = (u i).1 * (u j).2 ∧ i < j)

theorem beforeIrrefl (u : Nat → Int × Int) (i : Nat) : ¬ Before u i i := by
  unfold Before
  omega

theorem beforeTotal (u : Nat → Int × Int) {i j : Nat} (h : i ≠ j) : Before u i j ∨ Before u j i := by
  unfold Before
  omega

theorem beforeTrans (u : Nat → Int × Int) (pos : ∀ i, 0 < (u i).2) {i j k : Nat}
    (hij : Before u i j) (hjk : Before u j k) : Before u i k := by
  unfold Before at *
  have hi := pos i
  have hj := pos j
  have hk := pos k
  have h1 : (u k).1 * (u j).2 ≤ (u j).1 * (u k).2 := by omega
  have h2 : (u j).1 * (u i).2 ≤ (u i).1 * (u j).2 := by omega
  by_cases s : (u k).1 * (u j).2 < (u j).1 * (u k).2 ∨ (u j).1 * (u i).2 < (u i).1 * (u j).2
  · exact Or.inl (fracLt hk hj hi h1 h2 s)
  · have le := fracLe hk hj hi h1 h2
    have ge := fracLe (p := (u i).1) (q := (u j).1) (r := (u k).1) hi hj hk (by omega) (by omega)
    omega

-- board.js `decide`: a study intervention selects `offers[i]` among eligible offers or throws.
def force {α : Type} (offers : List α) (i : Nat) : Option α := offers[i]?

theorem forcedEligible {α : Type} (offers : List α) (i : Nat) (o : α) (h : force offers i = some o) :
    o ∈ offers :=
  List.mem_of_getElem? h

-- data.mjs `components`/`partition`: rows sharing a seed, group, run, parent or state key are linked.
inductive Linked {α : Type} (share : α → α → Prop) : α → α → Prop
  | refl (a : α) : Linked share a a
  | step {a b c : α} : Linked share a b → share b c → Linked share a c
  | back {a b c : α} : Linked share a b → share c b → Linked share a c

theorem closed {α β : Type} (share : α → α → Prop) (part : α → β)
    (h : ∀ a b, share a b → part a = part b) {a b : α} (l : Linked share a b) : part a = part b := by
  induction l with
  | refl => rfl
  | step _ s ih => exact ih.trans (h _ _ s)
  | back _ s ih => exact ih.trans (h _ _ s).symm

-- statistics.mjs `holm`: ascending p-values scaled so that 1 = U; m counts every hypothesis.
def holm (U m : Int) (p : Nat → Int) : Nat → Int
  | 0 => min U (p 0 * m)
  | k + 1 => max (holm U m p k) (min U (p (k + 1) * (m - (k + 1))))

theorem mulGe {a c : Int} (ha : 0 ≤ a) (hc : 1 ≤ c) : a ≤ a * c := by
  have := Int.mul_nonneg ha (show 0 ≤ c - 1 by omega)
  rw [Int.mul_sub, Int.mul_one] at this
  omega

theorem holmRaw (U m : Int) (p : Nat → Int) (k : Nat) (hp : 0 ≤ p k ∧ p k ≤ U) (hk : k < m) :
    p k ≤ holm U m p k := by
  cases k with
  | zero =>
    have := mulGe hp.1 (show 1 ≤ m by omega)
    simp only [holm]
    omega
  | succ k =>
    have := mulGe hp.1 (show 1 ≤ m - (k + 1 : Nat) by omega)
    simp only [holm]
    push_cast at this ⊢
    omega

theorem holmMonotone (U m : Int) (p : Nat → Int) (k : Nat) : holm U m p k ≤ holm U m p (k + 1) := by
  simp only [holm]
  omega

theorem holmBonferroni (U m : Int) (p : Nat → Int) (hm : 0 ≤ m) (nonneg : ∀ i, 0 ≤ p i)
    (sorted : ∀ i, p i ≤ p (i + 1)) (k : Nat) : holm U m p k ≤ min U (p k * m) := by
  induction k with
  | zero => simp [holm]
  | succ k ih =>
    have a := Int.mul_le_mul_of_nonneg_right (sorted k) hm
    have b := Int.mul_le_mul_of_nonneg_left (show m - (k + 1 : Nat) ≤ m by omega) (nonneg (k + 1))
    simp only [holm]
    push_cast at b ⊢
    omega

-- Every Bonferroni rejection at level a is also a Holm rejection.
theorem bonferroniSubset (U m a : Int) (p : Nat → Int) (hm : 0 ≤ m) (nonneg : ∀ i, 0 ≤ p i)
    (sorted : ∀ i, p i ≤ p (i + 1)) (k : Nat) (h : min U (p k * m) ≤ a) : holm U m p k ≤ a :=
  Int.le_trans (holmBonferroni U m p hm nonneg sorted k) h

-- V11 guard band: values on a grid of 1/(2d) ticks, half-up rounding like Math.round.
def Rounds (d a k : Int) : Prop := (2 * k - 1) * d ≤ a ∧ a < (2 * k + 1) * d
-- Complement of inference.js `nearBoundary(b, g)`: b is more than g from every rounding boundary.
def Far (d g b : Int) : Prop := ∀ j : Int, g < b - (2 * j + 1) * d ∨ g < (2 * j + 1) * d - b

theorem roundsUnique {d a k j : Int} (hd : 0 < d) (hk : Rounds d a k) (hj : Rounds d a j) : k = j := by
  unfold Rounds at hk hj
  have h1 := Int.lt_of_mul_lt_mul_right (show (2 * k - 1) * d < (2 * j + 1) * d by omega) (Int.le_of_lt hd)
  have h2 := Int.lt_of_mul_lt_mul_right (show (2 * j - 1) * d < (2 * k + 1) * d by omega) (Int.le_of_lt hd)
  omega

theorem guardBand {d g a b k : Int} (gpu : Rounds d b k) (far : Far d g b)
    (close : a - b ≤ g ∧ b - a ≤ g) : Rounds d a k := by
  unfold Rounds at *
  have lo := far (k - 1)
  have hi := far k
  rw [show 2 * (k - 1) + 1 = 2 * k - 1 by omega] at lo
  omega

-- Gating on |cpu - gpu| ≤ g makes post-fallback ticks equal CPU ticks, so final arbitration agrees.
theorem postFallback {d g a b ka kb : Int} (near : Bool) (hd : 0 < d) (cpu : Rounds d a ka)
    (gpu : Rounds d b kb) (close : a - b ≤ g ∧ b - a ≤ g) (sound : near = false → Far d g b) :
    (if near then ka else kb) = ka := by
  cases near with
  | true => rfl
  | false => exact roundsUnique hd (guardBand gpu (sound rfl) close) cpu

-- Four evidence levels; qualification needs each, and no level implies another.
inductive Level where
  | fit | prediction | behavior | deployment
  deriving DecidableEq

def Qualified (e : Level → Bool) : Prop := ∀ l, e l = true

theorem needsAll (e : Level → Bool) (h : Qualified e) (l : Level) : e l = true := h l

theorem independent (l : Level) :
    (∃ e : Level → Bool, e l = true ∧ ∀ k, k ≠ l → e k = false) ∧
    (∃ e : Level → Bool, e l = false ∧ ∀ k, k ≠ l → e k = true) :=
  ⟨⟨fun k => decide (k = l), by simp, fun k hk => by simp [hk]⟩,
   ⟨fun k => decide (k ≠ l), by simp, fun k hk => by simp [hk]⟩⟩
end Policy
