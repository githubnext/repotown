const probability = (value, name) => {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError(`${name} must be between 0 and 1`);
  return value;
};

export function normalCdf(value) {
  if (!Number.isFinite(value)) throw new RangeError("Expected a finite normal variate");
  const x = Math.abs(value), t = 1 / (1 + .2316419 * x);
  const density = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const tail = density * t * (.319381530 + t * (-.356563782 + t * (1.781477937 +
    t * (-1.821255978 + t * 1.330274429))));
  return value >= 0 ? 1 - tail : tail;
}

function uniqueCaptures(records, sources) {
  if (!Array.isArray(records) || !Array.isArray(sources) || sources.length < 2 || sources.length > 6 ||
    new Set(sources).size !== sources.length) throw new TypeError("Expected records and 2–6 distinct sources");
  const allowed = new Set(sources), captures = new Map();
  for (const record of records) {
    if (typeof record?.key !== "string" || !record.key || !allowed.has(record.source)) {
      throw new TypeError("Capture records require an opaque key and a declared source");
    }
    if (!captures.has(record.key)) captures.set(record.key, new Set());
    captures.get(record.key).add(record.source);
  }
  const patterns = new Map();
  for (const found of captures.values()) {
    const pattern = sources.map(source => Number(found.has(source))).join("");
    patterns.set(pattern, (patterns.get(pattern) ?? 0) + 1);
  }
  return { captures, patterns };
}

export function estimateObservedCount(records, sources) {
  const { captures } = uniqueCaptures(records, sources);
  return { estimate: captures.size, lower: captures.size, upper: Infinity, identified: false };
}

export function estimateWeightedCount(records, source, options = {}) {
  if (!Array.isArray(records) || typeof source !== "string") {
    throw new TypeError("Expected records and one sampling source");
  }
  const seen = new Map();
  for (const record of records) {
    if (record.source !== source) continue;
    const inclusion = record.inclusion;
    if (typeof record.key !== "string" || !record.key || !Number.isFinite(inclusion) ||
      inclusion <= 0 || inclusion > 1) throw new RangeError("Weighted records need a known positive inclusion probability");
    seen.set(record.key, Math.min(seen.get(record.key) ?? 1, inclusion));
  }
  if (!seen.size) return { estimate: null, standardError: null, samples: 0, identified: false };
  const sensitivity = probability(options.sensitivity ?? 1, "sensitivity");
  if (!sensitivity) return { estimate: null, standardError: null, samples: seen.size, identified: false };
  const weighted = [...seen.values()].reduce((sum, inclusion) => sum + 1 / inclusion, 0);
  const falsePositiveRate = probability(options.falsePositiveRate ?? 0, "falsePositiveRate");
  const population = Math.max(seen.size, options.population ?? seen.size);
  const estimate = Math.max(0, (weighted - population * falsePositiveRate) / sensitivity);
  const variance = [...seen.values()].reduce((sum, inclusion) =>
    sum + (1 - inclusion) / inclusion ** 2, 0) / sensitivity ** 2;
  return { estimate: Math.min(population, estimate), standardError: Math.sqrt(variance),
    samples: seen.size, identified: true, assumptions: "known inclusion probabilities and calibrated detection" };
}

export function estimateCaptureRecapture(left, right) {
  if (!(left instanceof Set) || !(right instanceof Set)) throw new TypeError("Capture sources must be sets");
  const first = left.size, second = right.size;
  let overlap = 0;
  for (const key of left) if (right.has(key)) overlap++;
  if (!first || !second || !overlap) {
    return { estimate: null, standardError: null, observed: new Set([...left, ...right]).size,
      overlap, identified: false, reason: overlap ? "empty capture source" : "no overlap; estimate is unbounded" };
  }
  const estimate = ((first + 1) * (second + 1) / (overlap + 1)) - 1;
  const variance = ((first + 1) * (second + 1) * (first - overlap) * (second - overlap)) /
    ((overlap + 1) ** 2 * (overlap + 2));
  return { estimate, standardError: Math.sqrt(variance), observed: new Set([...left, ...right]).size,
    overlap, identified: false, reason: "closed-population and independent-detection assumptions" };
}

