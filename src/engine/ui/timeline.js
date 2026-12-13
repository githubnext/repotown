import { withImages } from "./images.js";

export function createTimeline(h) {
  const el = h("section", { class: "ccity-is-timeline", "aria-label": "Timeline", hidden: true });
  let entries = [];
  function render(items, { loading = false, error = "" } = {}) {
    entries = items ?? [];
    el.replaceChildren(entries.length
      ? h("ol", { role: "list" }, ...entries.map(entry =>
        h("li", {}, h("span", {}, entry.text), ...(entry.time ? [h("small", {}, entry.time)] : []),
          ...(entry.body ? [h("p", {}, withImages(h, entry.body))] : []))))
      : h("p", { class: "ccity-wf-hint" }, loading ? "Loading activity\u2026" : error ? "Activity unavailable." : "No activity recorded yet."));
  }
  return { el, render, append(entry, limit) { render([...entries, entry].slice(-limit)); } };
}
