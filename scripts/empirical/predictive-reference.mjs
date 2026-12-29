// Independent observation generators. No portfolio, policy, inference or economy imports.
function stream(seed) {
  let state = seed;
  return () => (state = state * 16807 % 2147483647) / 2147483647;
}

const week = 168;
const repositories = ["alpha", "beta"];
const person = i => `person-${i}`;

function ledger(scenario, weeks, people) {
  const events = [], assets = [];
  function emit(at, repo, kind, object, type, fields = {}) {
    events.push({ at, observedAt: at, eventId: type === "arrive" ? "entry" : events.length, repo, kind, object, type, ...fields });
  }
  function roster(w, n) {
    for (let i = 0; i < people; i++) {
      const actor = person(i);
      if (!w) {
        emit(0, "alpha", "team", actor, "join", { actor, team: "owners", actorType: "person" });
        for (const repo of repositories) emit(0, repo, "actor", actor, "responsible", { actor });
      }
      emit(w * week, "alpha", "calendar", actor, "calendar", { actor,
        calendar: Array.from({ length: week }, (_, h) => i < n && h < 120 && h % 24 < 8) });
    }
  }
  function install(w) {
    const i = assets.length, repo = repositories[i % 2], id = `action-${i}`;
    assets.push({ id, repo, born: w });
    emit(w * week, repo, "automation", id, "install", { assetKind: i % 3 ? "actions" : "script",
      owner: person(i % people), organization: "studio", population: "owners",
      pins: { runtime: "1.0.0" }, configuration: 1, implementation: 2,
      documentation: true, debt: 0 });
  }
  emit(0, "alpha", "runner", "pool", "capacity", { capacity: 2 });
  for (let i = 0; i < 4; i++) install(0);
  function request(at, id, repo, hours, asset, category) {
    const kind = asset ? "maintenance" : "issue";
    const fields = asset ? { category, links: [{ kind: "automation", id: asset.id }] } : {};
    emit(at, repo, kind, id, "arrive", fields);
    return { hours, record(t, type, actor) {
      emit(t, repo, kind, id, type, { ...fields, actor, actorType: "person" });
      if (asset && type === "complete") emit(t, repo, "automation", asset.id, "maintain", { debt: 0, category });
    } };
  }
  function run(at, a, failed) {
    emit(at, a.repo, "automation", a.id, "automate", { result: failed ? "failure" : "success" });
  }
  function begin(w, n) {
    roster(w, n);
    if (scenario === "adoption" && w && w % 2 === 0) install(w);
  }
  return { events, assets, weeks, request, run, begin };
}

// Development: daily Bernoulli risks, FIFO individual service slots.
function daily(scenario, weeks, seed) {
  const u = stream(seed), book = ledger(scenario, weeks, 3), queue = [];
  const repair = 4 + seed % 2;
  for (let day = 0; day < weeks * 7; day++) {
    const w = Math.floor(day / 7), t = day * 24;
    const staff = scenario === "staffing" && w % 4 >= 2 ? 1 : 3;
    if (!(day % 7)) book.begin(w, staff);
    if (day % 7 >= 5) continue;
    const shock = scenario === "dependencies" && u() < .09;
    const outage = scenario === "incidents" && u() < .07;
    for (const a of book.assets) {
      const failed = outage || u() < .025;
      book.run(t, a, failed);
      const cause = shock ? "dependency" : failed ? "corrective" :
        u() < (scenario === "aging" ? .01 * (1 + w - a.born) : .04) ? "evolution" :
          day % 28 === 0 ? "preventive" : null;
      if (cause) queue.push(book.request(t, `m-${day}-${a.id}`, a.repo, repair, a, cause));
    }
    const count = scenario === "misspecified" && day % 35 === 0 ? 75 : 2 + Math.floor(4 * u());
    for (let j = 0; j < count; j++) queue.push(book.request(t, `p-${day}-${j}`, repositories[j % 2], 2));
    for (let h = 0; h < 8; h++) for (let i = 0; i < staff && queue.length; i++) {
      const task = queue[0];
      task.record(t + h, "work", person(i));
      if (!--task.hours) queue.shift().record(t + h + 1, "complete", person(i));
    }
  }
  return { events: book.events, truth: { repair, staff: 3 } };
}

// Confirmation: weekly common environments and batched, maintenance-first
// allocation of whole jobs to lanes. Unfinished jobs carry across weeks.
function weekly(scenario, weeks, seed) {
  const u = stream(seed), book = ledger(scenario, weeks, 4);
  const repair = 5 + seed % 3, waiting = [];
  let broken = false, release = 2;
  for (let w = 0; w < weeks; w++) {
    const n = scenario === "staffing" && w >= 6 && w % 5 !== 0 ? 2 : 4;
    book.begin(w, n);
    const t = w * week;
    broken = scenario === "incidents" && u() < (broken ? .65 : .18);
    const upgrade = scenario === "dependencies" && release === w;
    if (upgrade) release += 2 + Math.floor(u() * 3);
    for (const [i, a] of book.assets.entries()) {
      const failed = u() < (broken ? .85 : .08);
      book.run(t, a, failed);
      const age = w - a.born;
      const cause = upgrade ? "dependency" : failed ? "corrective" :
        (age + i) % 6 === 0 ? "preventive" : u() < .04 ? "security" :
          u() < (scenario === "aging" ? 1 - Math.exp(-(age ** 2) / 320) : .12) ? "evolution" : null;
      if (cause) waiting.unshift(book.request(t, `fix-${w}-${i}`, a.repo, repair, a, cause));
    }
    const batch = scenario === "misspecified" && w % 7 === 0 ? 88 : 16 + Math.floor(12 * u());
    for (let j = 0; j < batch; j++)
      waiting.push(book.request(t, `feature-${w}-${j}`, repositories[Number(u() < .4)], 3));
    const lanes = Array(n).fill(0);
    while (waiting.length) {
      const start = Math.min(...lanes), i = lanes.indexOf(start);
      if (start + waiting[0].hours > 40) break;
      const task = waiting.shift();
      const time = slot => t + 24 * Math.floor(slot / 8) + slot % 8;
      for (let j = 0; j < task.hours; j++) task.record(time(lanes[i]++), "work", person(i));
      task.record(time(lanes[i] - 1) + 1, "complete", person(i));
    }
  }
  return { events: book.events, truth: { repair, staff: 4 } };
}

export function referenceCohort(protocol, split, reveal) {
  const { firstSeed, historyWeeks, generator } = protocol[split];
  const origin = historyWeeks * week, end = origin + protocol.horizons.at(-1);
  return protocol.scenarios.map((scenario, index) => {
    const seed = firstSeed + index;
    const { events, truth } = { daily, weekly }[generator](scenario, end / week, seed);
    return { seed, origin, end, repositories,
      events: events.filter(e => reveal || e.at < origin || e.type === "arrive" && e.kind === "issue"),
      ...(reveal && { scenario, truth }) };
  });
}
