import recipe from "./review-capacity.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.ReviewCapacity", panels: recipe.panels });
