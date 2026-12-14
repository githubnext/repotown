window.CracktroDeck.slide({
  id: "dev-priorities",
  css: `
    .rt.rt-narrow.s-dev-priorities .rt-body { grid-template-columns: 900px 1fr; }
    .s-dev-priorities .rt-side { gap: 10px; min-height: 0; }
    .s-dev-priorities .s-dp-h { margin: 0; color: var(--rt-muted); font: 600 18px/1.3 var(--mono); }
    .s-dev-priorities .s-dp-controls { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px 16px; margin: 0; padding: 8px 12px;
      border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); }
    .s-dev-priorities .s-dp-ctl { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 0 8px; }
    .s-dev-priorities .s-dp-ctl label { color: var(--rt-fg); font: 600 18px/1.25 var(--sans); }
    .s-dev-priorities .s-dp-ctl output { color: var(--rt-fg); font: 700 20px/1.2 var(--mono); min-width: 3ch; text-align: right; }
    .s-dev-priorities .s-dp-ctl input[type=range] { grid-column: 1 / -1; width: 100%; accent-color: var(--rt-blue); height: 24px; margin: 0; }
        .s-dev-priorities .s-dp-check { display: flex; align-items: center; gap: 8px; color: var(--rt-fg); font: 600 18px/1.25 var(--sans); }
    .s-dev-priorities .s-dp-check input { width: 22px; height: 22px; accent-color: var(--rt-blue); }
    .s-dev-priorities .s-dp-formula { margin: 0; color: var(--rt-fg); font: 500 18px/1.4 var(--mono); }
    .s-dev-priorities .s-dp-formula b { color: var(--rt-yellow); }
    .s-dev-priorities .s-dp-grid { display: grid; grid-template-columns: 330px 1fr; gap: 12px; min-height: 0; }
    .s-dev-priorities .s-dp-rank { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; align-content: start; }
    .s-dev-priorities .s-dp-rank button { width: 100%; display: grid; grid-template-columns: 34px 1fr auto; gap: 8px; align-items: center; text-align: left;
      padding: 6px 10px; border: 2px solid var(--rt-line); border-radius: 10px; background: var(--rt-panel); color: var(--rt-fg);
      font: 500 18px/1.25 var(--sans); cursor: pointer; }
    .s-dev-priorities .s-dp-rank button[aria-pressed="true"] { border-color: var(--rt-blue); box-shadow: inset 0 0 0 1px var(--rt-blue); }
    .s-dev-priorities .s-dp-rank button:focus-visible { outline: 3px solid var(--rt-fg); outline-offset: 2px; }
    .s-dev-priorities .s-dp-rank .n { font: 700 20px/1 var(--mono); color: var(--rt-muted); }
    .s-dev-priorities .s-dp-rank .sc { font: 700 20px/1 var(--mono); }
    .s-dev-priorities .s-dp-rank .pick { color: var(--rt-green); font-weight: 700; }
    .s-dev-priorities .s-dp-rank small { display: block; color: var(--rt-muted); font: 400 18px/1.2 var(--mono); }
    .s-dev-priorities .s-dp-chart { border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); padding: 6px 10px; }
    .s-dev-priorities .s-dp-chart svg { display: block; width: 100%; height: auto; }
    .s-dev-priorities .s-dp-chart svg text { font: 600 18px var(--mono); fill: var(--rt-fg); }
    .s-dev-priorities .s-dp-chart svg .lab { fill: var(--rt-muted); font-weight: 500; }
    .s-dev-priorities .s-dp-chart svg g[tabindex]:focus { outline: none; }
    .s-dev-priorities .s-dp-chart svg g[tabindex]:focus rect.hit, .s-dev-priorities .s-dp-chart svg g[tabindex]:hover rect.hit { stroke: var(--rt-fg); stroke-width: 2; }
    .s-dev-priorities .s-dp-why { margin: 4px 0 0; min-height: 2.6em; color: var(--rt-fg); font: 400 18px/1.3 var(--sans); }
    .s-dev-priorities .s-dp-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-dev-priorities .s-dp-row .rt-btn { padding: 5px 12px; }
    .s-dev-priorities .s-dp-log { margin: 0; color: var(--rt-fg); font: 500 18px/1.35 var(--mono); flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .s-dev-priorities .s-dp-note { margin: 0; color: var(--rt-muted); font: 400 18px/1.35 var(--sans); }
    .s-dev-priorities .s-dp-note code { color: var(--rt-fg); font: 500 18px/1.2 var(--mono); }
    .s-dev-priorities .s-dp-note .rt-tag { vertical-align: middle; }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, tag, button } = k;

    const SEED = "dev-priorities";
    const data = {
      name: "demo/priorities",
      branch: { name: "main", status: "success" },
      issues: [
        { id: "i1", number: 1, title: "Stop logging session tokens", state: "open", labels: ["security"], work: { domain: "api", priority: "security" } },
        { id: "i2", number: 2, title: "Add a dark theme", state: "open", labels: ["enhancement"], work: { domain: "ui", priority: "ux" } },
      ],
      pulls: [
        { id: "p1", number: 11, title: "Tidy the settings page", state: "open", checks: "success", review: "pending", author: "mona", size: 60,
          work: { domain: "ui", authorId: "mona", head: "h1" } },
        { id: "p2", number: 12, title: "Rewrite the billing API", state: "open", checks: "success", review: "pending", author: "copilot", size: 640,
          work: { domain: "api", head: "h2" } },
      ],
      people: [
        { id: "ducky", avatar: "ducky", label: "Ducky", script: "idle" },
        { id: "mona", avatar: "mona", label: "Mona", script: "idle" },
      ],
    };
    const RULE = { review: 5, code: 7 };
    const knobs = [
      { key: "review", label: "town.review priority", min: -20, max: 30, value: RULE.review },
      { key: "code", label: "town.code priority", min: -20, max: 30, value: RULE.code },
      { key: "minimumScore", label: "minimum score", min: -10, max: 30, value: 0 },
      { key: "ui", label: "affinity: ui", min: -10, max: 10, value: 0 },
      { key: "api", label: "affinity: api", min: -10, max: 10, value: 0 },
      { key: "riskAversion", label: "risk aversion", min: 0, max: 10, value: 1 },
    ];
    const state = Object.fromEntries(knobs.map(n => [n.key, n.value]));
    state.buddy = true;

    const binding = key => state[key] === RULE[key] ? "ducky" : { id: "ducky", priority: state[key] };
    function config() {
      return {
        data,
        game: { game: "town", seed: SEED, simulation: { meetings: [], requiredReviewers: 1, developers: {
          ducky: { skills: { ui: 85, api: 80 }, team: "web", buddies: state.buddy ? ["mona"] : [],
            affinity: { ui: state.ui, api: state.api }, riskAversion: state.riskAversion, minimumScore: state.minimumScore },
          mona: { skills: { ui: 80, api: 85 }, team: "web" },
        } } },
        playbooks: [{ manifest: "town.review", developers: [binding("review")] }, { manifest: "town.code", developers: [binding("code")] }],
        view: { sound: false, minimap: false, motion: false },
      };
    }

    const t = town({ title: "demo/priorities", flags: ["cityTime"], config: config(),
      hint: `Seed "${SEED}" never changes. Each control rebuilds config and reloads the town; the clock is paused at Monday 09:00.` });

    const logEl = h("p", { class: "s-dp-log", role: "status" }, "Loading…");
    const log = text => { logEl.textContent = text; };
    const ctl = n => {
      const id = `s-dp-${n.key}`;
      const out = h("output", { for: id }, String(n.value));
      const input = h("input", { type: "range", id, min: String(n.min), max: String(n.max), step: "1", value: String(n.value),
        "aria-label": `Ducky ${n.label}` });
      input.addEventListener("input", () => { out.textContent = input.value; state[n.key] = Number(input.value); schedule(); });
      return h("div", { class: "s-dp-ctl" }, h("label", { for: id }, n.label), out, input);
    };
    const buddy = h("input", { type: "checkbox", id: "s-dp-buddy" });
    buddy.checked = true;
    buddy.addEventListener("change", () => { state.buddy = buddy.checked; schedule(); });
    const controls = h("fieldset", { class: "s-dp-controls", "aria-label": "Ducky's priorities and preferences" }, ...knobs.map(ctl));

    let timer = 0;
    function schedule() {
      clearTimeout(timer);
      log("Rebuilding config…");
      timer = setTimeout(() => { picked = null; t.setVariant({ config: config() }); read(); }, 450);
    }

    const TERMS = [
      ["base", "base priority", "Rule priority (review 5, code 7) or Ducky's personal override."],
      ["preference", "preference", "Seeded draw from the rule's preferenceOffset (−3, 0, +3 at 20/60/20%). Same seed, same draw."],
      ["affinity", "affinity", "Ducky's affinity for the work's domain (ui or api). Willingness, not skill."],
      ["relationship", "relationship", "Review only: +4 if the author is a buddy, +2 if a teammate."],
      ["urgency", "urgency", "work.priority: security +6, maintenance +2 (default), ux 0."],
      ["risk", "− risk", "Review only: riskAversion × (size multiplier − 1 + 2 if conflicts). 640 lines → ×4."],
      ["switching", "− switching", "switchCost when taking a delegation while busy. 0 here."],
      ["maintenance", "maintenance", "Refactor strategy only: debt benefit ÷ 10, bounded −5 to +10."],
      ["rewardRate", "600·coins/min", "Pay per expected occupied minute: review 2 coins, code 5 coins."],
    ];
    const why = h("p", { class: "s-dp-why", "aria-live": "polite" }, "Focus a bar to see where its number comes from.");
    const chart = h("div", { class: "s-dp-chart" });
    const rank = h("ol", { class: "s-dp-rank", "aria-label": "Ducky's ranked offers" });
    let offers = [], picked = null, choice = null;
    const label = o => `${o.action} ${o.target.startsWith("p") ? "PR #" + o.target.slice(1) : "#" + o.target.slice(1)}`;
    const fmt = n => (n < 0 ? "−" : n > 0 ? "+" : "") + (Math.round(Math.abs(n) * 10) / 10);
    const titles = Object.fromEntries([...data.issues, ...data.pulls].map(x => [x.id, x.title]));

    function draw(o) {
      if (!o) { chart.replaceChildren(h("p", { class: "s-dp-note" }, "No offer clears Ducky's minimum score, so Ducky stays idle.")); return; }
      const rows = TERMS.filter(([key]) => key in o.parts || key === "maintenance" && false);
      const vals = rows.map(([key]) => o.parts[key]);
      const W = 530, L = 170, R = 70, RH = 28, top = 4, max = Math.max(8, ...vals.map(Math.abs), Math.abs(o.score));
      const zero = L + (W - L - R) / 2, unit = (W - L - R) / 2 / max;
      const items = [...rows.map(([key, name, text], i) => [name, vals[i], text]), ["= score", o.score, `Sum of the terms. Ducky takes the top offer it is free for; below the minimum score (${state.minimumScore}) it refuses.`]];
      const H = top + items.length * RH + 6;
      const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": `Score breakdown for ${label(o)}` },
        s("defs", {}, s("pattern", { id: "s-dp-hatch", width: "8", height: "8", patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
          s("rect", { width: "8", height: "8", fill: "#f8514933" }), s("line", { x1: "0", y1: "0", x2: "0", y2: "8", stroke: "#f85149", "stroke-width": "4" }))),
        s("line", { x1: String(zero), y1: "0", x2: String(zero), y2: String(H), stroke: "#9198a1", "stroke-width": "2" }),
        ...items.map(([name, v, text], i) => {
          const y = top + i * RH, total = i === items.length - 1, w = Math.abs(v) * unit;
          const x = v >= 0 ? zero : zero - w;
          const g = s("g", { tabindex: "0", role: "img", "aria-label": `${name} ${fmt(v)}. ${text}` },
            s("rect", { class: "hit", x: "0", y: String(y), width: String(W), height: String(RH - 2), fill: "transparent", rx: "6" }),
            total ? s("line", { x1: "8", y1: String(y), x2: String(W - 8), y2: String(y), stroke: "#3d444d", "stroke-width": "2" }) : null,
            s("text", { class: total ? "" : "lab", x: "8", y: String(y + 20) }, name),
            s("rect", { x: String(x), y: String(y + 5), width: String(Math.max(w, 1)), height: String(RH - 12), rx: "3",
              fill: v >= 0 ? (total ? "#4493f8" : "#3fb950") : "url(#s-dp-hatch)", stroke: v >= 0 ? "none" : "#f85149" }),
            s("text", { x: String(W - 6), y: String(y + 20), "text-anchor": "end" }, fmt(v)));
          const show = () => { why.textContent = `${name}: ${text}`; };
          g.addEventListener("focus", show); g.addEventListener("mouseenter", show);
          return g;
        }));
      chart.replaceChildren(h("p", { class: "s-dp-h" }, `${label(o)} · ${o.expectedMinutes} expected min · ${o.pay} coins`), svg);
    }
    function render(status) {
      offers = status?.todo ?? [];
      choice = status && !status.reason && !status.doing ? offers[0] ?? null : null;
      const sel = offers.find(o => o.target === picked) ?? choice ?? offers[0] ?? null;
      picked = sel?.target ?? null;
      const refused = status?.rejected?.filter(r => r.reason === "Below willingness threshold") ?? [];
      rank.replaceChildren(...offers.map((o, i) => h("li", {}, h("button", { type: "button",
        "aria-pressed": String(o === sel), "aria-label": `${i + 1}. ${label(o)}, score ${fmt(o.score)}${o === choice ? ", Ducky's choice" : ""}. Show breakdown.`,
        onclick: () => { picked = o.target; render(status); t.run(v => { v.select(o.target); }); } },
        h("span", { class: "n" }, `${i + 1}.`),
        h("span", {}, label(o), o === choice ? h("span", { class: "pick" }, " ✓ chosen") : null, h("small", {}, titles[o.target])),
        h("span", { class: "sc" }, fmt(o.score))))),
        ...refused.map(r => h("li", {}, h("p", { class: "s-dp-note" }, `✗ ${label({ action: r.rule.split("/").pop(), target: r.target })}: below minimum score`))));
      if (status && !offers.length && !refused.length) rank.append(h("li", {}, h("p", { class: "s-dp-note" }, `Idle: ${status.reason ?? "no offers"}`)));
      draw(sel);
    }
    function read() {
      return t.run(v => {
        const st = v.world.playbooks.status("ducky");
        render(st);
        const c = st?.todo?.[0];
        log(st?.doing ? `Doing: ${st.doing.action} ${st.doing.target} (score ${fmt(st.doing.score)})` :
          c && !st.reason ? `board.status("ducky") → would choose ${label(c)} at ${fmt(c.score)}` : `board.status("ducky") → ${st?.reason ?? "no status"}`);
        v.select("ducky"); v.focus("ducky");
      });
    }
    const claim = () => t.run((v, w) => {
      w.RepoTown.advanceTime("town", { game: 1 });
      const ev = v.world.playbooks.snapshot()?.trace.filter(e => e.type === "claimed" && e.owner === "ducky").at(-1);
      if (!ev) { log("No claim: Ducky stayed idle."); return; }
      const sum = Object.entries(ev.parts).map(([k2, n]) => `${k2} ${fmt(n)}`).join(", ");
      log(`trace: claimed ${label(ev)} · score ${fmt(ev.score)} (${sum})`);
      v.select(ev.target); v.focus(ev.target);
    });

    const sl = slide({
      group: "developers",
      kicker: "Programming the developers · priorities and preferences",
      title: "A resident takes the offer with the highest score, and every term is a dial",
      lede: "Turn one of Ducky's dials: the town reloads with the same seed and shows what Ducky would pick, and why.",
      layout: "narrow",
      side: [
        h("div", { class: "s-dp-row" }, tags("implemented", "simulated"), h("label", { class: "s-dp-check" }, buddy, "Mona is Ducky's buddy")),
        controls,
        h("p", { class: "s-dp-note" }, "Priorities → ", h("code", {}, "config.playbooks[].developers"), "; the rest → ", h("code", {}, "game.simulation.developers.ducky")),
        h("p", { class: "s-dp-formula", "aria-label": "score equals base priority plus preference plus affinity plus relationship plus urgency minus risk minus switching cost plus maintenance plus 600 times coins divided by expected occupied minutes" },
          h("b", {}, "score"), " = base + preference + affinity + relationship + urgency − risk − switching + maintenance + ", h("b", {}, "600 · coins ÷ expected min")),
        h("div", { class: "s-dp-grid" }, rank, h("div", {}, chart, why)),
        h("div", { class: "s-dp-row" }, button("Let Ducky choose (+1 h)", "play", { "aria-label": "Advance the town one simulated hour so Ducky claims its top offer", onclick: claim }), logEl),
      ],
      towns: [t],
      stateButtons: () => rank.querySelectorAll("button"),
      restoreOverview: () => { picked = null; read(); },
      enter: () => { picked = null; read(); },
      leave: () => { clearTimeout(timer); },
      notes: "Synthetic town demo/priorities with seed dev-priorities: two open issues (a security fix on the API and a UX dark theme) and two green pull requests (a small UI change by Mona and a 640-line billing API rewrite by Copilot). Ducky holds the town.review and town.code starter playbooks. The sliders set Ducky's personal priority for each playbook, the minimum score, the affinity for the UI and API domains and the risk aversion; the checkbox makes Mona a buddy. Each change rebuilds the URL configuration and reloads the town with the same seed, then reads the board's status for Ducky: the ranked offers and the engine's score parts. The formula is base priority plus preference plus affinity plus relationship plus urgency minus risk minus switching cost plus maintenance plus 600 times coins over expected occupied minutes. With defaults both issues score about 15, reviewing Mona's PR about 11 and the large API rewrite about 2. Raising the review priority, adding UI affinity or keeping Mona as buddy moves the review up; raising the minimum score can leave Ducky idle. Let Ducky choose advances one simulated hour and reads the claim from the engine trace. All values are simulated.",
    });
    sl.el.classList.add("s-dev-priorities");
    return sl;
  },
});
