// Keep the title screen independent of the engine's module graph.
import preview from "./preview.json" with { type: "json" };

for (const [name, content] of Object.entries(preview.meta)) {
  const meta = document.createElement("meta");
  meta.name = name;
  if (content) meta.content = content;
  document.head.append(meta);
}
if (preview.login) {
  const account = document.createElement("aside");
  account.id = "hosted-account";
  const form = document.createElement("form");
  form.action = "/.repotown/auth/logout";
  form.method = "post";
  const button = document.createElement("button");
  button.type = "submit";
  button.textContent = "Sign out";
  form.append("Signed in as @", preview.login, " ", button);
  account.append(form);
  document.body.append(account);
}
if (preview.room) await import("./engine/room.js");

(() => {
  const root = document.getElementById("landing");
  const html = document.documentElement;
  const off = { boot() {}, ready() {}, tour() {}, dismiss() {} };
  const params = new URLSearchParams(location.search), hash = new URLSearchParams(location.hash.slice(1));
  const view = params.get("canvas-view"), code = params.get("canvas-launch");
  async function launchCanvas() {
    const launchId = `repotown-canvas-launch:${view}`;
    try {
      if (sessionStorage.getItem(launchId) === code) {
        const key = sessionStorage.getItem("repotown-copilot-canvas");
        const city = sessionStorage.getItem("repotown-city");
        if (key && (city || !preview.meta["repotown-live"])) return { "copilot-canvas": key, city };
      }
    } catch { console.warn("RepoTown: canvas tab storage unavailable"); }
    const response = await fetch("/_repotown/canvas/launch", {
      method: "POST", mode: "same-origin", redirect: "error", referrerPolicy: "origin",
      headers: { Authorization: `Bearer ${code}`, "X-RepoTown-View": view },
    });
    if (!response.ok) throw new Error(`Canvas launch failed (HTTP ${response.status}). Reopen RepoTown in Copilot.`);
    const keys = await response.json();
    try {
      for (const [name, value] of Object.entries(keys)) sessionStorage.setItem(`repotown-${name}`, value);
      sessionStorage.setItem(launchId, code);
    } catch { console.warn("RepoTown: reopen the canvas after reloading; tab storage unavailable"); }
    return keys;
  }
  if (!params.has("practice") && code && view && document.querySelector('meta[name="repotown-copilot-canvas"]')) {
    const launch = window.RepoTownCanvasLaunch = launchCanvas();
    if (params.get("canvas-diagnostics") === "1") {
      const report = (event, trace = undefined) => {
        const body = JSON.stringify({ event, view, elapsed: Math.round(performance.now()), trace });
        launch.then(keys => fetch("/_repotown/canvas/log", {
          method: "POST", mode: "same-origin", redirect: "error", keepalive: true,
          headers: { Authorization: `Bearer ${keys["copilot-canvas"]}`, "Content-Type": "application/json" },
          body,
        })).then(response => {
          if (!response.ok) throw new Error(`Load event rejected (HTTP ${response.status})`);
        }).catch(error => console.warn("RepoTown: could not report canvas load event", error));
      };
      window.RepoTownCanvasLoad = report;
      // Never send URLs, state, or arbitrary fragment names to the extension log.
      const fragmentFields = () => {
        const fields = new URLSearchParams(location.hash.slice(1));
        const known = ["clover", "models", "playbooks", "replay", "copilot-canvas", "join", "level"];
        const names = known.filter(name => fields.has(name));
        if (fields.size > names.length) names.push("other");
        return names;
      };
      let sequence = 0;
      for (const method of /** @type {const} */ (["replaceState", "pushState", "back", "forward", "go"])) {
        const original = history[method];
        Object.defineProperty(history, method, {
          configurable: true, writable: true,
          value: new Proxy(original, {
            apply(target, receiver, args) {
              const id = ++sequence, before = fragmentFields();
              const path = location.pathname, search = location.search;
              let completed = false;
              try {
                const result = Reflect.apply(target, receiver, args);
                completed = true;
                return result;
              } finally {
                report(`history.${method}`, { id, before, after: fragmentFields(), completed,
                  pathChanged: location.pathname !== path, queryChanged: location.search !== search });
              }
            },
          }),
        });
      }
      addEventListener("popstate", () => report("popstate"));
      addEventListener("hashchange", () => report("hashchange"));
      let failures = 0;
      addEventListener("error", (/** @type {Event} */ event) => {
        if (event instanceof ErrorEvent) {
          if (failures++ < 3) report("script-error");
        } else if (event.target instanceof HTMLScriptElement && failures++ < 3) report("script-load-error");
      }, true);
      addEventListener("unhandledrejection", () => { if (failures++ < 3) report("unhandled-rejection"); });
      addEventListener("load", () => report("page-loaded"), { once: true });
      addEventListener("pagehide", () => report("pagehide"));
      const visibility = () => report(document.hidden ? "hidden" : "visible");
      document.addEventListener("visibilitychange", visibility);
      report("bootstrap");
      visibility();
    }
  }
  // The Copilot app canvas opens straight into the town.
  if (!root || window !== window.parent || params.has("practice") || window.RepoTownCanvasLaunch ||
    globalThis.RepoTownRoom || globalThis.CracktroRoom) {
    root?.remove();
    window.RepoTownLanding = off;
    return;
  }
  const display = ["theme", "counters", "navigationButtons"];
  // Deep links, rooms and live cities skip the menu: the screen only covers loading.
  const menu = [...params.keys()].every(key => display.includes(key)) && !hash.has("level") && !hash.has("join") &&
    !document.querySelector('meta[name="repotown-live"], meta[name="repotown-multiplayer"]');
  const theme = hash.get("theme") ?? params.get("theme");
  html.dataset.landing = menu ? "menu" : "splash";
  if (theme === "daylight") root.classList.add("light");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // A contribution graph raised into an isometric town: each square becomes a block.
  const svg = root.querySelector(".landing-art"), ns = "http://www.w3.org/2000/svg";
  const size = 11, w = 40, tops = ["#212830", "#08872b", "#0fbf3e", "#5fed83", "#bfffd1"];
  const lefts = ["#161b22", "#066b22", "#0b9431", "#3fcb63", "#8cf2a6"], rights = ["#10151b", "#054d1b", "#08752a", "#0fbf3e", "#5fed83"];
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const blocks = [];
  for (let d = 0; d < size * 2 - 1; d++) {
    for (let c = Math.max(0, d - size + 1); c <= Math.min(d, size - 1); c++) {
      const r = d - c, centre = 1 - Math.hypot(c - 5, r - 5) / 7.5;
      const level = Math.max(0, Math.min(4, Math.round(random() * 2.6 + centre * 2.4 - 0.6)));
      const x = (c - r) * w / 2, y = (c + r) * w / 4, h = level ? 8 + level * 12 + random() * 14 : 2;
      const g = /** @type {SVGGElement} */ (document.createElementNS(ns, "g"));
      g.setAttribute("class", "landing-block");
      g.style.setProperty("--delay", `${Math.round(d * 45 + random() * 120)}ms`);
      const faces = [
        [lefts[level], `${x - w / 2},${y} ${x},${y + w / 4} ${x},${y + w / 4 - h} ${x - w / 2},${y - h}`],
        [rights[level], `${x + w / 2},${y} ${x},${y + w / 4} ${x},${y + w / 4 - h} ${x + w / 2},${y - h}`],
        [tops[level], `${x},${y - w / 4 - h} ${x + w / 2},${y - h} ${x},${y + w / 4 - h} ${x - w / 2},${y - h}`],
      ];
      for (const [fill, points] of faces) {
        const face = document.createElementNS(ns, "polygon");
        face.setAttribute("fill", fill);
        face.setAttribute("points", points);
        g.append(face);
      }
      svg.append(g);
      if (level) blocks.push(g);
    }
  }
  svg.setAttribute("viewBox", `${-size * w / 2 - 4} ${-110} ${size * w + 8} ${size * w / 2 + 120}`);
  // Commits land on random blocks while the town loads, each sending a pixel skyward.
  const pulse = reduce ? 0 : setInterval(() => {
    const block = blocks[Math.floor(Math.random() * blocks.length)];
    block.classList.remove("landing-commit");
    block.getBoundingClientRect();
    block.classList.add("landing-commit");
    const top = block.lastElementChild.getAttribute("points").split(" ")[0].split(",").map(Number);
    const spark = document.createElementNS(ns, "rect");
    spark.setAttribute("class", "landing-spark");
    spark.setAttribute("x", String(top[0] - 3));
    spark.setAttribute("y", String(top[1] + 4));
    spark.setAttribute("width", "6");
    spark.setAttribute("height", "6");
    spark.setAttribute("fill", Math.random() < 0.2 ? "#bf8700" : "#5fed83");
    svg.append(spark);
    setTimeout(() => spark.remove(), 1200);
  }, 450);

  if (!reduce) {
    // Letters resolve from glyph noise, left to right, like a terminal decoding.
    const glyphs = "!<>-_\\/[]{}=+*^?#01";
    for (const [index, el] of [...root.querySelectorAll("[data-scramble]")].entries()) {
      const text = el.textContent, start = performance.now() + 150 + index * 180;
      const frame = now => {
        const t = Math.max(0, now - start) / 650;
        el.textContent = [...text].map((ch, i) => t * text.length > i ? ch : glyphs[Math.floor(Math.random() * glyphs.length)]).join("");
        if (t < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }
    // The pointer lights the grid and tilts the city.
    const art = /** @type {SVGElement} */ (svg);
    root.addEventListener("pointermove", event => {
      root.style.setProperty("--mx", `${event.clientX}px`);
      root.style.setProperty("--my", `${event.clientY}px`);
      const x = event.clientX / innerWidth - 0.5, y = event.clientY / innerHeight - 0.5;
      art.style.setProperty("--ty", `${(x * 8).toFixed(2)}deg`);
      art.style.setProperty("--tx", `${(-y * 6).toFixed(2)}deg`);
    });
  }
  const label = /** @type {HTMLElement} */ (root.querySelector("[data-type]"));
  if (label) {
    const text = label.dataset.type;
    if (reduce) label.textContent = text;
    else for (let i = 1; i <= text.length; i++) setTimeout(() => { label.textContent = text.slice(0, i); }, 700 + i * 45);
  }

  const bar = /** @type {HTMLElement} */ (root.querySelector(".landing-bar i")), status = root.querySelector(".landing-status");
  let modules = 0, stage = "Loading engine", floor = 0, done = false;
  function progress() {
    const value = stage === "Ready" ? 1 : floor + (0.92 - floor) * (1 - Math.exp(-modules / 30));
    bar.style.transform = `scaleX(${value.toFixed(3)})`;
    status.textContent = stage === "Ready" ? "Ready" : `${stage}… ${Math.round(value * 100)}%`;
  }
  const observer = typeof PerformanceObserver === "function" ? new PerformanceObserver(list => {
    modules += list.getEntries().filter(entry => /\.(js|json)(\?|$)/.test(entry.name)).length;
    progress();
  }) : null;
  try { observer?.observe({ type: "resource", buffered: true }); } catch { /* resource timing unavailable */ }
  progress();
  addEventListener("error", event => {
    if (done || !(event.target instanceof HTMLScriptElement)) return;
    stage = "Failed";
    status.setAttribute("role", "alert");
    status.textContent = "RepoTown couldn't load. Reload the page to try again.";
  }, true);

  if (preview.meta["repotown-hosted"]) root.querySelector('[data-choice="cardGames"]').remove();
  const pages = root.querySelector(".landing-pages");
  if (preview.meta["repotown-hosted"] || preview.meta["repotown-no-workshop"]) pages.remove();
  else if (theme) pages.setAttribute("href", `pages.html?theme=${encodeURIComponent(theme)}`);
  const buttons = /** @type {HTMLButtonElement[]} */ ([...root.querySelectorAll("button[data-choice]")]);
  const chooser = /** @type {HTMLDialogElement} */ (root.querySelector("#game-chooser"));
  /** @type {Parameters<NonNullable<Window["RepoTownLanding"]>["ready"]>[0]} */
  let info = null;
  let pending = null, stopTour = null;
  function showGames() {
    chooser.querySelector("ul").replaceChildren(...info.games().map(({ title, pitch, icon, href, status }) => {
      const item = document.createElement("li");
      const card = document.createElement(href ? "a" : "div");
      card.className = "game-chooser-card";
      if (href) {
        card.setAttribute("href", href);
        const arrow = document.createElement("span");
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = "→";
        card.append(arrow);
      } else card.setAttribute("aria-disabled", "true");
      const name = document.createElement("strong"), description = document.createElement("small");
      name.textContent = title;
      description.textContent = pitch;
      card.prepend(icon, name);
      card.append(description);
      if (status) {
        const detail = document.createElement("small");
        detail.className = "game-chooser-status";
        detail.textContent = status;
        card.append(detail);
      }
      item.append(card);
      return item;
    }));
    chooser.showModal();
    chooser.querySelector("a")?.focus();
  }
  chooser.addEventListener("click", event => {
    if (event.target instanceof Element && event.target.closest("a") &&
        event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) chooser.close();
  });
  function choose(choice, button) {
    if (done) return;
    if (choice === "creative" || choice === "cardGames") {
      const query = new URLSearchParams();
      for (const key of display) if (params.has(key)) query.set(key, params.get(key));
      if (theme && !params.has("theme")) query.set("theme", theme);
      const suffix = query.size ? `&${query}` : "";
      location.assign(choice === "cardGames" ? `?demo&cardGames${suffix}` : info?.creative ?? `?creative${suffix}`);
      return;
    }
    if (!info) {
      pending = choice;
      for (const other of buttons) other.removeAttribute("aria-busy");
      button.setAttribute("aria-busy", "true");
      return;
    }
    if (choice === "games") {
      pending = null;
      button.removeAttribute("aria-busy");
      showGames();
      return;
    }
    const run = info[choice];
    dismiss();
    run?.();
  }
  for (const button of buttons) button.addEventListener("click", () => choose(button.dataset.choice, button));

  const studyPicker = /** @type {HTMLDetailsElement} */ (root.querySelector(".landing-studies"));
  studyPicker.addEventListener("toggle", async function loadStudies() {
    if (!studyPicker.open) return;
    studyPicker.removeEventListener("toggle", loadStudies);
    const list = studyPicker.querySelector("ul"), message = studyPicker.querySelector("[role=status]");
    message.textContent = "Loading studies…";
    try {
      const { catalog, savedStudies, studyLink } = await import("./studies.js");
      function addStudy(spec, title) {
        const item = document.createElement("li"), link = document.createElement("a");
        link.href = studyLink(spec);
        link.textContent = title;
        item.append(link);
        list.append(item);
      }
      for (const { id, title } of catalog.values()) addStudy({ id }, title);
      for (const spec of savedStudies()) addStudy(spec, `${spec.id} · ${catalog.get(spec.template).title}`);
      message.textContent = "";
    } catch (error) {
      console.warn("RepoTown: could not load landing studies", error);
      message.textContent = list.childElementCount ? "Could not load saved studies." : "Could not load studies.";
    }
  });

  // Mirrors the engine's stored sound preference (sound.js STORAGE_KEY) until the town hands over its player.
  const soundButton = /** @type {HTMLButtonElement} */ (root.querySelector(".landing-sound"));
  const soundKey = "repotown-city-sound";
  let soundOn = (() => { try { return localStorage.getItem(soundKey) === "on"; } catch { return false; } })();
  const showSound = () => {
    soundButton.setAttribute("aria-pressed", String(soundOn));
    soundButton.title = soundOn ? "Sound is on" : "Sound is off";
  };
  showSound();
  soundButton.addEventListener("click", () => {
    soundOn = !soundOn;
    if (info?.sound) soundOn = info.sound(soundOn);
    else try { localStorage.setItem(soundKey, soundOn ? "on" : "off"); } catch { /* storage may be blocked */ }
    showSound();
  });
  root.addEventListener("keydown", event => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const list = [...root.querySelectorAll(".landing-menu :is(button, summary, a)")]
      .filter(control => control.checkVisibility());
    const index = list.indexOf(document.activeElement);
    if (index === -1) return;
    const next = list[(index + (event.key === "ArrowDown" ? 1 : list.length - 1)) % list.length];
    if (next instanceof HTMLElement) next.focus();
    event.preventDefault();
  });
  if (menu) buttons[0].focus({ preventScroll: true });

  function dismiss() {
    if (done) return;
    done = true;
    stopTour?.();
    clearInterval(pulse);
    observer?.disconnect();
    removeEventListener("hashchange", dismiss);
    const focused = root.contains(document.activeElement);
    if (chooser.open) chooser.close();
    root.classList.add("landing-leaving");
    root.inert = true;
    delete html.dataset.landing;
    const remove = () => root.remove();
    if (reduce) remove();
    else setTimeout(remove, 500);
    if (focused) /** @type {HTMLElement | null} */ (document.querySelector("main .ccity-gl"))?.focus({ preventScroll: true });
  }
  addEventListener("hashchange", dismiss);
  window.RepoTownLanding = {
    // The engine modules have loaded and play.js is building the town.
    boot() {
      if (done) return;
      stage = "Building the town";
      floor = Math.max(floor, 0.75);
      progress();
    },
    // `choices` holds the menu actions when play.js admits the player; null skips the menu. With sound, `soundOn` is
    // the player's state and `sound(on)` sets it, returning whether sound is now on.
    ready(choices) {
      if (done) return;
      if (!menu || !choices) return dismiss();
      info = choices;
      stage = "Ready";
      progress();
      root.classList.add("landing-live");
      clearInterval(pulse);
      if (choices.sound) {
        if (soundOn !== choices.soundOn) soundOn = choices.sound(soundOn);
        showSound();
      } else soundButton.hidden = true;
      const focused = document.activeElement?.closest(".landing-menu");
      if (pending) choose(pending, buttons.find(button => button.dataset.choice === pending));
      else if (!focused) buttons[0].focus({ preventScroll: true });
    },
    tour(start) {
      if (done || !menu) return;
      const focused = document.activeElement;
      stopTour = start();
      if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    },
    dismiss,
  };
})();
