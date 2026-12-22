import campaign from "../levels.contributes.json" with { type: "json" };
import { createEditor } from "../editor.js";
import { craftItem, craftSlot } from "../ui/craft.js";
import { BUTTONS, tokenize } from "./parser.js";
import { PALETTE } from "./display.js";
import { createSimulator } from "./simulator.js";
import { changeWhen } from "./tiles.js";

/** @type {Record<string, [string, string, string[], string[]]>} */
const ACTIONS = {
  set: ["Set", "pencil", ["Name", "Value"], ["x", "76"]],
  change: ["Change", "plus", ["Name", "By"], ["x", "1"]],
  clear: ["Clear", "browser", ["Color"], ["15"]],
  rect: ["Rect", "container", ["X", "Y", "Width", "Height", "Color"], ["76", "56", "8", "8", "7"]],
  number: ["Draw #", "tag", ["Value", "X", "Y", "Color"], ["0", "4", "4", "1"]],
};
const WHEN = new Map([["always", ""], ["test", "x > 0"]]);
for (const query of ["held", "pressed"]) for (const key of BUTTONS) WHEN.set(`${query}-${key}`, `${query}(${key})`);

function command(kind, args) {
  const [name, value] = args;
  if (kind === "set" || kind === "change") {
    if (!/^[A-Za-z_]\w*$/.test(name)) throw new Error("Use a variable name such as x or score.");
    if (kind === "change") {
      const { tokens } = tokenize(value);
      if (tokens.length === 2 && tokens[0].text === "-" && (tokens[1].kind === "number" || BUTTONS.includes(tokens[1].text)))
        return `${name} = ${name} - ${tokens[1].text}`;
      return `${name} = ${name} + ${tokens.length === 1 ? value : `(${value})`}`;
    }
    return `${name} = ${value}`;
  }
  return `${kind}(${args.join(", ")})`;
}

function swatch(h, value) {
  const rgb = PALETTE.slice(value * 4, value * 4 + 3).join(",");
  return h("i", { "aria-hidden": "true", style: { backgroundColor: Number(value) ? `rgb(${rgb})` : "transparent" } });
}

