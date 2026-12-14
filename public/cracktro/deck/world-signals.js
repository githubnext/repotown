window.CracktroDeck.slide({
  id: "world-signals",
  css: `
    .s-world-signals .rt-side { gap: 10px; }
    .s-world-signals .s-ws-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .s-world-signals .s-ws-cards .rt-card { padding: 5px 10px; gap: 0 8px; grid-template-columns: 1.4em 1fr; align-items: baseline; text-align: left; }
    .s-world-signals .s-ws-cards .rt-glyph { font: 700 19px/1.3 var(--mono); color: var(--rt-muted); text-align: center; }
    .s-world-signals .s-ws-cards b { font-size: 19px; line-height: 1.2; }
    .s-world-signals .s-ws-cards small { grid-column: 2; font-size: 18px; line-height: 1.2; color: var(--rt-muted); }
    .s-world-signals .s-ws-entry { font-size: 18px; line-height: 1.28;
      padding: 8px 10px; border: 2px solid var(--rt-line); border-radius: 10px; background: var(--rt-panel); min-height: 6.6em; }
    .s-world-signals .s-ws-entry h3 { margin: 0 0 5px; font-size: 21px; color: var(--rt-fg); }
    .s-world-signals .s-ws-entry dl { display: grid; grid-template-columns: 6.2em 1fr; gap: 3px 10px; margin: 0; }
    .s-world-signals .s-ws-entry dt { color: var(--rt-accent, var(--rt-green)); font: 700 18px/1.28 var(--mono); }
    .s-world-signals .s-ws-entry dd { margin: 0; color: var(--rt-fg); }
    .s-world-signals .s-ws-ctl { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-world-signals .s-ws-ctl .rt-btn { font-size: 18px; }
    .s-world-signals .s-ws-live { margin: 0; min-height: 1.3em; font: 18px/1.3 var(--mono); color: var(--rt-fg); }
    .s-world-signals .s-ws-live span { color: var(--rt-muted); }
  `,
  build: (k) => {
    const { h, town, slide, tags, button } = k;

    const config = {
      data: {
        name: "demo/signals",
        branch: { name: "main", status: "success" },
        features: [{ id: "f-search", title: "Search revamp" }],
        issues: [{ id: "i-bug", number: 1, title: "Search ignores accented letters", state: "open", labels: ["bug"] }],
        pulls: [
          { id: "p-ready", number: 11, title: "Faster startup", state: "open", checks: "success", review: "approved", author: "mona", size: 40 },
          { id: "p-wait", number: 12, title: "Add a dark theme", state: "open", checks: "running", review: "pending", author: "ducky", size: 60 },
          { id: "p-base", number: 13, title: "Search index schema", state: "open", feature: "f-search", checks: "success", review: "pending", author: "mona", size: 60 },
          { id: "p-top", number: 14, title: "Search results page", state: "open", feature: "f-search", checks: "success", review: "approved", author: "copilot", size: 50 },
          { id: "p-shoddy", number: 15, title: "Quick cache hack", state: "merged", checks: "success", review: "approved", author: "ducky", size: 70, health: 28 },
          { id: "p-closed", number: 16, title: "Abandoned redesign", state: "closed", author: "mona", size: 120 },
        ],
        runs: [
          { id: "r-ci", number: 31, name: "CI", status: "running", for: "branch" },
          { id: "r-lint", number: 32, name: "Lint", status: "failure", for: "p-ready" },
        ],
        codeScanning: [{ id: "cs-xss", number: 7, title: "Reflected cross-site scripting", rule: "js/reflected-xss", severity: "high",
          path: "src/search.js", line: 42, state: "open" }],
        dependencies: [
          { id: "dep-old", name: "left-pad", ecosystem: "npm", version: "1.1.0", latest: "1.3.0" },
          { id: "dep-alert", name: "tiny-parser", ecosystem: "npm", version: "2.0.1", latest: "2.0.4", severity: "critical", number: 5 },
        ],
        people: [{ id: "dev01", avatar: "mona", label: "Ada" }, { id: "dev02", avatar: "ducky", label: "Bo" }],
        events: [{ text: "Lint failed on #11" }, { text: "Dependabot: tiny-parser has a critical alert" }],
      },
      game: { game: "town", seed: "signals" },
    };
    const still = { ...config, view: { motion: false } };
    const THEMES = [["Night", "night"], ["Daylight", "daylight"], ["Dimmed", "dimmed"], ["Contrast", "contrast"]];
    const variants = [...THEMES.map(([label, theme]) => ({ label, theme, config, flags: ["cityTime"] })),
      { label: "Still · motion off", config: still, flags: ["cityTime"] }];
    const SAY = ["Night shift theme.", "Daylight theme: a light palette.", "Dark dimmed theme.",
      "High contrast theme: brighter state colors.", "Motion off: smoke, pulses and the Advisor hold still."];

    const t = town({ title: "demo/signals", variants,
      hint: "Clock paused so every signal stays on show. The Legend opens on load; switch theme or turn motion off.",
      onVariant: i => { say(SAY[i]); setTimeout(start); } });

    const S = (key, glyph, name, short, id, badge, shape, without) => ({ key, glyph, name, short, id, badge, shape, without });
    const SIGNALS = [
      S("ci", "✓", "CI badge", "Town Hall", "branch", "check-circle ✓ · sync ⟳ · clock · x-circle ✗",
        "Octicon over the Hall for the default branch's CI.", "Each state is its own icon, not just a tint."),
      S("run", "⟳", "Running workflow", "Factory smoke", "r-ci", "sync ⟳",
        "Smoke rises from the Actions factory stack.", "Motion off: two still smoke puffs remain."),
      S("fail", "✗", "Failed run", "Glowing stack", "r-lint", "x-circle ✗",
        "The factory stack glows in the failure colour.", "The ✗ badge carries the state without colour."),
      S("open", "⇅", "Open PR", "Crane on site", "p-ready", "git-pull-request",
        "A crane stands over an open construction.", "Crane and beams are shapes, not tints."),
      S("wait", "⊘", "Awaiting approval", "Barrier tape", "p-wait", "circle-slash ⊘",
        "A tape band rings the PR's base until someone approves.", "Slashed-circle badge and the band; the checks light pulses only with motion."),
      S("conflict", "✗", "Merge conflict", "Feature floor", "p-top", "x-circle ✗",
        "A cross is drawn over the floor's walls; merge the floors below first.", "The X shape and ✗ badge, not only red."),
      S("health", "▮", "Low health", "Cracks, dark windows", "p-shoddy", "git-merge + health bar",
        "Below 50 health walls crack, windows go dark.", "Bar length and cracks show health, not just red."),
      S("closed", "▦", "Closed PR", "Rubble", "p-closed", "git-pull-request-closed",
        "A closed PR lies as rubble beside its lot.", "Rubble shape and the closed icon."),
      S("alert", "⚡", "Dependency alert", "Oil slick", "dep-alert", "zap ⚡",
        "The boat sinks and leaks oil; more drops for higher severity.", "Sinking shape and oil pool, plus the ⚡ badge."),
      S("old", "⌛", "Outdated dependency", "Docked boat", "dep-old", "hourglass ⌛",
        "A newer version exists; an update sails the boat out and back.", "Hourglass icon."),
      S("scan", "⛨", "Code scanning alert", "Hazard plot", "cs-xss", "shield ⛨",
        "Barriers and beacons ring an open alert.", "Shield icon; check or cross once fixed or dismissed."),
      S("ticker", "!", "Advisor ticker", "HUD news line", null, "text",
        "The latest town events, in words, at the top of the town.", "Motion off: it holds the newest event."),
    ];

    const entry = h("div", { class: "s-ws-entry", "aria-live": "polite" });
    const live = h("p", { class: "s-ws-live", "aria-live": "polite" });
    const say = text => live.replaceChildren(h("span", {}, "Town: "), text);
    const cards = h("div", { class: "s-ws-cards" }, SIGNALS.map(e => h("button", { type: "button", class: "rt-card", "data-key": e.key,
      "aria-pressed": "false", "aria-label": `${e.name}: ${e.short}. Show it in the town`, onclick: () => pick(e) },
      h("span", { class: "rt-glyph", "aria-hidden": "true" }, e.glyph), h("b", {}, e.name), h("small", {}, e.short))));

    let current = SIGNALS[4];
    function show(e) {
      current = e;
      entry.replaceChildren(h("h3", {}, e.name), h("dl", {},
        h("dt", {}, "Badge"), h("dd", {}, e.badge),
        h("dt", {}, "In town"), h("dd", {}, e.shape),
        h("dt", {}, "No colour"), h("dd", {}, e.without)));
      for (const c of cards.children) c.setAttribute("aria-pressed", String(c.dataset.key === e.key));
    }
    async function pick(e, quiet) {
      show(e);
      await t.run((v, w) => {
        if (!e.id) {
          v.select(null);
          const tick = w.document.querySelector(".ccity-ticker");
          if (!quiet) say(tick ? `Advisor: ${tick.textContent.replace(/^Advisor/, "").trim()}` : "No Advisor line yet.");
          return;
        }
        v.select(e.id); v.focus(e.id);
        const it = v.model.byId.get(e.id);
        if (!quiet) say(`${it?.label ?? e.id} selected (${it?.state ?? "?"}).`);
      });
    }
    async function openLegend(open) {
      await t.run((v, w) => {
        const d = w.document.querySelector("details.ccity-legend");
        if (!d) { say("No Legend in this town."); return; }
        if (d.open !== (open ?? !d.open)) d.querySelector("summary").click();
        legendBtn.setAttribute("aria-pressed", String(d.open));
      });
    }
    const legendBtn = button("Legend", null, { class: "rt-btn", "aria-pressed": "true", "aria-label": "Toggle the town's Legend panel",
      onclick: () => openLegend() });

    async function start() {
      await openLegend(true);
      if (!cards.querySelector('[aria-pressed="true"]')) return;
      await pick(current, true);
      await t.run(v => v.fitEntities(["branch", current.id].filter(id => id && v.locate(id))));
    }
    const out = slide({
      group: "world",
      kicker: "The world of RepoTown",
      title: "Every signal has a shape, so the town reads without colour or motion",
      lede: "Octicon badges float over buildings; cranes, tape, smoke, cracks and oil add shape.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        cards,
        entry,
        h("div", { class: "s-ws-ctl" }, legendBtn, live),
      ],
      towns: [t],
      cardOverview: () => { show(SIGNALS[4]); say(SAY[t.index]); },
      enter: start,
      notes: "Synthetic town demo/signals on a paused clock, with one example of each signal: the Town Hall CI badge, a running and a failed Actions run, an approved open PR with a crane, a PR awaiting approval behind barrier tape, a stacked feature floor in merge conflict, a merged PR with health 28 (cracks, dark windows), a closed PR as rubble, an outdated and an alerting dependency (sinking, leaking oil), an open code scanning alert, and two Advisor events. The in-game Legend panel is opened by clicking its own summary. Variants reload the same town with the Night, Daylight, Dimmed and High contrast themes, and with view.motion false, which freezes smoke, pulses and the Advisor while every badge and shape stays. Sound cues exist for town events but the deck mutes them. All states are simulated.",
    });
    out.el.classList.add("s-world-signals");
    return out;
  },
});
