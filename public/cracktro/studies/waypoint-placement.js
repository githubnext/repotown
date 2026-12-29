import recipe from "./waypoint-placement.json" with { type: "json" };
import { registerPanelStudy } from "./panel-trial.js";

registerPanelStudy({ service: "repotown.study.v1.WaypointPlacement", panels: recipe.panels });
