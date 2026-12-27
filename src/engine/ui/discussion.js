import { bindTabs } from "./dialog.js";

const percent = n => n == null ? "unknown" : `${Math.round(n * 100)}%`;
const minutes = seconds => `${Math.round(seconds / 6) / 10} min`;
const clock = time => `Day ${1 + Math.floor(time / 86400)} · ${[3600, 60].map((unit, i) =>
  String(Math.floor(time / unit) % (i ? 60 : 24)).padStart(2, "0")).join(":")}`;
const label = (text = "claim") => text[0].toUpperCase() + text.slice(1);
let sequence = 0;

function thread(h, view, claim, questions) {
  const messages = questions ? view.open : view.events;
  const pending = new Set(view.open.map(e => e.id));
  const byId = new Map(view.events.map(e => [e.id, e]));
  const reference = id => byId.has(id) ? `${id} by ${byId.get(id).author}` : "an unseen message";
  if (!messages.length) return questions ? "No open questions or objections." : "Waiting for messages to arrive…";
  return h("ol", { class: "ccity-disc-thread" }, messages.map(e => {
    const { evidence } = e;
    const proposal = view.proposals.find(p => p.id === e.proposal);
    const facts = [
      e.choice && `Choice: ${e.choice}`, e.position != null && `Support ${percent(e.position)}`,
      e.position != null && `Confidence ${percent(e.confidence)}`, e.disagreement,
      e.replyTo && `Reply to ${reference(e.replyTo)}`, e.subject && `${label(e.relation ?? "references")} ${reference(e.subject)}`,
      e.visibility === "private" && "Private", !e.delivered && `Due ${clock(e.delivery)}`, e.withdrawn && "Withdrawn",
    ].filter(Boolean);
    return h("li", { "data-message": e.id },
      h("div", { class: "ccity-disc-row" }, h("strong", {}, e.author), `${label(e.kind)} · ${e.channel}`,
        pending.has(e.id) ? h("b", {}, "Open") : null, h("small", {}, `${e.id} · ${clock(e.created)}`)),
      proposal ? h("div", {}, proposal.action) : null,
      e.claim ? h("div", {}, claim(e.claim)) : null,
      evidence ? h("div", {}, h("strong", {}, evidence.source), ` · ${evidence.id} · ${percent(evidence.reliability)} reliable`,
        e.provenance.root === evidence.id ? null : ` · Source ${e.provenance.root}`) : null,
      facts.length ? h("small", {}, facts.join(" · ")) : null);
  }));
}

function proposals(h, view, claim) {
  const rows = view.proposals.map(p => h("article", {},
    h("strong", {}, `${p.id} · ${p.action}`),
    h("div", {}, `Benefit ${p.benefit} · Cost ${p.cost} · Maintenance ${p.maintenance} · Risk ${p.risk}`),
    p.assumptions.length ? h("div", {}, "Assumes: ", p.assumptions.map(claim).join(" · ")) : null,
    p.withdrawn ? "Withdrawn" : p.superseded ? "Superseded" : null));
  for (const r of view.records) rows.push(h("article", {},
    h("strong", {}, `Decision · ${r.choice} · ${r.state}`), h("div", {}, `${r.protocol} · ${clock(r.at)}`),
    h("div", {}, `Dissent: ${r.dissent.join(", ") || "none"} · Review: ${r.review}`),
    h("small", {}, `Rationale: ${r.rationale.join(", ") || "none"} · Evidence: ${r.evidence.join(", ") || "none"}`)));
  return rows.length ? rows : "No proposals received yet.";
}

function argumentMap(h, view, claim) {
  const byId = new Map(view.events.map(e => [e.id, e]));
  const questions = new Set(view.open.map(e => e.id));
  const children = new Map();
  for (const e of view.events) {
    const parent = e.subject ?? e.replyTo ?? view.proposals.find(p => p.id === e.choice)?.event;
    const key = byId.has(parent) && parent !== e.id ? parent : null;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(e);
  }
  const branch = (e, depth = 0) => {
    const p = view.proposals.find(p => p.event === e.id);
    const next = children.get(e.id) ?? [];
    return h("li", {}, h("strong", {}, `${e.id} · ${e.author} · ${label(e.kind)}`),
      questions.has(e.id) ? h("b", {}, "Open") : null,
      h("div", {}, [e.relation && `${label(e.relation)} ${e.subject}`, p?.action,
        e.claim && claim(e.claim), e.evidence?.id, e.choice, e.withdrawn && "Withdrawn"].filter(Boolean).join(" · ")),
      p?.assumptions.map(id => h("div", {}, h("small", {}, view.events.some(row =>
        row.claim === id && row.evidence && !row.withdrawn) ? "Evidence cited" : "Unverified"), ` · ${claim(id)}`)),
      next.length ? h("ol", { class: depth < 4 ? "ccity-disc-branches" : "" }, next.map(row => branch(row, depth + 1))) : null);
  };
  return h("ol", { class: "ccity-disc-branches", "aria-label": "Argument map" },
    (children.get(null) ?? []).map(row => branch(row)));
}

