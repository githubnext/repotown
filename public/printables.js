import RepoTown from "./engine/city.js";
import citySim from "./examples/index.js";
import { gamePdf } from "./engine/modules/ui/game-pdf.js";
import { gameModels } from "./engine/modules/ui/game-models.js";

const status = document.querySelector("#board-game [role=status]");
const buttons = [...document.querySelectorAll("[data-download]")];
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

for (const button of buttons) button.addEventListener("click", async () => {
  const key = button.dataset.download;
  for (const b of buttons) b.disabled = true;
  status.textContent = "Preparing download…";
  try {
    const viewer = await creativeTown();
    const snapshot = viewer.physicalGame();
    const file = key === "models" ? await gameModels(snapshot) : await gamePdf(document, snapshot, key, viewer.ui.message);
    const href = URL.createObjectURL(file), download = `repotown-${key}.${key === "models" ? "zip" : "pdf"}`;
    Object.assign(document.createElement("a"), { href, download }).click();
    setTimeout(() => URL.revokeObjectURL(href), 30000);
    status.textContent = `Downloaded ${download}.`;
  } catch (error) {
    town = null;
    status.textContent = `Export failed. ${error.message}`;
  } finally {
    for (const b of buttons) b.disabled = false;
  }
});
