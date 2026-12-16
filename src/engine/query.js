// RepoTown's query language: a tiny SQL dialect over the city's "database" that compiles to ghql (ghql.js), a read-only GraphQL subset.
//
//   SELECT title, url, tone AS status FROM pulls WHERE state IN ('open', 'draft') AND NOT busy ORDER BY number DESC LIMIT 20
//
// query := select (UNION select)*; select := SELECT column, ... FROM table [WHERE condition] [ORDER BY field [ASC|DESC], ...]
// [LIMIT n]; column := field [AS name]. A condition combines comparisons with AND, OR, NOT and parentheses: field = value,
// != or <>, <, <=, >, >=, [NOT] IN (values), IS [NOT] NULL, [NOT] LIKE 'pattern' (% any text, _ one character, ignoring
// case), or a bare field meaning field = TRUE. A field may name a nested one with dots (stack.blocked). Values are
// 'strings' (quote ' by doubling it), numbers, TRUE, FALSE and NULL; keywords ignore case. Each select becomes one root
// field with Hasura-style arguments (where: { field: { _eq: value } }, order_by, limit), and every row also selects id.
// Projections and aggregate arguments support arithmetic and CASE WHEN condition THEN expression ELSE expression END.
// Computed columns require AS; ORDER BY must name a selected column, and input is bounded to 10,000 rows.
import { parse, execute } from "./ghql.js";

const KEYWORDS = new Set(["SELECT", "FROM", "WHERE", "AND", "OR", "NOT", "IN", "IS", "NULL", "LIKE", "AS", "ORDER", "BY", "ASC", "DESC", "LIMIT", "UNION", "TRUE", "FALSE"]);
const COMPARE = { "=": "_eq", "!=": "_neq", "<>": "_neq", "<": "_lt", "<=": "_lte", ">": "_gt", ">=": "_gte" };
const MAX_LENGTH = 2000, MAX_LIMIT = 10000, MAX_LIKE_STEPS = 1000000;

const syntax = (message, at) => new Error(`query syntax error at ${at}: ${message}`);

function tokenize(source) {
  if (typeof source !== "string") throw new Error("a query must be a string");
  if (source.length > MAX_LENGTH) throw new Error(`a query must be at most ${MAX_LENGTH} characters`);
  const tokens = [];
  for (let i = 0; i < source.length;) {
    const rest = source.slice(i);
    let m;
    if (/^\s/.test(rest)) { i++; continue; }
    if (rest.startsWith("--")) { while (i < source.length && source[i] !== "\n") i++; continue; }
    if ((m = /^:([A-Za-z_][A-Za-z0-9_]*)/.exec(rest))) {
      tokens.push({ t: "parameter", v: m[1], at: i }); i += m[0].length; continue;
    }
    if ((m = /^(<=|>=|<>|!=|[=<>(),.*+/-])/.exec(rest))) { tokens.push({ t: m[1], at: i }); i += m[1].length; continue; }
    if (source[i] === "'") {
      let j = i + 1, v = "";
      for (;;) {
        if (j >= source.length) throw syntax("unterminated string", i);
        if (source[j] === "'") { if (source[j + 1] === "'") { v += "'"; j += 2; continue; } break; }
        v += source[j++];
      }
      tokens.push({ t: "value", v, at: i }); i = j + 1; continue;
    }
    if ((m = /^\d+(?:\.\d+)?/.exec(rest))) { tokens.push({ t: "value", v: Number(m[0]), at: i }); i += m[0].length; continue; }
    if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest))) {
      const upper = m[0].toUpperCase();
      tokens.push(KEYWORDS.has(upper) ? { t: upper, at: i } : { t: "name", v: m[0], at: i });
      i += m[0].length; continue;
    }
    throw syntax(`unexpected ${JSON.stringify(source[i])}`, i);
  }
  tokens.push({ t: "end", at: source.length });
  return tokens;
}

/** A ghql literal for a JavaScript value; object keys and enums (order_by directions) stay bare. */
function literal(v) {
  if (v === null) return "null";
  if (typeof v === "string") return /^(asc|desc)$/.test(v) ? v : JSON.stringify(v);
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `[${v.map(literal).join(", ")}]`;
  return `{${Object.entries(v).map(([k, x]) => `${k}: ${literal(x)}`).join(", ")}}`;
}

