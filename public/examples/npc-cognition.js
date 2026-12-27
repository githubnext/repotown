import RepoTown from "../engine/city.js";
import { startCognition } from "../cracktro/studies/cognition-town.js";

const { world } = await startCognition(RepoTown, 101, { policy: "hybrid" });
const town = RepoTown.mount(document.querySelector("main"), { id: "town", world });
window.addEventListener("pagehide", () => {
  town.destroy();
  world.disposeProduction();
}, { once: true });
