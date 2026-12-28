import { buildingStates } from "../render/tiles.js";

export function tileExplorer(h, host, kinds, sample, print, navigate) {
  const filter = h("input", { type: "search", class: "ccity-pick-filter", placeholder: "Filter tiles", "aria-label": "Filter tiles" });
  const list = h("select", { size: 8, "aria-label": "Tile" });
  const states = h("select", { "aria-label": "Tile state" });
  const stateLabel = h("label", {}, "State ", states);
  const image = h("img", { alt: "" });
  const details = h("p", { role: "status" });
  const download = h("button", { type: "button", title: "Binary STL in millimeters, for a 15 mm grid", onclick: save }, "Download for 3D printing (STL)");
  const saved = h("p", { role: "status", "aria-label": "Download status" });
  const preview = h("div", { class: "ccity-tile-preview" }, image, stateLabel, details, download, saved);
  const dialog = h("dialog", { class: "ccity-details ccity-catalog ccity-tile-explorer", "aria-label": "Tile explorer" },
    h("div", { class: "ccity-details-bar" }, "Tile explorer",
      h("button", { type: "button", onclick: () => dialog.close() }, "Close")),
    filter, h("div", { class: "ccity-tile-content" }, list, preview));
  dialog.addEventListener("keydown", event => event.stopPropagation());
  dialog.addEventListener("close", () => navigate("closeTileExplorer", null));
  const selection = () => ({ kind: list.value, ...(states.value && { state: states.value }) });
  function save() {
    const { kind, state } = selection();
    try {
      const href = URL.createObjectURL(print({ kind, state }));
      const filename = `repotown-${kind}${state ? `-${state}` : ""}.stl`;
      h("a", { href, download: filename }).click();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
      saved.textContent = `${filename} · Import in millimeters, flat side down.`;
    } catch (error) {
      saved.textContent = `Could not create the STL file: ${error.message}`;
    }
  }
  function render() {
    const kind = list.value;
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
