import { fail, oneOf, random } from "./util.js";

// Standard normal CDF (A&S 26.2.17, absolute error below 8e-8).
function normalProbability(x) {
  const t = 1 / (1 + .2316419 * Math.abs(x));
  const tail = .3989422804014327 * Math.exp(-x * x / 2) * t *
    (.31938153 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x < 0 ? tail : 1 - tail;
}

// Address a shock by its resource and validity window, not by draw order.
// A factor's share is variance (Gaussian) or hazard (Marshall-Olkin).
// Only simulators get the sampler. Publish outcomes, never the factor draws.
export function dependence(seed, model = "gaussian") {
  oneOf(model, ["independent", "gaussian", "shock"], "dependence model");
  const cache = new Map();
  function innovation(key) {
    const draw = random(key), e = -Math.log1p(-draw());
    return model === "shock" ? e : Math.sqrt(2 * e) * Math.cos(2 * Math.PI * draw());
  }
  return (execution, factors = {}) => {
    if (typeof execution !== "string" || !execution) fail("Expected a unique execution address");
    const key = `${seed}:execution:${execution}`;
    let remaining = 1, x = model === "shock" ? Infinity : 0;
    for (const id in factors) {
      const share = factors[id];
      if (!id || !Number.isFinite(share) || share < 0 || (remaining -= share) < -1e-12)
        fail("Invalid factor share or total above one");
      if (!share || model === "independent") continue;
      if (!cache.has(id)) {
        if (cache.size >= 16384) cache.clear();
        cache.set(id, innovation(`${seed}:factor:${id}`));
      }
      const z = cache.get(id);
      x = model === "shock" ? Math.min(x, z / share) : x + Math.sqrt(share) * z;
    }
    if (model === "independent") return random(key)();
    if (remaining > 1e-12) {
      const z = innovation(key);
      x = model === "shock" ? Math.min(x, z / remaining) : x + Math.sqrt(remaining) * z;
    }
    return model === "shock" ? -Math.expm1(-x) : normalProbability(x);
  };
}
