// Descriptions only. The viewer and Clover own key handling and focus.
import { keyLabel } from "../dom.js";
import shortcuts from "./shortcuts.json" with { type: "json" };
export { shortcuts };

const entries = Object.values(shortcuts);
export function controls(win) {
  return entries.map(({ key, description }) => `${keyLabel(key, win)}: ${description}`).join(" · ");
}
export const canvasControls = entries.filter(entry => "canvas" in entry && entry.canvas).map(({ key, description }) => `${key} to ${description}`).join(", ");

export function shortcutHint(command, title = "", win = globalThis) {
  const { key, description } = shortcuts[command];
  return `${title || description[0].toUpperCase() + description.slice(1)} (${keyLabel(key, win)})`;
}
