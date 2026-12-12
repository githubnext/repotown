import { readdirSync } from "node:fs";

// Build and serve only engine modules from the source tree, never arbitrary files in public/.
export const engineRoot = new URL("./engine/", import.meta.url);
export const engineFiles = readdirSync(engineRoot, { recursive: true, encoding: "utf8" })
  .filter(file => file.endsWith(".js") || file.endsWith(".json")).map(file => file.replaceAll("\\", "/")).sort();
