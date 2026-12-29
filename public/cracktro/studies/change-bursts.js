import recipe from "./change-bursts.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.ChangeBursts", panels: recipe.panels });
