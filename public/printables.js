import RepoTown from "./engine/city.js";
import citySim from "./examples/index.js";
import { gamePdf } from "./engine/modules/ui/game-pdf.js";
import { gameModels, modelPieces, pieceModel, piecePreview } from "./engine/modules/ui/game-models.js";
import { CELL_MM } from "./engine/modules/ui/physical-game.js";
import { batch, derived, effect, render, state } from "./engine/modules/ui/reactive.js";

const page = new AbortController();
const { signal } = page;
window.addEventListener("pagehide", event => { if (!event.persisted) page.abort(); });
document.querySelector("#print").addEventListener("click", () => window.print(), { signal });

/** @type {(selector: string, root?: ParentNode) => HTMLButtonElement[]} */
const all = (selector, root = document) => [...root.querySelectorAll(selector)].map(el => /** @type {HTMLButtonElement} */ (el));
const piecesGrid = document.querySelector("#pieces .grid");
const search = /** @type {HTMLInputElement} */ (document.querySelector("#pieces input[type=search]"));
const buttons = all("[data-download]");
let town;

// Mount the Creative town off-screen once, then capture it like Settings → Physical game does.
function creativeTown() {
  town ??= new Promise((resolve, reject) => {
    try {
      const { data } = citySim.creativeTown(true);
      const mounted = RepoTown.mount(document.querySelector("#town"), {
        id: "printables", data, game: citySim.game, sound: false, islands: false,
        // onReady can fire during mount(), before `mounted` is assigned.
        onReady: viewer => setTimeout(() => Promise.resolve(mounted.loading).then(() => resolve(viewer), reject)),
      });
    } catch (error) { reject(error); }
  });
  return town;
}

function save(file, download) {
  const href = URL.createObjectURL(file);
  Object.assign(document.createElement("a"), { href, download }).click();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
}

// Chip groups act as single-choice filters.
function chips(selector, key) {
  const group = all(selector);
  const selected = state(group.find(chip => chip.getAttribute("aria-pressed") === "true").dataset[key]);
  for (const chip of group) chip.addEventListener("click", () => selected.set(chip.dataset[key]), { signal });
  effect(() => {
    const value = selected.get();
    for (const chip of group) chip.setAttribute("aria-pressed", String(chip.dataset[key] === value));
  }, { signal });
  return selected;
}

const category = chips("#shop [data-filter]", "filter");
const featured = all("#shop .card");
effect(() => {
  const filter = category.get();
  for (const card of featured) card.hidden = filter !== "all" && !card.dataset.category.split(" ").includes(filter);
}, { signal });

const shop = state({ busy: false, message: "" });
render(document.querySelector("#shop-status"), () => shop.get().message, { signal });
effect(() => {
  const { busy } = shop.get();
  for (const button of buttons) button.disabled = busy;
}, { signal });

for (const button of buttons) button.addEventListener("click", async () => {
  const key = button.dataset.download;
  shop.set({ busy: true, message: "Preparing download…" });
  try {
    const viewer = await creativeTown();
    const snapshot = viewer.physicalGame();
    const file = key === "models" ? await gameModels(snapshot) : await gamePdf(document, snapshot, key, viewer.ui.message);
    if (signal.aborted) return;
    const download = `repotown-${key}.${key === "models" ? "zip" : "pdf"}`;
    save(file, download);
    shop.set({ busy: false, message: `Downloaded ${download}.` });
  } catch (error) {
    town = null;
    shop.set({ busy: false, message: `Export failed. ${error.message}` });
  }
}, { signal });

const GROUPS = { building: "Building", npc: "NPC", terrain: "Terrain" };
const title = text => text.charAt(0).toUpperCase() + text.slice(1);
const group = chips("#pieces [data-group]", "group");
const query = state(search.value);
const message = state("Building the Creative town…");
const pieces = state([]);
search.addEventListener("input", () => query.set(search.value), { signal });
const visible = derived(() => {
  const selected = group.get(), text = query.get().trim().toLowerCase();
  return new Set(pieces.get().filter(entry =>
    (selected === "all" || entry.group === selected) && entry.search.includes(text)));
}, { signal });
render(document.querySelector("#pieces-status"), () => {
  const shown = visible.get().size;
  return message.get() || `${shown} ${shown === 1 ? "piece" : "pieces"}`;
}, { signal });

