// Presentation only: query results, formatting and chart coordinates come from the worker.
export function dashboardOverlay({ h, doc, host, bar, request, beforeSnapshot }) {
  const win = doc.defaultView;
  const button = h("button", { type: "button", hidden: true, "data-control": "dashboards.open" }, "Dashboards");
  const title = h("h2", {}, "Dashboards"), description = h("p");
  const select = h("select", { "aria-label": "Dashboard" });
  const filters = h("div", { class: "ccity-dashboard-filters" });
  const status = h("p", { role: "status", "aria-live": "polite" });
  const panels = h("div", { class: "ccity-dashboard-layouts" });
  const close = h("button", { type: "button", "data-control": "dashboards.close" }, "Close");
  const dialog = h("dialog", { class: "ccity-dashboard", "aria-label": "Dashboards" },
    h("header", {}, h("div", {}, title, description), close),
    h("div", { class: "ccity-dashboard-controls" }, h("label", {}, "Dashboard ", select), filters),
    status, panels);
  bar.append(button);
  host.append(dialog);
  let selected = "", definition = null, serial = 0, running = false, dirty = false, destroyed = false;
  let definitions = [], previousFocus = null, restored = false;
  const url = new URL(win.location.href);
  const initialDashboard = url.searchParams.get("dashboard");
  const initialRange = Number(url.searchParams.get("dashboardRange"));

  function writeURL(snapshot = null) {
    const current = new URL(win.location.href);
    current.searchParams.delete("dashboard");
    current.searchParams.delete("dashboardRange");
    for (const key of [...current.searchParams.keys()]) if (key.startsWith("dashboardVar.")) current.searchParams.delete(key);
    if (dialog.open && selected) {
      current.searchParams.set("dashboard", selected);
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
  function chart(data) {
    if (!data.series.length) return h("p", {}, "No data in this time range.");
    const svg = element("svg", { viewBox: "0 0 100 100", role: "img", "aria-label": "Time series; observations are listed below", preserveAspectRatio: "none" });
    const labels = h("details", {}, h("summary", {}, "Show observations"));
    for (const [index, series] of data.series.entries()) {
      let path = "";
      const list = h("ul", { "aria-label": series.label });
      for (const point of series.points) {
        list.append(h("li", {}, point.text));
        if (point.y === null) { path += " "; continue; }
        const x = point.x * 100, y = 100 - point.y * 100;
        const circle = element("circle", { cx: x, cy: y, r: 1.2, class: "ccity-dashboard-point" });
        const tip = element("title");
        tip.textContent = `${series.label}: ${point.text}`;
        circle.append(tip);
        svg.append(circle);
        path += `${!path || path.endsWith(" ") ? "M" : "L"}${x},${y}`;
      }
      const line = element("path", { d: path, fill: "none", class: "ccity-dashboard-line",
        "stroke-dasharray": ["none", "5 2", "1 2", "5 2 1 2"][index % 4] });
      svg.prepend(line);
      labels.append(h("strong", {}, series.label), list);
    }
    const axis = h("div", { class: "ccity-dashboard-axis" },
      h("span", {}, data.domain.start), h("span", {}, data.domain.end));
    const values = h("p", {}, `Values: ${data.domain.minimum} to ${data.domain.maximum}`);
    return h("div", { class: "ccity-dashboard-chart" }, svg, axis, values, labels);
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
    const layouts = definition.spec.layouts.map(layout => {
      const grid = h("div", { class: "ccity-dashboard-grid" });
      for (const item of layout.spec.items) {
        const id = item.content.$ref.slice("#/spec/panels/".length);
        const panel = definition.spec.panels[id], data = snapshot.panelsById[id];
        const card = h("section", { class: "ccity-dashboard-card", style: {
          gridColumn: `${item.x + 1} / span ${item.width}`, gridRow: `${item.y + 1} / span ${item.height}`,
        } }, h("h3", {}, panel.spec.display.name),
        panel.spec.display.description ? h("p", {}, panel.spec.display.description) : null,
        data ? renderPanel(data) : h("p", {}, "Panel data unavailable."));
        grid.append(card);
      }
      return h("section", {}, layout.spec.display?.title ? h("h3", {}, layout.spec.display.title) : null, grid);
    });
    panels.replaceChildren(...layouts);
    status.textContent = `Simulation time ${snapshot.timeText} s · revision ${snapshot.revision}`;
    writeURL(snapshot);
  }
  async function refresh() {
    if (!dialog.open || !selected || !definition || destroyed) return;
    if (running) { dirty = true; return; }
    running = true;
    const token = serial, dashboard = selected;
    try {
      await beforeSnapshot();
      const snapshot = await request({ op: "dashboardSnapshot", dashboard });
      if (token === serial && dialog.open) render(snapshot);
    } catch (error) {
      if (token === serial && dialog.open) status.textContent = error.message;
    } finally {
      running = false;
      if (dirty) { dirty = false; refresh(); }
    }
  }
  async function configure() {
    if (!selected || !dialog.open) return;
    const token = ++serial;
    status.textContent = "Loading dashboard…";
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
  async function changed() {
    const response = await request({ op: "listDashboards" });
    if (destroyed) return;
    definitions = response.dashboards;
    button.hidden = !definitions.length;
    select.replaceChildren(...definitions.map(item => h("option", { value: item.id }, item.name)));
    if (!restored && initialDashboard && definitions.some(item => item.id === initialDashboard)) {
      restored = true;
      selected = initialDashboard;
      previousFocus = doc.activeElement;
      dialog.showModal();
      const dashboard = await request({ op: "getDashboard", dashboard: selected });
      const variables = {};
      for (const variable of dashboard.definition.spec.variables ?? []) {
        const value = url.searchParams.get(`dashboardVar.${variable.spec.name}`);
        if (!variable.spec.constant && value !== null && value.length <= 512) variables[variable.spec.name] = value;
      }
      if (Object.keys(variables).length) await request({ op: "updateVariables", dashboard: selected, variables });
      if (Number.isFinite(initialRange) && initialRange > 0 && initialRange <= 1e9) await request({ op: "setTimeRange", dashboard: selected, duration: initialRange });
    }
    if (!definitions.some(item => item.id === selected)) selected = definitions[0]?.id ?? "";
    if (!selected) {
      if (dialog.open) dialog.close();
      definition = null;
      title.textContent = "Dashboards";
      description.textContent = "";
      filters.replaceChildren();
      panels.replaceChildren();
      return;
    }
    select.value = selected;
    if (dialog.open) await configure();
  }
  button.addEventListener("click", () => {
    previousFocus = doc.activeElement;
    selected ||= definitions[0]?.id ?? "";
    select.value = selected;
    dialog.showModal();
    configure();
  });
  select.addEventListener("change", () => { selected = select.value; configure(); });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { serial++; writeURL(); previousFocus?.focus(); });
  return {
    get open() { return dialog.open; },
    changed() { serial++; changed().catch(error => { status.textContent = error.message; console.warn("RepoTown dashboards:", error.message); }); },
    refresh,
    destroy() { destroyed = true; serial++; if (dialog.open) dialog.close(); dialog.remove(); button.remove(); },
  };
}
