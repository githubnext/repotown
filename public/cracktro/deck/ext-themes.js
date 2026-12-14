window.CracktroDeck.slide({
  id: "ext-themes",
  css: `
    .rt.rt-narrow.s-ext-themes .rt-body { grid-template-columns: 720px 1fr; }
    .s-ext-themes .rt-side { gap: 10px; min-height: 0; }
    .s-ext-themes [hidden] { display: none !important; }
    .s-ext-themes .s-et-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-ext-themes .s-et-row .rt-btn { padding: 5px 10px; }
    .s-ext-themes .s-et-tabs .rt-btn { font: 600 18px/1.2 var(--mono); }
    .s-ext-themes .s-et-pane { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; min-height: 0; min-width: 0; }
    .s-ext-themes .s-et-note { margin: 0; color: var(--rt-muted); font: 400 19px/1.38 var(--sans); }
    .s-ext-themes .s-et-note b, .s-ext-themes .s-et-note code { color: var(--rt-fg); }
    .s-ext-themes code { font: 500 18px/1.3 var(--mono); }
    .s-ext-themes pre.rt-code { margin: 0; font-size: 18px; line-height: 1.25; max-height: 200px; overflow: auto; }
    .s-ext-themes .s-et-lbl { font: 600 18px/1.2 var(--sans); color: var(--rt-muted); margin-right: 2px; }
    .s-ext-themes .s-et-out { margin: 0; min-height: 2.8em; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.05); border-left: 4px solid #9198a1; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); overflow-wrap: anywhere; white-space: pre-line; }
    .s-ext-themes .s-et-out.ok { border-left-color: #3fb950; }
    .s-ext-themes .s-et-out.bad { border-left-color: #f85149; }
    .s-ext-themes .s-et-tones { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 14px; margin: 0; padding: 6px 10px; border-radius: 8px; border: 1px solid #3d444d; list-style: none; }
    .s-ext-themes .s-et-tones li { display: grid; grid-template-columns: 20px 4.4em 1fr auto; gap: 6px; align-items: center; font: 500 18px/1.2 var(--mono); }
    .s-ext-themes .s-et-tones i { width: 20px; height: 20px; border-radius: 50%; box-shadow: 0 0 0 2px #010409; }
    .s-ext-themes .s-et-tones b { color: inherit; }
    .s-ext-themes .s-et-tones span { font: 400 18px/1.25 var(--sans); opacity: .85; }
    .s-ext-themes .s-et-pick { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; font: 500 18px/1.2 var(--sans); color: var(--rt-fg); }
    .s-ext-themes .s-et-pick label { display: flex; gap: 6px; align-items: center; }
    .s-ext-themes .s-et-pick input[type=color] { width: 44px; height: 32px; padding: 0; border: 1px solid #9198a1; border-radius: 6px; background: none; }
    .s-ext-themes .s-et-badge { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; }
    .s-ext-themes .s-et-ratio { font: 600 18px/1.2 var(--mono); }
  `,
  build: (k) => {
    const { h, s, town, slide, tag, tags, button, json } = k;
    const clone = x => JSON.parse(JSON.stringify(x));

    // ---------- Synthetic world, identical in every variant ----------
    const data = {
      name: "demo/lantern-lane",
      branch: { name: "main", status: "success" },
      issues: [
        { id: "i1", number: 1, title: "Map pins overlap at high zoom", state: "open", labels: ["bug"] },
        { id: "i2", number: 2, title: "Translate the onboarding tour", state: "open", labels: ["i18n"] },
        { id: "i3", number: 3, title: "High-contrast focus ring", state: "open", labels: ["accessibility"] },
        { id: "i4", number: 4, title: "Old README badge", state: "closed", labels: ["docs"] },
      ],
      pulls: [
        { id: "p5", number: 5, title: "Cluster nearby pins", state: "open", closes: "i1", checks: "failure", review: "pending", health: 44, author: "copilot",
          debtPlan: { domain: "ui", regions: ["map-pins"], changes: [18], charges: [0], extra: 0, minutes: 60 } },
        { id: "p6", number: 6, title: "Spanish onboarding strings", state: "open", closes: "i2", checks: "success", review: "approved", health: 91, author: "mona",
          debtPlan: { domain: "ui", regions: ["onboarding"], changes: [-12], charges: [0], extra: 0, minutes: 45 } },
        { id: "p7", number: 7, title: "Focus ring tokens", state: "draft", closes: "i3", checks: "running", review: "pending", health: 72, author: "claude",
          debtPlan: { domain: "a11y", regions: ["focus"], changes: [4], charges: [0], extra: 0, minutes: 30 } },
        { id: "p8", number: 8, title: "Lazy-load map tiles", state: "open", checks: "success", review: "changes", health: 63, author: "codex",
          debtPlan: { domain: "api", regions: ["tiles"], changes: [-24], charges: [0], extra: 0, minutes: 90 } },
        { id: "p9", number: 9, title: "Theme switcher", state: "merged", checks: "success", review: "approved", health: 86, author: "mona" },
      ],
      runs: [{ id: "r1", number: 41, name: "CI", status: "failure", for: "p5" }, { id: "r2", number: 42, name: "CI", status: "success", for: "p6" }],
      agents: [{ id: "a1", number: 3, name: "Locale checker", engine: "copilot", status: "running", for: "i2" }],
      dependencies: [{ id: "d1", name: "demo/tile-kit", version: "1.4.0", latest: "2.0.0", state: "outdated" },
        { id: "d2", name: "demo/i18n-core", version: "5.2.0", latest: "5.2.0", state: "healthy" }],
      people: [
        { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
        { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
      ],
    };

    // ---------- One manifest per tab ----------
    const LANTERN = "M12 2l4 5H8zM6 8h12v11a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3zm4 3v7h4v-7z";
    const MANIFESTS = {
      themes: { version: 1, id: "demo.tone-words", contributes: [
        { id: "checks", point: "alerts", widget: {
          type: "badge", tone: "fail", picker: "checksFailing", visible: { pickerCount: "checksFailing", above: 0 },
          value: "Failing checks on an open PR: fix before merging" } },
        { id: "stale", point: "hud.widgets", widget: {
          type: "counter", icon: "package", tone: "warn", label: "outdated dependencies", value: { field: "outdated" } } },
      ] },
      lots: { version: 1, id: "demo.district-terrain", contributes: [
        { id: "issues", point: "lots", lot: { district: "issue", tone: "info", pattern: "grid", scenes: ["trees"] } },
        { id: "pulls", point: "lots", lot: { district: "pull", tone: "done", pattern: "stripes", scenes: ["garden", "lawn"] } },
        { id: "runs", point: "lots", lot: { district: "run", tone: "warn", pattern: "circuit", scenes: ["parking"] } },
        { id: "open", point: "lots", lot: { district: "open", pattern: "boardwalk", scenes: ["meadow"] } },
      ] },
      brands: { version: 1, id: "demo.lantern-mark", contributes: [
        { id: "demo-lantern", point: "brands", brand: { paths: [LANTERN], fg: "#ffffff", bg: "#0969da" } },
        { id: "lantern-count", point: "hud.widgets", widget: {
          type: "counter", icon: "demo-lantern", tone: "info", label: "issues awaiting a reply", value: { field: "openIssues" } } },
        { id: "lantern-key", point: "legend.items", item: {
          markers: [{ icon: "demo-lantern", tone: "info" }], value: "Lantern: our team's mark for issues awaiting a first reply" } },
      ] },
      locales: { version: 1, id: "demo.spanish", contributes: [
        { id: "es", point: "ui.locales", view: { locale: "es", messages: {
          "counter.issues.label": "issues abiertas",
          "counter.pulls.label.then": "PR ({drafts} en borrador)",
          "counter.pulls.label.else": "PR",
          "counter.merged.label": "fusionadas",
          "counter.blocked.label": "PR bloqueadas",
          "counter.agents.label": "agentes activos",
          "counter.people.label": "personas",
          "counter.debt.label": "deuda simulada (min)",
          "counter.running.label": "builds en curso",
          "counter.failing.label.then": "! con fallos",
          "counter.failing.label.else": "con fallos",
          "counter.dependencies.label.then": "dependencias ({outdated} desactualizadas)",
          "counter.dependencies.label.else": "dependencias",
          "legend.label": "Leyenda",
          "minimap.label": "Mapa",
          "camera.fit": "Encuadrar la ciudad",
          "settings.general": "Preferencias",
          "settings.language.label": "Idioma",
          "settings.title": "Ajustes",
        } } },
      ] },
      palettes: { version: 1, id: "demo.debt-change", contributes: [
        { id: "mix", point: "hud.widgets", widget: {
          type: "chart", label: "Open PRs / merged / drafts", palette: "categorical",
          series: [{ field: "openPulls" }, { field: "merged" }, { field: "drafts" }] } },
        { id: "debt-change", point: "minimap.layers", layer: {
          name: "Debt change", hint: "Simulated minutes each PR borrows or repays", list: true,
          query: "SELECT title, debtDelta AS value FROM pulls WHERE debtDelta IS NOT NULL",
          palette: { name: "balance", min: -30, max: 30 },
          legend: "Simulated minutes: blue repays, white no change, orange borrows",
          town: { tint: 0.4 }, empty: "No debt readings" } },
      ] },
    };
    // Per-tab view and locale; every variant shares data and seed.
    const VIEWS = {
      themes: [{ open: false }, { open: false }],
      lots: [{ open: false }, { open: false }],
      brands: [{ open: false }, { open: false }],
      locales: [{ open: false }, { open: false }],
      palettes: [{ layer: "health-map", open: true }, { layer: "debt-change", open: true }],
    };
    const game = { game: "town", seed: "ext-themes" };
    const variants = [
      { label: "Without", config: { data: clone(data), game, view: { motion: false, sound: false } } },
      { label: "With extension", config: { data: clone(data), game, view: { motion: false, sound: false } } },
    ];
    let current = "themes", skinName = "night";

    const out = h("p", { class: "s-et-out", role: "status", "aria-live": "polite" }, "");
    function say(text, kind) { out.className = `s-et-out ${kind || ""}`; out.textContent = text; }

    const t = town({ title: "demo/lantern-lane", variants, initial: 1, hint: "",
      onVariant: i => say(i ? `With ${MANIFESTS[current].id}: same data and seed, one manifest added.` : "Without: built-in look and language, same data and seed.", "ok") });
    const hintEl = t.el.querySelector(".rt-hint");
    const withExt = () => t.index === 1;
    const needsWith = () => { if (withExt()) return false; say("This town has no extension: press With extension first.", "bad"); return true; };

    // The product's own palette module: the same tone resolution and contrast maths the viewer uses.
    const paletteP = import(new URL("../engine/modules/render/palette.js", location.href).href);

    // Installs a manifest into the running town and reports acceptance or the validator's exact message.
    let trial = null;
    const tryInstall = (manifest, accepted, rejected) => t.run((v, w) => {
      try { trial?.dispose(); } catch { /* old frame */ }
      trial = null;
      try {
        trial = v.ui.install(w.JSON.parse(JSON.stringify(manifest)));
        say(`✓ Accepted. ${accepted}`, "ok");
      } catch (e) { say(`✕ Rejected. ${rejected}\n${e.message.slice(0, 170)}`, "bad"); }
    });
    const m1 = (id, entry) => ({ version: 1, id, contributes: [entry] });

    const pane = (...children) => h("div", { class: "s-et-pane", hidden: true }, ...children);
    const row = (label, ...children) => h("div", { class: "s-et-row", role: "group", "aria-label": label },
      h("span", { class: "s-et-lbl", "aria-hidden": "true" }, `${label}:`), ...children);
    const note = (...c) => h("p", { class: "s-et-note" }, ...c);

    // ---------- Themes ----------
    const MEANING = { open: "open", ok: "success", warn: "warning", fail: "failure", info: "information", accent: "accent",
      done: "merged, closed", agent: "agent, Copilot", run: "running", idle: "draft, idle" };
    const toneList = h("ul", { class: "s-et-tones", "aria-label": "Theme tones resolved for the selected skin, with contrast against its background" });
    async function paintTones() {
      const { skins, semanticColors, contrast, rgbHex } = await paletteP;
      const { tokens, scheme } = skins[skinName];
      const bg = rgbHex(tokens["--ui-bg"]);
      const hex = c => "#" + c.map(x => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
      const colors = semanticColors(key => tokens[key], scheme === "light", bg);
      toneList.style.background = tokens["--ui-bg"];
      toneList.style.color = tokens["--ui-hi"];
      toneList.replaceChildren(...Object.entries(colors).map(([tone, c]) => h("li", {},
        h("i", { style: `background:${hex(c)}`, "aria-hidden": "true" }), h("b", {}, tone),
        h("span", {}, MEANING[tone]), `${contrast(c, bg).toFixed(1)}:1`)));
    }
    const SKINS = [["night", "Night shift"], ["daylight", "Daylight"], ["dimmed", "Dark dimmed"], ["contrast", "High contrast"]];
    const skinBtns = SKINS.map(([id, name]) => button(name, null, { "data-town-step": "", "aria-pressed": String(id === skinName), "aria-label": `Switch the town and the tone list to the ${name} theme`,
      onclick: () => {
        skinName = id;
        for (const b of skinBtns) b.setAttribute("aria-pressed", String(b === skinBtns[SKINS.findIndex(x => x[0] === id)]));
        for (const v of variants) v.theme = id === "night" ? undefined : id;
        paintTones();
        t.run((v, w) => { w.citySim.skin(id); say(`${name}: the same manifest, resolved against this skin. Words, icons and shapes stay the same.`, "ok"); });
      } }));
    const themesPane = pane(
      note(tag("implemented"), " The player picks the ", h("b", {}, "theme"), "; extensions only name a ", h("b", {}, "tone"),
        ". The viewer resolves it per skin and lifts it to readable contrast. Every tone is paired with words or an Octicon."),
      json(MANIFESTS.themes, { "aria-label": "Tone-only manifest" }),
      row("Theme", ...skinBtns),
      toneList,
      row("Try", button("A raw colour", null, { "aria-label": "Try to install a counter with an RGB colour instead of a theme tone", onclick: () =>
        tryInstall(m1("demo.red-counter", { id: "red", point: "hud.widgets", widget: { type: "counter", label: "failing", tone: "#ff0000", value: { field: "failing" } } }),
          "(unexpected)", "Manifests name a tone; they can't set RGB, CSS or a theme.") })));

    // ---------- lots ----------
    const focus = (id, msg) => t.run(v => { v.select(id); v.focus(id); say(msg, "ok"); });
    const lotsPane = pane(
      note(tag("implemented"), " ", h("b", {}, "District terrain"), ": a muted tone, a ", h("b", {}, "pattern"), " and vacant-lot ",
        h("b", {}, "scenery"), ". Tones always come with a pattern here, so districts differ by shape too. Buildings and rules don't change."),
      json(MANIFESTS.lots, { "aria-label": "lots manifest" }),
      row("Look", button("Issues district", null, { "data-town-step": "", "aria-label": "Focus the issues district", onclick: () => focus("i1", "Issues district: blue grid paving with trees on vacant lots.") }),
        button("Pull requests", null, { "data-town-step": "", "aria-label": "Focus the pull request district", onclick: () => focus("p6", "Pull request district: purple stripes, gardens and lawns.") }),
        button("Actions", null, { "data-town-step": "", "aria-label": "Focus the Actions district", onclick: () => focus("r1", "Actions district: amber circuit paving with parking lots.") })),
      row("Try", button("A hex tone for a district", null, { "aria-label": "Try to install a lot with a hex colour", onclick: () =>
        tryInstall(m1("demo.green-lots", { id: "green", point: "lots", lot: { district: "issue", tone: "#2da44e" } }),
          "(unexpected)", "Terrain takes a theme tone, never a hex colour.") })));

    // ---------- brands ----------
    const fg = h("input", { type: "color", value: "#ffffff", "aria-label": "Logo colour (fg)" });
    const bg = h("input", { type: "color", value: "#0969da", "aria-label": "Badge background colour (bg)" });
    const ratio = h("span", { class: "s-et-ratio", "aria-live": "polite" });
    const preview = h("span", { class: "s-et-badge", "aria-hidden": "true" },
      s("svg", { viewBox: "0 0 24 24", width: "28", height: "28" }, s("path", { d: LANTERN, "fill-rule": "evenodd" })));
    async function paintBrand() {
      const { contrast, rgbHex } = await paletteP;
      const r = contrast(rgbHex(fg.value), rgbHex(bg.value));
      preview.style.background = bg.value; preview.firstChild.style.fill = fg.value;
      ratio.textContent = `${r.toFixed(2)}:1 ${r >= 3 ? "✓ meets 3:1" : "✕ below 3:1"}`;
    }
    fg.oninput = bg.oninput = paintBrand;
    const preset = (label, f, b) => button(label, null, { "aria-label": `Set logo ${f} on background ${b}`, onclick: () => { fg.value = f; bg.value = b; paintBrand(); } });
    const brandsPane = pane(
      note(tag("implemented"), " A ", h("b", {}, "brand"), " is path data on a 24-unit grid, reused as an icon by HUD and Legend entries. Optional ",
        h("code", {}, "fg"), "/", h("code", {}, "bg"), " are the only hex colours allowed, and the logo needs ", h("b", {}, "3:1"), " against its badge."),
      json(MANIFESTS.brands, { "aria-label": "brands manifest" }),
      h("div", { class: "s-et-pick", role: "group", "aria-label": "Brand contrast tester" },
        preview, h("label", {}, "fg", fg), h("label", {}, "bg", bg), ratio),
      row("Preset", preset("White on blue", "#ffffff", "#0969da"), preset("Grey on grey", "#777777", "#8a8a8a"), preset("Yellow on white", "#e3b341", "#ffffff")),
      row("Town", button("Install this logo", null, { "aria-label": "Install a brand with the chosen colours into the running town", onclick: async () => {
        const { contrast, rgbHex } = await paletteP;
        const r = contrast(rgbHex(fg.value), rgbHex(bg.value)).toFixed(2);
        tryInstall(m1("demo.mark-test", { id: "demo-mark-test", point: "brands", brand: { paths: [LANTERN], fg: fg.value, bg: bg.value } }),
          `${r}:1 meets the 3:1 minimum for logos.`, `${r}:1 is below the 3:1 minimum for logos.`);
      } }), button("Open Legend", null, { "data-town-step": "", "aria-label": "Open the town's Legend", onclick: () => t.run((v, w) => {
        const d = w.document.querySelector("details.ccity-legend");
        if (!d) return say("Legend not found.", "bad");
        d.open = true; say(withExt() ? "Legend open: the Lantern row is last, its meaning in words." : "Legend open: no Lantern row without the extension.", "ok");
      }) })));

    // ---------- ui.locales ----------
    const LANGS = [["en", "English"], ["fr", "Français"], ["es", "Español"]];
    const langBtns = LANGS.map(([tagName, name]) => button(name, null, { "data-town-step": "", lang: tagName, "aria-label": `Switch the town's language to ${name}`, onclick: () => t.run(async (v) => {
      v.ui.setLocale(tagName);
      await v.ui.ready;
      const label = v.ui.message("counter.issues.label");
      say(`Locale ${tagName}: installed ${v.ui.locales.join(", ")}. Issues counter reads “${label}”.` +
        (tagName === "es" && !v.ui.locales.includes("es") ? "\nNo Spanish pack here, so English is the fallback." : ""), "ok");
    }) }));
    const localesPane = pane(
      note(tag("implemented"), " A ", h("b", {}, "language pack"), " translates keys of the built-in catalog; anything missing falls back (",
        h("code", {}, "es-MX"), " → ", h("code", {}, "es"), " → English). Both towns request ", h("code", {}, "\"locale\": \"es\""), "; English and French are built in."),
      json(MANIFESTS.locales, { "aria-label": "ui.locales manifest" }),
      row("Language", ...langBtns, button("Settings › Language", null, { "data-town-step": "", "aria-label": "Open the town's Settings on Preferences, where Language lists installed languages", onclick: () => t.run((v, w) => {
        const b = [...w.document.querySelectorAll("button")].find(x => x.getAttribute("aria-label") === v.ui.message("settings.title"));
        if (!b) return say("Settings button not found.", "bad");
        b.click();
        say(`Settings: Language lists ${v.ui.locales.join(", ")}, each named in its own language.`, "ok");
      }) })),
      row("Try", button("Drop a placeholder", null, { "aria-label": "Try to install a translation that drops the {drafts} placeholder", onclick: () =>
        tryInstall(m1("demo.broken-es", { id: "es", point: "ui.locales", view: { locale: "es-MX", messages: { "counter.pulls.label.then": "PR con borradores" } } }),
          "(unexpected)", "Translations must keep every {placeholder}, so live numbers never disappear.") })));

    // ---------- Palettes ----------
    const palettesPane = pane(
      note(tags("implemented", "simulated"), " ", h("b", {}, "categorical"), " charts colour series by order (blue, vermilion, neutral; at most three) and print values. ",
        h("b", {}, "balance"), " shows differences around a midpoint; ", h("b", {}, "cividis"), " shows order. Press ", h("b", {}, "Enter"), " on the map to list every reading in words."),
      json(MANIFESTS.palettes, { "aria-label": "Palette manifest" }),
      row("Map", button("Read Map data", null, { "aria-label": "List the active Map layer's readings as text", onclick: () => t.run((v, w) => {
        v.minimap(true);
        const map = w.document.querySelector(".ccity-minimap canvas");
        if (!map) return say("Map not found.", "bad");
        map.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter" }));
        setTimeout(() => {
          const items = [...w.document.querySelectorAll(".ccity-map-data li")].map(li => li.textContent);
          say(`${v.minimapLayer()}:\n${items.join("\n") || "(no readings)"}`, "ok");
        }, 200);
      }) })),
      row("Try", button("A 4th categorical series", null, { "aria-label": "Try to install a categorical chart with four series", onclick: () =>
        tryInstall(m1("demo.four-series", { id: "four", point: "hud.widgets", widget: { type: "chart", label: "Issues / PRs / drafts / merged", palette: "categorical",
          series: [{ field: "openIssues" }, { field: "openPulls" }, { field: "drafts" }, { field: "merged" }] } }),
          "(unexpected)", "Three distinguishable hues is the categorical limit.") }),
      button("Custom stops", null, { "aria-label": "Try to install a Map layer with its own colour stops", onclick: () =>
        tryInstall(m1("demo.rainbow", { id: "rainbow", point: "minimap.layers", layer: { name: "Rainbow health",
          query: "SELECT title, health AS value FROM pulls", palette: { name: "rainbow", min: 0, max: 100, stops: ["#ff0000", "#00ff00", "#0000ff"] } } }),
          "(unexpected)", "Only registered colour-blind-safe scales (cividis, balance).") })));

    const PANES = [
      ["themes", "Themes", themesPane, "Switch the theme: the outdated counter and the failing-checks badge keep their words and icons."],
      ["lots", "lots", lotsPane, "Compare the paving and vacant lots in the Issues, Pull request and Actions districts."],
      ["brands", "brands", brandsPane, "With extension: a lantern counter in the HUD and a Lantern row in the Legend."],
      ["locales", "ui.locales", localesPane, "Compare the HUD counters and the Legend title: Spanish with the pack, English fallback without."],
      ["palettes", "Palettes", palettesPane, "Without: built-in Health layer. With: a Debt change Map layer on the balance scale and a three-series chart."],
    ];
    const tabs = PANES.map(([key, label], i) => button(label, null, { "aria-pressed": String(i === 0), "aria-label": `Show the ${label} tab`, onclick: () => showTab(key) }));
    function showTab(key, reload = true) {
      current = key;
      try { trial?.dispose(); } catch { /* old frame */ }
      trial = null;
      PANES.forEach(([k2, , p, hint], j) => {
        p.hidden = k2 !== key; tabs[j].setAttribute("aria-pressed", String(k2 === key));
        if (k2 === key && hintEl) hintEl.textContent = hint;
      });
      variants.forEach((v, i) => {
        v.config.view = { motion: false, sound: false, minimap: VIEWS[key][i] };
        if (key === "locales") v.config.locale = "es"; else delete v.config.locale;
      });
      variants[1].config.extensions = [MANIFESTS[key]];
      if (reload) t.show(t.index);
    }

    const sl = slide({
      group: "extend",
      kicker: "Extending RepoTown",
      title: "Extensions restyle and translate the town, never by colour alone",
      lede: "One manifest per tab, same town. The theme supplies colour; labels, icons and shapes carry meaning.",
      layout: "narrow",
      side: [
        h("div", { class: "s-et-row s-et-tabs", role: "group", "aria-label": "Look and language topic" }, ...tabs),
        themesPane, lotsPane, brandsPane, localesPane, palettesPane,
        out,
      ],
      towns: [t],
      stateTabs: tabs, statePanels: PANES.map(p => p[2]),
      enter: () => {
        skinName = "night";
        for (const v of variants) delete v.theme;
        skinBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(i === 0)));
        paintTones(); paintBrand();
        showTab(current, false);
        say("Pick a tab, then compare Without and With extension or try an inaccessible change.");
      },
      notes: "Synthetic town demo/lantern-lane: three open issues, four open or draft pull requests with simulated health scores and debt quotes (one failing checks), a merged pull request, two CI runs, a running locale-checker agent and two dependencies, one outdated. Two variants share data and seed; With extension adds the manifest of the selected tab. Themes: the player chooses Night shift, Daylight, Dark dimmed or High contrast; a manifest only names tones such as fail or warn, which the viewer resolves per skin and adjusts for contrast; the tone list uses the product's own palette code. The extension adds a failing-checks badge and an outdated-dependencies counter whose words and icons stay the same in every skin; a counter with an RGB colour is rejected. lots gives the Issues, Pull request and Actions districts a muted tone plus a grid, stripe or circuit pattern and vacant-lot scenery, and unzoned land a boardwalk with meadows; a hex tone is rejected. brands registers a lantern path, used as the icon of a HUD counter and a Legend row explained in words; the badge colours are the only hex colours allowed and the logo needs 3:1 contrast against its background; the tester installs the chosen pair and shows the validator's verdict. ui.locales adds a partial Spanish pack; both towns request Spanish, so without the pack the town falls back to English; buttons switch between English, built-in French and Spanish, and a translation that drops a placeholder is rejected. Palettes adds a categorical chart limited to three series in order and a balance Map layer showing the simulated minutes of technical debt each pull request would borrow (orange) or repay (blue), with white for no change; Map Data lists every reading in words; a fourth categorical series and a custom rainbow scale are rejected. Schema checks cannot prove WCAG conformance.",
    });
    sl.el.classList.add("s-ext-themes");
    return sl;
  },
});
