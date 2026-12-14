window.CracktroDeck.slide({
  id: "auto-economics",
  css: `
    .s-auto-economics .rt-side { gap: 14px; }
    .s-auto-economics .rt-side .rt-note { font-size: 22px; }
    .s-auto-economics .rt-table :is(td, th:not(:first-child)) { text-align: right; }
    .s-auto-economics .rt-table td { font: 600 22px/1.3 var(--mono); }
    .s-auto-economics .rt-table th[scope=row] { font: 500 22px/1.3 var(--sans); text-transform: none; letter-spacing: normal; }
    .s-auto-economics .rt-btn:disabled { color: var(--rt-muted); cursor: default; }
  `,
  build: ({ h, town, slide, tags, button, table, data }) => {
    const issues = ["Fares round up", "Late trains disappear", "Map clips stops", "Tickets expire early"];
    const limits = [6, 60];
    const towns = limits.map(maxDailyAic => town({
      title: `${maxDailyAic} AIC/day`,
      hint: "Patch desk · Copilot proposes a fix for each new issue.",
      flags: ["cityTime"],
      config: {
        data: {
          name: "demo/rush-hour",
          branch: { name: "main", status: "success" },
          people: data.people(2, i => ({ label: ["Ari", "Leo"][i] })),
          agents: [{
            id: "patch", name: "Patch desk", status: "idle", engine: "copilot",
            workflow: {
              on: "issues", tools: ["github", "edit"], outputs: ["create-pull-request"], maxDailyAic,
              prompt: "Open a pull request to fix each new issue.",
            },
          }],
        },
        game: { game: "town", seed: "auto-economics", economy: { budget: 100 }, simulation: { requiredReviewers: 1 } },
        playbooks: [{ manifest: "town.review", developers: ["dev01", "dev02"] }],
      },
    }));

    const score = h("div");
    const status = h("p", { role: "status" });
    let day = 1;
    const next = button("Next day", "play", { class: "rt-btn rt-primary", onclick: () => {
      if (towns.some(t => !t.win()?.town?.viewer?.world.time)) return;
      day++;
      for (const t of towns) advance(t.win(), 20);
      read();
    } });
    const restart = button("Replay both", "reset", { onclick: () => {
      start();
      for (const t of towns) t.reset();
    } });
    function start() {
      day = 1;
      next.disabled = true;
      score.replaceChildren();
      status.textContent = "Filing four issues in each town…";
    }
    function read() {
      const worlds = towns.map(t => t.win()?.town?.viewer?.world);
      if (worlds.some(world => world?.economy().day !== day || !world.time)) return;
      const results = worlds.map(world => {
        const { spent, value, runs } = world.economy();
        const { queued, stalled } = world.workflowStatus("patch");
        const pulls = world.model.entities.filter(e => e.kind === "pull");
        return { spent, value, runs, queued, stalled, delivered: pulls.length, open: pulls.filter(p => p.state === "open").length };
      });
      const row = (name, get) => [name, ...results.map(r => String(get(r)))];
      score.replaceChildren(table([`Day ${day} of 5`, ...limits.map(n => `${n} AIC/day`)], [
        row("AI Credits spent", r => r.spent.toFixed(2)),
        row("Value earned", r => r.value),
        row("Runs finished", r => r.runs),
        row("PRs delivered", r => r.delivered),
        row("PRs still open", r => r.open),
        row("Runs queued", r => r.stalled ? `${r.queued} stalled` : r.queued),
      ]));
      const [low, high] = results;
      status.textContent = `Day ${day} · ${low.queued
        ? `${low.queued} of 4 runs waiting at 6 AIC/day`
        : `Queues clear. Value: ${low.value} vs ${high.value}.`}`;
      next.disabled = day >= 5;
    }
    const advance = (w, game) => w.RepoTown.advanceTime("town", { game });
    // Replay the same intake on a single town's Reset, then catch up to the comparison day.
    for (const t of towns) t.el.addEventListener("load", event => {
      const w = event.target.contentWindow;
      if (!w || w !== t.win() || w.location.href === "about:blank") return;
      next.disabled = true;
      t.run(v => {
        if (w !== t.win() || v !== w.town?.viewer) return;
        advance(w, 1);
        v.world.fileIssue({ title: issues[0] });
        advance(w, 0.5); // Start one run before filling the three waiting slots.
        for (const title of issues.slice(1)) v.world.fileIssue({ title });
        advance(w, 17.5);
        for (let i = 1; i < day; i++) advance(w, 20);
        v.fitEntities([...v.world.plan.lots.keys()].filter(id => v.locate(id)));
        read();
      });
    }, true);

    const out = slide({
      group: "automation",
      kicker: "Programming automation · Daily spending limits",
      title: "A tighter limit delays work, not just spending",
      lede: "Four issues, two reviewers and the same seed. Only the daily AI Credit limit changes.",
      towns, enter: start,
      side: [
        tags("simulated"),
        h("div", { class: "rt-seg" }, next, restart),
        status,
        score,
        h("p", { class: "rt-note" }, "A run can take spending past the limit. The factory checks before the next start and waits until tomorrow."),
        h("p", { class: "rt-note" }, "Spending and Value are cumulative. Each adopted PR earns 10 Value."),
      ],
      notes: "These synthetic towns start with 100 AI Credits each. The same four issue events reach identical Copilot factories; only the daily limit differs. Day one shows the cost of clearing the factory queue before reviewers have caught up. Advance through day five to compare cumulative AI Credits, adoption Value and delivered PRs with the runs and open PRs still waiting. The daily check gates new starts, not charges already in flight. This is one simulated seed, not a billing forecast.",
    });
    out.el.classList.add("s-auto-economics");
    return out;
  },
});
