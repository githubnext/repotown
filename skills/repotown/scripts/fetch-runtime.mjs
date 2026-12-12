import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repo = "githubnext/repotown";
const tag = execFileSync("gh", ["release", "view", "--repo", repo, "--json", "tagName", "--jq", ".tagName"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
}).trim();
if (!/^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(tag)) {
  throw new Error(`Expected a stable RepoTown release tag, got "${tag}"`);
}

const archive = `repotown-runtime-${tag}.tar.gz`;
const dir = mkdtempSync(join(tmpdir(), "repotown-runtime-"));
/** @type {import("node:child_process").ExecFileSyncOptions} */
const options = { cwd: dir, stdio: ["ignore", 2, "inherit"] };
try {
  execFileSync("gh", ["release", "download", tag, "--repo", repo, "--pattern", archive, "--pattern", "SHA256SUMS"], options);
  const sums = readFileSync(join(dir, "SHA256SUMS"), "utf8");
  const matches = sums.split(/\r?\n/).map(line => /^([0-9a-f]{64}) [ *](.+)$/i.exec(line))
    .filter(entry => entry?.[2] === archive);
  if (matches.length !== 1) throw new Error(`Expected exactly one SHA256SUMS entry for ${archive}`);
  const actual = createHash("sha256").update(readFileSync(join(dir, archive))).digest("hex");
  if (matches[0][1].toLowerCase() !== actual) throw new Error(`SHA-256 mismatch for ${archive}`);

  execFileSync("tar", ["-xzf", archive], options);
  unlinkSync(join(dir, archive));
  unlinkSync(join(dir, "SHA256SUMS"));
} catch (error) {
  rmSync(dir, { recursive: true, force: true });
  throw error;
}

console.log(dir);
