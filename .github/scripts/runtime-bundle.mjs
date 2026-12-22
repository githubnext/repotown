// Reproducible static game and optional Node server, ready to unpack and run.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { RELEASE_TAG, stampRuntime } from "../../scripts/release.mjs";
import { checkRuntimeJSON, RUNTIME_FILES } from "../../scripts/runtime-files.mjs";

export { RUNTIME_FILES };
export const MANIFEST = "manifest.json";
const PLUGIN_FILES = [
  "plugin.json", ".github/plugin/marketplace.json",
  ...["extension.json", "extension.mjs", "bridge.mjs", "clover.mjs", "fit.mjs", "repotown.png", "test.html", "iframe.html"]
    .map(name => `com.github.copilot/extensions/repotown/${name}`),
  "scripts/scan-town.mjs", "scripts/playbook-study.mjs", "scripts/extension-design.mjs", "scripts/extension-study.mjs",
  "scripts/extension-capacity-study.mjs", "scripts/extension-decomposition-study.mjs", "scripts/extension-recipe-study.mjs",
  "scripts/production-study.mjs", "scripts/check-approvals.mjs",
  "scripts/policy/catalog.contributes.json",
  ...["catalog", "data", "fit-town", "fit", "history", "metrics", "npc-policy", "simulator", "statistics", "train"]
    .map(name => `scripts/policy/${name}.mjs`),
].map(path => [path, fileURLToPath(new URL(`../../${path}`, import.meta.url))]);

const sha256 = data => createHash("sha256").update(data).digest("hex");

function octal(value, width) {
  return value.toString(8).padStart(width - 1, "0") + "\0";
}

function header(name, size, mtime) {
  if (Buffer.byteLength(name) > 100) throw new Error(`Archive path too long for ustar: ${name}`);
  const block = Buffer.alloc(512);
  block.write(name, 0, "utf8");
  block.write(octal(0o644, 8), 100);
  block.write(octal(0, 8), 108);
  block.write(octal(0, 8), 116);
  block.write(octal(size, 12), 124);
  block.write(octal(mtime, 12), 136);
  block.fill(" ", 148, 156);
  block.write("0", 156);
  block.write("ustar\0" + "00", 257);
  let sum = 0;
  for (const byte of block) sum += byte;
  block.write(octal(sum, 7) + " ", 148);
  return block;
}

export function tar(entries, mtime = 0) {
  const parts = [];
  for (const [name, data] of entries) {
    parts.push(header(name, data.length, mtime), data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}

function buildBundle(name, tag, sources, mtime) {
  if (!RELEASE_TAG.test(tag)) throw new Error(`Expected a vMAJOR.MINOR.PATCH tag, got "${tag}"`);
  checkRuntimeJSON();
  const files = sources.map(([path, source]) => {
    let data = readFileSync(source);
    if (path === "public/engine/city.js") data = Buffer.from(stampRuntime(data.toString(), tag));
    if (path === "plugin.json" || path === ".github/plugin/marketplace.json") {
      const metadata = JSON.parse(data.toString());
      const plugin = path === "plugin.json" ? metadata : metadata.plugins.find(entry => entry.name === "repotown");
      plugin.version = tag.slice(1);
      data = Buffer.from(JSON.stringify(metadata, null, 2) + "\n");
    }
    if (path === "package.json") {
      // The release is prebuilt: omit development dependencies and lifecycle hooks.
      const { name, type, engines, scripts: { start, serve, diagnose, statebyte } } = JSON.parse(data.toString());
      data = Buffer.from(JSON.stringify({ name, private: true, type, engines, scripts: { start, serve, diagnose, statebyte } }, null, 2) + "\n");
    }
    return [path, data];
  });
  const manifest = {
    name,
    version: tag.slice(1),
    tag,
    files: files.map(([path, data]) => ({ path, size: data.length, sha256: sha256(data) })),
  };
  const entries = [...files, [MANIFEST, Buffer.from(JSON.stringify(manifest, null, 2) + "\n")]];
  const archive = gzipSync(tar(entries, mtime), { level: 9 });
  archive[9] = 3; // gzip OS byte: zlib writes a platform-specific value; pin Unix for reproducibility.
  const filename = `${name}-${tag}.tar.gz`;
  return { name: filename, archive, manifest, checksums: `${sha256(archive)}  ${filename}\n` };
}

export function buildRuntimeBundle(tag, { mtime = 0 } = {}) {
  return buildBundle("repotown-runtime", tag, RUNTIME_FILES, mtime);
}

export function buildPluginBundle(tag, { mtime = 0 } = {}) {
  return buildBundle("repotown-copilot-plugin", tag, [...RUNTIME_FILES, ...PLUGIN_FILES], mtime);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tag, out = "dist"] = process.argv.slice(2);
  const mtime = Number(process.env.SOURCE_DATE_EPOCH ?? 0);
  if (!Number.isSafeInteger(mtime) || mtime < 0) throw new Error("SOURCE_DATE_EPOCH must be a non-negative integer");
  const bundles = [buildRuntimeBundle(tag, { mtime }), buildPluginBundle(tag, { mtime })];
  mkdirSync(out, { recursive: true });
  for (const bundle of bundles) {
    writeFileSync(join(out, bundle.name), bundle.archive);
    console.log(join(out, bundle.name));
  }
  writeFileSync(join(out, "SHA256SUMS"), bundles.map(bundle => bundle.checksums).join(""));
  console.log(join(out, "SHA256SUMS"));
}