async function downloadPiece(entry) {
  const { name, busy } = entry;
  busy.set(true);
  message.set(`Preparing ${name}…`);
  try {
    const file = await pieceModel(entry);
    if (signal.aborted) return;
    save(file, `repotown-${name}`);
    message.set(`Downloaded repotown-${name}.`);
  } catch (error) {
    message.set(`Export failed. ${error.message}`);
  } finally {
    busy.set(false);
  }
}

function pieceCard(h, entry) {
  const { piece, group, kind, number, label, name } = entry;
  const w = piece.width ?? 1, d = piece.depth ?? 1;
  const size = w * d === 1 ? "1 cell" : `${w} × ${d} cells`;
  const mm = `${w * CELL_MM} × ${d * CELL_MM}`;
  return h("li", { class: "card", "data-key": name, "data-group": group, "data-search": entry.search },
    h("div", { class: "preview" }, h("span", { class: "badge" }, GROUPS[group]),
      number ? h("span", { class: "badge number" }, `#${number}`) : null,
      h("canvas", { width: 320, height: 320, role: "img", "aria-label": `Preview of ${label}` })),
    h("div", { class: "body" }, h("h3", { title: label }, title(label)),
      h("span", { class: "meta" }, `${title(kind)} · ${size} · ${mm} mm`),
      h("div", { class: "actions" }, h("span", { class: "price" }, "Free"),
        h("button", { type: "button", "data-piece": name, "aria-label": `Download ${label} 3MF`,
          onclick: () => downloadPiece(entry) }, "3MF"))));
}

render(piecesGrid, h => pieces.get().map(entry => pieceCard(h, entry)), { signal });

// Filtering toggles visibility without recreating the canvases or drawing a relief twice.
function bindPreviews(entries) {
  const pending = new Map();
  const draw = new IntersectionObserver(changes => {
    for (const { isIntersecting, target } of changes) if (isIntersecting) {
      draw.unobserve(target);
      const entry = pending.get(target);
      pending.delete(target);
      setTimeout(() => { if (target.isConnected && !signal.aborted) piecePreview(entry, target); });
    }
  }, { rootMargin: "200px" });
  signal.addEventListener("abort", () => draw.disconnect(), { once: true });
  const cards = all(":scope > li", piecesGrid);
  entries.forEach((entry, i) => {
    const canvas = cards[i].querySelector("canvas");
    pending.set(canvas, entry);
    draw.observe(canvas);
    const button = cards[i].querySelector("button");
    effect(() => { button.disabled = entry.busy.get(); }, { signal });
  });
  effect(() => {
    const shown = visible.get();
    cards.forEach((card, i) => { card.hidden = !shown.has(entries[i]); });
  }, { signal });
}

creativeTown().then(viewer => {
  if (signal.aborted) return;
  const entries = modelPieces(viewer.physicalGame()).map(entry => ({ ...entry, busy: state(false),
    search: `${entry.label} ${entry.kind} ${GROUPS[entry.group]} ${entry.number ?? ""}`.toLowerCase() }));
  for (const chip of all("#pieces [data-group]")) {
    const count = entries.filter(e => chip.dataset.group === "all" || e.group === chip.dataset.group).length;
    chip.querySelector("small").textContent = String(count);
  }
  batch(() => { pieces.set(entries); message.set(""); });
  bindPreviews(entries);
  const clearNotice = () => message.set("");
  signal.addEventListener("abort", group.subscribe(clearNotice), { once: true });
  signal.addEventListener("abort", query.subscribe(clearNotice), { once: true });
}, error => {
  town = null;
  message.set(`Could not build the Creative town. ${error.message}`);
});
