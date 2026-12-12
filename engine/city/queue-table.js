"use strict";

function createQueueTable({ h, octicon, world, readOnly, onOpen, onClose, onChange, onDispatch }) {
  let id = null, selected = null, returnFocus = null, previous = [];
  const heading = h("h2", {}), count = h("p", { class: "ccity-wf-meta" });
  const close = h("button", { type: "button", class: "ccity-wf-x", "aria-label": "Close work queue (Escape)" }, octicon("x", "currentColor"));
  const inventory = h("div", { class: "ccity-wf-recipes", role: "group", "aria-label": "Waiting work" });
  const detail = h("div", { class: "ccity-wf-table" });
  const agent = h("select", { "aria-label": "Agent factory" });
  const dispatch = h("button", { type: "button" }, octicon("zap", "currentColor"), "Dispatch");
  const cancel = h("button", { type: "button" }, octicon("x-circle", "currentColor"), "Cancel work");
  const status = h("span", { class: "ccity-wf-status", role: "status" });
  const el = h("div", { class: "ccity-wf ccity-queue", role: "dialog", "aria-modal": "true", "data-table": "queue", hidden: true },
    h("div", { class: "ccity-wf-head" }, h("div", {}, heading, count), close), inventory, detail,
    h("div", { class: "ccity-wf-foot" }, ...(readOnly ? ["Read only"] : [agent, dispatch, cancel]), status));

  function review() {
    const pool = world.model.byId.get(id), item = pool.items.find(i => i.id === selected);
    for (const card of inventory.children) card.setAttribute("aria-pressed", String(card.dataset.item === selected));
    const factory = world.model.byId.get(agent.value);
    const target = world.model.byId.get(item?.target || factory?.for);
    detail.replaceChildren(h("h3", {}, item ? item.title : pool.count ? "Select a crate" : "Queue empty"));
    if (item) detail.append(h("span", {}, target ? `Target: ${target.ref || target.id} · ${target.label}` : "No target"));
    if (!readOnly && !factory) detail.append(h("p", {}, agent.disabled ? "Build an agent factory to dispatch work." : "Select an agent factory."));
    dispatch.disabled = !item || !factory;
    cancel.disabled = !item;
  }
  function refresh() {
    if (!id) return;
    const pool = world.model.byId.get(id);
    if (pool?.kind !== "queue") return api.close();
    heading.textContent = pool.label;
    el.setAttribute("aria-label", `Work queue: ${pool.label}`);
    count.textContent = `Work queue · ${pool.count} waiting`;
    const choice = agent.value || pool.agent;
    const agents = world.model.entities.filter(e => e.kind === "agent");
    if (agent.options.length !== agents.length || agents.some((e, i) => agent.options[i].value !== e.id || agent.options[i].textContent !== e.label)) {
      agent.replaceChildren(...agents.map(e => h("option", { value: e.id }, e.label)));
      if (choice) agent.value = choice;
    }
    agent.disabled = !agents.length;
    if (previous.length === pool.count && previous.every((item, i) => item.id === pool.items[i].id && item.title === pool.items[i].title)) return review();
    previous = pool.items;
    if (!pool.items.some(i => i.id === selected)) selected = null;
    const focused = inventory.contains(el.ownerDocument.activeElement);
    inventory.replaceChildren(...pool.items.map((item, i) => {
      const card = h("button", { type: "button", class: "ccity-wf-card", "data-item": item.id },
        h("span", { class: "ccity-wf-item" }, octicon("package", "currentColor")),
        h("strong", {}, item.title), h("small", {}, `${i + 1} · ${item.id}`));
      card.addEventListener("click", () => { selected = item.id; status.textContent = ""; review(); });
      return card;
    }));
    review();
    if (focused) focusCard();
  }
  function focusCard() {
    (inventory.querySelector("[aria-pressed=true]") || inventory.firstElementChild || close).focus({ preventScroll: true });
  }
  function act(send) {
    if (readOnly || !selected) return;
    const item = selected;
    const ok = send ? world.dispatchWork(id, item, agent.value) : world.cancelWork(id, item);
    if (send) onDispatch(ok);
    status.textContent = ok ? `${send ? "Dispatched" : "Cancelled"} ${item}` :
      send ? "Dispatch declined. Check the factory queue and city budget." : "Work no longer waiting.";
    onChange();
    if (ok) focusCard();
  }
  const api = {
    el, kind: "queue", get id() { return id; }, refresh, cancel: () => false,
    open(next) {
      const pool = world.model.byId.get(next);
      if (pool?.kind !== "queue") return false;
      if (!id) { returnFocus = el.ownerDocument.activeElement; onOpen(pool); }
      id = next; selected = pool.items[0]?.id ?? null;
      agent.replaceChildren(); status.textContent = ""; el.hidden = false;
      refresh(); focusCard();
      return true;
    },
    close() {
      if (!id) return;
      id = null; el.hidden = true;
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null; onClose();
    },
  };
  agent.addEventListener("change", review);
  close.addEventListener("click", api.close);
  dispatch.addEventListener("click", () => act(true));
  cancel.addEventListener("click", () => act(false));
  return api;
}

module.exports = { createQueueTable };
