import { architectureMetrics } from "../src/engine/software/metrics.js";
import { wasserstein } from "./empirical/validation.mjs";
import { bootstrap, describe, mean, ratio, sum } from "./policy/statistics.mjs";

function project(ids, commits, visit = null) {
  const matrix = new Map();
  let pairs = 0;
  const rows = commits.map(({ changes, author, defect, maintenance, refactor }) => {
    const touched = new Set();
    for (const change of changes) {
      const id = ids.get(change.path);
      if (!id || touched.has(id)) continue;
      touched.add(id);
      visit?.(id, change, author);
    }
    pairs += touched.size * (touched.size - 1);
    if (pairs > 500000) throw Error("Too many co-change pairs; use a shorter window");
    for (const from of touched) {
      if (!matrix.has(from)) matrix.set(from, new Map());
      const row = matrix.get(from);
      for (const to of touched) if (to !== from) row.set(to, (row.get(to) ?? 0) + 1);
    }
    return { files: changes.length, touched, defect, maintenance, refactor };
  });
  return { rows, matrix, pairs: pairs / 2 };
}

export function addHistory({ snapshot, observations, ids }, commits) {
  const people = new Map(), evidence = new Map();
  for (const file of observations.files) {
    file.churn = { touches: 0, added: 0, removed: 0, unmeasured: 0 };
    evidence.set(file.id, { file, authors: new Map() });
  }
  const window = project(ids, commits, (id, change, author) => {
    const { file: { churn }, authors } = evidence.get(id);
    churn.touches++;
    if (change.added === null || change.removed === null) churn.unmeasured++;
    else { churn.added += change.added; churn.removed += change.removed; }
    if (!author) return;
    if (!people.has(author)) people.set(author, `person-${people.size + 1}`);
    const person = people.get(author);
    authors.set(person, (authors.get(person) ?? 0) + 1);
  });
  observations.git = { commits: commits.length, contributors: people.size, knowledgeSource: "inferred:author-touches",
    unmapped: sum(window.rows.map(row => row.files - row.touched.size)) };
  for (const c of snapshot.components) {
    const { file, authors } = evidence.get(c.id);
    c.frequency = file.churn.touches;
    file.knowledge = [...authors].sort((a, b) => b[1] - a[1]).map(([person, n]) => ({
      person, touches: n, share: n / c.frequency, confidence: n / (c.frequency + 2),
    }));
    const first = file.knowledge[0];
    if (!observations.codeowners.present && first?.share > .5) {
      c.owners = [first.person];
      file.ownership = { source: "inferred:majority-author", confidence: first.confidence };
    }
  }
  for (const [from, row] of window.matrix) for (const [to, count] of row)
    snapshot.evolution.push({ from, to, count, source: "observed:git-cochange", confidence: 1 });
  return window;
}

function historical({ rows, pairs, matrix }, { snapshot, observations }) {
  function concentration(key) {
    const selected = rows.filter(r => r[key]), counts = new Map();
    for (const row of selected) for (const id of row.touched) counts.set(id, (counts.get(id) ?? 0) + 1);
    const touches = sum([...counts.values()]);
    return { commits: selected.length, touches,
      hhi: touches ? sum([...counts.values()].map(n => (n / touches) ** 2)) : null };
  }
  function crossing(labels) {
    let eligible = 0, cross = 0;
    for (const { touched } of rows) {
      const known = [...touched].map(id => labels.get(id)).filter(Boolean);
      if (known.length < 2) continue;
      eligible++;
      if (new Set(known).size > 1) cross++;
    }
    return { eligible, cross, rate: ratio(cross, eligible) };
  }
  const mapped = rows.map(r => r.touched.size);
  const refactors = rows.filter(r => r.refactor).length;
  return {
    commits: rows.length, fileFootprint: describe(rows.map(r => r.files)), componentFootprint: describe(mapped),
    mapped: sum(mapped), unmapped: sum(rows.map(r => r.files)) - sum(mapped),
    amplification: describe(mapped.filter(n => n).map(n => n - 1)),
    cochange: { pairs, distinct: sum([...matrix.values()].map(row => row.size)) / 2 },
    refactoring: { commits: refactors, rate: ratio(refactors, rows.length) },
    defects: concentration("defect"), maintenance: concentration("maintenance"),
    crossTeam: crossing(new Map(snapshot.components.map(c => [c.id, c.team]))),
    crossMajorityAuthor: crossing(new Map(observations.files.map(({ id, knowledge: [top] }) =>
      [id, top?.share > .5 ? top.person : null]))),
  };
}

