// The issue permit: the form the city opens when the player builds an issue on an empty lot (or presses I). It is
// prefilled from what the issue is about (see suggestIssue), takes a title, label stickers and an assignee, files the
// issue in the world (a zoned plot is staked out on the chosen lot, or in the issues district) and offers the same
// issue as a prefilled GitHub "new issue" link. Clicking an issue's plot opens the issue crafting table to edit its
// details or comment on its timeline.
import { ENGINE_NAMES } from "./catalog.js";
import { textBox } from "./dictation/control.js";
import { CLOSE_REASONS, LABELS, MAX_BODY, MAX_TIMELINE, MAX_TITLE, aboutOf, suggestIssue, newIssueUrl } from "./issues.js";

const ASSIGNEES = [["", "Nobody"], ["mona", "Mona"], ["ducky", "Ducky"], ["copilot", "Copilot"]];
let forms = 0;

/**
 * Creates the permit form. env: { h, octicon, world, tableHeader, links (false hides the GitHub link), onFile(id, issue),
 * onEdit(id, issue, changed), onOpen(), onClose(), assignees, labels, submit }. Returns { el, open(target, lot),
 * edit(id), close(), refresh(), isOpen, editing }. Editing needs world.editIssue or submit. assignees ([[id, name]])
 * replaces the assignee chips. labels() returns the label stickers to offer instead of the default ones, as
 * [{ name, color }], such as a real repository's labels; a new permit drops suggested labels that are not among them. submit(kind, id, issue) ("file" or "edit") saves somewhere else than the world, such as GitHub
 * in a live city (see real.js): it returns a promise of { id, changed } once the world shows the result, null when
 * the player called it off, or rejects with the reason to show. loadIssue(id) reads the body and timeline when they
 * are not part of the city snapshot. postComment(id, body) posts independently of any edits.
 */
