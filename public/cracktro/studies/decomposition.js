import recipe from "./decomposition.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.Decomposition", panels: recipe.panels });
