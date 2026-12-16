import "./engine/debug.js";
import RepoTown from "./engine/city.js";
import { cloverConsole } from "./engine/modules/clover.js";
import { createSettings } from "./engine/modules/ui/settings.js";
import creativeDashboard from "./engine/modules/ui/creative-dashboard.json" with { type: "json" };
import { OCTICONS, octiconSvg } from "./engine/modules/octicons.js";
import citySim from "./examples/index.js";
import { campaignHud, createLevels, levels, playLevel, updateTutorialCopy } from "./levels.js";
import { randomWorld, worldDialog, openWorld } from "./random-world.js";

// Keep the standalone page inspectable from the console and diagnostics tools.
window.RepoTown = RepoTown;
window.citySim = citySim;

(async () => {
  const landing = window.RepoTownLanding;
  landing?.boot();
  const trace = document.getElementById("trace");
  const captureButton = trace.querySelector("button"), output = trace.querySelector("pre");
  const menu = /** @type {HTMLDialogElement} */ (document.querySelector("#menu"));
  const title = document.title;
  const themes = menu.querySelector("#theme");
  let theme = "night";
  const params = new URLSearchParams(location.search);
  const fragment = () => new URLSearchParams(location.hash.slice(1));
  const requestedLevel = () => fragment().get("level") ?? params.get("level");
  const practice = params.has("practice");
  const minimal = practice && window !== window.parent && params.has("minimal");
  let reportCanvasLoad = null;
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
  function localKey(name) {
    if (practice) return null;
    const id = `repotown-${name}`;
    const hash = new URLSearchParams(location.hash.slice(1)), fresh = hash.get(name);
    if (fresh !== null) {
      hash.delete(name);
      history.replaceState(history.state, "", location.pathname + location.search + (hash.size ? `#${hash}` : ""));
    }
    if (!document.querySelector(`meta[name="${id}"]`)) return null;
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
    const configured = params.has("config") || params.has("configz");
    const config = params.has("configz") ? JSON.parse(await inflate(params.get("configz"))) :
      configured ? JSON.parse(params.get("config")) : {};
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Expected a JSON object");
    // ?zen watches a town read only while the camera follows its stories; ?zen=7 picks the random town's seed.
    const zen = params.has("zen");
    const generated = Object.hasOwn(config, "world") ? randomWorld(config.world, Number(params.get("repo") ?? 1)) :
      zen && !configured ? randomWorld({ seed: Number(params.get("zen")) || 1, repos: 1, size: 8, affinity: 50, experience: 50, workload: 2 }, 1) : null;
    for (const key of Object.keys(config)) {
      if (!(generated ? ["world", "view"] : ["data", "game", "extensions", "locale", "view", "playbooks"]).includes(key)) throw new Error(`Unknown option: ${key}`);
    }
    const clover = !generated && localKey("clover"), modelsKey = !generated && localKey("models");
    const libraryKey = !generated && localKey("playbooks"), replayKey = !generated && localKey("replay");
    const canvasKey = localKey("copilot-canvas");
    if (canvasKey) {
      const bridge = import("./engine/modules/copilot-canvas.js");
      if (params.get("canvas-diagnostics") === "1") {
        let failures = 0;
        reportCanvasLoad = event => {
          bridge.then(({ reportLoadEvent }) => reportLoadEvent(canvasKey, event))
            .catch(error => console.warn("RepoTown: could not report canvas load event", error));
        };
        const visibility = () => reportCanvasLoad(document.hidden ? "hidden" : "visible");
        window.addEventListener("error", () => { if (failures++ < 3) reportCanvasLoad("script-error"); });
        window.addEventListener("unhandledrejection", () => { if (failures++ < 3) reportCanvasLoad("unhandled-rejection"); });
        document.addEventListener("visibilitychange", visibility);
        reportCanvasLoad("script-started");
        visibility();
      }
      bridge.then(({ connect }) => connect(canvasKey)).catch(error => {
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
    // The auto-updating demo owns its cast. Creative uses the same town with editable residents.
    const sampleGame = { ...citySim.game, production: params.has("production"),
      ...(params.has("demo") && !creative && { features: { npcEditor: false } }) };
    const initialView = config.view ?? {};
    if (typeof initialView !== "object" || Array.isArray(initialView)) throw new Error("view: expected an object");
    for (const [key, value] of Object.entries(initialView)) {
      if (key === "renderBudget") continue;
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
    const initialPlaybooks = config.playbooks ?? [];
    if (!Array.isArray(initialPlaybooks)) throw new Error("playbooks: expected an array of { manifest, developers }");
    const live = !practice && !generated && document.querySelector('meta[name="repotown-live"]') && RepoTown.live();
    const multiplayer = document.querySelector('meta[name="repotown-multiplayer"]');
    const screens = params.has("screens") && !multiplayer && !live && !practice && !generated &&
      !globalThis.RepoTownRoom && !globalThis.CracktroRoom && !document.querySelector('meta[name="repotown-hosted"]');
    const shared = !practice && !generated && multiplayer ? joinShared() : screens ? RepoTown.joinScreens({
      name: params.get("screens") || "default", data: config.data ?? (configured ? sample : citySim.snapshot()),
      game: config.game ?? (configured ? { game: "town", seed: "playtest" } : sampleGame),
    }) : null;
    const islands = !params.has("room") && !globalThis.RepoTownRoom && !globalThis.CracktroRoom &&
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
    else worldDialog(() => theme, generated?.config, practice, display);
    // A shared practice link starts at the named lesson without reading or writing campaign saves.
    const practiceProgress = new Map();
    if (practice) {
      const start = levels.findIndex(level => level.id === requestedLevel());
      for (const level of levels.slice(0, Math.max(0, start))) {
        practiceProgress.set(`repotown-level:${level.id}`, String(level.metric.target));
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
    let admission = false, seeded = false, steps, timer, unfollow;
    function scenario() {
      if (generated) return Object.assign(generated, initialView, zen && { zen: true });
      if (live) return { live };
      if (shared) return null;
      if (configured) {
        const { data = creative ? citySim.snapshot() : sample, game = creative ? citySim.game : { game: "town", seed: "playtest" },
          extensions = creative && config.data === undefined ? [creativeDashboard] : undefined } = config;
        if (game === null) throw new Error("Expected a game id or game options");
        return { data, game, links: creative && !practice, islands, extensions, locale: config.locale, ...initialView, ...zen && { zen: true } };
      }
      if (!practice && params.has("picker")) return { picker: { repos: ["githubnext/repotown"] }, data: citySim.snapshot, islands };
      if (params.has("history")) return { playlist: "examples/history.json", replay: { loop: true } };
      if (params.has("build")) return { data: citySim.features, game: { game: "build", seed: "floors" } };
      if (params.has("review") || params.has("story")) {
        steps = params.has("review") ? citySim.review.map(({ focus }, i) => ({ focus, data: citySim.reviewState(i) })) : citySim.story;
        return { data: steps[0].data, links: false };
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
            extensions: [campaignHud(level.goal)],
            inset: () => {
              const card = levelViewer?.el.querySelector(".ccity-goal")?.getBoundingClientRect();
              return { top: card?.width > innerWidth / 2 ? card.bottom : 48, bottom: 42 };
            },
            lotAction: lot => mission?.canBuild(lot) ? mission.choose : null,
            onSimulatorReady: item => mission?.played(item),
          };
        }
        admission = true;
      } else {
        const direct = ["room", "debug", "diagnose", "cityTime", "cityFit"].some(key => params.has(key));
        admission = !freePlay && !direct && !globalThis.RepoTownRoom && !globalThis.CracktroRoom;
      }
      return { data: citySim.snapshot, game: sampleGame, islands: !admission && !params.has("demo") && islands,
        extensions: creative || params.has("town") ? [creativeDashboard] : undefined };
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
    let keyboardHints = false;
    const bindSettings = createSettings(document.querySelector("#settings"), creativeGame, (features, townHall) => {
      const game = typeof config.game === "string" ? { game: config.game } : config.game ?? citySim.game;
      const query = new URLSearchParams(location.search);
      const map = { ...game.map, townHall: townHall || undefined };
      query.delete("configz");
      query.set("config", JSON.stringify({ ...config, game: { ...game, map, features } }));
      location.search = query.toString();
    }, active || hashLevels ? { keyboardHints: shown => {
      keyboardHints = shown;
      if (!mission) return;
      showLevels();
      if (dialog.open) openMission();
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
    let levelViewer;
    let celebrated = false;
    function levelUrl(level) {
      const hash = `#${new URLSearchParams({ level: level.id, theme })}`;
      if (hashLevels) return hash;
      const query = new URLSearchParams(display);
      if (practice) query.set("practice", "");
      return `${location.pathname}${query.size ? `?${query}` : ""}${hash}`;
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
    function showChallenge(action) {
      const { index } = mission;
      const step = active.events[index];
      const stepLabels = {
        tile: "Choose a work site",
        task: "Assign work to Copilot",
        review: "Review Copilot's pull request",
        "mona-merge": "Watch Mona review Copilot's pull request",
        "play-main": "Check the merged game",
        "play-pages": "Check the published game",
      };
      const progress = index < 0 ? `Level ${active.number} · Meet Mona` :
        !step ? `Level ${active.number} · Complete` :
          `Level ${active.number} · Step ${index + 1} of ${active.events.length} · ${stepLabels[step]}`;
      if (!action) {
        const next = campaign.slice(active.number).find(level => !level.blockedBy);
        levelViewer.setCommand("goal", {
          progress, complete: true, heading: `Level ${active.number} complete!`, status: `We did it! ${active.changes}`,
          href: next ? levelUrl(next) : document.getElementById("creative").getAttribute("href"),
          label: next ? `Next: ${next.goal} →` : "Explore Creative mode →",
        });
        if (!celebrated) celebrate();
        celebrated = true;
      } else if (mission.busy) {
        levelViewer.setCommand("goal", { progress, heading: active.goal, disabled: true, status: index < 0 ? "Mona is on her way…" : action.label });
      } else {
        levelViewer.setCommand("goal", {
          progress, heading: active.goal, label: action.criteria?.length ? "Show review criteria" : "Show instructions",
          status: action.hint, run: openMission,
        });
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
        const progress = `${level.count}/${level.metric.target}`;
        const status = document.createElement("small");
        if (blockedBy) status.textContent = `Locked · Finish Level ${blockedBy.number}`;
        else if (complete) status.textContent = `Complete · ${progress}`;
        else status.textContent = admission ? `Progress ${progress}` : progress;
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
          showChallenge(action);
          levelViewer.setCommand("level", {
            icon: level.icon, disabled: mission.busy, run: () => openMission(),
            label: action ? `Level ${level.number} · ${action.label}` : `Level ${level.number} complete · ${progress}`,
          });
        }
        return row;
      }));
    }
    const dialog = /** @type {HTMLDialogElement} */ (document.querySelector("#mission"));
    function openMission() {
      const action = mission.action();
      if (!action) { menu.showModal(); return; }
      if (!action.directions) return;
      dialog.querySelector("strong").textContent = `Level ${active.number} · ${action.label}`;
      dialog.querySelector("h2").textContent = action.title;
      dialog.querySelector("p").textContent = action.text;
      dialog.querySelector("#directions").textContent = `${action.hint} ${action.directions}`;
      const criteria = /** @type {HTMLElement} */ (dialog.querySelector("#review-criteria"));
      const list = criteria.querySelector("ul");
      list.replaceChildren(...(action.criteria ?? []).map(text => {
        const item = document.createElement("li");
        item.textContent = text;
        return item;
      }));
      criteria.hidden = !list.childElementCount;
      if (!dialog.open) dialog.showModal();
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
          if (dialog.open) openMission();
          showLevels();
        } catch (error) {
          console.error("Tutorial reload failed:", error);
        }
      };
      return stream;
    }
    // Zen mode only watches, so it never saves the town.
    const worldSession = generated ? await openWorld(generated, practice || zen) : null;
    function controls(viewer) {
      if (reportCanvasLoad) {
        reportCanvasLoad("viewer-mounted");
        requestAnimationFrame(() => reportCanvasLoad("first-frame"));
      }
      worldSession?.start(viewer.world);
      if (admission) {
        document.querySelector("main").inert = true;
        menu.classList.add("admission");
        menu.querySelector("h2").textContent = "Choose a level";
        showLevels();
        menu.show();
        const next = campaign.find(level => !level.blockedBy && !level.complete) ?? campaign.findLast(level => !level.blockedBy);
        landing?.ready(next && {
          tutorial: () => location.assign(levelUrl(next)),
          tutorialLabel: `${campaign.some(level => level.count) ? "Continue with" : "Start with"} Level ${next.number} of ${campaign.length}: ${next.goal}`,
          creative: document.getElementById("creative").getAttribute("href"),
          levels: () => /** @type {HTMLElement} */ (menu.querySelector("#levels a"))?.focus(),
          random: () => document.getElementById("generate").click(),
        });
        return;
      }
      landing?.ready(null);
      if (active) {
        document.querySelector("main").classList.add("campaign");
        menu.querySelector("p").textContent = active.brief;
        mission = playLevel(active, viewer.world, showLevels, { keyboardHints: () => keyboardHints });
        levelViewer = viewer;
        tutorial = connectTutorial();
        viewer.world.on("level:briefed", () => viewer.fit());
      }
      // The URL's town author declares these assignments, so they start like an explicit enable on the board.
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
      // Clover's local /clover skill works without the Copilot SDK; the clover key adds GitHub chat.
      if (!viewer.world.replay && viewer.world.plan.features?.clover !== false) cloverConsole(viewer, clover || null, footer).catch(error => console.error("Clover:", error));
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
      const { session, ...rest } = options;
      window.town = RepoTown.mount(document.querySelector("main"), {
        id: "town", ...rest, modelsKey, onReady: controls, nativeFullscreen: true,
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
        playbooks: !!generated || !steps && !shared && !document.querySelector('meta[name="repotown-hosted"]'), playbookLibrary,
        onDestroy() {
          tutorial?.close();
          tutorial = undefined;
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
          const requested = fragment().get("theme") ?? params.get("theme");
          theme = Object.hasOwn(citySim.skins, requested) ? requested : "night";
          citySim.skin(theme);
          themes.querySelectorAll("input").forEach(input => { input.checked = input.value === theme; });
          if (menu.open) menu.close();
          if (dialog.open) dialog.close();
          window.town?.destroy();
          unfollow = null;
          active = undefined;
          mission = undefined;
          levelViewer = undefined;
          admission = false;
          celebrated = false;
          const main = document.querySelector("main");
          main.inert = false;
          main.classList.remove("campaign", "failed");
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
