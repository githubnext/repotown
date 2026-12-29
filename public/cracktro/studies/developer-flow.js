import recipe from "./developer-flow.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.DeveloperFlow", panels: recipe.panels });
