import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function isMain(moduleUrl, argv = process.argv[1]) {
  if (!argv || !existsSync(argv)) return false;
  return realpathSync(argv) === realpathSync(fileURLToPath(moduleUrl));
}
