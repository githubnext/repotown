import { readdirSync } from "node:fs";
import studyEntries from "../public/studies.json" with { type: "json" };

// Build and serve only engine modules from the source tree, never arbitrary files in public/.
export const engineRoot = new URL("./engine/", import.meta.url);
export const engineFiles = readdirSync(engineRoot, { recursive: true, encoding: "utf8" })
  .filter(file => file.endsWith(".js") || file.endsWith(".json")).map(file => file.replaceAll("\\", "/")).sort();

export const PUBLIC_FILES = Object.freeze([
  "index.html", "favicon.ico", "favicon.svg", "landing.js", "preview.json", "play.js", "lab.js", "title-tour.js", "levels.js", "mona.js", "random-world.js", "engine/city.js", "engine/debug.js", "engine/room.js",
  "challenge-registry.js", "challenge-definition.js", "crew-chief.js", "storm-season.js", "greenfield.js", "orchestrator.js", "mastery.js", "mastery-profile.js",
  "organization.js", "dividend.js", "difficulty.js", "gameplay-director.js", "growing.js",
  "portfolio.html", "portfolio.js", "portfolio.css",
  "agent-arms-race.html", "agent-arms-race.js", "agent-arms-race.css",
  "invisible-enterprise.html", "invisible-enterprise.js",
  "security-economy.html", "security-economy.js", "security-economy.css",
  "automation-economics.html", "automation-economics.js",
  "going-viral.html", "going-viral.js", "going-viral.css",
  "security-governor.html", "security-governor.js",
  "digital-immune-system.html", "digital-immune-system.js", "digital-immune-system.css", "digital-immune-worker.js",
  "monoculture.html", "monoculture.js", "monoculture.css", "monoculture-worker.js",
  "security-marketplace.html", "security-marketplace.js", "security-marketplace.css",
  "friday-release.html", "friday-release.css", "friday-week.css", "friday-release-page.js",
  "friday-release-worker.js", "friday-release-timeline.js", "friday-week.js",
  "friday-followup-page.js", "friday-followup-worker.js",
  "engine/recipes.json", "ecosystem-example.json",
  "pages.html", "pages-preview.html", "engine/pages/workshop.js", "engine/pages/checks.js", "engine/pages/git.js", "engine/pages/libs.json", "engine/pages/notices.json",
  "printables.html", "printables.js", "piece-viewer.js", "cart.html", "cart.js", "filaments.js",
  "repotown-characters.png", "repotown-logos.png", "repotown-mark.3mf", "repotown-mark.json",
  "studies.html", "studies.js", "studies.json", "study-metrics.js", "study-catalog.js", "study-town.js", "cracktro/sim.js", "cracktro/studies/study.js", "cracktro/studies/panel-trial.js",
  "forecast/correlation.js", "forecast/sampling.js", "forecast/design.js", "forecast/statistics.js", "forecast/engine.js",
  "forecast/study.js", "forecast/decision.js", "forecast/examples.json", "forecast/testing-allocation.json", "forecast/dashboard.js",
  "calibration-dashboard.js", "calibration-example.json", "calibration-recovery.json", "calibration-rollout.json", "calibration-reviews.json",
  "calibration-reconstruction.json", "calibration-public.json", "adequacy-demo.json", "calibration-adequacy.json",
  "calibration-predictive.json", "policy-laboratory.json",
  "research/campaign.js", "research/dashboard.js", "research/design.js", "research/enterprise.js",
  "research/information.js", "research/evidence.json",
  "optimization.js", "optimization-search.js", "optimization-benchmarks.js", "optimization-dashboard.js", "optimization-robust.js",
  "cracktro/studies/optimize-director.json", "cracktro/studies/optimize-rollout.json", "cracktro/studies/optimize-change.json",
  "cracktro/studies/optimize-deliberation.json",
  "cracktro/studies/optimize-going-viral.json",
  "cracktro/studies/rollout.js",
  "cracktro/studies/robust.json",
  "online-benchmarks.js", "optimization-online.js", "cracktro/studies/online.json",
  ...new Set(studyEntries.flatMap(({ id, assets }) =>
    [`${id}.js`, `${id}.json`, ...assets].map(file => `cracktro/studies/${file}`))),
  ...engineFiles.map(file => `engine/modules/${file}`),
  // Unmodified githubnext/cracktro@0cf80845d225e21447b0a477dc1987d879a47456 (skills/cracktro/engine and root license).
  "engine/vendor/cracktro/graph.js", "engine/vendor/cracktro/msagl.js",
  "engine/vendor/cracktro/LICENSE", "engine/vendor/cracktro/msagl-LICENSE.txt",
  "engine/assets/avatars/mona.jpg", "engine/assets/avatars/ducky.jpg", "engine/assets/avatars/clover.jpg",
  "engine/assets/avatars/waypoint.jpg", "engine/assets/avatars/tusk.jpg",
  "engine/assets/avatars/pip.jpg", "engine/assets/avatars/patch.jpg",
  "engine/assets/avatars/beacon.jpg", "engine/assets/avatars/howl.jpg",
  "engine/fictional.html", "engine/fictional.js",
  "examples/index.js", "examples/history.json", "examples/crew.json",
  "examples/decision-intelligence.html", "examples/decision-intelligence.js",
  "examples/deliberation.html", "examples/deliberation.js",
]);
