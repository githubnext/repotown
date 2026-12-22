import { compile } from "./validate.js";
import { operators } from "../operators/index.js";

/** A fresh generator for each sample keeps random access independent of frame history. */
function randomFor(id) {
  let seed = 2166136261;
  for (const char of id) seed = Math.imul(seed ^ char.codePointAt(0), 16777619);
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Slot indexes returned to operators are local, so a surviving instance never
// needs its state rewritten when an earlier sibling is removed.
export function createRuntime({ registry = operators, preroll = 0.25, capacity = Infinity } = {}) {
  let graph, sample, nodes, nextId = 1, layoutVersion = 0, slots = [], mounted = new Map();
  const canvases = new Map(), inputs = new Map();
  function load(doc, score) {
    const result = compile(doc, score, registry);
    if (result.errors.length) return { type: "error", message: "Invalid graph or tracks", detail: result.errors };
    graph = structuredClone(result.graph);
    sample = result.sample;
    nodes = result.nodes;
    inputs.clear();
    return null;
  }
  function sampleAt(t) {
    if (!graph || !Number.isFinite(t)) throw new Error("Load a graph and provide finite time");
    const frame = { ...sample(t), inputs, canvases, sample };
    const ops = [], next = new Map(), table = [], order = [], edits = [];
    function tree(id, slide, parent, path, before) {
      const node = nodes.get(id), { def, bindings, context, animated } = node;
      const params = { ...node.params };
      for (const [key, read] of bindings) params[key] = read(frame);
      const key = JSON.stringify([...path, id]);
      let instance = mounted.get(key);
      const host = def.hostContext?.(params);
      const usesRoot = host && path.length === 1;
      const structure = JSON.stringify([context, animated.map(([name]) => name), usesRoot]);
      if (!instance || instance.parent !== parent || instance.def !== def || instance.structure !== structure ||
          def.remount?.(instance.params, params)) {
        const local = [];
        function create(tag, parentId = container, className, sibling) {
          const id = nextId++;
          ops.push({ op: "create", id, parent: parentId, tag, className, before: sibling });
          return id;
        }
        const container = usesRoot ? parent : create("div", parent, "operator", before);
        const slot = (id, prop) => local.push({ id, prop }) - 1;
        const target = host ? parent : container;
        for (const [name, value] of context) ops.push({ op: "styleStatic", id: target, name, value });
        const state = def.mount({
          container, create, slot, random: randomFor(id),
          emit: op => ops.push(op),
        }, params);
        const dynamic = animated.map(([prop]) => slot(target, prop));
        const hostStyles = target === 0 ? context.map(([name]) => name) : [];
        instance = { container, parent, def, structure, state, dynamic, local, hostStyles, values: new Float32Array(local.length) };
      }
      next.set(key, instance);
      const offset = table.length;
      for (const item of instance.local) table.push({ slot: table.length, ...item });
      if (table.length > capacity) throw new RangeError(`Slot capacity ${capacity} exceeded`);
      const childPath = [...path, id];
      for (const [i, child] of node.children.entries()) {
        const later = node.children.slice(i + 1).map(name => mounted.get(JSON.stringify([...childPath, name])))
          .find(item => item?.parent === instance.container);
        const item = tree(child, slide, instance.container, childPath, later?.container);
        if (item.index !== i) {
          ops.push({ op: "styleStatic", id: item.container, name: "order", value: String(i) });
          edits.push([item, "index", i]);
        }
      }
      order.push({ instance, slide, node, offset, params });
      return instance;
    }
    for (const [i, slide] of graph.slides.entries()) {
      let start = slide.start, end = start + slide.duration;
      for (const tr of graph.transitions ?? []) {
        if (tr.from === slide.id) end = Math.max(end, tr.at + tr.duration);
        if (tr.to === slide.id) start = Math.min(start, tr.at);
      }
      if (t < start - preroll || t >= end) continue;
      // A host has no hidden wrapper: even static context would leak during preroll.
      const node = nodes.get(slide.root);
      if (t < start && node.def.hostContext?.(node.params)) continue;
      const later = graph.slides.slice(i + 1).map(s => mounted.get(JSON.stringify([s.id, s.root]))).find(item => item?.container);
      const root = tree(slide.root, slide, 0, [slide.id], later?.container);
      const hidden = t < start;
      if (root.container !== 0 && hidden !== root.hidden) {
        ops.push({ op: "attr", id: root.container, name: "hidden", value: hidden ? "" : null });
        edits.push([root, "hidden", hidden]);
      }
    }
    // A failed sample sends no patch. Keep the last published layout until evaluation succeeds.
    const values = new Float32Array(table.length);
    for (const { instance, slide, node, offset, params } of order) {
      const { state, def, dynamic, values: local } = instance;
      local.fill(0);
      def.update(state, t, params, { ...frame, slide, values: local, random: randomFor(node.id) });
      node.animated.forEach(([, read], i) => { local[dynamic[i]] = read(frame); });
      if (!local.every(Number.isFinite)) throw new Error(`Non-finite value in ${node.id}`);
      values.set(local, offset);
    }
    for (const { instance, params } of order) instance.params = params;
    for (const [item, name, value] of edits) item[name] = value;
    for (const [key, old] of [...mounted].reverse()) {
      if (next.get(key) === old) continue;
      old.def.unmount?.(old.state);
      canvases.delete(old.container);
      for (const name of old.hostStyles)
        if (![...next.values()].some(item => item.hostStyles.includes(name)))
          ops.push({ op: "styleStatic", id: 0, name, value: "" });
      if (old.container !== 0) ops.push({ op: "remove", id: old.container });
    }
    mounted = next;
    const changed = slots.length !== table.length || table.some(({ id, prop }, i) => slots[i].id !== id || slots[i].prop !== prop);
    if (changed) { slots = table; layoutVersion++; }
    return { ops, slots, layoutVersion, values, changed };
  }
  return {
    load, sampleAt, evaluate: sampleAt,
    input(kind, data) { inputs.set(kind, data); },
    canvasReady(id, canvas) {
      if ([...mounted.values()].some(instance => instance.container === id)) canvases.set(id, canvas);
    },
  };
}

export function evaluateAt(graph, tracks, t, options = {}) {
  const { steps, ...runtimeOptions } = options;
  const runtime = createRuntime(runtimeOptions);
  const error = runtime.load(graph, tracks);
  if (error) throw Object.assign(new Error(error.message), { detail: error.detail });
  if (steps) runtime.input("steps", steps);
  const { ops, slots, values } = runtime.sampleAt(t);
  return { ops, slots, values };
}
