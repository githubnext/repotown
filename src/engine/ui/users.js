import { dialogChip } from "./dialog.js";

export function createUserPicker(h, label, onChange, avatar = () => null) {
  const group = h("div", { class: "ccity-is-chips", role: "group", "aria-label": label });
  function render(choices, selected, selectedName = selected) {
    const multiple = Array.isArray(selected);
    const ids = new Set(multiple ? selected : selected ? [selected] : []);
    const users = new Map(choices);
    for (const id of ids) if (!users.has(id)) users.set(id, multiple ? `Remove unavailable ${id}` : selectedName);
    group.replaceChildren(...[...users].map(([id, name]) => {
      const chip = dialogChip(h, name, ids.has(id), "", () => onChange(id));
      const face = avatar(id);
      if (face) chip.prepend(face);
      return chip;
    }));
  }
  return { nodes: [h("h3", {}, label), group], render };
}
