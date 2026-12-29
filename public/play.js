import "./landing.js";
import "./engine/debug.js";
import RepoTown from "./engine/city.js";
import { cloverConsole } from "./engine/modules/clover.js";
import { forwardOtel } from "./engine/modules/otel-forward.js";
import { parseLabDraft, scenarioConfig } from "./engine/modules/lab.js";
import { createLab } from "./lab.js";
import { createSettings } from "./engine/modules/ui/settings.js";
import creativeDashboard from "./engine/modules/ui/creative-dashboard.json" with { type: "json" };
import { OCTICONS, octiconSvg } from "./engine/modules/octicons.js";
import { PITCH, lotAt } from "./engine/modules/layout.js";
import citySim from "./examples/index.js";
import { challengeStorageKey, createLevels, guide, levels, playLevel, updateTutorialCopy } from "./levels.js";
import { monaGuide } from "./mona.js";
import { describeMastery, openProfile, profileDashboard } from "./mastery-profile.js";
import { createMastery } from "./mastery.js";
import { difficulty } from "./difficulty.js";
import { organizationReport } from "./organization.js";
import { randomWorld, worldDialog, openWorld } from "./random-world.js";
import { checkRecipeSize } from "./engine/modules/random-recipe.js";
import { startTitleTour, titleTour } from "./title-tour.js";

const reportCanvasLoad = window.RepoTownCanvasLoad;
reportCanvasLoad?.("script-started");

// Keep the standalone page inspectable from the console and diagnostics tools.
window.RepoTown = RepoTown;
window.citySim = citySim;

/** @type {WeakMap<NonNullable<ReturnType<typeof RepoTown.mount>["viewer"]>, Promise<void>>} */
const cloverStartup = new WeakMap();

export function cloverReady(viewer) {
  const ready = cloverStartup.get(viewer);
  if (!ready) throw new Error("Clover was not started for this viewer.");
  return ready;
}