/**
 * Compiles a query. options.tables, when given, lists the tables it may read. Named parameters are scalar values.
 * Returns { ghql (the ghql document),
 * selects: [{ alias (its root field), table, columns }] }; throws a syntax error naming the offending position.
 * @param {string} source
 * @param {{ tables?: readonly string[], parameters?: Record<string, string | number | boolean | null>, idsOnly?: boolean }} [options]
 */
function compile(source, { tables, parameters = {}, idsOnly = false } = {}) {
  const tokens = tokenize(source);
  const usedParameters = new Set();
  let p = 0;
  const peek = (...ts) => ts.includes(tokens[p].t);
  const take = (t, what = t) => {
    const tok = tokens[p];
    if (tok.t !== t) throw syntax(`expected ${what}, found ${tok.t === "name" ? tok.v : tok.t === "value" ? JSON.stringify(tok.v) : tok.t === "end" ? "the end" : tok.t}`, tok.at);
    p++; return tok;
  };
  const skip = t => (peek(t) ? (p++, true) : false);
  const word = text => peek("name") && String(tokens[p].v).toUpperCase() === text;
  const skipWord = text => word(text) ? (p++, true) : false;
  const takeWord = text => { if (!skipWord(text)) throw syntax(`expected ${text}`, tokens[p].at); };
  const ident = what => String(take("name", what).v);
  const field = () => { const path = [ident("a field")]; while (skip(".")) path.push(ident("a field")); return path; };
  const value = () => {
    if (skip("-")) {
      const tok = take("value", "a number");
      if (typeof tok.v !== "number") throw syntax("expected a number after -", tok.at);
      return -tok.v;
    }
    if (skip("TRUE")) return true;
    if (skip("FALSE")) return false;
    if (skip("NULL")) return null;
    if (peek("parameter")) {
      const tok = take("parameter"), name = String(tok.v);
      if (!Object.hasOwn(parameters, name)) throw syntax(`missing parameter :${name}`, tok.at);
      const result = parameters[name];
      if (!(result === null || typeof result === "boolean" || typeof result === "number" && Number.isFinite(result) ||
        typeof result === "string" && result.length <= 512)) throw syntax(`parameter :${name} must be a scalar value`, tok.at);
      usedParameters.add(name);
      return result;
    }
    return take("value", "a value").v;
  };
  const nest = (path, test) => path.reduceRight((inner, k) => ({ [k]: inner }), test);
  function primary() {
    if (skip("(")) { const e = or(); take(")"); return e; }
    const path = field();
    if (skip("IS")) { const not = skip("NOT"); take("NULL"); return nest(path, { _is_null: !not }); }
    const not = skip("NOT");
    if (skip("IN")) {
      take("("); const list = [value()]; while (skip(",")) list.push(value()); take(")");
      return nest(path, { [not ? "_nin" : "_in"]: list });
    }
    if (skip("LIKE")) { const v = value(); if (typeof v !== "string") throw syntax("LIKE needs a 'pattern'", tokens[p - 1].at); return nest(path, { [not ? "_nlike" : "_like"]: v }); }
    if (not) throw syntax("expected IN or LIKE after NOT", tokens[p].at);
    const op = tokens[p].t;
    if (COMPARE[op]) { p++; return nest(path, { [COMPARE[op]]: value() }); }
    return nest(path, { _eq: true });
  }
  function not() { return skip("NOT") ? { _not: not() } : primary(); }
  function and() { const list = [not()]; while (skip("AND")) list.push(not()); return list.length > 1 ? { _and: list } : list[0]; }
  function or() { const list = [and()]; while (skip("OR")) list.push(and()); return list.length > 1 ? { _or: list } : list[0]; }

  /** @typedef {{ kind: "field", name: string } | { kind: "literal", value: any } | { kind: "binary", op: string, left: Expr, right: Expr } | { kind: "case", condition: any, yes: Expr, no: Expr }} Expr */
  /** @returns {Expr} */
  function atom() {
    if (skip("(")) { const result = expression(); take(")"); return result; }
    if (word("CASE") && String(tokens[p + 1]?.v).toUpperCase() === "WHEN") {
      p++;
      takeWord("WHEN");
      const condition = or();
      takeWord("THEN");
      const yes = expression();
      takeWord("ELSE");
      const no = expression();
      takeWord("END");
      return { kind: "case", condition, yes, no };
    }
    if (peek("value", "parameter", "TRUE", "FALSE", "NULL", "-")) return { kind: "literal", value: value() };
    return { kind: "field", name: ident("a column") };
  }
  /** @returns {Expr} */
  function product() {
    let result = atom();
    while (peek("*", "/")) { const op = tokens[p++].t; result = { kind: "binary", op, left: result, right: atom() }; }
    return result;
  }
  /** @returns {Expr} */
  function expression() {
    let result = product();
    while (peek("+", "-")) { const op = tokens[p++].t; result = { kind: "binary", op, left: result, right: product() }; }
    return result;
  }

  /** @type {{ alias?: string, table: string, args: Record<string, any>, columns: { name: string, as: string, aggregate?: string, bucket?: number, expression?: Expr }[], groups?: string[] }[]} */
  const selects = [];
  do {
    take("SELECT");
    /** @type {{ name: string, as: string, aggregate?: string, bucket?: number, expression?: Expr }[]} */
    const columns = [];
    do {
      const tok = tokens[p], name = peek("name") ? String(tok.v) : "";
      let aggregate;
      if (name.toUpperCase() === "TIME_BUCKET" && tokens[p + 1]?.t === "(") {
        p++;
        take("(");
        const width = value();
        if (typeof width !== "number" || !Number.isFinite(width) || width <= 0 || width > 1e9) throw syntax("TIME_BUCKET width must be in (0, 1e9]", tok.at);
        take(",");
        const source = ident("a time field");
        take(")");
        if (!skip("AS")) throw syntax("TIME_BUCKET requires AS and a column name", tokens[p].at);
        const as = ident("a column name");
        if (columns.some(c => c.as === as)) throw syntax(`column ${as} is selected twice`, tok.at);
        columns.push({ name: source, as, bucket: width });
        continue;
      }
      if (tokens[p + 1]?.t === "(" && ["COUNT", "SUM", "AVG", "MIN", "MAX"].includes(name.toUpperCase())) {
        aggregate = name.toUpperCase();
        p++;
        take("(");
        const expr = skip("*") ? null : expression();
        const field = expr === null ? "*" : expr.kind === "field" ? expr.name : "";
        if (field === "*" && aggregate !== "COUNT") throw syntax(`${aggregate} requires a field`, tok.at);
        take(")");
        if (!skip("AS")) throw syntax(`${aggregate} requires AS and a column name`, tokens[p].at);
        const as = ident("a column name");
        if (columns.some(c => c.as === as)) throw syntax(`column ${as} is selected twice`, tok.at);
        columns.push({ name: field, as, aggregate, ...(expr && expr.kind !== "field" && { expression: expr }) });
        continue;
      }
      const expr = expression();
      const as = skip("AS") ? ident("a column name") : expr.kind === "field" ? expr.name : "";
      if (!as) throw syntax("computed projection requires AS and a column name", tok.at);
      if (columns.some(c => c.as === as)) throw syntax(`column ${as} is selected twice`, tok.at);
      columns.push(expr.kind === "field" ? { name: expr.name, as } : { name: as, as, expression: expr });
    } while (skip(","));
    if (idsOnly && (columns.length !== 1 || columns[0].name !== "id" || columns[0].as !== "id" ||
        columns[0].aggregate || columns[0].expression || columns[0].bucket !== undefined)) {
      throw syntax("select id without aliases or aggregates", tokens[p].at);
    }
    take("FROM");
    const tableTok = tokens[p], table = ident("a table");
    if (tables && !tables.includes(table)) throw syntax(`unknown table ${table}; expected one of ${tables.join(", ")}`, tableTok.at);
    const args = {};
    if (skip("WHERE")) args.where = or();
    const groups = [];
    if (skipWord("GROUP")) {
      take("BY");
      do { groups.push(ident("a grouping field")); } while (skip(","));
    }
    if (skip("ORDER")) {
      take("BY");
      args.order_by = [];
      do { const path = field(); args.order_by.push(nest(path, skip("DESC") ? "desc" : (skip("ASC"), "asc"))); } while (skip(","));
    }
    if (skip("LIMIT")) {
      const tok = tokens[p], negative = skip("-");
      const raw = /** @type {number} */ (take("value", "a number").v), n = negative ? -raw : raw;
      if (!Number.isInteger(n) || n < 0 || n > MAX_LIMIT) throw syntax(`LIMIT must be a whole number from 0 to ${MAX_LIMIT}`, tok.at);
      args.limit = n;
    }
    const aggregated = columns.some(c => c.aggregate);
    const computed = columns.some(c => c.expression && !c.aggregate);
    if (aggregated && computed) throw syntax("computed projections cannot be mixed with aggregates", tableTok.at);
    if (!aggregated && columns.some(c => c.bucket !== undefined)) throw syntax("TIME_BUCKET requires an aggregate query", tableTok.at);
    if (groups.length && !aggregated) throw syntax("GROUP BY requires an aggregate", tableTok.at);
    if (aggregated) {
      if (new Set(groups).size !== groups.length) throw syntax("duplicate GROUP BY field", tableTok.at);
      for (const column of columns) {
        const group = column.bucket === undefined ? column.name : column.as;
        if (!column.aggregate && !groups.includes(group)) throw syntax(`${group} must appear in GROUP BY`, tableTok.at);
      }
      for (const group of groups) {
        const columnsForGroup = columns.filter(c => !c.aggregate && (c.bucket === undefined ? c.name : c.as) === group);
        if (!columnsForGroup.length) throw syntax(`GROUP BY field ${group} must be selected`, tableTok.at);
        if (columnsForGroup.some(c => c.bucket !== columnsForGroup[0].bucket || c.name !== columnsForGroup[0].name)) throw syntax(`GROUP BY field ${group} is ambiguous`, tableTok.at);
      }
      for (const order of args.order_by ?? []) {
        const key = Object.keys(order)[0];
        if (typeof order[key] !== "string" || !columns.some(c => c.as === key)) throw syntax(`ORDER BY ${key} must name a selected column`, tableTok.at);
      }
    } else {
      if (computed) for (const order of args.order_by ?? []) {
        const key = Object.keys(order)[0];
        if (typeof order[key] !== "string" || !columns.some(c => c.as === key)) throw syntax(`ORDER BY ${key} must name a selected column`, tableTok.at);
      }
      if (!columns.some(c => c.as === "id")) columns.push({ name: "id", as: "id" });
    }
    selects.push({ table, args, columns, ...(aggregated && { groups }) });
  } while (skip("UNION"));
  take("end", "the end of the query");

  /** @param {Expr} expr @param {string[][]} paths */
  function expressionFields(expr, paths) {
    if (expr.kind === "field") paths.push([expr.name]);
    else if (expr.kind === "binary") { expressionFields(expr.left, paths); expressionFields(expr.right, paths); }
    else if (expr.kind === "case") {
      conditionFields(expr.condition, [], paths);
      expressionFields(expr.yes, paths);
      expressionFields(expr.no, paths);
    }
  }
  function conditionFields(condition, prefix, paths) {
    for (const [key, value] of Object.entries(condition)) {
      if (key === "_and" || key === "_or") for (const child of value) conditionFields(child, prefix, paths);
      else if (key === "_not") conditionFields(value, prefix, paths);
      else if (!key.startsWith("_")) {
        const path = [...prefix, key];
        if (Object.keys(value).some(k => !k.startsWith("_"))) conditionFields(value, path, paths);
        else paths.push(path);
      }
    }
  }
  function projectionFields(columns) {
    const paths = [];
    for (const column of columns) {
      if (column.expression) expressionFields(column.expression, paths);
      else paths.push([column.name]);
    }
    const tree = new Map();
    for (const path of paths) {
      let level = tree;
      for (const name of path) {
        if (!level.has(name)) level.set(name, new Map());
        level = level.get(name);
      }
    }
    const render = level => [...level].map(([name, children]) => children.size ? `${name} { ${render(children)} }` : name).join(" ");
    return render(tree);
  }

  const used = new Map(selects.map(s => [s.table, selects.filter(o => o.table === s.table).length]));
  const lines = selects.map((s, i) => {
    s.alias = used.get(s.table) > 1 ? `${s.table}_${i}` : s.table;
    const computed = s.columns.some(c => c.expression);
    const queryArgs = s.groups || computed ? { ...(s.args.where && { where: s.args.where }), limit: MAX_LIMIT + 1 } : s.args;
    const args = Object.keys(queryArgs).length ? `(${Object.entries(queryArgs).map(([k, v]) => `${k}: ${literal(v)}`).join(", ")})` : "";
    const cols = s.groups ? projectionFields(s.columns.filter(c => c.name !== "*")) || "id"
      : computed ? projectionFields(s.columns)
      : s.columns.map(c => (c.as === c.name ? c.name : `${c.as}: ${c.name}`)).join(" ");
    return `  ${s.alias === s.table ? "" : `${s.alias}: `}${s.table}${args} { ${cols} }`;
  });
  return { ghql: `{\n${lines.join("\n")}\n}`, ...(usedParameters.size && { parameters: [...usedParameters] }), selects: selects.map(({ alias, table, columns, groups, args }) => ({
    alias, table, columns: columns.map(c => c.as), ...(groups && { aggregate: { columns, groups, order: args.order_by, limit: args.limit } }),
    ...(!groups && columns.some(c => c.expression) && { projection: { columns, order: args.order_by, limit: args.limit } }),
  })) };
}

