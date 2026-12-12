// RepoTown public API. Pure data and simulation functions (normalize, layout, route, summarize, defineMap,
// defineGame, createWorld, defineWorkflow, toMarkdown, toState, defineActions, toYaml, defineEconomy, sampleRun, defineSound, composeBar,
// cueEvents, definePlaylist; createSound plays them through WebAudio, play replays a history playlist into a viewer)
// and the networked server and client (createServer, connect, worker, joinCity for a shared city without a room, and the
// room bridge hostRoom and roomEndpoint)
// run in Node; publicRepo() follows a public repository anonymously and read only, openSaved() and listSaved() keep
// picked cities in IndexedDB. view() and mount() use browser APIs, and spawn() needs Web Workers.
// Games are chosen by id (games): built in, or registered by a game file (registerGame);
// the engine never runs code from strings, data or messages.
"use strict";

const { HALL, ENGINES, AVATARS, TRIGGERS, TOOLS, OUTPUTS } = require("./catalog.js");
const { defineWorkflow, toMarkdown, toState } = require("./workflow.js");
const { defineActions, toYaml, ACTION_TRIGGERS, ACTION_JOBS, ACTION_STEPS, ACTION_PERMISSIONS, RUNNERS } = require("./actions.js");
const { COST, VALUE, DEFAULTS, DAY, DAYS, defineEconomy, sampleRun } = require("./economy.js");
const { normalize, summarize } = require("./model.js");
const { QUALITY } = require("./quality.js");
const { layout, route } = require("./layout.js");
const { defineMap, mapInput } = require("./map.js");
const { parseRef, resolveRef, linkOf } = require("./refs.js");
const { createWorld, defineGame, registerGame, lotsOf } = require("./world.js");
const BUILTIN = require("./scripts.js");
const { gameIds } = require("./games.js");
const { view } = require("./view.js");
const { defineSound, composeBar, cueEvents, createSound, SCALES, VOICES } = require("./sound.js");
const { mount } = require("./mount.js");
const { hostPlayers } = require("./net/play.js");
const { definePlaylist, play, FORMAT: PLAYLIST } = require("./playlist.js");
const { Code, CityError, portEndpoint } = require("./net/rpc.js");
const { createServer, SERVICE, METHODS } = require("./net/server.js");
const { connect } = require("./net/client.js");
const net = require("./net/worker.js");
const { hostRoom, roomEndpoint } = require("./net/room.js");
const { joinCity } = require("./net/join.js");
const { live } = require("./real.js");
const { publicRepo, fromRest, parseRepo } = require("./github.js");
const { openSaved, listSaved, dbName } = require("./saved.js");
const { emptyCity } = require("./picker.js");
const { query, diagnostics, advanceTime, QUERIES } = require("./debug.js");

const RELEASE = (null); // repotown-release
const api = {
  commit: null, // Set by the bundler when building from a checkout.
  release: RELEASE && Object.freeze({ ...RELEASE }),
  normalize, layout, route, summarize, view, mount, hostPlayers,
  defineMap, mapInput, defineGame, registerGame, createWorld, parseRef, resolveRef, linkOf, defineWorkflow, toMarkdown, toState,
  triggers: Object.keys(TRIGGERS), tools: Object.keys(TOOLS), outputs: Object.keys(OUTPUTS),
  defineActions, toYaml, actions: Object.freeze({ triggers: Object.keys(ACTION_TRIGGERS), jobs: Object.keys(ACTION_JOBS), steps: Object.keys(ACTION_STEPS),
    permissions: Object.keys(ACTION_PERMISSIONS), runners: Object.keys(RUNNERS) }),
  defineSound, composeBar, cueEvents, createSound, sound: Object.freeze({ scales: Object.keys(SCALES), voices: VOICES, defaults: defineSound() }),
  definePlaylist, play, playlist: Object.freeze({ format: PLAYLIST }),
  defineEconomy, sampleRun, economy: Object.freeze({ cost: COST, value: VALUE, defaults: DEFAULTS, dayLength: DAY, days: DAYS }),
  live, publicRepo, fromRest, parseRepo, openSaved, dbName, listSaved, emptyCity, lotsOf,
  createServer, connect, spawn: net.spawn, joinCity, hostRoom, roomEndpoint, worker: net.worker,
  Code, CityError, portEndpoint, protocol: Object.freeze({ service: SERVICE, methods: METHODS }),
  quality: QUALITY,
  diagnostics, query, advanceTime, queries: QUERIES,
  HALL, engines: ENGINES, avatars: AVATARS, scripts: Object.keys(BUILTIN),
  get games() { return gameIds(); },
};
// engine/city.js started by spawn() as a named worker hosts the server.
const root = globalThis;
if (typeof root.WorkerGlobalScope === "function" && root instanceof root.WorkerGlobalScope && "name" in root && root.name === net.WORKER_NAME) net.worker(root);
module.exports = api;
