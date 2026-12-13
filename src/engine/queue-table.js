function createQueueTable({ h, octicon, world, tableHeader, readOnly, onOpen, onClose, onChange, onDispatch }) {
  let id = null, selected = null, returnFocus = null, previous = [];
  let rows, subtitle;
  const count = h("p", { class: "ccity-wf-meta" });
  const close = h("button", { type: "button", class: "ccity-wf-x", "aria-label": "Close work queue (Escape)" }, octicon("x", "currentColor"));
  const header = tableHeader(null, close, count);
  const inventory = h("div", { class: "ccity-wf-recipes", role: "group", "aria-label": "Waiting work" });
  const detail = h("div", { class: "ccity-wf-table" });
  const dispatch = h("button", { type: "button" }, octicon("zap", "currentColor"), "Dispatch");
  const cancel = h("button", { type: "button" }, octicon("x-circle", "currentColor"), "Cancel work");
  const status = h("span", { class: "ccity-wf-status", role: "status" });
  const el = h("div", { class: "ccity-wf ccity-queue", role: "dialog", "aria-modal": "true", "data-table": "queue", hidden: true },
    header.el, inventory, detail,
    h("div", { class: "ccity-wf-foot" }, ...(readOnly ? ["Read only"] : [dispatch, cancel]), status));

  function workflow(pool) {
    const agent = world.model.byId.get(pool.agent);
    return agent?.kind === "agent" && !agent.lab ? agent : null;
  }
  function crateFacts(item, index, factory) {
    const target = world.model.byId.get(item.target || factory?.for);
    return { crateId: item.id, crateTitle: item.title, cratePosition: index + 1, crateWorkflow: factory?.label,
      crateTarget: target ? `${target.ref || target.id} · ${target.label}` : null };
  }
  function review() {
    const pool = world.model.byId.get(id), index = pool.items.findIndex(i => i.id === selected);
    const item = pool.items[index], factory = workflow(pool);
    for (const card of inventory.children) card.setAttribute("aria-pressed", String(card.dataset.item === selected));
    detail.replaceChildren(h("h3", {}, item ? item.title : pool.count ? "Select a crate" : "Queue empty"));
    if (item) {
      for (const { type, label, value, title } of rows(crateFacts(item, index, factory))) {
        if (value === "") continue;
        detail.append(h(type === "field" ? "span" : "p", { title: title ?? "" },
          label == null ? "" : `${label}: `, String(value)));
      }
    }
    if (item && !readOnly && !factory) detail.append(h("p", {}, "This queue has no workflow configured for dispatch."));
    dispatch.disabled = !item || !factory;
    cancel.disabled = !item;
  }
  function refresh() {
    if (!id) return;
    const pool = world.model.byId.get(id);
    if (pool?.kind !== "queue") return api.close();
    header.render(pool);
    el.setAttribute("aria-label", `Work queue: ${pool.label}`);
    count.textContent = `Work queue · ${pool.count} waiting`;
    const factory = workflow(pool);
    const caption = (item, i) => String(subtitle(crateFacts(item, i, factory)));
    if (previous.length === pool.count && previous.every((item, i) => item.id === pool.items[i].id && item.title === pool.items[i].title)) {
      pool.items.forEach((item, i) => {
        const small = inventory.children[i].lastElementChild, text = caption(item, i);
        if (small.textContent !== text) small.textContent = text;
      });
      return review();
    }
    previous = pool.items;
    if (!pool.items.some(i => i.id === selected)) selected = null;
    const focused = inventory.contains(el.ownerDocument.activeElement);
    inventory.replaceChildren(...pool.items.map((item, i) => {
      const card = h("button", { type: "button", class: "ccity-wf-card", "data-item": item.id },
        h("span", { class: "ccity-wf-item" }, octicon("package", "currentColor")),
        h("strong", {}, item.title), h("small", {}, caption(item, i)));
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
    const ok = send ? world.dispatchWork(id, item) : world.cancelWork(id, item);
    if (send) onDispatch(ok);
    status.textContent = ok ? `${send ? "Dispatched" : "Cancelled"} ${item}` :
      send ? "Dispatch declined. Check the factory queue and city budget." : "Work no longer waiting.";
    onChange();
    if (ok) focusCard();
  }
  const api = {
    el, kind: "queue", get id() { return id; }, refresh, cancel: () => false,
    setViews(reviewRows, cardSubtitle) { rows = reviewRows; subtitle = cardSubtitle; refresh(); },
    open(next) {
      const pool = world.model.byId.get(next);
      if (pool?.kind !== "queue") return false;
      if (!id) { returnFocus = el.ownerDocument.activeElement; onOpen(pool); }
      id = next; selected = pool.items[0]?.id ?? null;
      status.textContent = ""; el.hidden = false;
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
  close.addEventListener("click", api.close);
  dispatch.addEventListener("click", () => act(true));
  cancel.addEventListener("click", () => act(false));
  return api;
}

export { createQueueTable };
