import "./engine/debug.js";
import RepoTown from "./engine/city.js";
import { cloverConsole } from "./engine/modules/clover.js";
import { OCTICONS, octiconSvg } from "./engine/modules/octicons.js";
import citySim from "./examples/index.js";
import { createLevels, levels, playLevel } from "./levels.js";

// Keep the standalone page inspectable from the console and diagnostics tools.
window.RepoTown = RepoTown;
window.citySim = citySim;

(() => {
  const trace = document.getElementById("trace"), button = trace.querySelector("button"), output = trace.querySelector("pre");
  const menu = /** @type {HTMLDialogElement} */ (document.querySelector("#menu"));
  const themes = menu.querySelector("#theme");
  let theme = "night";
  class MissingLevelError extends Error {}
  let startupError;
  button.addEventListener("click", () => {
    try {
      const viewer = window.town?.viewer;
      const query = what => RepoTown.query(viewer.debugId, { what, limit: 12 });
      output.setAttribute("role", "status");
      output.textContent = JSON.stringify({
        state: viewer ? query("state") : null,
        navigation: viewer ? query("navigation") : null,
        events: viewer ? query("events") : { total: 0, items: [] },
        errors: viewer ? query("errors") : { total: 1, items: [{ phase: "startup", message: startupError.message }] },
        entities: viewer ? query("entities") : { total: 0, items: [] },
      }, null, 2);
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
  // Settings: turn sound on or off and set the music and sound-effect levels of the mounted town's player.
  const settings = /** @type {HTMLDialogElement} */ (document.querySelector("#settings"));
  const soundToggle = /** @type {HTMLButtonElement} */ (settings.querySelector("#sound-toggle"));
  const sliders = [...settings.querySelectorAll(".volume")];
  for (const slider of sliders) {
    slider.querySelector(".blocks").append(...Array.from({ length: 10 }, (_, i) => {
      const block = document.createElement("i");
      block.style.setProperty("--level", `${40 + i * 6.5}%`);
      return block;
    }));
  }
  const townSound = () => window.town?.viewer?.sound || null;
  function showSettings() {
    const sound = townSound();
    soundToggle.disabled = !sound;
    soundToggle.setAttribute("aria-pressed", String(!!sound && !sound.muted));
    soundToggle.querySelector("span").textContent = !sound ? "Unavailable" : sound.muted ? "Off" : "On";
    for (const slider of sliders) {
      const input = slider.querySelector("input"), value = sound ? Math.round(sound.volume[input.name] * 100) : Number(input.value);
      input.disabled = !sound;
      input.value = String(value);
      const text = value ? `${value}%` : "Off";
      slider.querySelector("output").textContent = text;
      input.setAttribute("aria-valuetext", text);
      slider.querySelectorAll(".blocks i").forEach((block, i) => block.classList.toggle("on", value >= (i + 1) * 10));
    }
  }
  soundToggle.addEventListener("click", () => {
    const sound = townSound();
    if (sound) window.town.viewer.setSound(sound.muted);
    showSettings();
  });
  for (const slider of sliders) {
    const input = slider.querySelector("input");
    input.addEventListener("input", () => {
      const sound = townSound();
      if (!sound) return;
      const value = Number(input.value) / 100;
      sound.setVolume({ [input.name]: value });
      // Turning a level up is a request to hear it; otherwise preview the new effects level with a click.
      if (value > 0 && sound.muted) window.town.viewer.setSound(true);
      else if (input.name === "effects") sound.ui("select");
      showSettings();
    });
  }
  function openSettings() {
    showSettings();
    settings.showModal();
  }
  const revision = RepoTown.commit || RepoTown.release?.tag;
  const source = /** @type {HTMLAnchorElement} */ (menu.querySelector("#source"));
  source.prepend(octiconSvg(document, OCTICONS.code, "currentColor"));
  source.href = `https://github.com/githubnext/repotown${revision ? `/commit/${revision}` : ""}`;
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  if (revision) source.title = `Open RepoTown commit ${revision} on GitHub`;
  function failed(error) {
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
      if (theme !== "night") query.set("theme", theme);
      link.setAttribute("href", `?${query}`);
    }
    const main = document.querySelector("main");
    main.inert = false;
    main.classList.add("failed");
    main.replaceChildren(failure);
    if (menu.open) menu.close();
    document.title = missing ? "Level not found · RepoTown" : "City unavailable · RepoTown";
    heading.focus();
    trace.hidden = false;
    button.disabled = false;
    output.textContent = "";
    console.error(error);
  }
  function localKey(name) {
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
    const params = new URLSearchParams(location.search);
    const requested = params.get("theme");
    if (Object.hasOwn(citySim.skins, requested)) theme = requested;
    citySim.skin(theme);
    const clover = localKey("clover"), modelsKey = localKey("models");
    const configured = params.has("config");
    const creative = params.has("creative");
    const config = configured ? JSON.parse(params.get("config")) : {};
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Expected a JSON object");
    for (const key of Object.keys(config)) {
      if (key !== "data" && key !== "game" && key !== "extensions") throw new Error(`Unknown option: ${key}`);
    }
    const live = document.querySelector('meta[name="repotown-live"]') && RepoTown.live();
    const shared = document.querySelector('meta[name="repotown-multiplayer"]') ? joinShared() : null;
    const islands = !params.has("room") && !globalThis.RepoTownRoom && !globalThis.CracktroRoom &&
      (params.has("islands") ? "map" : true);
    if (live || shared) menu.querySelector("nav").hidden = true;
    let campaign = live || shared ? [] : createLevels(levels);
    /** @type {typeof campaign[number]} */
    let active;
    /** @type {ReturnType<typeof playLevel>} */
    let mission;
    let admission = false, steps, timer, unfollow;
    function scenario() {
      if (live) return { live };
      if (shared) return null;
      if (configured) {
        const { data = creative ? citySim.snapshot() : sample, game = creative ? citySim.game : { game: "town", seed: "playtest" } } = config;
        if (game === null) throw new Error("Expected a game id or game options");
        return { data, game, links: creative, islands, extensions: config.extensions };
      }
      if (params.has("picker")) return { picker: { repos: ["githubnext/repotown"] }, data: citySim.snapshot, islands };
      if (params.has("history")) return { playlist: "examples/history.json", replay: { loop: true } };
      if (params.has("build")) return { data: citySim.features, game: { game: "build", seed: "floors" } };
      if (params.has("review") || params.has("story")) {
        steps = params.has("review") ? citySim.review.map(({ focus }, i) => ({ focus, data: citySim.reviewState(i) })) : citySim.story;
        return { data: steps[0].data, links: false };
      }
      const id = params.get("level");
      const freePlay = params.has("creative") || params.has("demo") || params.has("town") || params.has("islands");
      if (id !== null && !freePlay) {
        const level = campaign.find(level => level.id === id);
        if (!level) throw new MissingLevelError(`Unknown level: ${id}`);
        if (!level.blockedBy) {
          active = level;
          return {
            ...level.config,
            inset: () => ({ top: challenge.offsetWidth > innerWidth / 2 ? challenge.offsetTop + challenge.offsetHeight : 48, bottom: 42 }),
            lotAction: lot => mission?.canBuild(lot) ? openMission : null,
            onSelect: item => { if (mission?.selects(item?.id)) openMission(); },
          };
        }
        admission = true;
      } else {
        const direct = ["room", "debug", "diagnose", "cityTime"].some(key => params.has(key));
        admission = !freePlay && !direct && !globalThis.RepoTownRoom && !globalThis.CracktroRoom;
      }
      return { data: citySim.snapshot, game: citySim.game, islands: !admission && !params.has("demo") && islands };
    }
    /** @type {Partial<ReturnType<typeof scenario>> & { session?: Awaited<ReturnType<typeof joinShared>>, world?: object }} */
    let options = scenario();
    const featureSettings = /** @type {HTMLElement} */ (settings.querySelector("#feature-settings"));
    featureSettings.hidden = !creative || !!live || !!shared;
    if (!featureSettings.hidden) {
      const switches = featureSettings.querySelector(".setting-list");
      const { features: enabled, map } = RepoTown.defineGame(options.game);
      const hall = featureSettings.querySelector("select");
      hall.value = map?.townHall ?? "";
      for (const [key, title] of Object.entries(RepoTown.features)) {
        const row = document.createElement("div");
        row.className = "setting";
        const label = document.createElement("strong");
        label.textContent = title;
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "switch";
        toggle.dataset.feature = key;
        toggle.setAttribute("aria-label", title);
        const text = document.createElement("span");
        toggle.append(text, document.createElement("i"));
        const set = on => {
          toggle.setAttribute("aria-pressed", String(on));
          text.textContent = on ? "On" : "Off";
        };
        set(enabled[key]);
        toggle.onclick = () => set(toggle.getAttribute("aria-pressed") !== "true");
        row.append(label, toggle);
        switches.append(row);
      }
      featureSettings.querySelector("form").onsubmit = event => {
        event.preventDefault();
        const features = Object.fromEntries([...switches.querySelectorAll("button")].map(toggle => [toggle.dataset.feature, toggle.getAttribute("aria-pressed") === "true"]));
        const game = typeof config.game === "string" ? { game: config.game } : config.game ?? citySim.game;
        const query = new URLSearchParams(location.search);
        const map = { ...game.map, townHall: hall.value || undefined };
        query.set("config", JSON.stringify({ ...config, game: { ...game, map, features } }));
        location.search = query.toString();
      };
    }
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
    const challenge = document.getElementById("challenge");
    const instructions = {
      tile: "Choose an outlined tile or press B.",
      task: "Assign the task to Copilot.",
      review: "Review and merge the pull request.",
      "mona-merge": "Wait for me to merge the pull request.",
    };
    function levelUrl(level) {
      const query = new URLSearchParams({ level: level.id });
      if (theme !== "night") query.set("theme", theme);
      return `?${query}`;
    }
    function celebrate() {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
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
    function showChallenge() {
      const { index } = mission;
      if (index < 0) return;
      const done = index === active.events.length;
      challenge.hidden = false;
      challenge.querySelector("small").textContent = `Mona · Level ${active.number}`;
      challenge.querySelector("h2").textContent = done ? `Level ${active.number} complete!` : active.goal;
      challenge.querySelector("p").textContent = done ? `We did it! ${active.changes}` : active.brief;
      challenge.querySelector("ol").replaceChildren(...active.events.map((event, i) => {
        const row = document.createElement("li");
        row.textContent = instructions[event];
        if (i === index) row.setAttribute("aria-current", "step");
        row.classList.toggle("done", i < index);
        return row;
      }));
      if (done) {
        const link = challenge.querySelector("a");
        const next = campaign.slice(active.number).find(level => !level.blockedBy);
        link.href = next ? levelUrl(next) : document.getElementById("creative").getAttribute("href");
        link.textContent = next ? `Next: ${next.goal} →` : "Explore Creative mode →";
        if (!challenge.classList.contains("complete")) celebrate();
        challenge.classList.add("complete");
      }
    }
    function showLevels() {
      document.getElementById("creative").setAttribute("href", theme !== "night" ? `?creative&theme=${encodeURIComponent(theme)}` : "?creative");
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
          levelViewer.setCommand("level", {
            icon: level.icon, disabled: mission.busy, run: () => openMission(),
            label: action ? `Level ${level.number} · ${action.label}` : `Level ${level.number} complete · ${progress}`,
          });
        }
        return row;
      }));
      if (active) showChallenge();
    }
    const dialog = /** @type {HTMLDialogElement} */ (document.querySelector("#mission"));
    dialog.querySelector("button").onclick = () => dialog.close();
    function openMission(lot = null) {
      if (lot && !mission.choose(lot)) return false;
      const action = mission.action();
      if (!action) { if (!lot) menu.showModal(); return false; }
      if (active.events[mission.index] === "tile") { levelViewer.fit(); return false; }
      if (!action.run) return false;
      dialog.querySelector("strong").textContent = `Level ${active.number} · ${action.label}`;
      dialog.querySelector("h2").textContent = action.title;
      dialog.querySelector("p").textContent = action.text;
      dialog.querySelector("[type=submit]").textContent = action.submit;
      const error = dialog.querySelector("[role=alert]");
      error.textContent = "";
      dialog.querySelector("form").onsubmit = event => {
        event.preventDefault();
        try {
          action.run();
        } catch (err) {
          error.textContent = err.message;
          return;
        }
        dialog.close();
        const viewer = window.town.viewer;
        viewer.sync();
        viewer.select(null);
        showLevels();
      };
      dialog.showModal();
      return true;
    }
    function controls(viewer) {
      if (admission) {
        document.querySelector("main").inert = true;
        menu.classList.add("admission");
        menu.querySelector("h2").textContent = "Choose a level";
        showLevels();
        menu.show();
        window.addEventListener("pageshow", event => {
          if (event.persisted) { campaign = createLevels(levels); showLevels(); }
        });
        return;
      }
      viewer.setCommand("settings", { run: openSettings });
      if (active) {
        document.querySelector("main").classList.add("campaign");
        menu.querySelector("p").textContent = active.brief;
        mission = playLevel(active, viewer.world, showLevels);
        levelViewer = viewer;
        viewer.world.on("level:briefed", () => viewer.fit());
      }
      showLevels();
      const info = viewer.el.querySelector(".ccity-info");
      const footer = document.createElement("footer");
      info.before(footer);
      footer.append(info);
      // Clover's local /clover skill works without the Copilot SDK; the clover key adds GitHub chat.
      if (viewer.world.plan.features?.clover !== false) cloverConsole(viewer, clover || null, footer).catch(error => console.error("Clover:", error));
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
          label: `${n} player${n === 1 ? "" : "s"}`, title,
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
      if (options.game === citySim.game && !unfollow) {
        unfollow = citySim.follow(viewer.world);
        if (params.has("demo") && !viewer.timeTravel) timer = setInterval(() => {
          if (!document.hidden) { citySim.tick(); viewer.update(citySim.snapshot()); }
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
      viewer.el.querySelector(".ccity-gl").focus({ preventScroll: true });
      showTrace(viewer);
      button.disabled = false;
    }
    function showTrace(viewer) {
      trace.hidden = !!viewer.world.live || !(configured || params.has("debug"));
      output.textContent = "";
    }
    const start = () => {
      const { session, ...rest } = options;
      window.town = RepoTown.mount(document.querySelector("main"), {
        id: "town", ...rest, modelsKey, onReady: controls, onIsland: showTrace, nativeFullscreen: true,
        onDestroy() { clearInterval(timer); unfollow?.(); session?.close(); button.disabled = true; },
      });
    };
    if (shared) shared.then(session => { options = { world: session.client, session }; start(); }).catch(failed);
    else start();
  } catch (error) {
    failed(error);
  }
})();
