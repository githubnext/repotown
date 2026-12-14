window.CracktroDeck.slide({
  id: "com-specialization",
  css: `
    .s-com-specialization .rt-body { grid-template-columns: 620px 1fr; gap: 32px; }
    .s-com-specialization table { width: 100%; border-collapse: collapse; font: 500 19px/26px var(--mono); }
    .s-com-specialization caption { font: 700 24px/1.4 var(--sans); text-align: left; margin-bottom: 6px; }
    .s-com-specialization th { text-align: left; }
    .s-com-specialization thead { color: var(--rt-muted); font: 600 20px/32px var(--sans); }
    .s-com-specialization :is(th, td) { padding: 0; }
    .s-com-specialization tbody tr:nth-child(8n+1) { border-top: 2px solid var(--rt-line); }
    .s-com-specialization tbody th { font-weight: 500; }
    .s-com-specialization tbody span { color: var(--rt-muted); display: inline-block; width: 68px; }
    .s-com-specialization td { width: 35%; }
    .s-com-specialization td i { display: inline-block; margin-left: 10px; height: 12px; background: var(--rt-green); }
    .s-com-specialization td:last-child i { background: none; border: 2px solid currentColor; box-sizing: border-box; }
    .s-com-specialization .rt-stage { grid-template-rows: 1fr auto auto; gap: 12px; }
    .s-com-specialization .rt-stage p { margin: 0; font-size: 23px; }
    .s-com-specialization .rt-tags { align-items: center; }
  `,
  build: ({ h, town, slide, data, tags }) => {
    const names = "Ada Bo Cy Dee Eli Fay Gus Hal Ida Jo Kai Lu Max Nia Oz Pia Quin Rae Sol Tia Uma Vic Wen Xan".split(" ");
    const people = data.people(24, i => ({ label: names[i], script: "idle" }));
    const domain = i => ["api", "ui", "db"][Math.floor(i / 8)];
    const issues = data.issues(48, i => ({
      title: i < 40 ? `Validate endpoint ${i + 1}` : `Fix dialog ${i - 39}`,
      work: { domain: i < 40 ? "api" : "ui" },
    }));
    const variants = ["Specialists", "Rebalance: generalists"].map((label, all) => ({
      label, flags: ["cityTime"],
      config: {
        data: { name: "demo/specialization", people, issues },
        game: { game: "town", seed: "skills", simulation: {
          weeklyCoins: 400, meetings: [],
          developers: Object.fromEntries(people.map(({ id }, i) => [id, {
            skills: all ? { api: 85, ui: 85, db: 85 } : { [domain(i)]: 85 },
          }])),
        } },
        playbooks: [{ manifest: "town.code", developers: people.map(p => p.id) }],
        view: { minimap: false },
      },
    }));
    const t = town({ title: "Coding team", variants,
      hint: "Each run starts Monday at 09:00 with seed “skills”. Rebalance lets everyone code in all three domains." });
    const rows = h("tbody");
    const chart = h("table", {},
      h("caption", {}, "Pull requests opened in three shifts"),
      h("thead", {}, h("tr", {}, ["Specialty · name", "Specialists", "Generalists"].map(c => h("th", { scope: "col" }, c)))), rows);
    const status = h("p", { role: "status" });
    const runs = [null, null];
    function draw() {
      const max = Math.max(1, ...runs.flat().filter(Boolean));
      rows.replaceChildren(...people.map(({ label }, i) => h("tr", {},
        h("th", { scope: "row" }, h("span", {}, domain(i).toUpperCase()), label),
        runs.map(counts => h("td", {}, String(counts?.[i] ?? "—"),
          counts?.[i] ? h("i", { "aria-hidden": "true", style: `width:${counts[i] / max * 78}%` }) : null)))));
    }

    // The toolbar replaces the frame on both Reset and variant changes.
    t.el.addEventListener("load", e => {
      const frame = e.target.contentWindow, index = t.index;
      if (!frame || frame !== t.win() || frame.location.href === "about:blank") return;
      status.textContent = "Running three simulated shifts…";
      t.run((v, w) => {
        if (w !== frame || v !== w.town?.viewer) return;
        // Monday 09:00 to Wednesday 17:00, at 20 game seconds per day.
        w.RepoTown.advanceTime("town", { game: 56 * 20 / 24 });
        const pulls = v.world.model.entities.filter(e => e.kind === "pull");
        runs[index] = people.map(({ id }) => pulls.filter(p => p.work.authorId === id).length);
        draw();
        status.textContent = runs.map((counts, i) => counts
          ? `${i ? "Generalists" : "Specialists"}: ${counts.reduce((a, b) => a + b)} PRs, ${counts.filter(n => !n).length} residents with none.`
          : `Choose ${variants[i].label} to compare.`).join(" ");
      });
    }, true);
    const out = slide({
      group: "communities", kicker: "Modeling developer communities · Work allocation",
      title: "Broaden skills to share the workload",
      lede: "40 API issues and 8 UI issues leave eight database specialists without work.",
      side: [chart], towns: [t],
      stage: h("div", { class: "rt-stage" }, t.el, status,
        h("div", { class: "rt-tags" }, tags("implemented", "simulated"),
          h("p", {}, "These counts describe a synthetic town, not real teams."))),
      enter() { runs.fill(null); draw(); status.textContent = "Loading town…"; },
      notes: "Twenty-four synthetic residents use the same Code playbook. First each is eligible in one domain. Rebalance replays the same backlog, seed and three shifts with all three skills at the same competency. Compare pull requests opened by each author. The database group starts with no eligible issues: a case of work starvation. A zero elsewhere can also mean unfinished work. These simulated counts measure submissions, not effort, quality or real developer productivity.",
    });
    out.el.classList.add("s-com-specialization");
    return out;
  },
});
