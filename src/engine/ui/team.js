import { AVATARS, HALL, MAX_PEOPLE } from "../catalog.js";
import { createEditor } from "../editor.js";
import { bindTabs } from "./dialog.js";

export function teamProfile({ h, world, who, editPlaybooks, editable, pickIcon }) {
  const action = h("button", { type: "button", class: "ccity-wf-save", "data-act": "run" });
  const blocks = new Map();
  let members = [], next = 0;
  const manage = () => editable && world.canManageTeam;
  const name = p => p.id && p.id !== p.avatar ? `${who(p.avatar)} (${p.id})` : who(p.avatar);
  const add = person => {
    const key = `npc:${next++}`;
    blocks.set(key, person);
    return key;
  };
  const changes = () => ({
    removed: [...blocks].filter(([key, p]) => p.id && !members.includes(key)).map(([, p]) => p.id),
    added: members.filter(key => !blocks.get(key).id),
  });
  function inventory() {
    // Keep stable block keys while the simulation adds or retires coding agents.
    const people = new Map(world.model.people.map(p => [p.id, p]));
    for (const [key, person] of blocks) {
      if (!person.id) continue;
      if (people.has(person.id)) blocks.set(key, people.get(person.id));
      else blocks.delete(key);
      people.delete(person.id);
    }
    members = members.filter(key => blocks.has(key));
    for (const p of people.values()) members.push(add(p));
    const available = new Set();
    for (const [key, p] of blocks) {
      if (p.id || members.includes(key)) continue;
      if (available.has(p.avatar)) blocks.delete(key);
      else available.add(p.avatar);
    }
    for (const avatar of AVATARS) if (!available.has(avatar)) add({ kind: "person", avatar });
    return Object.fromEntries([...blocks].map(([key, p]) => [key.slice(4),
      [name(p), "agent", "ok", world.isAway?.(p.id) ? "Away" : p.label || "New idle contributor"]]));
  }
  return {
    kind: "hall", home: "craft", inventory,
    icon: key => pickIcon(blocks.get(key)),
    inInventory: key => !members.includes(key),
    locked(key) {
      const { id } = blocks.get(key);
      return !editable || !!id && !world.playbooks.roster().includes(id);
    },
    groups: { npc: ["NPCs", "Available residents", {}, "agent"] },
    stations: [{ id: "craft", size: 9, cols: 3, grow: true, groups: ["npc"], one: [],
      read: spec => spec.members, write: list => ({ members: list }),
      available: key => blocks.has(key) && (manage() || members.includes(key)) }],
    spec: () => ({ members }),
    set(_world, _id, spec) {
      if (spec.members.length > MAX_PEOPLE) throw new Error(`Team limit: ${MAX_PEOPLE}`);
      const roster = world.playbooks.roster();
      for (const key of members) {
        const p = blocks.get(key);
        if (!spec.members.includes(key) && (!manage() || p.id && !roster.includes(p.id)))
          throw new Error(`${name(p)} cannot leave this team.`);
      }
      members = spec.members;
    },
    yaml: key => blocks.get(key)?.id || "New NPC",
    lore: (_key, about) => about,
    meta: () => [], counts: () => ({}),
    sentence() {
      const { added, removed } = changes();
      if (added.length || removed.length) {
        const summary = [];
        if (added.length) summary.push(`Add ${added.length} ${added.length === 1 ? "NPC" : "NPCs"}`);
        if (removed.length) summary.push(`Remove ${removed.length} ${removed.length === 1 ? "NPC" : "NPCs"} and their assignments`);
        return [summary.join(" · ")];
      }
      if (members.length) return [];
      return [manage() ? "Pick an NPC from the inventory to build your team." : "No team members."];
    },
    status(_world, _id, held) {
      const person = blocks.get(held), { added, removed } = changes();
      const dirty = !!(added.length || removed.length);
      const edit = !dirty && person?.id && editable && world.playbooks.roster().includes(person.id);
      const title = edit ? `Edit playbooks for ${name(person)}` : dirty ? "Apply team changes" : "Pick up a teammate to edit playbooks";
      return { edit, title, disabled: !edit && (!dirty || !!held), dirty, held };
    },
    statusText: (_e, s) => !editable ? "Read only" : s.held && !s.edit ? "Choose a slot or press Escape to put the tile back." :
      s.dirty ? "Apply changes before editing playbooks." :
      "Pick up a teammate and select the book to edit playbooks.",
    result(_e, s) {
      return { oct: s.dirty ? "check-circle" : "book", tint: "ok", title: s.title,
        aria: s.dirty || s.edit ? `Team result slot: ${s.title}` : s.title, disabled: s.disabled };
    },
    dispatch(_world, _e, held) {
      if (held) {
        const ok = editPlaybooks(blocks.get(held).id);
        return { ok, note: ok ? "" : "This teammate is unavailable." };
      }
      const { removed, added } = changes();
      try {
        const ids = world.updateTeam(removed, added.map(key => blocks.get(key).avatar));
        added.forEach((key, i) => blocks.set(key, world.model.byId.get(ids[i])));
      } catch (error) { return { ok: false, note: error.message }; }
      return { ok: true, note: "Team updated." };
    },
    panels: () => ({ settings: [], action, fill(_spec, s) {
      action.hidden = !s.dirty && !s.edit;
      action.disabled = s.disabled;
      action.textContent = s.edit ? "Edit playbooks" : s.title;
      action.setAttribute("aria-label", s.title);
    } }),
  };
}

