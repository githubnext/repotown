import recipe from "./review-routing.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.ReviewRouting", panels: recipe.panels });
