import { advance, trials } from "../studies/study.js";
import { greenStormTown } from "../studies/green-storm-town.js";
import recipe from "../studies/green-storm.json" with { type: "json" };

const runs = trials(recipe, new URL("../studies/green-storm.json", import.meta.url));
const names = { "fail-fast": "Stop", "one-immediate": "Retry once", adaptive: "Guarded" };
const lessons = [
  { title: "Quiet", town: "quiet", next: "Raise load to 16 PRs" },
  { title: "Rush", town: "rush", next: "Apply guardrails" },
  { title: "Guarded rush", town: "rush", guarded: true, next: "Try an unseen town" },
  { title: "New town", town: "transfer", guarded: true },
];

window.CracktroDeck.slide({
  id: "com-green-storm",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 760px 1fr; }
    .rt-side { padding: 6px; gap: 14px; font-size: 23px; }
    .rt-side .rt-note { font-size: 21px; }
    .rt-table th, .rt-table td { padding: 9px 5px; text-align: right; }
    .rt-table th { font-size: 17px; }
    .rt-table th:first-child { text-align: left; }
    .rt-table td { font: 600 22px/1.4 var(--mono); }
    .rt-table td:nth-child(3) { background: var(--rt-panel); }
    .rt-tags { gap: 14px; }
    [role=status] { font-weight: 700; }
    .rt-side > button { align-self: flex-start; }
    .rt-side [hidden], .rt-side p:empty { display: none; }
  `,
  build({ h, slide, town, table, button }) {
    const { steps } = recipe;
    const sims = {};
    const t = town({
      title: "Live town · second row", flags: ["cityTime"],
      hint: "Play to inspect a pull request. Shift+Esc returns to the experiment.",
    });
    t.resetButton.remove();
    const status = h("p", { role: "status", tabindex: "-1" });
    const intro = h("p");
    const next = button("Step 1 hour", null, { onclick: () => run(1) });
    const finish = button("Finish", null, { class: "rt-btn rt-primary", onclick: () => run(steps - step) });
    const reset = button("Reset", "reset", { onclick: () => start(0) });
    const results = table(["Policy", "First", "Now", "Runs", "Busy", "Wait", "Triage", "Reviews"],
      [Array(8).fill("–"), Array(8).fill("–")]);
    results.setAttribute("aria-label", "Worker results for two policies at the same cutoff");
    const evidence = h("p");
    const feedback = h("p", { "aria-live": "polite" });
    const answers = h("div", { class: "rt-tags", role: "group", "aria-label": "Diagnose the most common first failure" },
      ["Retry a flake", "Back off together", "Fix the code"].map((label, i) => button(label, null, { onclick: () => answer(i) })));
    const proceed = button("", null, { class: "rt-btn rt-primary", onclick: () => start(index + 1) });
    let index, step, active, observed;
    function prepare(n) {
      index = n;
      const { town, guarded } = lessons[n];
      const seed = recipe.seeds[town === "transfer" ? 1 : 0];
      const policies = guarded ? ["one-immediate", "adaptive"] : ["fail-fast", "one-immediate"];
      for (const [i, policy] of policies.entries()) {
        const { model, config } = runs.find(r => r.seed === seed && r.config.town === town && r.config.policy === policy);
        sims[`arm${i}`] = { model, seed, config };
        results.tBodies[0].rows[i].cells[0].textContent = names[policy];
      }
      const config = greenStormTown(seed, sims.arm1.config);
      const { runnerSlots, recovery } = config.game.simulation;
      intro.textContent = `${config.data.pulls.length} PRs · ${runnerSlots} runners · ${config.data.people.length} reviewers also investigate failures. ` +
        (guarded ? `Guarded: ${recovery.budget} retries total. Wait about ${recovery.backoffSeconds / 60} minutes before retrying. Set aside failures under load and escalate unsafe work.` :
          "After triage, stop or retry once without delay. Predict the extra runs.");
      t.setVariant({ config });
    }
    function clear() {
      step = 0;
      active = observed = null;
      next.disabled = finish.disabled = true;
      proceed.hidden = answers.hidden = true;
      evidence.textContent = feedback.textContent = "";
      status.textContent = "Loading matched workers and live town…";
      for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
    }
    function start(n) {
      clear();
      prepare(n);
      out.sims.open();
      status.focus();
    }
    function answer(i) {
      const { flakes, incidents, code } = observed;
      const counts = [flakes, incidents.length, code];
      if (counts[i] !== Math.max(...counts)) {
        feedback.textContent = "Try again. Count first failures, not reruns.";
        return;
      }
      answers.hidden = true;
      feedback.textContent = [
        "Right. A flaky test can pass unchanged. A green rerun hides that first failure, not the cost.",
        "Right. These PRs share an outage. Use backoff to spread out retries and cap the team’s budget.",
        "Right. These deterministic failures need a change. No repairer is assigned; reruns alone cannot fix them.",
      ][i];
      if (!lessons[index].next) {
        feedback.textContent += " Transfer complete.";
        reset.focus();
      } else showNext();
    }
    function showNext() {
      proceed.textContent = lessons[index].next;
      proceed.hidden = false;
      proceed.focus();
    }
    function display(frames) {
      step = frames[0].position.step;
      const lesson = lessons[index];
      status.textContent = `${lesson.title} · worker seed ${sims.arm1.seed} · step ${step}/${steps} · ${9 + step}:00`;
      const minutes = seconds => Math.round(seconds / 60);
      for (const [i, { state: s }] of frames.entries()) {
        const green = value => s.completed ? `${value}/${s.completed}` : "–";
        const values = [green(s.first), green(s.green), s.attempts, minutes(s.execution), minutes(s.runnerWait), minutes(s.investigation), s.reviews];
        values.forEach((value, j) => { results.tBodies[0].rows[i].cells[j + 1].textContent = value; });
      }
      observed = frames[1].state;
      const { flakes, incidents, code, quarantined, escalated, remaining } = observed;
      evidence.textContent = step ? `First failures: ${flakes} flakes · ${code} code defects · ${incidents.length} incident hits` +
        (incidents.length ? ` (${[...new Set(incidents)].join(", ")}).` : ".") : "Step or finish to reveal the first failures.";
      next.disabled = finish.disabled = step === steps;
      if (step !== steps) return;
      if (lesson.guarded && lesson.town === "rush") {
        feedback.textContent = `${remaining} retries left · ${quarantined} quarantined · ${escalated} escalated. Compare runs saved with PRs still red. Quarantine is not a pass.`;
        showNext();
      } else {
        evidence.textContent += " Which response fits the largest group?";
        answers.hidden = false;
        answers.firstElementChild.focus();
      }
    }
    async function run(count) {
      const visit = active;
      next.disabled = finish.disabled = true;
      try {
        const frames = await Promise.all(visit.map(sim => advance(sim, count)));
        if (active !== visit) return;
        const viewer = await t.viewer();
        if (active !== visit || viewer !== t.win()?.town?.viewer) return;
        const board = viewer.world.playbooks;
        const target = (9 + frames[1].position.time) * 3600;
        t.win().RepoTown.advanceTime("town", { game: (target - board.room().now) * 20 / 86400 });
        if (board.room().now !== target) throw new Error("Town missed the observation time");
        display(frames);
      } catch (error) {
        if (active === visit) status.textContent = `Replay failed: ${error.message}. Reset to retry.`;
      }
    }
    prepare(0);
    const out = slide({
      group: "communities", kicker: "Green Storm · Synthetic experiment",
      title: "Green checks can hide a retry storm",
      lede: "If more pull requests turn green, did the tests get more reliable? Watch the runners and the review team.",
      notes: "What: Compare first passes with green checks at the cutoff in a synthetic town.\nWhy: A rerun can hide a failure while consuming scarce runner and reviewer time.\nWhen: Diagnose the rush, try a budget and backoff, then choose a response in a different town.",
      towns: [t],
      side: [
        intro, status, h("div", { class: "rt-tags" }, next, finish, reset), results,
        h("p", { class: "rt-note" }, "First and Now count green PRs among completed first checks. Runs include queued attempts. Runner time, queue wait and human triage are total minutes."),
        evidence, answers, feedback, proceed,
      ],
      enter: clear,
      leave() { clear(); prepare(0); },
    });
    return window.CracktroSim.attach(out, {
      sims, autostart: false,
      ready(handles) {
        active = [handles.arm0, handles.arm1];
        if (active.some(sim => sim.status === "FAILED" || sim.closed)) {
          status.textContent = "Green Storm unavailable. Reset to retry.";
          return;
        }
        run(0);
      },
    });
  },
});