function solve(matrix, vector) {
  const a = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < a.length; col++) {
    let pivot = col;
    for (let row = col + 1; row < a.length; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-10) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const scale = a[col][col];
    for (let j = col; j <= a.length; j++) a[col][j] /= scale;
    for (let row = 0; row < a.length; row++) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = col; j <= a.length; j++) a[row][j] -= factor * a[col][j];
    }
  }
  return a.map(row => row.at(-1));
}

export function estimateLogLinear(records, sources) {
  const { captures, patterns } = uniqueCaptures(records, sources);
  const k = sources.length, dimensions = k + 1, rows = [];
  for (let mask = 1; mask < 2 ** k; mask++) {
    const pattern = sources.map((_, i) => Number(Boolean(mask & (1 << i)))).join("");
    const x = [1, ...pattern.split("").map(Number)];
    rows.push({ x, y: patterns.get(pattern) ?? 0 });
  }
  if (!captures.size || rows.length < dimensions) {
    return { estimate: null, observed: captures.size, unseen: null, converged: false };
  }
  let beta = Array(dimensions).fill(Math.log(Math.max(1, captures.size) / rows.length));
  let converged = false;
  for (let iteration = 0; iteration < 80; iteration++) {
    const information = Array.from({ length: dimensions }, () => Array(dimensions).fill(0));
    const score = Array(dimensions).fill(0);
    for (const { x, y } of rows) {
      const mean = Math.exp(Math.max(-30, Math.min(30, x.reduce((sum, v, i) => sum + v * beta[i], 0))));
      for (let i = 0; i < dimensions; i++) {
        score[i] += x[i] * (y - mean);
        for (let j = 0; j < dimensions; j++) information[i][j] += mean * x[i] * x[j];
      }
    }
    const delta = solve(information, score);
    if (!delta || delta.some(value => !Number.isFinite(value))) break;
    beta = beta.map((value, i) => value + delta[i]);
    if (Math.max(...delta.map(Math.abs)) < 1e-8) {
      converged = true;
      break;
    }
  }
  const unseen = Math.exp(Math.max(-30, Math.min(30, beta[0])));
  if (!Number.isFinite(unseen) || !converged) {
    return { estimate: null, observed: captures.size, unseen: null, converged: false };
  }
  return { estimate: captures.size + unseen, observed: captures.size, unseen, converged: true,
    assumptions: "main-effects log-linear model; no source interactions" };
}

