import recipe from "./review-explanation.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.ReviewExplanation", panels: recipe.panels });
