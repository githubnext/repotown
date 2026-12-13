import { notificationFilter } from "./notification-filter.js";

const revision = item => `${item.id}:${item.updated}`;
const reasons = new Map([
  ["review_requested", "Review requested"], ["mention", "You were mentioned"],
  ["team_mention", "Team mentioned"], ["assign", "Assigned to you"],
  ["ci_activity", "CI activity"], ["comment", "New comment"],
]);

function age(updated) {
  const minutes = Math.floor((Date.now() - Date.parse(updated)) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

export function notificationCenter({ h, host, bar, on, setBell, octicon, reducedMotion, model, links, inspect }) {
  const doc = host.ownerDocument, win = doc.defaultView;
  const panel = h("section", { class: "ccity-notifications", hidden: true, "aria-label": "GitHub notifications" });
  const status = h("div", { class: "ccity-notice-status", role: "status" });
  host.append(panel, status);
  const bell = () => bar.querySelector(".ccity-bell");
  let previous, unavailable = false, inbox = [], items = [], expanded = false, banner, timer;
  const dismissed = new Set();
  const filter = notificationFilter({ h, host, octicon, town: model(), items: () => inbox, apply() {
    items = inbox.filter(item => !filter.hides(item));
    status.textContent = "";
    render();
  } });

  function close(restore = false) {
    win.clearTimeout(timer);
    expanded = false;
    banner = null;
    panel.hidden = true;
    panel.replaceChildren();
    status.textContent = "";
    updateBell();
    if (restore) bell()?.focus();
  }
  function updateBell() {
    setBell({
      icon: "bell", count: items.length, expanded,
      title: `GitHub notifications: ${items.length} unread${unavailable ? " (refresh unavailable)" : ""}`,
      run() {
        if (expanded) return close(true);
        win.clearTimeout(timer);
        banner = null;
        expanded = true;
        render();
        panel.querySelector(".ccity-notice-open, .ccity-notice-close").focus();
      },
    });
  }
  function dismiss(list) {
    for (const item of list) dismissed.add(revision(item));
    inbox = inbox.filter(item => !dismissed.has(revision(item)));
    items = items.filter(item => !dismissed.has(revision(item)));
    if (!expanded) return close(panel.contains(doc.activeElement));
    render();
    panel.querySelector(".ccity-notice-open, .ccity-notice-close").focus();
  }
  function card(item) {
    const { target, title, updated, reason, type } = item;
    const town = model(), local = town.byId.has(target);
    const [kind, number] = target?.split("-") ?? [];
    const icon = kind === "pull" ? "git-pull-request" : kind === "issue" ? "issue-opened" : "comment";
    const label = reasons.get(reason) || (reason || type).replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
    const meta = h("span", { class: "ccity-notice-meta" }, `${town.name}${number ? ` #${number}` : ""}`,
      h("time", { dateTime: updated, title: new Date(updated).toLocaleString() }, age(updated)));
    const content = [octicon(icon, "currentColor"), h("span", {}, meta, h("strong", {}, title), h("small", {}, label))];
    const attrs = { class: "ccity-notice-open" };
    let body;
    if (local) {
      body = h("button", { ...attrs, type: "button", onclick() { close(true); inspect(target); } }, content);
    } else if (links && town.host) {
      const path = number ? `${town.name}/${kind === "pull" ? "pull" : "issues"}/${number}` : "notifications";
      body = h("a", { ...attrs, href: `${town.host}/${path}`, target: "_blank", rel: "noopener noreferrer",
        title: number ? "Open on GitHub" : "Open GitHub inbox", onclick: () => close(true) }, content);
    } else body = h("div", { ...attrs, tabIndex: 0 }, content);
    return h("article", { class: "ccity-notice" }, body,
      h("button", { type: "button", title: "Dismiss in this town", "aria-label": `Dismiss ${title}`, onclick: () => dismiss([item]) }, octicon("x", "currentColor")));
  }
  function render() {
    updateBell();
    if (!expanded && !banner) return;
    const opening = panel.hidden;
    panel.hidden = false;
    if (expanded) {
      const header = h("header", {}, h("strong", {}, "Notifications"),
        items.length ? h("button", { type: "button", title: "Clear in this town only", onclick: () => dismiss(items) }, "Clear all") : null,
        h("button", { type: "button", class: "ccity-notice-edit", "aria-haspopup": "dialog",
          title: "Craft a notification filter", onclick: filter.open }, octicon("tools", "currentColor"), "Filter"),
        h("button", { type: "button", class: "ccity-notice-close", "aria-label": "Close notifications", onclick: () => close(true) }, octicon("x", "currentColor")));
      panel.replaceChildren(header);
      if (filter.active()) panel.append(h("p", {}, `Filter active: ${inbox.length - items.length} hidden`));
      if (unavailable) panel.append(h("p", {}, "Could not refresh GitHub notifications."));
      panel.append(...items.map(card));
      if (!inbox.length && !unavailable) panel.append(h("p", {}, "No new notifications"));
    } else {
      panel.replaceChildren(card(banner));
      if (items.length > 1) panel.append(h("button", { type: "button", class: "ccity-notice-more",
        onclick: () => bell()?.click() }, `Show all ${items.length} notifications`));
    }
    if (opening && !reducedMotion()) panel.animate([{ opacity: 0, transform: "translateX(24px)" }, { opacity: 1, transform: "none" }], 180);
  }
  function expire() {
    if (panel.matches(":hover, :focus-within")) timer = win.setTimeout(expire, 1000);
    else close();
  }
  on(doc, "pointerdown", e => {
    if (expanded && !panel.contains(e.target) && !bell()?.contains(e.target) && !host.querySelector(".ccity-notice-filter[open]")) close();
  }, true);
  return {
    setRecipes: filter.setRecipes,
    escape() {
      if (panel.hidden) return false;
      close(expanded || panel.contains(doc.activeElement));
      return true;
    },
    update(feed, townChanged) {
      if (!feed) {
        if (!previous && !unavailable) return;
        filter.close();
        close();
        setBell(null);
        previous = undefined;
        unavailable = false;
        inbox = items = [];
        dismissed.clear();
        return;
      }
      const current = new Set(feed.items.map(revision));
      if (!townChanged && unavailable === feed.unavailable && previous?.size === current.size && feed.items.every(item => previous.has(revision(item)))) return;
      unavailable = feed.unavailable;
      for (const key of dismissed) if (!current.has(key)) dismissed.delete(key);
      inbox = feed.items.filter(item => !dismissed.has(revision(item)));
      items = inbox.filter(item => !filter.hides(item));
      filter.refresh();
      // The first successful read is a baseline, not a burst of new alerts.
      const arrivals = previous ? items.filter(item => !previous.has(revision(item))) : [];
      if (!unavailable) previous = current;
      if (arrivals.length) {
        status.textContent = `${arrivals.length} new GitHub notification${arrivals.length === 1 ? "" : "s"}: ${arrivals[0].title}`;
        if (!expanded) {
          banner = arrivals[0];
          win.clearTimeout(timer);
          timer = win.setTimeout(expire, 6000);
        }
      }
      if (banner && !current.has(revision(banner))) return close();
      const focused = panel.contains(doc.activeElement);
      render();
      if (focused) panel.querySelector(".ccity-notice-open, .ccity-notice-close")?.focus();
    },
    destroy() { filter.close(); win.clearTimeout(timer); },
  };
}
