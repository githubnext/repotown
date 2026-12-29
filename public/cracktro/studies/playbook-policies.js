import recipe from "./playbook-policies.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.PlaybookPolicies", panels: recipe.panels });
