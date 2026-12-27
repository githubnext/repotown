// The issue permit: the form the city opens when the player builds an issue on an empty lot (or presses I). It is
// prefilled from what the issue is about (see suggestIssue), takes a title, label stickers and an assignee, files the
// issue in the world (a zoned plot is staked out on the chosen lot, or in the issues district) and offers the same
// issue as a prefilled GitHub "new issue" link. Clicking an issue's plot opens the issue crafting table to edit its
// details or comment on its timeline.
import { AVATAR_NAMES, ENGINE_NAMES } from "./catalog.js";
import { dialogChip, dialogFields, dialogForm, dialogLayout, phoneLayout, touchScreen, workState } from "./ui/dialog.js";
import { createLabels } from "./ui/labels.js";
import { createTimeline } from "./ui/timeline.js";
import { createUserPicker } from "./ui/users.js";
import { CLOSE_REASONS, LABELS, MAX_BODY, MAX_TIMELINE, MAX_TITLE, aboutOf, suggestIssue, newIssueUrl } from "./issues.js";

// Simulated technical debt strategies (see debt.js): the trade-off the assignee makes on this issue's work.
const STRATEGY_CHOICES = [["", "Town default", "Use the town's debt strategy"], ["standard", "Standard", "Normal pace, normal debt"],
  ["rapid", "Rapid", "Faster now, adds technical debt"], ["refactor", "Refactor", "Slower now, pays technical debt down"]];
const ASSIGNEES = [["copilot", "Copilot"], ...Object.entries(AVATAR_NAMES).filter(([id]) => id !== "tusk")];
let forms = 0;

