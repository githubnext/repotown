import recipe from "./playbook-holdout.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.PlaybookHoldout", panels: recipe.panels });
