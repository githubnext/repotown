import { hash } from "./util.js";

// Identifiers only, not a source of workload or sampling randomness.
export function otelId(key, length = 16) {
  let id = "";
  for (let i = 0; i < length; i += 8)
    id += Math.floor(hash(`${i}:${key}`) * 4294967296).toString(16).padStart(8, "0");
  return /^0+$/.test(id) ? `${id.slice(1)}1` : id;
}
