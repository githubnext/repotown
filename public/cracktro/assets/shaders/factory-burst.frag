// Factory burst dispatch board for #feature-shaders. Draws behind the SVG tiles in a 900 × 112 board space.
// Row 0 sends all nine triggers to factory A; row 1 splits them across A, B and C. Each row has nine tiles in three
// groups of three. u_laneRG holds the states of tiles 3G..3G+2 of row R:
// 0 ready, 1 queued, 2 running, 3 finished, 4 refused.
precision mediump float;

uniform vec2 u_resolution;
uniform float u_time;
uniform vec3 u_lane00, u_lane01, u_lane02, u_lane10, u_lane11, u_lane12;
uniform vec3 u_base, u_accept, u_refuse;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float pick(vec3 v, float k) { return k < 0.5 ? v.x : k < 1.5 ? v.y : v.z; }

float stateAt(float row, float col) {
  float group = floor(col / 3.0), k = col - group * 3.0;
  if (row < 0.5) return group < 0.5 ? pick(u_lane00, k) : group < 1.5 ? pick(u_lane01, k) : pick(u_lane02, k);
  return group < 0.5 ? pick(u_lane10, k) : group < 1.5 ? pick(u_lane11, k) : pick(u_lane12, k);
}

// Signed distance to a rounded tile of half size b and corner radius r.
float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x / u_resolution.x * 900.0, (1.0 - gl_FragCoord.y / u_resolution.y) * 112.0);
  float row = p.y < 56.0 ? 0.0 : 1.0;
  float col = clamp(floor(p.x / 100.0), 0.0, 8.0);
  vec2 local = p - vec2(50.0 + col * 100.0, 28.0 + row * 56.0);
  float state = stateAt(row, col);
  float d = box(local, vec2(40.0, 19.0), 5.0);
  float inside = 1.0 - smoothstep(-0.5, 0.5, d);
  float halo = exp(-max(d, 0.0) / 6.0) * step(0.0, d);

  vec3 color = u_base;
  float alpha = 0.0;

  // Accepted work flows along the lane's rail only while one of its runs is executing.
  float active = 0.0;
  for (int c = 0; c < 9; c++) {
    float s = stateAt(row, float(c));
    active = max(active, step(1.5, s) * step(s, 2.5));
  }
  float rail = exp(-abs(p.y - 28.0 - row * 56.0) / 2.5) * (1.0 - inside);
  float dots = smoothstep(0.55, 0.95, sin((p.x - u_time * 140.0) * 0.12));
  float flow = rail * dots * active;
  color = mix(color, u_accept, flow);
  alpha = max(alpha, flow * 0.33);

  if (state > 0.5 && state < 1.5) {
    // Queued: a slow breathing fill.
    float breathe = 0.16 + 0.06 * sin(u_time * 3.0 + col);
    color = mix(color, u_accept, inside);
    alpha = max(alpha, inside * breathe);
  } else if (state > 1.5 && state < 2.5) {
    // Running: diagonal stripes sliding right, with a same-hue glow.
    float stripes = smoothstep(0.35, 0.65, fract((local.x + local.y - u_time * 60.0) / 14.0));
    color = mix(color, u_accept, max(inside, halo));
    alpha = max(alpha, inside * (0.28 + 0.3 * stripes));
    alpha = max(alpha, halo * 0.33);
  } else if (state > 2.5 && state < 3.5) {
    // Finished: a settled solid fill.
    color = mix(color, u_accept, inside);
    alpha = max(alpha, inside * 0.42);
  } else if (state > 3.5) {
    // Refused: the tile cracks and sheds debris below the lane.
    float crack = smoothstep(0.42, 0.5, noise(local * 0.35 + vec2(col * 7.0, row * 13.0)));
    vec2 fall = local - vec2(0.0, mod(u_time * 18.0 + hash(vec2(col, row)) * 20.0, 22.0));
    float debris = (1.0 - smoothstep(-0.5, 0.5, box(fall, vec2(40.0, 19.0), 5.0))) * step(0.82, noise(fall * 0.6 + col)) * (1.0 - inside);
    color = mix(color, u_refuse, max(inside, debris));
    alpha = max(alpha, inside * (0.18 + 0.3 * crack));
    alpha = max(alpha, debris * 0.33);
  }

  gl_FragColor = vec4(color, alpha);
}
