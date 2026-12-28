import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { toEvidence, validateEvidence } from "../src/engine/soc2-evidence.js";
import { check } from "../src/engine/soc2.js";

const usage = `node scripts/soc2.mjs [--export] [--routes pairs.json] [--receipts pushes.json] INPUT.json
Check a town, trace, City diagnostic, episodes, provenance array or exported evidence.
--export emits recheckable evidence instead. This is a local control profile, not a SOC 2 opinion.
Exit: 0 no observed exceptions or exported, 1 control violation, 2 invalid input, 3 evidence gaps only.`;
const read = async path => JSON.parse(await readFile(path, "utf8"));

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      export: { type: "boolean" }, routes: { type: "string" }, receipts: { type: "string" }, help: { type: "boolean", short: "h" },
    } });
    if (values.help) console.log(usage);
    else {
      if (positionals.length !== 1) throw new Error(usage);
      const input = await read(positionals[0]);
      const exported = input != null && Object.hasOwn(input, "schema");
      if (exported && (values.routes !== undefined || values.receipts !== undefined)) throw new Error("Re-export the original input to change routes or receipts");
      const routes = values.routes === undefined ? null : await read(values.routes);
      if (values.routes !== undefined && !Array.isArray(routes)) throw new Error("--routes requires a JSON array of directed pairs");
      const receipts = values.receipts === undefined ? [] : await read(values.receipts);
      const a = exported ? validateEvidence(input) : toEvidence(input, { routes, receipts });
      if (values.export) console.log(JSON.stringify(a, null, 2));
      else {
        const report = check(a);
        console.log(JSON.stringify(report, null, 2));
        process.exitCode = report.counts.violation ? 1 : report.counts.gap ? 3 : 0;
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
