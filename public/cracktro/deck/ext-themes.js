window.CracktroDeck.slide({
  id: "ext-themes",
  scope: true,
  css: `
    .s-ext-themes { background: light-dark(#fff, transparent); }
    .s-ext-themes > header h2 { color: light-dark(#1f2328, #f0f6fc); }
    .s-ext-themes > header p { color: light-dark(#424a53, #c9d1d9); }
    .s-ext-themes .s-et-stage { display: grid; grid-template-rows: auto auto minmax(0, 1fr); gap: 14px; min-height: 0; }
    .s-ext-themes .s-et-label { margin: 0; font: 650 22px/1.3 var(--mono); color: light-dark(#424a53, #c9d1d9); }
    .s-ext-themes .s-et-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 28px; }
    .s-ext-themes .s-et-pick { display: grid; gap: 8px; padding: 10px 14px 18px; text-align: left; cursor: pointer; min-width: 0;
      border: 2px solid light-dark(#87919c, #6e7681); border-radius: 12px; container-type: inline-size;
      background: var(--swatch-bg, #161b22); color: var(--swatch-fg, #f0f6fc); font: 700 23px/1.15 var(--sans); }
    .s-ext-themes .s-et-pick[hidden] { display: grid; visibility: hidden; }
    .s-ext-themes .s-et-pick[aria-pressed="true"] { border-color: light-dark(#1a7f37, #3fb950); box-shadow: inset 0 0 0 2px light-dark(#1a7f37, #3fb950); }
    .s-ext-themes .s-et-pick:focus-visible { outline: 4px solid light-dark(#0969da, #79c0ff); outline-offset: 3px; }
    .s-ext-themes .s-et-name { display: flex; gap: 12px; align-items: baseline; white-space: nowrap; }
    .s-ext-themes .s-et-name small { margin-left: auto; font: 600 16px/1.2 var(--mono); visibility: hidden; }
    .s-ext-themes .s-et-hex { display: inline-flex; gap: 8px; align-items: center; font: 650 18px/1.2 var(--mono); }
    .s-ext-themes .s-et-lift { font: 650 17px/1.25 var(--mono); padding: 0 8px; border-radius: 6px; border: 1.5px solid currentColor; }
    .s-ext-themes .s-et-lift:empty, .s-ext-themes .s-et-pick:has(.s-et-meter[data-off]) .s-et-lift { display: none; }
    .s-ext-themes .s-et-hex::before { content: ""; width: 18px; height: 18px; border-radius: 4px; background: var(--fail-ink, #f85149); }
    .s-ext-themes .s-et-pick[aria-pressed="true"] .s-et-name small { visibility: visible; }
    /* Crop: the alert region (x 8, y 88, 890 × 76) of a 1866 × 837 recorded frame, or an 890 × 76 recorded crop. */
    .s-ext-themes .s-et-cropbox { display: block; width: 100cqw; aspect-ratio: 890 / 76; border-radius: 8px; background-repeat: no-repeat;
      background-size: 100% 100%; box-shadow: 0 0 0 1px var(--swatch-fg, #f0f6fc); }
    .s-ext-themes .s-et-cropbox[data-frame] { background-size: calc(100cqw * 1866 / 890) auto;
      background-position: calc(-100cqw * 8 / 890) calc(-100cqw * 88 / 890); }
    .s-ext-themes .s-et-meter { display: grid; grid-template-columns: minmax(0, 1fr) 76px; gap: 14px; align-items: center; }
    .s-ext-themes .s-et-meter[data-off] { visibility: hidden; }
    .s-ext-themes .s-et-track { position: relative; display: block; height: 22px; }
    /* Bar length is the fail swatch's contrast on a 0–8:1 scale; the line marks 4.5:1 for reference. */
    .s-ext-themes .s-et-chip { display: block; height: 100%; width: 0; border-radius: 11px; background: var(--fail-ink, #f85149); transition: width .6s ease-out; }
    .s-ext-themes .s-et-meter:not([data-off]) .s-et-chip { width: calc(100% * var(--ratio, 0) / 8); }
    /* Ghost: the skin's own fail colour before RepoTown lifted it, drawn under the bar at its own ratio. */
    .s-ext-themes .s-et-ghost { position: absolute; left: 0; top: 27px; height: 7px; width: 0; border-radius: 4px; background: var(--base-ink); transition: width .6s ease-out; }
    .s-ext-themes .s-et-meter:not([data-off]) .s-et-ghost { width: calc(100% * var(--base-ratio, 0) / 8); }
    .s-ext-themes .s-et-tick { position: absolute; top: -5px; bottom: -13px; left: calc(100% * 4.5 / 8); width: 3px; background: var(--swatch-fg, #f0f6fc); }
    .s-ext-themes:has([data-still]) :is(.s-et-chip, .s-et-ghost), .s-ext-themes :is(.s-et-chip, .s-et-ghost):where(.motion-off *) { transition: none; }
    @media (prefers-reduced-motion: reduce) { .s-ext-themes :is(.s-et-chip, .s-et-ghost) { transition: none; } }
    .s-ext-themes .s-et-ratio { font: 650 20px/1.2 var(--mono); text-align: right; }
    .s-ext-themes .s-et-lower { display: grid; grid-template-columns: minmax(0, 1fr) 700px; gap: 36px; min-height: 0; }
    .s-ext-themes .s-et-key { display: grid; align-content: start; gap: 12px; margin: 0; font: 550 21px/1.4 var(--sans); color: light-dark(#424a53, #c9d1d9); }
    .s-ext-themes .s-et-key p[data-off] { visibility: hidden; }
    .s-ext-themes .s-et-thin[data-off] { display: none; }
    .s-ext-themes .s-et-key p { margin: 0; }
    .s-ext-themes .s-et-key code { font: 650 20px/1.2 var(--mono); color: light-dark(#1f2328, #f0f6fc); }
    .s-ext-themes .s-et-line { display: inline-block; width: 4px; height: 22px; margin-right: 6px; vertical-align: -4px; background: light-dark(#1f2328, #f0f6fc); }
    .s-ext-themes .s-et-town { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 6px; min-height: 0; min-width: 0; }
    .s-ext-themes .s-et-frame { position: relative; min-height: 0; }
    .s-ext-themes .s-et-frame .rt-town { height: 100%; }
    .s-ext-themes .s-et-frame .rt-tools { z-index: 3; }
    .s-ext-themes .s-et-wait { position: absolute; inset: 0; z-index: 2; margin: 0; overflow: hidden; pointer-events: none;
      border: 2px solid light-dark(#d1d9e0, #3d444d); border-radius: 18px; background: #0d1117; }
    .s-ext-themes .s-et-wait img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: left top; }
    .s-ext-themes .s-et-wait figcaption { position: absolute; left: 12px; bottom: 12px; display: grid; gap: 2px; padding: 6px 10px;
      border-radius: 8px; background: #0d1117; color: #f0f6fc; font: 650 18px/1.2 var(--sans); }
    .s-ext-themes .s-et-wait figcaption small { font: 550 15px/1.2 var(--mono); color: #c9d1d9; }
    .s-ext-themes .s-et-wait[hidden] { display: none; }
    .s-ext-themes .s-et-frame:has(.s-et-wait:not([hidden])) .rt-idle { visibility: hidden; }
    .s-ext-themes .s-et-frame[data-still] .rt-town { visibility: hidden; }
    .s-ext-themes .s-et-status { margin: 0; font: 550 18px/1.3 var(--sans); color: light-dark(#424a53, #c9d1d9); }
  `,
  build: ({ h, slide, stepper, town }) => {
    const WORDS = "Failing checks on an open PR: fix before merging.";
    const SKINS = [["night", "Night shift"], ["daylight", "Daylight"], ["dimmed", "Dark dimmed"], ["contrast", "High contrast"]];
    const scenario = {
      label: "Lantern Lane", theme: "night",
      config: {
        data: {
          name: "demo/lantern-lane",
          branch: { name: "main", status: "success" },
          issues: [{ id: "i1", number: 1, title: "Map pins overlap at high zoom", state: "open", labels: ["bug"] }],
          pulls: [{ id: "p5", number: 5, title: "Cluster nearby pins", state: "open", closes: "i1", checks: "failure", review: "pending", author: "copilot" }],
          runs: [{ id: "r1", number: 41, name: "CI", status: "failure", for: "p5" }],
          people: [{ id: "dev01", avatar: "mona", label: "Ada", script: "idle" }],
        },
        game: { game: "town", seed: "ext-themes" },
        view: { sound: false, minimap: { open: false } },
        extensions: [{
          version: 1, id: "demo.tone-words",
          contributes: [{ id: "checks", point: "alerts", widget: {
            type: "badge", tone: "fail", picker: "checksFailing", visible: { pickerCount: "checksFailing", above: 0 }, value: WORDS,
          } }],
        }],
      },
    };
    const t = town({ title: "Lantern Lane", variants: [scenario], minimal: true });
    const selectedName = () => SKINS.find(([id]) => id === scenario.theme)[1];

    // Recorded at 2× in this slide's live town with the same camera: full frames for Night shift and Daylight
    // (also the loading posters), alert-region crops for Dark dimmed and High contrast.
    const FRAMES = { night: "Night shift", daylight: "Daylight" };
    const recording = id => new URL(`assets/ext-themes-${id}.webp`, document.baseURI).href;
    const images = Object.fromEntries(SKINS.map(([id]) => { const img = new Image(); img.src = recording(id); return [id, img]; }));

    const posterName = h("span", {}), posterNote = h("small", {});
    const poster = h("img", { src: recording("night"), width: "1866", height: "837", alt: "" });
    const wait = h("figure", { class: "s-et-wait" }, poster, h("figcaption", {}, posterName, posterNote));
    const frame = h("div", { class: "s-et-frame" }, t.el, wait);
    const status = h("p", { class: "s-et-status", role: "status" });
    let active = false, still = false, generation = 0;

    // A labelled recording stands in until the live town is ready (Night shift when the skin has only a crop).
    function showWaiting() {
      const id = FRAMES[scenario.theme] ? scenario.theme : "night";
      if (poster.dataset.recording !== id) { poster.dataset.recording = id; poster.src = recording(id); }
      poster.alt = `Recorded ${FRAMES[id]} frame of this town: the failing-checks alert above the map.`;
      wait.hidden = false;
      posterName.textContent = `Recorded town · ${FRAMES[id]}`;
      posterNote.textContent = still ? "Pick a card to re-skin it live" : `Live town loading · ${selectedName()}`;
      status.textContent = still ? `Simulated PR #5 · ${selectedName()} selected` : `Opening ${selectedName()}…`;
    }
    function followFrame() {
      const request = ++generation;
      if (!active || still || document.body.classList.contains("cracktro-reading")) return;
      showWaiting();
      t.viewer().then(() => {
        if (request !== generation || !active || still) return;
        // The frame may have started loading before the reader chose a different skin.
        t.win().citySim.skin(scenario.theme);
        wait.hidden = true;
        status.textContent = `Simulated PR #5 · ${selectedName()} · live town`;
      });
    }
    function chooseSkin(id) {
      scenario.theme = id;
      for (const card of cards) card.pick.setAttribute("aria-pressed", String(card.id === id));
      const live = t.win()?.citySim;
      if (wait.hidden && live) {
        live.skin(id);
        status.textContent = `Simulated PR #5 · ${selectedName()} · live town`;
      } else if (!still) showWaiting();
    }

    const cards = SKINS.map(([id, name]) => {
      const ratio = h("span", { class: "s-et-ratio" }), hex = h("span", { class: "s-et-hex" }), lift = h("span", { class: "s-et-lift" });
      const meter = h("span", { class: "s-et-meter" },
        h("span", { class: "s-et-track", "aria-hidden": "true" }, h("span", { class: "s-et-chip" }), h("span", { class: "s-et-ghost" }), h("span", { class: "s-et-tick" })), ratio);
      const box = h("span", { class: "s-et-cropbox", role: "img", "aria-label": `${name}: the failing-checks alert, recorded in the live town.` });
      box.style.backgroundImage = `url("${recording(id)}")`;
      if (FRAMES[id]) box.dataset.frame = "";
      const pick = h("button", { class: "s-et-pick", type: "button", "data-skin": id, "aria-pressed": String(id === scenario.theme),
        "aria-label": `${name}: apply this skin to the live town`, onclick: () => chooseSkin(id) },
      h("span", { class: "s-et-name" }, name, hex, lift, h("small", { "aria-hidden": "true" }, "● In the town")), box, meter);
      return { id, pick, ratio, hex, lift, meter };
    });
    const swatches = import("../../engine/modules/render/palette.js").then(({ skins, semanticColors, contrast, rgbHex, tones }) => {
      const hexOf = c => `#${c.map(x => Math.round(x * 255).toString(16).padStart(2, "0")).join("")}`;
      for (const { id, pick, ratio, hex, lift } of cards) {
        const { tokens, scheme } = skins[id];
        const bg = rgbHex(tokens["--ui-bg"]);
        // Keep the skin's own fail colour too, so a card can show when RepoTown lifted it to 4.5:1.
        const given = [];
        const ink = semanticColors(key => tokens[key], scheme === "light", bg, (value, fallback) => {
          const rgb = rgbHex(value, fallback); given.push(rgb); return rgb;
        }).fail;
        const base = given[tones.indexOf("fail")];
        if (hexOf(base) !== hexOf(ink)) {
          lift.textContent = `lifted from ${hexOf(base)} (${contrast(base, bg).toFixed(1)}:1)`;
          pick.style.setProperty("--base-ink", hexOf(base));
          pick.style.setProperty("--base-ratio", contrast(base, bg).toFixed(2));
        }
        const value = contrast(ink, bg);
        pick.style.setProperty("--swatch-bg", tokens["--ui-bg"]);
        pick.style.setProperty("--swatch-fg", tokens["--ui-hi"]);
        pick.style.setProperty("--fail-ink", `rgb(${ink.map(x => Math.round(x * 255)).join(", ")})`);
        pick.style.setProperty("--ratio", value.toFixed(2));
        ratio.textContent = `${value.toFixed(1)}:1`;
        hex.textContent = `fail ink ${hexOf(ink)}`;
      }
    });

    function stageVisibility(event) {
      if (!active || still) return;
      if (event.detail.visible) {
        t.enter();
        followFrame();
      } else {
        ++generation;
        t.leave();
        showWaiting();
      }
    }

    const thin = h("span", { class: "s-et-thin" }, "Thin bar: the default red it had to lift. ");
    const legend = h("p", {}, "Bars: the fail swatch’s contrast against that skin’s background. ",
      h("span", { class: "s-et-line", "aria-hidden": "true" }), "Line: 4.5:1, the minimum RepoTown lifts UI tone inks (alerts, HUD) to. ", thin, "Computed from the RepoTown palette; swatches only, not a UI audit.");
    const invite = h("p", {}, "Your manifest only says ", h("code", {}, '"tone": "fail"'), ". Pick a card to apply its skin to the live town.");
    const key = h("div", { class: "s-et-key" }, legend, invite);
    const stage = h("div", { class: "s-et-stage" },
      h("p", { class: "s-et-label" }, "Simulated PR #5 · recorded in the live town, same camera"),
      h("div", { class: "s-et-grid", role: "group", "aria-label": "Apply a skin to the live town" }, cards.map(c => c.pick)),
      h("div", { class: "s-et-lower" }, key, h("div", { class: "s-et-town" },
        h("p", { class: "s-et-label" }, "Try it · live town"), frame, status)));

    const steps = stepper(3, { el: stage, describe: [
      "Daylight joins Night shift: a deeper red ink, same words. Each bar shows its fail swatch's contrast against a 4.5:1 line.",
      "Dark dimmed and High contrast join. Dark dimmed's red fell short of the 4.5:1 line, so RepoTown lifted it.",
      "Your turn: pick any card to apply its skin to the live town.",
    ], onStep(i) {
      cards.forEach((card, j) => {
        card.pick.hidden = j >= [1, 2, 4, 4][i];
        // Bars grow when a card appears, so Dark dimmed's lift plays as its own beat.
        card.meter.toggleAttribute("data-off", i < 1 || card.pick.hidden);
      });
      legend.toggleAttribute("data-off", i < 1);
      thin.toggleAttribute("data-off", i < 2);
      invite.toggleAttribute("data-off", i < 3);
      // The authored beats land on Daylight, the first switch.
      chooseSkin(["night", "daylight", "daylight", "daylight"][i]);
    } });

    const sl = slide({
      group: "extend", layout: "wide", kicker: "Extending RepoTown",
      title: "Change the skin, not the signal",
      lede: "The manifest says fail, not red. Your skin picks the ink.",
      towns: [t], stage,
      enter(dir) {
        active = true;
        still = false;
        frame.removeAttribute("data-still");
        addEventListener("cracktro:stage-visibility", stageVisibility);
        showWaiting();
        steps.enter(dir);
        followFrame();
      },
      leave() {
        active = false;
        ++generation;
        removeEventListener("cracktro:stage-visibility", stageVisibility);
      },
      notes: "What: Simulated PR #5 already has failing checks; one extension reports it as an alert with the tone fail. Recorded crops show that same alert in all four skins.\nWhy: The extension names a meaning, not a colour; the player's skin decides the ink and the words stay the same. Bars show each fail swatch's contrast against 4.5:1, the minimum RepoTown lifts UI tone inks to; Dark dimmed's red is lifted from 4.4:1.\nWhen: Show Night shift, land on Daylight, add the other two skins, then let someone pick a card to re-skin the live town. Next: stacking extensions into a security desk.",
      extra: {
        stepNav: true,
        steps: steps.steps, onNext: steps.onNext, onPrev: steps.onPrev, describe: steps.describe,
        async still() {
          still = true;
          ++generation;
          t.leave();
          frame.setAttribute("data-still", "");
          showWaiting();
          steps.still();
          await Promise.all([swatches, poster.decode(), ...Object.values(images).map(img => img.decode())]);
        },
      },
    });
    sl.el.classList.add("s-ext-themes");
    // Reset and delayed starts both replace the underlying frame.
    new MutationObserver(records => {
      if (!records.some(record => [...record.addedNodes].some(node => node.nodeName === "IFRAME"))) return;
      // The runtime's Play proxy is visually hidden (1px, clipped) on purpose; it only hands focus back.
      t.el.querySelector(".cr-interactive-frame-activate")?.setAttribute("data-cracktro-overflow", "ignore");
      followFrame();
    }).observe(t.el, { childList: true, subtree: true });
    return sl;
  },
});
