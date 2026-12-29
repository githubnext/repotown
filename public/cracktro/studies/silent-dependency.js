import recipe from "./silent-dependency.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.SilentDependency", panels: recipe.panels });
