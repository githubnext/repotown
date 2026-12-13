import { dialogChip } from "./dialog.js";

export function createUserPicker(h, label, onChange) {
  const group = h("div", { class: "ccity-is-chips", role: "group", "aria-label": label });
  function render(choices, selected, selectedName = selected) {
    const users = choices.some(([id]) => id === selected) ? choices : [...choices, [selected, selectedName]];
    group.replaceChildren(...users.map(([id, name]) => dialogChip(h, name, selected === id, "", () => onChange(id))));
  }
  return { nodes: [h("h3", {}, label), group], render };
}
