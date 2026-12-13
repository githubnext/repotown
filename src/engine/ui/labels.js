import { dialogChip } from "./dialog.js";

export function createLabels(h, onChange) {
  const group = h("div", { class: "ccity-is-chips", role: "group", "aria-label": "Labels" });
  function render(offered, selected) {
    const colors = new Map(offered.map(label => [label.name, label.color]));
    // Keep assigned labels selectable even when they are no longer offered.
    const names = [...new Set([...colors.keys(), ...selected])];
    group.replaceChildren(...names.map(name => {
      const pressed = selected.includes(name);
      return dialogChip(h, name, pressed, colors.get(name), () => {
        onChange(pressed ? selected.filter(item => item !== name) : [...selected, name]);
      });
    }));
  }
  return { nodes: [h("h3", {}, "Labels"), group], render };
}
