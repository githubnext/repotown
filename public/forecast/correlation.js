const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const apply = (rows, z) => rows.map(row => dot(row, z));

function cholesky(matrix) {
  const n = matrix.length;
  if (!matrix.every((row, i) => row.length === n && row[i] === 1 &&
    row.every((x, j) => Number.isFinite(x) && Math.abs(x) <= 1 && x === matrix[j][i])))
    throw new Error("Expected a symmetric correlation matrix with unit diagonal");
  const rows = matrix.map(() => new Float64Array(n));
  for (let i = 0; i < n; ++i) {
    for (let j = 0; j <= i; ++j) {
      const d = matrix[i][j] - dot(rows[i], rows[j]);
      if (i === j && d <= 1e-12) throw new Error("Singular or ill-conditioned correlation matrix");
      rows[i][j] = i === j ? Math.sqrt(d) : d / rows[j][j];
    }
  }
  return rows;
}

// Columns of L^-1 are dual to the rows of L. Cache each triangular solve
// across all pairs and both signs of every bump.
export function gaussianRoot(matrix) {
  const rows = cholesky(matrix), duals = new Map();
  function dual(i) {
    if (!duals.has(i)) {
      const v = new Float64Array(rows.length);
      for (let k = i; k < rows.length; ++k)
        v[k] = (Number(k === i) - dot(rows[k], v)) / rows[k][k];
      duals.set(i, v);
    }
    return duals.get(i);
  }
  function pair(i, j) {
    if (i === j || !rows[i] || !rows[j]) throw new Error("Expected two distinct factors");
    const u = dual(i), v = dual(j), rho = matrix[i][j];
    const c = 1 / Math.sqrt(dot(u, u)), g = dot(u, v) * c, norm = Math.sqrt(dot(v, v));
    const left = -c / (norm + g), right = c / (norm - g);
    const domain = [rho + left, rho + right];
    function bump(h, method = "row") {
      if (!Number.isFinite(h) || !(h > left && h < right) || Math.abs(rho + h) >= 1)
        throw new Error(`Infeasible correlation ${rho + h}; open interval (${domain.join(", ")})`);
      if (method === "full") {
        const next = matrix.map(row => row.slice());
        next[i][j] = next[j][i] = rho + h;
        const root = cholesky(next);
        return { bytes: root.length ** 2 * 8, sample: z => apply(root, z) };
      }
      if (method !== "row") throw new Error("Unknown correlation estimator");
      // Add h*v, then restore unit length along u, keeping the same
      // conditional innovation. Rationalize to avoid cancellation at h=0.
      const residual = Math.sqrt((c + h * (g + norm)) * (c + h * (g - norm)));
      if (!(residual > 1e-6)) throw new Error("Ill-conditioned conditional correlation bump");
      const adjustment = -c * (h * norm) ** 2 / (residual + c + h * g);
      const row = rows[i].map((x, k) => x + h * v[k] + adjustment * u[k]);
      if (Math.abs(dot(row, row) - 1) > 1e-9) throw new Error("Unstable correlation update");
      return { bytes: row.byteLength, sample(z, base = apply(rows, z)) {
        const result = base.slice();
        result[i] = dot(row, z);
        return result;
      } };
    }
    return { domain, bump };
  }
  return { pair, sample: z => apply(rows, z) };
}

// Apply the same stationary AR(1) filter to independent innovation vectors.
export function trajectory(innovations, persistence, sample) {
  if (!(Math.abs(persistence) < 1)) throw new Error("Expected stationary persistence");
  let previous;
  return innovations.map((z, t) => {
    const current = sample(z);
    return previous = t ? current.map((x, i) =>
      persistence * previous[i] + Math.sqrt(1 - persistence ** 2) * x) : current;
  });
}
