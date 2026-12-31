import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { cartUrl } from "../public/filaments.js";
import { profile, trays } from "../scripts/print-3mf.mjs";
import { connectUrl } from "../src/engine/ui/print-3mf.js";

test("filament short links request one exact US variant per color or reject the whole list", () => {
  assert.equal(cartUrl("#10101,10501,10502,10301"),
    "https://us.store.bambulab.com/cart/41078274654344:1,41135419228296:1,43257238290568:1,565815336288092167:1?storefront=true");
  assert.equal(cartUrl("#10105"), "https://us.store.bambulab.com/cart/42844629008520:1?storefront=true");
  assert.equal(cartUrl("#10101,10102,10103,10104,10105"),
    "https://us.store.bambulab.com/cart/41078274654344:1,40475106803848:1,41211562819720:1,42844628975752:1,42844629008520:1?storefront=true");
  for (const hash of ["", "#10101,99999", "#10101,10101", "#constructor"])
    assert.equal(cartUrl(hash), null);
});

test("Connect imports a local absolute path and a separately encoded display name", () => {
  const file = resolve("prints/Blue & green #1.gcode.3mf");
  const url = connectUrl(file, "Blue & green #1");
  assert.equal(url, `bambu-connect://import-file?path=${encodeURIComponent(file)}&name=Blue%20%26%20green%20%231&version=1.0.0`);
  assert.equal(connectUrl("C:\\Prints\\Blue #1.gcode"),
    "bambu-connect://import-file?path=C%3A%5CPrints%5CBlue%20%231.gcode&name=Blue%20%231&version=1.0.0");
  for (const invalid of ["part.gcode.3mf", "/prints/model.3mf", "https://example.com/a.gcode", "//example.com/a.gcode"])
    assert.equal(connectUrl(invalid), null);
});

test("Connect link-only mode cannot start a LAN print", () => {
  const result = spawnSync(process.execPath, ["scripts/print-3mf.mjs", "part.3mf", "--printer", "desk", "--print", "--link-only"], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--link-only requires --connect/);
});

test("Connect cannot request a headless print or silently ignore LAN options", () => {
  for (const option of [["--print"], ["--printer", "desk"], ["--ams-map", "0"]]) {
    const result = spawnSync(process.execPath, ["scripts/print-3mf.mjs", "part.3mf", "--connect", "a1mini", ...option], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--connect cannot be combined/);
  }
});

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