// A recipe is one rule. Repeated actions in a program are separate crafts, not duplicate inventory keys.
export function gameProfile({ h, octicon }, craft) {
  const triggers = Object.fromEntries([...WHEN].map(([id, test]) => {
    const [query, key] = id.split("-");
    return [id, [key ? `${query === "held" ? "Hold" : "Press"} ${key}` : test ? "Test" : "Always",
      key ? "arrow-right" : test ? "code" : "sync", "info"]];
  }));
  const actions = Object.fromEntries(Object.entries(ACTIONS).map(([key, [label, icon]]) => [key, [label, icon, "ok"]]));
  // Each value is a required ingredient of its action, not an interchangeable inventory block.
  const params = Object.fromEntries(Array.from({ length: 5 }, (_, i) =>
    [`arg${i}`, ["Value", "Pick up to change this value", { value: ["Value", "tag", "ok"] }, "tag"]]));
  const groups = { when: ["When", "Input or test", triggers, "zap"], do: ["Do", "Action", actions, "tools"], ...params };
  const tray = h("div", { class: "pb-values", hidden: true });
  const done = craftSlot(h, null, { "aria-label": "Done", onclick() {
    const key = editing;
    table.cancel();
    const apply = table.el.querySelector(".ccity-wf-result");
    (apply.disabled ? table.el.querySelector(`[data-block="${key}"]`) : apply)?.focus();
  } }, "Done");
  let when, condition, kind, args, editing, fresh, table, variables, groupRule;
  const fields = () => ACTIONS[kind]?.[2] ?? [];
  const indexOf = key => Number(key.slice("arg".length, key.indexOf(":")));
  const field = key => key === "when:test" ? "Test" : fields()[indexOf(key)];
  const value = key => key === "when:test" ? condition : args[indexOf(key)];
  function type(text, focusDone = true) {
    const previous = value(editing);
    const next = text === "Backspace" ? previous.slice(0, -1) : (fresh ? "" : previous) + text;
    if (editing === "when:test") condition = next;
    else args[indexOf(editing)] = next;
    fresh = false;
    table.refresh();
    if (focusDone) done.focus({ preventScroll: true });
  }
  function values(key) {
    editing = key;
    fresh = true;
    tray.hidden = !key;
    if (!key) return;
    const name = field(key), colors = name === "Color";
    const tokens = name === "Name" ? variables : [
      ...Array.from({ length: colors ? 16 : 10 }, (_, i) => String(i)), ...variables,
      ".", "+", "-", "*", "/", "%", "(", ")", ...(name === "Test" ? ["<", ">", "==", "!=", ">=", "<=", " and ", " or ",
        ...[...WHEN.values()].slice(2)] : []),
    ];
    tray.replaceChildren(h("h3", {}, `${name} · pick blocks or type`),
      h("div", { class: "ccity-wf-row" }, ...tokens.map(token => {
        const color = colors && /^\d+$/.test(token);
        const input = /^(held|pressed)\((\w+)\)$/.exec(token);
        return craftSlot(h, color ? swatch(h, token) : null, {
          "aria-label": color ? `Color ${token}` : token.trim(), "data-value": token, title: token,
          onclick(event) {
            if (color || name === "Name") fresh = true;
            const target = event.currentTarget;
            type(token, event.detail > 0);
            if (event.detail === 0) target.focus({ preventScroll: true });
          },
        }, h("small", {}, input ? `${input[1]} ${input[2]}` : token));
      }), craftSlot(h, craftItem(h, "chevron-left", "var(--_cc-fg)"), {
        "aria-label": "Backspace", onclick: event => type("Backspace", event.detail > 0),
      }), done));
  }
  return {
    kind: "promptbyte", home: "craft", groups,
    stations: [{ id: "craft", size: 9, cols: 3, groups: Object.keys(groups), one: ["when", "do"], need: Object.keys(groups),
      read: spec => spec.blocks, write: blocks => ({ blocks }) }],
    needNote: () => "Replace When or Do with another block. Lift a value to change it.",
    spec: () => ({ blocks: [`when:${when}`, ...(kind ? [`do:${kind}`] : []), ...args.map((_, i) => `arg${i}:value`)] }),
    set(_world, _id, { blocks }) {
      const next = blocks.find(k => k.startsWith("when:"))?.slice(5) ?? "always";
      const action = blocks.find(k => k.startsWith("do:"))?.slice(3);
      if (next !== when) { when = next; condition = WHEN.get(when); }
      if (action !== kind) { kind = action; args = [...(ACTIONS[kind]?.[3] ?? [])]; }
    },
    select(editor, row, names) {
      table = editor;
      variables = names;
      groupRule = !!row?.children;
      condition = row?.test?.text ?? "";
      when = [...WHEN].find(([, test]) => test === condition)?.[0] ?? "test";
      kind = row?.action?.kind;
      args = [...(row?.action?.args ?? [])];
      table.open("promptbyte");
    },
    keydown(event) {
      if (!editing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === " " && event.target !== done && event.target.closest("button")) return;
      if (event.key !== "Backspace" && !/^[\w .+*/%()!<>=-]$/.test(event.key)) return;
      event.preventDefault();
      type(event.key);
    },
    inInventory: key => !key.startsWith("arg") && !(groupRule && (key.startsWith("do:") || key === "when:always")),
    locked: () => false,
    icon(key) {
      const [group, id] = key.split(":");
      const [name, glyph] = groups[group][2][id];
      const arg = group.startsWith("arg"), direction = BUTTONS.indexOf(id.split("-")[1]);
      const label = arg ? field(key) : name;
      let graphic;
      if (arg) graphic = field(key) === "Color" && /^(?:\d|1[0-5])$/.test(value(key))
        ? swatch(h, value(key)) : h("b", {}, value(key) || "_");
      else if (direction >= 4) graphic = h("b", {}, BUTTONS[direction]);
      else {
        graphic = octicon(glyph, "currentColor");
        if (direction >= 0) graphic.style.rotate = `${[180, 0, -90, 90][direction]}deg`;
      }
      return h("span", { class: "pb-icon" }, craftItem(h, graphic, group === "when" ? "var(--_cc-info)" : "var(--_cc-ok)"),
        h("small", {}, direction >= 0 ? label.split(" ")[0] : label));
    },
    yaml: key => key.startsWith("arg") ? `${field(key)}: ${value(key)}` : key.startsWith("when:") ? "When" : "Do",
    lore: (_key, about) => about, meta: () => [], counts: () => ({}),
    sentence: () => [`When ${condition || "always"} → ${groupRule ? "group" : kind ? `${ACTIONS[kind][0]} ${args.join(", ")}` : "pick an action"}`],
    status: (_world, _id, held) => ({ held }),
    statusText: (_e, { held }, _readOnly) => held ? editing ? `${field(editing)}: ${value(editing)}` : "Place the block in the grid. Escape puts it back."
      : "Pick up or drag a block. Lift a value to change it. Apply rule updates the preview.",
    result: () => ({ content: h("span", { class: "pb-icon" }, craftItem(h, "check-circle", "var(--_cc-ok)"),
      h("small", {}, "Apply rule")), title: "Apply rule", aria: "Apply rule", disabled: !kind && !groupRule }),
    dispatch(_world, _entity, held) {
      try {
        if (held && held !== editing) throw new Error("Place the held block before crafting.");
        if (args.some(arg => !arg.trim()) || when !== "always" && !condition.trim()) throw new Error("Fill every value before crafting.");
        craft(condition, groupRule ? null : command(kind, args));
        return { ok: true, note: "" };
      } catch (err) { return { ok: false, note: err.message }; }
    },
    panels: () => ({ settings: [], extras: { craft: [tray] }, fill(_spec, { held }) {
      const key = held?.startsWith("arg") || held === "when:test" && when === "test" ? held : null;
      if (key !== editing) values(key);
    } }),
  };
}