export function filterLatentCounts(observations, options = {}) {
  if (!Array.isArray(observations)) throw new TypeError("Expected an observation history");
  const sensitivity = probability(options.sensitivity ?? .5, "sensitivity");
  const falsePositive = Math.max(0, options.falsePositive ?? 0);
  const processVariance = Math.max(0, options.processVariance ?? 2);
  let mean = Math.max(0, options.initialMean ?? 4);
  let variance = Math.max(1e-6, options.initialVariance ?? 8);
  const filtered = [];
  for (const value of observations) {
    const forecastMean = mean + Math.max(0, options.arrivals ?? 0) - Math.max(0, options.remediations ?? 0);
    const forecastVariance = variance + processVariance;
    let nextMean = forecastMean, nextVariance = forecastVariance;
    if (value !== null) {
      if (!Number.isInteger(value) || value < 0) throw new RangeError("Observed counts must be nonnegative integers or null");
      const predicted = sensitivity * forecastMean + falsePositive;
      const observationVariance = sensitivity ** 2 * forecastVariance + Math.max(1e-6, predicted);
      const gain = sensitivity * forecastVariance / observationVariance;
      nextMean = Math.max(0, forecastMean + gain * (value - predicted));
      nextVariance = Math.max(1e-6, (1 - gain * sensitivity) * forecastVariance);
    }
    filtered.push({ observed: value, forecastMean, forecastVariance, mean: nextMean, variance: nextVariance,
      lower: Math.max(0, nextMean - 1.96 * Math.sqrt(nextVariance)),
      upper: nextMean + 1.96 * Math.sqrt(nextVariance) });
    mean = nextMean;
    variance = nextVariance;
  }
  const smoothed = filtered.map(row => ({ ...row }));
  for (let i = smoothed.length - 2; i >= 0; i--) {
    const current = smoothed[i], next = smoothed[i + 1];
    const gain = current.variance / Math.max(1e-6, next.forecastVariance);
    const smoothMean = Math.max(0, current.mean + gain * (next.mean - next.forecastMean));
    const smoothVariance = Math.max(1e-6, current.variance + gain ** 2 * (next.variance - next.forecastVariance));
    smoothed[i] = { ...current, mean: smoothMean, variance: smoothVariance,
      lower: Math.max(0, smoothMean - 1.96 * Math.sqrt(smoothVariance)),
      upper: smoothMean + 1.96 * Math.sqrt(smoothVariance) };
  }
  const last = filtered.at(-1);
  const steps = Math.max(0, Math.floor(options.forecastSteps ?? 0));
  const forecast = last ? Array.from({ length: steps }, (_, i) => {
    const projectedMean = Math.max(0, last.mean + (i + 1) *
      (Math.max(0, options.arrivals ?? 0) - Math.max(0, options.remediations ?? 0)));
    const projectedVariance = last.variance + (i + 1) * processVariance;
    return { mean: projectedMean, lower: Math.max(0, projectedMean - 1.96 * Math.sqrt(projectedVariance)),
      upper: projectedMean + 1.96 * Math.sqrt(projectedVariance) };
  }) : [];
  return { filtered, smoothed, forecast };
}

function poisson(mean, random) {
  if (mean <= 0) return 0;
  const limit = Math.exp(-mean);
  let product = 1, count = 0;
  do { count++; product *= random(); } while (product > limit && count < 1000);
  return count - 1;
}

function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

export function particleFilter(observations, options = {}) {
  if (!Array.isArray(observations) || typeof options.random !== "function") {
    throw new TypeError("Particle filtering requires observations and a seeded random function");
  }
  const count = Math.max(32, Math.min(2048, Math.floor(options.particles ?? 256)));
  const sensitivity = probability(options.sensitivity ?? .5, "sensitivity");
  const processRate = Math.max(0, options.arrivals ?? 1);
  const remediation = probability(options.remediation ?? .05, "remediation");
  const falsePositive = Math.max(0, options.falsePositive ?? 0);
  let particles = Array.from({ length: count }, () => poisson(Math.max(0, options.initialMean ?? 4), options.random));
  let weights = Array(count).fill(1 / count);
  const history = [];
  for (const observed of observations) {
    if (observed !== null && (!Number.isInteger(observed) || observed < 0)) {
      throw new RangeError("Observed counts must be nonnegative integers or null");
    }
    particles = particles.map(value => {
      const active = value + poisson(processRate, options.random);
      let recovered = 0;
      for (let i = 0; i < active; i++) recovered += Number(options.random() < remediation);
      return active - recovered;
    });
    if (observed !== null) {
      const logWeights = particles.map(value => {
        const lambda = Math.max(1e-8, value * sensitivity + falsePositive);
        return observed * Math.log(lambda) - lambda;
      });
      const maximum = Math.max(...logWeights);
      weights = logWeights.map(value => Math.exp(value - maximum));
      const total = weights.reduce((sum, value) => sum + value, 0);
      if (!Number.isFinite(total) || total <= 0) weights = Array(count).fill(1 / count);
      else weights = weights.map(value => value / total);
    }
    const ess = 1 / weights.reduce((sum, weight) => sum + weight ** 2, 0);
    const values = particles;
    const mean = values.reduce((sum, value, i) => sum + value * weights[i], 0);
    const variance = values.reduce((sum, value, i) => sum + weights[i] * (value - mean) ** 2, 0);
    history.push({ mean, variance, lower: quantile(values, .025), upper: quantile(values, .975), ess });
    if (ess < count * .5) {
      const start = options.random() / count;
      const resampled = [];
      let index = 0, cumulative = weights[0];
      for (let i = 0; i < count; i++) {
        const target = start + i / count;
        while (target > cumulative && index < count - 1) cumulative += weights[++index];
        resampled.push(particles[index]);
      }
      particles = resampled;
      weights = Array(count).fill(1 / count);
    }
  }
  return { history, particles: count, degenerate: history.filter(row => row.ess < count * .05).length };
}