const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
const nonAsciiFold = new Map();
function foldNonAscii(code) {
  let cached = nonAsciiFold.get(code);
  if (cached !== undefined) return cached;
  const upper = String.fromCharCode(code).toUpperCase();
  cached = upper.length !== 1 || upper.charCodeAt(0) < 128 ? code : upper.charCodeAt(0);
  if (nonAsciiFold.size < 4096) nonAsciiFold.set(code, cached);
  return cached;
}
function foldPattern(pattern) {
  const codes = new Uint16Array(pattern.length);
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern.charCodeAt(i);
    codes[i] = c >= 97 && c <= 122 ? c - 32 : c >= 128 ? foldNonAscii(c) : c;
  }
  return codes;
}
function likeCodes(text, pattern, budget) {
  const textLen = text.length, patLen = pattern.length;
  let at = 0, index = 0, wildcard = -1, restart = 0;
  while (at < textLen) {
    if (--budget.remaining < 0) throw new RangeError(`LIKE evaluation exceeds ${MAX_LIKE_STEPS} steps`);
    const p = index < patLen ? pattern[index] : -1;
    if (p === 95) { // "_"
      at++; index++;
    } else if (p === 37) { // "%"
      while (index < patLen && pattern[index] === 37) index++;
      if (index === patLen) return true;
      wildcard = index - 1; restart = at;
    } else if (p >= 0) {
      let c = text.charCodeAt(at);
      if (c >= 97 && c <= 122) c -= 32;
      else if (c >= 128) c = foldNonAscii(c);
      if (p === c) { at++; index++; }
      else if (wildcard >= 0) { index = wildcard + 1; at = ++restart; }
      else return false;
    } else if (wildcard >= 0) {
      index = wildcard + 1; at = ++restart;
    } else return false;
  }
  while (index < patLen && pattern[index] === 37) index++;
  return index === patLen;
}
const ordered = (a, b) => (typeof a === "number" && typeof b === "number") || (typeof a === "string" && typeof b === "string");

