// Presentation only: query results, formatting and chart coordinates come from the worker.
// A dashboard opens as a modal overlay or, when docked, as a compact non-modal column beside the town.
export function dashboardOverlay({ h, doc, host, map = host, bar, request, beforeSnapshot }) {
  const win = doc.defaultView;
  const button = h("button", { type: "button", hidden: true, "data-control": "dashboards.open", "aria-pressed": "false" }, "Dashboards");
  // The title doubles as the dock toggle, with the same disclosure marker as the minimap's summary.
  const title = h("span", {}, "Dashboards"), description = h("p");
  const select = h("select", { "aria-label": "Dashboard" });
  const filters = h("div", { class: "ccity-dashboard-filters" });
  const status = h("p", { role: "status", "aria-live": "polite" });
  const panels = h("div", { class: "ccity-dashboard-layouts" });
  const dock = h("button", { type: "button", class: "ccity-dashboard-toggle", "data-control": "dashboards.dock", "aria-expanded": "true" },
    h("span", { class: "ccity-dashboard-marker-toggle", "aria-hidden": "true" }), title);
  const close = h("button", { type: "button", "data-control": "dashboards.close" }, "Close");
  const dialog = h("dialog", { class: "ccity-dashboard", "aria-label": "Dashboards" },
    h("header", {}, h("div", {}, h("small", { class: "ccity-dashboard-eyebrow" }, "Dashboard"), h("h2", {}, dock), description), close),
    h("div", { class: "ccity-dashboard-controls" }, h("label", {}, "Dashboard ", select), filters),
    status, panels);
  bar.append(button);
  map.append(dialog);
  let selected = "", definition = null, renderedKey = "", serial = 0, listSerial = 0, running = false, dirty = false, destroyed = false;
  let definitions = [], previousFocus = null, restored = false, refreshController = null;
  let docked = false, side = "right", switching = false, lastSnapshot = null;
  const url = new URL(win.location.href);
  const initialDashboard = url.searchParams.get("dashboard");
  const initialRange = Number(url.searchParams.get("dashboardRange"));
  const initialView = url.searchParams.get("dashboardView");
  const resized = typeof win.ResizeObserver === "function" ? new win.ResizeObserver(() => place()) : null;
  const sideOf = id => definitions.find(item => item.id === id)?.dock ?? null;

  // Keep the docked column clear of the HUD above it and the minimap, legend or ticker below it.
  function place() {
    if (!docked || !dialog.open) return;
    const box = map.getBoundingClientRect(), width = dialog.offsetWidth;
    const left = side === "left" ? box.left + 10 : box.right - 10 - width, right = left + width;
    let top = box.top + 10, bottom = box.bottom - 10;
    const overlapping = selector => [...map.querySelector(selector)?.children ?? []].map(child => child.getBoundingClientRect())
      .filter(rect => rect.width && rect.height && rect.left < right && rect.right > left);
    for (const rect of overlapping(":scope > .ccity-hud")) top = Math.max(top, rect.bottom + 8);
    for (const rect of overlapping(":scope > .ccity-foot")) bottom = Math.min(bottom, rect.top - 8);
    dialog.style.setProperty("--_cc-dock-top", `${Math.round(top - box.top)}px`);
    dialog.style.setProperty("--_cc-dock-bottom", `${Math.round(Math.max(box.bottom - bottom, 10))}px`);
  }
  function observe() {
    if (!resized) return;
    resized.disconnect();
    if (!docked || !dialog.open) return;
    resized.observe(map);
    for (const selector of [":scope > .ccity-hud", ":scope > .ccity-foot"]) {
      for (const child of map.querySelector(selector)?.children ?? []) resized.observe(child);
    }
  }
  function present(nextDocked) {
    switching = true;
    if (dialog.open) dialog.close();
    switching = false;
    docked = nextDocked;
    dialog.classList.toggle("ccity-dashboard-docked", docked);
    dialog.dataset.side = side;
    dock.setAttribute("aria-expanded", String(!docked));
    dock.title = docked ? "Expand dashboard" : `Dock dashboard to the ${side}`;
    button.setAttribute("aria-pressed", String(docked));
    if (docked) dialog.show(); else dialog.showModal();
    place();
    observe();
    writeURL(lastSnapshot);
  }

  function writeURL(snapshot = null) {
    const current = new URL(win.location.href);
    current.searchParams.delete("dashboard");
    current.searchParams.delete("dashboardRange");
    for (const key of [...current.searchParams.keys()]) if (key.startsWith("dashboardVar.")) current.searchParams.delete(key);
    current.searchParams.delete("dashboardView");
    if (dialog.open && selected) {
      current.searchParams.set("dashboard", selected);
      current.searchParams.set("dashboardView", docked ? "dock" : "full");
      if (snapshot) {
        current.searchParams.set("dashboardRange", String(snapshot.timeRange.duration));
        for (const [key, value] of Object.entries(snapshot.variables)) current.searchParams.set(`dashboardVar.${key}`, value);
      }
    }
    win.history.replaceState(win.history.state, "", current);
  }
  function element(tag, attributes = {}) {
    const node = doc.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    return node;
  }
  function chartMarker(index, x, y, size) {
    const shape = index % 8;
    if (shape === 1) return element("rect", { x: x - size, y: y - size, width: size * 2, height: size * 2, class: "ccity-dashboard-point" });
    if (shape === 2) return element("polygon", {
      points: `${x},${y - size} ${x + size},${y} ${x},${y + size} ${x - size},${y}`, class: "ccity-dashboard-point",
    });
    if (shape === 3) return element("polygon", {
      points: `${x},${y - size} ${x + size},${y + size} ${x - size},${y + size}`, class: "ccity-dashboard-point",
    });
    if (shape === 4) return element("polygon", {
      points: `${x - size},${y - size} ${x + size},${y - size} ${x},${y + size}`, class: "ccity-dashboard-point",
    });
    if (shape === 5 || shape === 6) {
      const d = shape === 5 ?
        `M${x - size},${y}H${x + size}M${x},${y - size}V${y + size}` :
        `M${x - size},${y - size}L${x + size},${y + size}M${x + size},${y - size}L${x - size},${y + size}`;
      return element("path", { d, class: "ccity-dashboard-point ccity-dashboard-point-open" });
    }
    if (shape === 7) return element("polygon", {
      points: `${x - size},${y} ${x - size / 2},${y - size} ${x + size / 2},${y - size} ${x + size},${y} ${x + size / 2},${y + size} ${x - size / 2},${y + size}`,
      class: "ccity-dashboard-point",
    });
    return element("circle", { cx: x, cy: y, r: size, class: "ccity-dashboard-point" });
  }
  function chart(data) {
    if (!data.series.length) return h("p", {}, "No data in this time range.");
    const seriesNames = data.series.map(series => series.label);
    const lineStyles = ["none", "5 2", "1 2", "5 2 1 2", "8 2", "2 2", "8 2 2 2", "3 2 1 2 1 2"];
    const legend = h("ul", { class: "ccity-dashboard-legend", "aria-label": "Chart series" });
    const svg = element("svg", { viewBox: "0 0 100 100", role: "img",
      "aria-label": `Time-series chart with ${seriesNames.length} series, from ${data.domain.start} to ${data.domain.end}, values ${data.domain.minimum} to ${data.domain.maximum}. Series: ${seriesNames.join(", ")}. Dash and point-marker combinations distinguish up to 64 series without color; each is named in the legend.`,
      class: "ccity-dashboard-plot-svg", preserveAspectRatio: "none" });
    const plotArea = h("div", { class: "ccity-dashboard-plot-area" }, svg);
    for (const y of [0, 25, 50, 75, 100]) svg.append(element("line", {
      x1: 0, x2: 100, y1: y, y2: y, class: "ccity-dashboard-gridline", "aria-hidden": "true",
    }));
    for (const [index, series] of data.series.entries()) {
      const strokeDasharray = lineStyles[index % lineStyles.length];
      const markerStyle = Math.floor(index / lineStyles.length);
      let path = "";
      const sample = element("svg", { viewBox: "0 0 32 12", class: "ccity-dashboard-legend-sample", "aria-hidden": "true" });
      sample.append(element("path", { d: "M1,6 H31", class: "ccity-dashboard-line", "stroke-dasharray": strokeDasharray }));
      sample.append(chartMarker(markerStyle, 16, 6, 2));
      legend.append(h("li", {}, sample, h("span", {}, series.label)));
      for (const point of series.points) {
        if (point.y === null) { path += " "; continue; }
        const x = point.x * 100, y = 100 - point.y * 100;
        const marker = element("svg", { viewBox: "0 0 12 12", class: "ccity-dashboard-marker",
          "aria-hidden": "true", "data-series": index, style: `left:${x}%;top:${y}%` });
        const mark = chartMarker(markerStyle, 6, 6, 3);
        const tip = element("title");
        tip.textContent = `${series.label}: ${point.text}`;
        mark.append(tip);
        marker.append(mark);
        plotArea.append(marker);
        path += `${!path || path.endsWith(" ") ? "M" : "L"}${x},${y}`;
      }
      const line = element("path", { d: path, fill: "none", class: "ccity-dashboard-line",
        "stroke-dasharray": strokeDasharray });
      svg.append(line);
    }
    const plot = h("div", { class: "ccity-dashboard-plot" },
      h("div", { class: "ccity-dashboard-y-axis", "aria-hidden": "true" },
        h("span", {}, data.domain.maximum), h("span", {}, data.domain.minimum)), plotArea);
    const axis = h("div", { class: "ccity-dashboard-axis" },
      h("span", { "aria-hidden": "true" }),
      h("div", {}, h("span", {}, data.domain.start), h("span", {}, data.domain.end)));
    return h("div", { class: "ccity-dashboard-chart", "data-series": String(seriesNames.length) }, plot, axis, legend);
  }
  function renderPanel(data) {
    if (data.error) return h("p", { role: "alert" }, data.error);
    if (data.kind === "Stat") return h("div", { class: "ccity-dashboard-stats" },
      data.values.map(value => h("div", {}, h("strong", {}, value.text), h("small", {}, value.query))));
    if (data.kind === "TimeSeriesChart") return chart(data);
    return h("div", {}, data.tables.map(table => h("div", { class: "ccity-dashboard-table" },
      h("table", {}, h("caption", {}, table.query),
        h("thead", {}, h("tr", {}, table.columns.map(column => h("th", { scope: "col" }, column.label)))),
        h("tbody", {}, table.rows.map(row => h("tr", {}, row.map(cell => h("td", {}, cell)))))))));
  }
  function render(snapshot) {
    const key = `${snapshot.dashboard ?? ""}@${snapshot.definitionRevision ?? ""}`;
    if (panels.childElementCount && renderedKey === key) {
      for (const card of panels.querySelectorAll("[data-panel]")) {
        const data = snapshot.panelsById[card.dataset.panel];
        const next = data ? renderPanel(data) : h("p", {}, "Panel data unavailable.");
        const current = card.lastElementChild;
        if (current.querySelector("table") && next.querySelector("table")) {
          const existing = current.querySelectorAll("table"), tables = next.querySelectorAll("table");
          if (existing.length === tables.length) existing.forEach((table, index) => table.replaceWith(tables[index]));
          else current.replaceWith(next);
        } else current.replaceWith(next);
      }
    } else {
      renderedKey = key;
      panels.replaceChildren(...definition.spec.layouts.map(layout => {
        const grid = h("div", { class: "ccity-dashboard-grid" });
        for (const item of [...layout.spec.items].sort((a, b) => a.y - b.y || a.x - b.x)) {
          const id = item.content.$ref.slice("#/spec/panels/".length);
          const panel = definition.spec.panels[id], data = snapshot.panelsById[id];
          const card = h("section", { class: "ccity-dashboard-card", "data-panel": id, "data-kind": panel.spec.plugin.kind, style: {
            gridColumn: `${item.x + 1} / span ${item.width}`, gridRow: `${item.y + 1} / span ${item.height}`,
          } }, h("h3", {}, panel.spec.display.name),
          panel.spec.display.description ? h("p", { title: panel.spec.display.description }, panel.spec.display.description) : null,
          data ? renderPanel(data) : h("p", {}, "Panel data unavailable."));
          grid.append(card);
        }
        return h("section", {}, layout.spec.display?.title ? h("h3", {}, layout.spec.display.title) : null, grid);
      }));
    }
    status.textContent = `Simulation time ${snapshot.timeText} s · revision ${snapshot.revision}`;
    lastSnapshot = snapshot;
    writeURL(snapshot);
    if (docked) { place(); observe(); }
  }
  async function refresh() {
    if (!dialog.open || !selected || !definition || destroyed) return;
    if (running) { dirty = true; return; }
    running = true;
    const token = serial, dashboard = selected;
    const controller = new AbortController();
    refreshController = controller;
    try {
      await beforeSnapshot();
      if (controller.signal.aborted) return;
      const snapshot = await request({ op: "dashboardSnapshot", dashboard }, controller.signal);
      if (token === serial && dialog.open) render(snapshot);
    } catch (error) {
      if (!controller.signal.aborted && token === serial && dialog.open) status.textContent = error.message;
    } finally {
      if (refreshController === controller) refreshController = null;
      running = false;
      if (dirty) { dirty = false; refresh(); }
    }
  }
  async function configure() {
    if (!selected || !dialog.open) return;
    const token = ++serial;
    refreshController?.abort();
    definition = null;
    renderedKey = "";
    lastSnapshot = null;
    status.textContent = "Loading dashboard…";
    panels.replaceChildren();
    try {
      const dashboard = await request({ op: "getDashboard", dashboard: selected });
      if (token !== serial || !dialog.open) return;
      definition = dashboard.definition;
      title.textContent = definition.spec.display.name;
      description.textContent = definition.spec.display.description ?? "";
      const controls = [];
      for (const variable of definition.spec.variables ?? []) {
        const input = h("input", { type: "text", value: dashboard.variables[variable.spec.name], maxLength: 512, disabled: !!variable.spec.constant });
        input.addEventListener("change", async () => {
          const current = ++serial;
          refreshController?.abort();
          try {
            await request({ op: "updateVariables", dashboard: selected, variables: { [variable.spec.name]: input.value } });
            if (current === serial) refresh();
          } catch (error) { if (current === serial) status.textContent = error.message; }
        });
        controls.push(h("label", {}, `${variable.spec.name} `, input));
      }
      const range = h("select", { "aria-label": "Simulation time range" });
      for (const [value, label] of [[300, "Last 5 minutes"], [3600, "Last hour"], [21600, "Last 6 hours"], [86400, "Last day"]]) {
        range.append(h("option", { value: String(value) }, label));
      }
      if (![300, 3600, 21600, 86400].includes(dashboard.range.duration)) {
        range.append(h("option", { value: String(dashboard.range.duration) }, `Last ${dashboard.range.duration} seconds`));
      }
      range.value = String(dashboard.range.duration);
      range.addEventListener("change", async () => {
        const current = ++serial;
        refreshController?.abort();
        try {
          await request({ op: "setTimeRange", dashboard: selected, duration: Number(range.value) });
          if (current === serial) refresh();
        } catch (error) { if (current === serial) status.textContent = error.message; }
      });
      controls.push(h("label", {}, "Time range ", range));
      filters.replaceChildren(...controls);
      await refresh();
    } catch (error) {
      if (token === serial && dialog.open) status.textContent = error.message;
    }
  }
  async function changed(listToken, token) {
    const response = await request({ op: "listDashboards" });
    if (destroyed || listToken !== listSerial) return;
    definitions = response.dashboards;
    button.hidden = !definitions.length;
    select.replaceChildren(...definitions.map(item => h("option", { value: item.id }, item.name)));
    if (token !== serial) {
      if (!definitions.some(item => item.id === selected)) selected = definitions[0]?.id ?? "";
      select.value = selected;
      return;
    }
    if (!restored && initialDashboard && definitions.some(item => item.id === initialDashboard)) {
      restored = true;
      selected = initialDashboard;
      definition = null;
      renderedKey = "";
      panels.replaceChildren();
      side = sideOf(selected) ?? "right";
      if (!dialog.open || ["dock", "full"].includes(initialView)) {
        if (!dialog.open) previousFocus = doc.activeElement;
        present(initialView ? initialView === "dock" : !!sideOf(selected));
      }
      const dashboard = await request({ op: "getDashboard", dashboard: selected });
      if (destroyed || token !== serial || !dialog.open) return;
      const variables = {};
      for (const variable of dashboard.definition.spec.variables ?? []) {
        const value = url.searchParams.get(`dashboardVar.${variable.spec.name}`);
        if (!variable.spec.constant && value !== null && value.length <= 512) variables[variable.spec.name] = value;
      }
      if (Object.keys(variables).length) {
        await request({ op: "updateVariables", dashboard: selected, variables });
        if (destroyed || token !== serial || !dialog.open) return;
      }
      if (Number.isFinite(initialRange) && initialRange > 0 && initialRange <= 1e9) {
        await request({ op: "setTimeRange", dashboard: selected, duration: initialRange });
        if (destroyed || token !== serial || !dialog.open) return;
      }
    }
    if (!definitions.some(item => item.id === selected)) selected = definitions[0]?.id ?? "";
    if (!selected) {
      if (dialog.open) dialog.close();
      definition = null;
      renderedKey = "";
      title.textContent = "Dashboards";
      description.textContent = "";
      filters.replaceChildren();
      panels.replaceChildren();
      return;
    }
    select.value = selected;
    if (dialog.open) {
      const nextSide = sideOf(selected) ?? side;
      if (docked && nextSide !== side) { side = nextSide; present(true); }
      await configure();
    }
  }
  button.addEventListener("click", () => {
    if (dialog.open && docked) { dialog.close(); return; }
    previousFocus = doc.activeElement;
    selected ||= definitions[0]?.id ?? "";
    select.value = selected;
    side = sideOf(selected) ?? "right";
    present(!!sideOf(selected));
    configure();
  });
  select.addEventListener("change", () => {
    selected = select.value;
    if (docked) {
      const nextSide = sideOf(selected) ?? side;
      if (nextSide !== side) { side = nextSide; present(true); select.focus(); }
    }
    configure();
  });
  dock.addEventListener("click", () => { present(!docked); dock.focus(); });
  close.addEventListener("click", () => dialog.close());
  // Non-modal dialogs do not cancel on Escape, so the docked column closes itself.
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !docked || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (switching) return;
    serial++;
    refreshController?.abort();
    resized?.disconnect();
    button.setAttribute("aria-pressed", "false");
    writeURL();
    previousFocus?.focus();
  });
  return {
    get open() { return dialog.open; },
    get modal() { return dialog.open && !docked; },
    contains(node) { return dialog.open && dialog.contains(node); },
    changed() {
      const listToken = ++listSerial, token = ++serial;
      refreshController?.abort();
      changed(listToken, token).catch(error => {
        if (!destroyed && token === serial) status.textContent = error.message;
        console.warn("RepoTown dashboards:", error.message);
      });
    },
    refresh,
    destroy() { destroyed = true; serial++; refreshController?.abort(); resized?.disconnect(); if (dialog.open) dialog.close(); dialog.remove(); button.remove(); },
  };
}
