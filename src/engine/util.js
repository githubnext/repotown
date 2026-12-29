// Shared helpers for the city engine: validation errors, text coercion, hashing and the seeded random source.
const fail = message => { throw new Error(`RepoTown: ${message}`); };

const text = (value, where, max = 160) => {
  if (value == null) return "";
  if (typeof value !== "string" && typeof value !== "number") fail(`${where} must be text`);
  return String(value).replace(/\s+/g, " ").trim().slice(0, max);
};
const oneOf = (value, allowed, where) => {
  if (!allowed.includes(value)) fail(`${where} is ${JSON.stringify(value)}; expected one of ${allowed.join(", ")}`);
  return value;
};
const link = (value, where) => {
  if (value == null || value === "") return "";
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) fail(`${where} must be an http(s) URL`);
  return value;
};
const isObject = value => !!value && typeof value === "object" && !Array.isArray(value);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const jsonPropertyPath = (path, key) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;

export function canonical(value) {
  return JSON.stringify(value, (_, v) => {
    if (typeof v === "number" && !Number.isFinite(v) || v === undefined) throw new TypeError("Not finite JSON data");
    return v && typeof v === "object" && !Array.isArray(v) ?
      Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v;
  });
}

// Deterministic per-string hash in [0, 1): tree placement, crane phases and default world seeds.
const hash = value => { let h = 2166136261; for (const ch of String(value)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };

/** Seeded PRNG (mulberry32): the same seed replays the same simulation. Returns () => number in [0, 1). */
function random(seed) {
  let a = typeof seed === "number" && Number.isFinite(seed) ? seed >>> 0 : Math.floor(hash(seed) * 4294967296) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.state = () => a;
  return next;
}

export { fail, text, oneOf, link, isObject, clamp, jsonPropertyPath, hash, random };