function createIssueForm(env) {
  const { h, octicon, world } = env;
  const n = ++forms;
  let draft = suggestIssue(null);
  let initial = draft;
  let lot = null, returnFocus = null, error = "", editing = null, busy = false, opening = 0;
  let loading = false, loadError = "", originalBody = "";
  let posting = false, timeline = [];
  const choices = env.assignees || ASSIGNEES;
  const offered = () => env.labels ? env.labels() : Object.entries(LABELS).map(([name, color]) => ({ name, color }));
  const about = h("p", { class: "ccity-is-about" });
  const close = h("button", { type: "button", class: "ccity-wf-x", title: "Cancel (Escape)", "aria-label": "Cancel the issue (Escape)" }, octicon("x", "currentColor"));
  const header = env.tableHeader(`ccity-is-title-${n}`, close, about);
  const title = h("input", { type: "text", id: `ccity-is-name-${n}`, class: "ccity-is-name", maxlength: String(MAX_TITLE), required: "", autocomplete: "off", placeholder: "What needs doing?" });
  const body = h("textarea", { id: `ccity-is-body-${n}`, class: "ccity-is-body", rows: "5", maxlength: String(MAX_BODY), placeholder: "Add a description (Markdown supported)" });
  const bodyField = h("div", { class: "ccity-is-fields", hidden: true }, h("label", { for: body.id }, "Description"), textBox(body));
  const stickers = h("div", { class: "ccity-is-chips", role: "group", "aria-label": "Labels" });
  const people = h("div", { class: "ccity-is-chips", role: "group", "aria-label": "Assignee" });
  const activity = h("section", { class: "ccity-is-timeline", "aria-label": "Timeline", hidden: true });
  const comment = h("textarea", { id: `ccity-is-comment-${n}`, class: "ccity-is-comment", rows: "3", maxlength: String(MAX_BODY), placeholder: "Write a comment (Markdown supported)" });
  const post = h("button", { type: "button", class: "ccity-is-post" }, "Comment");
  const feedback = h("span", { role: "status" });
  const composer = h("div", { class: "ccity-is-fields", hidden: true }, h("label", { for: comment.id }, "Add a comment"), textBox(comment),
    h("div", { class: "ccity-is-comment-actions" }, feedback, post));
  const status = h("p", { class: "ccity-is-status", role: "status", "aria-live": "polite" });
  const github = h("a", { class: "ccity-is-gh", target: "_blank", rel: "noopener noreferrer", hidden: true },
    octicon("globe", "currentColor"), "Open on GitHub \u2197");
  const cancel = h("button", { type: "button" }, "Cancel");
  const submit = h("button", { type: "submit", class: "ccity-is-file" });
  const changeState = h("button", { type: "button", class: "ccity-is-state" });
  const reasons = CLOSE_REASONS.map(reason => h("button", { type: "button", role: "menuitemradio", tabindex: "-1" },
    octicon(reason === "completed" ? "issue-closed" : "circle-slash", "currentColor"), `Close as ${reason}`));
  const menu = h("div", { class: "ccity-is-reasons", id: `ccity-is-reasons-${n}`, role: "menu", "aria-label": "Close reason", hidden: true }, ...reasons);
  const toggle = h("button", { type: "button", class: "ccity-is-toggle", "aria-label": "Choose a close reason", "aria-haspopup": "menu",
    "aria-controls": menu.id, "aria-expanded": "false" });
  const split = h("div", { class: "ccity-is-split", hidden: true }, changeState, toggle, menu);
  const form = h("form", { class: "ccity-is-form", novalidate: "" },
    h("label", { for: title.id }, "Title"), textBox(title),
    bodyField, activity, composer,
    h("h3", {}, "Labels"), stickers,
    h("h3", {}, "Assignee"), people,
    status, h("div", { class: "ccity-is-actions" }, github, cancel, split, submit));
  const el = h("div", { class: "ccity-wf ccity-is", role: "dialog", "aria-modal": "true", "aria-labelledby": header.id, hidden: true }, header.el, form);

  let closeReason = CLOSE_REASONS[0];
  function renderState(issue) {
    split.hidden = !issue;
    toggle.hidden = issue?.state !== "open";
    if (toggle.hidden) hideReasons();
    changeState.textContent = toggle.hidden ? "Reopen issue" : closeReason === "completed" ? "Close issue" : `Close as ${closeReason}`;
    reasons.forEach((item, i) => item.setAttribute("aria-checked", String(CLOSE_REASONS[i] === closeReason)));
    changeState.disabled = toggle.disabled = busy || loading || posting;
  }
  function hideReasons() {
    menu.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  }
  function showReasons(index) {
    menu.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    reasons[index].focus();
  }
  toggle.addEventListener("click", () => menu.hidden ? showReasons(CLOSE_REASONS.indexOf(closeReason)) : hideReasons());
  split.addEventListener("focusout", e => { if (!split.contains(e.relatedTarget)) hideReasons(); });
  split.addEventListener("keydown", e => {
    if (e.target === changeState) return;
    if (e.key === "Escape" && !menu.hidden) {
      e.stopPropagation(); e.preventDefault(); hideReasons(); toggle.focus(); return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const index = reasons.indexOf(e.target);
    const last = reasons.length - 1;
    showReasons(e.key === "Home" ? 0 : e.key === "End" ? last : e.key === "ArrowDown" ? (index + 1) % reasons.length : index <= 0 ? last : index - 1);
  });
  reasons.forEach((item, i) => item.addEventListener("click", () => {
    closeReason = CLOSE_REASONS[i];
    hideReasons(); renderState(world.model.byId.get(editing)); changeState.focus();
  }));

  function renderTimeline(entries) {
    timeline = entries || [];
    activity.replaceChildren(entries?.length
      ? h("ol", { role: "list" }, ...entries.map(entry =>
        h("li", {}, h("span", {}, entry.text), ...(entry.time ? [h("small", {}, entry.time)] : []),
          ...(entry.body ? [h("p", {}, entry.body)] : []))))
      : h("p", { class: "ccity-wf-hint" }, loading ? "Loading activity\u2026" : loadError ? "Activity unavailable." : "No activity recorded yet."));
  }

  function renderComment() {
    comment.readOnly = busy || loading || posting;
    post.disabled = comment.readOnly || !comment.value.trim();
    post.textContent = posting ? "Posting\u2026" : "Comment";
  }
  comment.addEventListener("input", () => { feedback.textContent = ""; renderComment(); });
  comment.addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.isComposing) { e.preventDefault(); post.click(); }
  });
  post.addEventListener("click", async () => {
    if (!editing || busy || loading || posting || !comment.value.trim()) return;
    const request = opening, message = comment.value;
    posting = true; feedback.textContent = ""; render();
    let result;
    try {
      result = await env.postComment(editing, message);
    } catch (err) {
      if (request !== opening) return;
      feedback.classList.add("ccity-is-error");
      feedback.textContent = reason(err);
    }
    if (request !== opening) return;
    if (result) {
      comment.value = "";
      // Live snapshots omit the timeline. Show the confirmed comment without reloading the description draft.
      if (env.submit) renderTimeline([...timeline, { text: "You commented", body: message }].slice(-MAX_TIMELINE));
      feedback.classList.remove("ccity-is-error");
      feedback.textContent = "Comment posted.";
    }
    posting = false; render(); comment.focus();
  });

  const chip = (text, pressed, color, onClick) => {
    const b = h("button", { type: "button", class: "ccity-is-chip", "aria-pressed": String(pressed) },
      ...(color ? [h("span", { class: "ccity-is-dot", style: `background:${color}`, "aria-hidden": "true" })] : []), text);
    b.addEventListener("click", () => { onClick(); render(b.textContent); });
    return b;
  };
  function render(focusText) {
    const model = world.model, target = draft.about ? model.byId.get(draft.about) : null, issue = editing && model.byId.get(editing);
    const where = lot ? "on the lot you picked" : "in the issues district";
    const named = e => `${e.label}${e.ref ? ` (${e.ref})` : ""}`;
    header.render(issue, issue ? "Edit issue" : "File an issue");
    close.setAttribute("aria-label", issue ? "Cancel the edit (Escape)" : "Cancel the issue (Escape)");
    about.textContent = issue ? (target ? `About: ${named(target)}` : "Zoned plot")
      : target ? `About: ${named(target)}, ${where}` : `A new zoned plot ${where}`;
    submit.replaceChildren(...(issue ? [octicon("pencil", "currentColor"), "Save issue"] : [octicon("issue-opened", "currentColor"), "File issue"]));
    renderState(issue);
    const colors = new Map(offered().map(l => [l.name, l.color]));
    const labels = [...new Set([...colors.keys(), ...draft.labels])];
    stickers.replaceChildren(...labels.map(l => chip(l, draft.labels.includes(l), colors.get(l) || "", () => {
      draft.labels = draft.labels.includes(l) ? draft.labels.filter(x => x !== l) : [...draft.labels, l];
    })));
    const who = choices.some(([id]) => id === draft.assignee) ? choices : [...choices, [draft.assignee, ENGINE_NAMES[draft.assignee] || draft.assignee]];
    people.replaceChildren(...who.map(([id, text]) => chip(text, draft.assignee === id, "", () => { draft.assignee = id; })));
    status.textContent = busy ? "Saving on GitHub\u2026" : error || (loading ? "Loading issue from GitHub\u2026" : loadError);
    status.classList.toggle("ccity-is-pending", busy || loading);
    submit.disabled = busy || loading || posting;
    renderComment();
    body.readOnly = loading || !!loadError;
    const url = env.links === false || issue ? "" : newIssueUrl(model, { ...draft, title: title.value.trim() });
    github.hidden = !url;
    if (url) github.href = url;
    else github.removeAttribute("href");
    if (focusText) [...el.querySelectorAll(".ccity-is-chip")].find(b => b.textContent === focusText && b.isConnected)?.focus({ preventScroll: true });
  }

  title.addEventListener("input", () => { error = ""; render(); });
  body.addEventListener("input", () => { if (error) { error = ""; render(); } });
  close.addEventListener("click", () => api.close());
  cancel.addEventListener("click", () => api.close());
  const reason = err => {
    const text = String(err?.message || err).replace(/^RepoTown: ((fileIssue|editIssue): )?/, "");
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  function done(id, changed) {
    const saved = world.model.byId.get(id);
    if (changed) { api.close(); if (changed.length) env.onEdit?.(id, saved, changed); return; }
    api.close(false);
    env.onFile?.(id, saved);
  }
  form.addEventListener("submit", e => { e.preventDefault(); save(false); });
  changeState.addEventListener("click", () => save(true));
  function save(transition) {
    if (busy || loading || posting) return;
    hideReasons();
    if (editing && comment.value.trim()) {
      feedback.classList.add("ccity-is-error");
      feedback.textContent = "Post or clear your comment before saving.";
      comment.focus(); return;
    }
    const issue = { title: title.value, labels: draft.labels, assignee: draft.assignee, about: draft.about };
    const changes = Object.fromEntries(Object.entries(issue)
      .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(initial[key])));
    if (editing && !body.readOnly && body.value !== originalBody) changes.body = body.value;
    if (transition) {
      changes.state = toggle.hidden ? "open" : "closed";
      if (changes.state === "closed") changes.closeReason = closeReason;
    }
    if (env.submit) {
      const id = editing, request = opening;
      busy = true; error = ""; render();
      Promise.resolve().then(() => env.submit(id ? "edit" : "file", id, id ? changes : issue)).then(result => {
        if (request !== opening) return;
        busy = false;
        if (!result) { render(); return; }
        done(result.id || id, id ? result.changed || [] : null);
      }, err => {
        if (request !== opening) return;
        busy = false; error = reason(err); render();
        title.focus();
      });
      return;
    }
    let id = editing, changed = null;
    try {
      if (id) changed = world.editIssue(id, changes, "You");
      else id = world.fileIssue(issue, "You", lot ? { lot } : undefined);
    } catch (err) {
      error = reason(err);
      render(); title.focus(); return;
    }
    done(id, changed);
  }

  const api = {
    el,
    get isOpen() { return !el.hidden; },
    /** The id of the issue being edited, or null. */
    get editing() { return el.hidden ? null : editing; },
    /** Opens the permit prefilled for target (an entity, a person or null), to stake the plot on lot (see lotAt) or null. */
    open(target, at = null) {
      editing = null;
      const next = suggestIssue(target || null);
      if (env.labels) { const names = new Set(offered().map(l => l.name)); next.labels = next.labels.filter(l => names.has(l)); }
      return show(next, at, target || null);
    },
    /** Opens the permit to edit the issue id; returns false when it is not an issue or the world cannot edit issues. */
    edit(id) {
      const issue = world.model.byId.get(String(id));
      if (issue?.kind !== "issue" || (typeof world.editIssue !== "function" && !env.submit)) return false;
      editing = issue.id;
      return show({ title: issue.label, labels: issue.labels, assignee: issue.assignee || "", about: aboutOf(world.model, issue.id) }, null, issue);
    },
    close(restore = true) {
      if (el.hidden) return;
      el.hidden = true; opening++;
      if (restore && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null; env.onClose?.();
    },
    refresh() {
      if (el.hidden) return;
      if (editing && world.model.byId.get(editing)?.kind !== "issue") { api.close(false); return; }
      if (draft.about && !world.model.byId.has(draft.about)) draft.about = "";
      render();
      if (editing && !env.submit) renderTimeline(world.model.byId.get(editing).timeline);
    },
  };
  function show(next, at, target) {
    if (el.hidden) returnFocus = el.ownerDocument.activeElement;
    const request = ++opening, id = editing;
    initial = next; draft = { ...next, labels: [...next.labels] }; lot = at;
    busy = false; loading = !!(id && env.loadIssue); error = ""; loadError = "";
    title.value = draft.title;
    body.value = id && !loading ? target.body : "";
    originalBody = body.value;
    closeReason = CLOSE_REASONS[0]; hideReasons();
    posting = false; comment.value = ""; feedback.textContent = "";
    composer.hidden = activity.hidden = bodyField.hidden = !id;
    if (id) renderTimeline(loading ? [] : target.timeline);
    el.hidden = false;
    el.scrollTop = 0;
    render(); env.onOpen?.(target);
    title.focus({ preventScroll: true });
    if (title.value) title.select();
    if (loading) Promise.resolve().then(() => env.loadIssue(id)).then(issue => {
      if (request !== opening) return;
      loading = false;
      body.value = issue.body; originalBody = body.value;
      renderTimeline(issue.timeline); render();
    }, err => {
      if (request !== opening) return;
      loading = false; loadError = `Could not load description and activity: ${reason(err)}`;
      renderTimeline([]); render();
    });
    return true;
  }
  return api;
}

export { createIssueForm };
