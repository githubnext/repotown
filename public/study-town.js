import RepoTown from "./engine/city.js";
import { reviewTown } from "./cracktro/studies/review-town.js";
import { advanceResilience, communityResilienceTown } from "./cracktro/studies/resilience-town.js";
import { advanceSuccessTown, successTown } from "./cracktro/studies/success-town.js";
import { advanceChangeTown, changeTown } from "./cracktro/studies/change-town.js";
import { greenStormTown } from "./cracktro/studies/green-storm-town.js";
import { aiTrustTown, advanceTrust } from "./cracktro/studies/ai-trust-town.js";
import { catalog, runTrial, studyValue } from "./studies.js";
import { balanceTown, startLearner, startPolicy } from "./cracktro/studies/balance-town.js";
import { organizationTown, startOrganizationPolicy } from "./cracktro/studies/organization-town.js";
import { directorTown, startDirectorPolicy } from "./cracktro/studies/director-town.js";
import { advanceCognition, startCognition } from "./cracktro/studies/cognition-town.js";

async function scenario(id, trial) {
  const { seed, config } = trial;
  switch (id) {
    case "player-mastery": case "gameplay-balance": return balanceTown(seed);
    case "organizational-leverage": return organizationTown(seed, config);
    case "adaptive-players": case "adaptive-director": return directorTown(seed);
    case "review-gates": return reviewTown(seed, config.requiredReviewers, config);
    case "community-resilience": return communityResilienceTown(seed, config);
    case "price-of-success": return successTown(seed, config);
    case "cost-of-change": return changeTown(seed, config);
    case "green-storm": return greenStormTown(seed, config);
    case "ai-trust": return aiTrustTown(seed, config);
    case "dummy": {
      // The queue model has counts, not people, pull requests or a decision history.
      const { state } = await runTrial(trial);
      const issues = Array.from({ length: state.arrived }, (_, i) => ({
        id: `item${i + 1}`, title: `Review item ${i + 1}`, state: i < state.reviewed ? "closed" : "open",
      }));
      return { data: { name: "demo/review-queue", host: false, issues }, game: { game: "town", seed }, playbooks: [] };
    }
    default: throw new Error(`No town for study: ${id}`);
  }
}

