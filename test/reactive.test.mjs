import assert from "node:assert/strict";
import { test } from "node:test";
import { batch, derived, effect, onCleanup, state, untracked } from "../src/engine/ui/reactive.js";

test("batched writes settle chained values before a shared consumer runs", () => {
  const count = state(1);
  const doubled = derived(() => count.get() * 2);
  const label = derived(() => `Total: ${doubled.get()}`);
  const seen = [];
  const handle = effect(() => seen.push([count.get(), label.get()]));
  batch(() => {
    count.set(2);
    batch(() => count.set(n => n + 1));
  });
  assert.deepEqual(seen, [[1, "Total: 2"], [3, "Total: 6"]]);
  handle.stop();
  label.dispose();
  doubled.dispose();
  count.set(4);
  assert.equal(doubled.get(), 6);
  assert.equal(seen.length, 2);
});

test("effects track current reads once, release old dependencies and clean up on abort", () => {
  const owner = new AbortController();
  const open = state(true), count = state(1);
  const log = [];
  effect(() => {
    const value = open.get() ? count.get() + count.get() : untracked(count.get);
    log.push(value);
    onCleanup(() => log.push("cleanup"));
  }, { signal: owner.signal });
  count.set(2);
  count.set(2);
  open.set(false);
  count.set(3);
  owner.abort();
  open.set(true);
  assert.deepEqual(log, [2, "cleanup", 4, "cleanup", 2, "cleanup"]);
});

test("creating a derived value inside a mounted component does not remount it on input", () => {
  const filter = state("all");
  const mounts = [];
  const owner = effect(() => {
    const selected = derived(() => filter.get().toUpperCase());
    mounts.push(selected);
    onCleanup(selected.dispose);
  });
  filter.set("npc");
  assert.deepEqual(mounts.map(value => value.get()), ["NPC"]);
  owner.stop();
});
