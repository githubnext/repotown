import recipe from "./recovery-policy.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.RecoveryPolicy", panels: recipe.panels });
