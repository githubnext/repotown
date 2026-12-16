// A camera rig and the quality measures used to tune it. Pure math with no DOM, so Node tests can drive it.
//
// A camera is { x, z, w, yaw }: the ground point at the centre of the screen, the ground width the screen spans
// (world units, so zoom = screen pixels / w) and the heading. Motion is measured in screen widths, which keeps the
// numbers independent of the display and the zoom level.

/** Thresholds the rig is tuned to and the metrics are checked against. */
export const GUIDES = Object.freeze({
  // Tracking pans stay below the slowest common guideline: an object takes at least 7 s to cross the frame.
  trackFlow: 1 / 7,
  // Shot transitions travel along a van Wijk–Nuij path at a constant perceived speed.
  flightSpeed: 0.85,
  minFlight: 1.4,
  maxFlight: 4.5,
  // A shot shorter than this reads as a flash cut. Hold a beat at least this long.
  minShot: 2,
  // The action-safe area: 90% of the frame on each axis.
  safe: 0.9,
  // How far the subject may wander before the rig recomposes, as a fraction of the frame (Cinemachine's dead zone).
  deadZone: 0.06,
  deadZoom: Math.log(1.15),
  // Keep the shot's heading within this of the town's base view so the screen direction of the action is stable.
  maxYaw: Math.PI / 12,
  // Peak heading change in degrees per second; faster orbits smear the scene.
  yawRate: 20,
});

const TAU = 2 * Math.PI;
const wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const clampValue = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Minimum-jerk position profile (Flash and Hogan 1985): zero velocity and acceleration at both ends. */
export const minimumJerk = t => {
  t = clampValue(t, 0, 1);
  return t * t * t * (10 - 15 * t + 6 * t * t);
};

/** Critically damped spring towards target (Game Programming Gems 4, ch. 1.10), with an optional speed limit. */
export function smoothDamp(current, target, velocity, smoothTime, dt, maxSpeed = Infinity) {
  smoothTime = Math.max(1e-4, smoothTime);
  const omega = 2 / smoothTime, x = omega * dt, decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const limit = maxSpeed * smoothTime, change = clampValue(current - target, -limit, limit), goal = current - change;
  const temp = (velocity + omega * change) * dt;
  let next = goal + (change + temp) * decay, nextVelocity = (velocity - omega * temp) * decay;
  // Never overshoot the target.
  if ((target - current > 0) === (next > target)) { next = target; nextVelocity = dt > 0 ? (next - target) / dt : 0; }
  return [next, nextVelocity];
}

// The same spring for a ground point, in units of w, limiting the speed of the whole vector rather than each axis.
function dampVector(current, target, velocity, w, smoothTime, dt, maxSpeed) {
  const omega = 2 / smoothTime, x = omega * dt, decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  let cx = (current.x - target.x) / w, cz = (current.z - target.z) / w;
  const d = Math.hypot(cx, cz), limit = maxSpeed * smoothTime;
  if (d > limit) { cx *= limit / d; cz *= limit / d; }
  const tx = (velocity.x + omega * cx) * dt, tz = (velocity.z + omega * cz) * dt;
  velocity.x = (velocity.x - omega * tx) * decay; velocity.z = (velocity.z - omega * tz) * decay;
  const speed = Math.hypot(velocity.x, velocity.z);
  if (speed > maxSpeed) { velocity.x *= maxSpeed / speed; velocity.z *= maxSpeed / speed; }
  return [target.x + (cx + tx) * decay * w, target.z + (cz + tz) * decay * w];
}

/**
 * The optimal pan-and-zoom path between two views (van Wijk and Nuij 2003, "Smooth and efficient zooming and
 * panning"). It zooms out while travelling so that the perceived speed stays constant. Returns { length, at(s) } where
 * length is the path length S in the paper's metric and at(fraction) returns { x, z, w }.
 */
