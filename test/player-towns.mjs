// One backlog per project. Rotate the target, its position and the work to do.
const projects = {
  garden: "Look up frost dates by ZIP|Fix watering totals across midnight|Show empty beds on the map|Import seed inventory|Filter beds by shade|Prevent duplicate plantings|Localize harvest dates|Print bed labels|Warn about bed capacity|Document season archival",
  library: "Preserve book search filters|Badge overdue loans|Correct copy count on return|Scan barcodes on mobile|Sort holds by request date|Show pickup deadlines|Reject invalid ISBNs|Export monthly loans|Explain renewal rules|Show empty book reviews",
  bakery: "Fix mixed-rate tax|Choose a pickup time|Block sold-out pastries|Show allergens|Persist carts on refresh|Filter gluten-free items|Round bulk discounts correctly|Send pickup notices|Export daily orders|Explain next-day cutoff",
  volunteers: "Download shift calendars|Prevent overlapping shifts|Show remaining seats|Localize remote events|Collect accessibility needs|Confirm canceled shifts|Filter by weekday|Export attendance|Explain the waitlist|Handle empty event searches",
  trails: "Date trail reports|Correct mile conversion|Warn about closed trails|Filter by elevation gain|Deduplicate reports|Keep map zoom|Print route summaries|Explain seasonal access|Flag unnamed trails|Mark stale offline maps",
  energy: "Handle meter resets|Compare previous month|Label estimated usage|Export readings|Show chart time range|Reject negative usage|Set usage alerts|Import decimal commas|Explain cost estimates|Handle missing readings",
  makers: "Pause vacation shipping|Fix narrow thumbnails|Show remaining stock|Prevent duplicate listings|Filter pickup-only items|Preserve search terms|Clarify refund eligibility|Export orders by date|Warn before deleting active listings|Support image descriptions",
  clubs: "Prevent room conflicts|Show pickup contacts|Repeat weekly sessions|Fix age filters|Send session reminders|Show canceled sessions|Waitlist full clubs|Export term attendance|Explain late pickups|Show empty family calendar",
  pantry: "Track batch expiration|Warn on low stock|Fix partial distribution totals|Filter by dietary needs|Import donations|Print shelf labels|Prevent negative stock|Show last editor|Export weekly totals|Document damaged goods",
  repairs: "Filter repair queue|Show assigned volunteer|Require repair outcomes|Sort older repairs|List required parts|Send pickup notices by email|Export monthly repairs|Explain pending parts|Keep notes on reassignment|Show empty completed queue",
};

export const goals = ["merge", "label", "assign", "triage", "close", "reopen", "approve", "trace-failure", "approve-draft", "trace-assign"];

const extensions = ["issue", "pull"].map(kind => ({
  version: 1, id: `radar.${kind}`, contributes: [
    { id: `radar-${kind}`, point: "picker.views", view: { heading: `${kind} radar`, filter: { kind } } },
    { id: "total", point: "hud.widgets", widget: { type: "counter", label: `${kind} radar`, picker: `radar-${kind}` } },
  ],
}));

export const towns = Object.entries(projects).flatMap(([project, backlog], row) => {
  const titles = backlog.split("|");
  return titles.map((title, column) => {
    const index = row * 10 + column;
    const goal = goals[(row + column) % goals.length];
    const seed = `player-${project}-${column + 1}`;
    const number = 11 + index;
    const issues = titles.map((text, i) => ({
      id: i === column ? "target" : `other-${i}`, number: 11 + row * 10 + i, title: text,
      state: i === column ? (goal === "reopen" ? "closed" : "open") : i % 4 ? "open" : "closed",
      labels: i === column ? [] : [i % 2 ? "bug" : "documentation"],
    }));
    const pull = {
      id: "proposal", number: number + 100, title: `Patch: ${title}`, closes: "target",
      state: goal === "approve-draft" ? "draft" : "open",
      checks: goal === "trace-failure" ? "failure" : "success",
      review: goal === "merge" ? "approved" : "pending",
    };
    const linked = ["merge", "approve", "approve-draft", "trace-failure", "trace-assign"].includes(goal);
    const data = {
      name: `sample/${project}-${column + 1}`, issues,
      pulls: [
        { id: "docs", number: number + 110, title: "Update contributor guide", state: "open", checks: "success" },
        ...linked ? [pull] : [],
      ],
      people: [{ id: "m", avatar: "mona", visits: ["docs"] }, { id: "d", avatar: "ducky", visits: ["target"] }],
    };
    return { seed, goal, title, number, pullNumber: pull.number, linked, config: { data, game: { game: "town", seed }, extensions } };
  });
});