function beliefs(h, view) {
  const u = view.understanding;
  return [u ? h("article", {}, h("strong", {}, "Shared understanding"),
    h("div", {}, `Similarity ${percent(u.similarity)} · Belief error ${percent(u.beliefError)} · Calibration error ${percent(u.calibration)}`)) : "",
  ...view.claims.map(c => h("article", {}, h("strong", {}, `${label(c.kind)} · ${c.text}`),
    u ? h("div", {}, `Disagreement ${percent(u.claims.find(row => row.claim === c.id)?.disagreement)}`) : null,
    view.beliefs.filter(b => b.claim === c.id).map(b => h("div", { "data-belief": b.actor },
      h("div", { class: "ccity-disc-row" }, h("strong", {}, b.actor),
        `Support ${percent(b.strength)} · Confidence ${percent(b.confidence)} · Uncertainty ${percent(b.uncertainty)}`),
      h("small", {}, "History: ", [b.prior == null ? null : `Prior ${percent(b.prior)}`,
        ...b.history.map(point => `${clock(point.at)} ${percent(point.strength)}`)].filter(Boolean).join(" → ") || "No updates")))))];
}

function participation(h, view) {
  const m = view.metrics;
  return [
    h("article", {}, h("strong", {}, "Communication cost"), m.reading == null ?
      h("div", {}, `${m.messages} visible messages · Writing ${minutes(m.effort)} · Switch to research for team totals.`) : [
        h("div", {}, `${m.messages} messages · ${minutes(m.effort)} total · ${m.escalations} escalations`),
        h("div", {}, `Reading ${minutes(m.reading)} · Writing ${minutes(m.writing)} · Meetings ${minutes(m.meeting)}`),
        h("div", {}, `Network density ${percent(m.networkDensity)} · ${m.dissent} dissenting votes · ${m.redundant} redundant observations`),
        h("small", {}, `${m.aiMessages} AI messages · Human verification ${minutes(m.humanVerification)} · ${m.minorityLost} objections omitted`),
      ]),
    ...view.actors.map(a => {
      const sent = view.events.filter(e => e.author === a.id);
      return h("article", {}, h("strong", {}, `${a.id} · ${a.role}`), a.model ? ` · ${a.model}` : null,
        h("div", {}, `Expertise ${percent(a.expertise)} · ${sent.length} messages · ${sent.filter(e => e.replyTo).length} replies`,
          a.influence != null ? ` · Influence ${a.influence.toFixed(2)}` : null));
    }),
  ];
}

