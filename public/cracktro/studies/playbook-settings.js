import recipe from "./playbook-settings.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.PlaybookSettings", panels: recipe.panels });
