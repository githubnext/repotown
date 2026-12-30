import RepoTown from "./engine/city.js";
import citySim from "./examples/index.js";
import { gamePdf } from "./engine/modules/ui/game-pdf.js";
import { gameModels, modelPieces, pieceModel, piecePreview } from "./engine/modules/ui/game-models.js";

const CELL_MM = 15;
/** @type {(selector: string, root?: ParentNode) => HTMLButtonElement[]} */
const all = (selector, root = document) => [...root.querySelectorAll(selector)].map(el => /** @type {HTMLButtonElement} */ (el));
const shopStatus = document.querySelector("#shop-status");
const piecesStatus = document.querySelector("#pieces-status");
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
function chips(selector, onChange) {
  const group = all(selector);
  for (const chip of group) chip.addEventListener("click", () => {
    for (const other of group) other.setAttribute("aria-pressed", String(other === chip));
    onChange(chip);
  });
}

chips("#shop [data-filter]", ({ dataset: { filter } }) => {
  for (const card of all("#shop .card"))
    card.hidden = filter !== "all" && !card.dataset.category.split(" ").includes(filter);
});

for (const button of buttons) button.addEventListener("click", async () => {
  const key = button.dataset.download;
  for (const b of buttons) b.disabled = true;
  shopStatus.textContent = "Preparing download…";
  try {
    const viewer = await creativeTown();
    const snapshot = viewer.physicalGame();
    const file = key === "models" ? await gameModels(snapshot) : await gamePdf(document, snapshot, key, viewer.ui.message);
    const download = `repotown-${key}.${key === "models" ? "zip" : "pdf"}`;
    save(file, download);
    shopStatus.textContent = `Downloaded ${download}.`;
  } catch (error) {
    town = null;
    shopStatus.textContent = `Export failed. ${error.message}`;
  } finally {
    for (const b of buttons) b.disabled = false;
  }
});

const GROUPS = { building: "Building", npc: "NPC", terrain: "Terrain" };
const title = text => text.charAt(0).toUpperCase() + text.slice(1);
const h = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter(child => child != null));
  return el;
};

function pieceCard(entry) {
  const { piece, group, kind, number, label, name } = entry;
  const canvas = h("canvas", { width: 320, height: 320 });
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Preview of ${label}`);
  const w = piece.width ?? 1, d = piece.depth ?? 1;
  const size = w * d === 1 ? "1 cell" : `${w} × ${d} cells`;
  const mm = `${w * CELL_MM} × ${d * CELL_MM}`;
  const button = h("button", { type: "button", textContent: "3MF" });
  button.dataset.piece = name;
  button.setAttribute("aria-label", `Download ${label} 3MF`);
  button.addEventListener("click", async () => {
    button.disabled = true;
    piecesStatus.textContent = `Preparing ${name}…`;
    try {
      save(await pieceModel(entry), `repotown-${name}`);
      piecesStatus.textContent = `Downloaded repotown-${name}.`;
    } catch (error) {
      piecesStatus.textContent = `Export failed. ${error.message}`;
    } finally {
      button.disabled = false;
    }
  });
  const card = h("li", { className: "card" },
    h("div", { className: "preview" }, h("span", { className: "badge", textContent: GROUPS[group] }),
      number ? h("span", { className: "badge number", textContent: `#${number}` }) : null, canvas),
    h("div", { className: "body" }, h("h3", { textContent: title(label), title: label }),
      h("span", { className: "meta", textContent: `${title(kind)} · ${size} · ${mm} mm` }),
      h("div", { className: "actions" }, h("span", { className: "price", textContent: "Free" }), button)));
  Object.assign(card.dataset, { group, search: `${label} ${kind} ${GROUPS[group]} ${number ?? ""}`.toLowerCase() });
  return { card, canvas };
}

// Rasterizing a relief takes a few milliseconds, so draw thumbnails as they scroll into view.
const pending = new Map();
const draw = new IntersectionObserver(entries => {
  for (const { isIntersecting, target } of entries) if (isIntersecting) {
    draw.unobserve(target);
    const entry = pending.get(target);
    pending.delete(target);
    setTimeout(() => piecePreview(entry, target));
  }
}, { rootMargin: "200px" });

let group = "all";
function filterPieces() {
  const query = search.value.trim().toLowerCase();
  let shown = 0;
  for (const card of all(":scope > li", piecesGrid)) {
    card.hidden = group !== "all" && card.dataset.group !== group || !!query && !card.dataset.search.includes(query);
    if (!card.hidden) shown++;
  }
  piecesStatus.textContent = `${shown} ${shown === 1 ? "piece" : "pieces"}`;
}
chips("#pieces [data-group]", chip => { group = chip.dataset.group; filterPieces(); });
search.addEventListener("input", filterPieces);

creativeTown().then(viewer => {
  const entries = modelPieces(viewer.physicalGame());
  for (const chip of all("#pieces [data-group]")) {
    const count = entries.filter(e => chip.dataset.group === "all" || e.group === chip.dataset.group).length;
    chip.querySelector("small").textContent = String(count);
  }
  for (const entry of entries) {
    const { card, canvas } = pieceCard(entry);
    pending.set(canvas, entry);
    draw.observe(canvas);
    piecesGrid.append(card);
  }
  filterPieces();
}, error => {
  town = null;
  piecesStatus.textContent = `Could not build the Creative town. ${error.message}`;
});