function teamPanel(env) {
  const { h, world, editable, sync } = env;
  const team = h("section", { "data-table": "team" });
  const profile = teamProfile(env);
  function update() { table.setBlocks("npc", profile.inventory()); }
  const table = createEditor({ ...env, embedded: profile, readOnly: !editable,
    onOpen: null, onChange: update, onDispatch(ok) { if (ok) { update(); sync(); } } }, profile);
  table.setTabs(new Map([["hall.craft", { title: "Team", icon: "agent",
    hint: editable && world.canManageTeam ? "Drag between team and inventory, or Shift-click to add or remove an NPC." : "" }]]));
  team.append(table.el);
  team.onkeydown = event => {
    if (event.key === "Escape" && table.cancel()) { event.preventDefault(); event.stopPropagation(); }
  };
  let previous;
  function refresh() {
    if (team.hidden) return;
    const key = JSON.stringify(world.model.people.map(p => [p.id, p.avatar, p.label, world.isAway?.(p.id)]));
    if (previous === key) return;
    previous = key;
    update();
    if (!table.id) table.open(HALL);
  }
  return { team, refresh };
}

export function inspectorTabs(env, content, hall, people, simulator, files) {
  const { h, prefix, inspectorLabel } = env;
  const tabs = h("div", { class: "ccity-wf-tabs", role: "tablist", "aria-label": hall ? "Town Hall" : inspectorLabel || "Pull request" });
  const team = hall && people ? teamPanel(env) : null;
  const panels = [];
  function add(label, panel) {
    const id = `${prefix}-${label.toLowerCase()}`;
    panels.push(panel);
    panel.id = `${id}-panel`;
    panel.setAttribute("role", "tabpanel");
    tabs.append(h("button", { type: "button", id, role: "tab" }, label));
  }
  if (simulator) add("Simulator", simulator.panel);
  if (team) add("Team", team.team);
  if (files && simulator) add("Files", files);
  add(hall ? "Code" : "Details", content);
  if (files && !simulator) add("Files", files);
  function refresh() {
    team?.refresh();
    simulator?.refresh();
  }
  const select = bindTabs(tabs, panels, refresh);
  select(0);
  return { tabs, panels, refresh, showCode: () => select(panels.length - 1) };
}
