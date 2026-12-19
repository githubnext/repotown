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

export const targeting = { ...duel, victory: [], stateProperties: { durability: { type: "number", initial: 2 } },
  zones: duel.zones.map(zone => zone.id === "hand" ? { ...zone, cards: ["small"] } : zone)
    .concat([{ id: "mat", scope: "player", visibility: "public", cards: ["large"] }]),
  actions: [{ id: "strike", phases: ["play"], select: { zone: "hand", seat: "player" },
    target: { zone: "mat", seat: "opponent" }, when: "result = event_target_value > event_card_value",
    effects: [
      { type: "cardState", card: "target", property: "durability", value: "result = event_target_state_durability - 1" },
      { type: "move", card: "target", from: "mat", fromSeat: "opponent", to: "discard", toSeat: "opponent" },
    ] }] };
