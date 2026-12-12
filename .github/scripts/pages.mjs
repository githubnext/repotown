import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { PUBLIC_FILES } from "../../src/runtime/serve.mjs";

const out = process.argv[2];
// Require a fresh directory so unrelated files cannot enter the Pages artifact.
mkdirSync(out);
copyFileSync(new URL("../../LICENSE", import.meta.url), join(out, "LICENSE"));
for (const file of PUBLIC_FILES) {
  const target = join(out, file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(new URL(`../../public/${file}`, import.meta.url), target);
}