export async function explore(container, id, trial) {
  if (["security-marketplace", "agent-arms-race", "security-governor", "automation-economics", "digital-immune-system", "monoculture"].includes(id)) {
    const params = new URLSearchParams({ seed: String(trial.seed), days: String(trial.steps),
      policy: JSON.stringify(trial.config) });
    location.replace(`./${id}.html?${params}`);
    return;
  }
  if (id === "shared-build") {
    const { investigate } = await import("./cracktro/studies/shared-investigation.js");
    return investigate(container, trial);
  }
  if (id === "blind-investigator") {
    const { investigate } = await import("./cracktro/studies/blind-desk.js");
    return investigate(RepoTown, container, trial);
  }
  if (id === "friday-followup") {
    const params = new URLSearchParams({ extension: "1", seed: String(trial.seed), base: trial.config.policy, week: String(trial.steps) });
    location.replace(`./friday-release.html?${params}`);
    return;
  }
  if (id === "friday-release") {
    const params = new URLSearchParams({ seed: String(trial.seed), policy: trial.config.policy, hours: String(trial.steps) });
    location.replace(`./friday-release.html?${params}`);
    return;
  }
  if (id === "phishing-epidemic") {
    const { investigate } = await import("./cracktro/studies/epidemic-investigation.js");
    window.RepoTown = RepoTown;
    return investigate(RepoTown, container, trial);
  }
  if (id === "trusted-maintainer") {
    const { maintainerPair } = await import("./engine/modules/ecosystem/trusted-maintainer.js");
    const pair = maintainerPair(trial.seed, trial.config);
    for (let day = 0; day < trial.steps; day++) pair.advance();
    window.RepoTown = RepoTown;
    window.town = RepoTown.mount(container, { id: "town", data: { name: "port/anchor", host: false },
      game: { game: "town", seed: trial.seed }, ecosystem: pair.incident.graph, islands: false,
      minimap: { open: true, layer: "ecosystem" } });
    await window.town.viewer.ui.ready;
    return;
  }
  if (catalog.get(id)?.archive || ["observability", "actions-capacity", "runner-provisioning", "enterprise-capacity", "calibrated-enterprise", "enterprise-digital-twin"].includes(id)) {
    // Reduced trials return observations, not a restorable city. Show the exact cutoff in the study dashboard.
    const { state } = await runTrial(trial);
    const entry = catalog.get(id);
    const rows = entry.metrics.map(metric => ({ id: metric, kind: "trial", arm: trial.arm,
      seed: trial.seed, metric, value: studyValue(entry, state[metric], metric) }));
    window.RepoTown = RepoTown;
    window.town = RepoTown.mount(container, { id: "town", data: { name: `demo/${id}`, host: false },
      game: { game: "town", seed: trial.seed } });
    await window.town.viewer.ui.ready;
    await window.town.viewer.ui.showStudy({ id, metrics: entry.metrics, rows, steps: trial.steps, seeds: 1 });
    return;
  }
  if (id === "endless-pull-request") {
    const { startEndless, advanceEndless } = await import("./cracktro/studies/endless-town.js");
    const run = startEndless(RepoTown, trial.seed, trial.config);
    for (let month = 1; month <= trial.steps; month++) advanceEndless(run, month);
    window.RepoTown = RepoTown;
    window.town = RepoTown.mount(container, { id: "town", world: run.world });
    await window.town.viewer.ui.ready;
    return;
  }
  if (id === "fragile-ecosystem") {
    const { scenario, bindTrial, advanceDay } = await import("./cracktro/studies/fragile-town.js");
    const graph = scenario(trial.seed, trial.config);
    const world = RepoTown.createWorld({ name: graph.repositories[0].name, host: false },
      { game: "town", seed: trial.seed, simulation: { ecosystem: graph } });
    const replay = bindTrial(world.ecosystem, graph, trial.config);
    for (let day = 1; day <= trial.steps; day++) advanceDay(replay, day);
    window.RepoTown = RepoTown;
    window.town = RepoTown.mount(container, { id: "town", world, minimap: { open: true, layer: "ecosystem" } });
    await window.town.viewer.ui.ready;
    return;
  }
  if (id === "npc-cognition") {
    const state = await startCognition(RepoTown, trial.seed, trial.config);
    for (let day = 0; day < trial.steps; day++) await advanceCognition(state, day);
    window.RepoTown = RepoTown;
    window.town = RepoTown.mount(container, { id: "town", world: state.world });
    await window.town.viewer.ui.ready;
    return;
  }
  const { data, game, playbooks } = await scenario(id, trial);
  const { seed, config, steps } = trial;
  window.RepoTown = RepoTown;
  window.town = RepoTown.mount(container, { id: "town", data, game });
  const { viewer } = window.town;
  const { world } = viewer;
  for (const { manifest, developers } of playbooks) {
    const book = typeof manifest === "string" ? RepoTown.playbooks.find(item => item.id === manifest) : manifest;
    world.playbooks.enable(book, developers);
  }
  await viewer.ui.ready;
  if (id === "dummy") return;
  if (["gameplay-balance", "player-mastery", "organizational-leverage", "adaptive-director", "adaptive-players"].includes(id)) {
    if (id === "player-mastery") startLearner(world, config);
    else if (id === "organizational-leverage") startOrganizationPolicy(world, config);
    else if (id === "adaptive-director") startDirectorPolicy(world, config);
    else if (id === "adaptive-players") {
      if (!globalThis.CracktroSim) await import("./cracktro/sim.js");
      const { startPopulationPolicy } = await import("./cracktro/studies/population-town.js");
      startPopulationPolicy(world, config);
    }
    else startPolicy(world, config);
    RepoTown.advanceTime("town", { game: steps * 20 });
    if (world.frame !== steps * 600 || world.errors.length) throw new Error(world.errors[0]?.message ?? "Missed gameplay cutoff.");
  } else if (id === "cost-of-change") {
    for (let month = 1; month <= steps; month++) await advanceChangeTown(RepoTown, world, seed, config, month);
  } else if (id === "price-of-success") {
    for (let day = 0; day < steps; day++) await advanceSuccessTown(RepoTown, world, seed, config, day);
  } else if (id === "community-resilience") {
    for (let day = 0; day < steps; day++)
      advanceResilience(RepoTown, world, seed, config, day, () => RepoTown.advanceTime("town", { game: 20 }));
  } else if (id === "ai-trust") {
    for (let day = 0; day < steps; day++)
      advanceTrust(RepoTown, world, seed, config, day, () => RepoTown.advanceTime("town", { game: 20 }));
  } else {
    // The review model observes eight-hour intervals, Green Storm one hour.
    const hours = steps * (id === "review-gates" ? 8 : 1);
    RepoTown.advanceTime("town", { game: hours * 20 / 24 });
    if (world.playbooks.room().now !== (9 + hours) * 3600) throw new Error("Town missed the study cutoff.");
  }
}
