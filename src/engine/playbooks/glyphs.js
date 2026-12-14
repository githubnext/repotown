import { octiconSvg } from "../octicons.js";

// Two ink layers on a 12-pixel grid: silhouette and small identifying detail.
const glyphs = {
  "issue-opened": ["M3 1h6v1h1v1h1v6h-1v1H9v1H3v-1H2V9H1V3h1V2h1zM4 3v1H3v4h1v1h4V8h1V4H8V3z", "M5 5h2v2H5z"],
  "git-pull-request": ["M1 1h3v3H3v4h1v3H1V8h1V4H1zM8 8h3v3H8z", "M7 0v2h3v1h1v4H9V4H7v2H6V5H5V4H4V2h1V1h1V0z"],
  "git-branch": ["M1 1h4v4H1zM7 7h4v4H7z", "M2 6h2v2h2v2H3V9H2zM6 2h3v1h1v3H8V4H6z"],
  open: ["M1 3h4v1h1v1H3v4h6V7h2v4H1z", "M7 1h4v4h-1V4H9v1H8v1H7v1H5V5h1V4h1V3h1V2H7z"],
  "check-circle": ["M1 2h6v2H3v5h6V7h2v4H1z", "M4 5h1v1h1V5h1V4h1V3h1V2h1V1h2v2h-1v1h-1v1H9v1H8v1H7v1H5V7H4z"],
  tag: ["M1 1h6v1h1v1h1v1h1v1h1v2h-1v1H9v1H8v1H7v1H5v-1H4V9H3V8H2V7H1zM3 3v2h2V3z", "M9 4h1v1h1v2h-1v1H9v1H8v1H7v1H5v-1H4V9h2V8h1V7h1V6h1z"],
  shield: ["M1 1h10v6h-1v1H9v1H8v1H7v1H5v-1H4V9H3V8H2V7H1zM3 3v4h1v1h1v1h2V8h1V7h1V3z", "M5 3h2v5H5z"],
  "credit-card": ["M1 2h10v3H1zM1 6h10v4H1zM3 7v1h3V7z", "M8 6h3v4H8z"],
  clock: ["M3 1h6v1h1v1h1v6h-1v1H9v1H3v-1H2V9H1V3h1V2h1zM3 3v6h6V3z", "M5 3h2v3h2v2H5z"],
  stack: ["M1 7h2v4H1zM5 4h2v7H5z", "M9 1h2v10H9z"],
  eye: ["M4 2h4v1h2v1h1v1h1v2h-1v1h-1v1H8v1H4V9H2V8H1V7H0V5h1V4h1V3h2zM3 4v4h6V4z", "M5 5h2v2H5z"],
  search: ["M3 1h4v1h1v1h1v4H8v1H7v1H3V8H2V7H1V3h1V2h1zM3 3v4h4V3z", "M7 7h2v1h1v1h1v1h1v2h-2v-1H9v-1H8V9H7zM4 4h2v1H5v1H4z"],
  review: ["M1 1h10v8H6v1H5v1H4v1H3V9H1zM3 3v4h6V3z", "M3 4h1v1h1V4h1V3h1V2h2v2H8v1H7v1H6v1H4V6H3z"],
  tools: ["M7 1h2v1H8v2h2V3h1v3h-1v1H7v1H6v1H5v1H4v1H1V8h1V7h1V6h1V5h1V3h1V2h1z", "M1 8h1V7h1V6h1V5h1v1h1v1H5v1H4v1H3v2H1z"],
  code: ["M3 2h1v2H3v1H2v2h1v1h1v2H3V9H2V8H1V7H0V5h1V4h1V3h1zM9 2H8v2h1v1h1v2H9v1H8v2h1V9h1V8h1V7h1V5h-1V4h-1V3H9z", "M6 1h2v3H7v4H6v3H4V8h1V4h1z"],
  agent: ["M2 3h8v1h1v5h-1v1H2V9H1V4h1zM3 5v2h2V5zM7 5v2h2V5z", "M5 0h2v3H5zM0 5h1v3H0zM11 5h1v3h-1zM4 8h4v1H4z"],
  book: ["M0 2h5v1h2V2h5v8H7v1H5v-1H0zM2 4v4h3V4zM7 4v4h3V4z", "M5 2h2v9H5z"],
  "star-fill": ["M5 0h2v2h1v2h4v1h-1v1h-1v1H9v2h1v2H8v-1H7V9H5v1H4v1H2V9h1V7H2V6H1V5H0V4h4V2h1z", "M5 4h2v3H5z"],
  hourglass: ["M1 1h10v2h-1v2H9v1h1v3h1v2H1V9h1V6h1V5H2V3H1zM4 3v2h1v2H4v2h4V7H7V5h1V3z", "M4 3h4v1H7v1H5V4H4zM4 8h1V7h2v1h1v1H4z"],
  standard: ["M1 2h10v8H1zM3 4v4h6V4z", "M4 5h4v2H4z"],
  zap: ["M6 0h4v1H9v2H8v1H7v1h4v1h-1v1H9v1H8v1H7v1H6v1H5v1H3v-2h1V8h1V7H1V6h1V5h1V4h1V3h1V1h1z", "M5 5h6v1h-1v1H5z"],
  sync: ["M1 1h2v1h6v1h1v1h1v2H9V5H8V4H4v1H1z", "M11 11H9v-1H3V9H2V8H1V6h2v1h1v1h4V7h3z"],
  smiley: ["M2 1h8v1h1v8h-1v1H2v-1H1V2h1zM3 3v2h2V3zM7 3v2h2V3zM3 6v2h1v1h4V8h1V6H8v1H4V6z", "M2 10h8v1H2z"],
  delay: ["M1 2h2v8H1zM5 2h2v8H5z", "M9 6h2v4H9z"],
  work: ["M1 4h10v7H1zM3 6v3h6V6z", "M4 1h4v3H7V2H5v2H4zM5 6h2v2H5z"],
  outcome: ["M1 1h7v1h1v1h1v8H1zM3 3v6h5V3z", "M4 4h3v1H4zM4 6h2v2H4z"],
  plus: ["M5 1h2v4h4v2H7v4H5V7H1V5h4z"],
};

export function glyph(doc, icon) {
  const svg = octiconSvg(doc, glyphs[icon], "currentColor");
  svg.setAttribute("viewBox", "0 0 12 12");
  svg.setAttribute("fill-rule", "evenodd");
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.classList.add("ccity-tile-art");
  return svg;
}
