module FactoryScan

open FStar.Real

// Exact-real model of the scan in render/materials.js and its phase selection
// in render/atlas.js. fract is modeled by its contract: a fractional part
// in [0,1). The opacity proof does not depend on coordinates or phase.
type unit_interval = x:real{0.0R <=. x /\ x <=. 1.0R}
type fraction = x:real{0.0R <=. x /\ x <. 1.0R}

let smooth_polynomial (t:unit_interval) : Tot unit_interval =
  let u = 1.0R -. t in
  let s = t *. t *. (3.0R -. 2.0R *. t) in
  assert (1.0R -. s == u *. u *. (1.0R +. 2.0R *. t));
  s

let smoothstep (lo:real) (hi:real{lo <. hi}) (x:real) : Ghost unit_interval =
  if x <=. lo then 0.0R
  else if hi <=. x then 1.0R
  else smooth_polynomial ((x -. lo) /. (hi -. lo))

let band_distance (x:fraction) : Ghost unit_interval =
  if x <. 0.5R then 0.5R -. x else x -. 0.5R

let scan (x y:fraction) : Ghost (a:real{0.3R <=. a /\ a <=. 1.0R}) =
  let beam = 1.0R -. smoothstep 0.06R 0.28R (band_distance x) in
  let lines = 1.0R -. smoothstep 0.08R 0.3R (band_distance y) in
  let modulation = beam *. (0.65R +. 0.35R *. lines) in
  assert (0.0R <=. modulation /\ modulation <=. 1.0R);
  0.3R +. 0.7R *. modulation

let fragment_alpha (coverage:unit_interval) (x y:fraction)
  : Ghost (a:real{0.0R <=. a /\ a <=. 0.32R *. coverage}) =
  0.32R *. coverage *. scan x y

let fully_visible_scan_has_contrast ()
  : Lemma (fragment_alpha 1.0R 0.5R 0.5R == 0.32R /\
           fragment_alpha 1.0R 0.0R 0.5R == 0.096R) =
  ()

let phase (still:bool) (animated_phase:fraction) : Tot fraction =
  if still then 0.0R else animated_phase

let scan_x (world_x world_z:real) (still:bool) (animated_phase:fraction) : Tot real =
  world_x *. 2.0R +. world_z *. 0.8R -. phase still animated_phase

let reduced_motion_has_no_phase_drift (x z:real) (first later:fraction)
  : Lemma (scan_x x z true first == scan_x x z true later) =
  ()
