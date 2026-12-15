const ARCHITECTURES = [
  { id: "house", label: "House", group: "basic", height: 0.65, minLines: 0 },
  { id: "apartment", label: "Apartment", group: "basic", height: 0.85, minLines: 20 },
  { id: "high-rise", label: "High rise", group: "basic", height: 1.3, minLines: 100 },
  { id: "empire-state-building", label: "Empire State Building", group: "landmark", height: 1.45, minLines: 500 },
];

// The renderer still seeds the finish and orientation from the PR's identity.
const architectureOf = ({ size = 0 }) => ARCHITECTURES.findLast(a => size >= a.minLines);
const constructionHeight = e => architectureOf(e).height + Math.min(0.35, Math.log2(1 + e.size) * 0.04);

export { ARCHITECTURES, architectureOf, constructionHeight };
