import { readFileSync } from "node:fs";
import catalog from "../src/engine/levels.contributes.json" with { type: "json" };
import { createLevels, readCampaign } from "../public/levels.js";

try {
  const [file, ...extra] = process.argv.slice(2);
  if (!file || extra.length) throw new Error("Usage: node scripts/validate-challenge.mjs <contribution.json>");
  const draft = JSON.parse(readFileSync(file, "utf8"));
  if (draft?.level?.kind !== "challenge") throw new Error("Expected one campaign.levels contribution with level.kind set to challenge");
  // Validate a replacement in place, or append a new contribution.
  const contributes = catalog.contributes.some(entry => entry.id === draft.id)
    ? catalog.contributes.map(entry => entry.id === draft.id ? draft : entry)
    : [...catalog.contributes, draft];
  createLevels(readCampaign({ ...catalog, contributes }), { localStorage: { getItem: () => null, setItem() {} } });
  console.log(`Valid challenge contribution: ${draft.id}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
