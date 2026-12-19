import { ACTION_TARGETS, acceptsTarget, CHAT_DEFAULT, CHAT_TEMPLATES, FOCUS_ACTIONS, FOCUS_TESTS, FOCUS_WORK, isMeeting, meetingDefaults,
  REPAIR_CONDITIONS, REPAIR_POLICIES, STRATEGIES } from "./manifest.js";
import { distributionId, filtersFor, modelOf, rename, sourcesFor, specs } from "./language.js";
import { lane, renderTile, tileButton, tileTips } from "./render.js";
import { OFFER, OFFER_INPUTS } from "./townbyte.js";

function replaceOffer(rule, next) {
  if (JSON.stringify(rule.model) === JSON.stringify(modelOf({ action: rule.action }))) delete rule.model;
  rule.action.id = next;
  delete rule.fit;
  delete rule.action.meeting;
  delete rule.action.template;
  delete rule.action.policy;
  delete rule.action.artifact;
  if (next !== "review" && next !== "repair") delete rule.repair;
  if (!FOCUS_WORK.includes(next)) delete rule.action.focus;
  if (next !== "assign") delete rule.action.assignment;
  if (!["code", "delegate"].includes(next)) {
    delete rule.action.strategy;
    delete rule.action.reviewRoute;
    delete rule.action.draft;
    delete rule.action.development;
  }
  if (next === "chat") rule.action.template = CHAT_DEFAULT;
  if (isMeeting(next)) rule.action.meeting = meetingDefaults(next);
  if (!rule.model) return;
  if (next === "investigate") rule.model.outcome = modelOf({ action: rule.action }).outcome;
  else delete rule.model.outcome;
}

