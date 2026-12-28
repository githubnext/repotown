import { buildingStates } from "../render/tiles.js";

export function tileExplorer(h, host, kinds, sample, navigate) {
  const filter = h("input", { type: "search", class: "ccity-pick-filter", placeholder: "Filter tiles", "aria-label": "Filter tiles" });
  const list = h("select", { size: 8, "aria-label": "Tile" });
  const states = h("select", { "aria-label": "Tile state" });
  const stateLabel = h("label", {}, "State ", states);
  const image = h("img", { alt: "" });
  const details = h("p", { role: "status" });
  const preview = h("div", { class: "ccity-tile-preview" }, image, stateLabel, details);
  const dialog = h("dialog", { class: "ccity-details ccity-catalog ccity-tile-explorer", "aria-label": "Tile explorer" },
    h("div", { class: "ccity-details-bar" }, "Tile explorer",
      h("button", { type: "button", onclick: () => dialog.close() }, "Close")),
    filter, h("div", { class: "ccity-tile-content" }, list, preview));
  dialog.addEventListener("keydown", event => event.stopPropagation());
  dialog.addEventListener("close", () => navigate("closeTileExplorer", null));
  function render() {
    const kind = list.value;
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
      const result = sample({ kind, ...(states.value && { state: states.value }) });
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
