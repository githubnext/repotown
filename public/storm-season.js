// Storm Season: a timed challenge where the player, as tech lead, ships features while keeping production up.
// Every outcome comes from the simulation: residents' playbooks do the work, production draws its seeded weather and
// failures, and the player only changes what a tech lead could: each issue's debt strategy, deploy freezes and on-call.
import { DAY } from "./engine/modules/economy.js";
import { registerChallenge, registerMetric } from "./challenge-registry.js";
import { enableStarters } from "./random-world.js";

/** Merged pull requests that reached production since the attempt started (see production:shipped). */
registerMetric("featuresShipped", world => {
  let shipped = 0;
  world.on("production:shipped", ({ pulls }) => { shipped += pulls.length; });
  return () => shipped;
});

/** Percentage of production requests served successfully, to two decimals. */
registerMetric("uptime", world => {
  const start = world.production?.metrics ?? { requests: 0, failed: 0 };
  return () => {
    const now = world.production?.metrics;
    const requests = (now?.requests ?? 0) - start.requests, failed = (now?.failed ?? 0) - start.failed;
    return requests > 0 ? Math.floor(10000 * (1 - failed / requests)) / 100 : 100;
  };
});

const productionMetric = read => world => () => read(world.production);
registerMetric("productionDeployments", productionMetric(p => p?.metrics.deployments ?? 0));
registerMetric("productionIncidents", productionMetric(p => p?.incidents.length ?? 0));
registerMetric("productionRollbacks", productionMetric(p => p?.metrics.rollbacks ?? 0));
registerMetric("productionFrozenHours", productionMetric(p => p?.metrics.frozenHours ?? 0));
registerMetric("technicalDebtMinutes", world => () => world.model.debt?.principal ?? 0);

const hoursOf = time => time * 24 / DAY;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** When the next storm starts and how long it lasts, from the seeded forecast. */
export function nextStorm(world, periods = 16) {
  const now = world.time, forecast = world.forecast(periods);
  const first = forecast.findIndex(p => p.weather === "storm" && p.end > now);
  if (first < 0) return null;
  let end = forecast[first].end;
  for (const p of forecast.slice(first + 1)) {
    if (p.weather !== "storm") break;
    end = p.end;
  }
  return { inHours: Math.max(0, hoursOf(forecast[first].start - now)), hours: hoursOf(end - Math.max(now, forecast[first].start)) };
}

registerChallenge("stormSeason", ({ world, level, refresh }) => {
  if (world.playbooks) enableStarters(world);
  const tally = { stormIncidents: 0, holds: 0, pages: 0, stormHours: 0, debtPeak: 0 };
  const seen = new Set();
  let lastKey = "";
  world.on("production:changed", () => {
    const p = world.production;
    const incident = p?.incident;
    if (incident && !seen.has(incident.id)) {
      seen.add(incident.id);
      if (p.weather === "storm") tally.stormIncidents++;
    }
    refreshIfChanged();
  });
  world.on("production:hold", ({ on }) => { if (on) tally.holds++; refresh(); });
  world.on("production:oncall", () => { tally.pages++; refresh(); });
  let lastHour = -1;
  world.onStep(() => {
    const hour = Math.floor(hoursOf(world.time));
    if (hour === lastHour) return;
    lastHour = hour;
    if (world.production?.weather === "storm") tally.stormHours++;
    tally.debtPeak = Math.max(tally.debtPeak, world.model.debt?.principal ?? 0);
    refreshIfChanged();
  });
  function refreshIfChanged() {
    const key = JSON.stringify(action());
    if (key !== lastKey) { lastKey = key; refresh(); }
  }
  function action() {
    const p = world.production;
    if (!p) return { label: "Starting production…", text: level.brief, directions: level.changes };
    const storm = nextStorm(world);
    const forecast = !storm ? "No storm in the next four days." : storm.inHours < 1
      ? `Storm now for ${plural(Math.round(storm.hours), "hour")}.`
      : `Storm in ${plural(Math.round(storm.inHours), "hour")}, lasting ${plural(Math.round(storm.hours), "hour")}.`;
    const owner = world.model.byId.get(p.owner)?.label ?? p.owner;
    const state = p.incident ? `Incident #${p.incident.id} is ${p.incident.stage}; ${owner} is on call.` :
      p.held ? "You froze ordinary deploys." : p.freeze ? `Deploys are frozen (${p.freeze.reasons.join(", ")}).` : `${owner} is on call.`;
    return {
      label: storm && storm.inHours < 1 ? "Storm over production" : p.held ? "Deploys frozen" : "Ship features",
      title: forecast, hint: `${forecast} ${state}`, text: level.brief,
      directions: `${level.changes} Open the airport to freeze or release deploys and read the forecast. ` +
        "Select a resident and choose Put on call to hand them the pager. Choose a debt strategy when you file or edit an issue.",
    };
  }
  return {
    action,
    snapshot() {
      const p = world.production;
      return { weather: p?.weather ?? null, held: p?.held ?? false, owner: p?.owner ?? null, storm: p ? nextStorm(world) : null };
    },
    report() {
      const stats = [{ label: "Incidents that began in a storm", value: tally.stormIncidents }];
      const explanations = [];
      if (tally.stormIncidents) explanations.push(`${plural(tally.stormIncidents, "incident")} began during storms. ` +
        "Fragile, debt-heavy releases fail more often under storm stress.");
      if (tally.holds) explanations.push(`You froze deploys ${plural(tally.holds, "time")}. Frozen work ships together when you lift the freeze.`);
      if (tally.pages) explanations.push(`You handed the pager over ${plural(tally.pages, "time")}. Rested responders recover faster.`);
      if (tally.debtPeak) explanations.push(`Technical debt peaked at ${tally.debtPeak} minutes; interest slows later work in the same region.`);
      return { stats, explanations };
    },
  };
});
