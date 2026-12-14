import { BUTTONS, COMMANDS, PRECEDENCE, QUERIES, RESERVED, tokenize } from "./parser.js";

const operators = new Set(["=", ...PRECEDENCE.flat()]);

function tone({ kind, text }) {
  if (kind === "comment") return "comment";
  if (kind === "integer" || BUTTONS.includes(text) || text === "True" || text === "False") return "constant";
  if (Object.hasOwn(COMMANDS, text) || QUERIES.has(text)) return "function";
  if (RESERVED.has(text) || operators.has(text)) return "keyword";
}

// Use the printable stream even when a syntax error prevents building a tree.
export function highlightTownByte(h, text) {
  return tokenize(text).tokens.map(token => {
    const name = tone(token);
    return name ? h("span", { class: `ccity-tb-${name}` }, token.text) : token.text;
  });
}

export function fileContents(h, path, text) {
  return path.endsWith(".tb") ? highlightTownByte(h, text) : text;
}
