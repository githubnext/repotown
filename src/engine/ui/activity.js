// GitHub Insights-style activity matrix shared by HUD widgets and dashboard panels.
// Time runs down each column, then left to right, so the latest bucket is bottom-right.

export const ACTIVITY_LEVELS = 4;

/** Parse a strict UTC instant without relying on the host locale or time zone. */
export function calendarOrigin(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value.replace("Z", ".000Z") ? time / 1000 : null;
}

/** Map a value to level 0 (none) through 4 (at or near the peak). */
export function activityLevel(value, peak) {
  if (!(value > 0) || !(peak > 0)) return 0;
  return Math.min(ACTIVITY_LEVELS, Math.max(1, Math.ceil(value / peak * ACTIVITY_LEVELS)));
}

/**
 * @param {Function} h
 * @param {{ cells: { level: number, text: string, empty?: boolean }[], rows: number, tone?: string, label: string }} grid
 */
export function activityGrid(h, { cells, rows, tone = "ok", label }) {
  const grid = h("span", { class: "ccity-activity", role: "img", "aria-label": label, "data-tone": tone });
  grid.style.setProperty("--_cc-rows", String(rows));
  for (const cell of cells) {
    grid.append(h("i", { "data-level": String(cell.level), title: cell.text, ...(cell.empty && { "data-empty": "" }) }));
  }
  return grid;
}

/** The "Less … More" key under a matrix. */
export function activityLegend(h, tone = "ok") {
  const key = h("span", { class: "ccity-activity-legend", "aria-hidden": "true" }, h("span", {}, "Less"));
  const swatches = h("span", { class: "ccity-activity", "data-tone": tone });
  swatches.style.setProperty("--_cc-rows", "1");
  for (let level = 0; level <= ACTIVITY_LEVELS; level++) swatches.append(h("i", { "data-level": String(level) }));
  key.append(swatches, h("span", {}, "More"));
  return key;
}

/** Simulation clock text for a bucket start, such as "Day 3 06:00". */
export function activityClock(seconds, step = 60) {
  const day = Math.floor(seconds / 86400) + 1, rest = ((seconds % 86400) + 86400) % 86400;
  const pad = n => String(Math.floor(n)).padStart(2, "0");
  const time = `${pad(rest / 3600)}:${pad(rest % 3600 / 60)}${step < 60 ? `:${pad(rest % 60)}` : ""}`;
  return step >= 86400 && rest === 0 ? `Day ${day}` : `Day ${day} ${time}`;
}

/** Human bucket width, such as "15 minutes". */
export function activitySpan(seconds) {
  for (const [size, unit] of /** @type {[number, string][]} */ ([[604800, "week"], [86400, "day"], [3600, "hour"], [60, "minute"], [1, "second"]])) {
    if (seconds % size === 0) {
      const n = seconds / size;
      return `${n} ${unit}${n === 1 ? "" : "s"}`;
    }
  }
  return `${seconds} seconds`;
}
