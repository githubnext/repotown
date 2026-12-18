// The mesh's glow channel uses negative values for lamps, 0..1 for emission,
// and 2..3 for water. Built-in procedural materials start at 4.
export const FACTORY_SCAN = 4;
export const FACTORY_SCAN_STILL = 5;
export const MOTION_TRAIL = 6;
export const MOTION_TRAIL_STILL = 8;
export const MOTION_TRAIL_SPEED = 0.18;

// Exact-real bounds and phase model: spec/FactoryScan.fst.
export const FACTORY_SCAN_GLSL = `
float factoryScan(vec2 coords) {
  float band = abs(fract(coords.x) - 0.5);
  float beam = 1.0 - smoothstep(0.06, 0.28, band);
  float lines = 1.0 - smoothstep(0.08, 0.3, abs(fract(coords.y) - 0.5));
  return 0.3 + 0.7 * beam * (0.65 + 0.35 * lines);
}`;

export const MOTION_TRAIL_GLSL = `
float motionTrail(float progress) {
  float band = abs(fract(progress) - 0.5);
  float beam = 1.0 - smoothstep(0.055, 0.24, band);
  return 0.28 + 0.72 * beam;
}`;