export function openPromptByte(env, host, original, draft, { remember, propose, onClose }) {
  const { h, octicon } = env;
  const icon = name => octicon(name, "currentColor");
  const tool = (label, glyph, onclick) => craftSlot(h, craftItem(h, glyph, "var(--_cc-fg)"),
    { title: label, "aria-label": label, onclick });
  const program = h("section", { class: "ccity-program pb-program" }), error = h("div", { role: "alert" });
  const source = h("pre", { tabIndex: 0 }), history = [];
  const base = original ?? campaign.sources.blank.join("\n");
  let game, selected, index = -1, pending, pull;
  const undo = tool("Undo", "chevron-left", () => load(history[index - 1], index - 1));
  const redo = tool("Redo", "chevron-left", () => load(history[index + 1], index + 1));
  redo.firstChild.style.rotate = "180deg";
  const file = h("input", { type: "file", accept: ".tb", hidden: true, async onchange() {
    const selected = file.files[0];
    if (!selected) return;
    file.value = "";
    try {
      if (selected.size > 16000) throw new Error("Choose a main.tb file of at most 4,000 characters.");
      load(await selected.text());
    } catch (err) { error.textContent = err.message; }
  } });
  const download = tool("Download main.tb", "repo-push", () => {
    const href = URL.createObjectURL(new Blob([game.source], { type: "text/plain" }));
    h("a", { href, download: "main.tb" }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  });
  const proposal = propose && h("button", {
    type: "button", class: "ccity-context-action", "data-control": "promptbyte.propose", disabled: true,
    onclick() {
      if (pending) return;
      try {
        pull = propose(game.source);
        dialog.close();
      } catch (err) { failure(err.message); }
    },
  }, icon("git-pull-request"), "Open pull request");
  const tools = h("div", { class: "ccity-program pb-tools" },
    original != null && tool("Original game", "git-branch", () => load(original)) || null,
    undo, redo, tool("Open .tb", "file-code", () => file.click()), file, download, proposal);
  const retry = h("button", { type: "button", hidden: true, onclick: start }, "Retry");
  const dialog = h("dialog", { class: "ccity-pb-game", "aria-label": "PromptByte crafting table" },
    h("header", {}, icon("workflow"), h("h2", {}, "PromptByte"), h("span", {}, "Local draft"),
      h("button", { type: "button", "data-control": "promptbyte.close", "aria-label": "Close PromptByte", onclick: () => dialog.close() }, icon("x"))),
    error, retry);
  host.append(dialog);
  dialog.showModal();
  let sim;
  const preview = { worker: null, source: null, initialize(name) {
    load(`${command("set", [name, "0"])}\n${game.source}`, null, 0);
  } };
  const profile = gameProfile(env, (condition, text) => {
    const { row, at, indent } = selected;
    const { source } = game;
    if (row) {
      const action = row.action;
      const edited = action ? source.slice(0, action.start) + text + source.slice(action.end) : source;
      load(changeWhen(edited, row, condition), null, row.from);
    } else {
      const guard = condition ? `if ${condition}:\n${indent}    ` : "";
      load(source.slice(0, at) + indent + guard + text + "\n" + source.slice(at), null, at);
    }
  });
  const table = createEditor({ ...env, embedded: profile, readOnly: false, entity: id => ({ id, kind: profile.kind }),
    onChange: () => table.refresh(), onOpen: null, onDispatch: null }, profile);
  table.el.querySelector('[data-act="run"]').dataset.control = "promptbyte.apply";
  table.setTabs(new Map([["promptbyte.craft", { title: "Rule", icon: "workflow" }]]));
  const stage = h("div", { class: "pb-stage" }, tools, h("details", {}, h("summary", {}, "View main.tb"), source));
  const workspace = h("div", { class: "pb-workspace" }, program, table.el, stage);
  dialog.append(workspace);
  // A single native close request can dismiss both this table and the inspector underneath it.
  dialog.onkeydown = event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    if (!table.cancel()) dialog.close();
  };
  dialog.oncancel = event => { if (table.cancel()) event.preventDefault(); };
  table.el.addEventListener("keydown", profile.keydown);
  dialog.onclose = () => {
    stop();
    dialog.remove();
    onClose(pull);
  };

  function load(text, position = null, slot = null) {
    if (!dialog.open || !preview.worker || pending) return;
    pending = { position, slot };
    if (proposal) proposal.disabled = true;
    if (!workspace.hidden) error.textContent = "";
    preview.worker.postMessage({ type: "tiles", source: text });
  }
  function failure(message) {
    pending = null;
    if (proposal) proposal.disabled = !game || game.source === base;
    error.textContent = message;
    error.scrollIntoView({ block: "nearest" });
  }
  function stop() {
    sim?.destroy();
    sim?.panel.remove();
    sim = null;
    const { worker } = preview;
    if (worker) {
      worker.onerror = worker.onmessageerror = worker.onmessage = null;
      worker.terminate();
      preview.worker = null;
    }
  }
  function unavailable(event) {
    stop();
    table.cancel();
    workspace.hidden = true;
    retry.hidden = retry.disabled = false;
    failure(`Cannot load PromptByte: ${event.message || "the game worker is unavailable."} Retry to reopen the editor.`);
    retry.focus();
  }
  function start() {
    retry.disabled = true;
    try { preview.worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "promptbyte" }); }
    catch (err) { unavailable(err); return; }
    const { worker } = preview;
    worker.onerror = worker.onmessageerror = unavailable;
    worker.onmessage = receive;
    sim = createSimulator(h, octicon, { preview, active: () => dialog.open });
    sim.panel.hidden = true;
    stage.prepend(sim.panel);
    load(game?.source ?? draft ?? base, game ? index : null);
  }
  function receive({ data }) {
    if (!retry.hidden) {
      retry.hidden = true;
      dialog.querySelector("header button").focus();
    }
    error.textContent = "";
    workspace.hidden = false;
    if (data.error) { failure(data.error); return; }
    const { position, slot } = pending;
    pending = null;
    const changed = !!game && game.source !== data.game.source;
    game = data.game;
    if (position != null) index = position;
    else if (history[index] !== game.source) {
      history.splice(index + 1, Infinity, game.source);
      if (history.length > 50) history.shift();
      index = history.length - 1;
    }
    undo.disabled = index <= 0;
    redo.disabled = index === history.length - 1;
    download.disabled = sim.panel.hidden = false;
    if (proposal) proposal.disabled = game.source === base;
    remember(game.source, changed);
    source.textContent = preview.source = game.source;
    sim.refresh();
    render(slot);
  }

  function render(slot) {
    const choices = [], names = new Set(["x", "y", "score", "speed"]), { source } = game;
    const actions = h("div", { class: "pb-tools" });
    function select(choice) {
      selected = choice;
      const { row, list, i } = choice;
      for (const entry of choices) entry.tile.setAttribute("aria-pressed", String(entry === choice));
      profile.select(table, row, [...names]);
      actions.replaceChildren();
      if (!row) return;
      for (const offset of [-1, 1]) {
        const move = tool(offset < 0 ? "Move earlier" : "Move later", "arrow-right", () => {
          const a = list[Math.min(i, i + offset)], b = list[Math.max(i, i + offset)];
          load(source.slice(0, a.from) + source.slice(b.from, b.to) + source.slice(a.to, b.from) +
            source.slice(a.from, a.to) + source.slice(b.to), null, offset < 0 ? a.from : b.to - (a.to - a.from));
        });
        if (offset < 0) move.firstChild.style.rotate = "180deg";
        move.disabled = !list[i + offset];
        actions.append(move);
      }
      actions.append(tool("Delete rule", "x", () => load(source.slice(0, row.from) + source.slice(row.to), null, row.from)));
    }
    function rows(list, at, indent, label) {
      const tray = h("div", { class: "pb-rules", role: "group", "aria-label": label });
      for (const [i, row] of [...list, null].entries()) {
        const action = row?.action;
        if (action && ["set", "change"].includes(action.kind)) names.add(action.args[0]);
        const [name, glyph] = action ? ACTIONS[action.kind] : row ? ["Group", "stack"] : ["Add", "plus"];
        const title = row ? `${row.test ? `When ${row.test.text}: ` : ""}${name} ${action?.args.join(", ") ?? ""}` : `Add rule to ${label}`;
        const tile = tool(title, glyph, () => select(choice));
        tile.append(h("small", {}, action && ["set", "change"].includes(action.kind) ? action.args[0] : name));
        if (row?.test) {
          const key = /^(?:held|pressed)\((\w+)\)/.exec(row.test.text)?.[1];
          const direction = BUTTONS.indexOf(key);
          const trigger = icon(direction >= 0 && direction < 4 ? "arrow-right" : "zap");
          if (direction >= 0 && direction < 4) trigger.style.rotate = `${[180, 0, -90, 90][direction]}deg`;
          tile.prepend(trigger);
        }
        if (action && ACTIONS[action.kind][2].includes("Color") && /^(?:\d|1[0-5])$/.test(action.args.at(-1)))
          tile.append(swatch(h, action.args.at(-1)));
        const choice = { row, at, indent, list, i, tile };
        choices.push(choice);
        tray.append(tile);
        if (row?.children) {
          tray.append(h("code", {}, `If ${row.test.text}`), rows(row.children, row.children.at(-1).to, indent + "    ", "Then"));
          if (row.otherwise) tray.append(h("code", {}, "Else"), rows(row.otherwise, row.otherwise.at(-1).to, indent + "    ", "Else"));
        }
      }
      return tray;
    }
    const setup = rows(game.setup, game.setupEnd, "", "On start");
    const first = choices.length;
    const frame = rows(game.frame, game.frameEnd, "    ", "Game loop");
    program.replaceChildren(h("h3", {}, icon("play"), "On start"), setup, h("h3", {}, icon("sync"), "Game loop"),
      frame, h("small", {}, "Show frame · Repeat"), actions);
    select(choices.find(choice => (choice.row?.from ?? choice.at) === slot) ?? choices[first]);
  }
  undo.disabled = redo.disabled = download.disabled = workspace.hidden = true;
  start();
  return dialog;
}
