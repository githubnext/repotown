import { houseDesign } from "../house-designs.js";
import { dome } from "./architecture.js";
import { bar, box, gable, placed, pyramid, ring } from "./mesh.js";
import { mix } from "./style.js";

// Reuse themed faction materials for the district trim. In forced colours use the host accent.
const materials = {
  Engineering: "commons", Product: "conclave", Commercial: "surveyors", Customer: "forgewrights",
  Operations: "masons", Governance: "wardens", Corporate: "quartermasters", Leadership: "aviators", External: "mariners",
};

export function drawHouse({ T, solid, c }, e, lot, born) {
  const design = houseDesign(e.houseType);
  if (!design) return false;
  const g = placed(solid, lot.x, lot.z, 0, .01);
  const hue = T.factions?.[materials[e.neighborhood]] ?? T.accent;
  const light = T.light ? T.bg : T.fg, dark = T.light ? T.fg : T.bg;
  const finishes = {
    wall: c(mix(T.building, light, .47)), roof: c(mix(T.roof, hue, .38)), rim: c(hue, 1, .25),
    glass: c(mix(dark, T.info, .35), 1, .18), steel: c(mix(T.roof, light, .5)),
    stone: c(mix(light, T.building, .15)), wood: c(mix(T.building, T.warn, .52)), garden: c(mix(T.park, T.ok, .74)),
  };
  box(g, -45, 0, -45, 45, 4, 45, finishes.steel, born, c(mix(T.road, T.fg, .18)));
  for (const p of design.parts) {
    const { x, z, bottom, top, width, depth, radius } = p, color = finishes[p.finish];
    switch (p.shape) {
      case "box": box(g, x - width / 2, bottom, z - depth / 2, x + width / 2, top, z + depth / 2, color, born); break;
      case "gable": gable(g, x - width / 2, z - depth / 2, x + width / 2, z + depth / 2, bottom, top, color, born); break;
      case "ring": ring(g, x, z, p.hole, radius, bottom, top, color, born, 12); break;
      case "pyramid": pyramid(g, x, z, radius, bottom, top, color, born); break;
      case "dome": dome(g, x, z, radius, bottom, top, color, born); break;
      case "bar": bar(g, x, z, p.endX, p.endZ, width, bottom, top, color, born); break;
    }
  }
  // Residents wait on the street to the east or west of their lot.
  const side = lot.slot % 2 ? 1 : -1;
  box(g, side * 37 - 1, 4, -8, side * 37 + 1, 21, 8, e.state === "active" ? c(T.accent, 1, .85) : finishes.steel, born);
  box(g, side * 40 - 4, 21, -11, side * 40 + 4, 25, 11, finishes.rim, born);
  return true;
}
