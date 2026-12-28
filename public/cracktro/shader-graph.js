import { checkVector, finite, record } from "./shader-program.js";

// Socket widths, result width, trusted emitter, optional shared GLSL.
export const operations = {
  uv: [[], 2, () => "uv"],
  distance: [[2, 2], 1, (a, b) => `distance(${a},${b})`],
  dot: [[2, 2], 1, (a, b) => `dot(${a},${b})`],
  add: [[1, 1], 1, (a, b) => `${a}+${b}`],
  multiply: [[1, 1], 1, (a, b) => `${a}*${b}`],
  sin: [[1], 1, a => `sin(${a})`],
  abs: [[1], 1, a => `abs(${a})`],
  smoothstep: [[1, 1, 1], 1, (a, b, x) => `smoothstep(${a},${b},${x})`],
  gradient: [[1, 3, 3], 3, (x, a, b) => `mix(${a},${b},clamp(${x},0.,1.))`],
  opacity: [[3, 1], 4, (rgb, a) => `vec4(${rgb},clamp(${a},0.,1.))`],
  contours: [[1, 1], 1, (x, n) => `1.-smoothstep(.015,.065,abs(fract(${x}*${n}+.5)-.5))`],
  stripes: [[2, 2, 1, 1, 1], 1, (...args) => `stripes(${args.join(",")})`,
    `float stripes(vec2 p, vec2 direction, float density, float phase, float fill) {
      vec2 d = normalize(direction);
      vec2 q = mat2(d.x,-d.y,d.y,d.x)*(p-.5);
      float row = q.y*7.+.5;
      float lane = abs(fract(row)-.5);
      float t = fract(q.x*density-phase+floor(row)*.37);
      float width = .04+.39*fill;
      float packet = 1.-smoothstep(width,width+.018,abs(t-.5)+lane*lane*.6);
      return .16*(1.-smoothstep(.01,.04,lane))+packet*(1.-smoothstep(.16,.19,lane));
    }`],
};

function literal(value) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value.slice(1).match(/../g).map(x => parseInt(x, 16)/255) : value;
}
function widthOf(value, path) {
  if (finite(value)) return 1;
  if (!Array.isArray(value) || value.length < 2 || value.length > 4)
    throw new Error(`${path}: expected finite float, vec2–4 or #rrggbb`);
  checkVector(value, value.length, path);
  return value.length;
}
const type = width => width === 1 ? "float" : `vec${width}`;

export function compileGraph({ graph, params = {}, validate, light }, material = false) {
  const { nodes, output, displacement } = record(graph, "shader", material ? ["nodes", "output", "displacement"] : ["nodes", "output"]);
  const ids = Object.keys(record(nodes, "nodes"));
  const values = Object.create(null), names = Object.create(null);
  for (const [index, key] of Object.keys(record(params, "params")).sort().entries()) {
    values[key] = literal(params[key]);
    names[key] = `p${index}`;
    validate?.(key, values[key]);
  }
  const used = new Set(), visited = new Set(), lines = {};
  function stage(vertex, root) {
    const stageName = vertex ? "vertex" : "fragment";
    const uniforms = new Set(), helpers = new Set(), statements = [], cache = new Map(), visiting = new Set();
    function input(value, path, depth) {
      value = literal(value);
      if (typeof value !== "string") {
        const width = widthOf(value, path);
        return { width, code: width === 1 ? `(${value.toExponential()})`
          : `vec${width}(${value.map(x => x.toExponential()).join(",")})` };
      }
      if (value === "$time") {
        uniforms.add("uniform float u_time;");
        return { width: 1, code: "u_time" };
      }
      if (value.startsWith("$")) {
        const key = value.slice(1), data = values[key];
        if (!Object.hasOwn(values, key)) throw new Error(`${path}: unknown parameter ${value}`);
        const width = widthOf(data, key);
        used.add(key);
        uniforms.add(`uniform ${type(width)} ${names[key]};`);
        return { width, code: names[key] };
      }
      if (depth > 16) throw new Error(`${path}: maximum depth 16`);
      if (visiting.has(value)) throw new Error(`${path}: cycle through ${value}`);
      if (cache.has(value)) {
        const previous = cache.get(value);
        if (depth + previous.height > 16) throw new Error(`${path}: maximum depth 16`);
        return previous;
      }
      if (!Object.hasOwn(nodes, value)) throw new Error(`${path}: unknown node ${value}`);
      const { op, inputs = [] } = record(nodes[value], value, ["op", "inputs"]);
      if (typeof op !== "string" || !Object.hasOwn(operations, op)) throw new Error(`${value}: unknown operation ${op}`);
      const [signature, width, emit, helper] = operations[op];
      if (!Array.isArray(inputs) || inputs.length !== signature.length)
        throw new Error(`${value}.${op}: expected ${signature.length} inputs`);
      visiting.add(value);
      const args = signature.map((expected, i) => {
        const socket = `${value}.${op}[${i}]`;
        const arg = input(inputs[i], socket, depth+1);
        if (arg.width !== expected) throw new Error(`${socket}: expected ${type(expected)}, got ${type(arg.width)}`);
        return arg;
      });
      visiting.delete(value);
      visited.add(value);
      if (helper) helpers.add(helper);
      const code = `n${cache.size}`;
      statements.push([value, `${type(width)} ${code}=${emit(...args.map(arg => arg.code))};`]);
      const result = { code, width, height: Math.max(0, ...args.map(a => (a.height ?? -1)+1)) };
      cache.set(value, result);
      return result;
    }
    const result = input(root, vertex ? "displacement" : "output", 1);
    if (vertex ? result.width !== 1 : result.width < 3)
      throw new Error(vertex ? "displacement: expected float" : "output: expected vec3 or vec4");
    const header = material ? ["#version 300 es", "precision highp float;"] : [
      "#ifdef GL_FRAGMENT_PRECISION_HIGH", "precision highp float;", "#else", "precision mediump float;", "#endif",
      "uniform vec2 u_resolution;",
    ];
    if (vertex) header.push("layout(location=0) in vec3 position;", "layout(location=2) in mat4 instance;",
      "uniform bool instanced;", "uniform float pointSize;", "uniform mat4 viewProjection,world;", "out vec2 uv;");
    else if (material) header.push("in vec2 uv;", "out vec4 pixel;");
    header.push(...uniforms, ...helpers, "void main(){");
    if (vertex) header.push("uv=position.xy+.5;");
    else if (!material) header.push("vec2 uv=gl_FragCoord.xy/u_resolution;");
    const start = header.join("\n").split("\n").length+1;
    lines[stageName] = Object.fromEntries(statements.map(([id], i) => [start+i, id]));
    const end = vertex
      ? `gl_PointSize=pointSize; gl_Position=viewProjection*world*(instanced?instance:mat4(1.))*vec4(position+vec3(0.,0.,${result.code}),1.);`
      : `${material ? "pixel" : "gl_FragColor"}=${result.width === 3 ? `vec4(${result.code},1.)` : result.code};`;
    return [...header, ...statements.map(([, text]) => text), end, "}"].join("\n");
  }
  const fragment = stage(false, output);
  const vertex = material ? stage(true, displacement ?? 0) : undefined;
  for (const id of ids) if (!visited.has(id)) throw new Error(`Unused shader node ${id}`);
  for (const key of Object.keys(values)) if (!used.has(key)) throw new Error(`Unused shader parameter ${key}`);
  return { fragment, vertex, lines, names, params: values, validate, light };
}
