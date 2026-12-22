import { formatValue } from "./bindings.js";
import { activityGrid, activityLevel } from "./activity.js";
import { sourceBrowser } from "./source-browser.js";
import { shortcutHint, shortcuts } from "./shortcuts.js";
import { clamp } from "../util.js";

// All elements, attributes, SVG geometry and event handlers belong to the host.
const rotate = "M3 10a9 9 0 1 1 2 8M3 4v6h6";
const paths = { "rotate-left": rotate, "rotate-right": rotate, "zoom-out": "M3 12h18", "zoom-in": "M3 12h18M12 3v18" };
const classes = {
  "github.notifications": "ccity-bell",
  fullscreen: "ccity-full", "github.merge": "ccity-act", "github.run": "ccity-act",
  "repository.switch": "ccity-switch", "islands.toggle": "ccity-island-nav", settings: "settings", level: "level", "session.create": "ccity-session",
};
let nextTrendId = 0;
let nextCounterTipId = 0;

function trendBars(h, series, ink, className) {
  const low = Math.min(...series), high = Math.max(...series);
  return h("span", { class: className }, ...series.map(value => h("i", {
    style: { background: ink, height: `${high === low ? 50 : (value - low) / (high - low) * 100}%` },
  })));
}

export function renderer({ doc, h, face, octicon, swatch, color, category, commands, legendItems, minimap, details, fields, sections, actions, browse, message, updateNumberLabel }) {
  function icon(name, tone) {
    if (name === "people") return h("span", { class: "ccity-icons" }, face("mona"), face("ducky"));
    if (!Object.hasOwn(paths, name)) return octicon(name, tone);
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    const path = doc.createElementNS(svg.namespaceURI, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", paths[name]);
    if (name === "rotate-right") path.setAttribute("transform", "translate(24 0) scale(-1 1)");
    svg.append(path);
    return svg;
  }

  let dismissCounterTooltip;
  function counterTooltip(item, control, title, description, hint) {
    let hovered = false, focused = false;
    const tip = h("span", { class: "ccity-counter-tip", role: "tooltip", id: `repotown-counter-tip-${++nextCounterTipId}`, hidden: true },
      title, description, hint);
    item.append(tip);
    control.setAttribute("aria-describedby", tip.id);
    function hide() {
      tip.hidden = true;
      if (dismissCounterTooltip === hide) dismissCounterTooltip = null;
    }
    function show() {
      if (!tip.hidden || control.getAttribute("aria-expanded") === "true") return;
      dismissCounterTooltip?.();
      tip.hidden = false;
      const bounds = item.closest(".ccity").getBoundingClientRect();
      const box = control.getBoundingClientRect();
      tip.style.left = `${clamp(box.left, bounds.left + 8, Math.max(bounds.left + 8, bounds.right - tip.offsetWidth - 8)) - box.left}px`;
      tip.classList.toggle("above", box.bottom + tip.offsetHeight > bounds.bottom && box.top - tip.offsetHeight >= bounds.top);
      dismissCounterTooltip = hide;
    }
    item.addEventListener("pointerenter", event => { if (event.pointerType !== "touch") { hovered = true; show(); } });
    item.addEventListener("pointerleave", () => { hovered = false; if (!focused) hide(); });
    control.addEventListener("focus", () => { focused = true; show(); });
    control.addEventListener("blur", () => { focused = false; if (!hovered) hide(); });
    control.addEventListener("click", hide);
    return hide;
  }

  function mount(parent, widget, alert, nested, before) {
    const { type, command } = widget;
    const anchor = doc.createComment(type);
    parent.insertBefore(anchor, type === "legend" ? parent.firstChild : before);
    let item, el, count, caption, mark, previousInk, sourceKey, spark, trendTip, status;
    let tipTitle, tipDescription, tipHint, hideCounterTip;
    const trendSamples = [];
    // Viewer-local history, like a trend: one cell per bucket value, newest last.
    const activityCells = [];
    let lastReading = null;
    const trendId = widget.trend ? `repotown-trend-${++nextTrendId}` : null;
    const role = nested ? {} : { role: "listitem" };
    const run = () => {
      const action = commands.get(command);
      if (action && !action.disabled) {
        if (type === "counter" || widget.picker) action.run(el);
        else action.run();
      }
    };
    function pickerButton(action, value) {
      if (!el) {
        el = h("button", { type: "button", "data-pick": widget.picker, "aria-haspopup": "dialog" });
        el.addEventListener("click", run);
        item.append(el);
      }
      el.disabled = !action.enabled;
      el.setAttribute("aria-expanded", String(action.expanded()));
      el.setAttribute("aria-label", message("picker.viewLabel").replaceAll("{value}", () => String(value)));
      el.title = message(action.enabled ? "picker.hint" : "picker.empty");
      return el;
    }
    const layout = type === "row" || type === "column";
    if (layout) item = el = h("span", { class: `ccity-chip ccity-ui-${type}`, ...role });
    if (type === "minimap") {
      item = minimap.el;
      el = h("summary", { "data-control": command, "aria-keyshortcuts": shortcuts[command].key });
      el.addEventListener("click", event => { event.preventDefault(); run(); });
      item.prepend(el);
    }

    function draw({ value, label = "", title = "", visible = true, highlight, max, series, bucket }) {
      const action = commands.get(command);
      const tone = highlight ? widget.highlight.tone : widget.tone;
      const ink = tone ? color(tone) : "currentColor";
      if (!visible || type === "button" && !action) { hideCounterTip?.(); item?.remove(); return; }
      if (["icon", "progress", "chart", "activity"].includes(type) && !String(label).trim()) label = widget.icon || type;
      if (type === "minimap") {
        el.title = shortcutHint(command, title);
        el.textContent = label;
      } else if (type === "legend") {
        if (!item) {
          caption = h("summary");
          item = h("details", { class: "ccity-legend" }, caption, legendItems);
        }
        if (caption.textContent !== String(label)) caption.textContent = label;
      } else if (type === "goal") {
        if (!item) {
          count = h("small");
          caption = h("h2");
          status = h("p");
          const header = h("header", {}, h("div", {}, count, caption));
          if (widget.avatar) header.prepend(face(widget.avatar));
          item = h("aside", { class: "ccity-goal", role: "status", "aria-atomic": "true" }, header, status);
        }
        const complete = !!action?.complete;
        item.classList.toggle("complete", complete);
        item.style.borderColor = tone ? ink : "";
        updateNumberLabel(count, action?.progress ?? value);
        count.hidden = !count.textContent;
        caption.textContent = action?.heading ?? label;
        status.textContent = action?.status ?? title;
        status.hidden = !status.textContent;
        const link = !!action?.href;
        if (!action || action.disabled) {
          el?.remove();
          el = null;
        } else {
          if (!el || link !== (el.tagName === "A")) {
            el?.remove();
            el = link ? h("a") : h("button", { type: "button" });
            if (!link) el.addEventListener("click", run);
            item.append(el);
          }
          if (link) el.href = action.href;
          el.textContent = action.label;
        }
      } else if (type === "ticker") {
        if (!item) {
          count = doc.createTextNode("");
          item = h("div", { class: "ccity-ticker" }, count);
        }
        item.title = title;
        if (String(label).trim()) {
          if (!caption) {
            caption = h("b");
            item.prepend(caption);
          }
          caption.style.color = tone ? ink : "";
          if (caption.textContent !== String(label)) caption.textContent = label;
        } else {
          caption?.remove();
          caption = null;
        }
        if (count.textContent !== String(value)) count.textContent = value;
      } else if (type === "legend-item") {
        item ??= h("li");
        const markers = widget.markers.map(({ icon, tone }, i) => {
          if (icon === "people") return [face("mona"), face("ducky")];
          if (!icon) {
            const dot = swatch(color(tone));
            dot.dataset.shape = i;
            return dot;
          }
          return octicon(icon, tone ? color(tone) : "currentColor");
        });
        const row = widget.picker ? pickerButton(action, value) : item;
        row.replaceChildren(h("span", { class: "ccity-icons" }, ...markers),
          String(value).trim() || widget.markers.map(m => m.icon || m.tone).join(", "));
      } else if (type === "field") {
        item ??= h("div", {}, h("dt"), h("dd"));
        item.title = title;
        item.firstChild.textContent = label;
        if (widget.relation) {
          if (!el) {
            el = h("button", { type: "button", class: "ccity-relation", "data-relation": widget.relation });
            item.lastChild.append(el);
          }
          el.textContent = value;
          const action = { closes: "Inspect issue", feature: "View feature", blockingPR: "View blocking PR" }[widget.relation];
          el.setAttribute("aria-label", `${action}: ${value}`);
        } else item.lastChild.textContent = value;
      } else if (type === "sourceBrowser") {
        if (sourceKey !== value) {
          item?.remove();
          item = sourceBrowser(h, octicon, value, browse);
          sourceKey = value;
        }
      } else if (type === "section") {
        item ??= h("section");
        item.title = title;
        item.replaceChildren(...(label ? [h("h3", {}, label)] : []), h("p", {}, value));
      } else if (type === "button") {
        const link = command === "selection.open";
        if (!el) {
          item = el = link ? h("a", { class: "ccity-gh", target: "_blank", rel: "noopener noreferrer" }) :
            h("button", { type: "button", class: classes[command] ?? "" });
          if (!link) el.addEventListener("click", run);
          if (command === "settings" || command === "level" || command === "session.create" || command === "layers") el.setAttribute("aria-haspopup", "dialog");
          if (command === "level") el.setAttribute("aria-live", "polite");
          const shortcut = shortcuts[command];
          if (shortcut && !link) el.setAttribute("aria-keyshortcuts", shortcut.ariaKey ?? shortcut.key);
        }
        if (link) {
          el.hidden = !action.href;
          if (action.href) el.href = action.href; else el.removeAttribute("href");
        } else el.disabled = !!action.disabled;
        if (action.pressed != null) el.setAttribute("aria-pressed", String(action.pressed));
        const name = action.icon ?? widget.icon;
        const text = action.label ?? label;
        el.classList.toggle("ccity-bar-icon", !!name && !text && command !== "settings");
        if (command === "github.notifications") {
          el.setAttribute("aria-expanded", String(action.expanded));
          count ??= h("span", { "aria-hidden": "true" });
          updateNumberLabel(count, action.count);
        }
        el.replaceChildren(...(name ? [icon(name, ink)] : []), String(text), ...(count && action.count ? [count] : []));
        el.title = action.title || title || (shortcuts[command] ? shortcutHint(command, message(command)) : text || (link ? "" : command));
        el.setAttribute("aria-label", el.title);
      } else if (type === "counter") {
        // Keep a button between pointerdown and pointerup, even across economy ticks.
        const pick = action?.enabled ? command.slice(5) : null;
        if (!el || !!pick !== (el.tagName === "BUTTON")) {
          hideCounterTip?.();
          item?.remove();
          el = pick ? h("button", { type: "button", class: "ccity-chip", "data-pick": pick, "aria-haspopup": "dialog" }) :
            h("span", { class: "ccity-chip", role: "group", ...(!widget.trend && { tabindex: 0 }) });
          if (pick) el.addEventListener("click", run);
          if (widget.icon) el.dataset.counterIcon = widget.icon;
          if (widget.trend) {
            item = h("span", { class: "ccity-trend ccity-chip-item", ...role });
            trendTip = h("span", { id: trendId, class: "ccity-trend-tip", role: "tooltip" });
            item.append(el, trendTip);
            el.setAttribute("aria-describedby", trendId);
          } else {
            item = h("span", { class: "ccity-counter", ...role }, el);
            tipTitle = h("strong", { "aria-hidden": "true" });
            tipDescription = h("span");
            tipHint = h("span", { class: "ccity-counter-hint" });
            hideCounterTip = counterTooltip(item, el, tipTitle, tipDescription, tipHint);
          }
          count = h("b");
          caption = h("span", { class: "ccity-chip-label" });
          // Trend pickers have no aria-label, so their text is their label; a flex gap separates it visually.
          el.append(count, ...(pick && widget.trend ? [" "] : []), caption);
          if (widget.trend) {
            spark = trendBars(h, [], ink, "ccity-ui-chart ccity-ui-spark");
            spark.setAttribute("aria-hidden", "true");
            el.append(spark);
          }
          mark = null;
        }
        if (pick) el.setAttribute("aria-expanded", String(action.expanded()));
        if (widget.trend) {
          if (!pick) el.setAttribute("aria-label", [value, label].filter(part => part != null && part !== "").join(" "));
          if (typeof value === "number" && Number.isFinite(value) && trendSamples.at(-1) !== value) {
            trendSamples.push(value);
            trendSamples.splice(0, trendSamples.length - (widget.trend.samples ?? 12));
          }
          el.removeAttribute("title");
          const reading = trendSamples.map(n => formatValue(n, widget.value?.format)).join(", ");
          const chartLabel = `${label || "Counter"} trend: ${reading || "waiting for a numeric reading"}`;
          spark.replaceWith(trendBars(h, trendSamples, ink, "ccity-ui-chart ccity-ui-spark"));
          spark = el.lastChild;
          spark.setAttribute("aria-hidden", "true");
          trendTip.replaceChildren(
            h("strong", {}, label || "Trend"),
            ...(title ? [h("span", { class: "ccity-trend-note" }, title)] : []),
            h("span", { class: "ccity-trend-note" }, `${trendSamples.length} recent readings`),
            trendBars(h, trendSamples, ink, "ccity-ui-chart ccity-ui-history"),
            h("span", { class: "ccity-sr", role: "img", "aria-label": chartLabel }, chartLabel),
          );
        } else {
          const heading = [value, label].filter(part => part != null && part !== "").join(" ");
          if (el.getAttribute("aria-label") !== heading) el.setAttribute("aria-label", heading);
          const hint = pick ? message("picker.hint") : "";
          for (const [node, text] of [[tipTitle, heading], [tipDescription, title], [tipHint, hint]]) {
            if (node.textContent !== text) node.textContent = text;
            node.hidden = !text;
          }
        }
        if (widget.icon && (!mark || previousInk !== ink || widget.icon === "people")) {
          mark?.remove();
          mark = icon(widget.icon, ink);
          el.prepend(mark);
          previousInk = ink;
        }
        updateNumberLabel(count, value);
        updateNumberLabel(caption, label);
        // Like a city builder's resource bar, a warning or nonzero failure tints the count instead of shouting in text.
        count.style.color = highlight || tone === "fail" && !/^0(\/|$)/.test(String(value)) ? ink : "";
        if (!widget.icon) el.style.borderColor = tone ? ink : "";
      } else if (type === "activity") {
        const { measure = "increase", cells: size = 28, rows = 7 } = widget.activity;
        const reading = Number(value);
        if (value !== "\u2014" && value != null && value !== "" && Number.isFinite(reading) && bucket != null && bucket !== "\u2014") {
          const key = String(bucket);
          if (activityCells.at(-1)?.key !== key) {
            activityCells.push({ key, value: measure === "peak" ? reading : 0 });
            activityCells.splice(0, activityCells.length - size);
          }
          const cell = activityCells.at(-1);
          if (measure === "peak") cell.value = Math.max(cell.value, reading);
          else if (lastReading !== null && reading > lastReading) cell.value += reading - lastReading;
          lastReading = reading;
        }
        const peak = Math.max(0, ...activityCells.map(cell => cell.value));
        const format = n => formatValue(n, widget.value?.format);
        const cells = [...Array.from({ length: size - activityCells.length }, () => ({ level: 0, text: "No reading", empty: true })),
          ...activityCells.map(cell => ({ level: activityLevel(cell.value, peak), text: `${cell.key}: ${format(cell.value)}` }))];
        const latest = activityCells.at(-1);
        const summary = latest ? `${label}: ${format(latest.value)} in ${latest.key}; ${measure === "peak" ? "peak" : "busiest"} ${format(peak)} across ${activityCells.length} recent ${activityCells.length === 1 ? "cell" : "cells"}` :
          `${label}: waiting for a reading`;
        item ??= h("span", { class: "ccity-chip ccity-ui-activity", ...role });
        item.title = title ? `${summary}. ${title}` : summary;
        item.replaceChildren(activityGrid(h, { cells, rows, tone: tone ?? "ok", label: summary }),
          h("span", { class: "ccity-chip-label", "aria-hidden": "true" }, label));
      } else if (type === "badge") {
        if (!item) {
          caption = h("span", alert ? { class: "ccity-pill ccity-budget", role: "alert" } : { class: "ccity-pill ccity-live", ...role });
          item = widget.picker ? h("span", { class: "ccity-alert-action" }, caption) : caption;
        }
        if (widget.picker) pickerButton(action, value).textContent = message("picker.view");
        item.title = title;
        caption.style.color = ink;
        item.classList.toggle("ccity-live-error", !alert && tone === "fail");
        updateNumberLabel(caption, value);
      } else {
        item ??= h("span", { class: "ccity-chip", ...role });
        item.title = title;
        item.style.borderColor = tone ? ink : "";
        if (type === "text") updateNumberLabel(item, value);
        if (type === "icon") item.replaceChildren(icon(widget.icon, ink), h("span", { class: "ccity-sr" }, String(label)));
        if (type === "progress") {
          const bar = h("progress", { "aria-label": label });
          if (Number(max) > 0 && Number.isFinite(Number(value))) { bar.max = Number(max); bar.value = Number(value); }
          bar.style.accentColor = ink;
          item.replaceChildren(bar);
        }
        if (type === "chart") {
          const peak = Math.max(1, ...series.map(n => Number(n) || 0));
          const samples = series.map((n, i) => formatValue(n, widget.series[i].format));
          const chart = h("span", { class: "ccity-ui-chart", role: "img", "aria-label": `${label}: ${samples.join(", ")}` });
          for (const [i, n] of series.entries()) chart.append(h("i", { style: { background: widget.palette ? category(i) : ink, height: `${Math.max(0, Number(n) || 0) / peak * 100}%` } }));
          item.replaceChildren(chart, h("span", { class: "ccity-readings", "aria-hidden": "true" }, `${label}: ${samples.join(", ")}`));
        }
      }
      if (widget.highlight) {
        const target = type === "counter" || type === "button" ? el : type === "field" ? item.lastChild : item;
        target.classList.toggle("ccity-highlight", !!highlight);
        if (highlight) target.setAttribute("aria-description", `Highlighted: ${tone}`);
        else target.removeAttribute("aria-description");
      }
      if (!item.parentNode) anchor.before(item);
    }
    function diagnostics() {
      const mounted = !!item?.isConnected;
      const disclosure = type === "legend" || type === "minimap";
      // Inspector hosts are detached until the first selection.
      const inspector = parent === fields || parent === sections || parent === actions;
      const container = disclosure ? item : inspector ? details : parent.closest("details, dialog");
      // Counter wrappers and inspector fields use display: contents.
      const box = type === "counter" ? el : type === "field" ? item?.firstElementChild : item;
      const visible = mounted && (disclosure || container?.open !== false) && !item.closest("[hidden]") &&
        box.checkVisibility({ visibilityProperty: true, opacityProperty: true });
      const enabled = disclosure || command || widget.relation ?
        mounted && (disclosure || !!el?.matches("button:enabled, a[href]")) : null;
      return { mounted, visible, open: container?.open ?? null, enabled };
    }
    return { draw, container: el, diagnostics,
      remove() { hideCounterTip?.(); item?.remove(); anchor.remove(); } };
  }
  return { mount, dismissCounterTooltip() {
    if (!dismissCounterTooltip) return false;
    dismissCounterTooltip();
    return true;
  } };
}
