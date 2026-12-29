import recipe from "./rollout-policy.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.RolloutPolicy", panels: recipe.panels });
