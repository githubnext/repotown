const yes = "result = 1 == 1";
export const duel = {
  properties: { cost: "number", value: "number" },
  cards: {
    small: { title: "Small", properties: { cost: 1, value: 2 } },
    large: { title: "Large", properties: { cost: 2, value: 4 } },
  },
  zones: [
    { id: "deck", scope: "player", visibility: "hidden", cards: ["small", "large", "small"], shuffle: true },
    { id: "hand", scope: "player", visibility: "owner", cards: [] },
    { id: "discard", scope: "player", visibility: "public", cards: [] },
  ],
  resources: { energy: 2, points: 0 },
  phases: ["play"],
  actions: [
    { id: "draw", phases: ["play"], when: yes,
      effects: [{ type: "move", card: "top", from: "deck", fromSeat: "player", to: "hand", toSeat: "player" }] },
    { id: "play", phases: ["play"], select: { zone: "hand", seat: "player" },
      when: "result = event_card_cost <= event_resource_energy",
      effects: [
        { type: "resource", seat: "player", resource: "energy", value: "result = -event_card_cost" },
        { type: "resource", seat: "player", resource: "points", value: "result = event_card_value" },
        { type: "move", card: "selected", from: "hand", fromSeat: "player", to: "discard", toSeat: "player" },
      ] },
    { id: "end", phases: ["play"], when: yes, effects: [{ type: "advance" }] },
  ],
  victory: [{ when: "result = event_resource_points >= 4", winner: "player" }],
  maxActions: 100,
};
