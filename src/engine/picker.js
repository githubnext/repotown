// The repo picker (see mount.js and city.md, Repo picker) offers an empty synthetic repository (the default),
// the game's own synthetic data, and any public GitHub repository read
// anonymously (github.js), and lists the cities this browser saved (saved.js). A synthetic city's state and every
// city's lot positions are saved in the deployment's IndexedDB database as the player changes them.
import { lotsOf } from "./world.js";
import { parseRepo } from "./github.js";

const EMPTY = "synthetic/empty";
const FORMAT = "repotown-city-save/3";
const LEGACY = "repotown-city-save/2";
const root = globalThis;

/** An empty synthetic repository: no issues, pull requests or runs, just the town hall, Mona and Ducky. */
const emptyCity = (name = EMPTY) => ({
  name, host: false, branch: { name: "main", status: "pending" },
  people: [{ id: "mona", avatar: "mona", label: "Maintainer" }, { id: "ducky", avatar: "ducky", label: "Contributor" }],
  events: [{ text: "An empty synthetic repository: file an issue or build on a lot to start (synthetic)" }],
});

/** The board includes the pinned definitions and claims, never a second copy of each person's to-do list. */
function saveOf(world) {
  const restart = world.continuationGap();
  const meta = { version: world.version, saved: new Date().toISOString() };
  if (restart) return { ...meta, format: LEGACY, restart, ...world.saveDomains() };
  const { domains, ...continuation } = world.checkpoint();
  return { ...meta, format: FORMAT, continuation, ...domains };
}
/** A saved state, or null when it is missing or from another format. */
const loadOf = value => (value && [LEGACY, FORMAT].includes(value.format) && value.data && typeof value.data === "object" ? value : null);
export function checkpointOf(value) {
  if (!value || value.format === LEGACY) return undefined;
  const { format, saved, version, continuation, ...domains } = value;
  if (format !== FORMAT || !continuation) throw new Error("Invalid city checkpoint");
  return { ...continuation, domains };
}

/**
 * Saves a world into store under "state" whenever its version changes (checked every interval ms, default 1500), and
 * on flush(). lotsOnly keeps just the lot positions (a public repository's state comes from GitHub). Returns
 * { flush(), stop() }; flush() resolves once the save is written.
 * @param {{timer?: Pick<Window, "setTimeout" | "clearTimeout">, interval?: number, lotsOnly?: boolean}} [options]
 */
function autosave(world, store, options = {}) {
  const { timer = root, interval = 1500, lotsOnly = false } = options;
  let last = world.version, board = world.playbooks?.version, writing = Promise.resolve(), handle = null;
  let graph = world.ecosystem?.version, frame = world.frame;
  const write = () => {
    if (world.version === last && (lotsOnly || frame === world.frame && board === world.playbooks?.version && graph === world.ecosystem?.version)) return writing;
    const gap = !lotsOnly && world.continuationGap();
    // Don't overwrite an exact cut during a portal crossing or production batch.
    if (gap && gap !== "external host") return writing;
    frame = world.frame;
    last = world.version;
    board = world.playbooks?.version;
    graph = world.ecosystem?.version;
    const value = lotsOnly ? { format: FORMAT, version: last, saved: new Date().toISOString(), lots: lotsOf(world.plan) } : saveOf(world);
    writing = writing.then(() => store.put("state", value)).catch(e => root.console?.warn?.(`RepoTown: could not save ${store.repo || store.name}: ${e?.message || e}`));
    return writing;
  };
  const tick = () => {
    try { write(); }
    catch (error) { root.console?.warn?.(`RepoTown: could not checkpoint ${store.repo || store.name}: ${error.message}`); }
    handle = timer.setTimeout(tick, interval);
  };
  handle = timer.setTimeout(tick, interval);
  return { flush: write, stop() { timer.clearTimeout(handle); handle = null; } };
}

const CSS = `
.ccity-picker{--_cp-bg:var(--city-bg,var(--ui-bg,#0d1117));--_cp-fg:var(--city-fg,var(--ui-hi,#f0f6fc));--_cp-muted:var(--ui-fg,#9198a1);--_cp-line:var(--city-line,var(--ui-line,#3d444d));--_cp-accent:var(--city-accent,var(--ui-accent,#3fb950));position:absolute;inset:0;z-index:3;display:grid;place-items:center;overflow:auto;padding:16px;background:var(--_cp-bg);color:var(--_cp-fg);font:14px var(--sans,system-ui,sans-serif);box-sizing:border-box}
.ccity-picker *{box-sizing:border-box}.ccity-picker-box{width:min(560px,100%);display:grid;gap:14px}
.ccity-picker h2{margin:0;font-size:24px;letter-spacing:-.5px}.ccity-picker p{margin:0;color:var(--_cp-muted);line-height:1.45}
.ccity-picker button,.ccity-picker input{font:inherit;color:inherit;background:color-mix(in srgb,var(--_cp-bg) 82%,var(--_cp-fg) 4%);border:1px solid var(--_cp-line);border-radius:12px;padding:8px 12px;min-height:36px}
.ccity-picker button{cursor:pointer;font-weight:600}.ccity-picker button:hover{background:color-mix(in srgb,var(--_cp-accent) 14%,var(--_cp-bg))}
.ccity-picker :focus-visible{outline:2px solid var(--_cp-accent);outline-offset:1px}
.ccity-choice{display:grid;gap:4px;width:100%;text-align:left}.ccity-choice small{font-weight:400;color:var(--_cp-muted)}.ccity-choice-main{border-color:var(--_cp-accent)!important}
.ccity-pick-gh{display:grid;gap:8px;padding:12px;border:1px solid var(--_cp-line);border-radius:12px}.ccity-pick-gh form{display:flex;gap:8px}.ccity-pick-gh input{flex:1;min-width:0}
.ccity-pick-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.ccity-pick-row button{min-height:30px;padding:4px 10px;font-size:12px}
.ccity-pick-error{color:var(--city-error,#f85149)!important}.ccity-pick-label{font:600 11px var(--mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase}
`;

