module MotionTrail

open FStar.Real

// Exact-real model of the trail band and reduced-motion phase in the mesh shader.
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

let motion_trail (progress:fraction) : Ghost (a:real{0.28R <=. a /\ a <=. 1.0R}) =
  let beam = 1.0R -. smoothstep 0.055R 0.24R (band_distance progress) in
  0.28R +. 0.72R *. beam

let fragment_alpha (coverage:unit_interval) (progress:fraction)
  : Ghost (a:real{0.0R <=. a /\ a <=. coverage}) =
  coverage *. motion_trail progress

let tint_weight (progress:fraction) : Ghost (w:real{0.2976R <=. w /\ w <=. 0.6R}) =
  0.18R +. 0.42R *. motion_trail progress

let tinted_channel (channel:unit_interval) (progress:fraction)
  : Ghost (result:real{channel <=. result /\ result <=. 1.0R}) =
  let weight = tint_weight progress in
  let result = channel *. (1.0R -. weight) +. weight in
  assert (channel <=. result /\ result <=. 1.0R);
  result

let highlighted_trail_has_contrast ()
  : Lemma (motion_trail 0.5R == 1.0R /\ motion_trail 0.0R == 0.28R) =
  ()

let phase (still:bool) (animated_phase:fraction) : Tot fraction =
  if still then 0.0R else animated_phase

let trail_progress (position:real) (still:bool) (animated_phase:fraction) : Tot real =
  position -. phase still animated_phase

let reduced_motion_has_no_phase_drift (x:real) (first later:fraction)
  : Lemma (trail_progress x true first == trail_progress x true later) =
  ()
