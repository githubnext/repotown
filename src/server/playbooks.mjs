import { constants } from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { definePlaybook, MAX_BOOKS, MAX_BYTES } from "../engine/playbooks/manifest.js";

export const PLAYBOOKS_PATH = "/.repotown/playbooks";

/** Snapshot the launching checkout once. Only validated data and relative diagnostics reach the local town. */
export async function discoverPlaybooks(root) {
  const diagnostics = [], entries = [], counts = new Map();
  let dir = root;
  if (!root) return { manifests: [], diagnostics };
  try {
    for (const name of [".repotown", "playbooks"]) {
      dir = join(dir, name);
      if (!(await lstat(dir)).isDirectory()) return { manifests: [], diagnostics: [`${name} must be a regular directory`] };
    }
    const files = (await readdir(dir)).filter(name => name.endsWith(".json")).sort();
    if (files.length > MAX_BOOKS) diagnostics.push(`Only the first ${MAX_BOOKS} playbook files were considered`);
    for (const file of files.slice(0, MAX_BOOKS)) {
      const path = join(dir, file);
      try {
        if (!(await lstat(path)).isFile()) throw new Error("Expected a regular file");
        const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
        let bytes;
        try {
          const stat = await handle.stat();
          if (!stat.isFile()) throw new Error("Expected a regular file");
          if (stat.size > MAX_BYTES) throw new Error("Playbook exceeds 32 KiB");
          const buffer = Buffer.alloc(MAX_BYTES + 1);
          const { bytesRead } = await handle.read(buffer);
          bytes = buffer.subarray(0, bytesRead);
        } finally { await handle.close(); }
        if (bytes.length > MAX_BYTES) throw new Error("Playbook exceeds 32 KiB");
        const manifest = definePlaybook(JSON.parse(bytes.toString("utf8")));
        counts.set(manifest.id, (counts.get(manifest.id) ?? 0) + 1);
        entries.push({ file, manifest });
      } catch (error) {
        const reason = error instanceof SyntaxError ? "Invalid JSON" : error.code || error.message.replace(/ is .*; expected /s, ": expected ");
        diagnostics.push(`${file}: ${reason}`.slice(0, 240));
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") diagnostics.push(`Could not read playbook directory: ${error.code}`);
  }
  const manifests = [];
  for (const { file, manifest } of entries) {
    if (counts.get(manifest.id) > 1) diagnostics.push(`${file}: duplicate playbook ${manifest.id}`);
    else manifests.push(manifest);
  }
  return { manifests, diagnostics };
}
