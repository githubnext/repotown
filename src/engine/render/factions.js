// Factions: each district is a trade with its GitHub product's hue from the brand's Wider Spectrum palette, its own
// building materials, paving and street lamps. Faction hues dress architecture only; state colours keep their meaning.
import { mix } from "./style.js";

/** name, GitHub product, brand hue, wall and roof tint, lamp head, motto. */
export const FACTIONS = Object.freeze({
  commons: { name: "Commons", product: "GitHub", hue: "#0fbf3e", wall: 0.06, roof: 0.22, lamp: "lantern", motto: "The default branch" },
  surveyors: { name: "Surveyors", product: "Issues and Projects", hue: "#c7a60b", wall: 0.16, roof: 0.5, lamp: "beacon", motto: "Plot before you build" },
  masons: { name: "Masons", product: "Pull requests", hue: "#da7210", wall: 0.3, roof: 0.55, lamp: "lantern", motto: "Every floor reviewed" },
  forgewrights: { name: "Forgewrights", product: "Actions", hue: "#3094ff", wall: 0.2, roof: 0.5, lamp: "shade", motto: "Automate the fire" },
  conclave: { name: "Conclave", product: "Copilot", hue: "#b870ff", wall: 0.24, roof: 0.6, lamp: "spire", motto: "Many minds, one pilot" },
  wardens: { name: "Wardens", product: "Advanced Security", hue: "#f73678", wall: 0.24, roof: 0.55, lamp: "beacon", motto: "Hold the line" },
  aviators: { name: "Aviators", product: "Deployments", hue: "#6b7bef", wall: 0.2, roof: 0.5, lamp: "spire", motto: "Ship to the sky" },
  mariners: { name: "Mariners", product: "Packages and Dependabot", hue: "#8dd6ff", wall: 0.2, roof: 0.5, lamp: "beacon", motto: "Every crate accounted for" },
  quartermasters: { name: "Quartermasters", product: "Merge queue", hue: "#b6bfb8", wall: 0.08, roof: 0.3, lamp: "shade", motto: "First in, first merged" },
});

const DISTRICT_FACTIONS = { hall: "commons", playbook: "commons", issue: "surveyors", pull: "masons", run: "forgewrights",
  agent: "conclave", deployment: "aviators", dependency: "mariners", queue: "quartermasters" };
// Buildings that stand in another district keep their own product's faction: security plots in Issues are Wardens.
const KIND_FACTIONS = { ...DISTRICT_FACTIONS, feature: "masons", release: "mariners", scan: "wardens", advisory: "wardens",
  memory: "conclave", planetarium: "conclave", bank: "forgewrights", meeting: "commons" };

export const factionOfDistrict = district => DISTRICT_FACTIONS[district] ?? null;
export const factionOfKind = kind => KIND_FACTIONS[kind] ?? null;

/** Reads each faction's hue from --city-faction-<name>, falling back to the brand hue. Returns null in forced colours. */
export function factionHues(token, rgb, forced = false) {
  if (forced) return null;
  return Object.fromEntries(Object.entries(FACTIONS).map(([id, f]) => [id, rgb(token(`--city-faction-${id}`), f.hue)]));
}

const dressed = new WeakMap();
/** The theme dressed in a kind's faction materials: tinted walls and roofs, everything else unchanged. */
export function factionTheme(T, kind) {
  const id = factionOfKind(kind), hue = id && T.factions?.[id];
  if (!hue) return T;
  let cache = dressed.get(T);
  if (!cache) dressed.set(T, cache = new Map());
  if (!cache.has(id)) {
    const { wall, roof } = FACTIONS[id];
    cache.set(id, { ...T, faction: id, building: mix(T.building, hue, wall), roof: mix(T.roof, hue, roof) });
  }
  return cache.get(id);
}
