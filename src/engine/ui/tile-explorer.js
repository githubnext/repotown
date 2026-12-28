import { buildingStates } from "../render/tiles.js";

export function tileExplorer(h, host, kinds, sample, print, navigate) {
  const filter = h("input", { type: "search", class: "ccity-pick-filter", placeholder: "Filter tiles", "aria-label": "Filter tiles" });
  const list = h("select", { size: 8, "aria-label": "Tile" });
  const states = h("select", { "aria-label": "Tile state" });
  const stateLabel = h("label", {}, "State ", states);
  const image = h("img", { alt: "" });
  const details = h("p", { role: "status" });
  const download = h("button", { type: "button", title: "3MF with up to four colors, for a 15 mm grid", onclick: save }, "Download for multicolor 3D printing (3MF)");
  const saved = h("p", { role: "status", "aria-label": "Download status" });
  const preview = h("div", { class: "ccity-tile-preview" }, image, stateLabel, details, download, saved);
  const dialog = h("dialog", { class: "ccity-details ccity-catalog ccity-tile-explorer", "aria-label": "Tile explorer" },
    h("div", { class: "ccity-details-bar" }, "Tile explorer",
      h("button", { type: "button", onclick: () => dialog.close() }, "Close")),
    filter, h("div", { class: "ccity-tile-content" }, list, preview));
  dialog.addEventListener("keydown", event => event.stopPropagation());
  dialog.addEventListener("close", () => navigate("closeTileExplorer", null));
  const selection = () => ({ kind: list.value, ...(states.value && { state: states.value }) });
  let request = 0;
  async function save() {
    const { kind, state } = selection(), current = ++request;
    try {
      const file = await print({ kind, state });
      if (current !== request) return;
      const href = URL.createObjectURL(file);
      const filename = `repotown-${kind}${state ? `-${state}` : ""}.3mf`;
      h("a", { href, download: filename }).click();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
      saved.textContent = `${filename} · Match its colors to your filaments when importing.`;
    } catch (error) {
      if (current === request) saved.textContent = `Could not create the 3MF file: ${error.message}`;
    }
  }
  function render() {
    const kind = list.value;
    request++;
    saved.textContent = "";
    download.disabled = !kind;
    if (!kind) {
      image.hidden = true;
      stateLabel.hidden = true;
      details.textContent = "No matching tiles.";
      return;
    }
    const available = buildingStates[kind] ?? [];
    stateLabel.hidden = !available.length;
    if (!available.includes(states.value)) states.value = available[0] ?? "";
    try {
      const result = sample(selection());
      image.hidden = !result.dataUrl;
      if (result.dataUrl) image.src = result.dataUrl;
      image.alt = `${kind}${result.state ? `, ${result.state}` : ""} tile preview`;
      const { width, depth, height } = result.dimensions;
      details.textContent = `${kind} · ${width} × ${depth} × ${Number(height.toFixed(2))} · ${result.contribution}${result.dataUrl ? "" : " · Preview unavailable"}`;
    } catch (error) {
      image.hidden = true;
      details.textContent = `Preview unavailable: ${error.message}`;
    }
  }
  function selectKind() {
    states.replaceChildren(...(buildingStates[list.value] ?? []).map(state => h("option", { value: state }, state)));
    render();
  }
  function refresh() {
    const previous = list.value, query = filter.value.trim().toLowerCase();
    const matches = kinds().filter(kind => kind.toLowerCase().includes(query));
    list.replaceChildren(...matches.map(kind => h("option", { value: kind }, kind)));
    list.value = matches.includes(previous) ? previous : matches[0] ?? "";
    selectKind();
  }
  filter.oninput = refresh;
  list.onchange = selectKind;
  states.onchange = render;
  return {
    dialog,
    refresh() { if (dialog.open) refresh(); },
    open(query = "") {
      if (!dialog.isConnected) host.append(dialog);
      filter.value = query;
      if (!dialog.open) dialog.showModal();
      refresh();
      navigate("tileExplorer", null);
      filter.focus();
    },
  };
}
