const types = [
  ["Issue", "Issues", "issue-opened"], ["PullRequest", "Pull requests", "git-pull-request"],
  ["Discussion", "Discussions", "comment"], ["Release", "Releases", "rocket"],
  ["CheckSuite", "Checks", "workflow"], ["Commit", "Commits", "git-commit"],
];
const reasons = [
  ["review_requested", "Review requests", "eye"], ["mention", "Mentions", "comment"],
  ["team_mention", "Team mentions", "comment"], ["assign", "Assignments", "issue-opened"],
  ["ci_activity", "CI activity", "workflow"], ["comment", "Comments", "comment"],
  ["subscribed", "Watching", "bell"], ["author", "Author", "git-commit"],
];

function matches(rule, item) {
  return (rule.types.length || rule.reasons.length || rule.title) &&
    (!rule.types.length || rule.types.includes(item.type)) &&
    (!rule.reasons.length || rule.reasons.includes(item.reason)) &&
    item.title.toLowerCase().includes(rule.title.toLowerCase());
}

export function notificationFilter({ h, host, octicon, town, items, apply }) {
  const key = `repotown.notifications:${town.host}/${town.name}`;
  const empty = () => ({ types: [], reasons: [], title: "" });
  const win = host.ownerDocument.defaultView;
  let rule = empty(), draft, dialog, preview;
  const recipes = h("div", { class: "ccity-wf-jobs", role: "group", "aria-label": "Filter recipes" });
  try {
    const saved = JSON.parse(win.sessionStorage.getItem(key));
    const valid = list => Array.isArray(list) && list.every(value => typeof value === "string" && value.length <= 50);
    if (saved && valid(saved.types) && valid(saved.reasons) && typeof saved.title === "string" && saved.title.length <= 180) rule = saved;
  } catch { console.warn("Could not load the notification filter for this tab."); }

  function inventory(field, label, blocks) {
    const selected = draft[field];
    const row = h("div", { class: "ccity-wf-jobs", role: "group", "aria-label": label });
    const values = new Set([...selected, ...items().map(item => item[field === "types" ? "type" : "reason"])]);
    const extra = [...values].filter(value => value && !blocks.some(([id]) => id === value));
    for (const [value, name, icon] of [...blocks, ...extra.map(value => [value, value, "bell"])]) {
      const mark = h("span", { class: "ccity-wf-item" });
      const block = h("button", { type: "button", class: "ccity-wf-chip" }, mark, name);
      function paint() {
        const picked = selected.includes(value);
        block.setAttribute("aria-pressed", String(picked));
        mark.replaceChildren(octicon(picked ? "check-circle" : icon, "currentColor"));
      }
      paint();
      block.onclick = () => {
        const index = selected.indexOf(value);
        if (index < 0) selected.push(value);
        else selected.splice(index, 1);
        paint();
        preview();
      };
      row.append(block);
    }
    return h("div", {}, h("h3", {}, label), row);
  }

  function edit() {
    const count = h("strong", { role: "status" }), sample = h("ul");
    const title = h("input", { type: "text", class: "ccity-wf-search", maxLength: 180, value: draft.title,
      placeholder: "Any title", oninput() { draft.title = title.value.trim(); preview(); } });
    preview = () => {
      const all = items(), hidden = all.filter(item => matches(draft, item));
      count.textContent = `Would hide ${hidden.length} of ${all.length} notifications`;
      sample.replaceChildren(...hidden.slice(0, 3).map(item => h("li", {}, item.title)));
    };
    dialog.replaceChildren(
      h("div", { class: "ccity-wf-head" }, h("div", {}, h("h2", {}, "Craft a notification filter"),
        h("p", { class: "ccity-wf-meta" }, "Hide matches in this tab only. GitHub stays unchanged.")),
        h("button", { type: "button", class: "ccity-wf-x", "aria-label": "Cancel filter", onclick: () => dialog.close() }, octicon("x", "currentColor"))),
      h("div", { class: "ccity-notice-ingredients ccity-wf-panel" },
        h("div", {}, h("h3", {}, "Recipes"), recipes),
        h("div", { class: "ccity-wf-table ccity-wf-panel" },
          h("p", { class: "ccity-wf-meta" }, "Pick any blocks in a row. A notification must match every row you use."),
          inventory("types", "Type", types), inventory("reasons", "Reason", reasons),
          h("label", {}, "Title contains", title)),
        h("div", { class: "ccity-wf-table" }, octicon("bell", "currentColor"), count, sample)),
      h("div", { class: "ccity-wf-foot" },
        h("button", { type: "button", onclick() { draft = empty(); edit(); dialog.querySelector(".ccity-wf-foot button").focus(); } }, "Reset"),
        h("button", { type: "button", onclick: () => dialog.close() }, "Cancel"),
        h("button", { type: "button", class: "ccity-wf-save", onclick: save }, "Apply filter")));
    preview();
  }

  function save() {
    rule = draft;
    try {
      if (active()) win.sessionStorage.setItem(key, JSON.stringify(rule));
      else win.sessionStorage.removeItem(key);
    } catch { console.warn("Notification filter applied but could not be saved for this tab."); }
    dialog.close();
    apply();
  }
  const active = () => !!(rule.types.length || rule.reasons.length || rule.title);
  return {
    active, hides: item => matches(rule, item),
    setRecipes(filters) {
      recipes.replaceChildren(...filters.map(({ label, types = [], reasons = [], titleContains = "" }) =>
        h("button", { type: "button", onclick() {
          draft = { types: [...types], reasons: [...reasons], title: titleContains.trim() };
          edit();
          dialog.querySelector("input").focus();
          dialog.querySelector("[role=status]").scrollIntoView({ block: "nearest" });
        } }, octicon("book", "currentColor"), label)));
    },
    open() {
      draft = structuredClone(rule);
      dialog = h("dialog", { class: "ccity-wf ccity-notice-filter", "data-table": "notifications",
        "aria-label": "Craft a notification filter", onkeydown: e => e.stopPropagation(),
        onclose: e => {
          e.target.remove();
          if (dialog === e.target) {
            dialog = preview = draft = null;
            host.querySelector(".ccity-notice-edit")?.focus();
          }
        } });
      host.append(dialog);
      edit();
      dialog.showModal();
    },
    refresh() { if (dialog?.open) preview(); },
    close() { dialog?.close(); },
  };
}
