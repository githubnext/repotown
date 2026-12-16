import { parseTownByte } from "./parser.js";

// Keep offsets into the original file so changing a tile leaves other lines and comments alone.
export function gameTiles(text) {
  const { source, body } = parseTownByte(text);
  const loop = body.at(-1), flip = loop?.body?.at(-1);
  if (loop?.kind !== "while" || loop.test.kind !== "literal" || loop.test.value !== 1 ||
      flip?.kind !== "call" || flip.name !== "flip") {
    throw new Error("Tiles need a game loop: end main.tb with while 1: and a final flip() inside it.");
  }
  const value = node => source.slice(node.start, node.end);
  const line = node => source.lastIndexOf("\n", node.start - 1) + 1;
  function row(node) {
    if (node.kind === "while" || node.kind === "call" && node.name === "flip")
      throw new Error("Tiles support one game loop and one flip() at the end of each frame.");
    const from = line(node), end = source.indexOf("\n", node.end);
    const range = { from, to: end < 0 ? source.length : end + 1, indent: source.slice(from, node.start) };
    if (node.kind === "if") {
      const children = node.body.map(row);
      const test = { start: node.test.start, end: node.test.end, text: value(node.test) };
      if (!node.else && children.length === 1 && !children[0].test)
        return { ...range, test, action: children[0].action };
      return { ...range, test, children, otherwise: node.else?.map(row) };
    }
    let action;
    if (node.kind === "assign") {
      const { name, value: expr } = node;
      if (expr.kind === "binary" && expr.left.kind === "read" && expr.left.name === name &&
          (expr.op === "+" || expr.op === "-") && expr.right.kind === "literal") {
        const amount = value(expr.right).replace(/[ ()]/g, "");
        action = { kind: "change", args: [name, expr.op === "-" ? `-${amount}` : amount] };
      } else action = { kind: "set", args: [name, value(expr)] };
    } else action = { kind: node.name, args: node.args.map(value) };
    return { ...range, action: { ...action, start: node.start, end: node.end } };
  }
  return { source, setup: body.slice(0, -1).map(row), frame: loop.body.slice(0, -1).map(row),
    setupEnd: line(loop), frameEnd: line(flip) };
}

export function changeWhen(source, row, condition) {
  if (row.test && condition) return source.slice(0, row.test.start) + condition + source.slice(row.test.end);
  if (condition) return source.slice(0, row.from) + `${row.indent}if ${condition}:\n    ` + source.slice(row.from);
  if (!row.test) return source;
  if (!row.action) throw new Error("A group needs a condition.");
  // Unwrap one statement, retaining comments between the header and the action.
  const header = source.slice(row.from, source.indexOf("\n", row.from) + 1);
  const comment = header.includes("#") ? row.indent + header.slice(header.indexOf("#")) : "";
  return source.slice(0, row.from) + comment + source.slice(row.from + header.length, row.action.start - 4) +
    source.slice(row.action.start);
}
