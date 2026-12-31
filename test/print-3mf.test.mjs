import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { profile, trays } from "../scripts/print-3mf.mjs";

test("headless slicing resolves inherited Studio settings and machine templates", t => {
  const root = mkdtempSync(join(tmpdir(), "repotown-profiles-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "machine"));
  const save = (name, data) => writeFileSync(join(root, "machine", `${name}.json`), JSON.stringify(data));
  save("base", { nozzle_diameter: ["0.4"], printable_height: "256" });
  save("common", { inherits: "base", include: ["start"] });
  save("start", { name: "start", machine_start_gcode: "; start" });
  save("printer", { name: "printer", inherits: "common", printable_height: "180" });
  assert.deepEqual(profile(root, "machine", "printer"), {
    name: "printer", nozzle_diameter: ["0.4"], printable_height: "180", machine_start_gcode: "; start",
  });
});

test("the AMS map has one distinct physical tray per model color", () => {
  const colors = ["#000000", "#FFFFFF"];
  assert.equal(trays(colors), "0,1");
  assert.equal(trays(colors, "3,0"), "3,0");
  for (const invalid of ["0", "1,1", "0,4", "1,2,3", "1,-1"])
    assert.throws(() => trays(colors, invalid), /AMS tray/);
});