export function flight(from, to, rho = Math.SQRT2) {
  from = { x: from.x, z: from.z, w: from.w }; to = { x: to.x, z: to.z, w: to.w };
  const dx = to.x - from.x, dz = to.z - from.z, u1 = Math.hypot(dx, dz), w0 = from.w, w1 = to.w, rho2 = rho * rho;
  if (u1 < 1e-6 * Math.max(w0, w1)) {
    const k = w1 < w0 ? -1 : 1, length = Math.abs(Math.log(w1 / w0)) / rho;
    return { length, at: f => ({ x: from.x + dx * f, z: from.z + dz * f, w: w0 * Math.exp(k * rho * length * f) }) };
  }
  const b = i => (w1 * w1 - w0 * w0 + (i ? -1 : 1) * rho2 * rho2 * u1 * u1) / (2 * (i ? w1 : w0) * rho2 * u1);
  const r = i => { const bi = b(i); return Math.log(Math.sqrt(bi * bi + 1) - bi); };
  const r0 = r(0), length = (r(1) - r0) / rho;
  return {
    length,
    at(f) {
      const s = f * length, coshR0 = Math.cosh(r0);
      const u = w0 / rho2 * (coshR0 * Math.tanh(rho * s + r0) - Math.sinh(r0));
      return { x: from.x + dx * u / u1, z: from.z + dz * u / u1, w: f >= 1 ? w1 : w0 * coshR0 / Math.cosh(rho * s + r0) };
    },
  };
}

/**
 * A virtual camera operator. Each step moves the camera towards a goal shot:
 * - a new shot far from the current view flies there along a van Wijk–Nuij path with minimum-jerk timing;
 * - otherwise a dead zone, a low-pass prefilter and critically damped springs track the goal, so velocity and
 *   acceleration stay continuous; corrections on top of the subject's own motion stay under GUIDES.trackFlow.
 * With still set (reduced motion), shots cut instead and the camera only recomposes when the subject leaves the frame.
 */
