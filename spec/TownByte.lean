-- Executable semantics of a parsed main.tb (src/engine/townbyte/{runtime,screen}.js).
namespace TownByte

inductive Fault where
  | unset | overflow | button | color | size | noFlip
  deriving DecidableEq

abbrev Value := { n : Int // -2147483648 ≤ n ∧ n ≤ 2147483647 }
abbrev Env := String → Option Value

def checked (n : Int) : Except Fault Value :=
  if h : -2147483648 ≤ n ∧ n ≤ 2147483647 then .ok ⟨n, h⟩ else .error .overflow

theorem overflow (n : Int) :
    checked n = .error .overflow ↔ n < -2147483648 ∨ 2147483647 < n := by
  unfold checked
  split <;> simp <;> omega

def bit (b : Bool) : Value := if b then ⟨1, by decide⟩ else ⟨0, by decide⟩

abbrev Button := Fin 6
structure Input where
  held : Button → Bool := fun _ => false
  pressed : Button → Bool := fun _ => false

def Input.update (keys : Input) (down : Button → Bool) : Input :=
  { held := down, pressed := fun i => keys.pressed i || (down i && !keys.held i) }

theorem tap (keys : Input) (down up : Button → Bool) (i : Button)
    (wasUp : keys.held i = false) (press : down i = true) (release : up i = false) :
    ((keys.update down).update up).pressed i = true ∧
    ((keys.update down).update up).held i = false := by
  simp [Input.update, wasUp, press, release]

inductive Query where
  | held | pressed

inductive Op where
  | add | sub | mul | eq | ne | lt | le | gt | ge

def binary (a b : Int) : Op → Except Fault Value
  | .add => checked (a + b)
  | .sub => checked (a - b)
  | .mul => checked (a * b)
  | .eq => .ok (bit (a == b))
  | .ne => .ok (bit (a != b))
  | .lt => .ok (bit (a < b))
  | .le => .ok (bit (a ≤ b))
  | .gt => .ok (bit (a > b))
  | .ge => .ok (bit (a ≥ b))

-- The parser lowers button constants to literals and checks call arities.
inductive Expr where
  | lit (n : Fin 2147483648)
  | read (name : String)
  | query (kind : Query) (index : Expr)
  | neg (arg : Expr)
  | bin (op : Op) (left right : Expr)
  | and (left right : Expr)
  | or (left right : Expr)

def eval (env : Env) (keys : Input) : Expr → Except Fault Value
  | .lit n => .ok ⟨n.val, by omega⟩
  | .read x => match env x with
    | some v => .ok v
    | none => .error .unset
  | .query kind arg => do
    let i := (← eval env keys arg).val
    if h : 0 ≤ i ∧ i < 6 then
      let sample := match kind with | .held => keys.held | .pressed => keys.pressed
      return bit (sample ⟨i.toNat, by omega⟩)
    else throw .button
  | .neg arg => do checked (-(← eval env keys arg).val)
  | .bin op left right => do
    let a ← eval env keys left
    let b ← eval env keys right
    binary a.val b.val op
  | .and left right => do
    if (← eval env keys left).val = 0 then return bit false
    return bit ((← eval env keys right).val != 0)
  | .or left right => do
    if (← eval env keys left).val ≠ 0 then return bit true
    return bit ((← eval env keys right).val != 0)

theorem andZero (env : Env) (keys : Input) (left right : Expr) (v : Value)
    (h : eval env keys left = .ok v) (zero : v.val = 0) :
    eval env keys (.and left right) = .ok (bit false) := by
  simp [eval, h, zero, Bind.bind, Except.bind]
  rfl

theorem orNonzero (env : Env) (keys : Input) (left right : Expr) (v : Value)
    (h : eval env keys left = .ok v) (nonzero : v.val ≠ 0) :
    eval env keys (.or left right) = .ok (bit true) := by
  simp [eval, h, nonzero, Bind.bind, Except.bind]
  rfl

abbrev Color := Fin 16
abbrev Screen := Fin 160 → Fin 120 → Color

def palette (n : Int) : Except Fault Color :=
  if h : 0 ≤ n ∧ n < 16 then .ok ⟨n.toNat, by omega⟩ else .error .color

-- Only in-bounds pixels can be queried. Shape coordinates are relative to the origin.
def paint (back : Screen) (x y : Int) (c : Color) (covers : Int → Int → Bool) : Screen :=
  fun i j => if c ≠ 0 ∧ covers (i.val - x) (j.val - y) then c else back i j

theorem transparent (back : Screen) (x y : Int) (covers : Int → Int → Bool) :
    paint back x y 0 covers = back := by
  funext i j
  simp [paint]

def rect (back : Screen) (x y w h : Int) (c : Color) : Screen :=
  paint back x y c fun dx dy => 0 ≤ dx && dx < w && 0 ≤ dy && dy < h

theorem outsideRect (back : Screen) (x y w h : Int) (c : Color) (i : Fin 160) (j : Fin 120)
    (outside : i.val < x ∨ x + w ≤ i.val ∨ j.val < y ∨ y + h ≤ j.val) :
    rect back x y w h c i j = back i j := by
  simp [rect, paint]
  omega

def glyph : Char → List Nat
  | '0' => [62, 81, 73, 69, 62]
  | '1' => [0, 66, 127, 64, 0]
  | '2' => [66, 97, 81, 73, 70]
  | '3' => [33, 65, 69, 75, 49]
  | '4' => [24, 20, 18, 127, 16]
  | '5' => [39, 69, 69, 69, 57]
  | '6' => [60, 74, 73, 73, 48]
  | '7' => [1, 113, 9, 5, 3]
  | '8' => [54, 73, 73, 73, 54]
  | '9' => [6, 73, 73, 41, 30]
  | '-' => [8, 8, 8, 8, 8]
  | _ => []

def number (back : Screen) (value x y : Int) (c : Color) : Screen :=
  let digits := (toString value).toList
  paint back x y c fun dx dy =>
    if dx < 0 ∨ dy < 0 ∨ dy ≥ 7 then false else
    match digits[dx.toNat / 6]? with
    | none => false
    | some d => ((glyph d)[dx.toNat % 6]?.getD 0).testBit dy.toNat

def pack (even odd : Color) := even.val * 16 + odd.val

theorem packedPixels (even odd : Color) :
    pack even odd < 256 ∧ pack even odd / 16 = even.val ∧ pack even odd % 16 = odd.val := by
  unfold pack
  omega

inductive Stmt where
  | assign (name : String) (rhs : Expr)
  | branch (test : Expr) (yes no : List Stmt)
  | loop (test : Expr) (body : List Stmt)
  | clear (color : Expr)
  | rect (x y w h color : Expr)
  | number (value x y color : Expr)
  | flip

structure State where
  pc : List Stmt
  env : Env := fun _ => none
  back : Screen := fun _ _ => 15

inductive Effect where
  | next (state : State)
  | publish

-- The remaining list is the continuation. A loop puts its charged test back on it.
def execute (s : State) (keys : Input) (rest : List Stmt) (stmt : Stmt) :
    Except Fault Effect := do
  let read := eval s.env keys
  let next := { s with pc := rest }
  match stmt with
  | .assign name rhs =>
    let v ← read rhs
    return .next { next with env := fun x => if x = name then some v else s.env x }
  | .branch test yes no =>
    let block := if (← read test).val ≠ 0 then yes else no
    return .next { s with pc := block ++ rest }
  | .loop test body =>
    let pc := if (← read test).val ≠ 0 then body ++ (stmt :: rest) else rest
    return .next { s with pc }
  | .clear color =>
    let c ← palette (← read color).val
    return .next { next with back := fun _ _ => c }
  | .rect x y w h color =>
    let x ← read x
    let y ← read y
    let w ← read w
    let h ← read h
    let c ← palette (← read color).val
    if w.val < 0 ∨ h.val < 0 then throw .size
    return .next { next with back := rect s.back x.val y.val w.val h.val c }
  | .number value x y color =>
    let v ← read value
    let x ← read x
    let y ← read y
    let c ← palette (← read color).val
    return .next { next with back := number s.back v.val x.val y.val c }
  | .flip => return .publish

private theorem bindOk {α β : Type} (x : Except Fault α) (f : α → Except Fault β) (y : β) :
    (x >>= f) = .ok y ↔ ∃ a, x = .ok a ∧ f a = .ok y := by
  cases x <;> simp [Bind.bind, Except.bind]

theorem onlyFlip (s : State) (keys : Input) (rest : List Stmt) (stmt : Stmt) :
    execute s keys rest stmt = .ok .publish ↔ stmt = .flip := by
  cases stmt <;> simp [execute, bindOk, Pure.pure, Except.pure]
  intros
  split <;> intro h <;> cases h

inductive Result where
  | wait (state : State) (work : Nat)
  | flipped (state : State)
  | failed (state : State) (work : Nat) (fault : Fault)

def slice (keys : Input) : Nat → State → Nat → Result
  | 0, s, work => .wait s work
  | fuel + 1, s, work =>
    match s.pc with
    | [] => .wait s work
    | stmt :: rest =>
      match execute s keys rest stmt with
      | .error e => .failed s work e
      | .ok .publish => .flipped { s with pc := rest }
      | .ok (.next t) =>
        if work + 1 = 2048 ∧ t.pc ≠ [] then .failed t (work + 1) .noFlip
        else slice keys fuel t (work + 1)

theorem atEnd (keys : Input) (fuel work : Nat) (s : State) (h : s.pc = []) :
    slice keys fuel s work = .wait s work := by
  cases fuel <;> simp [slice, h]

-- Splitting a budget preserves the result when we stop at the first flip or fault.
theorem splitBudget (keys : Input) (n k : Nat) (s : State) (work : Nat) :
    slice keys (n + k) s work =
      match slice keys n s work with
      | .wait t w => slice keys k t w
      | result => result := by
  induction n generalizing s work with
  | zero => simp [slice]
  | succ n ih =>
    simp only [Nat.succ_add, slice]
    split
    · rename_i h
      exact (atEnd keys k work s h).symm
    · split
      · rfl
      · rfl
      · split
        · rfl
        · exact ih _ _

-- If the machine can resume without a flip, every granted step was charged.
theorem pendingWork (keys : Input) (fuel : Nat) (s t : State) (work w : Nat)
    (bound : s.pc ≠ [] → work < 2048) (wait : slice keys fuel s work = .wait t w)
    (pending : t.pc ≠ []) : w = work + fuel ∧ w < 2048 := by
  induction fuel generalizing s work with
  | zero =>
    cases wait
    exact ⟨rfl, bound pending⟩
  | succ fuel ih =>
    rw [slice] at wait
    split at wait
    · cases wait; contradiction
    · rename_i stmt rest pc
      have hw := bound (by simp [pc])
      split at wait <;> try contradiction
      split at wait
      · contradiction
      · rename_i limit
        have := ih _ _ (fun more => by
          have : work + 1 ≠ 2048 := fun h => limit ⟨h, more⟩
          omega) wait
        omega

structure Machine where
  state : State
  live : Input := {}
  sample : Input := {}
  work : Nat := 0
  front : Screen := fun _ _ => 15
  frame : Nat := 0
  error : Option Fault := none

def start (program : List Stmt) : Machine := { state := { pc := program } }

def run (fuel : Nat) (m : Machine) : Machine :=
  if fuel = 0 ∨ m.state.pc = [] ∨ m.error.isSome then m else
  let latched := if m.work = 0 then
    { m with sample := m.live, live := { held := m.live.held } } else m
  match slice latched.sample fuel m.state m.work with
  | .wait s work => { latched with state := s, work }
  | .failed s work e => { latched with state := s, work, error := some e }
  | .flipped s => { latched with state := s, work := 0, front := s.back, frame := m.frame + 1 }

def step := run 1
def tick := run 128

theorem stopped (fuel : Nat) (m : Machine) (halt : m.state.pc = [] ∨ m.error ≠ none) :
    run fuel m = m := by
  rcases halt with eof | fault
  · simp [run, eof]
  · simp [run, fault]

theorem latch (fuel : Nat) (m : Machine) (budget : fuel ≠ 0) (pending : m.state.pc ≠ [])
    (ok : m.error = none) (fresh : m.work = 0) :
    (run fuel m).sample = m.live ∧ (run fuel m).live = { held := m.live.held } := by
  simp [run, budget, pending, ok, fresh]
  split <;> exact ⟨rfl, rfl⟩

theorem stableSample (fuel : Nat) (m : Machine) (started : m.work ≠ 0) :
    (run fuel m).sample = m.sample ∧ (run fuel m).live = m.live := by
  simp only [run, started, ↓reduceIte]
  split
  · exact ⟨rfl, rfl⟩
  · split <;> exact ⟨rfl, rfl⟩

theorem publication (fuel : Nat) (m : Machine) :
    let t := run fuel m
    (t.frame = m.frame ∧ t.front = m.front) ∨
    (t.frame = m.frame + 1 ∧ t.front = t.state.back ∧ t.work = 0 ∧ t.error = none) := by
  simp only [run]
  split
  · exact .inl ⟨rfl, rfl⟩
  · rename_i active
    simp at active
    split <;> split <;> simp [active]

-- Executable traces from townbyte-spec.md and test/townbyte-runtime.test.mjs.
private def paddle : Machine :=
  let x := Expr.read "x"
  let speed := Expr.read "speed"
  let game := start [
    .assign "x" (.lit 76), .assign "speed" (.lit 1),
    .loop (.lit 1) [
      .branch (.and (.query .held (.lit 0)) (.bin .ge x speed))
        [.assign "x" (.bin .sub x speed)] [],
      .branch (.and (.query .held (.lit 1)) (.bin .le (.bin .add x speed) (.lit 152)))
        [.assign "x" (.bin .add x speed)] [],
      .clear (.lit 15), .rect x (.lit 108) (.lit 8) (.lit 4) (.lit 7), .flip]]
  { game with live := game.live.update (fun i => i == 1) }

#guard
  let before := run 8 paddle
  let after := step before
  before.frame == 0 && before.front 77 108 == 15 && before.state.back 77 108 == 7 &&
    after.frame == 1 && pack (after.front 76 108) (after.front 77 108) == 0xf7 &&
    (tick paddle).front 77 108 == 7 && ((tick (tick paddle)).state.env "x").map Subtype.val == some 78

#guard
  let game := start [.clear (.lit 7), .flip, .clear (.lit 5),
    .assign "x" (.bin .add (.lit 2147483647) (.lit 1)), .flip]
  let broken := tick (tick game)
  broken.error == some .overflow && broken.front 0 0 == 7 && broken.frame == 1

#guard
  let game := start [.clear (.lit 0),
    .rect (.neg (.lit 2)) (.neg (.lit 1)) (.lit 5) (.lit 2) (.lit 7),
    .number (.neg (.lit 1)) (.lit 0) (.lit 1) (.lit 9), .flip]
  let screen := (tick game).front
  pack (screen 2 0) (screen 3 0) == 0x70 && screen 0 4 == 9 && screen 8 1 == 9

-- The final false test costs a step too: the suffix starts at step 2048.
private def deadline (suffix : List Stmt) : Machine :=
  let i := Expr.read "i"
  let game := start ([
    .assign "i" (.lit 0),
    .loop (.bin .lt i (.lit 1022)) [.assign "i" (.bin .add i (.lit 1))],
    .assign "x" (.lit 1)] ++ suffix)
  (List.range 16).foldl (fun m _ => tick m) game

#guard
  let last := Stmt.assign "x" (.lit 0)
  let done := deadline [last]
  let shown := deadline [.flip]
  let late := deadline [last, .flip]
  done.error.isNone && done.state.pc.isEmpty && done.work == 2048 &&
    shown.frame == 1 && shown.work == 0 && late.error == some .noFlip && late.frame == 0

end TownByte
