// Descriptions only. The viewer and Clover own key handling and focus.
import shortcuts from "./shortcuts.json" with { type: "json" };
export { shortcuts };

const entries = Object.values(shortcuts);
export const controls = entries.map(({ key, description }) => `${key}: ${description}`).join(" · ");
export const canvasControls = entries.filter(entry => "canvas" in entry && entry.canvas).map(({ key, description }) => `${key} to ${description}`).join(", ");

export function shortcutHint(command, title = "") {
  const { key, description } = shortcuts[command];
  return `${title || description[0].toUpperCase() + description.slice(1)} (${key})`;
}
