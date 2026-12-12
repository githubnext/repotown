// Reproducible static game and optional Node server, ready to unpack and run.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { RELEASE_TAG, stampRuntime } from "../../release.mjs";
import { PUBLIC_FILES } from "../../serve.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

// The server uses CommonJS engine modules directly, not just the browser bundle.
export const RUNTIME_FILES = [
  ...PUBLIC_FILES,
  ...readdirSync(join(ROOT, "engine/city"), { recursive: true })
    .filter(file => file.endsWith(".js")).map(file => `engine/city/${file.replaceAll("\\", "/")}`),
  "serve.mjs", "hosted.mjs", "is-main.mjs", "debug.mjs", "city/multiplayer.mjs", "city/real.mjs", "city/repo.mjs", "city/tasks.mjs", "city/history.mjs",
  "room/github.mjs", "room/qr.mjs", "room/server.mjs", "room/socket.mjs", "room/phone/page.mjs",
  "LICENSE", "README.md", "city.md", "room.md", "hosted-auth-spec.md", "engine/city.proto", "release-notes.md",
].sort().map(file => [file, join(ROOT, file)]);

export const MANIFEST = "manifest.json";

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

export function buildRuntimeBundle(tag, { mtime = 0 } = {}) {
  if (!RELEASE_TAG.test(tag)) throw new Error(`Expected a vMAJOR.MINOR.PATCH tag, got "${tag}"`);
  const files = RUNTIME_FILES.map(([path, source]) => [path, path === "engine/city.js" ? Buffer.from(stampRuntime(readFileSync(source, "utf8"), tag)) : readFileSync(source)]);
  const manifest = {
    name: "repotown-runtime",
    version: tag.slice(1),
    tag,
    files: files.map(([path, data]) => ({ path, size: data.length, sha256: sha256(data) })),
  };
  const entries = [...files, [MANIFEST, Buffer.from(JSON.stringify(manifest, null, 2) + "\n")]];
  const archive = gzipSync(tar(entries, mtime), { level: 9 });
  archive[9] = 3; // gzip OS byte: zlib writes a platform-specific value; pin Unix for reproducibility.
  const name = `repotown-runtime-${tag}.tar.gz`;
  return { name, archive, manifest, checksums: `${sha256(archive)}  ${name}\n` };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tag, out = "dist"] = process.argv.slice(2);
  const mtime = Number(process.env.SOURCE_DATE_EPOCH ?? 0);
  if (!Number.isSafeInteger(mtime) || mtime < 0) throw new Error("SOURCE_DATE_EPOCH must be a non-negative integer");
  const bundle = buildRuntimeBundle(tag, { mtime });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, bundle.name), bundle.archive);
  writeFileSync(join(out, "SHA256SUMS"), bundle.checksums);
  console.log(join(out, bundle.name));
  console.log(join(out, "SHA256SUMS"));
}
