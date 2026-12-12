import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const VERSION_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function parseTag(tag) {
  const match = VERSION_TAG.exec(tag);
  if (!match) return null;

  const version = match.slice(1).map(Number);
  return version.every(Number.isSafeInteger) ? version : null;
}

function compareVersions(a, b) {
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

export function bumpVersion(tags, bump) {
  if (!["patch", "minor", "major"].includes(bump)) {
    throw new Error(`Unknown version increment "${bump}"; expected patch, minor, or major`);
  }

  const latest = tags.map(parseTag).filter(Boolean).sort(compareVersions).at(-1) ?? [0, 0, 0];
  const [major, minor, patch] = latest;

  if (bump === "major") {
    if (major === MAX_SAFE_INTEGER) throw new Error("Major version exceeds JavaScript's safe integer range");
    return `v${major + 1}.0.0`;
  }
  if (bump === "minor") {
    if (minor === MAX_SAFE_INTEGER) throw new Error("Minor version exceeds JavaScript's safe integer range");
    return `v${major}.${minor + 1}.0`;
  }
  if (patch === MAX_SAFE_INTEGER) throw new Error("Patch version exceeds JavaScript's safe integer range");
  return `v${major}.${minor}.${patch + 1}`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const tags = execFileSync("git", ["tag", "--list"], { encoding: "utf8" }).split(/\r?\n/).filter(Boolean);
  console.log(bumpVersion(tags, process.argv[2]));
}
