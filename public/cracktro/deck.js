// RepoTown: Play GitHub. Shared styles, band themes and the slide kit; each slide lives in deck/<id>.js.
// Every game demonstration is a real RepoTown page in an iframe. Its whole starting scenario is in the
// iframe URL (`../index.html?config=...` or `?level=...`): synthetic data, no sign-in, no GitHub writes.
(() => {
  const GAME = "../index.html";
  const townbyteGrammar = {
    keywords: ["if", "else", "while", "and", "or", "True", "False", "def", "return"],
    commands: ["clear", "rect", "number", "flip"],
    functions: ["held", "pressed"],
    buttons: ["LEFT", "RIGHT", "UP", "DOWN", "A", "B"],
    tokenizer: {
      root: [
        [/#.*/, "comment"],
        [/(0|[1-9][0-9]*)(\.[0-9]*)?([eE][+-]?[0-9]+)?|\.[0-9]+([eE][+-]?[0-9]+)?/, "number"],
        [/(==|!=|<=|>=)/, "operator"],
        [/[=+\-*/%<>]/, "operator"],
        [/[(),:]/, "delimiter"],
        [/[A-Za-z_][A-Za-z0-9_]*/, {
          cases: {
            "@keywords": "keyword",
            "@commands": "function",
            "@functions": "function",
            "@buttons": "constant",
            "@default": "identifier",
          },
        }],
      ],
    },
  };
  CracktroDeck.registerGrammar("townbyte", townbyteGrammar);
  CracktroDeck.registerGrammar("promptbyte", structuredClone(townbyteGrammar));
  const slideCounters = {
    "play-loop": "issues,merged",
    "play-residents": "people,agents",
    "play-oversight": "pulls,blocked",
    "world-industry": "running,failing,agents",
    "world-guide": "",
    "world-work": "",
    "world-airport": "deployments",
    "world-links": "dependencies,releases",
    "world-signals": "blocked,failing",
    "world-people": "people",
    "world-workshop": "",
    "world-portal": "people",
    "dev-planning": "issues,people",
    "dev-coding": "issues,pulls",
    "dev-townbyte": "issues,pulls",
    "auto-economics": "credits,merged",
    "auto-outputs": "agents,pulls",
    "auto-mixed": "people,pulls",
    "eco-aic": "credits",
    "eco-congestion": "agents,queues",
    "eco-debt": "debt,merged",
    "eco-engines": "credits,agents",
    "eco-instruments": "issues,pulls,alerts",
    "eco-quality": "failing,merged",
    "eco-strategies": "credits,merged",
    "eco-value": "credits,value",
    "com-specialization": "people,issues",
    "com-population": "people,merged",
    "com-recipes": "people,pulls",
    "com-review-gates": "pulls,merged",
    "ext-combined": "alerts,scans",
    "ext-map": "deployments,releases",
    "ext-hud": "pulls,failing",
    "ext-manifest": "pulls,blocked",
  };
  const sectionCounters = { dev: "people", auto: "issues,agents", com: "pulls,merged" };
  // Single-subject walkthroughs, not comparisons, map layers or theme demonstrations.
  const spotlightSlides = new Set([
    "play-github", "play-loop", "play-residents", "play-oversight",
    "world-guide", "world-work", "world-people", "world-industry", "world-airport", "world-links", "world-signals", "world-workshop",
    "dev-cast", "dev-assign", "dev-rules", "dev-priorities", "dev-explain", "dev-meetings",
    "auto-outputs", "auto-chains", "auto-mixed", "eco-instruments", "eco-aic", "eco-value",
    "learn-advanced", "ext-inspect", "ext-actions", "ext-manifest",
  ]);
  // Slide controls drive these demos. Keep the town's counters and put secondary actions under More.
  const minimalSlides = new Set([
    "play-github", "play-loop", "play-residents", "play-oversight",
    "world-guide", "world-people", "world-industry", "world-airport",
    "dev-cast", "dev-planning", "dev-coding", "dev-rules", "dev-priorities", "dev-explain",
    "auto-factory", "auto-triggers", "auto-outputs", "auto-chains", "auto-mixed",
    "eco-aic", "eco-value", "eco-congestion",
    "com-population", "com-experiment", "com-budget", "com-study",
  ]);
  const comparisonSlides = new Set(["dev-compare", "auto-economics", "eco-engines", "eco-strategies", "com-ab"]);
  // Keep lesson instructions and primary variant choices in sight.
  const guidedSlides = new Set([
    "title", "play-big", "world-work", "world-workshop", "world-portal",
    "dev-assign", "dev-townbyte", "dev-editing", "dev-meetings", "auto-craft", "eco-quality",
    "com-specialization", "com-formal", "com-stats", "clover-webmcp", "finale",
  ]);
  // A lesson opts into districts and tools, rather than inheriting a full sandbox.
  const fieldGuide = {
    "world-people": ["issues", "pulls", "people", "npcEditor"],
    "world-industry": ["issues", "runs", "agents", "memories", "queues", "people", "editor", "sessions", "economy"],
    "world-airport": ["deployments", "people", "issues"],
    "world-portal": ["issues", "people", "islands"],
    "world-workshop": ["issues", "pulls", "people", "agents", "editor", "npcEditor", "sessions", "economy"],
    "world-signals": ["pulls", "features", "runs", "codeScanning", "dependencies"],
  };
  const switches = ["issues", "pulls", "features", "runs", "agents", "dependencies", "codeScanning", "queues",
    "deployments", "releases", "memories", "people", "editor", "npcEditor", "sessions", "minimap", "islands", "clover", "economy"];
  function fieldConfig(config, enabled) {
    const { game } = config;
    const features = Object.fromEntries(switches.map(key => [key, enabled.includes(key)]));
    return { ...config, game: { ...game, map: { ring: 0, townHall: "village", ...game.map },
      features: { ...features, ...game.features } } };
  }
  // These clocks wait for input at time zero. Finish building entrances without advancing the simulation.
  const pausedStarts = new Set(["dev-assign", "dev-planning", "dev-coding", "dev-compare", "eco-quality", "eco-strategies",
    "com-ab", "com-population", "com-experiment", "com-budget", "com-study", "com-review-gates", "com-specialization", "com-stats"]);
  const cameraSubjects = {
    "play-github": ["branch", "i1", "p1", "dev01", "p2", "r1"],
    "play-residents": ["branch", "dev01", "dev02", "dev03", "s1", "a1", "r1"],
    "world-industry": ["r-ci", "ag-triage", "ag-farm", "lab-1", "memory/default", "q-inbox", "ag-scribe", "ag-release"],
    "world-workshop": ["branch", "playbook:+", "playbook:team.docs", "ag-triage"],
    "auto-chains": ["intake", "repair", "orders", "signs"],
    "auto-factory": ["checks", "review", "search"],
    "auto-mixed": ["patch", "jo", "sam"],
    "auto-outputs": ["repair", "clock"],
    "auto-triggers": ["spot", "watch", "triage"],
    "eco-aic": ["a-triage", "a-fixer", "a-scout", "i1"],
    "eco-value": ["a-label", "a-close", "a-scout", "a-fixer"],
  };
  function fitTown(v, id) {
    if (v.el.classList.contains("ccity-overview")) return;
    // Scripted lessons fit after advancing the clock. Craft needs empty lots in view.
    if (["play-loop", "world-airport", "world-work", "dev-cast", "dev-explain", "auto-craft", "auto-economics"].includes(id)) return;
    const subjects = cameraSubjects[id] ?? [...v.world.plan.lots.keys()];
    const placed = subjects.filter(ref => v.locate(ref));
    if (placed.length && placed.length <= 500) v.fitEntities(placed);
  }

  const css = `
    :root { --rt-fg: #f0f6fc; --rt-muted: #9198a1; --rt-line: #3d444d; --rt-panel: #151b23; --rt-panel-2: #0d1117;
      --rt-green: #3fb950; --rt-blue: #4493f8; --rt-purple: #ab7df8; --rt-orange: #f0883e; --rt-yellow: #d29922; --rt-red: #f85149; }

    /* Keep the navigation grid off the playable sidebar's bottom controls. */
    body:has(.slide.active .rt-town) .cr-dots .cr-drow:not(.on) { display: none; }
    .bh .bh-head { top: 106px; width: 1100px; }
    .bh .bh-head h2 { font-size: 104px; }
    .bh .bh-head .bh-sub { margin-top: 18px; font-size: 32px; }
    /* Keep the study map and heading clear of the topic tiles. */
    .bh .bh-map { top: 40px; right: 96px; gap: 5px; }
    .bh .bh-mrow { gap: 3px; }
    .bh .bh-mrow i { width: 6px; }
    .bh .bh-row.many { bottom: 112px; }
    .bh .bh-row.lots:has(> :nth-child(41)) { grid-template-columns: repeat(9, 1fr); }
    .bh .bh-row.lots:has(> :nth-child(41)) li { height: 116px; padding: 10px 14px; }
    .rt { position: absolute; inset: 0; display: grid; grid-template-rows: auto 1fr; gap: 28px; padding: 64px 88px 96px;
      color: var(--rt-fg); font: 400 30px/1.4 var(--sans); box-sizing: border-box; }
    .rt-head .kicker { color: var(--rt-accent, var(--rt-green)); font: 600 22px/1 var(--mono); letter-spacing: .14em; text-transform: uppercase; }
    .rt-head h2 { margin: 14px 0 0; font: 700 60px/1.08 var(--display, var(--sans)); letter-spacing: -.02em; max-width: 1700px; text-wrap: balance; }
    .rt-head .cr-lede, .rt-head p { margin: 14px 0 0; color: var(--rt-muted); font-size: 28px; max-width: 1650px; }
    .rt-body { display: grid; grid-template-columns: 560px 1fr; gap: 40px; min-height: 0; }
    .rt.rt-wide .rt-body { grid-template-columns: 1fr; }
    .rt.rt-narrow .rt-body { grid-template-columns: 720px 1fr; }
    .rt-side { display: flex; flex-direction: column; gap: 18px; min-height: 0; overflow: hidden; }
    .rt-side > * { flex-shrink: 0; }
    .rt-side p { margin: 0; }
    .rt-side ul, .rt-side ol { margin: 0; padding-left: 1.1em; display: grid; gap: 10px; }
    .rt-side li::marker { color: var(--rt-accent, var(--rt-green)); }
    .rt-side b, .rt-side strong { color: var(--rt-fg); }
    .rt-side .rt-note { color: var(--rt-muted); font-size: 24px; }
    .rt-stage { display: grid; gap: 20px; min-height: 0; min-width: 0; }
    .rt-stage.rt-two { grid-template-columns: 1fr 1fr; }

    /* A live town: toolbar above a framed iframe. */
    .rt-town { display: grid; grid-template-rows: auto 1fr; min-height: 0; min-width: 0; border: 2px solid var(--rt-line);
      border-radius: 18px; background: var(--rt-panel-2); overflow: hidden; }
    .rt-town:focus-within { border-color: var(--rt-accent, var(--rt-green)); }
    .rt-bar { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-bottom: 2px solid var(--rt-line);
      background: var(--rt-panel); font: 500 20px/1.2 var(--sans); min-width: 0; }
    .rt-bar .rt-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--rt-fg); font-weight: 600; }
    .rt-btn { display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border: 2px solid var(--rt-line); border-radius: 10px;
      background: var(--rt-panel-2); color: var(--rt-fg); font: 600 20px/1.1 var(--sans); cursor: pointer; text-decoration: none; white-space: nowrap; }
    .rt-btn:hover { border-color: var(--rt-muted); }
    .rt-btn:focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }
    .rt-btn[aria-pressed="true"] { background: var(--rt-accent, var(--rt-green)); border-color: var(--rt-accent, var(--rt-green)); color: #0d1117; }
    .rt-btn.rt-primary { border-color: var(--rt-accent, var(--rt-green)); }
    .rt-btn svg { width: 20px; height: 20px; fill: currentColor; flex: none; }
    .rt-seg { display: inline-flex; gap: 6px; flex-wrap: wrap; }
    .rt-town-stage { display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 12px; min-width: 0; min-height: 0; }
    .rt-slide-controls .rt-note { display: block; margin-top: 8px; color: var(--rt-muted); font: 500 18px/1.3 var(--sans); }
    .rt-frame { position: relative; min-height: 0; }
    .rt-frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: #0d1117; color-scheme: normal; }
    .rt-idle { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 16px; padding: 32px;
      color: var(--rt-muted); text-align: center; font-size: 24px; }
    .rt-idle[hidden] { display: none; }
    .rt-hint { padding: 6px 12px; color: var(--rt-muted); font: 500 18px/1.3 var(--sans); border-top: 2px solid var(--rt-line); background: var(--rt-panel); }
    .rt-town.rt-has-hint { grid-template-rows: auto 1fr auto; }
    .rt-town.rt-minimal { position: relative; grid-template-rows: 1fr; }
    .rt-town.rt-comparison { position: relative; }
    .rt-comparison > .rt-name { padding: 10px 84px 10px 14px; font: 600 20px/1.3 var(--sans); background: var(--rt-panel); }
    .rt-comparison .rt-tools { top: 4px; }
    .rt-tools { position: absolute; z-index: 1; top: 10px; right: 10px; max-width: calc(100% - 20px); }
    .rt-tools > button { display: flex; margin-left: auto; }
    .rt-tools > button[aria-expanded="false"] ~ * { display: none; }
    .rt-tools .rt-bar { margin-top: 6px; border: 2px solid var(--rt-line); border-radius: 12px 12px 0 0; flex-wrap: wrap; }
    .rt-tools .rt-hint { border: 2px solid var(--rt-line); border-top: 0; border-radius: 0 0 12px 12px; }

    /* Status labels never rely on colour alone: each has an icon and a word. */
    .rt-tag { display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px; border: 2px solid currentColor; border-radius: 999px;
      font: 600 18px/1.2 var(--mono); letter-spacing: .04em; text-transform: uppercase; white-space: nowrap; vertical-align: middle; }
    .rt-tag::before { font: 700 18px/1 var(--mono); }
    .rt-tag.implemented { color: var(--rt-green); } .rt-tag.implemented::before { content: "✓"; }
    .rt-tag.simulated { color: var(--rt-blue); } .rt-tag.simulated::before { content: "≈"; }
    .rt-tag.experimental { color: var(--rt-yellow); } .rt-tag.experimental::before { content: "△"; }
    .rt-tag.proposed { color: var(--rt-purple); } .rt-tag.proposed::before { content: "◇"; }
    .rt-tag.gap { color: var(--rt-orange); } .rt-tag.gap::before { content: "!"; }
    .rt-tag.live { color: var(--rt-red); } .rt-tag.live::before { content: "●"; }
    .rt-tags { display: flex; flex-wrap: wrap; gap: 8px; }

    /* Configuration and code. */
    .rt-code { margin: 0; padding: 16px 18px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel-2);
      color: var(--rt-fg); font: 400 18px/1.45 var(--mono); white-space: pre; overflow: auto; min-height: 0; tab-size: 2; }
    .rt-code .k { color: var(--rt-blue); } .rt-code .s { color: var(--rt-green); } .rt-code .n { color: var(--rt-orange); }
    .rt-code .b { color: var(--rt-purple); } .rt-code .p { color: var(--rt-muted); }
    .rt-code:focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }

    /* Inventories: clickable cards that select the real entity in the live town. */
    .rt-cards { display: grid; grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr)); gap: 12px; align-content: start; min-height: 0; overflow: auto; padding: 2px; }
    .rt-card { display: grid; gap: 4px; padding: 12px 14px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel);
      color: var(--rt-fg); font: 400 20px/1.3 var(--sans); text-align: left; }
    button.rt-card { cursor: pointer; }
    button.rt-card:hover { border-color: var(--rt-muted); }
    button.rt-card:focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }
    button.rt-card[aria-pressed="true"] { border-color: var(--rt-accent, var(--rt-green)); box-shadow: inset 6px 0 0 var(--rt-accent, var(--rt-green)); }
    .rt-card b { font-size: 22px; }
    .rt-card small { color: var(--rt-muted); font-size: 18px; }
    .rt-card .rt-glyph { font: 700 22px/1 var(--mono); color: var(--rt-accent, var(--rt-green)); }
    .rt-cast .rt-cards { padding: 6px; gap: 16px; }
    .rt-cast .rt-card { grid-template-columns: auto 1fr; align-items: center; gap: 4px 24px; padding: 16px 22px; border-radius: 20px; }
    .rt-cast .rt-glyph { grid-row: span 2; }
    .rt-cast img { display: block; width: 150px; height: 150px; border-radius: 50%; object-fit: cover; }
    .rt-cast .rt-card b { align-self: end; font: 700 34px/1.1 var(--display, var(--sans)); }
    .rt-cast .rt-card small { align-self: start; font-size: 24px; color: var(--rt-fg); }
    .rt-cast .rt-card small span { display: block; margin-bottom: 8px; font: 600 19px/1.3 var(--mono); color: var(--rt-muted); }
    .rt-cast .rt-card[aria-pressed="true"] img { outline: 4px solid var(--rt-accent, var(--rt-green)); outline-offset: 4px; }
    @media (prefers-reduced-motion: no-preference) {
      .rt-cast img { transition: transform .2s ease-out; }
      .rt-cast .rt-card[aria-pressed="true"] img { transform: scale(1.05); }
    }

    /* Facts, tables and readouts. */
    .rt-facts { display: grid; grid-template-columns: max-content 1fr; gap: 8px 18px; margin: 0; font-size: 24px; }
    .rt-facts dt { color: var(--rt-muted); font: 600 20px/1.5 var(--mono); }
    .rt-facts dd { margin: 0; }
    .rt-table { width: 100%; border-collapse: collapse; font-size: 21px; }
    .rt-table th, .rt-table td { padding: 8px 10px; border-bottom: 2px solid var(--rt-line); text-align: left; vertical-align: top; }
    .rt-table th { color: var(--rt-muted); font: 600 18px/1.3 var(--mono); text-transform: uppercase; letter-spacing: .04em; }
    .rt-readout { display: grid; grid-template-columns: repeat(var(--cols, 3), minmax(0, 1fr)); gap: 10px; }
    .rt-readout div { padding: 10px 12px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); }
    .rt-readout b { display: block; font: 700 34px/1.1 var(--mono); }
    .rt-readout span { color: var(--rt-muted); font-size: 18px; }
    .rt-controls { display: grid; gap: 12px; }
    .rt-controls label { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; align-items: center; font-size: 21px; }
    .rt-controls input[type=range] { grid-column: 1 / -1; width: 100%; accent-color: var(--rt-accent, var(--rt-green)); height: 28px; }
    .rt-controls output { font: 700 22px/1 var(--mono); color: var(--rt-fg); }
    .rt-controls select { font: 500 20px/1.2 var(--sans); padding: 6px; background: var(--rt-panel-2); color: var(--rt-fg); border: 2px solid var(--rt-line); border-radius: 8px; }
    .rt-controls :focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }
    .rt-chart { width: 100%; height: auto; display: block; }
    .rt-chart text { fill: var(--rt-muted); font: 500 16px var(--sans); }
    .rt-chart .axis { stroke: var(--rt-line); stroke-width: 2; }

    /* Title and finale. */
    .rt-hero { position: absolute; inset: 0; display: grid; grid-template-columns: 760px 1fr; gap: 48px; padding: 88px; box-sizing: border-box; color: var(--rt-fg); }
    .rt-hero h1 { margin: 0; font: 800 120px/1 var(--display, var(--sans)); letter-spacing: -.03em; }
    .rt-hero .rt-sub { margin: 20px 0 0; font-size: 36px; color: var(--rt-muted); }
    .rt-hero .rt-town { height: 100%; }
    .rt-hero-copy { display: flex; flex-direction: column; justify-content: center; gap: 24px; }
    @media (prefers-reduced-motion: reduce) { .rt * { transition: none !important; animation: none !important; } }
  `;

  // GitHub dark canvases with one Primer accent per band.
  const theme = (accent, glow) => ({
    base: [13, 17, 23],
    pal: [glow, "#0d1117", "#161b22", glow],
    grid: [125, 133, 144, 0.025, 0.06],
    accent: [accent, accent, "#f0f6fc", accent],
    cell: 40, ang: 0, prog: [0], glow: 0.55, drift: 0.4,
  });
  const ACCENT = {
    intro: ["#3fb950", "#0f3d1f"], play: ["#3fb950", "#0f3d1f"], world: ["#4493f8", "#0c2d6b"],
    economy: ["#d29922", "#3d2c00"], extend: ["#ab7df8", "#2e1a5c"], developers: ["#f778ba", "#4c1430"],
    communities: ["#39c5cf", "#0b3b40"], automation: ["#f0883e", "#4b2003"], learn: ["#3fb950", "#0f3d1f"],
    clover: ["#56d364", "#12361f"], finale: ["#3fb950", "#0f3d1f"],
  };
  const themes = Object.fromEntries(Object.entries(ACCENT).map(([k, [a, g]]) => [k, theme(a, g)]));

  const BANDS = {
    play: ["A game to play GitHub", "Repositories become towns you can explore, staff and steer", "band-play"],
    world: ["The world of RepoTown", "A field guide to every tile, building and inhabitant", "band-world"],
    economy: ["Metrics, currencies and the economy", "What the town measures, and what your choices cost", "band-economy"],
    extend: ["Extending RepoTown", "Add counters, layers, panels and actions with one JSON manifest", "band-extend"],
    developers: ["Programming the developers", "Playbooks turn residents into programmable teammates", "band-developers"],
    communities: ["Modeling developer communities", "Populations of playbooks, and the patterns they produce", "band-communities"],
    automation: ["Programming automation", "Factories you craft, trigger, chain and pay for", "band-automation"],
    learn: ["Learning to play", "Levels that unlock the town one idea at a time", "band-learn"],
    clover: ["Meet Clover", "The conversational way into your town", "band-clover"],
  };

  const ICON = {
    more: "M1 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0m5.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M12 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0",
    play: "M4 2.5v11l9-5.5z",
    pause: "M4 2.5h3v11H4zm5 0h3v11H9z",
    reset: "M8 2.5a5.5 5.5 0 1 1-5.2 3.7l1.4.5A4 4 0 1 0 8 4v2L4.5 3.2 8 .5z",
    open: "M9 2h5v5h-1.5V4.6L7.6 9.5 6.5 8.4l4.9-4.9H9zM3 4h4v1.5H3.5v7h7V9H12v4.5H2V4z",
    code: "M5.2 4.2 1.4 8l3.8 3.8 1-1L3.5 8l2.7-2.8zm5.6 0-1 1L12.5 8l-2.7 2.8 1 1L14.6 8z",
  };

  const tagText = { implemented: "Implemented", simulated: "Simulated", experimental: "Experimental", proposed: "Proposed",
    gap: "Product gap", live: "Needs live mode" };

  // Highlight a JSON value without markup injection: every token becomes a text node in a span.
  function jsonNodes(h, value) {
    const text = JSON.stringify(value, null, 2), out = [];
    const re = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)|\b(true|false|null)\b|([{}[\],])/gi;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index));
      if (m[1]) out.push(h("span", { class: m[2] ? "k" : "s" }, m[1]), m[2] ?? "");
      else if (m[3]) out.push(h("span", { class: "n" }, m[3]));
      else if (m[4]) out.push(h("span", { class: "b" }, m[4]));
      else out.push(h("span", { class: "p" }, m[5]));
      last = re.lastIndex;
    }
    out.push(text.slice(last));
    return out;
  }

  function kit({ h: element, s, head, current }) {
    // Keep the visible action as its voice-control name, with longer instructions as a description.
    function h(name, attrs, ...children) {
      const node = element(name, attrs, ...children);
      if (name === "button" && attrs?.["aria-label"] && node.textContent.trim() &&
          !attrs["aria-label"].toLowerCase().includes(node.textContent.trim().toLowerCase())) {
        node.setAttribute("aria-description", attrs["aria-label"]);
        node.removeAttribute("aria-label");
      }
      if (name === "pre" && attrs?.["aria-label"]) node.setAttribute("role", "region");
      return node;
    }
    const svg = d => s("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" }, s("path", { d }));
    const button = (label, icon, attrs = {}) => h("button", { type: "button", class: "rt-btn", ...attrs }, icon && svg(ICON[icon]), label);
    const tag = kind => h("span", { class: `rt-tag ${kind}` }, tagText[kind] ?? kind);
    const tags = (...kinds) => h("div", { class: "rt-tags" }, kinds.map(tag));
    const json = (value, attrs = {}) => h("pre", { class: "rt-code", tabindex: "0", ...attrs }, jsonNodes(h, value));
    const code = (text, attrs = {}) => h("pre", { class: "rt-code", tabindex: "0", ...attrs }, text);

    /** The page URL for a scenario. `config` is RepoTown's ?config= object; `level` a tutorial level id; `flags` other params.
     * `zen` watches the town read only while RepoTown's story camera follows each issue to its merge.
     * Towns are read only (?readonly) unless `edit` is set: readers inspect, the slide's script drives the world. */
    function url({ config, level, flags = [], theme, navigationButtons = false, zen = false, edit = false } = {}) {
      const q = ["practice"];
      if (zen) q.push("zen");
      else if (!edit) q.push("readonly");
      const { id } = current();
      q.push(`counters=${slideCounters[id] ?? sectionCounters[id.split("-")[0]] ?? "issues,pulls"}`);
      if (!navigationButtons) q.push("navigationButtons=0");
      if (theme) q.push(`theme=${theme}`);
      for (const f of flags) q.push(f);
      if (level) q.push(`level=${encodeURIComponent(level)}`);
      if (config) {
        const view = { ...config.view };
        delete view.sound;
        if (window.CracktroDeck.reducedMotion() || pausedStarts.has(id)) view.motion = false;
        q.push(`config=${encodeURIComponent(JSON.stringify(config.world ? config : { ...config, view }))}`);
      }
      return `${GAME}${q.length ? "?" + q.join("&") : ""}`;
    }

    /** Like url(), but switches large scenarios to RepoTown's compressed ?configz= so they fit in a link. */
    async function link(variant) {
      const plain = url(variant);
      if (plain.length < 4000 || !variant.config) return plain;
      const [head] = plain.split(/[?&]config=/);
      const json = decodeURIComponent(plain.slice(head.length).replace(/^[?&]config=/, ""));
      const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"));
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const z = btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
      return `${head}${head.includes("?") ? "&" : "?"}configz=${z}`;
    }

    /**
     * A real, lazily loaded RepoTown in an iframe.
     * opts: { title, config | level | flags, zen, edit, variants: [{ label, config|level|flags, zen, edit }], minimal, slideControls, hint, delay, onPlay(playing) }
     * Set `edit: true` only when the reader or the slide must use the town's own controls to file, edit, craft, run or assign.
     * Returns { el, enter, leave, reset, resetButton, show(i), viewer(): Promise<viewer>, run(fn), win() }.
     */
    function town(opts) {
      const variants = opts.variants ?? [opts];
      const previewRuns = new WeakMap();
      let index = opts.initial ?? 0, frame = null, controller = null, timer = 0, active = false, waiters = [];
      let generation = 0;
      let toggle, quiet;
      function closeTools() {
        if (toggle) { toggle.setAttribute("aria-expanded", "false"); toggle.focus({ preventScroll: true }); }
      }
      const name = h("span", { class: "rt-name" }, opts.title);
      const idle = h("div", { class: "rt-idle" }, h("span", {}, "This town starts when its slide is shown."),
        button("Load town", "play", { onclick: () => load() }));
      const box = h("div", { class: "rt-frame" }, idle);
      // opts.onPlay(playing) turns Play into a Play/Pause toggle for towns on a paused (?cityTime) clock.
      let playing = false;
      const play = opts.onPlay
        ? button("Play", "play", { class: "rt-btn rt-primary", "aria-pressed": "false", "aria-label": `Play: run the clock of ${opts.title}`,
          title: "Run or pause the town clock", onclick: () => { closeTools(); setPlaying(!playing); } })
        : button("Play", "play", { class: "rt-btn rt-primary", "aria-label": `Play: move keyboard focus into ${opts.title}`,
          title: "Focus the town (Shift+Esc returns here)", onclick: () => { closeTools(); focusTown(); } });
      function setPlaying(on) {
        if (!opts.onPlay || playing === on) return;
        playing = on;
        play.replaceChildren(svg(ICON[on ? "pause" : "play"]), on ? "Pause" : "Play");
        play.setAttribute("aria-pressed", String(on));
        play.setAttribute("aria-label", `${on ? "Pause" : "Play"}: ${on ? "stop" : "run"} the clock of ${opts.title}`);
        opts.onPlay(on);
      }
      const reset = button("Reset", "reset", { "aria-label": `Reset ${opts.title} to its starting configuration`, onclick: () => toggle ? show(index) : load() });
      const open = h("a", { class: "rt-btn", target: "_blank", rel: "noopener", "aria-label": `Open ${opts.title} in a new tab` }, svg(ICON.open), "Open");
      const seg = variants.length > 1 ? h("div", { class: "rt-seg", role: "group", "aria-label": `${opts.title} variants` },
        variants.map((v, i) => button(v.label, null, { "aria-pressed": String(i === index), onclick: () => show(i) }))) : null;
      const controls = opts.slideControls && seg ? h("div", { class: "rt-slide-controls" },
        seg, h("small", { class: "rt-note" }, opts.hint ?? "Click or Tab into the town. Shift+Esc returns to the selected map.")) : null;
      const bar = controls ? null : h("div", { class: "rt-bar" }, name, seg, play, reset, open);
      const hint = controls ? null : h("div", { class: "rt-hint" }, opts.hint ?? "Play focuses the town. Shift+Esc or Tab returns to the slides.");
      const el = h("div", { class: `rt-town ${controls ? "rt-minimal" : "rt-has-hint"}`, ...(opts.style && { style: opts.style }) }, bar, box, hint);
      // current() is only available after Cracktro has built the slides.
      function configureHud(id) {
        const comparison = opts.minimal == null && comparisonSlides.has(id);
        const minimal = opts.minimal ?? (minimalSlides.has(id) || comparison);
        quiet = minimal || (opts.minimal == null && guidedSlides.has(id));
        if (controls || !minimal || toggle) return;
        toggle = button("", "more", { "aria-label": `Town controls for ${opts.title}`, title: "Town controls",
          "aria-expanded": "false", onclick: () => toggle.setAttribute("aria-expanded", String(toggle.getAttribute("aria-expanded") !== "true")) });
        if (comparison) el.prepend(name);
        else name.remove();
        el.classList.replace("rt-has-hint", comparison ? "rt-comparison" : "rt-minimal");
        el.prepend(h("div", { class: "rt-tools" }, toggle, bar, hint));
      }

      function scenario() {
        const v = variants[index];
        const enabled = v.districts ?? fieldGuide[current().id];
        const config = enabled && !v.config.world ? fieldConfig(v.config, enabled) : v.config;
        return { ...v, edit: v.edit ?? opts.edit, config, flags: quiet ? [...(v.flags ?? []), "minimal"] : v.flags };
      }
      const visible = () => !document.body.classList.contains("cracktro-reading");
      function focusTown() {
        if (!frame) return load(true);
        box.inert = false;
        box.querySelector(".cr-interactive-frame-activate").click();
        const doc = frame.contentDocument;
        const game = doc?.querySelector("dialog[open] .ccity-byte:not([hidden])");
        // A loading Simulator moves focus from its tab to the screen when the worker is ready.
        const target = game ? game.querySelector("canvas:not([hidden])") ?? doc.querySelector(`[aria-controls="${game.id}"]`)
          : doc?.querySelector(".ccity-gl");
        target?.focus({ preventScroll: true });
      }
      function startPreview() {
        if (!visible()) return;
        if (!controller && !timer) load();
        else if (frame && !box.inert) {
          if (controls) enableFrame(frame);
          flushWaiters();
        }
      }
      function enableFrame(f) {
        f.inert = false;
        f.tabIndex = 0;
      }
      function flushWaiters() {
        const viewer = frame?.contentWindow?.town?.viewer;
        if (!viewer || !visible()) return;
        for (const resolve of waiters.splice(0)) resolve(viewer);
      }
      function unload() {
        setPlaying(false);
        generation++;
        clearTimeout(timer); timer = 0;
        // A town replaced before its first page loads has nothing to dispose; detached, leave() skips the blank page.
        if (frame?.contentWindow?.location.href === "about:blank") frame.remove();
        controller?.leave();
        controller = frame = null;
        box.inert = false;
        idle.hidden = false;
      }
      async function load(focus = false) {
        if (!active) return;
        unload();
        const token = generation;
        const variant = scenario();
        open.href = url(variant);
        const href = await link(variant);
        if (generation !== token || !visible()) return;
        open.href = href;
        controller = window.CracktroDeck.interactiveFrame(box, { src: href, title: `${opts.title}: interactive RepoTown`, label: "Play" });
        controller.enter();
        const activate = box.querySelector(".cr-interactive-frame-activate");
        const f = frame = box.querySelector("iframe");
        // Return focus to a stable control on the slide.
        activate.classList.add("cr-live");
        activate.tabIndex = -1;
        activate.addEventListener("focus", () => {
          if (controls) {
            enableFrame(f);
            seg.children[index].focus({ preventScroll: true });
          } else (toggle || play).focus({ preventScroll: true });
        });
        idle.hidden = true;
        f.dataset.repotownSilent = "";
        f.allow = "fullscreen";
        f.referrerPolicy = "no-referrer";
        f.style.removeProperty("width");
        f.style.removeProperty("height");
        // Start the live preview for slide controls without letting child autofocus take the keyboard.
        box.inert = !focus;
        f.addEventListener("load", () => {
          const w = f.contentWindow;
          if (frame !== f || !w || w.location.href === "about:blank") return;
          w.addEventListener("click", sound.unlock, true);
          w.addEventListener("keydown", sound.unlock, true);
          const settle = () => {
            if (frame !== f || w.document.querySelector("#startup-error:not([hidden])")) return;
            const v = w.town?.viewer;
            if (!v) { timer = setTimeout(settle, 120); return; }
            Promise.resolve(v.ui?.ready).then(() => {
              if (frame !== f) return;
              const id = current().id;
              // Zen's story camera frames the town itself.
              if (variant.zen) {
                box.inert = false;
                flushWaiters();
                return;
              }
              if (spotlightSlides.has(id)) v.setSpotlight(true, !window.CracktroDeck.reducedMotion());
              if ((quiet || id === "world-signals" || id === "world-links" && index === 0)
                && visible() && v.el.clientWidth > 1 && v.el.clientHeight > 1) fitTown(v, id);
              box.inert = false;
              flushWaiters();
            });
          };
          settle();
        });
        activate.click();
      }
      function show(i) {
        closeTools();
        index = i;
        if (seg) for (const [j, b] of [...seg.children].entries()) b.setAttribute("aria-pressed", String(i === j));
        opts.onVariant?.(i);
        if (active) load();
      }
      return {
        el, controls, resetButton: reset, variants: seg ? [...seg.children] : [], initial: opts.initial ?? 0,
        get index() { return index; },
        enter() {
          if (active) return;
          active = true;
          configureHud(current().id);
          open.href = url(scenario());
          window.addEventListener("cracktro:stage-visibility", startPreview);
          timer = setTimeout(() => { timer = 0; startPreview(); }, opts.delay ?? 350);
        },
        leave() {
          active = false;
          toggle?.setAttribute("aria-expanded", "false");
          window.removeEventListener("cracktro:stage-visibility", startPreview);
          waiters = [];
          unload();
        },
        reset: () => load(), show,
        win: () => frame?.contentWindow ?? null,
        /** Resolves with the live viewer once the town is mounted (waits for the slide to load it). */
        viewer() {
          const v = frame?.contentWindow?.town?.viewer;
          return v && !box.inert && !waiters.length ? Promise.resolve(v.ui?.ready).then(() => v) : new Promise(r => waiters.push(r));
        },
        /** Runs fn(viewer, window) on the live town, e.g. to select an entity from a slide control.
         * Focus that started in the deck stays there, so a town dialog cannot take the deck's keys. */
        async run(fn) {
          const v = await this.viewer(), w = this.win();
          if (!visible() || w?.town?.viewer !== v) return;
          const before = document.activeElement, target = frame;
          let guard;
          if (before !== target) {
            guard = previewRuns.get(target);
            if (!guard) {
              // Modal dialogs escape ancestor inertness, so guard them explicitly too.
              const elements = [w.document.documentElement, ...w.document.querySelectorAll("dialog")];
              guard = { count: 0, elements: elements.map(el => [el, el.inert]) };
              previewRuns.set(target, guard);
              for (const el of elements) el.inert = true;
            }
            guard.count++;
          }
          try { return await fn(v, w); } finally {
            if (guard && --guard.count === 0) {
              for (const [el, inert] of guard.elements) el.inert = inert;
              previewRuns.delete(target);
            }
            if (frame && document.activeElement === frame && before !== frame) {
              if (before === document.body) frame.blur();
              else before?.focus({ preventScroll: true });
            }
          }
        },
        setVariant(config) { variants[index] = { ...variants[index], ...config }; if (active) load(); },
      };
    }

    // Only state selectors participate. Never replay arbitrary actions (run, apply, toggle).
    function townSteps(el, opts) {
      const town = opts.towns?.[0];
      if (!town || opts.extra?.onNext) return null;
      const select = opts.stateSelect;
      if (select) {
        const show = i => {
          if (i < 0 || i >= select.options.length || select.disabled) return false;
          if (select.selectedIndex !== i) {
            select.selectedIndex = i;
            select.dispatchEvent(new Event("change", { bubbles: true }));
          }
          return true;
        };
        return {
          enter: dir => show(dir < 0 ? select.options.length - 1 : 0),
          stepNav: true, steps: () => select.disabled || !select.options.length ? [0, 0] : [select.selectedIndex, select.options.length - 1],
          onNext: () => show(select.selectedIndex + 1),
          onPrev: () => show(select.selectedIndex - 1),
          describe: i => select.options[i].textContent,
        };
      }
      const cards = [...el.querySelectorAll("button.rt-card, button[data-town-card]")];
      const groups = [...new Set(cards.map(b => b.parentElement))];
      const variants = town.variants;
      const initial = variants[town.initial];
      const tabs = opts.stateTabs ?? [];
      const panels = opts.statePanels ?? [];
      const alternatives = variants.filter(b => b !== initial && !tabs.includes(b));
      const examples = [...el.querySelectorAll("button[data-town-step]")];
      if (!cards.length && !alternatives.length && !tabs.length && !opts.stateButtons && !examples.length) return null;
      function sequence(buttons) {
        const sections = tabs.length ? tabs.flatMap((tab, i) => [
          ...(i ? [tab] : []), ...buttons.filter(b => panels[i]?.contains(b)),
        ]) : buttons;
        return [...cards, ...(opts.afterCards ?? []), ...sections, ...alternatives];
      }
      // The runtime polls progress every frame. Only rebuild sequences with live controls.
      const fixed = sequence(examples);
      const stops = opts.stateButtons
        ? () => sequence([...opts.stateButtons()].filter(b => !b.disabled && b.ariaDisabled !== "true"))
        : () => fixed;
      let step = 0;
      function progress() {
        const total = stops().length;
        return [Math.min(step, total), total];
      }
      function mark(n) {
        step = n;
        for (const [i, b] of cards.entries()) b.setAttribute("aria-pressed", String(i + 1 === n));
      }
      // Capture so the step is marked before the card's own handler checks aria-pressed: a real click
      // runs microtasks between listeners, unlike b.click() from the keyboard path. A pointer click
      // leaves no focus behind, so Space and Enter keep stepping the deck instead of re-clicking it.
      el.addEventListener("click", event => {
        const b = event.target.closest("button");
        if (!b) return;
        if (b === initial || b === tabs[0]) mark(0);
        else {
          const i = stops().indexOf(b);
          if (i < 0) return;
          mark(i + 1);
        }
        if (event.detail) b.blur();
      }, true);
      opts.overviewButton?.addEventListener("click", () => show(0));
      function show(n, entering = false) {
        const buttons = stops();
        if (n < 0 || n > buttons.length) return false;
        const b = buttons[n - 1];
        const ownsVariant = opts.cardPanel || tabs.includes(initial);
        if (!ownsVariant && !alternatives.includes(b) && town.index !== town.initial) town.show(town.initial);
        if (n === 0) {
          opts.cardOverview?.();
          if (tabs.length && (!entering || tabs[0].getAttribute("aria-pressed") !== "true")) tabs[0].click();
          mark(0);
          if (!entering && opts.restoreOverview) opts.restoreOverview();
          else if (!entering && cards.length) town.run((v, w) => {
            if (step !== 0) return;
            opts.clearCard?.(v, w);
            v.select(null);
            v.fit();
          });
        } else {
          if (n <= cards.length) opts.cardPanel?.(groups.indexOf(b.parentElement));
          const panel = panels.findIndex(p => p.contains(b));
          if (panel >= 0 && panels[panel].hidden) tabs[panel].click();
          b.click();
        }
        return true;
      }
      return {
        enter: dir => show(dir < 0 ? stops().length : 0, true),
        stepNav: true,
        steps: progress,
        onNext: () => show(progress()[0] + 1),
        onPrev: () => show(progress()[0] - 1),
        describe(n) {
          const b = stops()[n - 1];
          if (!b) return tabs[0]?.textContent || initial?.textContent || "Town overview.";
          const name = b.querySelector("b")?.textContent;
          return name ? `${name}: ${b.querySelector("small")?.textContent ?? ""}` : b.getAttribute("aria-label") || b.textContent;
        },
      };
    }

    /**
     * A standard slide: kicker, takeaway title, lede, a side column and a stage of live towns.
     * opts: { group, kicker, title, lede, side: [...], towns: [town], stage: el (instead of towns), layout: "wide"|"narrow",
     *         notes, enter(dir), leave(dir), onKey, extra }
     */
    function slide(opts) {
      const towns = opts.towns ?? [];
      const stage = opts.stage ?? h("div", { class: `rt-stage${towns.length === 2 ? " rt-two" : ""}` },
        towns.map(t => t.controls ? h("div", { class: "rt-town-stage" }, t.controls, t.el) : t.el));
      const el = h("section", { class: `slide rt${opts.layout ? " rt-" + opts.layout : ""}` },
        head(opts.kicker, opts.title, opts.lede),
        h("div", { class: "rt-body" }, opts.side ? h("div", { class: "rt-side" }, opts.side) : null, stage));
      const steps = townSteps(el, opts);
      const metadata = { group: opts.group, notes: opts.notes, reading: opts.reading, experimental: opts.experimental };
      return {
        ...metadata,
        el,
        ...steps,
        enter(dir) { for (const t of towns) t.enter(); opts.enter?.(dir); steps?.enter(dir); },
        leave(dir) { for (const t of towns) t.leave(); opts.leave?.(dir); },
        ...(opts.extra ?? {}),
      };
    }

    /** Independent CI example for capacity studies. Only the study workers supply the results. */
    function runnerTown({ name, seed, pull, title, workflow, jobs, slots, hint }) {
      const status = h("span", { role: "status" });
      const t = town({
        title: `Live town · separate example · ${slots} runner${slots === 1 ? "" : "s"}`,
        edit: true, flags: ["cityTime"], hint: status,
        config: {
          data: {
            name, host: false,
            pulls: [{ id: pull, number: 1, title, checks: "success" }],
            runs: [{ id: "ci", name: workflow, for: pull, status: "success", workflow: {
              on: ["pull_request", "workflow_dispatch"], jobs: jobs.map(id => ({ id, steps: [id] })),
            } }],
          },
          game: { game: "town", seed, simulation: { runnerSlots: slots, meetings: [] } },
          view: { motion: false, select: "ci" },
        },
      });
      const dispatch = button("Dispatch CI", null, { onclick: () => t.run(({ world }, w) => {
        if (world.runStatus("ci")?.dispatchable) world.dispatchRun("ci");
        w.RepoTown.advanceTime("town", { game: 1.5 });
        const run = world.runStatus("ci");
        dispatch.textContent = run?.running || run?.queued ? "Step jobs" : "Dispatch CI";
        status.textContent = run?.jobs.map(job => `${job.id}: ${job.state}`).join(" · ") || `Reset the town to restore ${workflow}.`;
      }) });
      function resetTown() {
        dispatch.textContent = "Dispatch CI";
        status.textContent = `${hint} Play enters the town. Shift+Esc returns.`;
      }
      t.resetButton.before(dispatch);
      t.resetButton.addEventListener("click", resetTown);
      return { t, resetTown };
    }

    /** Clickable inventory cards; each item { name, glyph, text, id } selects id in the live town. */
    function inventory(t, items, { cols = 2, action = (v, id) => { v.select(id); v.focus(id); } } = {}) {
      const cards = items.map(item => {
        const body = [h("span", { class: "rt-glyph", "aria-hidden": "true" }, item.glyph ?? "■"), h("b", {}, item.name),
          item.text && h("small", {}, item.text)];
        if (!item.id) return h("div", { class: "rt-card" }, body);
        const b = h("button", { type: "button", class: "rt-card", "aria-pressed": "false",
          "aria-label": `${item.name}: show it in the town`, onclick: () => t.run(v => {
            // A later step may have switched town variants while the iframe was loading.
            if (b.getAttribute("aria-pressed") === "true") return action(v, item.id, item);
          }) }, body);
        return b;
      });
      return h("div", { class: "rt-cards", style: `--cols:${cols}` }, cards);
    }

    function cast({ title, lede, name, members, issues, pulls, notes }) {
      // A field guide, not a simulation of the playbooks. Clover lives in chat, not on a lot.
      const people = members.filter(m => m.visit).map(({ id, name, visit }) =>
        ({ id, label: name, avatar: id, script: "idle", visits: [visit] }));
      const t = town({
        title: name, minimal: true,
        districts: ["people", "issues", "pulls", ...(members.some(m => m.id === "clover") ? ["clover"] : [])],
        config: { data: { name, issues, pulls, people }, game: { game: "town", seed: name } },
      });
      function chat(v, open) {
        const form = v.el.querySelector(".clover-console form");
        if (form?.hidden === open) v.el.querySelector(".clover-toggle").click();
      }
      const cards = inventory(t, members.map(({ id, name, role, text }) => ({
        id, name, text: [h("span", {}, role), " ", text],
        glyph: h("img", { src: `../engine/assets/avatars/${id}.jpg`, alt: "" }),
      })), { cols: 1, action(v, id) {
        const assistant = id === "clover";
        chat(v, assistant);
        v.select(assistant ? null : id);
        if (assistant) v.fit();
        else v.focus(id);
      } });
      const result = slide({
        group: "world", layout: "narrow", kicker: "The world of RepoTown · Meet the cast", title, lede,
        side: [tags("simulated"), cards], towns: [t], clearCard: v => chat(v, false), notes,
      });
      result.el.classList.add("rt-cast");
      return result;
    }

    const facts = pairs => h("dl", { class: "rt-facts" }, pairs.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
    const table = (heads, rows) => h("table", { class: "rt-table" },
      h("thead", {}, h("tr", {}, heads.map(x => h("th", { scope: "col" }, x)))),
      h("tbody", {}, rows.map(r => h("tr", {}, r.map((c, i) => i ? h("td", {}, c) : h("th", { scope: "row" }, c))))));

    // Synthetic data builders. Ids are stable so a scenario reproduces exactly from its URL.
    const AVATARS = ["mona", "ducky"];
    const data = {
      issues: (n, f = () => ({})) => Array.from({ length: n }, (_, i) => ({ id: `i${i + 1}`, number: i + 1, title: `Issue ${i + 1}`, ...f(i) })),
      pulls: (n, f = () => ({})) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, number: 100 + i + 1, title: `Pull request ${i + 1}`, ...f(i) })),
      people: (n, f = () => ({})) => Array.from({ length: n }, (_, i) => ({ id: `dev${String(i + 1).padStart(2, "0")}`, avatar: AVATARS[i % 2], ...f(i) })),
    };

    return { h, tag, tags, json, code, url, link, town, runnerTown, slide, inventory, cast, facts, table, button, data, GAME };
  }

  // Cracktro owns mute and the gesture-unlocked context. Keep one RepoTown
  // score outside the per-slide buses that Cracktro cuts on navigation.
  const sound = window.CracktroDeck.synth({
    muted: true,
    soundtrack: false,
    ui: false,
    extend(kit) {
      let player, loading;
      function unlock() {
        if (kit.muted || (!kit.ac && !navigator.userActivation.isActive) || !kit.init()) return;
        if (player) return player.active();
        loading ??= import("../engine/modules/sound.js").then(({ createSound }) => {
          player = createSound(true, { audio: () => kit.ac, storage: null, muted: false, volume: { effects: 0 } });
          player.active(!kit.muted);
        });
      }
      // Saved and shared sound-on choices still need a real gesture.
      for (const type of ["keydown", "click"]) window.addEventListener(type, unlock, true);
      window.addEventListener("cracktro:sound", () => {
        if (kit.muted) player?.active(false);
        else unlock();
      });
      return { unlock, slide() {}, step() {}, techno() {} };
    },
  });

  window.CracktroDeck.load({
    content: () => window.CracktroCaptions,
    parse(captions, { modules }) {
      if (!captions?.reading) throw new Error("Missing generated Cracktro metadata in captions.js.");
      const order = Object.keys(captions.reading).filter(id => !id.startsWith("band-"));
      const undocumented = modules.filter(id => !Object.hasOwn(captions.reading, id));
      if (undocumented.length) throw new Error(`Missing generated metadata for slides: ${undocumented.join(", ")}.`);
      const unloaded = order.filter(id => !modules.includes(id));
      if (unloaded.length) throw new Error(`Missing slide scripts for: ${unloaded.join(", ")}.`);
      // Organize slides writes the script order before captions.js is regenerated.
      if (document.querySelector('meta[name="cracktro-slide-placement"]')) return { captions };
      return { order, captions };
    },
    sound,
    scheme: "dark",
    width: 1920,
    height: 1080,
    css,
    themes,
    bands: BANDS,
    last: "finale",
    kit,
    type: {
      sans: '"Mona Sans", -apple-system, "Segoe UI", sans-serif',
      mono: '"Monaspace Neon", ui-monospace, Menlo, monospace',
      faces: [
        { family: "Mona Sans", src: 'url("fonts/MonaSansVF.woff2") format("woff2")', weight: "200 900", stretch: "100% 125%", display: "block" },
        { family: "Monaspace Neon", src: 'url("fonts/MonaspaceNeonVF.woff") format("woff")', weight: "200 800", display: "block" },
      ],
    },
    voice: window.CracktroVoice,
  }).catch(error => console.error("Could not start the RepoTown deck.", error));
})();