export function hierarchicalEstimate(groups, shrinkage = 4) {
  if (!Array.isArray(groups) || !Number.isFinite(shrinkage) || shrinkage < 0) {
    throw new TypeError("Expected grouped observations and a nonnegative shrinkage");
  }
  const rows = groups.map(({ group, count, exposure = 1 }) => {
    if (typeof group !== "string" || !Number.isFinite(count) || count < 0 ||
      !Number.isFinite(exposure) || exposure <= 0) throw new TypeError("Invalid group observation");
    return { group, count, exposure, rate: count / exposure };
  });
  const totalExposure = rows.reduce((sum, row) => sum + row.exposure, 0);
  const globalRate = rows.reduce((sum, row) => sum + row.count, 0) / Math.max(1, totalExposure);
  return rows.map(row => {
    const weight = row.exposure / (row.exposure + shrinkage);
    const rate = weight * row.rate + (1 - weight) * globalRate;
    return { ...row, rate, estimate: rate * row.exposure, shrinkageWeight: weight };
  });
}

export function partialIdentificationBounds({ observed, population, sensitivity, specificity, reporting }) {
  if (!Number.isInteger(observed) || observed < 0 || !Number.isInteger(population) || population < observed) {
    throw new RangeError("Expected an observed count within a finite population");
  }
  const [sMin, sMax] = sensitivity, [cMin, cMax] = specificity, [rMin, rMax] = reporting;
  for (const [value, name] of [[sMin, "sensitivity lower bound"], [sMax, "sensitivity upper bound"],
    [cMin, "specificity lower bound"], [cMax, "specificity upper bound"],
    [rMin, "reporting lower bound"], [rMax, "reporting upper bound"]]) probability(value, name);
  if (sMin > sMax || cMin > cMax || rMin > rMax) throw new RangeError("Bounds must be ordered");
  const maxFalseReports = population * (1 - cMin) * rMax;
  const minFalseReports = population * (1 - cMax) * rMin;
  const minDetection = sMin * rMin, maxDetection = sMax * rMax;
  const rawLower = maxDetection ? Math.max(0, (observed - maxFalseReports) / maxDetection) : 0;
  const rawUpper = minDetection ? Math.min(population, Math.max(0, (observed - minFalseReports) / minDetection)) : population;
  const feasible = rawLower <= rawUpper;
  return { lower: feasible ? rawLower : 0, upper: feasible ? rawUpper : population,
    population, pointEstimate: null, feasible,
    interpretation: feasible ? "assumption envelope; not a sampling confidence interval" :
      "assumptions incompatible with observations; using the full population range" };
}

export function measure({ truth, sensitivity, specificity, coverage, reporting, missingness = "mcar",
  stratum = 0, suppression = 0, random }) {
  if (typeof random !== "function") throw new TypeError("A seeded random function is required");
  const sens = probability(sensitivity, "sensitivity"), spec = probability(specificity, "specificity");
  const cover = probability(coverage, "coverage"), propensity = probability(reporting, "reporting");
  if (!["mcar", "mar", "mnar"].includes(missingness)) throw new RangeError("Unknown missingness mechanism");
  let available = cover;
  if (missingness === "mar") available *= stratum > 0 ? .7 : 1;
  if (missingness === "mnar" && truth) available *= 1 - probability(suppression, "suppression");
  if (random() >= available) return { observed: false, finding: null };
  const finding = truth ? random() < sens : random() >= spec;
  if (random() >= propensity) return { observed: false, finding: null };
  return { observed: true, finding };
}
