import { GAME_SECONDS_PER_SECOND } from "../world.js";
import demo from "./demo.json" with { type: "json" };

export function mountCardDemo({ ui, cards, world }) {
  const handle = ui.install(demo);
  const deck = `${demo.id}:town`;
  const hint = () => cards.remaining(deck) ? `Draw every 10s · ${cards.remaining(deck)} left` : "All draws dealt";
  for (const key of ["review", "release", "workflow"]) cards.award(`${demo.id}:${key}`, `start:${key}`);
  cards.message("File an issue to earn Trailblazer.", hint);
  const offIssue = world.on("issue:filed", ({ by, id }) => {
    if (by === "You") cards.award(`${demo.id}:issue`, `filed:${id}`, "Issue filed");
  });
  const interval = 10 * GAME_SECONDS_PER_SECOND;
  let next = 1;
  const offStep = world.onStep(() => {
    while (world.time + 1e-9 >= next * interval && cards.remaining(deck)) {
      cards.draw(deck, "Scheduled draw");
      next++;
    }
  });
  return { destroy() { offStep(); offIssue(); cards.message(""); handle.dispose(); } };
}
