import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { PUBLIC_FILES } from "../../serve.mjs";

const out = process.argv[2];
// Require a fresh directory so unrelated files cannot enter the Pages artifact.
mkdirSync(out);
for (const file of [...PUBLIC_FILES, "LICENSE"]) {
  const target = join(out, file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(new URL(`../../${file}`, import.meta.url), target);
}
