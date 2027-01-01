import RepoTown from "./engine/city.js";
import citySim from "./examples/index.js";
import { gamePdf } from "./engine/modules/ui/game-pdf.js";
import { catalogModels, gameModels, modelPieces, pieceJob, pieceMesh, piecePreview, reelInventory } from "./engine/modules/ui/game-models.js";
import { bambuReels, printJson } from "./engine/modules/ui/print-3mf.js";
import { offers, productUrl } from "./filaments.js";
import { createPieceViewer, meshFrom3mf } from "./piece-viewer.js";
import markSettings from "./repotown-mark.json" with { type: "json" };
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
const catalog = state([]);
search.addEventListener("input", () => query.set(search.value), { signal });
const visible = derived(() => {
  const selected = group.get(), text = query.get().trim().toLowerCase();
  const number = /^#(\d+)$/.exec(text);
  return new Set(catalog.get().filter(entry =>
    (selected === "all" || entry.group === selected) && entry.copies.some(copy =>
      number ? copy.number === Number(number[1]) : copy.search.includes(text))));
}, { signal });
render(document.querySelector("#pieces-status"), () => {
  const shown = visible.get().size;
  return message.get() || `${shown} ${shown === 1 ? "model" : "models"}`;
}, { signal });

async function downloadPiece(entry) {
  const { name, busy } = entry;
  busy.set(true);
  message.set(`Preparing ${name}…`);
  try {
    const file = await pieceJob(entry).file();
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
  const { piece, group, kind, number, label, name, copies } = entry;
  const shared = copies.length > 1;
  const heading = shared ? kind : label;
  const w = piece.width ?? 1, d = piece.depth ?? 1;
  const size = w * d === 1 ? "1 cell" : `${w} × ${d} cells`;
  const roundMm = v => Number(v.toFixed(2));
  const mm = `${roundMm(w * CELL_MM)} × ${roundMm(d * CELL_MM)}`;
  return h("li", { class: "card", "data-key": name, "data-group": group },
    h("div", { class: "preview" }, h("span", { class: "badge" }, GROUPS[group]),
      shared || number ? h("span", { class: "badge number" }, shared ? `${copies.length} copies` : `#${number}`) : null,
      h("canvas", { width: 400, height: 300, role: "img", "aria-label": `3D preview of ${heading}. Drag or use arrow keys to rotate.` }),
      h("span", { class: "orbit-hint", "aria-hidden": "true" }, "Drag to rotate")),
    h("div", { class: "body" }, h("h3", { title: heading }, title(heading)),
      h("span", { class: "meta" }, `${shared ? "" : `${title(kind)} · `}${size} · ${mm} mm`),
      shared ? h("details", { class: "meta" }, h("summary", {}, "Board pieces"),
        h("ul", {}, copies.map(copy => h("li", {}, `#${copy.number} ${copy.label}`)))) : null,
      h("div", { class: "actions" }, h("span", { class: "price" }, "Free"),
        h("button", { type: "button", "data-piece": name, "aria-label": `Download ${heading} 3MF`,
          onclick: () => downloadPiece(entry) }, "3MF"))));
}

render(piecesGrid, h => catalog.get().map(entry => pieceCard(h, entry)), { signal });

const part = /** @type {HTMLSelectElement} */ (document.querySelector("#print-part"));
const selected = state("mark");
const printStatus = state("");
const printing = state(false);
render(part, h => [
  h("option", { value: "mark" }, "Branch-street mark"),
  ...pieces.get().map(({ name, number, label }) => h("option", { value: name }, `${number ? `#${number} ` : ""}${title(label)}`)),
], { signal });
part.addEventListener("change", () => {
  selected.set(part.value);
  printStatus.set("");
}, { signal });
const plan = derived(() => {
  const entry = pieces.get().find(item => item.name === selected.get());
  if (entry) return { name: `repotown-${entry.name}`, ...pieceJob(entry) };
  return { name: "repotown-mark.3mf", settings: markSettings, reels: bambuReels(markSettings) };
}, { signal });

render(document.querySelector("#filament-cart"), h => {
  const codes = plan.get().reels.map(reel => reel.code);
  return h("a", { class: "button secondary", target: "_blank", rel: "noopener noreferrer",
    href: `cart.html#${codes.join(",")}` }, `Shop US reels (${codes.length})`);
}, { signal });
render(document.querySelector("#reels"), h => plan.get().reels.map(reel =>
  h("li", {}, h("i", { "aria-hidden": "true", style: { background: reel.color } }),
    h("div", {}, h("a", { href: productUrl(reel.code),
      target: "_blank", rel: "noopener noreferrer" }, `${reel.tray} · ${reel.name}`),
    h("span", { class: "meta" }, `${offers[reel.code][1]} · ${reel.code} · ${reel.target}`)))), { signal });
const worldReels = derived(() => reelInventory(pieces.get().map(entry =>
  ({ name: entry.name, reels: pieceJob(entry).reels }))), { signal });
render(document.querySelector("#world-filament-cart"), h => {
  const reels = worldReels.get();
  if (!reels.length) return h("span", { class: "meta" }, "Building inventory…");
  const codes = reels.map(reel => reel.code);
  return h("a", { class: "button secondary", target: "_blank", rel: "noopener noreferrer",
    href: `cart.html#${codes.join(",")}` }, `Shop all US reels (${codes.length})`);
}, { signal });
render(document.querySelector("#world-reels"), h => worldReels.get().map(reel =>
  h("li", {}, h("i", { "aria-hidden": "true", style: { background: reel.color } }),
    h("div", {}, h("a", { href: productUrl(reel.code),
      target: "_blank", rel: "noopener noreferrer" }, reel.name),
    h("span", { class: "meta" }, `${offers[reel.code][1]} · ${reel.code} · ${reel.target}`)))), { signal });
render(document.querySelector("#print-command"), () =>
  `node scripts/print-3mf.mjs ${plan.get().name} --printer desk --print`, { signal });
render(document.querySelector("#print-status"), () => printStatus.get(), { signal });
const printButtons = all("#bambu-lab button");
effect(() => {
  part.disabled = printing.get();
  for (const button of printButtons) button.disabled = printing.get() || (button.id === "game-reels" && !pieces.get().length);
}, { signal });
for (const button of printButtons) button.addEventListener("click", async () => {
  const job = plan.get(), stem = job.name.slice(0, -4);
  printing.set(true);
  printStatus.set("Preparing download…");
  try {
    if (button.id === "game-reels") {
      const parts = pieces.get().map(entry => ({ name: entry.name, reels: pieceJob(entry).reels }));
      save(printJson(reelInventory(parts)), "repotown-game-reels.json");
    } else if (button.id === "print-reels") save(printJson(job.reels), `${stem}-reels.json`);
    else if (button.id === "print-preset") save(printJson(job.settings), `${stem}-preset.json`);
    else if ("file" in job) {
      const file = await job.file();
      if (!signal.aborted) save(file, job.name);
    } else Object.assign(document.createElement("a"), { href: job.name, download: job.name }).click();
    printStatus.set("Download started.");
  } catch (error) {
    printStatus.set(`Export failed. ${error.message}`);
  } finally {
    printing.set(false);
  }
}, { signal });

const pieceViewer = createPieceViewer({ signal });

if (pieceViewer) {
  fetch("repotown-mark.3mf", { signal })
    .then(res => res.ok ? res.arrayBuffer() : Promise.reject(new Error(res.statusText)))
    .then(meshFrom3mf)
    .then(mesh => {
      if (signal.aborted) return;
      const box = document.querySelector("#mark-preview");
      const canvas = box?.querySelector("canvas");
      const img = box?.querySelector("img.mark");
      if (canvas && pieceViewer.attach(canvas, "repotown-mark", () => mesh)) {
        canvas.hidden = false;
        if (img instanceof HTMLImageElement) img.hidden = true;
      }
    })
    .catch(() => {});
}

// Filtering toggles visibility without recreating the canvases or drawing a relief twice.
function bindPreviews(entries) {
  const pending = new Map();
  const draw = new IntersectionObserver(changes => {
    for (const { isIntersecting, target } of changes) if (isIntersecting) {
      draw.unobserve(target);
      const entry = pending.get(target);
      pending.delete(target);
      setTimeout(() => {
        if (!target.isConnected || signal.aborted) return;
        if (!pieceViewer?.attach(target, entry.name, () => pieceMesh(entry))) piecePreview(entry, target);
      });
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
  const entries = modelPieces(viewer.physicalGame()).map(entry => ({ ...entry,
    search: `${entry.label} ${entry.kind} ${GROUPS[entry.group]} ${entry.number ? `#${entry.number}` : ""}`.toLowerCase() }));
  const cards = catalogModels(entries).map(entry => ({ ...entry, busy: state(false) }));
  for (const chip of all("#pieces [data-group]")) {
    const count = cards.filter(e => chip.dataset.group === "all" || e.group === chip.dataset.group).length;
    chip.querySelector("small").textContent = String(count);
  }
  batch(() => { pieces.set(entries); catalog.set(cards); message.set(""); });
  bindPreviews(cards);
  const clearNotice = () => message.set("");
  signal.addEventListener("abort", group.subscribe(clearNotice), { once: true });
  signal.addEventListener("abort", query.subscribe(clearNotice), { once: true });
}).catch(error => {
  town = null;
  message.set(`Could not build the Creative town. ${error.message}`);
});
