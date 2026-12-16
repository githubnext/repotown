// Floor health: the quality of a pull request, 0 (crumbling) to 100 (sound). Every floor producer, an agent engine or a
// developer mascot, draws the health of the floors it builds from its own distribution: a normal around its mean
// with its spread, clamped to 5..100. Games may retune producers with the quality option (data only).
import { fail, isObject } from "./util.js";
import { ENGINES, DECLARATIVE_ENGINES, AVATARS } from "./catalog.js";

const PRODUCERS = [...ENGINES, ...AVATARS];
// Illustrative defaults, not measurements: steady producers have a small spread, experimental ones a wide one.
const DEFAULT_QUALITY = Object.freeze({ mean: 70, spread: 15 });
const QUALITY = Object.freeze({
  ...Object.fromEntries(Object.keys(DECLARATIVE_ENGINES).map(id => [id, DEFAULT_QUALITY])),
  copilot: Object.freeze({ mean: 78, spread: 12 }),
  claude: Object.freeze({ mean: 80, spread: 10 }),
  codex: Object.freeze({ mean: 75, spread: 14 }),
  pi: Object.freeze({ mean: 66, spread: 20 }),
  agy: Object.freeze({ mean: 70, spread: 18 }),
  mona: Object.freeze({ mean: 86, spread: 8 }),
  ducky: Object.freeze({ mean: 72, spread: 16 }),
  waypoint: DEFAULT_QUALITY,
  tusk: DEFAULT_QUALITY,
});
// Below this a floor is shoddy: developers ask for changes and rework it before they approve it.
const SHODDY = 50;

/** Validates game.quality: { [producer]: { mean, spread } } over the defaults. Returns a frozen table. */
function defineQuality(input) {
  if (input == null) return QUALITY;
  if (!isObject(input)) fail("game.quality must be an object of producers");
  const out = { ...QUALITY };
  for (const [id, q] of Object.entries(input)) {
    if (!PRODUCERS.includes(id)) fail(`game.quality.${id} is not a floor producer (${PRODUCERS.join(", ")})`);
    if (!isObject(q)) fail(`game.quality.${id} must be { mean, spread }`);
    const mean = q.mean ?? QUALITY[id].mean, spread = q.spread ?? QUALITY[id].spread;
    if (typeof mean !== "number" || !(mean >= 0 && mean <= 100)) fail(`game.quality.${id}.mean must be a number from 0 to 100`);
    if (typeof spread !== "number" || !(spread >= 0 && spread <= 50)) fail(`game.quality.${id}.spread must be a number from 0 to 50`);
    out[id] = Object.freeze({ mean, spread });
  }
  return Object.freeze(out);
}

/** Samples the health of one floor built by producer, with rng() uniform in [0, 1). */
function sampleHealth(table, producer, rng) {
  const q = table[producer] || DEFAULT_QUALITY;
  // Box-Muller: one standard normal draw.
  const u = Math.max(1e-9, rng()), v = rng(), n = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.round(Math.min(100, Math.max(5, q.mean + q.spread * n)));
}

export { PRODUCERS, QUALITY, SHODDY, defineQuality, sampleHealth };
