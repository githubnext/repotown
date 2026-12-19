import { rows } from "../query.js";

const CARD_KINDS = ["issue", "pull", "agent"];
const KIND_NAMES = { issue: "issue", pull: "pull request", agent: "agentic workflow" };

const workflowHints = {
  execution: "Agentic workflows running now",
  adoption: "Percentage of decided outputs adopted by people or by rule",
  delivery: "Safe outputs applied at their destination",
};

function workflowCards(metric, model, { running, adoption }) {
  const items = [];
  for (const item of model.entities) {
    if (item.kind !== "agent" || item.lab) continue;
    if (metric === "execution") {
      if (running(item)) items.push({ ...item, ref: "Running", detail: "Running now" });
      continue;
    }
    const stats = adoption(item.id);
    if (!stats?.delivered) continue;
    const { delivered, rate, adopted, rejected, pending, unknown } = stats;
    if (metric === "delivery") {
      items.push({ ...item, ref: String(delivered), detail: `${delivered} delivered, ${pending} pending adoption, ${unknown} unknown`, score: delivered });
    } else if (rate != null) {
      const ref = `${Math.round(rate * 100)}%`;
      items.push({ ...item, ref, detail: `${ref} adopted (${adopted} adopted, ${rejected} rejected)`, score: rate });
    }
  }
  return metric === "execution" ? items : items.sort((a, b) => b.score - a.score);
}

// Queries describe repository state, never edits. Give each card to the first
// matching query, then the first matching label, then the unassigned column.
// Query columns may also list agentic workflows to track their runs.
export function projectColumns(project, model, database, workflows) {
  const claimed = new Set();
  let db;
  const columns = project.columns.map(column => {
    if (column.workflow) return { ...column, items: workflowCards(column.workflow, model, workflows) };
    const matches = column.compiled && rows(column.compiled, db ??= database());
    const items = [];
    if (column.query) for (const { id } of matches) {
      const item = model.byId.get(id);
      if (claimed.has(id) || !CARD_KINDS.includes(item?.kind)) continue;
      claimed.add(id);
      items.push(item);
    }
    return { ...column, items, accepts: column.accept && new Set(matches.map(row => row.id)) };
  });
  const fallback = columns.find(column => column.label === null);
  for (const item of model.entities) {
    if (item.kind !== "issue" || item.state !== "open" || claimed.has(item.id)) continue;
    const labels = item.labels.map(label => label.toLowerCase());
    const match = columns.find(column => column.label && labels.includes(column.label.toLowerCase()));
    (match ?? fallback)?.items.push(item);
  }
  return columns;
}

