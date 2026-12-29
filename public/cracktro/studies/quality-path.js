import recipe from "./quality-path.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.QualityPath", panels: recipe.panels });