/**
 * Creates the permit form. env: { h, octicon, world, tableHeader, links (false hides the GitHub link), onFile(id, issue),
 * onEdit(id, issue, changed), onOpen(target), onClose(editing), assignees, avatar(id), labels, fields, submit }. Returns { el, open(target, lot),
 * edit(id), close(), refresh(), isOpen, editing }. Editing needs world.editIssue or submit. assignees ([[id, name]])
 * replaces the assignee chips. fields ({ labels: false, strategy: false }) omits those sections, such as in a tutorial
 * that does not teach them. labels() returns the label stickers to offer instead of the default ones, as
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
  let loading = false, loadError = "", originalBody = "", inspectors = [];
  let posting = false;
  const choices = env.assignees || ASSIGNEES;
  const labelsField = env.fields?.labels !== false;
  const offered = () => env.labels ? env.labels() : Object.entries(LABELS).map(([name, color]) => ({ name, color }));
  const shell = dialogForm(env, `ccity-is-title-${n}`, "issue", () => api.close(), () => save(false));
  const { el, header, about, close, back, status, cancel, submit } = shell;
  const { fields, captions, title, body, comment, post, feedback, composer } = dialogFields(h, n, MAX_TITLE, MAX_BODY);
  const timeline = createTimeline(h);
  const labels = createLabels(h, selected => { draft.labels = selected; render(); });
  // Pressing the selected assignee again unassigns the issue.
  const assignee = createUserPicker(h, "Assignee", id => { draft.assignee = draft.assignee === id ? "" : id; render(); }, env.avatar);
  // Only simulated towns with technical debt offer the strategy; GitHub issues have no such field.
  const debtStrategy = () => !!world.model.debt && !env.submit && env.fields?.strategy !== false;
  const strategyGroup = h("div", { class: "ccity-is-chips", role: "group", "aria-label": "Debt strategy" });
  const strategyHelp = h("small", { class: "ccity-is-help" });
  const strategyNodes = [h("h3", {}, "Debt strategy"), strategyGroup, strategyHelp];
  function renderStrategy() {
    const shown = debtStrategy();
    for (const node of strategyNodes) node.hidden = !shown;
    if (!shown) return;
    const town = world.model.debt.config.strategy;
    strategyGroup.replaceChildren(...STRATEGY_CHOICES.map(([id, name]) => dialogChip(h, id ? name : `${name} (${town})`,
      (draft.strategy ?? "") === id, "", () => { draft.strategy = id; render(); })));
    strategyHelp.textContent = STRATEGY_CHOICES.find(([id]) => id === (draft.strategy ?? ""))[2];
  }
  const github = h("a", { class: "ccity-is-gh", target: "_blank", rel: "noopener noreferrer", hidden: true },
    octicon("globe", "currentColor"), "Open on GitHub \u2197");
  const changeState = h("button", { type: "button", "data-control": "issue.state", class: "ccity-is-state" });
  const reasons = CLOSE_REASONS.map(reason => h("button", { type: "button", role: "menuitemradio", tabindex: "-1" },
    octicon(reason === "completed" ? "issue-closed" : "circle-slash", "currentColor"), `Close as ${reason}`));
  const menu = h("div", { class: "ccity-is-reasons", id: `ccity-is-reasons-${n}`, role: "menu", "aria-label": "Close reason", hidden: true }, ...reasons);
  const toggle = h("button", { type: "button", class: "ccity-is-toggle", "aria-label": "Choose a close reason", "aria-haspopup": "menu",
    "aria-controls": menu.id, "aria-expanded": "false" });
  const split = h("div", { class: "ccity-is-split", hidden: true }, changeState, toggle, menu);
  for (const node of labels.nodes) node.hidden = !labelsField;
  const dialog = dialogLayout(shell, { ...fields, timeline: [timeline.el], labels: labels.nodes, assignee: [...assignee.nodes, ...strategyNodes] },
    { github, cancel, state: split, submit }, captions);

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
      if (env.submit) timeline.append({ text: "You commented", body: message }, MAX_TIMELINE);
      feedback.classList.remove("ccity-is-error");
      feedback.textContent = "Comment posted.";
    }
    posting = false; render(); comment.focus();
  });

  function render() {
    const model = world.model, target = draft.about ? model.byId.get(draft.about) : null, issue = editing && model.byId.get(editing);
    const where = lot ? "on the lot you picked" : "in the issues district";
    const named = e => `${e.label}${e.ref ? ` (${e.ref})` : ""}`;
    header.render(issue, issue ? issue.label : "File an issue");
    el.classList.toggle("ccity-work", !!issue);
    close.setAttribute("aria-label", issue ? "Cancel the edit (Escape)" : "Cancel the issue (Escape)");
    if (issue) {
      // GitHub's Development section: the pull requests that will close this issue.
      const pulls = env.inspectPull ? issue.related.filter(link => link.relation === "closedBy" && model.byId.get(link.id)?.kind === "pull") : [];
      const development = pulls.length ? h("span", { class: "ccity-is-development" }, "Development:", ...pulls.map(link => {
        const pull = model.byId.get(link.id);
        const button = h("button", { type: "button", class: "ccity-relation", "data-pull": pull.id },
          `PR ${pull.ref || ""} ${pull.label} (${pull.state})`.replace(/\s+/g, " "));
        button.addEventListener("click", () => env.inspectPull(pull.id));
        return button;
      })) : "";
      const focused = el.ownerDocument.activeElement?.dataset?.pull;
      about.replaceChildren(workState(h, octicon, issue), target ? `About: ${named(target)}` : "", development);
      if (focused) [...about.querySelectorAll("[data-pull]")].find(b => b.dataset.pull === focused)?.focus({ preventScroll: true });
    }
    else about.textContent = target ? `About: ${named(target)}, ${where}` : `A new zoned plot ${where}`;
    submit.replaceChildren(...(issue ? [octicon("pencil", "currentColor"), "Save issue"] : [octicon("issue-opened", "currentColor"), "File issue"]));
    renderState(issue);
    labels.render(offered(), draft.labels);
    assignee.render(choices, draft.assignee, ENGINE_NAMES[draft.assignee] || draft.assignee);
    renderStrategy();
    status.textContent = busy ? "Saving on GitHub\u2026" : error || (loading ? "Loading issue from GitHub\u2026" : loadError);
    status.classList.toggle("ccity-is-pending", busy || loading);
    submit.disabled = busy || loading || posting;
    renderComment();
    body.readOnly = loading || !!loadError;
    const url = env.links === false || issue ? "" : newIssueUrl(model, {
      ...draft, title: title.value.trim(), body: body.value, about: env.submit ? "" : draft.about,
    });
    github.hidden = !url;
    if (url) github.href = url;
    else github.removeAttribute("href");
  }

  title.addEventListener("input", () => { error = ""; render(); });
  body.addEventListener("input", () => { if (!editing || error) { error = ""; render(); } });
  const reason = err => {
    const text = String(err?.message || err).replace(/^RepoTown: ((fileIssue|editIssue): )?/, "");
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  function done(id, changed) {
    const saved = world.model.byId.get(id);
    if (changed) { api.close(); if (changed.length) env.onEdit?.(id, saved, changed); return; }
    const filedAt = lot;
    api.close(false, true);
    env.onFile?.(id, saved, filedAt);
  }
  changeState.addEventListener("click", () => save(true));
  function save(transition) {
    if (busy || loading || posting) return;
    hideReasons();
    if (editing && comment.value.trim()) {
      feedback.classList.add("ccity-is-error");
      feedback.textContent = "Post or clear your comment before saving.";
      comment.focus(); return;
    }
    /** @type {{title: string, labels: string[], assignee: string, about: string, strategy?: string, body?: string}} */
    const issue = { title: title.value, labels: draft.labels, assignee: draft.assignee, about: draft.about };
    if (debtStrategy()) issue.strategy = draft.strategy ?? "";
    const changes = Object.fromEntries(Object.entries(issue)
      .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(initial[key])));
    if (!editing) issue.body = body.value;
    else if (!body.readOnly && body.value !== originalBody) changes.body = body.value;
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
    el, dialog,
    setLabelsVisible(visible) {
      for (const node of labels.nodes) node.hidden = !visible || !labelsField;
    },
    get isOpen() { return !el.hidden; },
    /** The id of the issue being edited, or null. */
    get editing() { return el.hidden ? null : editing; },
    /** Names the control that regains keyboard focus when the open permit closes (its opener may be gone). */
    returnTo(node) { if (!el.hidden && node?.isConnected) returnFocus = node; },
    /** Opens the permit prefilled for target (an entity, a person or null), to stake the plot on lot (see lotAt) or null. */
    open(target, at = null, prefill = null) {
      editing = null;
      const next = suggestIssue(target || null, env.templates());
      if (prefill) { next.title = prefill.title; next.body = prefill.body; }
      const names = new Set(offered().map(l => l.name));
      next.labels = labelsField ? next.labels.filter(l => names.has(l)) : [];
      if (env.assignees && !choices.some(([id]) => id === next.assignee)) next.assignee = "";
      return show(next, at, target || null);
    },
    /** Opens the permit to edit the issue id; returns false when it is not an issue or the world cannot edit issues. */
    edit(id) {
      const issue = world.model.byId.get(String(id));
      if (issue?.kind !== "issue" || (typeof world.editIssue !== "function" && !env.submit)) return false;
      editing = issue.id;
      show({ title: issue.label, labels: issue.labels, assignee: issue.assignee || "", about: aboutOf(world.model, issue.id),
        strategy: issue.work?.strategy ?? "" }, null, issue);
      return true;
    },
    close(restore = true, filed = false) {
      if (el.hidden) return;
      el.hidden = true; opening++;
      for (const inspector of inspectors) inspector.remove();
      inspectors = [];
      if (restore && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null; env.onClose?.(editing);
      if (!editing && !filed) env.onDiscard?.();
    },
    refresh() {
      if (el.hidden) return;
      if (editing && world.model.byId.get(editing)?.kind !== "issue") { api.close(false); return; }
      if (draft.about && !world.model.byId.has(draft.about)) draft.about = "";
      render();
      if (editing && !env.submit) timeline.render(world.model.byId.get(editing).timeline);
    },
  };
  function show(next, at, target) {
    if (el.hidden) returnFocus = el.ownerDocument.activeElement;
    const request = ++opening, id = editing;
    initial = next; draft = { ...next, labels: [...next.labels] }; lot = at;
    busy = false; loading = !!(id && env.loadIssue); error = ""; loadError = "";
    title.value = draft.title;
    body.value = id ? (loading ? "" : target.body) : draft.body;
    // In live mode the reference is part of the submitted body and counts toward its limit.
    if (!id && env.submit && draft.about) {
      const reference = `About ${target.ref || target.label}${target.url ? `: ${target.url}` : ""}`.slice(0, MAX_BODY);
      const prefix = draft.body.slice(0, Math.max(0, MAX_BODY - reference.length - 2));
      body.value = prefix ? `${prefix}\n\n${reference}` : reference;
    }
    originalBody = body.value;
    closeReason = CLOSE_REASONS[0]; hideReasons();
    posting = false; comment.value = ""; feedback.textContent = "";
    composer.hidden = timeline.el.hidden = !id;
    for (const inspector of inspectors) inspector.remove();
    inspectors = id ? env.inspectors?.(target) ?? [] : [];
    shell.form.before(...inspectors);
    if (id) timeline.render(loading ? [] : target.timeline, { loading });
    el.hidden = false;
    el.scrollTop = 0;
    render(); env.onOpen?.(target);
    if (touchScreen(el)) (header.el.querySelector('[data-control="item.copy"]') ?? (phoneLayout(el) ? back : close)).focus({ preventScroll: true });
    else {
      title.focus({ preventScroll: true });
      if (title.value) title.select();
    }
    if (loading) Promise.resolve().then(() => env.loadIssue(id)).then(issue => {
      if (request !== opening) return;
      loading = false;
      body.value = issue.body; originalBody = body.value;
      timeline.render(issue.timeline); render();
    }, err => {
      if (request !== opening) return;
      loading = false; loadError = `Could not load description and activity: ${reason(err)}`;
      timeline.render([], { error: loadError }); render();
    });
    return true;
  }
  return api;
}

export { createIssueForm };