export function projectBoard({ h, panels, tools, status, close, model, database, sync, canEdit, editLabels, inspect, icon, octicon, running, adoption }, project) {
  const columnsNow = current => projectColumns(project, current ?? model(), database, { running, adoption });
  let dragging = null, queryError = false;
  const cards = new Map();
  const lanes = project.columns.map(column => {
    const count = h("span", { class: "ccity-project-count" });
    const list = h("ul", { "aria-label": column.title });
    const hint = workflowHints[column.workflow] ?? column.query ?? (column.label ? `Label: ${column.label}` : "No project label");
    const lane = h("section", { "data-column": column.id, "aria-label": column.title },
      h("h3", { title: hint }, octicon(column.workflow ? "workflow-ai" : column.query ? "search" : "tag", "currentColor"), column.title, count), list);
    lane.addEventListener("dragover", event => {
      if (!dragging?.targets.includes(column.id)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      lane.setAttribute("data-drop", "");
    });
    lane.addEventListener("dragleave", event => {
      if (!lane.contains(event.relatedTarget)) lane.removeAttribute("data-drop");
    });
    lane.addEventListener("drop", event => {
      if (!dragging) return;
      event.preventDefault();
      const { id } = dragging;
      endDrag();
      move(id, column.id);
    });
    panels.append(lane);
    return { lane, list, count };
  });
  function endDrag() {
    dragging = null;
    for (const { lane } of lanes) lane.removeAttribute("data-drop");
  }
  function tool(label, name, onclick) {
    return h("button", { type: "button", title: label, "aria-label": label, onclick }, octicon(name, "currentColor"));
  }
  const scroll = direction => panels.scrollBy({ left: direction * (lanes[1].lane.offsetLeft - lanes[0].lane.offsetLeft) });
  const previous = tool("Previous column", "arrow-right", () => scroll(-1));
  const next = tool("Next column", "arrow-right", () => scroll(1));
  tools.append(previous, next, tool("Close project", "x", close));
  function layout() {
    const end = panels.scrollWidth - panels.clientWidth;
    previous.hidden = next.hidden = end <= 0 || lanes.length === 1;
    previous.disabled = panels.scrollLeft <= 1;
    next.disabled = panels.scrollLeft >= end - 1;
  }

  function destinations(columns, from, id) {
    if (!("label" in from) || !canEdit()) return [];
    return columns.filter(to => "label" in to && from !== to && (!to.accepts || to.accepts.has(id)));
  }
  function move(id, destination) {
    try {
      sync();
      if (!lanes[0].lane.isConnected || !panels.closest("dialog[open]:not([data-collapsed])")) return;
      const current = model(), columns = columnsNow();
      const from = columns.find(column => column.items.some(item => item.id === id));
      const to = from && destinations(columns, from, id).find(column => column.id === destination);
      if (!to) throw new Error("This move is no longer available.");
      const issue = current.byId.get(id);
      const labels = issue.labels.filter(label => !project.labels.has(label.toLowerCase()));
      if (to.label) labels.push(to.label);
      editLabels(id, labels);
      status.textContent = `Moved ${issue.ref || issue.label} to ${to.title}.`;
      const card = cards.get(id)?.node;
      card?.querySelector("button").focus({ preventScroll: true });
      card?.scrollIntoView({ block: "nearest", inline: "nearest" });
    } catch (error) { status.textContent = error.message; }
  }
  function makeCard(item, targets, source) {
    const { id, label, ref, kind, state, labels = [], assignee } = item;
    const name = kind === "agent" ? "" : ref || id;
    const title = kind === "agent" && item.detail ? `${label}: ${item.detail}` : [`${state} ${KIND_NAMES[kind]}${name && ` ${name}`}: ${label}`,
      ...labels, assignee && `@${assignee}`, source && `from ${source}`].filter(Boolean).join(" · ");
    const node = h("li", { "data-card": id, draggable: !!targets.length },
      h("button", { type: "button", title, "aria-label": title, onclick: () => inspect(id) },
        icon(item), h("small", {}, kind === "agent" ? (item.detail ? ref : item.engine) : name), h("span", {}, label)));
    if (targets.length) {
      const select = h("select", { "aria-label": `Move ${ref || label} to column`, title: "Move by replacing project labels" },
        h("option", { value: "", disabled: true, selected: true }, "⋯"),
        targets.map(to => h("option", { value: to.id }, to.title)));
      select.addEventListener("change", () => {
        const target = select.value;
        select.value = "";
        move(id, target);
      });
      node.append(select);
      node.addEventListener("dragstart", event => {
        dragging = { id, targets: targets.map(to => to.id) };
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", ref || id);
      });
      node.addEventListener("dragend", endDrag);
    }
    return node;
  }
  function refresh() {
    let columns, current;
    try { columns = columnsNow(current = model()); }
    catch (error) {
      queryError = true;
      status.textContent = error.message;
      for (const { list, count } of lanes) { list.replaceChildren(); count.textContent = ""; }
      cards.clear();
      return;
    }
    if (queryError) { status.textContent = ""; queryError = false; }
    const remaining = new Set(cards.keys());
    for (const [i, column] of columns.entries()) {
      const { count, list } = lanes[i];
      if (count.textContent !== String(column.items.length)) count.textContent = column.items.length;
      for (const [index, item] of column.items.entries()) {
        const { id, label, ref, state, labels, assignee, agentWorkflow } = item;
        const cardId = column.workflow ? JSON.stringify([column.id, id]) : id;
        remaining.delete(cardId);
        const targets = destinations(columns, column, id);
        const source = agentWorkflow && (current.byId.get(agentWorkflow)?.label ?? agentWorkflow);
        const key = JSON.stringify([item.kind, label, ref, state, item.detail, item.closeReason, labels, assignee, source, item.engine, targets.map(to => to.id)]);
        let card = cards.get(cardId);
        if (card?.key !== key) {
          const node = makeCard(item, targets, source);
          card?.node.remove();
          cards.set(cardId, card = { key, node });
        }
        if (list.children[index] !== card.node) list.insertBefore(card.node, list.children[index] ?? null);
      }
    }
    for (const id of remaining) {
      cards.get(id).node.remove();
      cards.delete(id);
    }
  }
  return { refresh, layout };
}
