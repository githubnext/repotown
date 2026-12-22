import { sharedBytes, sharedViews, WRITE_SEQ, READY_BANK, LAYOUT_VERSION, SLOT_COUNT } from "./protocol.js";

export function mountTargets(root, worker) {
  const elements = new Map([[0, root]]);
  const original = new Map();
  function remember(prop) {
    if (!original.has(prop)) original.set(prop, [root.style.getPropertyValue(prop), root.style.getPropertyPriority(prop)]);
  }
  function restore(prop) {
    const [value, priority] = original.get(prop);
    root.style.setProperty(prop, value, priority);
    original.delete(prop);
  }
  let version = -1, targets = [];
  function forget(el) {
    for (const [id, child] of elements) if (id && el.contains(child)) elements.delete(id);
  }
  function patch({ ops, slots, layoutVersion }) {
    const hostProps = new Set(slots.filter(s => s.id === 0).map(s => s.prop));
    for (const target of targets)
      if (target.el === root && !hostProps.has(target.prop) && original.has(target.prop)) restore(target.prop);
    for (const op of ops) {
      const el = elements.get(op.id);
      switch (op.op) {
        case "create": {
          const node = root.ownerDocument.createElement(op.tag);
          if (op.className) node.className = op.className;
          elements.get(op.parent).insertBefore(node, elements.get(op.before) ?? null);
          elements.set(op.id, node);
          break;
        }
        case "remove": forget(el); el.remove(); break;
        case "text":
          for (const child of el.children) forget(child);
          el.textContent = op.text;
          break;
        case "class": el.className = op.className; break;
        case "attr": op.value == null ? el.removeAttribute(op.name) : el.setAttribute(op.name, op.value); break;
        case "styleStatic":
          if (op.id === 0 && op.value === "" && original.has(op.name)) {
            restore(op.name);
            break;
          }
          if (op.id === 0) remember(op.name);
          el.style.setProperty(op.name, op.value);
          break;
        case "canvas": {
          const node = root.ownerDocument.createElement("canvas");
          node.width = op.width;
          node.height = op.height;
          el.append(node);
          const canvas = node.transferControlToOffscreen();
          worker.postMessage({ type: "canvasReady", id: op.id, canvas }, [canvas]);
          break;
        }
        default: throw new Error(`Unknown patch operation ${op.op}`);
      }
    }
    targets = [];
    for (const prop of hostProps) remember(prop);
    for (const { slot, id, prop } of slots) targets[slot] = { el: elements.get(id), prop, last: NaN };
    version = layoutVersion;
  }
  function apply(layoutVersion, values) {
    if (layoutVersion !== version || values.length !== targets.length) return false;
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i], value = values[i];
      if (target.last === value) continue;
      target.el.style.setProperty(target.prop, String(value));
      target.last = value;
    }
    return true;
  }
  function clear() {
    for (const prop of original.keys()) restore(prop);
    for (const [id, el] of elements) if (id) el.remove();
    elements.clear();
  }
  return { patch, apply, clear };
}

/**
 * Audio time, seek and ticks are in seconds. The host controls playback of the audio source.
 * @param {HTMLElement} root
 * @param {{worker?:Worker,audioTime?:()=>number,inputs?:Record<string,(event:Event)=>unknown>,
 * capacity?:number,transport?:"sab"|"transfer",onError?:(error:unknown)=>void,
 * onApplied?:(t:number,values:Float32Array,slots:import("./protocol.js").SlotDef[])=>void}} [options]
 */
export function createApplier(root, {
  worker = new Worker(new URL("./worker/index.js", import.meta.url), { type: "module" }),
  audioTime, inputs = {}, capacity, transport = globalThis.crossOriginIsolated ? "sab" : "transfer",
  onError = console.error, onApplied = undefined,
} = {}) {
  const sab = transport === "sab" ? new SharedArrayBuffer(sharedBytes(capacity)) : undefined;
  const shared = sab && sharedViews(sab);
  const dom = mountTargets(root, worker);
  const events = new AbortController();
  const post = message => worker.postMessage(message);
  const recycle = ({ values: { buffer } }) => worker.postMessage({ type: "returnBuffer", buffer }, [buffer]);
  let pending, seq = 0, running = false, offset = 0, position = 0, last, raf;
  let snapshot = new Float32Array();
  let slots = [];
  const now = () => audioTime ? audioTime() : performance.now() / 1000 - offset;
  worker.onerror = worker.onmessageerror = onError;
  worker.onmessage = ({ data }) => {
    if (data.type === "error") return onError(data);
    if (data.type === "patch") {
      dom.patch(data);
      slots = data.slots;
      if (shared) snapshot = new Float32Array(data.slots.length);
    } else if (data.type === "frame") {
      if (pending) recycle(pending);
      pending = data;
    }
  };
  for (const [kind, read] of Object.entries(inputs))
    root.addEventListener(kind, event => post({ type: "input", kind, data: read(event) }), { signal: events.signal });
  post({ type: "init", transport, sab, timeOrigin: performance.timeOrigin });
  function frame(ms) {
    raf = requestAnimationFrame(frame);
    if (running) {
      const frameDuration = last == null ? 1 / 60 : Math.min((ms - last) / 1000, 0.1);
      last = ms;
      post({ type: "tick", t: now() + frameDuration, frameDuration });
    }
    if (shared) {
      const { header, banks } = shared;
      const next = Atomics.load(header, WRITE_SEQ);
      if (next === seq || Atomics.load(header, SLOT_COUNT) !== snapshot.length) return;
      const version = Atomics.load(header, LAYOUT_VERSION);
      const bank = Atomics.load(header, READY_BANK);
      const t = shared.times[bank];
      snapshot.set(banks[bank].subarray(0, snapshot.length));
      // A fast producer can lap the reader. Never apply a partially overwritten bank.
      if (Atomics.load(header, SLOT_COUNT) !== snapshot.length || Atomics.load(header, WRITE_SEQ) !== next) return;
      if (dom.apply(version, snapshot)) {
        seq = next;
        onApplied?.(t, snapshot, slots);
      }
    } else if (pending) {
      if (dom.apply(pending.layoutVersion, pending.values)) onApplied?.(pending.t, pending.values, slots);
      recycle(pending);
      pending = undefined;
    }
  }
  raf = requestAnimationFrame(frame);
  return {
    load: (graph, tracks) => post({ type: "load", graph, tracks }),
    play() {
      if (running) return;
      offset = performance.now() / 1000 - position;
      running = true;
      last = undefined;
      post({ type: "play" });
    },
    pause() {
      if (!running) return;
      position = now();
      running = false;
      post({ type: "pause" });
      post({ type: "seek", t: position });
    },
    seek(t, steps = undefined) {
      position = t;
      offset = performance.now() / 1000 - t;
      post({ type: "seek", t, steps });
    },
    destroy() {
      cancelAnimationFrame(raf);
      events.abort();
      worker.terminate();
      dom.clear();
    },
  };
}
