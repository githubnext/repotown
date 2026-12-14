window.CracktroDeck.slide({
  id: "com-formal",
  css: `
    .s-com-formal .rt-body { grid-template-columns: 660px 1fr; }
    .s-com-formal .rt-side { font-size: 22px; line-height: 1.3; gap: 14px; }
    .s-com-formal .race { display: grid; gap: 14px; padding: 18px; border: 2px solid var(--rt-line);
      border-radius: 16px; background: var(--rt-panel-2); }
    .s-com-formal .path { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
    .s-com-formal .path span { flex: 1; padding: 10px 0; border: 2px solid var(--rt-line);
      border-radius: 10px; text-align: center; font-weight: 600; color: var(--rt-muted); }
    .s-com-formal .path [aria-current] { border-color: var(--rt-accent); color: var(--rt-fg); }
    .s-com-formal .path [aria-current]::before { content: "● "; color: var(--rt-accent); }
    .s-com-formal .race .rt-btn { justify-content: center; padding: 12px; }
    .s-com-formal .race .rt-facts { font-size: 22px; gap: 4px 18px; }
    .s-com-formal .coins { font: 500 19px/1.4 var(--mono); padding-top: 12px; margin-top: 12px;
      border-top: 2px solid var(--rt-line); }
    .s-com-formal .rt-side strong { color: var(--rt-accent); }
  `,
  build: ({ h, town, slide, data, tags, facts, button }) => {
    const people = data.people(2, i => ({ id: i ? "bo" : "ada", label: i ? "Bo" : "Ada", script: "idle" }));
    const t = town({
      title: "PR #101 · Review costs 2 coins",
      variants: [4, 0].map(weeklyCoins => ({
        label: weeklyCoins ? "4 coins" : "No payroll", flags: ["cityTime"],
        config: {
          data: { name: "demo/one-seat", people, pulls: data.pulls(1, () => ({
            title: "Make tabs keyboard accessible", author: "copilot", checks: "success", size: 40,
          })) },
          game: { game: "town", seed: "formal", simulation: {
            requiredReviewers: 1, weeklyCoins, reviewCoins: 2, bonusCoins: 0, meetings: [],
          } },
          view: { select: "p1", focus: "p1", minimap: false, motion: false },
          playbooks: [{ manifest: "town.review", developers: people.map(p => p.id) }],
        },
      })),
      hint: "Switch payroll to replay the same Monday. Reset restores both offers in the funded town.",
      onVariant: clear,
    });
    const states = ["Open", "Claimed", "Paid"].map(label => h("span", {}, label));
    const residents = people.map(() => h("span"));
    const coins = h("p", { class: "coins" });
    const next = button("Loading…", null, { class: "rt-btn rt-primary", onclick: () => {
      if (step === 2) { clear(); t.reset(); return; }
      t.run((v, w) => {
        w.RepoTown.advanceTime("town", { game: step === 0 ? 0.1 : 20 });
        step++;
        read(v);
      });
    } });
    let step;
    function clear() {
      step = 0;
      next.disabled = true;
      next.textContent = "Loading…";
      states.forEach(node => node.removeAttribute("aria-current"));
      residents.forEach(node => node.textContent = "—");
      coins.textContent = "Reading payroll…";
    }
    function read(v) {
      const board = v.world.playbooks;
      const { available, reserved, paid, expired, issued } = board.snapshot().payroll;
      const current = paid ? 2 : reserved ? 1 : 0;
      states.forEach((node, i) => {
        if (current === i) node.setAttribute("aria-current", "step");
        else node.removeAttribute("aria-current");
      });
      people.forEach(({ id }, i) => {
        const status = board.status(id);
        const refusal = status?.rejected.find(r => r.target === "p1");
        residents[i].textContent = status?.doing ? `Owner · ${status.doing.phase}` :
          status?.last ? `${status.last.result} · earned ${status.last.earned} coins` :
          refusal ? `Refused · ${refusal.reason}` :
          status?.todo.length ? `Review offered · ${status.todo[0].pay} coins` : status?.reason ?? "Idle";
      });
      coins.textContent = `${issued} issued = ${available} free + ${reserved} held + ${paid} paid + ${expired} expired`;
      next.textContent = ["Try to claim the seat", "Advance one day", "Replay from Monday"][step];
      next.disabled = false;
    }
    t.el.addEventListener("load", event => {
      const frame = event.target.contentWindow;
      if (!frame || frame !== t.win() || frame.location.href === "about:blank") return;
      clear();
      t.run((v, w) => { if (w === frame && v === w.town?.viewer) read(v); });
    }, true);
    const out = slide({
      group: "communities", kicker: "Modeling developer communities · Formal verification",
      title: "Let two residents compete for one review seat",
      lede: "There’s enough money to pay both reviewers. Can they both claim the job?",
      towns: [t], enter: clear,
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "race" },
          h("div", { role: "status" },
            h("div", { class: "path" }, states[0], "→", states[1], "→", states[2]),
            facts(people.map((p, i) => [p.label, residents[i]])), coins),
          next),
        h("p", {}, h("strong", {}, "Safety. "), "Residents choose in ID order. One owner reserves the fee. A valid review pays once. A new revision cancels the pending claim and releases the hold."),
        h("p", {}, h("strong", {}, "Liveness. "), "Fixed inputs and seed repeat the same choices. Bo may never get a turn. Without funding, nobody can start."),
        h("p", {}, h("strong", {}, "Property tests. "), "Vary the order of claims, cancellations and completions. Check ownership and the balance after each move."),
        h("p", {}, h("strong", {}, "Formal limits. "), "The TLA+ review model checks safety for two reviewers, two revisions and three coins. It can’t prove the whole game correct or predict odds."),
      ],
      notes: "The synthetic town gives Ada and Bo the same review playbook and one green pull request by a third party. Both see a two-coin offer. On the first clock step Ada claims the seat in stable ID order. Bo sees Claimed by ada even with two coins still free. A day later Ada has approved and received two coins once. Switch to No payroll and both see Not enough payroll. A claim binds a person to the current revision. Valid completion frees the seat, pays once and records a vote or a request for changes. Replacing the revision clears votes and cancels unearned payment. People have one foreground task even with concurrent agent sessions. For property-based validation, generate sequences of competing actions, including completion just after a replacement, and replay any violation with fixed inputs. Check for stale payments and duplicate owners as well as conservation of coins. The separate bounded review model uses two people, two session slots, two revisions, two votes and three coins. It checks safety across possible event orders, not probability weights, every calendar or eventual completion. Results in town are simulated.",
    });
    out.el.classList.add("s-com-formal");
    return out;
  },
});