export function discussionInspector(h, octicon, world, editable) {
  const { playbooks: board, model: { name }, game: { simulation: { deliberation: config } } } = world;
  const local = () => world.model.name === name && !world.model.host && !world.model.byId.get(config.target)?.repo;
  const prefix = `ccity-disc-${++sequence}`;
  const button = (text, onclick) => h("button", { type: "button", onclick }, text);
  const select = name => h("select", { "aria-label": name });
  const perspective = select("Discussion perspective"), claim = select("Claim"), choice = select("Proposal");
  const duration = select("Deadline from now");
  for (const n of [30, 60, 240, 1440]) duration.append(h("option", { value: n }, n === 30 ? "30 minutes" : `${n / 60} h`));
  const status = h("div", { role: "status" });
  const state = h("div", { class: "ccity-disc-row" });
  const as = h("strong");
  let view, opener, panel = 0, signature;
  const names = ["Thread", "Open", "Proposals", "Beliefs", "People", "Map"];
  const panels = names.map((_, i) => h("section", { role: "tabpanel", tabIndex: 0, id: `${prefix}-panel-${i}` }));
  const tabs = h("div", { role: "tablist", "aria-label": "Discussion details" },
    names.map((name, i) => h("button", { role: "tab", type: "button", id: `${prefix}-tab-${i}` }, name)));
  const show = bindTabs(tabs, panels, () => {
    panel = panels.findIndex(el => !el.hidden);
    render();
  });
  function action(id, text) {
    const control = button(text, () => {
      if (!local() || !editable() || !view || !dialog.open) return;
      const options = { author: perspective.value || view.authority,
        ...(claim.value && ["clarify", "evidence", "consult", "review", "experiment"].includes(id) && { claim: claim.value }),
        ...(id === "vote" && { choice: choice.value }),
        ...(id === "deadline" && { minutes: Number(duration.value) }) };
      try {
        const result = board.discuss(id, options);
        refresh();
        status.textContent = result.reason || (id === "record" ? `Decision: ${view.state}` : `${text} · ${clock(view.now)}`);
        if (control.hidden) (record.hidden ? reopen : record).focus();
      } catch (error) {
        status.textContent = error.message;
      }
    });
    control.dataset.control = `discussion.${id}`;
    return control;
  }
  const vote = action("vote", "Vote"), record = action("record", "Record decision"), reopen = action("reopen", "Reopen");
  const grid = (...children) => h("div", { class: "ccity-disc-grid" }, children);
  const hint = h("small", {}, "Vote first. Record the decision once the vote arrives.");
  const actions = h("aside", { "aria-label": "Discussion actions" }, as,
    h("label", {}, "Investigate a claim", claim),
    grid(action("clarify", "Ask for clarity"), action("evidence", "Request evidence"),
      action("consult", "Consult expert"), action("review", "Request review"),
      action("experiment", "Run experiment"), action("facilitate", "Facilitate")),
    h("div", {}, "Deadline from now", grid(duration, action("deadline", "Set deadline"))),
    h("label", {}, "Choose a proposal", choice),
    grid(vote, action("escalate", "Escalate")), record, reopen, hint, status);
  const dialog = h("dialog", { class: "ccity-disc-dialog", "aria-label": `Discussion · ${config.target}`, closedby: "any",
    onkeydown(e) {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); dialog.close(); }
    },
    onclose() {
      if (dialog.open) return;
      dialog.remove();
      opener.focus({ preventScroll: true });
    } },
  h("div", { class: "ccity-disc-row" }, h("h3", {}, octicon("comment-discussion", "currentColor"), "Discussion"),
    perspective, button("Close", () => dialog.close())),
  h("div", { class: "ccity-disc-objective" }, config.objective), state,
  h("div", { class: "ccity-disc-body" }, h("div", {}, tabs, panels), actions));

  function render() {
    const target = panels[panel];
    if (!view) { target.textContent = "This perspective is unavailable."; return; }
    const claimText = id => view.claims.find(c => c.id === id)?.text ?? id;
    const content = panel < 2 ? thread(h, view, claimText, panel === 1) : panel === 2 ? proposals(h, view, claimText) :
      panel === 3 ? beliefs(h, view) : panel === 4 ? participation(h, view) : argumentMap(h, view, claimText);
    target.replaceChildren(...[content].flat());
  }
  function populate(input, rows, describe) {
    if (input.length === rows.length && rows.length &&
        rows.every((row, i) => input.options[i].value === row.id && input.options[i].textContent === describe(row))) return;
    const previous = input.value;
    input.replaceChildren(...rows.map(row => h("option", { value: row.id, selected: previous === row.id }, describe(row))));
    input.disabled = !rows.length;
  }
  function refresh() {
    // Read exactly one projection. Do not substitute research data for an unavailable observer.
    view = local() && perspective.selectedIndex >= 0 ? board.discussion(perspective.value || undefined) : null;
    if (!view && dialog.open) dialog.close();
    const next = view && JSON.stringify([perspective.value, view.state, view.reason, view.choice, view.deadline,
      view.events, view.open, view.proposals, view.records, view.metrics, view.beliefs.map(b => [percent(b.strength), percent(b.confidence), b.history.length])]);
    if (signature === next) return;
    signature = next;
    for (const el of panels) if (el.hidden) el.replaceChildren();
    actions.hidden = !view || !editable();
    state.replaceChildren();
    populate(claim, view?.claims ?? [], c => c.text);
    populate(choice, view?.proposals.filter(p => !p.withdrawn && !p.superseded) ?? [], p => p.action);
    tabs.children[1].textContent = `Open (${view?.open.length ?? 0})`;
    if (view) {
      state.append(h("b", {}, label(view.state)), view.reason || view.choice || `${config.protocol ?? "maintainer"} · ${view.authority}`,
        h("small", {}, `Deadline: ${clock(view.deadline)}`));
      as.textContent = `Act as ${perspective.value || view.authority}`;
      vote.disabled = choice.disabled;
      reopen.hidden = !["accepted", "rejected", "deferred", "implementing", "evaluated"].includes(view.state);
      hint.hidden = record.hidden = !reopen.hidden;
    }
    render();
  }
  perspective.onchange = () => {
    status.textContent = "";
    refresh();
  };
  function entry(item) {
    const actor = item.kind === "person" && config.actors.find(a => a.id === item.id);
    if (!local() || !actor && item.id !== config.target) return null;
    const launch = h("button", { type: "button", "aria-haspopup": "dialog", "data-control": "discussion.open",
      onclick() {
        if (!local()) return;
        opener = launch;
        perspective.replaceChildren(...config.actors.map(a => h("option", { value: a.id }, `${a.id} · ${a.role}`)),
          h("option", { value: "" }, "Research · all actors"));
        perspective.value = actor?.id || config.authority || config.actors[0].id;
        signature = undefined;
        status.textContent = "";
        launch.after(dialog);
        refresh();
        if (!view) { dialog.remove(); launch.hidden = true; return; }
        show(0);
        dialog.showModal();
      } }, octicon("comment-discussion", "currentColor"), h("strong", {}, "Discussion"),
    actor ? `View as ${actor.id}` : "Compare proposals and guide the decision", octicon("arrow-right", "currentColor"));
    return h("div", { class: "ccity-disc" }, launch);
  }
  return { entry, refresh, get open() { return dialog.open && dialog.isConnected; } };
}
