import { shoppingList } from "./filaments.js";
import { swatches } from "./engine/modules/ui/print-3mf.js";
import { render } from "./engine/modules/ui/reactive.js";

const reels = shoppingList(location.hash);
const swatch = new Map(swatches.map(([code, name, color]) => [code, { name, color }]));
document.querySelector("[role=status]").textContent = reels
  ? `Bambu Lab's US store can't fill a cart from a link. Open each color (${reels.length}), check the packaging, then choose Add to Cart.`
  : "Invalid filament link. Choose distinct PLA Basic colors.";
render(document.querySelector("#reels"), h => (reels ?? []).map(({ code, pack, url }) =>
  h("li", {}, h("i", { "aria-hidden": "true", style: { background: swatch.get(code).color } }),
    h("div", {}, h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, swatch.get(code).name),
      h("span", { class: "meta" }, `${pack} · ${code}`)))));