function topology({ snapshot, ids }) {
  const metrics = architectureMetrics(snapshot);
  const values = d => Object.entries(d.histogram).flatMap(([value, n]) => Array(n).fill(Number(value)));
  const series = { size: values(metrics.size), fanIn: values(metrics.fanIn), fanOut: values(metrics.fanOut),
    cyclicGroupSize: metrics.cycles.map(group => group.length) };
  const paths = new Map([...ids].map(([path, id]) => [id, path]));
  const edges = new Set(snapshot.structural.map(e => `${paths.get(e.from)}\0${paths.get(e.to)}\0${e.kind}`));
  return { edges, series, summary: { components: metrics.components, edges: metrics.edges, depth: metrics.depth,
    size: describe(series.size), fanIn: describe(series.fanIn), fanOut: describe(series.fanOut),
    cyclicGroupSize: describe(series.cyclicGroupSize) } };
}

// An anchor is one known touched component, not the presumed origin of a change.
// Give tied scores half credit in AUC and a uniform share of any split top-three slot.
function rank(candidates, key, positives) {
  candidates.sort((a, b) => b[key] - a[key]);
  const negatives = candidates.length - positives;
  let below = negatives, wins = 0, hits = 0;
  for (let i = 0; i < candidates.length;) {
    let end = i, good = 0;
    while (end < candidates.length && candidates[end][key] === candidates[i][key])
      good += Number(candidates[end++].positive);
    const bad = end - i - good;
    below -= bad;
    wins += good * (below + bad / 2);
    hits += good * Math.max(0, Math.min(end, 3) - i) / (end - i);
    i = end;
  }
  return { auc: wins / (positives * negatives), recallAt3: hits / positives };
}

function compare({ components, structural }, training, held) {
  const byId = new Map(components.map(c => [c.id, c])), users = new Map();
  for (const e of structural) {
    if (!users.has(e.to)) users.set(e.to, []);
    users.get(e.to).push(e.from);
  }
  const models = ["frequency", "size", "reachability", "cochange", "combined", "withOwnership"];
  const eligible = held.rows.filter(r => r.touched.size > 1 && r.touched.size < components.length);
  const anchors = sum(eligible.map(r => r.touched.size));
  if (anchors * components.length > 10000000) throw Error("Too many validation candidates; shorten the holdout");
  const scores = eligible.map(({ touched }) => {
    const queries = [...touched].map(anchor => {
      const distance = new Map([[anchor, 0]]);
      for (const [id, d] of distance) for (const user of users.get(id) ?? [])
        if (!distance.has(user)) distance.set(user, d + 1);
      const start = byId.get(anchor), row = training.matrix.get(anchor);
      const candidates = components.filter(c => c !== start).map(c => {
        const reachability = 1 / (distance.get(c.id) ?? Infinity);
        const cochange = (row?.get(c.id) ?? 0) / Math.max(1, start.frequency);
        const shared = Number(!!start.owners?.some(person => c.owners?.includes(person)));
        return { positive: touched.has(c.id), frequency: c.frequency, size: c.size, reachability, cochange,
          combined: (reachability + cochange) / 2, withOwnership: (reachability + cochange + shared) / 3 };
      });
      return Object.fromEntries(models.map(key => [key, rank(candidates, key, touched.size - 1)]));
    });
    return Object.fromEntries(models.map(key => [key, {
      auc: mean(queries.map(q => q[key].auc)), recallAt3: mean(queries.map(q => q[key].recallAt3)),
    }]));
  });
  const deltas = scores.map(s => s.withOwnership.auc - s.combined.auc);
  const blocks = [];
  for (let i = 0; i < deltas.length; i += 5) blocks.push(deltas.slice(i, i + 5));
  return { commits: scores.length, anchors, models: Object.fromEntries(models.map(key => [key, {
    auc: mean(scores.map(s => s[key].auc)), recallAt3: mean(scores.map(s => s[key].recallAt3)),
  }])), ownershipLift: { auc: mean(deltas), paired95: bootstrap(blocks, 42, 1000, .05, sample => mean(sample.flat())) } };
}

export function validateArchitecture(data, training, laterCommits, laterTree) {
  // Only the end-point drift diagnostic sees the later tree. Even new files with
  // familiar basenames are outside the frozen universe for scoring and matrices.
  const held = project(data.ids, laterCommits);
  const comparison = compare(data.snapshot, training, held);
  const before = topology(data), after = topology(laterTree);
  const difference = (a, b) => [...a.keys()].filter(k => !b.has(k)).length;
  const matrix = [];
  let repeated = 0;
  for (const [from, row] of held.matrix) for (const [to, count] of row) if (from < to) {
    matrix.push([from, to, count]);
    if (training.matrix.get(from)?.has(to)) repeated += count;
  }
  return {
    training: { ...historical(training, data), graph: before.summary },
    holdout: { ...historical(held, data), graph: after.summary, matrix, repeatedPairShare: ratio(repeated, held.pairs) },
    evolution: { added: difference(laterTree.ids, data.ids), removed: difference(data.ids, laterTree.ids),
      addedLinks: difference(after.edges, before.edges), removedLinks: difference(before.edges, after.edges),
      wasserstein: Object.fromEntries(Object.keys(before.series).map(key => [key, wasserstein(before.series[key], after.series[key])])) },
    comparison,
  };
}
