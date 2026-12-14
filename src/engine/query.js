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
 * @param {{ tables?: string[], parameters?: Record<string, string | number | boolean | null> }} [options]
 */
function compile(source, { tables, parameters = {} } = {}) {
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
function folded(char) {
  const upper = char.toUpperCase();
  return upper.length !== 1 || char.charCodeAt(0) >= 128 && upper.charCodeAt(0) < 128 ? char : upper;
}
function like(text, pattern, budget) {
  let at = 0, index = 0, wildcard = -1, restart = 0;
  while (at < text.length) {
    if (--budget.remaining < 0) throw new RangeError(`LIKE evaluation exceeds ${MAX_LIKE_STEPS} steps`);
    if (index < pattern.length && (pattern[index] === "_" ||
        pattern[index] !== "%" && folded(pattern[index]) === folded(text[at]))) {
      at++; index++;
    } else if (pattern[index] === "%") {
      while (pattern[index] === "%") index++;
      if (index === pattern.length) return true;
      wildcard = index - 1; restart = at;
    }
    else if (wildcard >= 0) { index = wildcard + 1; at = ++restart; }
    else return false;
  }
  while (pattern[index] === "%") index++;
  return index === pattern.length;
}
const ordered = (a, b) => (typeof a === "number" && typeof b === "number") || (typeof a === "string" && typeof b === "string");

/** Whether item passes a Hasura-style where condition. */
function test(item, where, budget) {
  for (const [k, cond] of Object.entries(where)) {
    if (k === "_and" ? !cond.every(c => test(item, c, budget)) : k === "_or" ? !cond.some(c => test(item, c, budget)) : k === "_not" ? test(item, cond, budget) : false) return false;
    if (k.startsWith("_")) continue;
    const v = item?.[k] ?? null;
    for (const [op, want] of Object.entries(cond)) {
      if (!op.startsWith("_")) { if (!isObject(v) || !test(v, { [op]: want }, budget)) return false; continue; }
      const pass = op === "_eq" ? v === want : op === "_neq" ? v !== want
        : op === "_in" ? want.includes(v) : op === "_nin" ? !want.includes(v)
        : op === "_is_null" ? (v === null) === want
        : op === "_like" ? typeof v === "string" && like(v, want, budget) : op === "_nlike" ? typeof v === "string" && !like(v, want, budget)
        : ordered(v, want) && (op === "_lt" ? v < want : op === "_lte" ? v <= want : op === "_gt" ? v > want : op === "_gte" ? v >= want : false);
      if (!pass) return false;
    }
  }
  return true;
}

/**
 * Applies a root field's where, order_by and limit arguments to a table's rows.
 * @param {any[]} rows
 * @param {{ where?: any, order_by?: any[], limit?: number }} [args]
 */
function table(rows, { where, order_by: order, limit } = {}) {
  const budget = { remaining: MAX_LIKE_STEPS };
  let out = where ? rows.filter(r => test(r, where, budget)) : rows.slice();
  if (order?.length) {
    const keys = order.map(o => { const path = []; let x = o; while (isObject(x)) { const [k, v] = Object.entries(x)[0]; path.push(k); x = v; } return { path, dir: x === "desc" ? -1 : 1 }; });
    const at = (r, path) => path.reduce((v, k) => v?.[k], r) ?? null;
    out.sort((a, b) => {
      for (const { path, dir } of keys) {
        const x = at(a, path), y = at(b, path);
        if (x === y) continue;
        if (x === null) return 1;
        if (y === null) return -1;
        const left = String(x), right = String(y);
        const comparison = ordered(x, y) ? (x < y ? -1 : 1)
          : left !== right ? (left < right ? -1 : 1) : typeof x === typeof y ? 0 : typeof x < typeof y ? -1 : 1;
        return comparison * dir;
      }
      return 0;
    });
  }
  return limit == null ? out : out.slice(0, limit);
}

/** Runs a compiled query's ghql over a database root and returns the rows of all its selects. */
function rows(compiled, root) {
  const data = execute(parse(compiled.ghql), root);
  return compiled.selects.flatMap(s => s.aggregate ? aggregateRows(data[s.alias] ?? [], s.aggregate)
    : s.projection ? projectRows(data[s.alias] ?? [], s.projection) : data[s.alias] ?? []);
}

function evaluate(expr, row, budget) {
  if (expr.kind === "field") return row[expr.name] ?? null;
  if (expr.kind === "literal") return expr.value;
  if (expr.kind === "case") return evaluate(test(row, expr.condition, budget) ? expr.yes : expr.no, row, budget);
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
  const result = input.map(row => Object.fromEntries(plan.columns.map(column =>
    [column.as, column.expression ? evaluate(column.expression, row, budget) : row[column.name] ?? null])));
  return table(result, { order_by: [...(plan.order ?? []), { id: "asc" }], limit: plan.limit });
}

function aggregateRows(input, plan) {
  if (input.length > MAX_LIMIT) throw new Error(`aggregate input exceeds ${MAX_LIMIT} rows`);
  const budget = { remaining: MAX_LIKE_STEPS };
  const groups = new Map();
  for (const row of input) {
    const values = plan.groups.map(name => {
      const column = plan.columns.find(c => !c.aggregate && (c.bucket === undefined ? c.name : c.as) === name);
      const value = row[column.name] ?? null;
      if (column.bucket === undefined || value === null) return value;
      if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`TIME_BUCKET(${column.name}) requires a finite number`);
      const bucket = Math.floor(value / column.bucket) * column.bucket;
      if (!Number.isFinite(bucket)) throw new RangeError(`TIME_BUCKET(${column.name}) produced a non-finite result`);
      return bucket;
    });
    const key = JSON.stringify(values);
    if (!groups.has(key)) groups.set(key, { values, rows: [] });
    groups.get(key).rows.push(row);
  }
  if (!plan.groups.length && !groups.size) groups.set("[]", { values: [], rows: [] });
  const result = [...groups.values()].map(group => Object.fromEntries(plan.columns.map(column => {
    if (!column.aggregate) return [column.as, group.values[plan.groups.indexOf(column.bucket === undefined ? column.name : column.as)]];
    const values = column.name === "*" ? group.rows : group.rows
      .map(row => column.expression ? evaluate(column.expression, row, budget) : row[column.name])
      .filter(value => value != null);
    if (column.aggregate === "COUNT") return [column.as, values.length];
    if (!values.length) return [column.as, null];
    if (values.some(value => typeof value !== "number" || !Number.isFinite(value))) throw new TypeError(`${column.aggregate}(${column.name}) requires finite numbers`);
    const total = column.aggregate === "SUM" || column.aggregate === "AVG" ? values.reduce((a, b) => a + b, 0) : null;
    const value = column.aggregate === "SUM" ? total : column.aggregate === "AVG" ? total / values.length
      : column.aggregate === "MIN" ? Math.min(...values) : Math.max(...values);
    if (!Number.isFinite(value)) throw new RangeError(`${column.aggregate}(${column.name}) produced a non-finite result`);
    return [column.as, value];
  })));
  const groupOrder = plan.groups.map(name => ({ [plan.columns.find(column => !column.aggregate && (column.bucket === undefined ? column.name : column.as) === name).as]: "asc" }));
  return table(result, { order_by: [...(plan.order ?? []), ...groupOrder], limit: plan.limit });
}

export { compile, table, rows };
