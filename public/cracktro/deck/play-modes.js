window.CracktroDeck.slide({
  id: "play-modes",
  scope: true,
  css: `
    .s-play-modes {
      --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #b1bac4);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#116329, #3fb950); --rt-blue: light-dark(#0969da, #4493f8);
      background: light-dark(#fff, transparent);
    }
    .s-play-modes > header h2 { color: var(--rt-fg); }
    .s-play-modes > header > p { color: var(--rt-muted); }
    .s-play-modes .s-pm-stage { display: grid; grid-template-columns: minmax(0, 1fr) 620px; gap: 28px; min-height: 0; min-width: 0; }
    .s-play-modes .s-pm-left { position: relative; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 10px; min-height: 0; min-width: 0; }
    .s-play-modes .s-pm-now { display: flex; gap: 12px; align-items: center; min-width: 0; color: var(--rt-muted); font: 600 20px/1.2 var(--mono); }
    .s-play-modes .s-pm-now b { color: var(--rt-fg); white-space: nowrap; }
    .s-play-modes .s-pm-frame { position: relative; display: grid; min-height: 0; min-width: 0; }
    .s-play-modes .s-pm-frame > .rt-town { min-height: 0; }
    .s-play-modes .s-pm-frame > .rt-town[hidden], .s-play-modes .s-pm-rec[hidden] { display: none; }
    .s-play-modes .s-pm-rec { position: absolute; inset: 0; z-index: 2; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 16px; padding: 22px 26px;
      border: 2px solid var(--rt-line); border-radius: 18px; background: var(--rt-panel-2); color: var(--rt-fg); overflow: hidden; container-type: size; }
    .s-play-modes .s-pm-frame:has(> .s-pm-rec:not([hidden])) .rt-idle { visibility: hidden; }
    .s-play-modes .s-pm-rec > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: left bottom; transform: scale(1.01); }
    .s-play-modes .s-pm-rec > img[hidden] { display: none; }
    .s-play-modes .s-pm-src { position: relative; justify-self: start; padding: 6px 12px; border-radius: 8px; background: var(--rt-panel); border: 2px solid var(--rt-line);
      color: var(--rt-fg); font: 600 18px/1.3 var(--mono); letter-spacing: .04em; text-transform: uppercase; }
    .s-play-modes .s-pm-stamp { position: relative; grid-row: 3; justify-self: end; display: grid; justify-items: start; gap: 4px; padding: 12px 20px;
      border: 3px solid var(--rt-accent, var(--rt-green)); border-radius: 14px; background: var(--rt-panel-2); color: var(--rt-fg); }
    .s-play-modes .s-pm-stamp b { font: 800 30px/1.1 var(--sans); }
    .s-play-modes .s-pm-stamp span { color: var(--rt-accent, var(--rt-green)); font: 700 22px/1.2 var(--sans); }
    .s-play-modes .s-pm-cue { position: absolute; left: 3.4cqw; bottom: 3.4cqw; width: 35.5cqw; height: 5.6cqw; border: 3px solid var(--rt-accent, var(--rt-green)); border-radius: 8px; }
    .s-play-modes .s-pm-cue[hidden], .s-play-modes .s-pm-cue-label[hidden] { display: none; }
    .s-play-modes .s-pm-cue-label { position: absolute; left: 3.4cqw; bottom: calc(9cqw + 8px); padding: 6px 12px; border-radius: 8px; background: var(--rt-panel-2);
      border: 2px solid var(--rt-accent, var(--rt-green)); color: var(--rt-fg); font: 700 24px/1.2 var(--sans); white-space: nowrap; }
    .s-play-modes .s-pm-livecue { position: absolute; left: 20px; bottom: 96px; z-index: 1; max-width: calc(100% - 40px); padding: 6px 12px; border-radius: 8px; pointer-events: none;
      background: var(--rt-panel-2); border: 2px solid var(--rt-accent, var(--rt-green)); color: var(--rt-fg); font: 700 24px/1.2 var(--sans); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .s-play-modes .s-pm-livecue[hidden] { display: none; }
    .s-play-modes .s-pm-past .s-pm-livecue { border-color: var(--rt-muted); }
    .s-play-modes .s-pm-release .s-pm-livecue { border-color: var(--rt-accent, var(--rt-green)); }
    .s-play-modes .s-pm-third { grid-row: 2; align-self: center; justify-self: start; display: grid; gap: 4px; padding: 12px 18px; border-radius: 10px; background: var(--rt-panel); border-left: 6px solid var(--rt-muted); }
    .s-play-modes .s-pm-third[hidden] { display: none; }
    .s-play-modes .s-pm-third small { color: var(--rt-muted); font: 600 18px/1.25 var(--sans); }
    .s-play-modes .s-pm-third b { color: var(--rt-fg); font: 600 22px/1.25 var(--sans); }
    .s-play-modes .s-pm-right { display: grid; align-content: center; min-height: 0; min-width: 0; }
    .s-play-modes .s-pm-grid { display: grid; grid-template-columns: 92px repeat(3, minmax(0, 1fr)); gap: 8px; align-content: start; min-height: 0; }
    .s-play-modes .s-pm-axis { grid-column: 2 / -1; color: var(--rt-muted); font: 600 16px/1.2 var(--mono); letter-spacing: .04em; text-transform: uppercase; }
    .s-play-modes .s-pm-col, .s-play-modes .s-pm-row { color: var(--rt-fg); font: 700 19px/1.2 var(--sans); }
    .s-play-modes .s-pm-col { padding: 0 4px 4px; border-bottom: 2px solid var(--rt-line); }
    .s-play-modes .s-pm-row { align-self: center; color: var(--rt-muted); }
    .s-play-modes .s-pm-cell { position: relative; display: grid; gap: 6px; align-content: start; padding: 10px 12px; min-height: 120px;
      border: 2px dashed var(--rt-line); border-radius: 10px; color: var(--rt-muted); font: 500 17px/1.3 var(--sans); }
    .s-play-modes .s-pm-cell > * { transition: opacity .35s ease; }
    .s-play-modes .s-pm-cell:not([data-on]) > * { opacity: 0; }
    .s-play-modes .s-pm-cell[data-on] { border-style: solid; background: var(--rt-panel); }
    .s-play-modes .s-pm-cell[data-now] { border-color: var(--rt-accent, var(--rt-green)); box-shadow: inset 6px 0 0 var(--rt-accent, var(--rt-green)); }
    .s-play-modes .s-pm-cell code { color: var(--rt-fg); font: 600 17px/1.2 var(--mono); }
    .s-play-modes .s-pm-cell b { color: var(--rt-fg); }
    .s-play-modes .s-pm-pin { color: var(--rt-accent, var(--rt-green)); font: 700 15px/1.2 var(--mono); letter-spacing: .04em; text-transform: uppercase; }
    .s-play-modes .s-pm-starts { display: flex; flex-wrap: wrap; gap: 6px; }
    .s-play-modes .s-pm-starts .rt-btn { padding: 4px 8px; font-size: 16px; border-radius: 8px; }
    .s-play-modes .s-pm-gate { justify-self: start; padding: 3px 10px; border: 2px solid var(--rt-fg); border-radius: 8px; color: var(--rt-fg); font: 800 18px/1.2 var(--sans); white-space: nowrap; transform: rotate(-2deg); transition: color .35s ease, border-color .35s ease, box-shadow .35s ease; }
    .s-play-modes .s-pm-peak .s-pm-gate { border-color: var(--rt-accent, var(--rt-green)); color: var(--rt-accent, var(--rt-green)); box-shadow: 0 0 0 3px var(--rt-accent, var(--rt-green)); }
    .s-play-modes .s-pm-past .s-pm-stamp { border-color: var(--rt-line); }
    .s-play-modes .s-pm-past .s-pm-cue, .s-play-modes .s-pm-past .s-pm-cue-label { border-color: var(--rt-muted); }
    .s-play-modes .s-pm-past .s-pm-cell[data-on]:not([data-now]) { border-color: var(--rt-line); background: transparent; }
    .s-play-modes .s-pm-past .s-pm-cell[data-on]:not([data-now]) code { color: var(--rt-muted); font-weight: 500; }
    .s-play-modes .s-pm-past .s-pm-cell[data-on]:not([data-now]) .s-pm-gate { border-color: var(--rt-muted); color: var(--rt-muted); }
    .s-play-modes .s-pm-past .s-pm-pin { color: var(--rt-muted); }
    .s-play-modes .s-pm-past .s-pm-starts .rt-btn[aria-pressed="true"] { background: var(--rt-panel-2); border-color: var(--rt-fg); color: var(--rt-fg); }
    .s-play-modes .s-pm-past .s-pm-stamp span { color: var(--rt-muted); }
    .s-play-modes .s-pm-past.s-pm-release .s-pm-cue, .s-play-modes .s-pm-past.s-pm-release .s-pm-cue-label, .s-play-modes .s-pm-past.s-pm-release .s-pm-stamp { border-color: var(--rt-accent, var(--rt-green)); }
    .s-play-modes .s-pm-past.s-pm-release .s-pm-stamp span { color: var(--rt-accent, var(--rt-green)); }
    .s-play-modes .s-pm-none { font: 600 17px/1.3 var(--sans); }
    .s-play-modes .s-pm-sep { margin-top: 6px; padding-top: 6px; border-top: 2px dashed var(--rt-line); color: var(--rt-muted); font: 700 14px/1.2 var(--mono); text-transform: uppercase; letter-spacing: .04em; }
    .s-play-modes.cr-still .s-pm-cell > *, .s-play-modes .cr-still .s-pm-cell > *, .s-play-modes .cr-still .s-pm-gate { transition: none; }
    @media (prefers-reduced-motion: reduce) { .s-play-modes .s-pm-cell > *, .s-play-modes .s-pm-gate { transition: none; } }
  `,
  build: (k) => {
    const { h, town, slide, tags, button, stepper } = k;
    const harbor = {
      data: {
        name: "demo/harbor",
        branch: { name: "main", status: "failure" },
        issues: [
          { id: "i1", number: 3, title: "Tide table shows yesterday", state: "open", labels: ["bug"] },
          { id: "i2", number: 4, title: "Add a ferry timetable page", state: "open", labels: ["enhancement"] },
        ],
        pulls: [{ id: "p1", number: 5, title: "Use the harbor's time zone", state: "open", checks: "failure", review: "pending",
          author: "ducky", closes: "i1", size: 60 }],
        runs: [{ id: "r1", number: 12, name: "CI", status: "failure", for: "p1" }],
        people: [
          { id: "dev01", avatar: "mona", label: "Ada", visits: ["p1", "i2"] },
          { id: "dev02", avatar: "ducky", label: "Bo", visits: ["i1", "r1"] },
        ],
      },
      game: { game: "town", seed: "play-modes" },
      view: { select: "p1" },
    };
    // Recorded from each start in this deck (practice mode, full motion, loopback preview).
    const VARIANTS = [
      { label: "Zen", zen: true, name: "Zen · synthetic-1/sunny-grove-1" },
      { label: "Level 1", edit: true, level: "poem-generator", name: "Level 1 · octo/three-in-a-row",
        rec: "A guided level: one resident and Mona's goal to follow" },
      { label: "Creative", edit: true, flags: ["creative"], name: "Creative · octo-org/hello-city",
        rec: "A bundled sample: 9 open issues, 6 open pull requests, 3 residents" },
      { label: "?config=", config: harbor, name: "?config= · demo/harbor",
        rec: "Synthetic repository JSON from the link: 2 issues, PR #5 with failing CI" },
    ];
    // Zen's story camera, first shot: viewer.director.state().shot.
    const SHOT = ["#5 · Fix the service for notifications", "Program manager · Team 1 is triaging issue #5"];

    const t = town({ title: "Simulated starts", variants: VARIANTS, minimal: true,
      hint: "Zen only watches; the other starts are playable. Play focuses the town; Shift+Esc returns.",
      onVariant: i => chooseStart(i) });

    // ----- Left: the town, with a labelled recorded frame until the live town shows the same start -----
    const nowName = h("b", {}, VARIANTS[0].name);
    const nowState = h("span", { "aria-live": "polite" }, "recorded");
    const recSrc = h("span", { class: "s-pm-src" });
    // A real frame captured from this slide's live Zen town (story camera, first shot), 1092×810.
    const zenImg = h("img", { src: new URL("assets/play-modes-zen.webp", document.baseURI).href, alt: "", width: "1092", height: "810", decoding: "async" });
    const stampTop = h("b", {}), thirdSmall = h("small", {}), thirdLine = h("b", {});
    const third = h("div", { class: "s-pm-third" }, thirdSmall, thirdLine);
    // Slide-owned cue over the frame's own lower third, which is too small to read from the room.
    const cue = h("div", { class: "s-pm-cue" });
    const cueLabel = h("div", { class: "s-pm-cue-label" }, "↓ Team 1 triages issue #5");
    const recorded = h("div", { class: "s-pm-rec", role: "img" }, zenImg, cue, cueLabel, recSrc, third,
      h("div", { class: "s-pm-stamp" }, stampTop, h("span", {}, "No GitHub repository changes")));
    function paintRecorded() {
      const v = VARIANTS[t.index];
      const zen = t.index === 0;
      zenImg.hidden = cue.hidden = cueLabel.hidden = !zen;
      third.hidden = zen;
      recSrc.textContent = zen ? "Recorded Zen frame · synthetic-1/sunny-grove-1" : `Text-only snapshot · ${v.label} start`;
      stampTop.textContent = zen ? "◉ Watch only" : "▶ Playable";
      thirdSmall.textContent = zen ? "" : v.name;
      thirdLine.textContent = zen ? "" : v.rec;
      recorded.setAttribute("aria-label", zen
        ? `Recorded Zen frame from synthetic-1/sunny-grove-1: the story camera's first shot, ${SHOT.join(": ")}. Watch only; no GitHub repository changes.`
        : `Text-only snapshot of the ${v.label} start, ${v.name}: ${v.rec}. Playable; no GitHub repository changes.`);
    }
    // Live: the same direct label, mirroring the story camera's current shot so it stays true as the story moves on.
    const liveCue = h("div", { class: "s-pm-livecue", hidden: "", "aria-hidden": "true" });
    const frame = h("div", { class: "s-pm-frame" }, t.el, recorded, liveCue);
    const left = h("div", { class: "s-pm-left" },
      h("div", { class: "s-pm-now" }, tags("simulated"), nowName, h("span", {}, "·"), nowState), frame);

    // ----- Right: who can change a GitHub repository -----
    const startBtns = VARIANTS.map((v, i) => button(v.label, null, { "aria-pressed": String(i === 0),
      "aria-label": `Load the ${v.label} start in the town`, onclick: () => t.show(i) }));
    const cell = (...kids) => h("div", { class: "s-pm-cell" }, ...kids);
    const mode = (flag, text) => h("div", {}, h("code", {}, flag), h("br"), text);
    const CELLS = {
      deck: cell(h("span", { class: "s-pm-pin" }, "▶ This deck"),
        h("div", { class: "s-pm-starts", role: "group", "aria-label": "Simulated starts" }, ...startBtns)),
      picker: cell(mode("?picker", "public repo")),
      noWrite: cell(h("span", { class: "s-pm-none" }, "— not from a static page")),
      shared: cell(mode("--multiplayer", "shared city"), mode("--room", "phones join"), mode("--hosted", "separate sign-in")),
      read: cell(mode("--city-read", "your repo")),
      write: cell(mode("--city-write", "single player; first ordinary write per tab:"), h("span", { class: "s-pm-gate" }, "“It's for real!”"),
        h("small", { class: "s-pm-sep" }, "Separate path:"), h("div", {}, h("code", {}, "--room"), h("br"), h("code", {}, "--city-tasks"), h("br"), "only the presenter starts a cloud task; it opens no PR. Create draft PR is separate.")),
    };
    const grid = h("div", { class: "s-pm-grid", role: "table", "aria-label": "Where you play, and what happens to GitHub repositories" },
      h("span", {}), h("span", { class: "s-pm-axis" }, "GitHub repositories →"),
      h("span", {}), ...["Unchanged", "Read", "Written, after you confirm"].map(x => h("span", { class: "s-pm-col", role: "columnheader" }, x)),
      h("span", { class: "s-pm-row", role: "rowheader" }, "Browser"), CELLS.deck, CELLS.picker, CELLS.noWrite,
      h("span", { class: "s-pm-row", role: "rowheader" }, "Your server"), CELLS.shared, CELLS.read, CELLS.write);

    const REVEAL = [["deck"], ["shared"], ["picker", "read", "noWrite"], ["write"], []];
    const NOW = [["deck"], ["shared"], ["picker", "read"], ["write"], []];
    const PEAK = 3, RELEASE = 4;
    const DESCRIBE = [
      "Server simulations stay unchanged: --multiplayer shares a simulated city (synthetic by default), --room lets phones join the presenter city and --hosted is a separate signed-in simulation.",
      "Read column: the repository picker reads a public repository anonymously; --city-read follows your repository through the server's gh. A static page cannot write.",
      "Written column: --city-write makes ordinary writes, and the first in each tab asks “It's for real!”. Separately, with --room --city-tasks only the presenter can start a Copilot cloud task, then choose Create draft PR once its branch is ready.",
      "Release: back to Zen. Its story camera replays the opening shot, Team 1 triaging issue #5; select Zen any time to replay it. Nothing here changes GitHub.",
    ];

    // ----- Live state -----
    let on = false, stillMode = false, gen = 0, live = false, lastPoll = -1e9;
    function setLive(x) {
      live = x && !stillMode;
      recorded.hidden = live;
      if (!live) liveCue.hidden = true;
      nowState.textContent = live ? (t.index === 0 ? "live · story camera" : "live") : "recorded";
      if (!live) paintRecorded();
    }
    function restart() {
      gen++;
      setLive(false);
      watch();
    }
    function chooseStart(i) {
      startBtns.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
      nowName.textContent = VARIANTS[i].name;
      restart();
    }
    // Live means the new page's viewer is ready; for Zen, that its story camera has taken a shot.
    function watch() {
      const g = gen;
      if (!on || stillMode) return;
      t.viewer().then(() => { if (g === gen && on && !stillMode && t.index !== 0) { setLive(true); liveCue.hidden = true; } });
    }
    function poll() {
      if (!on || stillMode || t.index !== 0) return;
      let shot = null;
      try { shot = t.win()?.town?.viewer?.director?.state()?.shot ?? null; } catch { shot = null; }
      if (!shot) return;
      if (!live) setLive(true);
      // Mirror the town's own lower third (what the audience sees), falling back to the director's line.
      let shown = "";
      try { const cap = t.win()?.document?.querySelector(".ccity-zen-caption"); shown = cap && !cap.hidden ? cap.querySelector(".ccity-zen-line")?.textContent ?? "" : ""; } catch { shown = ""; }
      const line = String(shown || shot.line || "").split(" · ").pop();
      liveCue.textContent = `↓ Now: ${line}`;
      liveCue.hidden = !line;
    }
    // Toolbar Reset or a start switch swaps the iframe: show the recorded frame until the new town is live again.
    new MutationObserver(records => {
      if (records.some(r => [...r.addedNodes].some(n => n.nodeName === "IFRAME"))) restart();
    }).observe(t.el, { childList: true, subtree: true });

    const stage = h("div", { class: "s-pm-stage" }, left, h("div", { class: "s-pm-right" }, grid));
    let stepNow = 0;
    const steps = stepper(RELEASE, { el: stage, describe: DESCRIBE, onStep: i => {
      // Release goes back to Zen: selecting it reloads the town, so the story camera replays its opening shot.
      if (i === RELEASE && stepNow !== RELEASE && on && !stillMode) t.show(0);
      stepNow = i;
      const shown = REVEAL.slice(0, i + 1).flat();
      stage.classList.toggle("s-pm-peak", i === PEAK);
      stage.classList.toggle("s-pm-release", i === RELEASE);
      stage.classList.toggle("s-pm-past", i > 0);
      for (const [key, el] of Object.entries(CELLS)) {
        el.toggleAttribute("data-on", shown.includes(key));
        el.toggleAttribute("data-now", NOW[i].includes(key));
        el.inert = !shown.includes(key);
      }
    } });

    async function settle() {
      stillMode = true; gen++;
      t.el.hidden = true;
      steps.still();
      live = false; recorded.hidden = false; liveCue.hidden = true; nowState.textContent = "recorded";
      paintRecorded();
      try { await zenImg.decode(); } catch { /* the label still names the recorded frame */ }
    }
    addEventListener("cracktro:slide", e => { if (e.detail.id === "play-modes" && e.detail.exporting) settle(); });
    paintRecorded();

    const sl = slide({
      group: "play",
      kicker: "Ways to play",
      title: "Every town here is simulated; your repositories change only after you opt in",
      lede: "Zen only watches. Reading or changing a GitHub repository requires opting in.",
      layout: "wide",
      towns: [t],
      stage,
      enter: dir => {
        on = true; stillMode = false; lastPoll = -1e9;
        t.el.hidden = false;
        restart();
        steps.enter(dir);
      },
      leave: () => { on = false; gen++; },
      notes: "What: Every start in this deck is a simulation in your browser: Zen, a level, Creative and a ?config= town. Zen only watches while its story camera films the residents.\nWhy: Nothing here changes a GitHub repository. Reading a public repo, following or writing your own, or sharing a city each needs an explicit choice, and real writes need a server and a confirmation.\nWhen: Let Zen run, then step through shared play, Read and Written, which peaks on the “It's for real!” confirmation; Release selects Zen again and replays its opening shot. Next: once agents can act, who decides what they send and merge?",
      extra: {
        stepNav: true,
        steps: steps.steps, onNext: steps.onNext, onPrev: steps.onPrev, describe: steps.describe,
        tick(time) { if (time - lastPoll >= 400) { lastPoll = time; poll(); } },
        still: settle,
        reading: {
          blocks: [
            { type: "text", text: "Every start in this deck is simulated and makes no GitHub repository changes: Zen (watch only), Level 1, Creative and a synthetic ?config= town. On stage, Zen's story camera films the town; every other mode needs an explicit choice." },
            { type: "table", caption: "Ways to play RepoTown", columns: ["Mode", "Players", "GitHub repositories", "Sign-in"], rows: [
              ["Levels, Creative, ?config= (browser)", "One", "Unchanged; synthetic or fictional data", "None"],
              ["Zen ?zen (browser)", "One, watching", "Unchanged; zen towns are never saved", "None"],
              ["Repository picker ?picker (browser)", "One", "Read: anonymous, read-only API for public repositories", "None"],
              ["--city-read (local server)", "One", "Read: follows the repository through the server's gh", "Server's gh account"],
              ["--city-write (local server)", "One", "Written: star, file and edit issues, run workflows, merge PRs, propose workflow edits; the first ordinary write in each tab asks “It's for real!”", "Server's gh account"],
              ["--multiplayer (server)", "Shared, default cap 16 browsers", "Unchanged: one simulated city on the server; a small synthetic town by default, or repository data JSON from --multiplayer-data", "Join link"],
              ["--room (server)", "Presenter plus phones, default cap 500", "Unchanged for phones. Separate write path: with --city-tasks only the presenter may start a Copilot cloud task (no PR yet), then choose Create draft PR once its branch is ready", "Join code; presenter's gh for cloud tasks"],
              ["--hosted (server)", "Allowlisted users; not shared play (no multiplayer or rooms)", "Unchanged: a separate signed-in simulation with no live writes or presenter controls", "GitHub App OAuth and allowlist"],
            ] },
          ],
        },
      },
    });
    sl.el.classList.add("s-play-modes");
    return sl;
  },
});
