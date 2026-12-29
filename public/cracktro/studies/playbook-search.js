import recipe from "./playbook-search.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.PlaybookSearch", panels: recipe.panels });