export function createRig(guides = GUIDES) {
  const v = { x: 0, z: 0, lw: 0, yaw: 0 };
  let anchor = null, filtered = null, path = null, last = null, pace = 0;
  const motion = { x: 0, z: 0 };
  function reset(camera) {
    anchor = { ...camera }; filtered = { ...camera };
    v.x = v.z = v.lw = v.yaw = 0;
  }
  // The subject's own speed in frame widths per second, ignoring jumps (a new subject or a teleport).
  function follow(goal, dt, cut) {
    const vx = !cut && last && dt > 0 ? (goal.x - last.x) / dt : 0, vz = !cut && last && dt > 0 ? (goal.z - last.z) / dt : 0;
    last = { x: goal.x, z: goal.z };
    if (cut) motion.x = motion.z = 0;
    else if (Math.hypot(vx, vz) / goal.w < 1) {
      const a = 1 - Math.exp(-dt / 0.5);
      motion.x += (vx - motion.x) * a; motion.z += (vz - motion.z) * a;
    }
    pace = Math.hypot(motion.x, motion.z) / goal.w;
  }
  function deadZone(goal, zone, zoom) {
    const dx = goal.x - anchor.x, dz = goal.z - anchor.z, d = Math.hypot(dx, dz), limit = zone * anchor.w;
    if (d > limit) { const f = 1 - limit / d; anchor.x += dx * f; anchor.z += dz * f; }
    const dl = Math.log(goal.w / anchor.w);
    if (Math.abs(dl) > zoom) anchor.w *= Math.exp(dl - Math.sign(dl) * zoom);
    const dy = wrap(goal.yaw - anchor.yaw);
    if (Math.abs(dy) > 0.02) anchor.yaw += dy - Math.sign(dy) * 0.02;
  }
  return {
    get flying() { return !!path; },
    /** Moves camera (mutated) towards goal over dt seconds; cut marks the first frame of a new shot. */
    step(camera, goal, dt, { cut = false, still = false } = {}) {
      if (!anchor) reset(camera);
      dt = clampValue(dt, 0, 0.1);
      follow(goal, dt, cut);
      if (still) {
        path = null;
        const off = Math.hypot(goal.x - camera.x, goal.z - camera.z) / camera.w > 0.3 || Math.abs(Math.log(goal.w / camera.w)) > Math.log(1.8);
        if (cut || off) Object.assign(camera, { x: goal.x, z: goal.z, w: goal.w, yaw: camera.yaw });
        reset(camera);
        return camera;
      }
      // A goal that jumps out of frame (a new subject, or one who went inside) is recomposed with a flight too.
      const jumped = !path && Math.hypot(goal.x - camera.x, goal.z - camera.z) / camera.w > 0.35;
      if (cut || jumped) {
        const distance = Math.hypot(goal.x - camera.x, goal.z - camera.z) / Math.min(camera.w, goal.w);
        if (distance > 0.2 || Math.abs(Math.log(goal.w / camera.w)) > Math.log(1.5)) {
          const route = flight(camera, goal);
          // A minimum-jerk move peaks at 1.875 times its average speed.
          const turn = 1.875 * Math.abs(wrap(goal.yaw - camera.yaw)) * 180 / Math.PI / guides.yawRate;
          path = { route, from: { ...camera }, to: { ...goal }, t: 0,
            duration: clampValue(Math.max(route.length / guides.flightSpeed, turn), guides.minFlight, guides.maxFlight) };
        }
      }
      if (path) {
        path.t += dt;
        const f = minimumJerk(path.t / path.duration), at = path.route.at(f);
        camera.x = at.x; camera.z = at.z; camera.w = at.w;
        camera.yaw = path.from.yaw + wrap(path.to.yaw - path.from.yaw) * f;
        if (path.t >= path.duration) { path = null; reset(camera); }
        return camera;
      }
      deadZone(goal, guides.deadZone, guides.deadZoom);
      // A first-order prefilter in front of the spring keeps acceleration continuous when the anchor starts moving.
      const a = 1 - Math.exp(-dt / 0.3);
      filtered.x += (anchor.x - filtered.x) * a; filtered.z += (anchor.z - filtered.z) * a;
      filtered.w *= Math.exp(Math.log(anchor.w / filtered.w) * a);
      filtered.yaw += wrap(anchor.yaw - filtered.yaw) * a;
      // Springs work in screen widths, so the limits are screen-space rates. Split the flow budget between pan and zoom.
      const w = camera.w;
      // Following a subject, the background has to flow at the subject's speed: the guide limits the correction on top.
      const limit = guides.trackFlow * 0.8 + pace;
      // Lead the target by the lag of the prefilter and the spring so a steadily walking subject stays centred.
      const aim = { x: filtered.x + motion.x * 1.4, z: filtered.z + motion.z * 1.4 };
      let [px, pz] = dampVector(camera, aim, v, w, 1.1, dt, limit);
      // The spring limits speed relative to its target; cap the camera's own speed as well.
      const step = Math.hypot(px - camera.x, pz - camera.z), most = (guides.trackFlow + pace * 1.3) * w * dt;
      if (step > most) {
        px = camera.x + (px - camera.x) * most / step; pz = camera.z + (pz - camera.z) * most / step;
        v.x = (px - camera.x) / w / dt; v.z = (pz - camera.z) / w / dt;
      }
      camera.x = px; camera.z = pz;
      let lw;
      [lw, v.lw] = smoothDamp(Math.log(camera.w), Math.log(filtered.w), v.lw, 1.4, dt, guides.trackFlow * 0.55);
      camera.w = Math.exp(lw);
      const target = camera.yaw + wrap(filtered.yaw - camera.yaw);
      [camera.yaw, v.yaw] = smoothDamp(camera.yaw, target, v.yaw, 1.8, dt, guides.yawRate * Math.PI / 180 * 0.7);
      return camera;
    },
    reset,
  };
}

const percentile = (values, p) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
};
const round = (v, digits = 3) => Number.isFinite(v) ? Math.round(v * 10 ** digits) / 10 ** digits : null;

