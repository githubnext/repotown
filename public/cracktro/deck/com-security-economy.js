// Illustrative: the town shows a shared dependency, not events from the synthetic market.
import recipe from "../studies/security-economy.json" with { type: "json" };
import { advance, trials } from "../studies/study.js";

const recipeURL = new URL("../studies/security-economy.json", import.meta.url);
const { arm, model, seed, config, steps } = trials(recipe, recipeURL)
  .find(run => run.arm === "Flat" && run.seed === 7);

window.CracktroDeck.slide({
  id: "com-security-economy",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#116329, #7ee787);
      --rt-blue: light-dark(#0969da, #79c0ff); --rt-orange: light-dark(#bc4c00, #ffa657);
      background: light-dark(#fff, transparent); }
    .cr-lede { color: var(--rt-muted); }
    .rt-body { grid-template-columns: 770px 1fr; gap: 32px; }
    .rt-side { gap: 12px; font-size: 24px; padding: 8px; background: var(--rt-panel-2); border-radius: 16px; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); background: var(--rt-panel); }
    .rt-side .rt-note { font-size: 21px; line-height: 1.3; }
    .bill { padding: 14px 24px; background: var(--rt-panel); border-radius: 16px; }
    .bill p { display: flex; justify-content: space-between; align-items: baseline; }
    .bill b, .clock { font: 600 21px/1.4 var(--mono); }
    .bill .total, .total b { font-size: 30px; font-weight: 700; }
    .split { display: flex; height: 34px; gap: 3px; margin: 12px 0; background: var(--rt-line); }
    .split i { flex: 0 0 0; }
    .split i:first-child, .paid::before { background: var(--rt-blue); }
    .split i:last-child, .left::before { background: var(--rt-orange); }
    .paid::before, .left::before { content: ""; width: 16px; height: 16px; margin-right: 12px; }
    .bill p b { margin-left: auto; }
    .bill .pending { margin-top: 10px; border-top: 2px solid var(--rt-line); padding-top: 8px; }
    @media (prefers-reduced-motion: no-preference) { .split i { transition: flex-grow .18s; } }
    @media (forced-colors: active) { .split i { background: CanvasText !important; } }
  `,
  build({ h, slide, town, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the library issue. Which apps depend on it? Shift+Esc returns here.",
      config: {
        data: {
          name: "demo/receipt-kit", host: false,
          issues: [{ id: "receipts", number: 1, state: "open", title: "Receipts fail after the library update",
            body: "A grocer, a florist and a café all use receipt-kit at checkout. The same update broke receipts in all three apps. Each shop needs to restore its own orders." }],
          pulls: [{ id: "fix", number: 2, state: "open", title: "Restore the previous receipt format",
            body: "Fix the shared library. The shops still have to recover the missing receipts.", closes: "receipts" }],
        },
        game: { game: "town", seed: "receipt-kit" }, view: { select: "receipts" },
      },
    });
    t.resetButton.remove();
    const clock = h("p", { class: "clock" });
    const status = h("p", { role: "status", "aria-live": "polite", "aria-atomic": "true" });
    const recorded = h("p", { class: "rt-note" }, h("b", {}, "Recorded study · 8 paired markets. "),
      "Flat-rate insurers paid 758 credits on average. Over five years, damage averaged 459 credits more with Flat than with self-insurance (95% paired bootstrap interval: 308 to 619 more).");
    const question = `Who bears more of the damage after ${steps} quarters?`;
    const outcomes = {
      Insurers: "Insurers bear more.",
      "Everyone else": "Everyone else bears more.",
      Tie: "It’s a tie.",
    };
    let prediction, running, timer;
    const choices = Object.keys(outcomes).map(label => button(label, null, { onclick() {
      prediction = label;
      choices.forEach(b => b.setAttribute("aria-pressed", String(b.textContent === label)));
      step.disabled = run.disabled = false;
      status.textContent = "Step one quarter or Run to the end. Watch what happens when a claim gets paid.";
    } }));
    const step = button("Step", null, { title: "Advance one quarter", onclick: () => play(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick() {
      if (running) stop("Stopped. Rerun starts the same market over with your prediction.");
      else if (out.sims.sims) play(true);
      else restart(true);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    const amounts = ["loss", "transferred", "retained", "pending"];
    const values = Object.fromEntries(amounts.map(key => [key, h("b")]));
    const bars = ["transferred", "retained"].map(() => h("i", { class: "cr-motion", "data-cr-chart-mark": "" }));
    const bill = h("div", { class: "bill", "data-cr-chart": "security-economy" },
      h("p", { class: "total" }, "Total damage in credits", values.loss),
      h("div", { class: "split", "aria-hidden": "true" }, bars),
      h("p", { class: "paid" }, "Insurers paid", values.transferred),
      h("p", { class: "left" }, "Everyone else: operators, customers and suppliers", values.retained),
      h("p", { class: "pending rt-note" }, "Pending claims · not a payout", values.pending));
    const link = (text, href) => h("a", { class: "rt-btn", href, target: "_blank", rel: "noopener" }, text);

    function clear(replay = false) {
      clearTimeout(timer);
      running = replay;
      recorded.hidden = true;
      if (!replay) prediction = null;
      for (const b of choices) {
        b.disabled = true;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      step.disabled = run.disabled = true;
      run.textContent = "Run";
      clock.textContent = `Worker rerun · ${arm} · seed ${seed} · starting…`;
      status.textContent = replay ? "Replaying the same market." : "Make a prediction before you run the market.";
      for (const value of Object.values(values)) value.textContent = "—";
      for (const bar of bars) bar.style.flexGrow = "0";
    }
    function restart(replay) {
      clear(replay);
      t.reset();
      out.sims.open().catch(failed);
    }
    function stop(message) {
      clearTimeout(timer);
      running = false;
      out.sims.close();
      step.disabled = true;
      run.disabled = false;
      run.textContent = "Rerun";
      status.textContent = message;
    }
    function failed(error) {
      stop(`Worker error: ${error.message}. Reset to retry.`);
      clock.textContent = "Worker unavailable";
      run.disabled = true;
    }
    function play(continuous) {
      running = continuous;
      step.disabled = true;
      run.disabled = !running;
      run.textContent = running ? "Stop" : "Run";
      for (const b of choices) b.disabled = true;
      if (running) status.textContent = "Watch the split. Payouts move money, but they don’t undo the damage.";
      next(out.sims.sims.study);
    }
    async function next(study) {
      try {
        const { state } = await advance(study, 1);
        if (study !== out.sims.sims?.study) return;
        const { quarter, transferred, retained } = state;
        if (!Number.isInteger(quarter) || !amounts.every(key => Number.isFinite(state[key]))) {
          throw new Error("Missing quarterly totals");
        }
        clock.textContent = `Worker rerun · ${arm} · seed ${seed} · quarter ${quarter}/${steps}`;
        for (const key of amounts) values[key].textContent = String(state[key]);
        bars[0].style.flexGrow = String(transferred);
        bars[1].style.flexGrow = String(retained);
        if (quarter === steps) {
          recorded.hidden = false;
          const answer = transferred === retained ? "Tie" : transferred > retained ? "Insurers" : "Everyone else";
          const verdict = answer === prediction ? "You called it!" : `You picked ${prediction}.`;
          stop(`${verdict} ${outcomes[answer]} Payouts shift the cost, not the damage.`);
        } else if (running) {
          timer = setTimeout(() => next(study), 300);
        } else {
          step.disabled = run.disabled = false;
          status.textContent = `Quarter ${quarter}: insurers have paid ${transferred} credits. Everyone else still bears ${retained}.`;
        }
      } catch (error) {
        if (study === out.sims.sims?.study) failed(error);
      }
    }
    const out = slide({
      group: "communities", kicker: "The Security Economy · Synthetic study",
      title: "One library breaks. Who pays?",
      lede: "Several shops using the library file claims at once. Who’s still out of pocket?",
      towns: [t],
      side: [
        h("b", {}, question),
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, choices),
        clock,
        h("div", { class: "rt-tags" }, step, run, reset),
        bill, status, recorded,
        h("div", { class: "rt-tags" }, link("Trace a claim ↗", "../security-economy.html"),
          link("Study catalog ↗", "../studies.html#security-economy")),
      ],
      enter: () => clear(),
      leave: () => clearTimeout(timer),
      notes: `What: A prediction challenge splits synthetic damage between insurance payouts and what operators, customers and suppliers bear together. The remaining loss is not the operators’ loss alone. The town illustrates a shared dependency on its own clock.
Why: One update can hurt several users at once. A pending claim isn’t cash, and even a paid claim doesn’t undo the damage.
When: Inspect the issue, predict which side bears more and step through the flat-rate market. Compare that one seed with eight synthetic pairs, not with real insurers.`,
    });
    clear();
    return window.CracktroSim.attach(out, {
      sims: { study: { model, seed, config } }, autostart: false,
      ready({ study }) {
        if (study.status !== "READY") return failed(study.error ?? new Error("Could not start the market"));
        clock.textContent = `Worker rerun · ${arm} · seed ${seed} · quarter 0/${steps}`;
        if (running) play(true);
        else for (const b of choices) b.disabled = false;
      },
    });
  },
});
