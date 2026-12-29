import recipe from "./review-bonus.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.ReviewBonus", panels: recipe.panels });