/** Compiles a Hasura-style where condition into a row predicate. */
function compilePredicate(where) {
  const checks = [];
  for (const [k, cond] of Object.entries(where)) {
    if (k === "_and") {
      const parts = cond.map(compilePredicate);
      checks.push((item, budget) => {
        for (let i = 0; i < parts.length; i++) if (!parts[i](item, budget)) return false;
        return true;
      });
      continue;
    }
    if (k === "_or") {
      const parts = cond.map(compilePredicate);
      checks.push((item, budget) => {
        for (let i = 0; i < parts.length; i++) if (parts[i](item, budget)) return true;
        return false;
      });
      continue;
    }
    if (k === "_not") {
      const inner = compilePredicate(cond);
      checks.push((item, budget) => !inner(item, budget));
      continue;
    }
    if (k.startsWith("_")) continue;
    for (const [op, want] of Object.entries(cond)) {
      if (!op.startsWith("_")) {
        const nested = compilePredicate({ [op]: want });
        checks.push((item, budget) => {
          const v = item?.[k] ?? null;
          return isObject(v) && nested(v, budget);
        });
        continue;
      }
      if (op === "_eq") checks.push(item => (item?.[k] ?? null) === want);
      else if (op === "_neq") checks.push(item => (item?.[k] ?? null) !== want);
      else if (op === "_in") {
        const set = want.length > 4 ? new Set(want) : null;
        checks.push(set ? item => set.has(item?.[k] ?? null) : item => want.includes(item?.[k] ?? null));
      } else if (op === "_nin") {
        const set = want.length > 4 ? new Set(want) : null;
        checks.push(set ? item => !set.has(item?.[k] ?? null) : item => !want.includes(item?.[k] ?? null));
      } else if (op === "_is_null") checks.push(item => ((item?.[k] ?? null) === null) === want);
      else if (op === "_like") {
        const pattern = foldPattern(want);
        checks.push((item, budget) => { const v = item?.[k] ?? null; return typeof v === "string" && likeCodes(v, pattern, budget); });
      } else if (op === "_nlike") {
        const pattern = foldPattern(want);
        checks.push((item, budget) => { const v = item?.[k] ?? null; return typeof v === "string" && !likeCodes(v, pattern, budget); });
      } else if (op === "_lt") checks.push(item => { const v = item?.[k] ?? null; return ordered(v, want) && v < want; });
      else if (op === "_lte") checks.push(item => { const v = item?.[k] ?? null; return ordered(v, want) && v <= want; });
      else if (op === "_gt") checks.push(item => { const v = item?.[k] ?? null; return ordered(v, want) && v > want; });
      else if (op === "_gte") checks.push(item => { const v = item?.[k] ?? null; return ordered(v, want) && v >= want; });
      else checks.push(() => false);
    }
  }
  if (checks.length === 0) return () => true;
  if (checks.length === 1) return checks[0];
  return (item, budget) => {
    for (let i = 0; i < checks.length; i++) if (!checks[i](item, budget)) return false;
    return true;
  };
}