/**
 * Builds the picker into a fresh element. choices: { empty, sample (a repository name or null), repos (suggested public
 * repositories), saved (a promise of saved repository names), error }. onPick({ kind: "synthetic" | "github", repo,
 * sample }) runs on a choice; onForget(repo) deletes a saved city and resolves once it is gone.
 */
function renderPicker(doc, h, choices, onPick, onForget) {
  if (!doc.getElementById("repotown-city-picker-css")) doc.head.appendChild(h("style", { id: "repotown-city-picker-css", textContent: CSS }));
  const empty = choices.empty || EMPTY;
  const error = h("p", { class: "ccity-pick-error", role: "alert", hidden: !choices.error }, choices.error || "");
  const startEmpty = h("button", { type: "button", class: "ccity-choice ccity-choice-main", "data-pick": "empty" },
    h("span", {}, "Start empty"), h("small", {}, `A synthetic repository (${empty}) with nothing in it yet. Saved in this browser.`));
  startEmpty.addEventListener("click", () => onPick({ kind: "synthetic", repo: empty }));
  const sample = choices.sample ? h("button", { type: "button", class: "ccity-choice", "data-pick": "sample" },
    h("span", {}, `Open ${choices.sample}`), h("small", {}, "A simulated repository. Your changes are saved in this browser.")) : null;
  sample?.addEventListener("click", () => onPick({ kind: "synthetic", repo: choices.sample, sample: true }));

  const input = h("input", { type: "text", name: "repo", placeholder: "owner/name", "aria-label": "Public GitHub repository (owner/name)", autocomplete: "off", spellcheck: false });
  const form = h("form", {}, input, h("button", { type: "submit" }, "Open"));
  const openRepo = text => {
    try { onPick({ kind: "github", repo: parseRepo(text, choices.github) }); } catch (e) { error.textContent = e.message; error.hidden = false; input.focus(); }
  };
  form.addEventListener("submit", e => { e.preventDefault(); openRepo(input.value); });
  const suggestions = (choices.repos || []).map(r => {
    const b = h("button", { type: "button", "data-repo": r }, r);
    b.addEventListener("click", () => openRepo(r));
    return b;
  });
  const gh = h("div", { class: "ccity-pick-gh" },
    h("span", {}, h("b", {}, "Public GitHub repository"), " ", h("small", { class: "ccity-pick-label" }, "read only")),
    h("p", {}, `Read anonymously from ${new URL(choices.github.host).host}, without signing in: nothing is written to GitHub.`),
    form, ...(suggestions.length ? [h("div", { class: "ccity-pick-row" }, ...suggestions)] : []));

  const savedRow = h("div", { class: "ccity-pick-row", hidden: true });
  Promise.resolve(choices.saved).then(names => {
    const list = (names || []).filter(Boolean);
    if (!list.length) return;
    savedRow.replaceChildren(h("span", { class: "ccity-pick-label" }, "Saved"), ...list.flatMap(repo => {
      const synthetic = repo === empty || repo === choices.sample || repo.startsWith("synthetic/");
      const open = h("button", { type: "button", "data-saved": repo, title: `Open the city saved for ${repo}` }, repo);
      open.addEventListener("click", () => (synthetic ? onPick({ kind: "synthetic", repo, sample: repo === choices.sample }) : openRepo(repo)));
      const forget = h("button", { type: "button", "data-forget": repo, title: `Forget the city saved for ${repo}`, "aria-label": `Forget ${repo}` }, "\u00D7");
      forget.addEventListener("click", () => Promise.resolve(onForget(repo)).then(() => { open.remove(); forget.remove(); if (!savedRow.querySelector("[data-saved]")) savedRow.hidden = true; }));
      return [open, forget];
    }));
    savedRow.hidden = false;
  }, () => {});

  const el = h("div", { class: "ccity-picker", role: "dialog", "aria-label": "Pick a repository" },
    h("div", { class: "ccity-picker-box" },
      h("h2", {}, "Pick a repository"),
      h("p", {}, "Grow a city from an empty synthetic repository, or walk through a public repository on GitHub."),
      error, startEmpty, ...(sample ? [sample] : []), gh, savedRow));
  return { el, focus: () => startEmpty.focus({ preventScroll: true }) };
}

export { renderPicker, autosave, emptyCity, saveOf, loadOf, EMPTY, FORMAT };
