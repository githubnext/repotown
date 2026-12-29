import recipe from "./review-overlap.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.ReviewOverlap", panels: recipe.panels });
