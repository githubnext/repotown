import { checkVector, finite, record } from "./shader-program.js";

const node = (op, ...inputs) => ({ op, inputs });
const uv = node("uv");
const radius = node("distance", "uv", "$center");
const phase = node("multiply", "$time", "$speed");
const paint = input => node("gradient", input, "$background", "$color");
const center = [[.5, .5], 0, 1];
const density = [8, 1, 32];
const speed = [.6, 0, 2];
const color = ["#54efd2", 0, 1], background = ["#0b2136", 0, 1];

// Each parameter is [default, minimum, maximum], component-wise.
export const presets = {
  flow: {
    params: { color, background, density, speed, direction: [[1, 0], -1, 1], intensity: [.55, 0, 1] },
    nodes: { uv, phase, packets: node("stripes", "uv", "$direction", "$density", "phase", "$intensity"),
      output: paint("packets") },
  },
  heatmap: {
    params: { color, background, center, density, radius: [.65, .1, 1.5] },
    nodes: { uv, radius, level: node("smoothstep", 0, "$radius", "radius"),
      lines: node("contours", "level", "$density"), base: node("gradient", "level", "$color", "$background"),
      output: node("gradient", "lines", "base", [1, .74, .3]) },
  },
  pulse: {
    params: { color, background, center, speed, density },
    nodes: { uv, radius, phase, offset: node("multiply", "phase", -1),
      rings: node("multiply", "radius", "$density"), wave: node("add", "rings", "offset"),
      band: node("contours", "wave", 1), output: paint("band") },
  },
  surface: {
    params: { color, background, density, elevation: [.12, 0, .5], center },
    nodes: { uv, radius, angle: node("multiply", "radius", "$density"), wave: node("sin", "angle"),
      height: node("multiply", "wave", "$elevation"), level: node("add", "height", .5), output: paint("level") },
  },
  reveal: {
    params: { color, threshold: [.5, 0, 1] },
    nodes: { uv, x: node("dot", "uv", [1, 0]), delta: node("multiply", "x", -1),
      boundary: node("add", "$threshold", "delta"), alpha: node("smoothstep", -.02, .02, "boundary"),
      output: node("opacity", "$color", "alpha") },
  },
};

export function preset(name, params, material) {
  if (!Object.hasOwn(presets, name)) throw new Error(`Unknown shader preset ${name}; choose ${Object.keys(presets).join(", ")}`);
  const { nodes, params: schema } = presets[name];
  record(params, name, Object.keys(schema));
  const defaults = Object.fromEntries(Object.entries(schema).map(([key, [value]]) => [key, value]));
  const light = {};
  if (!Object.hasOwn(params, "color")) light.color = [.01, .36, .39];
  if (!Object.hasOwn(params, "background")) light.background = [.9, .97, 1];
  function validate(key, value) {
    const [base, min, max] = schema[key];
    const width = typeof base === "string" ? 3 : base.length;
    if (width) checkVector(value, width, `${name}.${key}`);
    if (width ? value.some(x => x < min || x > max) : !finite(value) || value < min || value > max)
      throw new Error(`${name}.${key}: expected ${min} to ${max}`);
    if (key === "direction" && Math.hypot(...value) < .001) throw new Error("flow.direction: expected nonzero direction");
  }
  const graph = { nodes, output: "output" };
  if (material && name === "surface") graph.displacement = "height";
  return { graph, params: { ...defaults, ...params }, light, validate };
}
