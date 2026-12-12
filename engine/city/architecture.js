"use strict";

const { hash } = require("./util.js");

const ARCHITECTURES = [
  { id: "house", label: "House", group: "basic", height: 0.65 },
  { id: "apartment", label: "Apartment", group: "basic", height: 0.85 },
  { id: "high-rise", label: "High rise", group: "basic", height: 1.3 },
  { id: "empire-state-building", label: "Empire State Building", group: "landmark", height: 1.45 },
];

// Identity, not state or array position, chooses the design: reviews and merges never replace a building.
const architectureOf = e => ARCHITECTURES[Math.floor(hash(e.id) * 4294967296) % ARCHITECTURES.length];
const constructionHeight = e => architectureOf(e).height + Math.min(0.35, Math.log2(1 + e.size / 60) * 0.08);

module.exports = { ARCHITECTURES, architectureOf, constructionHeight };
