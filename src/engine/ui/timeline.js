import { withImages } from "./images.js";
import { OCTICONS, octiconSvg } from "../octicons.js";

export function createTimeline(h, { label = "Timeline", empty = "No activity recorded yet." } = {}) {
  const el = h("section", { class: "ccity-is-timeline", "aria-label": label, hidden: true });
  let entries = [];
  function item(entry) {
    const icon = Object.hasOwn(OCTICONS, entry.icon) ? entry.icon : entry.body ? "comment" : "clock";
    const marker = h("span", { class: "ccity-timeline-marker", "aria-hidden": "true" },
      octiconSvg(el.ownerDocument, OCTICONS[icon], "currentColor"));
    const time = entry.time ? h(entry.dateTime ? "time" : "span",
      { class: "ccity-timeline-time", ...(entry.dateTime && { dateTime: entry.dateTime }) }, entry.time) : null;
    const body = entry.content != null ? entry.content : entry.body ? withImages(h, entry.body) : null;
    return h("li", {}, marker, h("div", { class: "ccity-timeline-entry" },
      h("div", { class: "ccity-timeline-heading" }, entry.text, time ? " \u00b7 " : null, time),
      body != null ? h("div", { class: "ccity-timeline-body" }, body) : null));
  }
  function render(items, { loading = false, error = "" } = {}) {
    entries = items ?? [];
    el.replaceChildren(entries.length
      ? h("ol", { role: "list" }, ...entries.map(item))
      : h("p", { class: "ccity-wf-hint", role: !loading && error ? "alert" : "status" },
        loading ? "Loading activity\u2026" : error ? "Activity unavailable." : empty));
  }
  return { el, render, append(entry, limit) {
    const next = [...entries, entry];
    render(limit == null ? next : limit <= 0 ? [] : next.slice(-limit));
  } };
}
