import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { validModel } from "../engine/workflow.js";

const exec = promisify(execFile);
export const MODELS_PATH = "/.repotown/models";

/**
 * Read only local gh-aw inventories; never download workflow logs or run a model.
 * @param {{cwd?: string, env?: NodeJS.ProcessEnv, run?: (args: string[]) => Promise<string>}} [options]
 */
export function modelInventory({ cwd, env = process.env, run = args => exec("gh", args, {
  cwd, env: { ...env, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" }, timeout: 15000, maxBuffer: 1024 * 1024,
}).then(out => out.stdout) } = {}) {
  let pending = null, cached = null, expires = 0;
  return async () => {
    if (cached && Date.now() < expires) return cached;
    return pending ||= Promise.resolve().then(() => run(["aw", "models", "--json", "--refresh-observed=false"])).then(text => {
      const report = JSON.parse(text);
      if (![report.catalog, report.observed, report.aliases].every(Array.isArray)) throw new Error("Invalid gh-aw model inventory");
      const candidates = [
        ...[...report.catalog, ...report.observed].map(row => row.provider ? `${row.provider}/${row.model}` : row.model),
        ...report.aliases.map(row => row.alias),
      ];
      cached = { models: [...new Set(candidates.filter(id => id && validModel(id) && !/^router(?:\/|$)/.test(id)))].sort().slice(0, 500) };
      expires = Date.now() + 5 * 60 * 1000;
      return cached;
    }).finally(() => { pending = null; });
  };
}
