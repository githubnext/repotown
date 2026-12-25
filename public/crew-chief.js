import { DAY } from "./engine/modules/economy.js";
import { DAY as SHIFT_DAY, HOUR } from "./engine/modules/playbooks/settings.js";
import { onDuty } from "./engine/modules/playbooks/attention.js";
import { DOMAINS } from "./engine/modules/playbooks/manifest.js";
import { issueName } from "./engine/modules/safe-names.js";
import { random } from "./engine/modules/util.js";

/** @typedef {import("./levels.js").World} World */
/** @typedef {import("./levels.js").PlayableLevel} PlayableLevel */

const rounds = new WeakMap();

/** @param {Record<string, unknown>} config @param {import("./levels.js").Level} level */
export function validateCrewConfig(config, level) {
  const { days } = level.challenge;
  if (!days || days > 30 || !Array.isArray(config.arrivals) || config.arrivals.length !== days ||
      Object.keys(config).some(key => key !== "arrivals") ||
      config.arrivals.some(count => !Number.isInteger(count) || count < 0 || count > 4))
    throw new Error("expected one arrivals count (0–4) for each of 1–30 challenge days");
  if (!level.config.game.features?.npcEditor || !level.config.game.features?.issues || level.config.game.playerActions !== false)
    throw new Error("requires issues and the NPC editor, with game.playerActions disabled");
}

/** @param {{world: World, level: PlayableLevel}} context */
export function crewChallenge({ world, level }) {
  const arrivals = /** @type {number[]} */ (level.challenge.config.arrivals);
  const rng = random(JSON.stringify([world.game.seed, "crew-intake"]));
  const backlog = arrivals.map(count => Array.from({ length: count }, () => {
    const domain = DOMAINS[Math.floor(rng() * DOMAINS.length)];
    return { ...issueName(rng, domain), domain };
  }));
  const start = world.time, residents = world.playbooks.roster();
  const delivered = new Set(), filed = new Set(), green = new Set(), tiles = new Set();
  const seen = new Set(), active = new Set();
  let day = 0, stalls = 0, loops = 0, hadBacklog = false;
  const off = [
    world.on("entity:changed", ({ id, kind, previous }) => {
      if (kind === "issue" && previous.state === "open" && filed.has(id) &&
          world.model.byId.get(id)?.state === "closed") delivered.add(id);
    }),
    world.on("pull:merged", ({ id }) => {
      if (world.model.byId.get(id)?.checks === "success") green.add(id);
    }),
    world.on("playbook:enabled", ({ id }) => tiles.add(id)),
    world.on("playbook:claimed", ({ owner }) => active.add(owner)),
    world.on("playbook:completed", ({ owner, action, target, head }) => {
      active.add(owner);
      if (action === "meeting" || action === "standup") return;
      const key = JSON.stringify([action, target, head]);
      if (seen.has(key)) loops++;
      else seen.add(key);
    }),
  ];
  const arrive = () => {
    for (const { title, domain, area } of backlog[day]) {
      filed.add(world.fileIssue({ title }, "Backlog", { work: { domain, regions: [area], requireCI: true } }));
    }
    hadBacklog ||= filed.size > delivered.size;
  };
  const endDay = () => {
    if (hadBacklog && onDuty(day * SHIFT_DAY + 9 * HOUR)) {
      for (const id of residents) {
        if (active.has(id)) continue;
        const work = world.playbooks.status(id);
        if (!work?.doing && !work?.interrupted && !work?.awaitingCI && !work?.sessions.length) stalls++;
      }
    }
    active.clear();
    hadBacklog = filed.size > delivered.size;
    day++;
  };
  const tick = world.onStep(() => {
    if (world.time - start + 1e-8 < (day + 1) * DAY) return;
    // The challenge drains the last tick's events before taking its final measurements.
    if (day + 1 === backlog.length) return;
    endDay();
    arrive();
  });
  const stats = {
    crewClosed: () => delivered.size,
    crewGreen: () => green.size,
    crewRed: () => world.model.entities.filter(e => e.kind === "pull" &&
      (e.state === "open" || e.state === "draft") && e.checks === "failure").length,
    crewTiles: () => tiles.size,
    crewLoops: () => loops,
    crewStalls: () => stalls,
  };
  rounds.set(world, stats);
  arrive();
  return {
    end() {
      endDay();
      tick();
      for (const stop of off) stop();
    },
  };
}

const read = name => world => () => rounds.get(world)[name]();
export const crewMetrics = {
  crewClosed: read("crewClosed"), crewGreen: read("crewGreen"), crewRed: read("crewRed"),
  crewTiles: read("crewTiles"), crewLoops: read("crewLoops"), crewStalls: read("crewStalls"),
};