function compareValues(x, y) {
  if (x === y) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  if (ordered(x, y)) return x < y ? -1 : 1;
  const left = String(x), right = String(y);
  if (left !== right) return left < right ? -1 : 1;
  return typeof x === typeof y ? 0 : typeof x < typeof y ? -1 : 1;
}

function topK(items, limit, compare) {
  const heap = new Array(limit);
  const idx = new Int32Array(limit);
  const worse = (rowA, idxA, rowB, idxB) => {
    const c = compare(rowA, rowB);
    return c !== 0 ? c > 0 : idxA > idxB;
  };
  for (let i = 0; i < limit; i++) {
    heap[i] = items[i];
    idx[i] = i;
  }
  const siftDown = pos => {
    const row = heap[pos], index = idx[pos];
    while (true) {
      let child = (pos << 1) + 1;
      if (child >= limit) break;
      const right = child + 1;
      if (right < limit && worse(heap[right], idx[right], heap[child], idx[child])) child = right;
      if (!worse(heap[child], idx[child], row, index)) break;
      heap[pos] = heap[child];
      idx[pos] = idx[child];
      pos = child;
    }
    heap[pos] = row;
    idx[pos] = index;
  };
  for (let i = (limit >> 1) - 1; i >= 0; i--) siftDown(i);
  for (let i = limit; i < items.length; i++) {
    const item = items[i];
    if (compare(item, heap[0]) < 0) {
      heap[0] = item;
      idx[0] = i;
      siftDown(0);
    }
  }
  const order = new Array(limit);
  for (let i = 0; i < limit; i++) order[i] = { row: heap[i], idx: idx[i] };
  order.sort((a, b) => compare(a.row, b.row) || a.idx - b.idx);
  const result = new Array(limit);
  for (let i = 0; i < limit; i++) result[i] = order[i].row;
  return result;
}

