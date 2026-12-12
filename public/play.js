import "./engine/debug.js";
import RepoTown from "./engine/city.js";
import { cloverConsole } from "./engine/modules/clover.js";
import citySim from "./examples/index.js";

// Keep the standalone page inspectable from the console and diagnostics tools.
window.RepoTown = RepoTown;
window.citySim = citySim;

(() => {
  const trace = document.getElementById("trace"), button = trace.querySelector("button"), output = trace.querySelector("pre");
  const menu = /** @type {HTMLDialogElement} */ (document.querySelector("#menu"));
  const theme = /** @type {HTMLSelectElement} */ (document.querySelector("#theme"));
  const sample = {
    name: "sample/playtest",
    issues: [{ id: "bug", number: 1, title: "Fix the station clock", state: "open" }],
    pulls: [{ id: "fix", number: 2, title: "Repair the clock", state: "open", checks: "success", review: "approved", closes: "bug" }],
    agents: [{ id: "triage", name: "Issue triage", engine: "copilot", workflow: { on: "issues", outputs: ["add-labels"] } }],
    people: [{ id: "m", avatar: "mona", visits: ["triage", "fix"] }, { id: "d", avatar: "ducky", visits: ["bug"] }],
  };
  function failed(error) {
    trace.hidden = false;
    output.setAttribute("role", "alert");
    output.textContent = `City could not start: ${error.message}`;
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
    const clover = localKey("clover"), modelsKey = localKey("models");
    const params = new URLSearchParams(location.search);
    const configured = params.has("config");
    const config = configured ? JSON.parse(params.get("config")) : {};
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Expected a JSON object");
    for (const key of Object.keys(config)) {
      if (key !== "data" && key !== "game") throw new Error(`Unknown option: ${key}`);
    }
    const live = document.querySelector('meta[name="repotown-live"]') && RepoTown.live();
    const shared = document.querySelector('meta[name="repotown-multiplayer"]') ? joinShared() : null;
    if (live || shared) menu.querySelector("nav").hidden = true;
    let steps, timer, unfollow;
    function scenario() {
      if (live) return { live };
      if (shared) return null;
      if (configured) {
        const { data = sample, game = { game: "town", seed: "playtest" } } = config;
        if (game === null) throw new Error("Expected a game id or game options");
        return { data, game, links: false };
      }
      if (params.has("picker")) return { picker: { repos: ["githubnext/repotown"] }, data: citySim.snapshot };
      if (params.has("history")) return { playlist: "examples/history.json", replay: { loop: true } };
      if (params.has("build")) return { data: citySim.features, game: { game: "build", seed: "floors" } };
      if (params.has("review") || params.has("story")) {
        steps = params.has("review") ? citySim.review.map(({ focus }, i) => ({ focus, data: citySim.reviewState(i) })) : citySim.story;
        return { data: steps[0].data, links: false };
      }
      return { data: citySim.snapshot, game: citySim.game };
    }
    /** @type {Partial<ReturnType<typeof scenario>> & { session?: Awaited<ReturnType<typeof joinShared>>, world?: object }} */
    let options = scenario();
    for (const [name, palette] of Object.entries(citySim.skins)) theme.add(new Option(palette.title, name));
    theme.onchange = () => citySim.skin(theme.value);
    citySim.skin(theme.value);
    function controls(viewer) {
      const bar = viewer.el.querySelector(".ccity-bar");
      const add = (label, action) => {
        const b = document.createElement("button");
        b.textContent = label;
        b.addEventListener("click", action);
        bar.append(b);
        return b;
      };
      add("RepoTown", () => menu.showModal()).setAttribute("aria-haspopup", "dialog");
      const info = viewer.el.querySelector(".ccity-info");
      const footer = document.createElement("footer");
      info.before(footer);
      footer.append(info);
      if (clover) cloverConsole(viewer, clover, footer).catch(error => console.error("Clover:", error));
      const revision = RepoTown.commit || RepoTown.release?.tag;
      if (revision) {
        const link = document.createElement("a");
        link.textContent = `RepoTown ${RepoTown.release?.tag || revision.slice(0, 7)}`;
        link.href = `https://github.com/githubnext/repotown/commit/${revision}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.title = `Open RepoTown commit ${revision} on GitHub`;
        footer.append(link);
      }
      if (options.session) {
        const { session } = options;
        const roster = add("", () => {
          if (!session.invite) return;
          navigator.clipboard?.writeText(session.invite).then(() => { roster.title = "Invite link copied"; }, () => {});
        });
        const show = n => {
          roster.textContent = `${n} player${n === 1 ? "" : "s"}`;
          roster.title = session.invite ? "Copy the invite link" : `You are ${session.id}`;
        };
        show(session.players);
        session.onPlayers(show);
        viewer.world.on("disconnected", e => {
          trace.hidden = false;
          output.setAttribute("role", "alert");
          output.textContent = `Left the shared city: ${e.message}. Reload to rejoin.`;
        });
      }
      if (options.game === citySim.game) {
        unfollow = citySim.follow(viewer.world);
        if (params.has("demo") && !viewer.timeTravel) timer = setInterval(() => {
          if (!viewer.isPaused() && !document.hidden) { citySim.tick(); viewer.update(citySim.snapshot()); }
        }, 2400);
      } else if (steps) {
        let step = 0;
        add("Next step", () => {
          step = (step + 1) % steps.length;
          const { data, focus } = steps[step];
          viewer.update(data);
          if (focus) viewer.focus(focus);
          else viewer.fit();
        });
      }
      viewer.el.querySelector(".ccity-gl").focus({ preventScroll: true });
      trace.hidden = !!viewer.world.live || !(configured || params.has("debug"));
      button.disabled = false;
    }
    const start = () => {
      const { session, ...rest } = options;
      window.town = RepoTown.mount(document.querySelector("main"), {
        id: "town", ...rest, modelsKey, onReady: controls, nativeFullscreen: true,
        onDestroy() { clearInterval(timer); unfollow?.(); session?.close(); button.disabled = true; },
      });
    };
    if (shared) shared.then(session => { options = { world: session.client, session }; start(); }).catch(failed);
    else start();
    button.addEventListener("click", () => {
      const query = what => RepoTown.query(null, { what, limit: 12 });
      output.textContent = JSON.stringify({
        state: query("state"), events: query("events"), errors: query("errors"), entities: query("entities"),
      }, null, 2);
    });
  } catch (error) {
    failed(error);
  }
})();
