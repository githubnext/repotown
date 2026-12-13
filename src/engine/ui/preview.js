import { categorical, contrast, INK, rgbHex, scales, semanticColors, skins } from "../render/palette.js";
import { hex } from "../render/style.js";

function palettePreview(h) {
  const theme = h("select", {}, ...Object.entries(skins).map(([value, { title }]) => h("option", { value }, title)));
  const palette = h("select", {}, ...["semantic", "categorical", ...Object.keys(scales)].map(value => h("option", { value }, value)));
  const samples = h("div", { class: "ccity-samples", "aria-live": "polite" });
  function paint() {
    const { tokens, scheme } = skins[theme.value];
    const bg = rgbHex(tokens["--ui-bg"]), map = scales[palette.value];
    const colors = map || (palette.value === "categorical" ? categorical(bg) :
      semanticColors(key => tokens[key], scheme === "light", bg));
    const surface = map ? INK : bg;
    samples.style.background = hex(surface);
    samples.style.color = map ? "#ffffff" : tokens["--ui-hi"];
    samples.replaceChildren(...Object.entries(colors).map(([key, color]) =>
      h("span", {}, h("i", { style: { background: hex(color) } }),
        `${Array.isArray(colors) ? Number(key) + 1 : key} · ${contrast(color, surface).toFixed(1)}:1`)));
  }
  theme.onchange = palette.onchange = paint;
  paint();
  return h("details", {}, h("summary", {}, "Themes and palettes"), h("label", {}, "Theme", theme),
    h("label", {}, "Palette", palette), samples,
    h("p", {}, "Contrast against the theme surface or dark map rim. Check labels and the rendered town separately."));
}

const example = {
  version: 1,
  id: "preview.triage",
  contributes: [
    { id: "triage", point: "picker.views", view: {
      heading: "Issues for triage", aliases: ["inbox"], filter: { kind: "issue", state: "open" },
    } },
    { id: "plan", point: "actions", action: {
      title: "Plan a fix", command: "session.create", placements: ["clover", "picker", "inspector"],
      when: { field: "itemKind", equals: "issue" }, enablement: { field: "itemState", equals: "open" },
    } },
    { id: "scope", point: "session.context", widget: {
      forAction: "plan", type: "section", value: "Describe the expected behavior and what the agent should leave unchanged.",
    } },
    { id: "check", point: "session.review", widget: {
      forAction: "plan", type: "section", value: { template: "Check the plan against {itemLabel} before requesting edits." },
    } },
    { id: "pulls", point: "session.review", widget: {
      forAction: "plan", type: "field", label: "Related PRs", value: { field: "itemRelatedPRs" },
    } },
  ],
};

function states(row, data) {
  const labels = [];
  if (row.command) labels.push(row.command, row.placements.join(", "));
  if (row.mounted != null) labels.push(row.mounted ? "mounted" : "not mounted");
  if (row.visible != null) labels.push(row.visible ? "visible" : "hidden");
  if (row.open != null) labels.push(row.open ? "open" : "closed");
  if (row.enabled != null) labels.push(row.enabled ? "enabled" : "disabled");
  let count;
  if (row.point === "picker.views") {
    count = data.pickers.find(p => p.extension === row.extension && p.id === row.id)?.count;
  } else if (row.point === "minimap.layers" && data.minimap?.layer === row.id) {
    labels.push(data.minimap.open ? "active" : "map closed");
    count = data.minimap.listCount;
  }
  if (count != null) labels.push(count === 0 ? "empty (0)" : count === 1 ? "1 match" : `${count} matches`);
  return labels.join(" · ") || "installed";
}