/**
 * Applies a root field's where, order_by and limit arguments to a table's rows.
 * @param {any[]} rows
 * @param {{ where?: any, order_by?: any[], limit?: number }} [args]
 */
function table(rows, { where, order_by: order, limit } = {}) {
  const budget = { remaining: MAX_LIKE_STEPS };
  let out;
  if (where) {
    const match = compilePredicate(where);
    out = [];
    for (let i = 0; i < rows.length; i++) if (match(rows[i], budget)) out.push(rows[i]);
  } else {
    out = rows;
  }
  if (limit === 0) return [];
  if (order?.length && out.length > 1) {
    const keys = order.map(o => {
      const path = [];
      let x = o;
      while (isObject(x)) {
        const [k, v] = Object.entries(x)[0];
        path.push(k);
        x = v;
      }
      return { key: path.length === 1 ? path[0] : null, path, dir: x === "desc" ? -1 : 1 };
    });
    let compare;
    if (keys.length === 1 && keys[0].key !== null) {
      const { key, dir } = keys[0];
      compare = (a, b) => {
        const x = a?.[key] ?? null, y = b?.[key] ?? null;
        if (x === y) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        return compareValues(x, y) * dir;
      };
    } else {
      compare = (a, b) => {
        for (let i = 0; i < keys.length; i++) {
          const { key, path, dir } = keys[i];
          let x, y;
          if (key !== null) {
            x = a?.[key] ?? null;
            y = b?.[key] ?? null;
          } else {
            x = a; y = b;
            for (let j = 0; j < path.length; j++) { x = x?.[path[j]]; y = y?.[path[j]]; }
            x = x ?? null; y = y ?? null;
          }
          if (x === y) continue;
          if (x === null) return 1;
          if (y === null) return -1;
          const diff = compareValues(x, y);
          if (diff) return diff * dir;
        }
        return 0;
      };
    }
    if (limit != null && limit > 0 && limit * 4 < out.length) return topK(out, limit, compare);
    if (out === rows) out = rows.slice();
    out.sort(compare);
    return limit == null ? out : out.slice(0, limit);
  }
  return limit == null ? (out === rows ? rows.slice() : out) : out.slice(0, limit);
}