/**
 * Cinematographic quality of a recorded camera path. samples are { t, x, z, w, yaw, shot, flying, subjects }
 * where subjects are screen positions normalized to [0, 1] across the frame. Reports:
 * - flow: perceived speed in screen widths per second (van Wijk–Nuij metric), peak and 95th percentile while tracking;
 * - drift: how fast subjects move across the frame while tracking, in frame widths per second (the 7-second rule
 *   asks for under 1/7);
 * - jerk: RMS of the third derivative of the normalized camera path (lower is smoother; minimum-jerk criterion);
 * - yawRate: peak heading change in degrees per second;
 * - shots: count, average shot length (ASL) and the shortest completed shot, in seconds;
 * - safe: the fraction of subject samples inside the action-safe area; centre: mean subject distance from the
 *   centre of frame, in frame widths.
 */
export function measure(samples, guides = GUIDES) {
  const flows = [], tracking = [], drifts = [], jerks = [], lengths = [];
  let peakYaw = 0, inSafe = 0, total = 0, offset = 0, first = null, last = null;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i], dt = b.t - a.t;
    if (!(dt > 0)) continue;
    const w = Math.sqrt(a.w * b.w);
    const flow = Math.hypot(Math.hypot(b.x - a.x, b.z - a.z) / w, Math.log(b.w / a.w)) / dt;
    flows.push(flow);
    if (!a.flying && !b.flying && a.shot === b.shot) {
      tracking.push(flow);
      const n = Math.min(a.subjects?.length ?? 0, b.subjects?.length ?? 0);
      for (let k = 0; k < n; k++) drifts.push(Math.hypot(b.subjects[k].x - a.subjects[k].x, b.subjects[k].y - a.subjects[k].y) / dt);
    }
    peakYaw = Math.max(peakYaw, Math.abs(wrap(b.yaw - a.yaw)) / dt * 180 / Math.PI);
  }
  // Third differences on the normalized path, skipping frames where the frame time is uneven.
  for (let i = 3; i < samples.length; i++) {
    const [p0, p1, p2, p3] = samples.slice(i - 3, i + 1), dt = (p3.t - p0.t) / 3;
    if (!(dt > 0) || [p1.t - p0.t, p2.t - p1.t, p3.t - p2.t].some(d => Math.abs(d - dt) > dt * 0.25)) continue;
    const w = p1.w, axis = key => (p3[key] - 3 * p2[key] + 3 * p1[key] - p0[key]) / w;
    const lw = Math.log(p3.w) - 3 * Math.log(p2.w) + 3 * Math.log(p1.w) - Math.log(p0.w);
    jerks.push(Math.hypot(axis("x"), axis("z"), lw) / dt ** 3);
  }
  for (const s of samples) {
    if (s.shot !== last?.shot) {
      // Shot 0 is the town overview while no story is running.
      if (last && first && first.shot) lengths.push(last.t - first.t);
      first = s;
    }
    last = s;
    for (const p of s.subjects ?? []) {
      total++;
      const m = (1 - guides.safe) / 2;
      if (p.x >= m && p.x <= 1 - m && p.y >= m && p.y <= 1 - m) inSafe++;
      offset += Math.hypot(p.x - 0.5, p.y - 0.5);
    }
  }
  const rms = jerks.length ? Math.sqrt(jerks.reduce((sum, j) => sum + j * j, 0) / jerks.length) : 0;
  const duration = samples.length > 1 ? samples.at(-1).t - samples[0].t : 0;
  const shots = new Set(samples.map(s => s.shot).filter(s => s != null)).size;
  return {
    samples: samples.length, duration: round(duration, 2),
    flow: { peak: round(Math.max(0, ...flows)), p95: round(percentile(flows, 0.95)),
      trackPeak: round(Math.max(0, ...tracking)), trackP95: round(percentile(tracking, 0.95)), limit: round(guides.trackFlow) },
    drift: { peak: round(Math.max(0, ...drifts)), p95: round(percentile(drifts, 0.95)) },
    jerk: { rms: round(rms), p95: round(percentile(jerks, 0.95)) },
    yawRate: round(peakYaw, 1),
    shots: { count: shots, asl: round(lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : duration, 2),
      shortest: lengths.length ? round(Math.min(...lengths), 2) : null, minimum: guides.minShot },
    safe: total ? round(inSafe / total) : null,
    centre: total ? round(offset / total) : null,
  };
}