export function extensionPreview(h, host, hud, promptSelection) {
  const button = text => h("button", { type: "button" }, text);
  const launch = button("Extension preview");
  launch.setAttribute("aria-haspopup", "dialog");
  const close = button("Close");
  const editor = h("textarea", { spellcheck: false, autocapitalize: "off", autofocus: true,
    value: JSON.stringify(example, null, 2) });
  const apply = button("Install preview"), remove = button("Remove preview"), refresh = button("Refresh");
  remove.disabled = true;
  const status = h("div", { role: "status" });
  const action = h("select");
  const selection = h("p");
  const matches = h("div", { "aria-live": "polite" });
  const results = h("div");
  const dialog = h("dialog", { class: "ccity-preview", "aria-label": launch.textContent },
    h("header", {}, h("h2", {}, launch.textContent), close),
    h("p", {}, "Preview only in this viewer. Keep the same ID when editing. Try the example from Clover → Browse → Issues for triage. Only you can send a task."),
    h("label", {}, "Extension manifest (JSON)", editor),
    h("div", { class: "ccity-preview-actions" }, apply, remove),
    status,
    palettePreview(h),
    h("section", { "aria-label": "Session prompts" },
      h("h3", {}, "Session prompts"), selection, h("label", {}, "Session action", action), matches),
    h("header", {}, h("h3", {}, "Custom contributions"), refresh),
    results);
  let preview, id;
  function inspectPrompts() {
    const { item, actions } = promptSelection();
    selection.textContent = item ? [item.kind, item.id, item.state].filter(Boolean).join(" · ") :
      "Select an item in town to check its prompt rules.";
    const key = a => `${a.extension}:${a.id}`;
    const intent = actions.find(a => key(a) === action.value);
    action.replaceChildren(h("option", { value: "" }, "Generic (no action)"),
      ...actions.map(a => h("option", { value: key(a) }, `${a.title} (${a.extension} / ${a.id})`)));
    action.disabled = !actions.length;
    if (intent) action.value = key(intent);
    const rules = item ? hud.promptMatches(item, intent) : [];
    matches.replaceChildren();
    if (!item) return;
    if (!rules.length) matches.append(h("p", {}, "No matching rules. The built-in prompt applies."));
    else matches.append(h("ul", {}, rules.map(({ extension, id }, i) =>
      h("li", {}, i ? "Overridden" : "Winner", h("code", {}, `${extension} / ${id}`)))));
  }
  action.onchange = inspectPrompts;
  async function inspect() {
    await hud.ui.ready;
    if (!dialog.open) return;
    inspectPrompts();
    const data = hud.diagnostics();
    const rows = data.contributions.filter(row => !data.builtins.includes(row.extension));
    results.replaceChildren(rows.length ? h("ul", {}, rows.map(row => h("li", {},
      h("code", {}, `${row.extension} / ${row.id} · ${row.point}`), states(row, data)))) :
      h("p", {}, "No custom contributions installed."));
    const errors = data.diagnostics.filter(error => !data.builtins.includes(error.id));
    if (errors.length) results.append(h("h3", {}, "Recent diagnostics"), h("ul", {}, errors.map(error =>
      h("li", {}, h("code", {}, [error.id, error.contribution, error.path].filter(Boolean).join(" / ")), error.reason))));
  }
  apply.onclick = () => {
    try {
      const manifest = JSON.parse(editor.value);
      if (preview) {
        preview.reload(manifest);
        status.textContent = `Reloaded ${id}.`;
      } else {
        preview = hud.ui.install(manifest);
        id = manifest.id;
        status.textContent = `Installed ${id}.`;
        apply.textContent = "Reload preview";
        remove.disabled = false;
      }
      editor.removeAttribute("aria-invalid");
    } catch (error) {
      editor.setAttribute("aria-invalid", "true");
      const reason = error instanceof SyntaxError ? "Invalid JSON" : "Rejected";
      status.textContent = `${reason}: ${error.message}${preview ? ` Last good preview (${id}) is still installed.` : ""}`;
    }
    inspect();
  };
  remove.onclick = () => {
    preview.dispose();
    preview = null;
    status.textContent = `Removed ${id}.`;
    apply.textContent = "Install preview";
    remove.disabled = true;
    apply.focus();
    inspect();
  };
  refresh.onclick = inspect;
  launch.onclick = () => {
    dialog.showModal();
    inspect();
  };
  close.onclick = () => dialog.close();
  dialog.onkeydown = event => event.stopPropagation();
  host.querySelector(".ccity-bar").append(launch);
  host.append(dialog);
}