const parsedCache = new WeakMap();

/** Runs a compiled query's ghql over a database root and returns the rows of all its selects. */
function rows(compiled, root) {
  let ast = parsedCache.get(compiled);
  if (!ast || ast.ghql !== compiled.ghql) {
    ast = { ghql: compiled.ghql, parsed: parse(compiled.ghql) };
    parsedCache.set(compiled, ast);
  }
  const data = execute(ast.parsed, root);
  if (compiled.selects.length === 1) {
    const s = compiled.selects[0], list = data[s.alias] ?? [];
    return s.aggregate ? aggregateRows(list, s.aggregate) : s.projection ? projectRows(list, s.projection) : list;
  }
  return compiled.selects.flatMap(s => s.aggregate ? aggregateRows(data[s.alias] ?? [], s.aggregate)
    : s.projection ? projectRows(data[s.alias] ?? [], s.projection) : data[s.alias] ?? []);
}

const casePredicates = new WeakMap();

function evaluate(expr, row, budget) {
  if (expr.kind === "field") return row[expr.name] ?? null;
  if (expr.kind === "literal") return expr.value;
  if (expr.kind === "case") {
    let match = casePredicates.get(expr);
    if (!match) {
      match = compilePredicate(expr.condition);
      casePredicates.set(expr, match);
    }
    return evaluate(match(row, budget) ? expr.yes : expr.no, row, budget);
  }
  const left = evaluate(expr.left, row, budget), right = evaluate(expr.right, row, budget);
  if (left == null || right == null) return null;
  if (typeof left !== "number" || !Number.isFinite(left) || typeof right !== "number" || !Number.isFinite(right))
    throw new TypeError(`${expr.op} requires finite numeric operands`);
  if (expr.op === "/" && right === 0) throw new RangeError("division by zero");
  const value = expr.op === "+" ? left + right : expr.op === "-" ? left - right : expr.op === "*" ? left * right : left / right;
  if (!Number.isFinite(value)) throw new RangeError(`${expr.op} produced a non-finite result`);
  return value;
}

function projectRows(input, plan) {
  if (input.length > MAX_LIMIT) throw new Error(`projection input exceeds ${MAX_LIMIT} rows`);
  const budget = { remaining: MAX_LIKE_STEPS };
  const cols = plan.columns;
  const result = new Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const row = input[i], out = {};
    for (let j = 0; j < cols.length; j++) {
      const column = cols[j];
      out[column.as] = column.expression ? evaluate(column.expression, row, budget) : row[column.name] ?? null;
    }
    result[i] = out;
  }
  return table(result, { order_by: [...(plan.order ?? []), { id: "asc" }], limit: plan.limit });
}

