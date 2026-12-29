import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("NPC exploration prepares a plan before the engine is built", async t => {
  const generated = new URL("../public/engine/", import.meta.url).href;
  const hooks = registerHooks({
    load(url, context, next) {
      assert(!url.startsWith(generated), `Offline planner imported a generated asset: ${url}`);
      return next(url, context);
    },
  });
  t.after(() => hooks.deregister());
  const dir = mkdtempSync(join(tmpdir(), "repotown-npc-exploration-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const history = join(dir, "attempts.json");
  const { explore } = await import("../scripts/explore-behaviors.mjs");
  const plan = async () => JSON.parse(await explore(["plan"], history));

  writeFileSync(history, "[]\n");
  const empty = await plan();
  assert.deepEqual(Object.keys(empty).sort(), ["attempts", "choices", "covered", "total"]);
  assert.deepEqual(empty.attempts, []);
  const [first] = empty.choices;
  assert.deepEqual(Object.keys(first).sort(), ["change", "key"]);

  const attempt = { key: first.key, id: `2026-12-14-behavior-${first.key}` };
  const populated = JSON.stringify([attempt]);
  writeFileSync(history, populated);
  const next = await plan();
  assert.equal(next.total, empty.total);
  assert.equal(next.covered, empty.covered + 1);
  assert.deepEqual(next.attempts, [attempt]);
  assert(!next.choices.some(choice => choice.key === attempt.key));
  assert.equal(readFileSync(history, "utf8"), populated);

  writeFileSync(history, JSON.stringify([attempt, attempt]));
  await assert.rejects(plan, /Unknown or duplicate NPC attempt/);
});
