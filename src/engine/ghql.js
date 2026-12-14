// ghql: the GraphQL subset that query.js compiles RepoTown's SQL-like queries to, and an executor for it over plain
// JavaScript data. A document is one query: fields with aliases, literal arguments (strings, numbers, booleans, null,
// enums, lists and objects) and nested selections. A field reads a property, calling it with its arguments when it
// is a function. Mutations, variables, fragments and directives are not part of the subset.
const PUNCT = new Set(["{", "}", "(", ")", "[", "]", ":"]);
const NAME = /[_A-Za-z][_0-9A-Za-z]*/y;
const NUMBER = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
const MAX_LENGTH = 8192, MAX_DEPTH = 8;

const syntax = (message, at) => new Error(`ghql syntax error at ${at}: ${message}`);

function tokenize(source) {
  if (typeof source !== "string") throw new Error("a ghql query must be a string");
  if (source.length > MAX_LENGTH) throw new Error(`a ghql query must be at most ${MAX_LENGTH} characters`);
  const tokens = [];
  for (let i = 0; i < source.length;) {
    const c = source[i];
    if (c === "#") { while (i < source.length && source[i] !== "\n") i++; continue; }
    if (/[\s,\uFEFF]/.test(c)) { i++; continue; }
    if (PUNCT.has(c)) { tokens.push({ t: c, at: i++ }); continue; }
    if (c === '"') {
      let j = i + 1, v = "";
      for (; j < source.length && source[j] !== '"' && source[j] !== "\n"; j++) {
        if (source[j] !== "\\") { v += source[j]; continue; }
        const e = source[++j];
        if (e === "u") { v += String.fromCharCode(parseInt(source.slice(j + 1, j + 5), 16)); j += 4; continue; }
        const map = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", '"': '"', "\\": "\\", "/": "/" };
        if (!(e in map)) throw syntax(`bad escape \\${e}`, j);
        v += map[e];
      }
      if (source[j] !== '"') throw syntax("unterminated string", i);
      tokens.push({ t: "string", v, at: i }); i = j + 1; continue;
    }
    NAME.lastIndex = NUMBER.lastIndex = i;
    const name = NAME.exec(source), num = !name && NUMBER.exec(source);
    if (name) { tokens.push({ t: "name", v: name[0], at: i }); i += name[0].length; continue; }
    if (num) { tokens.push({ t: "number", v: Number(num[0]), at: i }); i += num[0].length; continue; }
    throw syntax(`unexpected ${JSON.stringify(c)}`, i);
  }
  tokens.push({ t: "end", at: source.length });
  return tokens;
}

/** Reads a query document into its root selections: [{ alias, name, args: { name: value }, selections | null }]. */
function parse(source) {
  const tokens = tokenize(source);
  let p = 0;
  const peek = t => tokens[p].t === t;
  const take = t => {
    const tok = tokens[p];
    if (tok.t !== t) throw syntax(`expected ${t}, found ${tok.v ?? tok.t}`, tok.at);
    p++; return tok;
  };
  const skip = t => (peek(t) ? (p++, true) : false);
  function value() {
    const tok = tokens[p++];
    if (tok.t === "string" || tok.t === "number") return tok.v;
    if (tok.t === "name") return tok.v === "true" ? true : tok.v === "false" ? false : tok.v === "null" ? null : tok.v;
    if (tok.t === "[") { const list = []; while (!skip("]")) list.push(value()); return list; }
    if (tok.t === "{") { const obj = {}; while (!skip("}")) { const k = take("name").v; take(":"); obj[k] = value(); } return obj; }
    throw syntax(`expected a value, found ${tok.v ?? tok.t}`, tok.at);
  }
  function selections(depth) {
    if (depth > MAX_DEPTH) throw syntax(`selections nest deeper than ${MAX_DEPTH}`, tokens[p].at);
    take("{");
    const out = [];
    while (!skip("}")) {
      let name = take("name").v;
      const alias = name;
      if (skip(":")) name = take("name").v;
      const args = {};
      if (skip("(")) while (!skip(")")) { const k = take("name").v; take(":"); args[k] = value(); }
      out.push({ alias, name, args, selections: peek("{") ? selections(depth + 1) : null });
    }
    return out;
  }
  if (peek("name")) {
    const op = take("name");
    if (op.v !== "query") throw syntax(`only a query is allowed, not ${op.v}`, op.at);
    skip("name");
  }
  const root = selections(0);
  take("end");
  return root;
}

const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
const GHQL_PATH = Symbol("ghqlPath");

/** Runs a query document (a string or parse()'s result) over root and returns its data; throws on the first error. */
function execute(source, root) {
  const resolve = (selections, obj, isRoot) => {
    const out = {};
    for (let i = 0; i < selections.length; i++) {
      const s = selections[i];
      let v = Object.prototype.hasOwnProperty.call(obj, s.name) ? obj[s.name] : undefined;
      if (typeof v === "function") v = v(s.args);
      try {
        out[s.alias] = complete(v, s);
      } catch (error) {
        if (error && error[GHQL_PATH]) error.parts.push(isRoot ? s.alias : `.${s.alias}`);
        throw error;
      }
    }
    return out;
  };
  const complete = (v, s) => {
    if (v === undefined || v === null) return null;
    if (Array.isArray(v)) {
      const out = new Array(v.length);
      for (let i = 0; i < v.length; i++) {
        try {
          out[i] = complete(v[i], s);
        } catch (error) {
          if (error && error[GHQL_PATH]) error.parts.push(`[${i}]`);
          throw error;
        }
      }
      return out;
    }
    if (isObject(v)) {
      if (!s.selections) throw { [GHQL_PATH]: true, parts: [], alias: s.alias, name: s.name, suffix: " is an object; select its fields" };
      return resolve(s.selections, v, false);
    }
    if (s.selections) throw { [GHQL_PATH]: true, parts: [], alias: s.alias, name: s.name, suffix: " has no fields to select" };
    return v;
  };
  try {
    return resolve(typeof source === "string" ? parse(source) : source, root, true);
  } catch (error) {
    if (error && error[GHQL_PATH]) {
      const at = error.parts.reverse().join("");
      const named = error.alias === error.name ? at : `${at} (${error.name})`;
      throw new Error(`${named}${error.suffix}`);
    }
    throw error;
  }
}

export { parse, execute };
