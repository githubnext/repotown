import recipe from "./playbook-followup.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.PlaybookFollowup", panels: recipe.panels });
