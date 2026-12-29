import recipe from "./agent-delegation.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.AgentDelegation", panels: recipe.panels });
