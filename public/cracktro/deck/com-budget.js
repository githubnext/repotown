window.CracktroDeck.slide({
  id: "com-budget",
  css: `
    .s-com-budget .rt-body { grid-template-columns: 610px 1fr; }
    .s-com-budget .rt-side { gap: 14px; }
    .s-com-budget .rt-tags { align-items: center; gap: 16px; font-size: 21px; }
    .s-com-budget .rt-controls select { width: 230px; }
    .s-com-budget .rt-table :is(th, td) { padding: 8px 6px; text-align: right; }
    .s-com-budget .rt-table th:first-child { text-align: left; }
    .s-com-budget .rt-table td { font: 600 20px/1.3 var(--mono); }
    .s-com-budget .rt-table [aria-current] > * { color: var(--rt-fg); background: var(--rt-panel); }
    .s-com-budget .rt-side .rt-note { font-size: 21px; }
    .s-com-budget [role=status] { font-size: 23px; }
    .s-com-budget .rt-side .rt-btn { align-self: start; padding: 12px 18px; }
  `,
  build: ({ h, town, slide, data, tag, table, button }) => {
    const people = data.people(6, i => ({ label: ["Ada", "Bo", "Cy", "Dee", "Eli", "Fay"][i], script: "idle" }));
    const developers = people.map(p => p.id);
    const backlog = {
      name: "demo/payday", people,
      issues: data.issues(16, i => ({ title: `Fix export ${i + 1}` })),
      pulls: data.pulls(12, i => ({ title: `Fix import ${i + 1}`, author: "copilot", checks: "success", size: 40 })),
    };
    const weekly = h("select", {}, h("option", {}, "20"), h("option", {}, "40"));
    const review = h("select", {}, h("option", {}, "2"), h("option", {}, "5"));
    const work = h("select", {},
      h("option", { value: "code" }, "Resident · 5 coins"),
      h("option", { value: "delegate" }, "Delegated · 0 coins"));
    function config() {
      return {
        data: backlog,
        game: { game: "town", seed: "payday", simulation: {
          weeklyCoins: Number(weekly.value), reviewCoins: Number(review.value), bonusCoins: 0, meetings: [],
        } },
        playbooks: [{ manifest: `town.${work.value}`, developers }, { manifest: "town.review", developers }],
        view: { minimap: false },
      };
    }
    const t = town({ title: "Seed: payday · 16 issues · 12 starting PRs", flags: ["cityTime"], config: config(),
      hint: "Payroll coins are separate from AI Credits (AIC). Delegation takes supervision time but no payroll coins." });
    const steps = [
      ["Mon 09:00", 0],
      ["Mon 17:00", 8],
      ["Fri 17:00", 96, "Advance to Friday"],
      ["Next Mon 08:00", 63, "Advance to payday"],
      ["Next Mon 17:00", 9, "Finish Monday"],
    ];
    const ledger = table(["Time", "Free", "Held", "Paid", "PRs", "Reviews"],
      steps.map(([time]) => [time, "—", "—", "—", "—", "—"]));
    const rows = ledger.tBodies[0].rows;
    const status = h("p", { role: "status" });
    const next = button("Loading town…", null, { class: "rt-btn rt-primary", onclick: () => {
      if (index === steps.length) restart();
      else t.run(advance);
    } });
    let index;
    function advance(v, w) {
      const [time, hours] = steps[index];
      if (hours) w.RepoTown.advanceTime("town", { game: hours * 20 / 24 });
      const { payroll, stats } = v.world.playbooks.snapshot();
      const { available, reserved, paid } = payroll;
      const values = [available, reserved, paid, stats.submissions, stats.reviews];
      rows[index - 1]?.removeAttribute("aria-current");
      rows[index].setAttribute("aria-current", "time");
      values.forEach((n, i) => { rows[index].cells[i + 1].textContent = n; });
      status.textContent = `${time} · ${available ? `${available} coins available` : "Payroll exhausted"}. ` +
        `New PRs: ${stats.submissions}. Reviews: ${stats.reviews}.`;
      index++;
      next.textContent = steps[index]?.[2] ?? "Replay this policy";
      next.disabled = false;
    }
    function clear() {
      index = 0;
      next.disabled = true;
      next.textContent = "Loading town…";
      status.textContent = "Running the first shift…";
      for (const row of rows) {
        row.removeAttribute("aria-current");
        for (const cell of row.querySelectorAll("td")) cell.textContent = "—";
      }
    }
    function restart() {
      clear();
      t.setVariant({ config: config() });
    }
    // The town toolbar's Reset also creates a new frame.
    t.el.addEventListener("load", event => {
      const frame = event.target.contentWindow;
      if (!frame || frame !== t.win() || frame.location.href === "about:blank") return;
      clear();
      t.run((v, w) => {
        if (w !== frame || v !== w.town?.viewer) return;
        advance(v, w);
        advance(v, w);
      });
    }, true);
    const out = slide({
      group: "communities", kicker: "Modeling developer communities · Payroll",
      title: "Payroll limits which jobs residents can start",
      lede: "Advance six residents to payday. Replay with higher review pay or delegated coding.",
      side: [
        h("div", { class: "rt-tags" }, tag("simulated"), "Changing a policy restarts Monday."),
        h("div", { class: "rt-controls", onchange: restart },
          h("label", {}, "Weekly payroll (coins)", weekly),
          h("label", {}, "Coins per review", review),
          h("label", {}, "Issue work", work)),
        ledger,
        h("p", { class: "rt-note" }, "Jobs hold coins when claimed. Paid coins, new PRs and completed reviews are running totals."),
        next, status,
      ],
      towns: [t], enter: clear,
      notes: "All six synthetic residents can review and either code or delegate. Start with 20 weekly coins, 5 for coding and 2 for review. A held payment lets an accepted job finish even at zero free coins. Advance through Friday to the next Monday before work, then finish that shift. Change one setting at a time: raise weeklyCoins, raise reviewCoins with the age bonus off, or switch to delegation. Higher pay affects job scores as well as cost. Delegation takes attention but no direct payroll; coins are not AI Credits. These simulated totals describe one seed, not real teams.",
    });
    out.el.classList.add("s-com-budget");
    return out;
  },
});
