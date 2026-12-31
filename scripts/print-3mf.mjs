import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { bambuSettings, connectUrl } from "../src/engine/ui/print-3mf.js";

const usage = `node scripts/print-3mf.mjs FILE.3mf --printer NAME [--ams-map 0,1,...] [--print]
node scripts/print-3mf.mjs FILE.3mf --connect MODEL [--link-only]
Slice with Bambu Studio and preview the job locally. Only --print uploads and starts it.
--connect opens the sliced job in Bambu Connect for confirmation instead of using bambu-rs.
--link-only prints the Bambu Connect deep link without opening the app.
MODEL: a1mini, a1, p1s, p2s, x1, x1c, x1e. The sliced file stays beside the input.
NAME is a saved bambu-rs printer. Set BAMBU_PROFILES to Studio's resources/profiles/BBL
directory and BAMBU_STUDIO to the executable if it isn't bambu-studio on PATH.`;

const machines = new Map([
  ["a1mini", "A1 mini"], ["a1", "A1"], ["p1s", "P1S"], ["p2s", "P2S"],
  ["x1", "X1"], ["x1c", "X1 Carbon"], ["x1e", "X1E"],
]);

// Studio's CLI loads settings by path without resolving the bundled profile hierarchy.
export function profile(root, type, name) {
  const { inherits, include = [], ...settings } = JSON.parse(readFileSync(join(root, type, `${name}.json`), "utf8"));
  return Object.assign(inherits ? profile(root, type, inherits) : {},
    ...include.map(template => profile(root, type, template)), settings);
}

function metadata(file, name) {
  return JSON.parse(execFileSync("unzip", ["-p", file, `Metadata/${name}`], { encoding: "utf8" }));
}

export function trays(colors, mapping) {
  const slots = mapping === undefined ? colors.map((_, i) => String(i)) : mapping.split(",");
  if (slots.length !== colors.length || new Set(slots).size !== slots.length || slots.some(slot => !/^[0-3]$/.test(slot)))
    throw new Error(`Supply one distinct AMS tray (0–3) per color: ${colors.join(", ")}`);
  return slots.join(",");
}

function exportConnect(file, output, linkOnly) {
  // The app may read the file after the launcher exits and the slicing directory is removed.
  const name = basename(file).replace(/\.3mf$/i, "");
  const saved = join(dirname(file), `${name}-${basename(output)}`);
  copyFileSync(output, saved, constants.COPYFILE_EXCL);
  console.log(`Sliced file: ${saved}`);
  const url = connectUrl(saved, name);
  if (!url) throw new Error("Bambu Connect requires an absolute local path to the sliced job");
  console.log(url);
  if (linkOnly) return;
  if (process.platform === "win32") execFileSync("rundll32.exe", ["url.dll,FileProtocolHandler", url]);
  else execFileSync(process.platform === "darwin" ? "open" : "xdg-open", [url]);
}

function run(file, options) {
  const root = process.env.BAMBU_PROFILES;
  if (!root) throw new Error(usage);
  const preset = metadata(file, "project_settings.config");
  const colors = preset.filament_colour;
  if (!isDeepStrictEqual(preset, bambuSettings(colors))) throw new Error("Not a RepoTown Bambu preset");
  const mapping = trays(colors, options["ams-map"]);
  const target = ["--printer", options.printer];
  const model = options.connect || JSON.parse(execFileSync("bambu", ["config", "show", ...target, "--json"], { encoding: "utf8" })).model;
  const machine = machines.get(model.toLowerCase());
  if (!machine) throw new Error(`Unsupported Bambu printer: ${model}`);
  const printer = profile(root, "machine", `Bambu Lab ${machine} ${preset.nozzle_diameter[0]} nozzle`);
  const processSettings = profile(root, "process", printer.default_print_profile);
  const filament = profile(root, "filament", printer.default_filament_profile[0]);
  if (!printer.machine_start_gcode || !printer.machine_end_gcode || !printer.change_filament_gcode ||
      !filament.name.startsWith("Bambu PLA Basic @") || filament.filament_type[0] !== preset.filament_type[0])
    throw new Error(`Incomplete machine or PLA Basic profile for ${printer.name}`);

  const cwd = mkdtempSync(join(tmpdir(), "repotown-"));
  try {
    const { layer_height, enable_support, enable_prime_tower, wipe_tower_x, wipe_tower_y } = preset;
    Object.assign(processSettings, { layer_height, enable_support, enable_prime_tower, wipe_tower_x, wipe_tower_y });
    for (const settings of [printer, processSettings, filament])
      writeFileSync(join(cwd, `${settings.type}.json`), JSON.stringify(settings));
    const output = join(cwd, `${basename(cwd)}.gcode.3mf`);
    execFileSync(process.env.BAMBU_STUDIO || "bambu-studio", [
      "--load-settings", "machine.json;process.json", "--load-filaments", colors.map(() => "filament.json").join(";"),
      "--filament-colour", colors.join(";"), "--curr-bed-type", preset.curr_bed_type,
      "--orient", "0", "--arrange", "1", "--slice", "0", "--export-3mf", output, file,
    ], { cwd, stdio: "inherit" });
    const plate = metadata(output, "plate_1.json");
    if (!isDeepStrictEqual(plate.filament_colors, colors)) throw new Error("Sliced colors do not match the preset");
    if (options.connect) return exportConnect(file, output, options["link-only"]);
    execFileSync("bambu", ["job", "start", ...target, "--upload", output, "--ams-map", mapping,
      options.print ? "--confirm" : "--dry-run"], { stdio: "inherit" });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      printer: { type: "string" }, connect: { type: "string" }, "ams-map": { type: "string" },
      print: { type: "boolean" }, "link-only": { type: "boolean" }, help: { type: "boolean", short: "h" },
    } });
    if (values.help) console.log(usage);
    else if (values["link-only"] && !values.connect) throw new Error("--link-only requires --connect MODEL");
    else if (values.connect !== undefined && (values.printer !== undefined || values.print || values["ams-map"] !== undefined))
      throw new Error("--connect cannot be combined with --printer, --print or --ams-map");
    else if (!(values.printer || values.connect) || positionals.length !== 1 || !/\.3mf$/i.test(positionals[0])) throw new Error(usage);
    else run(resolve(positionals[0]), values);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
