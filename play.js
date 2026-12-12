(() => {
  "use strict";
  const trace = document.querySelector("footer"), button = trace.querySelector("button"), output = trace.querySelector("pre");
  const menu = document.querySelector("#menu"), theme = document.querySelector("#theme");
  const sample = {
    name: "sample/playtest",
    issues: [{ id: "bug", number: 1, title: "Fix the station clock", state: "open" }],
    pulls: [{ id: "fix", number: 2, title: "Repair the clock", state: "open", checks: "success", review: "approved", closes: "bug" }],
    agents: [{ id: "triage", name: "Issue triage", engine: "copilot", workflow: { on: "issues", outputs: ["add-labels"] } }],
    people: [{ id: "m", avatar: "mona", visits: ["triage", "fix"] }, { id: "d", avatar: "ducky", visits: ["bug"] }],
  };
  try {
    const params = new URLSearchParams(location.search);
    const configured = params.has("config");
    const config = configured ? JSON.parse(params.get("config")) : {};
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Expected a JSON object");
    for (const key of Object.keys(config)) {
      if (key !== "data" && key !== "game") throw new Error(`Unknown option: ${key}`);
    }
    const live = document.querySelector('meta[name="repotown-live"]') && RepoTown.live();
    if (live) menu.querySelector("nav").hidden = true;
    let steps, timer, unfollow;
    function scenario() {
      if (live) return { live };
      if (configured) {
        const { data = sample, game = { game: "town", seed: "playtest" } } = config;
        if (game === null) throw new Error("Expected a game id or game options");
        return { data, game, links: false };
      }
      if (params.has("picker")) return { picker: { repos: ["githubnext/repotown"] }, data: citySim.snapshot };
      if (params.has("history")) return { playlist: "city/examples/history.json", replay: { loop: true } };
      if (params.has("build")) return { data: citySim.features, game: { game: "build", seed: "floors" } };
      if (params.has("review") || params.has("story")) {
        steps = params.has("review") ? citySim.review.map(({ focus }, i) => ({ focus, data: citySim.reviewState(i) })) : citySim.story;
        return { data: steps[0].data, links: false };
      }
      return { data: citySim.snapshot, game: citySim.game };
    }
    const options = scenario();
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
    window.town = RepoTown.mount(document.querySelector("main"), {
      id: "town", ...options, onReady: controls, nativeFullscreen: true,
      onDestroy() { clearInterval(timer); unfollow?.(); button.disabled = true; },
    });
    button.addEventListener("click", () => {
      const query = what => RepoTown.query(null, { what, limit: 12 });
      output.textContent = JSON.stringify({
        state: query("state"), events: query("events"), errors: query("errors"), entities: query("entities"),
      }, null, 2);
    });
  } catch (error) {
    trace.hidden = false;
    output.setAttribute("role", "alert");
    output.textContent = `City could not start: ${error.message}`;
    console.error(error);
  }
})();
