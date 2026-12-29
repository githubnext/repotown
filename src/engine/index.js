// RepoTown public API. Pure data and simulation functions (normalize, layout, route, summarize, defineMap,
// defineGame, createWorld, defineWorkflow, toMarkdown, toState, defineActions, toYaml, defineEconomy, sampleRun, defineSound, composeBar,
// cueEvents, definePlaylist; createSound plays them through WebAudio, play replays a history playlist into a viewer)
// and the networked server and client (createServer, connect, worker, joinCity for a shared city without a room, and the
// room bridge hostRoom and roomEndpoint)
// run in Node; publicRepo() follows a public repository anonymously and read only, openSaved() and listSaved() keep
// picked cities in IndexedDB. view() and mount() use browser APIs, and spawn() needs Web Workers.
// Games and NPC scripts are selected by built-in id, never supplied as code.
import { HALL, MEETING_ROOM, CAFETERIA, ENGINES, AVATARS, TRIGGERS, TOOLS, OUTPUTS } from "./catalog.js";
import { defineWorkflow, toMarkdown, toState } from "./workflow.js";
import { defineActions, toYaml, ACTION_TRIGGERS, ACTION_JOBS, ACTION_STEPS, ACTION_PERMISSIONS, RUNNERS } from "./actions.js";
import { createActionRuntime } from "./action-runtime.js";
import { createCAO, inventoryBatch } from "./cao.js";
import { repoAssist, repoAssistAdapter, repoSignals } from "./repo-assist.js";
import { createAutomation, campaignFactorial } from "./automation-study.js";
import { campaignPortfolio } from "./campaign-portfolio.js";
import { campaignSpec, campaignAdapters } from "./campaign-adapters.js";
import { calibration as calibrateActions } from "./action-resources.js";
import { COST, VALUE, DEFAULTS, DAY, DAYS, defineEconomy, sampleRun } from "./economy.js";
import { normalize, summarize } from "./model.js";
import { QUALITY } from "./quality.js";
import { defineDebt } from "./debt.js";
import { FEATURES } from "./features.js";
import { layout, route } from "./layout.js";
import { defineMap, mapInput } from "./map.js";
import { parseRef, resolveRef, linkOf } from "./refs.js";
import { createWorld, defineGame, lotsOf } from "./world.js";
import { definePlaybook, STARTERS } from "./playbooks/manifest.js";
import { defineProduction } from "./playbooks/on-call.js";
import { regionalCalendar } from "./playbooks/regions.js";
import { fiscalPeriod } from "./playbooks/calendar.js";
import { GAMES, SCRIPTS } from "./games.js";
import { view } from "./view.js";
import { defineSound, composeBar, cueEvents, createSound, SCALES, VOICES } from "./sound.js";
import { mount } from "./mount.js";
import { hostPlayers } from "./net/play.js";
import { definePlaylist, play, FORMAT as PLAYLIST } from "./playlist.js";
import { Code, CityError, portEndpoint } from "./net/rpc.js";
import { createServer, SERVICE, METHODS } from "./net/server.js";
import { connect } from "./net/client.js";
import * as net from "./net/worker.js";
import { editTownByte } from "./townbyte/client.js";
import { hostRoom, roomEndpoint } from "./net/room.js";
import { joinCity } from "./net/join.js";
import { joinScreens } from "./net/screens.js";
import { live } from "./real.js";
import { publicRepo, fromRest, parseRepo } from "./github.js";
import { openSaved, listSaved, dbName } from "./saved.js";
import { emptyCity } from "./picker.js";
import { query, diagnostics, advanceTime, fitEntities, QUERIES } from "./debug.js";
import { createTrace, createTraceReplay } from "./trace.js";
import { replayTrace } from "./trace-view.js";
import { createPortfolio, restorePortfolio, replayPortfolio, definePortfolio } from "./portfolio.js";
import { generatePortfolio, importPortfolio } from "./portfolio-generator.js";
import { migrationPortfolio } from "./portfolio-migration.js";
import { activities, archetypes, competencies, neighborhoods } from "./enterprise-catalog.js";
import { enterprisePortfolio, weekendPortfolio } from "./enterprise-example.js";
import { portfolioMetrics } from "./portfolio-metrics.js";
import { portfolioStaffing } from "./portfolio-calendars.js";
import { portfolioManager } from "./portfolio-decisions.js";
import { generateArchitecture } from "./software/generate.js";
import { architectureMetrics } from "./software/metrics.js";

const api = {
  commit: /** @type {string | null} */ (null),
  release: /** @type {Readonly<{repo: string, tag: string}> | null} */ (null),
  normalize, layout, route, summarize, view, mount, hostPlayers, editTownByte,
  definePlaybook, playbooks: STARTERS, defineProduction, regionalCalendar, fiscalPeriod,
  defineMap, mapInput, defineGame, createWorld, parseRef, resolveRef, linkOf, defineWorkflow, toMarkdown, toState,
  triggers: Object.keys(TRIGGERS), tools: Object.keys(TOOLS), outputs: Object.keys(OUTPUTS),
  defineActions, toYaml, createActionRuntime, calibrateActions, actions: Object.freeze({ triggers: Object.keys(ACTION_TRIGGERS), jobs: Object.keys(ACTION_JOBS), steps: Object.keys(ACTION_STEPS),
    permissions: Object.keys(ACTION_PERMISSIONS), runners: Object.keys(RUNNERS) }),
  defineSound, composeBar, cueEvents, createSound, sound: Object.freeze({ scales: Object.keys(SCALES), voices: VOICES, defaults: defineSound() }),
  definePlaylist, play, playlist: Object.freeze({ format: PLAYLIST }),
  defineEconomy, sampleRun, economy: Object.freeze({ cost: COST, value: VALUE, defaults: DEFAULTS, dayLength: DAY, days: DAYS }),
  live, publicRepo, fromRest, parseRepo, openSaved, dbName, listSaved, emptyCity, lotsOf,
  createServer, connect, spawn: net.spawn, joinCity, joinScreens, hostRoom, roomEndpoint, worker: net.worker,
  Code, CityError, portEndpoint, protocol: Object.freeze({ service: SERVICE, methods: METHODS }),
  quality: QUALITY, defineDebt, generateArchitecture, architectureMetrics,
  features: FEATURES,
  diagnostics, query, advanceTime, fitEntities, queries: QUERIES,
  createTrace, createTraceReplay, replayTrace,
  definePortfolio, createPortfolio, restorePortfolio, replayPortfolio, generatePortfolio, importPortfolio, migrationPortfolio,
  portfolioMetrics, portfolioManager,
  createCAO, inventoryBatch, repoAssist, repoAssistAdapter, repoSignals, createAutomation, campaignFactorial,
  campaignPortfolio, campaignSpec, campaignAdapters,
  enterprisePortfolio, weekendPortfolio, portfolioStaffing, enterprise: { activities, archetypes, competencies, neighborhoods },
  HALL, MEETING_ROOM, CAFETERIA, engines: ENGINES, avatars: AVATARS, scripts: Object.freeze(Object.keys(SCRIPTS)),
  games: Object.freeze(Object.keys(GAMES)),
};
// spawn() starts this module as a named worker.
const root = globalThis;
if (typeof root.WorkerGlobalScope === "function" && root instanceof root.WorkerGlobalScope && "name" in root && root.name === net.WORKER_NAME) net.worker(root);
export default api;