function bucketValue(column, row) {
  const value = row[column.name] ?? null;
  if (column.bucket === undefined || value === null) return value;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`TIME_BUCKET(${column.name}) requires a finite number`);
  const bucket = Math.floor(value / column.bucket) * column.bucket;
  if (!Number.isFinite(bucket)) throw new RangeError(`TIME_BUCKET(${column.name}) produced a non-finite result`);
  return bucket;
}

function aggregateRows(input, plan) {
  if (input.length > MAX_LIMIT) throw new Error(`aggregate input exceeds ${MAX_LIMIT} rows`);
  const budget = { remaining: MAX_LIKE_STEPS };
  const groupCols = plan.groups.map(name =>
    plan.columns.find(c => !c.aggregate && (c.bucket === undefined ? c.name : c.as) === name));
  const groupCount = groupCols.length;
  const groupList = [];
  if (groupCount === 0) {
    groupList.push({ values: [], rows: input });
  } else if (groupCount === 1) {
    const col0 = groupCols[0], byKey = new Map();
    for (let i = 0; i < input.length; i++) {
      const row = input[i], key = bucketValue(col0, row);
      let group = byKey.get(key);
      if (!group) {
        group = { values: [key], rows: [] };
        byKey.set(key, group);
        groupList.push(group);
      }
      group.rows.push(row);
    }
  } else {
    const rootMap = new Map();
    for (let i = 0; i < input.length; i++) {
      const row = input[i], values = new Array(groupCount);
      let node = rootMap;
      for (let g = 0; g < groupCount - 1; g++) {
        const key = bucketValue(groupCols[g], row);
        values[g] = key;
        let next = node.get(key);
        if (!next) { next = new Map(); node.set(key, next); }
        node = next;
      }
      const lastKey = bucketValue(groupCols[groupCount - 1], row);
      values[groupCount - 1] = lastKey;
      let group = node.get(lastKey);
      if (!group) {
        group = { values, rows: [] };
        node.set(lastKey, group);
        groupList.push(group);
      }
      group.rows.push(row);
    }
  }

  const colMeta = plan.columns.map(column => ({
    column,
    groupIndex: column.aggregate ? -1 : plan.groups.indexOf(column.bucket === undefined ? column.name : column.as),
  }));
  const result = new Array(groupList.length);
  for (let gi = 0; gi < groupList.length; gi++) {
    const group = groupList[gi], groupRows = group.rows, out = {};
    for (let ci = 0; ci < colMeta.length; ci++) {
      const { column, groupIndex } = colMeta[ci];
      if (!column.aggregate) {
        out[column.as] = group.values[groupIndex];
        continue;
      }
      if (column.aggregate === "COUNT" && column.name === "*") {
        out[column.as] = groupRows.length;
        continue;
      }
      let count = 0, total = 0, min = Infinity, max = -Infinity;
      const agg = column.aggregate, expr = column.expression, field = column.name;
      for (let ri = 0; ri < groupRows.length; ri++) {
        const value = expr ? evaluate(expr, groupRows[ri], budget) : groupRows[ri][field];
        if (value == null) continue;
        count++;
        if (agg === "COUNT") continue;
        if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${agg}(${field}) requires finite numbers`);
        if (agg === "SUM" || agg === "AVG") total += value;
        else if (agg === "MIN") { if (value < min) min = value; }
        else if (value > max) max = value;
      }
      if (agg === "COUNT") { out[column.as] = count; continue; }
      if (!count) { out[column.as] = null; continue; }
      const value = agg === "SUM" ? total : agg === "AVG" ? total / count : agg === "MIN" ? min : max;
      if (!Number.isFinite(value)) throw new RangeError(`${agg}(${field}) produced a non-finite result`);
      out[column.as] = value;
    }
    result[gi] = out;
  }
  const groupOrder = groupCols.map(column => ({ [column.as]: "asc" }));
  return table(result, { order_by: [...(plan.order ?? []), ...groupOrder], limit: plan.limit });
}

export { compile, table, rows };