/** Structural edits rebuild the typed slots. Scalar edits keep the current input and caret. */
export function authorTiles(h, graph, change, report) {
  const { nodes, byId } = graph;
  const queries = nodes.filter(n => n.row.query), metrics = nodes.filter(n => n.row.metric);
  const queryIds = kind => queries.filter(n => n.kind === kind).map(n => n.row.id);
  const offers = kind => Object.keys(ACTION_TARGETS).filter(id => acceptsTarget(id, kind));
  const tile = (id, ...children) => renderTile(h, id, ...children);
  const line = (...children) => lane(h, ...children);
  const button = (label, text, onclick, disabled = false) => h("button", {
    type: "button", title: label, "aria-label": label, onclick, disabled, "data-structure": "",
  }, text);
  function menu(label, values, value, update, title = s => s) {
    const select = h("select", { "aria-label": label, "data-structure": "" },
      values.map(v => h("option", { value: v }, title(v))));
    select.value = value;
    select.onchange = () => {
      if (!select.selectedOptions.length || select.selectedOptions[0].disabled || select.value === value) return;
      const focus = update(select.value);
      change(focus ?? label);
    };
    return select;
  }
  function add(label, values, update, title = s => s) {
    const select = menu(label, ["", ...values], "", update, v => v ? title(v) : `+ ${label}`);
    return tile(`add${label}`, select);
  }
  function number(label, value, { min, max }, update) {
    const input = h("input", { type: "number", "aria-label": label, value, min, max, step: 1, required: true });
    input.oninput = () => {
      update(input.valueAsNumber);
      input.setAttribute("aria-invalid", String(!input.validity.valid));
      change();
    };
    return input;
  }
  function queryCard(card, node) {
    const { id, query } = node.row;
    const consumer = node.uses === 1 && nodes.find(n => n.row.rule?.action.targets === id)?.row.rule;
    const paired = consumer && !consumer.action.strategy && !consumer.action.policy && !consumer.repair &&
      !query.checks && !query.authorKind && query.state !== "draft";
    const choices = sourcesFor(graph, node);
    const roots = paired && Object.keys(query).every(key => key === "kind" || key === "from") ?
      ["issue", "pull", "hall"] : paired ? ["issue", "pull"] : choices.roots;
    const defaultOffer = kind => kind === "issue" ? "code" : kind === "hall" ? "createIssue" : "review";
    const sources = choices.queries.map(n => `@${n.row.id}`);
    const source = menu(`${id} source`, [...roots, ...sources], query.kind ?? `@${query.from}`, value => {
      delete query.kind;
      delete query.from;
      if (value.startsWith("@")) query.from = value.slice(1);
      else {
        query.kind = value;
        if (paired && node.kind !== value) replaceOffer(consumer, defaultOffer(value));
      }
    }, value => value.startsWith("@") ? value : specs.get(value).label +
      (paired && value !== node.kind ? ` + offer ${defaultOffer(value)}` : ""));
    const filters = Object.keys(query).filter(key => key !== "kind" && key !== "from");
    const row = line(tile(query.kind ?? "from", source));
    filters.forEach((key, i) => {
      const { label, parameters: p } = specs.get(key);
      const title = `${id} ${label}`;
      const update = v => { query[key] = v; };
      const chip = tile(key);
      if (key === "state" && node.kind === "issue") chip.append("open");
      else if (p.values?.length > 1) chip.append(menu(title, p.values, query[key], update));
      if (p.min != null) chip.append(line(number(title, query[key], p, update), p.unit));
      const tools = h("span", { class: "ccity-tile-tools" });
      if (i) tools.append(button(`Move ${title} earlier`, "\u2190", () => {
        [filters[i - 1], filters[i]] = [key, filters[i - 1]];
        node.row.query = Object.fromEntries([query.kind ? "kind" : "from", ...filters].map(k => [k, query[k]]));
        change(`${id} source`);
      }));
      tools.append(button(`Remove ${title}`, "\u00d7", () => { delete query[key]; change(`${id} filter`); }));
      chip.append(tools);
      row.append(chip);
    });
    card.append(row);
    const available = filtersFor(node);
    if (!available.length) return;
    const palette = h("div", { class: "ccity-wf-row", role: "group", "aria-label": `${id} filters`, hidden: true });
    const slot = tileButton(h, "filter", { "aria-label": `${id} filter`, "aria-expanded": "false" });
    slot.onclick = () => {
      palette.hidden = !palette.hidden;
      slot.setAttribute("aria-expanded", String(!palette.hidden));
      if (!palette.hidden) palette.firstElementChild.focus();
    };
    row.append(slot);
    for (const { id: key, parameters: p, label } of available) {
      palette.append(tileButton(h, key, { "aria-label": `Add ${id} ${label}`, onclick() {
        query[key] = p.values?.[0] ?? p.min;
        change(key === "state" ? `${id} source` : `${id} ${label}`);
      } }));
    }
    card.append(palette);
  }

  function distribution(id, rule, model, key) {
    const rows = model[key], type = distributionId(key), unit = key.slice(type.length);
    const { label, parameters: p } = specs.get(type), name = `${id} ${label}`;
    const value = unit ? p.value[unit] : p.value;
    const heading = line(tile(type));
    const units = unit && menu(`${name} units`, Object.keys(p.value), unit, next => {
      rule.model = model;
      model[type + next] = rows;
      delete model[key];
    });
    function refreshUnits() {
      if (!units) return;
      for (const option of units.options) option.disabled = rows.some(([x]) => x > p.value[option.value].max);
    }
    refreshUnits();
    if (units) heading.append(units);
    const box = h("div", { class: "ccity-program", role: "group", "aria-label": name }, heading);
    const available = value.values?.filter(v => !rows.some(([x]) => x === v));
    rows.forEach((pair, i) => {
      const prefix = `${name} ${i + 1}`, set = v => { rule.model = model; pair[0] = v; refreshUnits(); };
      const field = available ? menu(`${prefix} value`, [pair[0], ...available], pair[0], set) :
        number(`${prefix} value`, pair[0], value, set);
      box.append(line(field, "at", number(`${prefix} weight`, pair[1], p.weight, v => { rule.model = model; pair[1] = v; }), "%",
        button(`Move ${prefix} earlier`, "\u2191", () => {
          rule.model = model;
          rows.splice(i - 1, 0, ...rows.splice(i, 1));
          change(`${name} ${i} value`);
        }, !i),
        button(`Remove ${prefix}`, "\u00d7", () => {
          rule.model = model;
          const [, weight] = rows.splice(i, 1)[0];
          rows[0][1] += weight;
          change(`${name} 1 value`);
        }, rows.length === p.choices[0])));
    });
    if (rows.length < p.choices[1] && (!available || available.length)) {
      heading.append(button(`Add ${name} choice`, "+ Choice", () => {
        rule.model = model;
        let next = available?.[0] ?? value.min;
        while (rows.some(([x]) => x === next)) next++;
        const largest = rows.reduce((a, b) => a[1] >= b[1] ? a : b);
        const weight = Math.floor(largest[1] / 2);
        largest[1] -= weight;
        rows.push([next, weight]);
        change(`${name} ${rows.length} value`);
      }));
    }
    return box;
  }

  function repairConditions(card, id, rule) {
    const conditions = rule.repair ?? {};
    const addLabel = `${id} add repair condition`;
    for (const [key, value] of Object.entries(conditions)) {
      const spec = REPAIR_CONDITIONS[key], label = specs.get(key).label, title = `${id} ${label}`;
      const field = spec.op === "is" ?
        menu(title, ["true", "false"], String(value), v => { conditions[key] = v === "true"; }, v => v === "true" ? "Yes" : "No") :
        number(title, value, spec, v => { conditions[key] = v; });
      card.append(line(tile(key), label, field, spec.unit ?? "", button(`Remove ${title}`, "\u00d7", () => {
        delete conditions[key];
        if (!Object.keys(conditions).length) delete rule.repair;
        change(addLabel);
      })));
    }
    const choices = Object.keys(REPAIR_CONDITIONS).filter(key => !(key in conditions));
    if (choices.length) card.append(line(menu(addLabel, ["", ...choices], "", key => {
      const { op, min, max } = REPAIR_CONDITIONS[key];
      conditions[key] = op === "is" ? true : op === "min" ? min : max;
      rule.repair = conditions;
      return `${id} ${specs.get(key).label}`;
    }, key => key ? specs.get(key).label : "+ Repair condition")));
  }

  function ruleCard(card, { row: { id, rule }, kind }) {
    const { action, when } = rule;
    if (metrics.length) {
      const condition = menu(`${id} condition`, ["", ...metrics.map(n => n.row.id)], when?.metric ?? "", metric => {
        if (metric) rule.when = { metric, abovePercent: when?.abovePercent ?? 25 };
        else delete rule.when;
      }, metric => metric ? `@${metric}` : "No condition");
      card.append(line(h("strong", {}, "When"), tile("metric", condition), when ? tile("abovePercent",
        line(number(`${id} threshold (%)`, when.abovePercent, specs.get("abovePercent").parameters, v => { when.abovePercent = v; }), "%")) : null));
    }
    const target = menu(`${id} targets`, queryIds(kind), action.targets, v => { action.targets = v; }, v => `@${v}`);
    const select = menu(`${id} offer`, offers(kind), action.id, next => replaceOffer(rule, next));
    const params = line(h("strong", {}, isMeeting(action.id) ? "Schedule" : "Offer"), tile(action.id, select), "on", tile("from", target));
    if (!isMeeting(action.id)) params.append(
      tile("score", number(`${id} priority`, rule.priority, specs.get("score").parameters, v => { rule.priority = v; })),
      tile("cooldownMinutes", line(number(`${id} cooldown (min)`, rule.cooldownMinutes, specs.get("cooldownMinutes").parameters,
        v => { rule.cooldownMinutes = v; }), "min")));
    if (["code", "delegate"].includes(action.id)) {
      params.append(tile("development", menu(`${id} development order`, specs.get("development").parameters.values,
        action.development ?? "code-first", v => { action.development = v; })));
      params.append(tile(action.strategy ?? "standard", menu(`${id} strategy`, ["", ...STRATEGIES], action.strategy ?? "", v => {
        if (v) action.strategy = v;
        else delete action.strategy;
      }, v => v ? specs.get(v).label : "Inherit strategy")));
      const routes = specs.get("reviewRoute").parameters.values;
      params.append(tile("reviewRoute", menu(`${id} review route`, ["", ...routes], action.reviewRoute ?? "", v => {
        if (v) action.reviewRoute = v;
        else delete action.reviewRoute;
      }, v => v || "Inherit review route")));
      params.append(tile("draft",
      menu(`${id} PR state`, ["open", "draft"], action.draft ? "draft" : "open", v => {
        delete rule.fit;
        if (v === "draft") action.draft = true;
        else delete action.draft;
      }, v => v === "draft" ? "Draft PR" : "Open PR")));
    }
    card.append(params);
    const source = h("textarea", { class: "ccity-wf-prompt", rows: 5, spellcheck: false, autocapitalize: "off",
      "aria-label": `${id} TownByte` });
    source.value = rule.townbyte ?? OFFER;
    source.oninput = () => { rule.townbyte = source.value; change(); };
    card.append(h("details", { "data-model": `townbyte:${id}` }, h("summary", {}, "TownByte trigger"),
      h("p", {}, "Runs once per matching target. Set offer to 0 or 1 and priority to -100 through 100. Console commands are unavailable."),
      source, h("p", {}, "Read-only inputs: ", h("code", {}, OFFER_INPUTS.join(", ")))));
    if (action.id === "repair") {
      const policy = action.policy ?? "adaptive";
      card.append(line(h("strong", {}, "Repair policy"), tile(policy, menu(`${id} repair policy`, REPAIR_POLICIES, policy,
        v => { action.policy = v; }, v => specs.get(v).label))), h("p", {}, specs.get(policy).help));
      card.append(line("Repair", tile("artifact", menu(`${id} repair artifact`, specs.get("artifact").parameters.values,
        action.artifact ?? "code", v => { action.artifact = v; }))));
    }
    if (action.id === "repair" || action.id === "review") repairConditions(card, id, rule);
    if (action.id === "assign") card.append(line("Prefer", menu(`${id} assignment`, ["load", "available"],
      action.assignment ?? "load", v => { action.assignment = v; }, v => v === "load" ? "Least assigned" : "Interruptible developers")));
    if (FOCUS_WORK.includes(action.id)) {
      const rows = action.focus ?? [];
      card.append(h("div", { class: "ccity-program" }, h("strong", {}, "Focus policy"),
        rows.map((row, i) => line("If",
          tile("focusTest", menu(`${id} focus condition ${i + 1}`, FOCUS_TESTS, row.when, v => { row.when = v; })),
          tile("focusAction", menu(`${id} focus decision ${i + 1}`, FOCUS_ACTIONS, row.do, v => { row.do = v; })),
          button(`Remove ${id} focus decision ${i + 1}`, "Remove", () => { rows.splice(i, 1); change("focus"); }))),
        button(`Add ${id} focus decision`, "+ Focus decision", () => {
          action.focus = [...rows, { when: "always", do: "accept" }];
          change(`${id} focus condition ${rows.length + 1}`);
        }, rows.length >= 12)));
    }
    if (action.id === "chat") card.append(line(h("label", {}, "Message template",
      menu(`${id} template`, Object.keys(CHAT_TEMPLATES), action.template, v => { action.template = v; }, v => CHAT_TEMPLATES[v]))));
    if (isMeeting(action.id)) {
      const m = action.meeting;
      card.append(line(
        h("label", {}, "Start (minute of day)", number(`${id} meeting start`, m.start, { min: 540, max: 1019 }, v => { m.start = v; })),
        h("label", {}, "Duration (min)", number(`${id} meeting minutes`, m.minutes, { min: action.id === "standup" ? 30 : 1, max: 480 }, v => {
          m.minutes = v;
          if (rule.fit) delete rule.fit.starts;
        })),
        h("label", {}, "Attendance", menu(`${id} meeting attendance`, action.id === "standup" ? ["mandatory"] : ["mandatory", "optional"],
          m.mandatory !== false ? "mandatory" : "optional", v => { m.mandatory = v === "mandatory"; })),
        h("label", {}, "Knowledge sharing (%)", number(`${id} meeting sharing (%)`, m.sharingPercent ?? 80,
          { min: 0, max: 100 }, v => { m.sharingPercent = v; }))));
      card.append(h("p", {}, action.id === "standup" ?
        "Mandatory, at least 30 minutes. Knowledge-sharing chance is divided by the reporting resident's team size. Zero shares no knowledge." :
        "Mandatory meetings interrupt work even with no knowledge value. Optional meetings admit only idle residents."));
      return;
    }
    const model = structuredClone(modelOf(rule));
    const advanced = h("details", { "data-model": id }, h("summary", {}, "Statistical model"),
      h("p", {}, "Each distribution must total 100%. Changing units keeps the numbers."),
      Object.keys(model).filter(k => k !== "version").map(k => distribution(id, rule, model, k)));
    card.append(advanced);
  }

  const panel = () => h("div", { class: "ccity-program" });
  const panels = { Query: panel(), Metric: panel(), Rule: panel() };
  if (!metrics.length) panels.Metric.append(h("p", {}, "A metric compares two query counts. Use it to set a rule condition."));
  nodes.forEach((node, i) => {
    const { id, query, metric } = node.row;
    const title = `${id} identifier`;
    const field = h("input", { type: "text", value: id, "aria-label": title, spellcheck: false,
      required: true, pattern: "[a-zA-Z][a-zA-Z0-9_.\\-]{0,63}", "data-structure": "" });
    field.onchange = () => {
      try {
        if (!field.validity.valid) throw new Error("Use a letter followed by up to 63 letters, digits, dots, underscores or hyphens.");
        rename(graph, node, field.value);
      } catch (error) { field.value = id; report(error.message); return; }
      change(`${field.value} identifier`);
    };
    // Swap only the visible rows, leaving interleaved declarations in their original slots.
    const sameType = n => n.type === node.type;
    const previous = nodes.slice(0, i).findLast(sameType);
    const next = nodes.slice(i + 1).find(sameType);
    const move = other => {
      const j = nodes.indexOf(other);
      [nodes[i], nodes[j]] = [other, node];
      change(title);
    };
    const locked = node.uses > 0 || node.row.rule && !previous && !next;
    const card = h("div", { class: "ccity-tile-card", "data-row": id },
      line(field, button(`Move ${id} up`, "\u2191", () => move(previous), !previous),
        button(`Move ${id} down`, "\u2193", () => move(next), !next),
        button(`Remove ${id}`, "\u00d7", () => {
          nodes.splice(i, 1);
          const neighbor = next ?? previous;
          change(neighbor ? `${neighbor.row.id} identifier` : node.type);
        }, !!locked)));
    if (query) queryCard(card, node);
    else if (metric) {
      const pair = metric.ratioOfCounts;
      const operand = i => menu(`${id} ${i ? "denominator" : "numerator"}`, queryIds(node.kind), pair[i],
        v => { pair[i] = v; }, v => `@${v}`);
      card.append(line(tile("from", operand(0)), "/", tile("from", operand(1)), "\u2192", tile("ratioOfCounts")));
    } else ruleCard(card, node);
    panels[node.type].append(card);
  });
  if (nodes.length < 32) {
    const append = (type, body) => {
      let id = type;
      for (let i = 2; byId.has(id); i++) id = `${type}${i}`;
      nodes.push({ row: { id, point: `simulation.${type === "query" ? "queries" : type + "s"}`, [type]: body } });
      return `${id} identifier`;
    };
    panels.Query.append(line(add("Query", ["issue", "pull", "hall", ...queries.map(n => `@${n.row.id}`)], v =>
      append("query", v.startsWith("@") ? { from: v.slice(1) } : { kind: v }), v => v.startsWith("@") ? v : specs.get(v).label)));
    panels.Metric.append(line(add("Metric", queries.map(n => n.row.id), v =>
      append("metric", { ratioOfCounts: [v, v] }), v => `Count @${v} / ...`)));
    panels.Rule.append(line(add("Rule", queries.map(n => n.row.id), targets => append("rule", {
      action: { id: byId.get(targets).kind === "issue" ? "code" : byId.get(targets).kind === "hall" ? "createIssue" : "review", targets },
      priority: 0, cooldownMinutes: 0,
    }), v => `Offer on @${v}`)));
  }
  for (const panel of Object.values(panels)) tileTips(h, panel);
  return panels;
}
