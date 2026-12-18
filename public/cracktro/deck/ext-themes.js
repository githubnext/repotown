window.CracktroDeck.slide({
  id: "ext-themes",
  scope: true,
  css: `
    .s-ext-themes { background: light-dark(#fff, transparent); }
    .s-ext-themes > header h2 { color: light-dark(#1f2328, #f0f6fc); }
    .s-ext-themes > header p { color: light-dark(#424a53, #c9d1d9); }
    .s-ext-themes .s-et-stage { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 10fr); gap: 42px; min-height: 0; align-items: start; }
    .s-ext-themes .s-et-town, .s-ext-themes .s-et-compare { display: grid; gap: 16px; min-width: 0; }
    .s-ext-themes .s-et-label { margin: 0; font: 650 22px/1.3 var(--mono); color: light-dark(#424a53, #c9d1d9); }
    .s-ext-themes .s-et-frame { position: relative; height: 456px; }
    .s-ext-themes .s-et-frame .rt-town { height: 100%; }
    .s-ext-themes .s-et-frame .rt-tools { z-index: 3; }
    .s-ext-themes .s-et-recorded { position: absolute; inset: 0; z-index: 2; margin: 0; pointer-events: none; overflow: hidden;
      border: 2px solid light-dark(#d1d9e0, #3d444d); border-radius: 18px; background: #0d1117; }
    .s-ext-themes .s-et-recorded[hidden] { display: none; }
    .s-ext-themes .s-et-recorded img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .s-ext-themes .s-et-recorded figcaption { position: absolute; left: 18px; bottom: 18px; padding: 8px 12px;
      border-radius: 6px; background: #0d1117; color: #f0f6fc; font: 600 18px/1.2 var(--mono); }
    .s-ext-themes .s-et-frame[data-still] .rt-town { visibility: hidden; }
    .s-ext-themes .s-et-status { margin: 0; font: 550 22px/1.3 var(--sans); color: light-dark(#424a53, #c9d1d9); }
    .s-ext-themes .s-et-picks { display: grid; gap: 10px; }
    .s-ext-themes .s-et-pick { display: grid; grid-template-columns: 196px minmax(0, 1fr) 74px; gap: 14px; align-items: center;
      width: 100%; min-height: 97px; padding: 15px 20px; text-align: left; cursor: pointer;
      border: 2px solid light-dark(#87919c, #6e7681); border-radius: 12px;
      background: var(--swatch-bg, #161b22); color: var(--swatch-fg, #f0f6fc); }
    .s-ext-themes .s-et-pick[aria-pressed="true"] { border-color: light-dark(#1a7f37, #3fb950);
      box-shadow: inset 0 0 0 2px light-dark(#1a7f37, #3fb950); }
    .s-ext-themes .s-et-pick[hidden], .s-ext-themes .s-et-ratio[hidden], .s-ext-themes .s-et-key [hidden] { display: none; }
    .s-ext-themes .s-et-pick:focus-visible { outline: 4px solid light-dark(#0969da, #79c0ff); outline-offset: 3px; }
    .s-ext-themes .s-et-skin { display: grid; gap: 4px; font: 700 24px/1.15 var(--sans); }
    .s-ext-themes .s-et-active { font: 600 15px/1.15 var(--mono); visibility: hidden; }
    .s-ext-themes .s-et-pick[aria-pressed="true"] .s-et-active { visibility: visible; }
    .s-ext-themes .s-et-quote { display: flex; gap: 10px; align-items: center; color: var(--fail-ink, #f85149);
      font: 650 27px/1.17 var(--sans); }
    .s-ext-themes .s-et-cross { flex: 0 0 auto; display: grid; place-items: center; width: 28px; height: 28px;
      border: 2px solid currentColor; border-radius: 50%; font: 700 23px/1 var(--sans); }
    .s-ext-themes .s-et-ratio { text-align: right; font: 620 19px/1.2 var(--mono); }
    .s-ext-themes .s-et-key { margin: 0; font: 550 21px/1.3 var(--sans); color: light-dark(#424a53, #c9d1d9); }
    .s-ext-themes .s-et-key code { font: 650 20px/1.2 var(--mono); color: light-dark(#1f2328, #f0f6fc); }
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
    const status = h("p", { class: "s-et-status", role: "status" });
    const image = h("img", { src: new URL("assets/ext-themes-night.webp", document.baseURI).href, alt: "The Night shift town with the failing-check alert above its map." });
    const recorded = h("figure", { class: "s-et-recorded" }, image,
      h("figcaption", {}, "Recorded town · Night shift"));
    const frame = h("div", { class: "s-et-frame" }, t.el, recorded);
    let active = false;
    let still = false;
    let generation = 0;
    const selectedName = () => SKINS.find(([id]) => id === scenario.theme)[1];

    function showRecorded() {
      recorded.hidden = false;
      status.textContent = still ? "PR #5 · Same starting state in every skin" : `Opening ${selectedName()}…`;
    }

    function followFrame() {
      const request = ++generation;
      if (!active || still || document.body.classList.contains("cracktro-reading")) return;
      showRecorded();
      t.viewer().then(() => {
        if (request !== generation || !active || still) return;
        // The frame may have started loading before the reader chose a different skin.
        t.win().citySim.skin(scenario.theme);
        recorded.hidden = true;
        status.textContent = `${selectedName()} · Live town`;
      });
    }

    function chooseSkin(id) {
      scenario.theme = id;
      for (const card of cards) card.pick.setAttribute("aria-pressed", String(card.id === id));
      const live = t.win()?.citySim;
      if (recorded.hidden && live) {
        live.skin(id);
        status.textContent = `${selectedName()} · Live town`;
      } else if (!still) showRecorded();
    }

    const cards = SKINS.map(([id, name]) => {
      const ratio = h("span", { class: "s-et-ratio" });
      const pick = h("button", { class: "s-et-pick", type: "button", "data-skin": id, "aria-pressed": String(id === scenario.theme),
        onclick: () => chooseSkin(id),
      },
      h("span", { class: "s-et-skin" }, name, h("small", { class: "s-et-active", "aria-hidden": "true" }, "● Selected")),
      h("span", { class: "s-et-quote" }, h("span", { class: "s-et-cross", "aria-hidden": "true" }, "×"), WORDS),
      ratio);
      return { id, pick, ratio };
    });
    const swatches = import("../../engine/modules/render/palette.js").then(({ skins, semanticColors, contrast, rgbHex }) => {
      for (const { id, pick, ratio } of cards) {
        const { tokens, scheme } = skins[id];
        const bg = rgbHex(tokens["--ui-bg"]);
        const ink = semanticColors(key => tokens[key], scheme === "light", bg).fail;
        pick.style.setProperty("--swatch-bg", tokens["--ui-bg"]);
        pick.style.setProperty("--swatch-fg", tokens["--ui-hi"]);
        pick.style.setProperty("--fail-ink", `rgb(${ink.map(x => Math.round(x * 255)).join(", ")})`);
        ratio.textContent = `${contrast(ink, bg).toFixed(1)}:1`;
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
        showRecorded();
      }
    }

    const beat = h("p", { class: "s-et-label" });
    const scope = h("span", {}, " · Ratios measure the fail swatch against each skin’s background.");
    const compare = h("div", { class: "s-et-compare" }, beat,
      h("div", { class: "s-et-picks", role: "group", "aria-label": "Compare the alert and apply a skin to the town" }, cards.map(card => card.pick)),
      h("p", { class: "s-et-key" }, "Extension: ", h("code", {}, '"tone": "fail"'), scope));
    const stage = h("div", { class: "s-et-stage" }, h("div", { class: "s-et-town" },
      h("p", { class: "s-et-label" }, "Simulated · Lantern Lane · PR #5"), frame, status), compare);
    const beats = [
      "Night shift: one alert",
      "Daylight: new ink, same words",
      "Four skins, one instruction",
      "The meaning stays with the words",
    ];
    const steps = stepper(3, { el: stage, describe: beats.slice(1), onStep(i) {
      beat.textContent = beats[i];
      cards.forEach((card, j) => {
        card.pick.hidden = j >= [1, 2, 4, 4][i];
        card.ratio.hidden = i < 3;
      });
      scope.hidden = i < 3;
      chooseSkin(still ? "night" : ["night", "daylight", "contrast", scenario.theme][i]);
    } });

    const sl = slide({
      group: "extend", layout: "wide", kicker: "Extending RepoTown",
      title: "Switch the skin. Keep the warning.",
      lede: "The extension says what happened. The player chooses how it looks.",
      towns: [t], stage,
      enter(dir) {
        active = true;
        still = false;
        frame.removeAttribute("data-still");
        addEventListener("cracktro:stage-visibility", stageVisibility);
        showRecorded();
        steps.enter(dir);
        followFrame();
      },
      leave() {
        active = false;
        ++generation;
        removeEventListener("cracktro:stage-visibility", stageVisibility);
      },
      notes: "What: Four skins resolve the same alert tone for a failing check on simulated PR #5.\nWhy: The extension asks for fail, not a red paint value; the player picks the skin and the same words say what needs doing.\nWhen: Compare Night shift to Daylight and High contrast, then pick a skin in the live town. Leave on the idea that an extension supplies a cue, not the whole workspace.",
      extra: {
        stepNav: true,
        steps: steps.steps, onNext: steps.onNext, onPrev: steps.onPrev, describe: steps.describe,
        async still() {
          still = true;
          ++generation;
          t.leave();
          frame.setAttribute("data-still", "");
          showRecorded();
          steps.still();
          await Promise.all([swatches, image.decode()]);
        },
      },
    });
    sl.el.classList.add("s-ext-themes");
    // Reset and delayed starts both replace the underlying frame.
    new MutationObserver(records => {
      if (records.some(record => [...record.addedNodes].some(node => node.nodeName === "IFRAME"))) followFrame();
    }).observe(t.el, { childList: true, subtree: true });
    return sl;
  },
});
