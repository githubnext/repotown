import { registerChallenge, registerMetric } from "./challenge-registry.js";

registerMetric("valueEarned", world => {
  let value = 0;
  world.on("economy:value", output => { value += output.value; });
  return () => value;
});

registerChallenge("factory-tycoon", ({ world, level }) => {
  const started = world.economy();
  if (!started) throw new Error("Factory Tycoon requires the AI Credits economy");
  let day = started.day, brokenOn = null;
  const stalled = new Set();
  world.on("economy:day", event => { day = event.day; });
  world.on("economy:stalled", () => { stalled.add(day); });
  world.on("economy:broken", event => { brokenOn = event.day; });
  return {
    action: () => ({
      label: "Manage agentic workflows",
      hint: brokenOn ? "The AI Credits budget ran out. Factories stay broken through the end of the month."
        : "Choose an empty lot and build an agentic workflow.",
      directions: level.changes,
    }),
    report() {
      const { value, spent, failures, day } = world.economy();
      for (let d = brokenOn ?? Infinity; d <= day; d++) stalled.add(d);
      return {
        stats: [
          { label: "AI Credits spent", value: spent },
          { label: "Value per credit", value: spent ? (value / spent).toFixed(2) : "Not applicable" },
          { label: "Failed runs", value: failures },
          { label: "Stalled days", value: stalled.size },
          { label: "Budget exhausted", value: brokenOn ? `Day ${brokenOn}` : "No" },
        ],
      };
    },
  };
});