(async () => {
  const landing = window.RepoTownLanding;
  landing?.boot();
  const trace = document.getElementById("trace");
  const captureButton = trace.querySelector("button"), output = trace.querySelector("pre");
  const menu = /** @type {HTMLDialogElement} */ (document.querySelector("#menu"));
  const results = /** @type {HTMLDialogElement} */ (document.querySelector("#challenge-results"));
  for (const section of results.querySelectorAll("details")) {
    section.addEventListener("toggle", () => {
      if (section.open && results.dataset.outcome === "win") section.scrollIntoView({ block: "nearest" });
    });
  }
  results.querySelector("button[data-replay]").addEventListener("click", () => location.reload());
  const mona = monaGuide(document.getElementById("mona"), {
    guide,
    inset() {
      const head = document.querySelector("main .ccity-head")?.getBoundingClientRect();
      const floor = Math.min(innerHeight, ...[...document.querySelectorAll("main .ccity-daylight, main footer")]
        .map(el => el.getBoundingClientRect()).filter(box => box.height).map(box => box.top));
      return { top: (head?.height ? head.bottom : 0) + 8, bottom: innerHeight - floor + 8 };
    },
  });
  const title = document.title;
  const themes = menu.querySelector("#theme");
  let theme = "night";
  const params = new URLSearchParams(location.search);
  const fragment = () => new URLSearchParams(location.hash.slice(1));
  const requestedLevel = () => fragment().get("level") ?? params.get("level");
  const labScenario = fragment().get("labScenario");
  const practice = params.has("practice") || labScenario !== null;
  const minimal = practice && window !== window.parent && params.has("minimal");
  document.querySelector("main").classList.toggle("minimal", minimal);
  let stageVisible = true;
  if (practice && window !== window.parent) {
    window.addEventListener("cracktro:stage-visibility", event => {
      const detail = /** @type {CustomEvent} */ (event).detail;
      if (detail?.source !== "cracktro" || typeof detail.visible !== "boolean" || stageVisible === detail.visible) return;
      stageVisible = detail.visible;
      if (stageVisible) window.town?.viewer?.resume();
      else window.town?.viewer?.cancel();
    });
    window.cracktroDispose = () => window.town?.destroy();
  }
  class MissingLevelError extends Error {}
  let startupError;
  function captureTrace() {
    const viewer = window.town?.viewer;
    if (!viewer) {
      return {
        state: null,
        navigation: null,
        events: { total: 0, items: [] },
        errors: { total: 1, items: [{ phase: "startup", message: startupError.message }] },
        entities: { total: 0, items: [] },
      };
    }
    const query = what => RepoTown.query(viewer.debugId, { what, limit: 12 });
    return {
      state: query("state"),
      navigation: query("navigation"),
      events: query("events"),
      errors: query("errors"),
      entities: query("entities"),
    };
  }
  captureButton.addEventListener("click", () => {
    try {
      output.setAttribute("role", "status");
      output.textContent = JSON.stringify(captureTrace(), null, 2);
    } catch (error) {
      output.setAttribute("role", "alert");
      output.textContent = `City trace could not be captured: ${error.message}`;
      console.error(error);
    }
  });
  const sample = {
    name: "sample/playtest",
    issues: [{ id: "bug", number: 1, title: "Fix the station clock", state: "open" }],
    pulls: [{ id: "fix", number: 2, title: "Repair the clock", state: "open", checks: "success", review: "approved", closes: "bug" }],
    agents: [{ id: "triage", name: "Issue triage", engine: "copilot", workflow: { on: "issues", outputs: ["add-labels"] } }],
    people: [{ id: "m", avatar: "mona", visits: ["triage", "fix"] }, { id: "d", avatar: "ducky", visits: ["bug"] }],
  };
  const revision = RepoTown.commit || RepoTown.release?.tag;
  const source = /** @type {HTMLAnchorElement} */ (menu.querySelector("#source"));
  source.prepend(octiconSvg(document, OCTICONS.code, "currentColor"));
  source.href = `https://github.com/githubnext/repotown${revision ? `/commit/${revision}` : ""}`;
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  if (revision) source.title = `Open RepoTown commit ${revision} on GitHub`;
  function failed(error) {
    reportCanvasLoad?.("startup-error");
    startupError = error;
    const missing = error instanceof MissingLevelError;
    const failure = document.getElementById("startup-error");
    failure.hidden = false;
    failure.querySelector(".error-map span").textContent = missing ? "404" : "!";
    failure.querySelector(".error-code").textContent = missing ? "404 / LEVEL NOT FOUND" : "CITY UNAVAILABLE";
    const heading = failure.querySelector("h1");
    heading.textContent = missing ? "This level is off the map." : "This town couldn't open.";
    failure.querySelector(".error-description").textContent = missing ?
      "That level may have moved, or the link took a wrong turn. Choose a level to get back into town." :
      "Something stopped the city from starting. Try another level, or explore a fresh town in Creative mode.";
    failure.querySelector("pre").textContent = error.message;
    for (const link of failure.querySelectorAll("a")) {
      const query = new URLSearchParams(link.getAttribute("href"));
      if (practice) query.set("practice", "");
      if (theme !== "night") query.set("theme", theme);
      link.setAttribute("href", `?${query}`);
    }
    const main = document.querySelector("main");
    main.inert = false;
    main.classList.add("failed");
    main.replaceChildren(failure);
    if (menu.open) menu.close();
    landing?.dismiss();
    document.title = missing ? "Level not found · RepoTown" : "City unavailable · RepoTown";
    heading.focus();
    trace.hidden = false;
    captureButton.disabled = false;
    output.textContent = "";
    console.error(error);
  }
  let canvasKeys;
  function localKey(name, persist = true) {
    if (practice) return null;
    const id = `repotown-${name}`;
    if (canvasKeys?.[name]) return canvasKeys[name];
    const hash = new URLSearchParams(location.hash.slice(1)), fresh = hash.get(name);
    if (fresh !== null) {
      hash.delete(name);
      history.replaceState(history.state, "", location.pathname + location.search + (hash.size ? `#${hash}` : ""));
    }
    if (!document.querySelector(`meta[name="${id}"]`)) return null;
    if (!persist) return fresh;
    try {
      if (fresh) sessionStorage.setItem(id, fresh);
      return fresh || sessionStorage.getItem(id);
    } catch {
      console.warn(`${name}: tab storage unavailable. Reopen the private link after reloading.`);
      return fresh;
    }
  }
  async function inflate(text) {
    const bytes = Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(stream).text();
  }
  // `node src/runtime/serve.mjs --multiplayer`: join the shared city with the token from the join link's fragment.
  async function joinShared() {
    const hash = new URLSearchParams(location.hash.slice(1)), fresh = hash.get("join");
    if (fresh) {
      sessionStorage.setItem("repotown-join", fresh);
      history.replaceState(null, "", location.pathname + location.search);
    }
    const token = fresh || sessionStorage.getItem("repotown-join");
    if (!token) throw new Error("open the join link printed by node src/runtime/serve.mjs --multiplayer");
    return RepoTown.joinCity({ token });
  }
  try {
    const requested = fragment().get("theme") ?? params.get("theme");
    if (Object.hasOwn(citySim.skins, requested)) theme = requested;
    citySim.skin(theme);
    const crew = params.has("demo") && params.has("crew") && !params.has("config") && !params.has("configz");
    const configured = labScenario !== null || crew || params.has("config") || params.has("configz");
    const design = labScenario === null ? null : parseLabDraft(labScenario);
    if (design && design.kind !== "scenario") throw new Error("Expected a Lab scenario.");
    const configText = design ? null : params.has("configz") ? await inflate(params.get("configz")) : params.get("config");
    const config = design?.kind === "scenario" ? scenarioConfig(design) : crew ? (await import("./examples/crew.json", { with: { type: "json" } })).default :
      configured ? JSON.parse(configText) : {};
    if (design) document.title = `${design.title} · RepoTown`;
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Expected a JSON object");
    if (Object.hasOwn(config, "world")) checkRecipeSize(configText);
    // ?zen watches a town read only while the camera follows its stories; ?zen=7 picks the random town's seed.
    const zen = params.has("zen") || config.view?.mosaic !== undefined;
    const repoNumber = Number(params.get("repo") ?? 1);
    const generated = Object.hasOwn(config, "world") ? randomWorld(config.world, repoNumber) :
      zen && !configured ? randomWorld({ seed: Number(params.get("zen")) || 1, repos: 1, size: 8, affinity: 50, experience: 50, workload: 2 }, 1) : null;
    for (const key of Object.keys(config)) {
      if (!(generated ? ["world", "view"] : ["data", "game", "extensions", "locale", "view", "playbooks"]).includes(key)) throw new Error(`Unknown option: ${key}`);
    }
    if (!design && window.RepoTownCanvasLaunch) canvasKeys = await window.RepoTownCanvasLaunch;
    const clover = !generated && localKey("clover"), modelsKey = !generated && localKey("models");
    const libraryKey = !generated && localKey("playbooks"), replayKey = !generated && localKey("replay");
    const otelKey = localKey("otel", false);
    let stopForwarding;
    const canvasKey = localKey("copilot-canvas");
    if (canvasKey) {
      import("./engine/modules/copilot-canvas.js").then(({ connect }) => connect(canvasKey, params.get("canvas-view"))).catch(error => {
        reportCanvasLoad?.("bridge-error");
        console.warn("RepoTown: Copilot diagnostics disconnected", error);
      });
    }
    const playbookLibrary = libraryKey ? fetch("/.repotown/playbooks", {
      mode: "same-origin", redirect: "error", cache: "no-store", headers: { Authorization: `Bearer ${libraryKey}` },
    }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
      return data;
    }).catch(error => ({ manifests: [], diagnostics: [`Could not load checkout playbooks: ${error.message}`] })) : null;
    const creative = !generated && params.has("creative");
    const creativeMode = creative || !generated && params.has("town");
    function creativeOptions(game) {
      if (!creativeMode) return game;
      if (typeof game === "string") game = { game };
      return !game || typeof game !== "object" || "simulation" in game ? game : { ...game, simulation: { aiTrust: {} } };
    }
    // The auto-updating demo owns its cast. Creative uses the same town with editable residents.
    const sampleGame = creativeOptions({ ...citySim.game, production: params.has("observability") ?
      { observability: { head: .1, errorsOnly: false, capacity: 1500, queue: 4500 } } : params.has("production"),
      ...(params.has("demo") && !creative && { features: { npcEditor: false } }) });
    const initialView = config.view ?? {};
    if (typeof initialView !== "object" || Array.isArray(initialView)) throw new Error("view: expected an object");
    for (const [key, value] of Object.entries(initialView)) {
      if (key === "goal" && value === "soc2") continue;
      if (key === "soc2Policy" || key === "soc2Reviews") continue;
      if (key === "renderBudget" || key === "mosaic") continue;
      if (generated) throw new Error(`Unknown world view option: ${key}`);
      if (key === "minimap" || key === "counters" || key === "navigationButtons") continue;
      if (key === "motion" || key === "sound" || key === "editor") {
        if (value !== false) throw new Error(`view.${key}: only false is accepted`);
        continue;
      }
      if (key !== "select" && key !== "focus") throw new Error(`Unknown view option: ${key}`);
      if (typeof value !== "string") throw new Error(`view.${key}: expected an item id`);
    }
    const counters = params.get("counters");
    const navigation = params.get("navigationButtons");
    if (navigation !== null && navigation !== "0" && navigation !== "1") throw new Error("navigationButtons: expected 0 or 1");
    const display = new URLSearchParams();
    if (counters !== null) display.set("counters", counters);
    if (navigation !== null) display.set("navigationButtons", navigation);
    const live = !practice && !generated && document.querySelector('meta[name="repotown-live"]') &&
      RepoTown.live({ token: canvasKeys?.city });
    const multiplayer = document.querySelector('meta[name="repotown-multiplayer"]');
    const screens = params.has("screens") && !multiplayer && !live && !practice && !generated &&
      !globalThis.RepoTownRoom && !globalThis.CracktroRoom && !document.querySelector('meta[name="repotown-hosted"]');
    const shared = !practice && !generated && multiplayer ? joinShared() : screens ? RepoTown.joinScreens({
      name: params.get("screens") || "default", data: config.data ?? (configured ? sample : citySim.snapshot()),
      game: config.game ?? (configured ? { game: "town", seed: "playtest" } : sampleGame),
    }) : null;
    const islands = !design && !params.has("room") && !globalThis.RepoTownRoom && !globalThis.CracktroRoom &&
      (params.has("islands") ? "map" : true);
    const hashLevels = !live && !shared && !configured && !generated && !globalThis.RepoTownRoom && !globalThis.CracktroRoom &&
      !["creative", "demo", "town", "islands", "picker", "history", "build", "review", "story", "room"].some(key => params.has(key));
    if (hashLevels && params.has("level")) {
      const hash = fragment();
      if (!hash.has("level")) hash.set("level", params.get("level"));
      params.delete("level");
      const url = new URL(location.href);
      url.searchParams.delete("level");
      url.hash = hash.toString();
      history.replaceState(history.state, "", url);
    }
    if (live || shared) menu.querySelector("nav").hidden = true;
    else worldDialog(() => theme, generated?.config, practice, display, repoNumber);
    // A shared practice link starts at the named lesson without reading or writing campaign saves.
    const practiceProgress = new Map();
    if (practice) {
      const start = levels.findIndex(level => level.id === requestedLevel());
      for (const level of levels.slice(0, Math.max(0, start))) {
        if (level.kind === "challenge") practiceProgress.set(challengeStorageKey(level), JSON.stringify({ cleared: true }));
        else practiceProgress.set(`repotown-level:${level.id}`, String(level.metric.target));
      }
    }
    const campaignHost = practice ? { localStorage: {
      getItem: key => practiceProgress.get(key) ?? null,
      setItem: (key, value) => practiceProgress.set(key, value),
    } } : window;
    let campaign = live || shared ? [] : createLevels(levels, campaignHost);
    let catalog;
    /** @type {EventSource | undefined} */
    let tutorial;
    /** @type {typeof campaign[number]} */
    let active;
    /** @type {ReturnType<typeof playLevel>} */
    let mission;
    let tutorialGuideSelected = false;
    let admission = false, seeded = false, steps, timer, unfollow;
    function scenario() {
      if (generated) return Object.assign(generated, initialView, zen && { zen: true });
      if (live) return { live };
      if (shared) return null;
      if (configured) {
        const { data = creative ? citySim.snapshot : sample, game = creative ? citySim.game : { game: "town", seed: "playtest" },
          extensions = creative && config.data === undefined ? [creativeDashboard] : undefined } = config;
        if (game === null) throw new Error("Expected a game id or game options");
        return { data, game: creativeOptions(game), links: creative && !practice, islands, extensions, locale: config.locale,
          ...design && { room: false }, ...initialView, ...zen && { zen: true } };
      }
      if (!practice && params.has("picker")) return { picker: { repos: ["githubnext/repotown"] }, data: citySim.snapshot, islands };
      if (params.has("history")) return { playlist: "examples/history.json", replay: { loop: true } };
      if (params.has("build")) return { data: citySim.features, game: { game: "build", seed: "floors" } };
      if (params.has("review") || params.has("story")) {
        steps = params.has("review") ? citySim.review.map(({ focus }, i) => ({ focus, data: citySim.reviewState(i) })) : citySim.story;
        return { world: RepoTown.createWorld(steps[0].data, undefined, { replay: true }), links: false };
      }
      const id = requestedLevel();
      const freePlay = params.has("creative") || params.has("demo") || params.has("town") || params.has("islands");
      if (id !== null && !freePlay) {
        const level = campaign.find(level => level.id === id);
        if (!level) throw new MissingLevelError(`Unknown level: ${id}`);
        if (!level.blockedBy) {
          active = level;
          return {
            ...level.config,
            realTime: true,
            simulationRate: level.challenge?.rate,
            inset: () => {
              const head = levelViewer?.el.querySelector(".ccity-head")?.getBoundingClientRect();
              return { top: head?.width > innerWidth / 2 ? head.bottom : 48, bottom: 42 };
            },
            lotAction: lot => mission?.canBuild(lot) ? tile => {
              if (introShot) levelViewer.fit();
              return mission.choose(tile);
            } : null,
            onIssueDiscard: () => mission?.discardDraft?.(),
            onSimulatorReady: item => mission?.played(item),
          };
        }
        admission = true;
      } else {
        const direct = params.get("goal") === "soc2" || ["room", "debug", "diagnose", "cityTime", "cityFit"].some(key => params.has(key));
        admission = !freePlay && !direct && !globalThis.RepoTownRoom && !globalThis.CracktroRoom;
      }
      return { data: citySim.snapshot, game: sampleGame, islands: !admission && !params.has("demo") && islands,
        extensions: admission ? [titleTour] : creative || params.has("town") ? [creativeDashboard] : undefined };
    }
    /** @type {Partial<ReturnType<typeof scenario>> & { session?: Awaited<ReturnType<typeof joinShared>>, world?: object }} */
    let options = scenario();
    const campaignState = () => ({
      catalog,
      attempt: mission?.snapshot() ?? null,
      progress: campaign.map(level => ({ id: level.id, count: level.count, complete: level.complete, blockedBy: level.blockedBy?.id ?? null })),
    });
    if (campaign.length) options.campaign = campaignState;
    const creativeGame = creative && !live && !shared ? RepoTown.defineGame(options.game) : null;
    const hosted = document.querySelector('meta[name="repotown-hosted"]');
    if (options?.game === sampleGame && params.has("demo") && params.has("incident") && !hosted && !creative) {
      if (params.get("incident") === "trusted") {
        const { maintainerPair } = await import("./engine/modules/ecosystem/trusted-maintainer.js");
        const pair = maintainerPair(7, { gate: true });
        for (let day = 0; day < 14; day++) pair.advance();
        options = { data: { name: "port/anchor", host: false }, game: { game: "town", seed: 7 },
          islands: false, ecosystem: pair.incident.graph, minimap: { open: true, layer: "ecosystem" }, title: "The Trusted Maintainer" };
      } else {
        const { silentDependency } = await import("./engine/modules/ecosystem/silent-dependency.js");
        const arms = new Map([["ordinary", {}], ["held", { redeploy: false }], ["attestation", { verifyArtifacts: true }],
          ["partial", { coverage: .8 }], ["delayed", { latency: 180 }]]);
        const policy = arms.get(params.get("incident"));
        if (!policy) throw new Error("Unknown Silent Dependency policy");
        const incident = { data: { name: "market/tickets", host: false, people: [{ id: "pip", avatar: "pip", label: "Pip" }] },
          game: { game: "town", seed: "port-1" }, islands: false, ecosystem: silentDependency("port-1", policy),
          minimap: { open: true, layer: "ecosystem" }, title: "The Silent Dependency" };
        options = incident;
      }
    }
    const cardDemo = options?.game === sampleGame && params.has("demo") && params.has("cards") &&
      !hosted && !params.has("readonly") && !creative ? await import("./engine/modules/cards/demo.js") : null;
    const workshop = options?.game === sampleGame && params.has("demo") && params.has("cardGames") &&
      !hosted && !params.has("readonly") && !shared ? (await import("./engine/modules/cards/games.json", { with: { type: "json" } })).default : null;
    let cards;
    const bundledCreative = (creative || params.has("town")) && options.data === citySim.snapshot &&
      !options.picker && !params.has("demo") && !hosted && config.playbooks === undefined;
    const features = bundledCreative && (creativeGame ?? RepoTown.defineGame(sampleGame)).features;
    const defaults = features && features.issues && features.pulls && features.people && features.npcEditor
      ? citySim.creativeTown(features.agents && features.sessions) : null;
    if (defaults) options.data = defaults.data;
    const initialPlaybooks = config.playbooks ?? defaults?.playbooks ?? [];
    if (!Array.isArray(initialPlaybooks)) throw new Error("playbooks: expected an array of { manifest, developers }");
    let keyboardHints = false;
    const bindSettings = createSettings(document.querySelector("#settings"), creativeGame, (features, townHall) => {
      const game = creativeOptions(typeof config.game === "string" ? { game: config.game } : config.game ?? sampleGame);
      const query = new URLSearchParams(location.search);
      const map = { ...game.map, townHall: townHall || undefined };
      query.delete("configz");
      query.set("config", JSON.stringify({ ...config, game: { ...game, map, features } }));
      location.search = query.toString();
    }, active || hashLevels ? { keyboardHints: shown => {
      keyboardHints = shown;
      if (!mission) return;
      showLevels();
    } } : {});
    const themeIcons = {
      night: OCTICONS.moon, daylight: OCTICONS.sun, dimmed: OCTICONS.cloud,
      contrast: ["M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22Zm0 1.5a9.5 9.5 0 0 1 0 19Z"],
    };
    for (const [name, palette] of Object.entries(citySim.skins)) {
      const label = document.createElement("label"), input = document.createElement("input");
      label.title = palette.title;
      input.type = "radio";
      input.name = "theme";
      input.value = name;
      input.checked = name === theme;
      input.setAttribute("aria-label", palette.title);
      input.onchange = () => { theme = name; citySim.skin(theme); showLevels(); };
      label.append(input, octiconSvg(document, themeIcons[name], "currentColor"));
      themes.append(label);
    }
    let levelViewer, introShot = false;
    let celebrated = false;
    function levelUrl(level) {
      const hash = `#${new URLSearchParams({ level: level.id, theme })}`;
      if (hashLevels) return hash;
      const query = new URLSearchParams(display);
      if (practice) query.set("practice", "");
      return `${location.pathname}${query.size ? `?${query}` : ""}${hash}`;
    }
    function landingGames() {
      const lessons = campaign.filter(level => level.kind !== "challenge");
      const next = lessons.find(level => !level.blockedBy && !level.complete) ?? lessons.findLast(level => !level.blockedBy);
      // Load a separate document so Back returns to the title screen, not the in-game level picker.
      const launch = level => {
        const query = new URLSearchParams(display);
        query.set("theme", theme);
        query.set("level", level.id);
        return `?${query}`;
      };
      const challenges = campaign.filter(level => level.kind === "challenge").map(level => ({
        title: level.goal,
        pitch: level.brief,
        icon: octiconSvg(document, OCTICONS[level.icon], "currentColor"),
        href: level.blockedBy ? null : launch(level),
        status: [
          level.best === null ? "" : `Personal best · ${level.metric.label ?? level.metric.name}: ${level.best}`,
          level.blockedBy ? `Locked: Finish ${level.blockedBy.goal}` : "",
        ].filter(Boolean).join(" · "),
      }));
      return next ? [{
        title: "Tutorial",
        pitch: "Learn to work with Copilot, one level at a time.",
        icon: octiconSvg(document, OCTICONS.book, "currentColor"),
        href: launch(next),
        status: `${lessons.some(level => level.count) ? "Continue with" : "Start with"} Level ${lessons.indexOf(next) + 1} of ${lessons.length}: ${next.goal}`,
      }, ...challenges] : challenges;
    }
    function celebrate() {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const modal = document.querySelector("dialog:modal");
      if (modal) {
        const attempt = mission;
        modal.addEventListener("close", () => {
          if (mission === attempt) celebrate();
        }, { once: true });
        return;
      }
      for (let i = 0; i < 32; i++) {
        const piece = document.createElement("span");
        piece.className = "confetti";
        document.body.append(piece);
        const angle = i * Math.PI / 16, radius = 22 + i % 5 * 5;
        const burst = `translate(${Math.cos(angle) * radius}vmin, ${Math.sin(angle) * radius}vmin)`;
        piece.animate([
          { transform: "scale(0)" },
          { transform: `${burst} rotate(180deg)`, opacity: 1, offset: 0.55 },
          { transform: `translateY(18vmin) ${burst} rotate(420deg)`, opacity: 0 },
        ], { duration: 1300 + i % 4 * 120, easing: "ease-out" }).onfinish = () => piece.remove();
      }
    }
    function nearestTutorialTile() {
      const plan = levelViewer.world.plan;
      const { minBx, maxBx, minBz, maxBz } = plan.bounds;
      const center = plan.lots.get(RepoTown.HALL) ?? { x: 0, z: 0 };
      let candidate, nearest = Infinity;
      for (let bz = minBz; bz <= maxBz; bz++) for (let bx = minBx; bx <= maxBx; bx++) {
        for (let slot = 0; slot < 4; slot++) {
          const lot = lotAt(plan, PITCH * bx + (slot % 2) - 0.5, PITCH * bz + (slot >> 1) - 0.5);
          if (!mission.canBuild(lot)) continue;
          const distance = Math.hypot(lot.x - center.x, lot.z - center.z);
          if (distance < nearest) { candidate = lot; nearest = distance; }
        }
      }
      return candidate;
    }
    function chooseNearestTutorialTile() {
      const candidate = nearestTutorialTile();
      if (!candidate) throw new Error("No outlined tutorial work site is available.");
      if (introShot) levelViewer.fit();
      if (!levelViewer.buildMenu(candidate)) throw new Error("No outlined tutorial work site is available.");
    }
    function showTutorial(action) {
      const { index } = mission;
      const step = active.events[index];
      const stepLabels = {
        tile: "Choose a work site",
        task: "Assign work to Copilot",
        review: "Review Copilot's pull request",
        "guide-merge": `Watch ${guide.label} review Copilot's pull request`,
        "play-main": "Check the merged game",
        "play-pages": "Check the published game",
      };
      const progress = index < 0 ? `Level ${active.number} · Meet ${guide.label}` :
        !step ? `Level ${active.number} · Complete` :
          `Level ${active.number} · Step ${index + 1} of ${active.events.length} · ${stepLabels[step]}`;
      if (!action) {
        const activeIndex = campaign.indexOf(active);
        const next = campaign.slice(activeIndex + 1).find(level => level.kind !== "challenge" && !level.blockedBy);
        mona.show({
          key: "complete", progress, complete: true, heading: `Level ${active.number} complete!`,
          say: next ? `Pull request merged! Next up: ${next.brief}` : "Pull request merged! Try your own ideas in Creative mode.",
          link: {
            href: next ? levelUrl(next) : document.getElementById("creative").getAttribute("href"),
            label: next ? `Next: ${next.goal} →` : "Explore Creative mode →",
          },
        });
        if (!celebrated) celebrate();
        celebrated = true;
        return;
      }
      const { say, at } = action.mona ?? {};
      const chosenLot = mission.chosenLot;
      const previewLot = step === "tile" || step === "task" ? chosenLot ?? nearestTutorialTile() : null;
      mona.show({
        key: `${index}:${action.label}`, progress, heading: active.goal, at, say: say ?? action.hint ?? action.label,
        chooseTile: action.canDraft ? chooseNearestTutorialTile : undefined,
        ...(!mission.busy && {
          more: action.criteria?.length ? "Show review criteria" : "Show instructions",
          details: {
            title: action.title, text: action.text, directions: action.directions, criteria: action.criteria,
            ...(previewLot && { tilePreview: {
              slot: previewLot.slot,
              caption: chosenLot ? "Selected issue work site" : "Nearest eligible work site",
              label: chosenLot
                ? "Selected issue work site highlighted in a four-tile block diagram."
                : "Nearest eligible issue work site highlighted in a four-tile block diagram.",
            } }),
          },
        }),
      });
    }
    function showResults() {
      const { result } = mission;
      const { stats = [], explanations = [] } = result;
      const [score, ...goals] = result.goals;
      results.dataset.outcome = result.met ? "win" : "loss";
      results.querySelector(".result-emblem").replaceChildren(octiconSvg(document, result.met ? OCTICONS.trophy : OCTICONS["x-circle"], "currentColor"));
      results.querySelector("#challenge-results-game").textContent = `${active.goal} results`;
      results.querySelector("#challenge-results-title").textContent = result.met ? "Victory" : "Defeat";
      results.querySelector("#challenge-results-summary").textContent = !result.met ? "Challenge ended without reaching every goal."
        : goals.length ? `All ${result.goals.length} goals met.` : "Goal reached.";
      results.querySelector("[data-score-label]").textContent = score.label ?? score.name;
      results.querySelector(".result-score").textContent = String(score.value);
      results.querySelector("[data-target]").textContent = `Target: ${score.target}`;
      results.querySelector("[data-best]").textContent = String(result.best ?? "None yet");
      results.querySelector(".result-hero").classList.toggle("new-best", result.met && result.record);
      const record = results.querySelector(".result-record");
      record.toggleAttribute("hidden", !result.record);
      record.textContent = result.met ? "New personal best" : "New record";
      if (result.met && result.record) record.prepend(octiconSvg(document, OCTICONS["star-fill"], "currentColor"));
      const row = (label, value, note = "") => {
        const group = document.createElement("div"), term = document.createElement("dt"), detail = document.createElement("dd");
        term.textContent = label;
        detail.textContent = String(value);
        if (note) {
          const status = document.createElement("span");
          status.className = "result-note";
          status.textContent = note;
          detail.append(status);
        }
        group.append(term, detail);
        return group;
      };
      results.querySelector("[data-goals]").replaceChildren(...goals.map(goal => row(goal.label ?? goal.name,
        `${goal.value} / ${goal.target}`, goal.value < goal.target ? "Constraint not met" : "")));
      results.querySelector("[data-stats]").replaceChildren(...stats.map(({ label, value }) => row(label, value)));
      results.querySelector("ul").replaceChildren(...explanations.map(text => {
        const item = document.createElement("li");
        item.textContent = text;
        return item;
      }));
      results.querySelector("[data-scorecard]").toggleAttribute("hidden", !goals.length && !stats.length);
      results.querySelector("[data-notes]").toggleAttribute("hidden", !explanations.length);
      if (menu.open) menu.close();
      if (!results.open) {
        for (const section of results.querySelectorAll("details")) section.open = !result.met;
        results.showModal();
        results.querySelector(".result-content").scrollTop = 0;
      }
    }
    function showLevels() {
      document.getElementById("creative").setAttribute("href", `?creative${practice ? "&practice" : ""}${theme !== "night" ? `&theme=${encodeURIComponent(theme)}` : ""}${display.size ? `&${display}` : ""}`);
      const list = document.getElementById("levels");
      list.replaceChildren(...campaign.map(level => {
        const current = level === active, { blockedBy, complete } = level;
        const row = document.createElement(blockedBy || current ? "div" : "a");
        if (current) row.setAttribute("aria-current", "step");
        else if (blockedBy) row.setAttribute("aria-disabled", "true");
        else row.setAttribute("href", levelUrl(level));
        const challenge = level.kind === "challenge";
        const progress = challenge ? level.best === null ? "Not played" : `Best: ${level.best}` : `${level.count}/${level.metric.target}`;
        const status = document.createElement("small");
        if (blockedBy) status.textContent = `Locked · Finish Level ${blockedBy.number}`;
        else if (complete) status.textContent = `Complete · ${progress}`;
        else status.textContent = admission && !challenge ? `Progress ${progress}` : progress;
        row.classList.toggle("complete", complete);
        row.append(octiconSvg(document, OCTICONS[level.icon], "currentColor"));
        if (admission) {
          const title = document.createElement("strong");
          title.textContent = `Level ${level.number}: ${level.goal}`;
          row.append(title, status);
          if (!blockedBy) {
            const action = document.createElement("span");
            action.textContent = complete ? "Play again →" : "Enter level →";
            row.append(action);
          }
        } else row.append(`${level.number}. ${level.goal}`, status);
        if (current) {
          const action = mission.action();
          const goals = mission.goals;
          const score = action && "progress" in action && action.progress ? action.progress
            : goals?.length > 1
            ? goals.map(goal => `${goal.label ?? goal.name}: ${goal.value} / ${goal.target}`).join(" · ")
            : `${level.metric.label ?? level.metric.name}: ${mission.score}`;
          if (challenge) {
            if (action) {
              const duration = level.challenge.days ? ` of ${level.challenge.days}` : "";
              mona.show({
                key: action.label, progress: `Day ${mission.day}${duration} · ${score}`,
                heading: action.title ?? level.goal, say: action.hint ?? action.label,
                details: { text: action.text ?? level.brief, directions: action.directions ?? level.changes },
              });
            } else if (!celebrated) {
              celebrated = true;
              mona.stop();
              showResults();
            }
          } else showTutorial(action);
          levelViewer.setCommand("level", {
            icon: level.icon, disabled: mission.busy, run: () => openMission(),
            label: challenge ? action ? `Day ${mission.day} · ${score}` : "Challenge results"
              : action ? `Level ${level.number} · ${action.label}` : `Level ${level.number} complete · ${progress}`,
          });
        }
        return row;
      }));
    }
    function openMission() {
      if (mission.result) showResults();
      else if (!mission.action()) menu.showModal();
      else mona.expand();
    }
    function connectTutorial() {
      const path = document.querySelector('meta[name="repotown-tutorial"]')?.getAttribute("content");
      if (!path || window !== window.parent) return;
      const stream = new EventSource(path);
      let revision = 0;
      stream.onmessage = async ({ data }) => {
        if (data === "page") return location.reload();
        const requested = ++revision;
        try {
          const response = await fetch("./engine/modules/levels.contributes.json", { cache: "no-store", mode: "same-origin", redirect: "error" });
          if (!response.ok) throw new Error(`Catalog request failed: ${response.status}`);
          const next = await response.json();
          if (stream !== tutorial || requested !== revision) return;
          updateTutorialCopy(campaign, next);
          catalog = next;
          menu.querySelector("p").textContent = active.brief;
          showLevels();
        } catch (error) {
          console.error("Tutorial reload failed:", error);
        }
      };
      return stream;
    }
    // Zen mode only watches, so it never saves the town.
    const worldSession = generated ? await openWorld(generated, practice || zen) : null;
    const labs = new Set();
    function controls(viewer) {
      let mentor;
      if (reportCanvasLoad) {
        reportCanvasLoad("viewer-mounted");
        requestAnimationFrame(() => requestAnimationFrame(() => reportCanvasLoad("first-frame")));
      }
      worldSession?.start(viewer.world);
      if (admission) {
        document.querySelector("main").inert = true;
        menu.classList.add("admission");
        menu.querySelector("h2").textContent = "Choose a level";
        showLevels();
        menu.show();
        landing?.ready({
          games: landingGames,
          creative: document.getElementById("creative").getAttribute("href"),
          levels: () => /** @type {HTMLElement} */ (menu.querySelector("#levels a"))?.focus(),
          random: () => document.getElementById("generate").click(),
          ...(viewer.sound && { soundOn: !viewer.sound.muted, sound: on => viewer.setSound(on) }),
        });
        viewer.ui.ready.then(() => landing?.tour(() => startTitleTour(viewer)))
          .catch(error => console.error("Title tour could not start:", error));
        return;
      }
      landing?.ready(null);
      if (viewer.world.game.production) {
        if (otelKey) stopForwarding = forwardOtel(viewer.world, otelKey,
          document.querySelector('meta[name="repotown-otel"]').getAttribute("content").split(","));
        const mastery = createMastery();
        let attempt = 0;
        viewer.el.addEventListener("repotown:investigation", event => {
          const result = event.detail;
          attempt++;
          for (const [activity, success] of [["investigate-service", result.diagnosed], ["restore-service", result.restored]])
            mastery.record({ activity, success, target: `case-${result.index}`, attempt, tick: result.tick,
              domain: `service-${result.index}`, difficulty: result.level, assistance: null, consequence: result.consequence });
          const progress = mastery.snapshot().estimates["incident-response"].dimensions.knowledge;
          result.stage = progress.stage;
          result.next = difficulty({ drill: { diagnosis: Math.min(3, 1 + progress.independentSuccesses) } }, "drill").diagnosis;
        });
      }
      const study = fragment().get("study");
      if (study && params.has("demo")) {
        viewer.ui.ready.then(async () => {
          const { resolveStudy, showStudy } = await import("./studies.js");
          await showStudy(viewer, await resolveStudy(JSON.parse(study)));
        }).catch(error => window.alert(`Cannot open study dashboard: ${error.message}`));
      }
      if (active) {
        const classes = document.querySelector("main").classList;
        classes.add("campaign");
        classes.toggle("campaign-economy", active.config.game.features.economy === true);
        menu.querySelector("p").textContent = active.brief;
        tutorialGuideSelected = false;
        mona.start(viewer.world, active.kind === "challenge" ? null : () => viewer.screenPosition(guide.id));
        let profile, write;
        const panel = document.getElementById("mastery");
        const warn = error => {
          panel.hidden = false;
          panel.querySelector("[role=status]").textContent = `Mastery not saved: ${error.message}`;
          console.warn("Could not save RepoTown mastery", error);
        };
        if (!practice && !viewer.world.replay && !options.session && !viewer.director && !study &&
            window === window.parent && !initialPlaybooks.length &&
            !["cityTime", "diagnose", "study", "replay", "readonly", "room"].some(key => params.has(key))) {
          try {
            profile = openProfile(window.localStorage);
            write = profile.beginAttempt();
          } catch (error) { warn(error); }
          profileDashboard(panel, profile);
        }
        mission = playLevel(active, viewer.world, showLevels, {
          keyboardHints: () => keyboardHints,
          onEvidence(input) {
            try { write?.(input); }
            catch (error) { write = null; warn(error); }
          },
        });
        mentor = input => {
          const [command, skill] = input.split(" ");
          if (input === "director export" && active.challenge?.controller === "growing") {
            const a = document.createElement("a");
            a.download = "repotown-director.json";
            a.href = URL.createObjectURL(new Blob([JSON.stringify(mission.snapshot().director)], { type: "application/json" }));
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            return "Exported the director trace for this attempt.";
          }
          if (input === "dashboard" || input === "director dashboard") {
            const { organization, day, director } = mission.snapshot();
            if (!organization) return "Organization history is available in Orchestrator, The Automation Dividend and The Growing Organization.";
            const report = organizationReport(organization, viewer.world.game.seed, day, director);
            viewer.ui.showStudy(report).catch(error => window.alert(`Cannot open organization dashboard: ${error.message}`));
            return "Comparing cumulative results for this attempt with previous days.";
          }
          if (command === "profile" || command === "evidence" || !input && !mission.mentor) {
            const snapshot = profile?.snapshot() ?? mission.snapshot();
            if (!snapshot.estimates) return "No mastery evidence in this session.";
            const scope = profile ? "Local player profile" : "This attempt only";
            if (command === "evidence") return [scope, ...snapshot.evidence.filter(e => !skill || e.skill === skill)
              .slice(-10).map(e => `#${e.attempt} tick ${e.tick} · ${e.skill} · ${e.activity} ${e.target} · ${e.mode} · ${e.consequence}`)].join("\n");
            return `${scope}\n${describeMastery(snapshot, skill)}`;
          }
          const reply = mission.mentor?.(input) ?? "Usage: /mastery profile [skill] or /mastery evidence [skill]";
          return input ? reply : `${reply}\n/mastery profile [skill] · /mastery evidence [skill]`;
        };
        levelViewer = viewer;
        tutorial = connectTutorial();
        if (active.kind !== "challenge") {
          introShot = true;
          mona.viewTown(() => {
            viewer.fit();
            viewer.el.querySelector(".ccity-gl")?.focus({ preventScroll: true });
          });
          viewer.follow([guide.id], () => {
            introShot = false;
            mona.viewTown(null);
          });
        }
      }
      // Only the starting town receives the scenario's assignments.
      for (const { manifest, developers, ...rest } of seeded ? [] : initialPlaybooks) {
        if (Object.keys(rest).length) throw new Error(`playbooks: unknown field ${Object.keys(rest)[0]}`);
        const starter = typeof manifest === "string" && RepoTown.playbooks.find(book => book.id === manifest);
        if (typeof manifest === "string" && !starter) throw new Error(`playbooks: unknown starter ${manifest}`);
        viewer.world.playbooks.enable(starter || manifest, developers);
      }
      seeded = true;
      if (viewer.director) {
        viewer.el.querySelector(".ccity-gl")?.focus({ preventScroll: true });
        captureButton.disabled = false;
        return;
      }
      showLevels();
      const info = viewer.el.querySelector(".ccity-info");
      const footer = document.createElement("footer");
      info.before(footer);
      footer.append(info);
      if (!viewer.world.replay) {
        const lab = createLab(viewer, footer, () => theme);
        labs.add(lab);
        // Clover's local commands work without the Copilot SDK; the clover key adds connected chat.
        if (viewer.world.plan.features?.clover !== false) {
          const ready = cloverConsole(viewer, clover || null, footer, {
            lab, mentor, director: active?.challenge?.controller === "growing",
            pagesUrl: hosted || document.querySelector('meta[name="repotown-no-workshop"]') ? null :
              () => `pages.html?theme=${encodeURIComponent(theme)}`,
          });
          cloverStartup.set(viewer, ready);
          ready.catch(error => console.error("Clover:", error));
        }
      }
      const version = document.createElement("button");
      version.className = "version";
      version.textContent = revision ? `RepoTown ${RepoTown.release?.tag || revision.slice(0, 7)}` : "RepoTown";
      version.title = "Open RepoTown menu";
      version.setAttribute("aria-haspopup", "dialog");
      version.addEventListener("click", () => menu.showModal());
      footer.append(version);
      if (options.session) {
        const { session } = options;
        const show = (n, title = session.invite ? "Copy the invite link" : `You are ${session.id}`) => viewer.setCommand("players", {
          label: session.client.replay ? `Replay (read only) · ${n} viewer${n === 1 ? "" : "s"}` : `${n} player${n === 1 ? "" : "s"}`, title,
          run() {
            if (session.invite) navigator.clipboard?.writeText(session.invite).then(
              () => show(session.players, "Invite link copied"), () => show(session.players, "Could not copy invite link"));
          },
        });
        show(session.players);
        session.onPlayers(show);
        viewer.world.on("disconnected", e => {
          trace.hidden = false;
          output.setAttribute("role", "alert");
          output.textContent = `Left the shared city: ${e.message}. Reload to rejoin.`;
        });
      }
      if (options.game === sampleGame && !unfollow) {
        if (workshop) {
          viewer.world.setPlanetarium({ ...workshop, name: "Card games" });
          viewer.update(citySim.snapshot());
          viewer.inspect(workshop.id);
        }
        cards = cardDemo?.mountCardDemo(viewer);
        unfollow = citySim.follow(viewer.world);
        if (params.has("demo") && !viewer.timeTravel) timer = setInterval(() => {
          if (stageVisible && !document.hidden) { citySim.tick(); viewer.update(citySim.snapshot()); }
        }, 2400);
      } else if (steps) {
        let step = 0;
        viewer.setCommand("story.next", { run() {
          step = (step + 1) % steps.length;
          const { data, focus } = steps[step];
          viewer.update(data);
          if (focus) viewer.focus(focus);
          else viewer.fit();
        } });
      }
      // A practice preview must not take the deck's keyboard while it loads.
      if (!practice || window === window.parent || document.hasFocus()) {
        viewer.el.querySelector(".ccity-gl")?.focus({ preventScroll: true });
      }
      showTrace(viewer);
      if (viewer.debugId === "town" && params.has("cityFit")) {
        try { viewer.fitEntities(params.getAll("cityFit").flatMap(value => value.split(",").map(ref => ref.trim()))); }
        catch (error) { console.warn("RepoTown cityFit:", error.message); }
      }
      captureButton.disabled = false;
    }
    function showTrace(viewer) {
      bindSettings(viewer);
      trace.hidden = !!viewer.world.live || !(configured && !generated && !minimal || params.has("debug"));
      output.textContent = "";
    }
    const start = () => {
      reportCanvasLoad?.("mount-started");
      const { session, ...rest } = options;
      window.town = RepoTown.mount(document.querySelector("main"), {
        id: "town", ...rest, modelsKey, onReady: controls, nativeFullscreen: true,
        ...(params.get("goal") === "soc2" && { goal: "soc2" }),
        onSelect(item) {
          rest.onSelect?.(item);
          if (!active || active.kind === "challenge") return;
          if (item?.id === guide.id) mona.expand();
          else if (tutorialGuideSelected) mona.collapse();
          tutorialGuideSelected = item?.id === guide.id;
        },
        onItemOpen(item) {
          return !!active && active.kind !== "challenge" && item.id === guide.id;
        },
        resolveReplayItem: session?.client.replay && replayKey && (async id => {
          const response = await fetch(`/.repotown/replay?id=${encodeURIComponent(id)}`, {
            mode: "same-origin", redirect: "error", cache: "no-store", headers: { Authorization: `Bearer ${replayKey}` },
          });
          const result = await response.json();
          if (!response.ok) throw Error(result.error || `HTTP ${response.status}`);
          return result;
        }),
        ...(window.frameElement?.hasAttribute("data-repotown-silent") && { sound: false }),
        ...(counters !== null && { counters: counters ? counters.split(",") : [] }),
        ...(navigation !== null && { navigationButtons: navigation === "1" }),
        // ?readonly lets the player watch and inspect the town without changing it.
        ...(params.has("readonly") && { readOnly: true }),
        onIsland(viewer) { worldSession?.flush(); showTrace(viewer); },
        savedPlanetariums: !practice && (session ? clover && "shared" : !generated && !("playlist" in options) && (active?.id || "town")),
        extensionFiles: clover && (async body => {
          const response = await fetch("/.repotown/clover", {
            method: "POST", mode: "same-origin", redirect: "error",
            headers: { Authorization: `Bearer ${clover}`, "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
          return result;
        }),
        playbooks: !!generated || !steps && !shared && !hosted, playbookLibrary,
        onDestroy() {
          stopForwarding?.();
          for (const lab of labs) lab.destroy();
          labs.clear();
          cards?.destroy();
          cards = undefined;
          tutorial?.close();
          tutorial = undefined;
          mona.stop();
          clearInterval(timer); worldSession?.stop(); unfollow?.(); session?.close(); captureButton.disabled = true;
        },
      });
      if (!stageVisible) window.town.viewer?.cancel();
    };
    if (hashLevels) {
      window.addEventListener("pageshow", event => {
        if (event.persisted && admission) {
          campaign = createLevels(levels, campaignHost);
          if (catalog) updateTutorialCopy(campaign, catalog);
          showLevels();
        }
      });
      window.addEventListener("hashchange", () => {
        try {
          const targetId = fragment().get("level");
          if (targetId && active) {
            const target = campaign.find(level => level.id === targetId);
            if (target?.blockedBy) {
              const hash = fragment();
              hash.set("level", active.id);
              history.replaceState(history.state, "", location.pathname + location.search + `#${hash}`);
              showLevels();
              return;
            }
          }
          const requested = fragment().get("theme") ?? params.get("theme");
          theme = Object.hasOwn(citySim.skins, requested) ? requested : "night";
          citySim.skin(theme);
          themes.querySelectorAll("input").forEach(input => { input.checked = input.value === theme; });
          if (menu.open) menu.close();
          if (results.open) results.close();
          mona.stop();
          window.town?.destroy();
          unfollow = null;
          active = undefined;
          mission = undefined;
          levelViewer = undefined;
          admission = false;
          celebrated = false;
          const main = document.querySelector("main");
          main.inert = false;
          main.classList.remove("campaign", "campaign-economy", "failed");
          menu.classList.remove("admission");
          document.getElementById("startup-error").hidden = true;
          document.title = title;
          options = scenario();
          options.campaign = campaignState;
          start();
        } catch (error) {
          failed(error);
        }
      });
    }
    if (shared) shared.then(session => { options = { ...initialView, world: session.client, session }; start(); }).catch(failed);
    else start();
  } catch (error) {
    failed(error);
  }
})();
