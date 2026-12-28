import { projectBoard } from "./project.js";
import { DELIVERY, deliveryPanel } from "./delivery.js";
import { AI_TRUST, aiTrustPanel } from "./ai-trust.js";
import { COMMUNITY, communityPanel } from "./community.js";
import { COGNITION, cognitionPanel } from "./cognition.js";
import { ADOPTION, adoptionPanel } from "./adoption.js";
import { OBSERVABILITY, observabilityPanel } from "./observability.js";
import { activityGrid, activityLegend } from "./activity.js";
import { svgElements } from "../dom.js";
import { boxPlot, boxPlotKey, meanBars } from "./boxplot.js";

const timeRanges = [[300, "Last 5 minutes"], [3600, "Last hour"], [21600, "Last 6 hours"], [86400, "Last day"], [2592000, "Last month"]];

// Dashboards and projects share one non-modal dock. Dashboard snapshots come
// from the worker; project cards track the viewer's editable model.
export function dashboardOverlay({ h, doc, map, buttonDock, dialogId, request, beforeSnapshot, projectHost = null, deliveryHost = null, aiTrustSample = null, community = null, adoption = null, cognition = null, observability = null }) {
  const win = doc.defaultView;
  const element = svgElements(doc);
  const buttons = new Map();
  let projects = new Map(), board = null, delivery = null, panel = null;
  let dashboards = [], item = null;
  // The title is the collapse toggle, with the same disclosure marker as the minimap's summary.
  const title = h("span", { id: `${dialogId}-title` });
  const filters = h("div", { class: "ccity-dashboard-filters" });
  const status = h("p", { role: "status", "aria-live": "polite" });
  const panels = h("div", { class: "ccity-dashboard-grid" });
  const tools = h("div", { class: "ccity-project-tools" });
  const toggle = h("button", { type: "button", class: "ccity-dashboard-toggle", "data-control": "dashboards.toggle", "aria-expanded": "true", title: "Collapse dashboard" },
    h("span", { class: "ccity-dashboard-marker-toggle", "aria-hidden": "true" }), title);
  const sizeIcon = element("path");
  const sizeSvg = element("svg", { viewBox: "0 0 16 16", width: 16, height: 16, fill: "none", stroke: "currentColor",
    "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" });
  sizeSvg.append(sizeIcon);
  const size = h("button", { type: "button", class: "ccity-dashboard-size", "data-control": "dashboards.fullSize" }, sizeSvg);
  const dialog = h("dialog", { id: dialogId, class: "ccity-dashboard", "aria-labelledby": title.id, "data-side": "right" },
    h("header", {}, h("h2", {}, toggle), tools, size),
    filters, status, panels);
  map.append(dialog);
  let selected = "", definition = null, renderedKey = "", serial = 0, listSerial = 0, running = false, dirty = false, destroyed = false;
  let previousFocus = null, restorePending = true, refreshController = null;
  let collapsed = false, side = "right", lastSnapshot = null;
  const url = new URL(win.location.href);
  const initialKind = url.searchParams.has("project") ? "project" : "dashboard";
  const initialId = url.searchParams.get(initialKind);
  const initialRange = Number(url.searchParams.get("dashboardRange"));
  const initialCollapsed = url.searchParams.has("dashboardCollapsed");
  const resized = typeof win.ResizeObserver === "function" ? new win.ResizeObserver(() => place()) : null;

  // Keep the column clear of the HUD above it and the minimap, legend or ticker below it.
  function place() {
    if (!dialog.open || dialog.hasAttribute("data-full-size")) return;
    const box = map.getBoundingClientRect(), width = dialog.offsetWidth;
    const left = side === "left" ? box.left + 10 : box.right - 10 - width, right = left + width;
    let top = box.top + 10, bottom = box.bottom - 10;
    const overlapping = selector => [...map.querySelectorAll(`${selector} > :not(.ccity-floating)`)]
      .map(child => child.getBoundingClientRect())
      .filter(rect => rect.width && rect.height && rect.left < right && rect.right > left);
    for (const rect of overlapping(":scope > .ccity-hud")) top = Math.max(top, rect.bottom + 8);
    for (const rect of overlapping(":scope > .ccity-foot")) bottom = Math.min(bottom, rect.top - 8);
    dialog.style.setProperty("--_cc-dock-top", `${Math.round(top - box.top)}px`);
    dialog.style.setProperty("--_cc-dock-bottom", `${Math.round(Math.max(box.bottom - bottom, 10))}px`);
    board?.layout();
  }
  function observe() {
    if (!resized) return;
    resized.disconnect();
    if (!dialog.open) return;
    resized.observe(map);
    for (const selector of [":scope > .ccity-hud", ":scope > .ccity-foot"]) {
      for (const child of map.querySelector(selector)?.children ?? []) resized.observe(child);
    }
  }
  function dockTo(nextSide) {
    side = nextSide;
    dialog.dataset.side = side;
    place();
  }
  function setFullSize(full) {
    dialog.toggleAttribute("data-full-size", full);
    size.title = full ? "Restore docked dashboard" : "Show dashboard at full size";
    size.setAttribute("aria-label", size.title);
    sizeIcon.setAttribute("d", full ? "M2 5h3V2m6 0v3h3m0 6h-3v3m-6 0v-3H2" : "M2 5V2h3m6 0h3v3m0 6v3h-3m-6 0H2v-3");
  }
  function collapse(next) {
    collapsed = next;
    if (collapsed) setFullSize(false);
    dialog.toggleAttribute("data-collapsed", collapsed);
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.title = `${collapsed ? "Expand" : "Collapse"} ${projects.has(selected) ? "project" : "dashboard"}`;
    if (!collapsed) refresh();
    place();
    writeURL(lastSnapshot);
  }
  function present() {
    if (!dialog.open) dialog.show();
    place();
    observe();
    writeURL(lastSnapshot);
  }

  function writeURL(snapshot = null) {
    const current = new URL(win.location.href);
    current.searchParams.delete("dashboard");
    current.searchParams.delete("dashboardRange");
    for (const key of [...current.searchParams.keys()]) if (key.startsWith("dashboardVar.")) current.searchParams.delete(key);
    current.searchParams.delete("dashboardCollapsed");
    current.searchParams.delete("project");
    if (dialog.open && selected) {
      const kind = projects.has(selected) ? "project" : "dashboard";
      current.searchParams.set(kind, selected);
      if (collapsed) current.searchParams.set("dashboardCollapsed", "1");
      if (snapshot) {
        if (filters.querySelector(".ccity-dashboard-range")) current.searchParams.set("dashboardRange", String(snapshot.timeRange.duration));
        for (const [key, value] of Object.entries(snapshot.variables)) current.searchParams.set(`dashboardVar.${key}`, value);
      }
    }
    win.history.replaceState(win.history.state, "", current);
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
  function bars({ bars, zero }) {
    if (!bars.length) return h("p", {}, "No data.");
    return h("ul", { class: "ccity-dashboard-bars", "aria-label": "Bar chart", "--zero": `${zero * 100}%` },
      bars.map(({ label, text, end }) => h("li", {},
        h("span", {}, label),
        h("span", { "aria-hidden": "true" }, end === null ? null : h("i", { style: {
          marginLeft: `${Math.min(zero, end) * 100}%`, width: `${Math.abs(end - zero) * 100}%`,
        } })),
        h("span", {}, text))));
  }
  function chartPlot(domain, label, log = false) {
    const svg = element("svg", { role: "img", "aria-label": label, class: "ccity-dashboard-plot-svg" });
    for (const y of [0, 25, 50, 75, 100]) svg.append(element("line", {
      x1: 0, x2: "100%", y1: `${y}%`, y2: `${y}%`, class: "ccity-dashboard-gridline", "aria-hidden": "true",
    }));
    const plot = h("div", { class: "ccity-dashboard-plot" },
      h("div", { class: "ccity-dashboard-y-axis", "aria-hidden": "true" },
        h("span", {}, domain.maximum), log ? h("span", {}, "log₁₀") : null, h("span", {}, domain.minimum)),
      h("div", { class: "ccity-dashboard-plot-area" }, svg),
      h("div", { class: "ccity-dashboard-axis" },
        h("div", {}, h("span", {}, domain.start), h("span", {}, domain.end))));
    return { svg, plot };
  }
  function distributionChart(data) {
    const key = boxPlotKey(data.boxes);
    return h("div", { class: "ccity-dashboard-distribution" }, boxPlot(h, doc, data),
      key ? h("div", { class: "ccity-boxplot-key" }, key) : null);
  }
  function withReadings(graph, readings, distribution = null) {
    return h("div", {}, graph,
      h("details", { class: "ccity-dashboard-readings" },
        h("summary", {}, distribution ? "View distribution" : "View data"),
        distribution ? distributionChart(distribution) : null,
        h("pre", {}, readings)));
  }
  function histograms({ histograms }) {
    const graphs = histograms.map(({ query, total, domain, bins }) => {
      const heading = histograms.length > 1 ? h("strong", {}, query) : null;
      if (!total) return h("div", {}, heading, h("p", {}, "No data."));
      const { svg, plot } = chartPlot(domain,
        `Histogram of ${total} samples from ${domain.start} to ${domain.end} in ${bins.length} bins. Peak count: ${domain.maximum}.`);
      for (const [i, bin] of bins.entries()) {
        const rect = element("rect", { x: `${i * 100 / bins.length}%`, width: `${100 / bins.length}%`,
          y: `${100 - bin.y * 100}%`, height: `${bin.y * 100}%`, class: "ccity-dashboard-bin" });
        const tip = element("title");
        tip.textContent = bin.text;
        rect.append(tip);
        svg.append(rect);
      }
      return h("div", { class: "ccity-dashboard-chart" }, heading, plot);
    });
    const readings = histograms.map(({ query, bins }) => [query, ...bins.map(bin => bin.text)].join("\n")).join("\n\n");
    return withReadings(h("div", {}, graphs), readings);
  }
  function chart(data) {
    const timed = data.kind === "timeseries", scatter = data.kind === "scatter", log = data.kind === "logline";
    if (!data.series.length) return h("p", {}, timed ? "No data in this time range." : "No data.");
    const seriesNames = data.series.map(series => series.label);
    const name = timed ? "Time-series chart" : scatter ? "Scatter plot" : log ? "Line chart (logarithmic Y axis)" : "Line chart";
    const key = scatter ? "" : " Dash and point-marker combinations distinguish up to 64 series without color; each is named in the legend.";
    const lineStyles = ["none", "5 2", "1 2", "5 2 1 2", "8 2", "2 2", "8 2 2 2", "3 2 1 2 1 2"];
    const legend = h("ul", { class: "ccity-dashboard-legend", "aria-label": "Chart series" });
    const { svg, plot } = chartPlot(data.domain,
      `${name} with ${seriesNames.length} series, from ${data.domain.start} to ${data.domain.end}, values ${data.domain.minimum} to ${data.domain.maximum}. Series: ${seriesNames.join(", ")}.${key}`, log);
    // Stretch paths to the available space, but keep point markers in pixels.
    const lines = element("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", overflow: "visible" });
    if (!scatter) svg.append(lines);
    for (const [index, series] of data.series.entries()) {
      const strokeDasharray = lineStyles[index % lineStyles.length];
      const markerStyle = scatter ? index : Math.floor(index / lineStyles.length);
      let path = "";
      const sample = element("svg", { viewBox: "0 0 32 12", class: "ccity-dashboard-legend-sample", "aria-hidden": "true" });
      if (!scatter) sample.append(element("path", { d: "M1,6 H31", class: "ccity-dashboard-line", "stroke-dasharray": strokeDasharray }));
      sample.append(chartMarker(markerStyle, 16, 6, scatter ? 4 : 2));
      legend.append(h("li", {}, sample, h("span", {}, series.label)));
      for (const [i, point] of series.points.entries()) {
        if (point.y === null) continue;
        const x = point.x * 100, y = 100 - point.y * 100;
        if (scatter || series.points[i - 1]?.y == null && series.points[i + 1]?.y == null) {
          const dot = element("svg", { x: `${x}%`, y: `${y}%`, width: 1, height: 1, overflow: "visible" });
          const tip = element("title");
          tip.textContent = `${series.label}: ${point.text}`;
          dot.append(tip, chartMarker(markerStyle, 0, 0, 3));
          svg.append(dot);
        }
        if (!scatter) path += `${series.points[i - 1]?.y == null ? "M" : "L"}${x},${y}`;
      }
      if (!scatter) lines.append(element("path", { d: path, fill: "none", class: "ccity-dashboard-line",
        "stroke-dasharray": strokeDasharray }));
    }
    const graph = h("div", { class: "ccity-dashboard-chart", "data-series": String(seriesNames.length) }, plot, legend);
    const readings = timed ? [data.distribution.readings] : [];
    if (!timed) for (const series of data.series) {
      readings.push([series.label, ...series.points.map(point => point.text)].join("\n"));
    }
    const empty = !timed && !data.distribution.domain;
    return withReadings(empty ? h("p", {}, log ? "No positive values to plot." : "No values to plot.") : graph,
      readings.join("\n\n"), data.distribution);
  }
  // Label columns map displayed text to a semantic tone, like GitHub issue labels.
  function cellNode({ labels }, cell) {
    const label = text => h("span", { class: "ccity-dashboard-label", "data-tone": Object.hasOwn(labels, text) ? labels[text] : "idle" }, text);
    if (Array.isArray(cell)) return h("span", { class: "ccity-dashboard-labels" }, cell.map(label));
    if (!labels || (cell === "No data" && !Object.hasOwn(labels, cell))) return cell;
    return label(cell);
  }
  function progressBar({ value, max, text, progress: { percent, tone } }) {
    const bar = h("span", { class: "ccity-dashboard-progress", role: "progressbar", "data-tone": tone,
      "aria-valuemin": "0", "aria-valuemax": String(max ?? 0), "aria-valuetext": text,
      ...(percent !== null && { "aria-valuenow": String(value) }) }, h("span", {}));
    bar.firstElementChild.style.width = `${percent ?? 0}%`;
    return bar;
  }
  function calendarGrid(grid) {
    const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    return h("div", { class: "ccity-calendar-months", role: "region", tabindex: "0", "aria-label": `Calendar activity from ${grid.start} to ${grid.end} UTC` },
      grid.months.map(month => h("table", { class: "ccity-calendar", "data-tone": grid.tone },
        h("caption", {}, month.title),
        h("thead", {}, h("tr", {}, weekdays.map(day => h("th", { scope: "col" }, day)))),
        h("tbody", {}, Array.from({ length: month.cells.length / 7 }, (_, week) =>
          h("tr", {}, month.cells.slice(week * 7, week * 7 + 7).map(cell => cell ?
            h("td", { "data-level": String(cell.level), title: cell.text, "aria-label": cell.text },
              h("span", { class: "ccity-calendar-date" }, `${cell.day}${cell.partial ? "*" : ""}`),
              h("span", { class: "ccity-calendar-value" }, cell.display)) :
            h("td", { "aria-hidden": "true" }))))))));
  }
  function renderPanel(data) {
    if (data.error) return h("p", { role: "alert" }, data.error);
    if (data.kind === "stat") return h("div", { class: "ccity-dashboard-stats" },
      data.values.map(value => h("div", {}, h("strong", {}, value.text), h("small", {}, value.query),
        ...(value.progress ? [progressBar(value)] : []))));
    if (data.kind === "bar") return data.meanInterval ? meanBars(h, data) : bars(data);
    if (data.kind === "histogram") return histograms(data);
    if (data.kind === "boxplot") return data.readings ? withReadings(distributionChart(data), data.readings) : distributionChart(data);
    if (data.series) return chart(data);
    if (data.kind === "activity") return h("div", { class: "ccity-dashboard-activity" }, data.grids.map(grid =>
      h("figure", {},
        ...(data.grids.length > 1 ? [h("figcaption", {}, grid.query)] : []),
        data.layout === "calendar" ? calendarGrid(grid) :
          activityGrid(h, { cells: grid.cells, rows: grid.rows, tone: grid.tone,
            label: `Activity from ${grid.start} to ${grid.end} in ${grid.bucketText} cells. ${grid.summary}.` }),
        h("div", { class: "ccity-activity-foot" }, h("span", {}, grid.summary),
          data.layout === "calendar" ? h("span", { class: "ccity-calendar-legend" }, activityLegend(h, grid.tone)) : activityLegend(h, grid.tone)))));
    return h("div", {}, data.tables.map(table => h("div", { class: "ccity-dashboard-table" },
      h("table", {}, h("caption", {}, table.query),
        h("thead", {}, h("tr", {}, table.columns.map(column => h("th", { scope: "col" }, column.label)))),
        h("tbody", {}, table.rows.map(row => h("tr", {}, row.map((cell, index) => h("td", {}, cellNode(table.columns[index], cell))))))))));
  }
  function render(snapshot) {
    const key = `${snapshot.dashboard ?? ""}@${snapshot.definitionRevision ?? ""}`;
    if (panels.childElementCount && renderedKey === key) {
      for (const card of panels.querySelectorAll("[data-panel]")) {
        const data = snapshot.panelsById[card.dataset.panel];
        const next = data ? renderPanel(data) : h("p", {}, "Panel data unavailable.");
        const current = card.lastElementChild;
        if (current.querySelector(".ccity-dashboard-readings") && next.querySelector(".ccity-dashboard-readings")) {
          current.firstElementChild.replaceWith(next.firstElementChild);
          const detail = "details :is(.ccity-dashboard-distribution,.ccity-mean-details)";
          current.querySelector(detail)?.replaceWith(next.querySelector(detail));
          const readings = current.querySelector("pre");
          if (readings) readings.textContent = next.querySelector("pre").textContent;
        } else if (current.querySelector(".ccity-calendar-months") && next.querySelector(".ccity-calendar-months")) {
          const regions = current.querySelectorAll(".ccity-calendar-months");
          next.querySelectorAll(".ccity-calendar-months").forEach((updated, i) => {
            const region = regions[i];
            if (!region) return;
            region.setAttribute("aria-label", updated.getAttribute("aria-label"));
            region.replaceChildren(...updated.children);
            region.nextElementSibling.replaceWith(updated.nextElementSibling);
          });
        } else if (current.querySelector("table") && next.querySelector("table")) {
          const existing = current.querySelectorAll("table"), tables = next.querySelectorAll("table");
          if (existing.length === tables.length) existing.forEach((table, index) => table.replaceWith(tables[index]));
          else current.replaceWith(next);
        } else current.replaceWith(next);
      }
    } else {
      renderedKey = key;
      panels.replaceChildren(...definition.panels.map(({ id, type, title, description }) => {
        const data = snapshot.panelsById[id];
        return h("section", { class: "ccity-dashboard-card", "data-panel": id, "data-kind": type },
          h("h3", description ? { title: description } : {}, title),
          data ? renderPanel(data) : h("p", {}, "Panel data unavailable."));
      }));
    }
    panel?.refresh();
    status.textContent = snapshot.study ? `${snapshot.study.id} · Synthetic · Step ${snapshot.study.steps} · ${snapshot.study.seeds} matched ${snapshot.study.seeds === 1 ? "seed" : "seeds"}` :
      snapshot.policy ? `Study ${snapshot.policy.experiment.slice(0, 12)} · ${snapshot.policy.state}` :
      `Simulation time ${snapshot.timeText} s · revision ${snapshot.revision}`;
    lastSnapshot = snapshot;
    writeURL(snapshot);
    place();
    observe();
  }
  const dockTitle = (name, context) => context && item ? `${item.label} · ${name}` : name;
  async function refresh() {
    if (!dialog.open || collapsed || !selected || !definition || destroyed || lastSnapshot?.policy || lastSnapshot?.study) return;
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
  async function configure(restore = false) {
    if (!selected || !dialog.open) return;
    const token = ++serial, id = selected;
    const current = () => !destroyed && token === serial && dialog.open;
    refreshController?.abort();
    definition = null;
    renderedKey = "";
    lastSnapshot = null;
    board = null;
    tools.replaceChildren();
    filters.replaceChildren();
    panels.replaceChildren();
    panels.scrollLeft = 0;
    const project = projects.get(id);
    dialog.classList.toggle("ccity-project", !!project);
    delivery?.el.remove();
    delivery = id === DELIVERY && deliveryHost ? deliveryPanel({ h, doc, host: deliveryHost }) : null;
    dialog.classList.toggle("ccity-delivery", !!delivery);
    if (delivery) filters.before(delivery.el);
    panel?.el.remove();
    panel = id === AI_TRUST && aiTrustSample ? aiTrustPanel({ h, sample: aiTrustSample }) :
      id === OBSERVABILITY && observability ? observabilityPanel(h, {
        ...observability, dock: () => { setFullSize(false); place(); },
      }) :
      id === COGNITION && cognition ? cognitionPanel(h, cognition) :
      id === ADOPTION && adoption ? adoptionPanel(h, adoption) :
      id === COMMUNITY && community ? communityPanel(h, community) : null;
    dialog.classList.toggle("ccity-adoption", !!panel && id === ADOPTION);
    dialog.classList.toggle("ccity-otel", !!panel && id === OBSERVABILITY);
    dialog.classList.toggle("ccity-ai-trust", !!panel && id === AI_TRUST);
    dialog.classList.toggle("ccity-community", !!panel && id === COMMUNITY);
    if (panel) filters.before(panel.el);
    toggle.dataset.control = project ? "projects.toggle" : "dashboards.toggle";
    panels.className = project ? "ccity-project-columns" : "ccity-dashboard-grid";
    if (project) {
      title.textContent = project.title;
      status.textContent = "";
      board = projectBoard({ h, panels, tools, status, close: closeDock, ...projectHost }, project);
      board.refresh();
      place();
      return;
    }
    place();
    status.textContent = "Loading dashboard…";
    try {
      let dashboard = await request({ op: "getDashboard", dashboard: id });
      if (!current()) return;
      if (restore) {
        const variables = {};
        for (const { name, constant } of dashboard.definition.variables ?? []) {
          const value = url.searchParams.get(`dashboardVar.${name}`);
          if (!constant && value !== null && value.length <= 512) variables[name] = value;
        }
        const hasVariables = Object.keys(variables).length > 0;
        const hasRange = !dashboard.fixed && !panel && Number.isFinite(initialRange) && initialRange > 0 && initialRange <= 1e9;
        if (hasVariables) {
          await request({ op: "updateVariables", dashboard: id, variables });
          if (!current()) return;
        }
        if (hasRange) {
          await request({ op: "setTimeRange", dashboard: id, duration: initialRange });
          if (!current()) return;
        }
        if (hasVariables || hasRange) {
          dashboard = await request({ op: "getDashboard", dashboard: id });
          if (!current()) return;
        }
      }
      definition = dashboard.definition;
      title.textContent = dockTitle(definition.title, definition.context);
      const controls = [];
      for (const { name, constant } of definition.variables ?? []) {
        const input = name === "metric" && dashboard.studyMetrics && !constant ?
          h("select", {}, dashboard.studyMetrics.map(metric => h("option", { value: metric, selected: metric === dashboard.variables[name] }, metric))) :
          h("input", { type: "text", value: dashboard.variables[name], maxLength: 512, disabled: !!constant });
        input.addEventListener("change", async () => {
          const current = ++serial;
          refreshController?.abort();
          try {
            await request({ op: "updateVariables", dashboard: id, variables: { [name]: input.value } });
            if (current === serial) { lastSnapshot = null; refresh(); }
          } catch (error) { if (current === serial) status.textContent = error.message; }
        });
        controls.push(h("label", {}, `${name} `, input));
      }
      if (!dashboard.fixed && !panel) {
        const duration = dashboard.range.duration;
        const ranges = timeRanges.some(([seconds]) => seconds === duration) ? timeRanges :
          [...timeRanges, [duration, `Last ${duration} seconds`]].sort(([a], [b]) => a - b);
        const range = h("input", { type: "range", min: 0, max: ranges.length - 1,
          value: ranges.findIndex(([seconds]) => seconds === duration), "aria-label": "Simulation time range" });
        const label = h("span", { class: "ccity-dashboard-range-value", "aria-hidden": "true" });
        function describe() {
          const [seconds, text] = ranges[Number(range.value)];
          label.textContent = text;
          range.setAttribute("aria-valuetext", text);
          return seconds;
        }
        describe();
        range.addEventListener("input", describe);
        range.addEventListener("change", async () => {
          const seconds = describe(), current = ++serial;
          refreshController?.abort();
          try {
            await request({ op: "setTimeRange", dashboard: id, duration: seconds });
            if (current === serial) refresh();
          } catch (error) { if (current === serial) status.textContent = error.message; }
        });
        controls.push(h("label", { class: "ccity-dashboard-range" }, "Time range", label, range));
      }
      filters.replaceChildren(...controls);
      await refresh();
    } catch (error) {
      if (token === serial && dialog.open) status.textContent = error.message;
    }
  }
  function openDock(id, restore = false) {
    restorePending = false;
    buttons.get(selected)?.setAttribute("aria-pressed", "false");
    selected = id;
    const button = buttons.get(id);
    previousFocus = restore ? doc.activeElement : button;
    button.setAttribute("aria-pressed", "true");
    title.textContent = dockTitle(button.lastElementChild.textContent, button.dataset.context);
    lastSnapshot = null;
    definition = null;
    board = null;
    setFullSize(false);
    dockTo(button.dataset.side);
    collapse(restore && initialKind === "dashboard" && initialCollapsed);
    present();
    const configured = configure(restore);
    if ((delivery || panel) && !restore) toggle.focus({ preventScroll: true });
    return configured;
  }
  function dismissed() {
    if (!selected || dialog.open || destroyed) return;
    serial++;
    refreshController?.abort();
    resized?.disconnect();
    buttons.get(selected)?.setAttribute("aria-pressed", "false");
    selected = "";
    delivery?.el.remove();
    delivery = null;
    panel?.el.remove();
    panel = null;
    if (board) {
      board = null;
      panels.replaceChildren();
      tools.replaceChildren();
    }
    writeURL();
    previousFocus?.focus({ preventScroll: true });
  }
  function closeDock() {
    dialog.close();
    dismissed();
  }
  function updateButtons(kind, items) {
    const ids = new Set(items.map(item => item.id));
    for (const [id, button] of buttons) {
      if (!button.dataset[kind] || ids.has(id)) continue;
      button.remove();
      buttons.delete(id);
      if (selected === id) closeDock();
    }
    for (const { id, name, title, dock, context } of items) {
      const nextSide = dock === "left" ? "left" : "right";
      let button = buttons.get(id);
      if (!button) {
        button = h("button", { type: "button", class: "ccity-dashboard-button",
          "aria-controls": dialog.id, "aria-pressed": "false" },
        h("span", { class: "ccity-dashboard-marker-toggle", "aria-hidden": "true" }), h("span", {}));
        button.addEventListener("click", () => {
          if (dialog.open && selected === id) closeDock();
          else openDock(id);
        });
        buttons.set(id, button);
      }
      if (!button.dataset[kind] && selected === id) closeDock();
      delete button.dataset[kind === "project" ? "dashboard" : "project"];
      button.dataset[kind] = id;
      if (context) button.dataset.context = context; else delete button.dataset.context;
      button.lastElementChild.textContent = name ?? title;
      button.dataset.side = nextSide;
      if (button.parentNode !== buttonDock) {
        // Keep the trust entry ahead of the scenario's dashboard and project pair.
        if (id === AI_TRUST) buttonDock.prepend(button);
        else buttonDock.insertBefore(button, kind === "dashboard" ? buttonDock.querySelector("[data-project]") : null);
      }
    }
    // Moving the dock drops keyboard focus from its buttons, so only move it when it is out of place.
    const parent = buttonDock.parentNode, minimap = parent?.querySelector(".ccity-minimap") ?? null;
    if (parent && buttonDock.nextSibling !== minimap) parent.insertBefore(buttonDock, minimap);
    if (kind === "project") {
      const order = items.map(item => buttons.get(item.id)), current = [...buttonDock.querySelectorAll("[data-project]")];
      if (order.some((button, i) => current[i] !== button)) buttonDock.append(...order);
    }
    if (restorePending && kind === initialKind && ids.has(initialId)) openDock(initialId, true);
  }
  function updateDashboards() {
    updateButtons("dashboard", dashboards.filter(dashboard => !dashboard.context || dashboard.context === item?.kind));
  }
  async function changed(listToken, token) {
    const listing = await request({ op: "listDashboards" });
    if (destroyed || listToken !== listSerial) return;
    dashboards = listing.dashboards;
    updateDashboards();
    if (selected && dialog.open && !board) {
      const button = buttons.get(selected);
      dockTo(button.dataset.side);
      if (token === serial) await configure();
    }
  }
  toggle.addEventListener("click", () => board ? closeDock() : collapse(!collapsed));
  size.addEventListener("click", () => {
    setFullSize(!dialog.hasAttribute("data-full-size"));
    place();
  });
  panels.addEventListener("scroll", () => board?.layout());
  // Non-modal dialogs do not cancel on Escape, so the column closes itself.
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    if (dialog.hasAttribute("data-full-size")) {
      setFullSize(false);
      place();
      size.focus({ preventScroll: true });
    } else closeDock();
  });
  dialog.addEventListener("close", dismissed);
  return {
    async show(id) {
      const listing = await request({ op: "listDashboards" });
      if (destroyed) return;
      dashboards = listing.dashboards;
      updateDashboards();
      if (!buttons.has(id)) throw new Error(`Unknown dashboard: ${id}`);
      return openDock(id);
    },
    get open() { return dialog.open; },
    get deliveryDock() { return delivery && dialog.open && !collapsed ? dialog : null; },
    get contextActive() { return dialog.open && !collapsed && !!buttons.get(selected)?.dataset.context; },
    contains(node) { return dialog.open && dialog.contains(node); },
    selectItem(next) {
      const same = next?.id === item?.id && next?.kind === item?.kind;
      if (same && next?.label === item?.label) return;
      item = next;
      if (!same) request({ op: "selectDashboardItem", item: item && { id: item.id, kind: item.kind } }).catch(error => {
        if (!destroyed) console.warn("RepoTown dashboard selection:", error.message);
      });
      const wasContextual = buttons.get(selected)?.dataset.context;
      updateDashboards();
      if (wasContextual && dialog.open && buttons.get(selected)?.dataset.context) {
        title.textContent = dockTitle(buttons.get(selected).lastElementChild.textContent, true);
        if (!same) configure();
      }
    },
    setProjects(items) {
      const previous = projects.get(selected);
      projects = new Map(items.map(project => [project.id, project]));
      updateButtons("project", items);
      if (previous && projects.has(selected) && previous !== projects.get(selected)) openDock(selected);
    },
    projectStatus(id) {
      const mounted = projects.has(id);
      return { mounted, visible: mounted, open: selected === id, enabled: mounted };
    },
    refreshProject() {
      if (board && dialog.open) board.refresh();
    },
    refreshDelivery(reveal = false) {
      if (delivery && dialog.open) delivery.refresh(reveal);
    },
    changed() {
      const listToken = ++listSerial, token = ++serial;
      refreshController?.abort();
      changed(listToken, token).catch(error => {
        if (!destroyed && token === serial) status.textContent = error.message;
        console.warn("RepoTown dashboards:", error.message);
      });
    },
    refresh,
    destroy() {
      if (dialog.open) closeDock();
      destroyed = true;
      serial++;
      refreshController?.abort();
      resized?.disconnect();
      dialog.remove();
      for (const button of buttons.values()) button.remove();
    },
  };
}
