import { random } from "../util.js";
import { GAME_SECONDS_PER_SECOND } from "../world.js";
import { createCardSupply } from "./supply.js";
import { createCardTable } from "./table.js";
import demo from "./demo.json" with { type: "json" };
export { margin } from "./ground.js";

const { catalog, pools } = demo;
const areas = [
  { id: "played", label: "Played", placement: "left" },
  { id: "tossed", label: "Tossed", placement: "right" },
  { id: "hand", label: "Hand", placement: "bottom" },
];
const moves = {
  hand: [{ id: "play", label: "Play", swipe: "up", to: "played" }, { id: "toss", label: "Toss", swipe: "down", to: "tossed" }],
  played: [{ id: "toss", label: "Toss", to: "tossed" }],
  tossed: [{ id: "return", label: "Return to hand", to: "hand" }],
};

export function mountCardDemo({ el, world }) {
  const zones = new Map(areas.map(area => [area.id, []]));
  const supply = createCardSupply({ zones, catalog, pools, random: random(`${world.seed}:cards`) });
  const table = createCardTable(el.querySelector(".ccity-map"), submit);
  function publish(status) {
    const left = supply.remaining("town");
    table.update({
      status, hint: left ? `Draw every 10s · ${left} left` : "All draws dealt",
      zones: areas.map(area => ({
        ...area,
        cards: zones.get(area.id).map(({ id, definitionId }) => ({
          id, ...catalog[definitionId], actions: moves[area.id].map(({ id, label, swipe }) => ({ id, label, swipe })),
        })),
      })),
    });
  }
  function submit({ cardId, zoneId, actionId }) {
    const from = zones.get(zoneId);
    const index = from?.findIndex(card => card.id === cardId) ?? -1;
    const move = index >= 0 && moves[zoneId].find(action => action.id === actionId);
    if (!move) return publish("That move is no longer available.");
    const [card] = from.splice(index, 1);
    zones.get(move.to).push(card);
    publish(`${catalog[card.definitionId].title} → ${areas.find(area => area.id === move.to).label}`);
  }
  function received({ card, reason }) {
    publish(`Received ${catalog[card.definitionId].title} · ${reason}`);
  }
  for (const [index, definitionId] of ["review", "release", "workflow"].entries())
    supply.award({ id: `start:${index}`, definitionId, zoneId: "hand" });
  publish("File an issue to earn Trailblazer.");
  const offIssue = world.on("issue:filed", ({ by, id }) => {
    if (by === "You") received(supply.award({ id: `filed:${id}`, definitionId: "issue", zoneId: "hand", reason: "Issue filed" }));
  });
  const interval = 10 * GAME_SECONDS_PER_SECOND;
  let next = 1;
  const offStep = world.onStep(() => {
    while (world.time + 1e-9 >= next * interval && supply.remaining("town")) {
      received(supply.draw({ id: `tick:${next}`, poolId: "town", zoneId: "hand", reason: "Scheduled draw" }));
      next++;
    }
  });
  return {
    draw: table.draw,
    destroy() { offStep(); offIssue(); table.destroy(); },
  };
}
