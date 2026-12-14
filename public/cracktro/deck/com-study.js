window.CracktroDeck.slide({
  id: "com-study",
  css: `
    .s-com-study .rt-body { grid-template-columns: 650px 1fr; }
    .s-com-study .rt-side { font-size: 23px; gap: 16px; }
    .s-com-study .rt-tags { align-items: center; gap: 14px; }
    .s-com-study .rt-side .rt-btn { padding: 10px 16px; }
    .s-com-study caption { text-align: left; font-weight: 700; margin-bottom: 8px; }
    .s-com-study .rt-table :is(th,td) { text-align: center; white-space: nowrap; }
    .s-com-study .rt-table td { font: 600 22px/1.4 var(--mono); }
    .s-com-study .rt-table td:last-child { color: var(--rt-accent, var(--rt-fg)); }
    .s-com-study [role=status] { padding: 12px 16px; background: var(--rt-panel); border-radius: 12px; }
    .s-com-study .rt-side .rt-note { font-size: 21px; }
  `,
  build: ({ h, slide, town, data, button, tag, table }) => {
    const seeds = [1, 2, 3];
    const people = data.people(4, i => ({ label: ["Ada", "Bo", "Cy", "Dee"][i], script: "idle" }));
    const developers = people.map(p => p.id);
    const backlog = {
      name: "demo/shared-form", people,
      pulls: data.pulls(8, i => ({
        title: `Form field ${i + 1}`, author: "copilot", checks: "success", size: 40,
        work: { domain: "ui", regions: ["form"] },
      })),
    };
    const config = (seed, conflictPercent) => ({
      data: backlog,
      game: { game: "town", seed, simulation: {
        conflictPercent, meetings: [],
        developers: Object.fromEntries(developers.map(id => [id, { skills: { ui: 85 } }])),
      } },
      playbooks: [{ manifest: "town.review", developers }],
      view: { minimap: false },
    });
    const t = town({
      title: "demo/shared-form", flags: ["cityTime"], config: config(seeds[0], 0),
      hint: "Each run starts fresh. Inspect the last town after the study, or choose Open to revisit its starting scenario.",
    });
    const results = table(["Seed", "Conflicts", "Open", "Merged", "Δ merged"],
      seeds.map(seed => [String(seed), "—", "—", "—", "—"]));
    results.createCaption().textContent = "Each pair: 0% control → 30% conflict risk";
    const status = h("p", { role: "status" });
    const run = button("Run 3 pairs", null, { class: "rt-btn rt-primary", onclick: () => {
      if (t.el.inert) stop("Stopped. Run again to start from scratch.");
      else study();
    } });
    let generation = 0;
    function stop(message) {
      generation++;
      t.el.inert = false;
      run.textContent = "Rerun 3 pairs";
      status.textContent = message;
    }
    function clear() {
      for (const cell of results.querySelectorAll("td")) {
        cell.textContent = "—";
        cell.removeAttribute("aria-label");
      }
    }
    async function study() {
      const current = ++generation;
      clear();
      t.el.inert = true;
      run.textContent = "Stop study";
      const deltas = [];
      try {
        for (const [i, seed] of seeds.entries()) {
          const pair = [];
          for (const risk of [0, 30]) {
            status.textContent = `Pair ${i + 1} of 3 · Seed ${seed} · Running ${risk}% risk…`;
            t.setVariant({ config: config(seed, risk) });
            const v = await t.viewer();
            if (current !== generation) return;
            const w = t.win();
            if (v !== w.town?.viewer) throw new Error("Town replaced");
            w.RepoTown.advanceTime("town", { game: 32 * 20 / 24 });
            const { now, stats } = v.world.playbooks.snapshot();
            if (now !== 41 * 3600) throw new Error("Missed Tuesday cutoff");
            const open = v.world.model.entities.filter(e => e.kind === "pull" && e.state === "open").length;
            pair.push([stats.collisions, open, stats.merges]);
          }
          const [control, trial] = pair;
          const cells = results.tBodies[0].rows[i].cells;
          control.forEach((value, j) => {
            cells[j + 1].textContent = `${value} → ${trial[j]}`;
            cells[j + 1].setAttribute("aria-label", `${value} at 0% risk, ${trial[j]} at 30% risk`);
          });
          const delta = trial[2] - control[2];
          cells[4].textContent = String(delta);
          deltas.push(delta);
        }
        const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
        stop(`Mean change: ${mean.toFixed(2)} merges per pair (30% minus 0%).`);
      } catch {
        if (current === generation) stop("Could not complete the pair. Rerun to retry.");
      }
    }
    const out = slide({
      group: "communities", kicker: "Modeling developer communities · Sensitivity study",
      title: "Test whether merge conflicts slow delivery",
      lede: "Four reviewers, eight PRs on one form. How many merge in two shifts?",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, run, tag("simulated")),
        h("p", {}, "Run Monday 09:00 to Tuesday 17:00. Only the conflict probability per shared region changes within a pair."),
        results, status,
        h("p", { class: "rt-note" }, h("b", {}, "Replicate. "), "Replay these seeds, then try more. Keep reviewer skills fixed or they could explain the difference."),
        h("p", { class: "rt-note" }, h("b", {}, "Keep open PRs. "), "Their merge times are censored at the cutoff. A PR can face more than one conflict."),
        h("p", { class: "rt-note" }, tag("proposed"), " Calibrate risk with real conflict rates for overlapping changes. Validate on other repositories."),
      ],
      enter() {
        clear();
        run.textContent = "Run 3 pairs";
        status.textContent = "Run all six towns to see the change in merges.";
      },
      leave() {
        stop("");
        t.setVariant({ config: config(seeds[0], 0) });
      },
      notes: "These are simulated observations, not estimates of team productivity. Each merge can trigger rework on other open PRs touching the same region. Count conflicts, open PRs and merges at the same cutoff. Subtract control merges from trial merges within each seed. Three pairs illustrate sensitivity, not statistical confidence. Reproduce with the same version and settings, then try more seeds and a disjoint-region control. Calibration and validation on held-out repositories are proposed research.",
    });
    out.el.classList.add("s-com-study");
    return out;
  },
});
