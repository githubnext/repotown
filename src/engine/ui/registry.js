import { MAX_LAYERS, points, validate } from "./manifest.js";
import { renderer } from "./render.js";
import hud from "./hud.json" with { type: "json" };

let worker, next = 0;
const viewers = new Map();
function connect(receive, fail) {
  if (!worker) {
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "RepoTown UI" });
    worker.onmessage = ({ data }) => viewers.get(data.id)?.receive(data);
    worker.onerror = event => {
      for (const viewer of viewers.values()) viewer.fail(event.message || "UI worker unavailable");
      worker.terminate();
      worker = null;
      viewers.clear();
    };
  }
  const id = ++next;
  viewers.set(id, { receive, fail });
  return {
    send: data => worker.postMessage({ id, ...data }),
    close() {
      if (!viewers.delete(id)) return;
      if (viewers.size) worker.postMessage({ id });
      else { worker.terminate(); worker = null; }
    },
  };
}

function keyOf(binding) {
  return JSON.stringify(binding, (_, value) => typeof value === "object" ?
    Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
}

export function createUI(host) {
  const { stats, head, bar, foot, minimap, commands } = host;
  const picks = new Set([...commands.keys()].filter(id => id.startsWith("pick.")));
  const mount = renderer(host);
  const extensions = new Map(), errors = [], state = Object.create(null);
  let bindings = [], dirty = false, sending = false, closed = false, channel;
  let patch = Object.create(null), ready = Promise.resolve(), resolve;
  let elapsed = 0, renderTime = 0;
  const report = (id, message) => {
    errors.push({ id, message });
    if (errors.length > 32) errors.shift();
  };
  function settle() {
    resolve?.();
    resolve = null;
  }
  function fail(message) {
    closed = true;
    for (const id of extensions.keys()) report(id, message);
    console.error("RepoTown UI:", message);
    settle();
  }
  function receive(result) {
    sending = false;
    if (!dirty) {
      const changed = new Set();
      elapsed = result.elapsed;
      const start = performance.now();
      for (const [i, value] of result.changes) {
        const binding = bindings[i];
        binding.value = value;
        for (const node of binding.nodes) changed.add(node);
      }
      for (const node of changed) node.render();
      renderTime = performance.now() - start;
    }
    flush();
  }
  // At most one message outstanding per viewer. Coalesce bursts and never
  // apply a result from a superseded subscription plan after hot reload.
  function flush() {
    if (sending || closed) return;
    if (!dirty && !Object.keys(patch).length) { settle(); return; }
    try {
      channel ??= connect(receive, fail);
      channel.send({ bindings: dirty ? bindings.map(b => b.spec) : undefined, patch: dirty ? state : patch });
      patch = Object.create(null);
      dirty = false;
      sending = true;
    } catch (err) { fail(err.message); }
  }
  function schedule() {
    if (resolve || closed) return;
    ready = new Promise(done => { resolve = done; });
    queueMicrotask(flush);
  }
  /** @param {import("./state.js").Patch} values */
  function update(values) {
    for (const [field, raw] of Object.entries(values)) {
      const value = typeof raw === "string" ? raw.slice(0, 512) : raw;
      if (Object.hasOwn(state, field) && state[field] === value) continue;
      state[field] = patch[field] = value;
      schedule();
    }
  }
  function rows() {
    if (!bindings.some(b => b.spec.aggregate)) { delete state.entities; return; }
    const entities = host.rows();
    if (!entities && state.entities !== null) {
      for (const ext of extensions.values()) if (ext.nodes.some(n => n.inputs.some(b => b.aggregate))) report(ext.manifest.id, "aggregate exceeds 4096 entities");
    }
    update({ entities });
  }
  function rebuild() {
    const unique = new Map();
    for (const ext of extensions.values()) for (const node of ext.nodes) {
      node.bindings = node.inputs.map(spec => {
        const key = keyOf(spec);
        if (!unique.has(key)) unique.set(key, { spec, nodes: new Set() });
        const binding = unique.get(key);
        binding.nodes.add(node);
        return binding;
      });
      if (!node.inputs.length) node.render();
    }
    bindings = [...unique.values()];
    dirty = true;
    rows();
    schedule();
  }
  function attach(ext, w, parent, alert = false, nested = false) {
    const view = mount(parent, w, alert, nested, ext.ends.get(parent) ?? null);
    const inputs = [];
    const read = spec => {
      if (typeof spec !== "object") return () => spec;
      const i = inputs.push(spec) - 1;
      return () => node.bindings[i].value;
    };
    const value = read(w.value), title = read(w.title), label = read(w.label), max = read(w.max);
    const visible = read(w.visible && { ...w.visible, predicate: true });
    const highlight = read(w.highlight && { ...w.highlight.when, predicate: true });
    const series = w.series?.map(read);
    const node = {
      inputs, bindings: [], command: w.command, remove: view.remove,
      render() {
        if (node.bindings.some(b => b.value === undefined)) return;
        view.draw({ value: value(), title: title(), label: label(), max: max(), visible: visible(), highlight: highlight(), series: series?.map(get => get()) });
      },
    };
    ext.nodes.push(node);
    for (const child of w.children ?? []) attach(ext, child, view.container, false, true);
  }
  function install(input) {
    let current;
    function load(data) {
      let checked;
      try {
        if (closed) throw new Error("UI is closed");
        checked = validate(data, picks);
        const id = checked.manifest.id;
        if (current && (current.manifest.id !== id || extensions.get(id) !== current)) throw new Error("reload requires the same installed extension");
        if (!current && extensions.has(id)) throw new TypeError(`duplicate extension ${id}`);
        let { count, subscriptions } = checked;
        let layers = checked.layers.size;
        for (const ext of extensions.values()) if (ext !== current) {
          if (checked.minimap && ext.minimap) throw new TypeError("duplicate minimap widget");
          count += ext.count;
          layers += ext.layers.size;
          subscriptions += ext.subscriptions;
        }
        if (layers > MAX_LAYERS) throw new RangeError(`UI exceeds ${MAX_LAYERS} minimap layers`);
        if (count > 2048 || subscriptions > 4096 || (!current && extensions.size >= 64)) throw new RangeError("UI capacity exceeded");
        minimap?.contribute(id, checked.layers);
      } catch (err) {
        report(current?.manifest.id ?? (typeof data?.id === "string" ? data.id.slice(0, 64) : "?"), err.message);
        throw err;
      }
      const { manifest } = checked;
      const ends = current?.ends ?? new Map([stats, head, bar].map(parent => [parent, parent.appendChild(host.doc.createComment(manifest.id))]));
      current?.nodes.forEach(n => n.remove());
      current = { ...checked, nodes: [], ends };
      extensions.set(manifest.id, current);
      for (const { widget, point } of manifest.contributes) {
        if (point === "minimap.layers") continue;
        if (widget.type === "minimap") {
          if (minimap) attach(current, widget, foot);
          continue;
        }
        const alert = point === "alerts";
        attach(current, widget, alert ? head : widget.type === "button" ? bar : stats, alert);
      }
      rebuild();
    }
    load(input);
    return Object.freeze({
      reload: load,
      dispose() {
        if (closed || extensions.get(current.manifest.id) !== current) return;
        extensions.delete(current.manifest.id);
        minimap?.contribute(current.manifest.id, null);
        current.nodes.forEach(n => n.remove());
        current.ends.forEach(end => end.remove());
        rebuild();
      },
    });
  }
  const ui = Object.freeze({
    install, points,
    /** @returns {import("./state.js").WorldState} */
    get state() {
      const { entities: _rows, ...facts } = state;
      return Object.freeze(facts);
    },
    get ready() { return ready; },
    get diagnostics() { return structuredClone(errors); },
    get metrics() { return { subscriptions: bindings.length, evaluationMs: elapsed, renderMs: renderTime }; },
  });
  install(hud);
  return {
    ui, update, rows,
    command(name, action) {
      if (action) commands.set(name, action); else commands.delete(name);
      for (const ext of extensions.values()) for (const node of ext.nodes) if (node.command === name) node.render();
    },
    refresh() {
      for (const ext of extensions.values()) for (const node of ext.nodes) node.render();
    },
    destroy() {
      closed = true;
      channel?.close();
      extensions.clear();
      commands.clear();
      settle();
    },
  };
}
