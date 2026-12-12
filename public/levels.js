import citySim from "./examples/index.js";

/**
 * @typedef {{id: string, goal: string, requires?: string[],
 *   metric: {name: "issuesCreated", target: number}, config: {data: object, game: string | object}}} Level
 */
/** @type {Level[]} */
export const levels = [
  {
    id: "create-issue",
    goal: "Create an issue",
    requires: [],
    metric: { name: "issuesCreated", target: 1 },
    config: { data: citySim.snapshot, game: citySim.game },
  },
];

/**
 * @param {Level[]} definitions
 * @param {{localStorage: Pick<Storage, "getItem" | "setItem">}} host
 */
export function createLevels(definitions, host = window) {
  const byId = new Map();
  return definitions.map((definition, index) => {
    const { id, requires = [], metric } = definition;
    if (!id || byId.has(id)) throw new Error(`Missing or duplicate level id: ${id}`);
    if (!Number.isSafeInteger(metric.target) || metric.target < 1) throw new Error(`Invalid target for level ${id}`);
    // Only earlier levels can be prerequisites, so a chain can never lock itself.
    const prerequisites = requires.map(required => {
      if (!byId.has(required)) throw new Error(`Level ${id} requires an earlier level: ${required}`);
      return byId.get(required);
    });
    const key = `repotown-level:${id}`;
    let count = 0;
    try {
      const saved = Number(host.localStorage.getItem(key));
      if (Number.isSafeInteger(saved) && saved > 0) count = Math.min(saved, metric.target);
    } catch (error) {
      console.warn("Could not load RepoTown level progress", error);
    }
    const level = {
      ...definition, number: index + 1,
      get blockedBy() { return prerequisites.find(level => !level.complete); },
      get count() { return count; },
      get complete() { return count >= metric.target && !this.blockedBy; },
      record(name) {
        if (this.blockedBy || this.complete || name !== metric.name) return false;
        count++;
        try {
          host.localStorage.setItem(key, String(count));
        } catch (error) {
          console.warn("Could not save RepoTown level progress", error);
        }
        return true;
      },
    };
    byId.set(id, level);
    return level;
  });
}
