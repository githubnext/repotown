import { dialogChip } from "./dialog.js";

export function createUserPicker(h, label, onChange) {
  const group = h("div", { class: "ccity-is-chips", role: "group", "aria-label": label });
  function render(choices, selected, selectedName = selected) {
    const multiple = Array.isArray(selected);
    const ids = new Set(multiple ? selected : [selected]);
    const users = new Map(choices);
    for (const id of ids) if (!users.has(id)) users.set(id, multiple ? `Remove unavailable ${id}` : selectedName);
    group.replaceChildren(...[...users].map(([id, name]) => dialogChip(h, name, ids.has(id), "", () => onChange(id))));
  }
  return { nodes: [h("h3", {}, label), group], group, render };
}
