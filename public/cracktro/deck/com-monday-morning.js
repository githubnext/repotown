window.CracktroDeck.slide({
  id: "com-monday-morning",
  scope: true,
  css: `
    .rt-town { grid-template-columns: 1fr auto; align-items: center; }
    .rt-bar { border: 0; }
    .rt-town > button { margin-right: 12px; }
    iframe { grid-column: 1 / -1; }
    .clock { display: flex; gap: 12px; }
    .clock button { flex: 1; flex-direction: column; padding: 16px; }
    .clock strong { color: inherit; font: 700 30px/1 var(--mono); }
    .schedule { justify-content: space-between; padding: 16px; font-size: 24px; }
    .schedule output { font: 700 26px/1 var(--mono); }
    .queue { display: flex; justify-content: space-between; font-size: 24px; }
    .prompt { min-height: 2.8em; font-size: 26px; }
    .rt-side a { align-self: flex-start; }
    .report { grid-area: 1 / 1 / -1 / -1; padding: 48px; }
    .report h3 { margin: 0 0 36px; font-size: 42px; }
    .report-row { display: grid; grid-template-columns: 340px 1fr 90px 140px; align-items: center;
      gap: 16px; padding: 22px 0; border-bottom: 2px solid var(--rt-line); font-size: 28px; }
    .report-row strong { text-align: right; font: 700 36px/1 var(--mono); }
    .report-row i { height: 32px; background: var(--rt-green); }
    .report-row b:last-child { text-align: right; }
  `,
  build({ h, slide }) {
    const src = "../portfolio.html?weekend";
    const open = h("a", { class: "rt-btn", href: src, target: "_blank", rel: "noopener" }, "Open");
    const stage = h("div", { class: "rt-town" },
      h("div", { class: "rt-bar" }, open, "Inspect the islands. Shift+Esc returns to the slide."));
    const simulation = window.CracktroDeck.interactiveFrame(stage, {
      src, title: "Friday to Monday: live repository islands and review queues", label: "Inspect",
    });
    const prompts = [
      "How many PRs will be waiting when the reviewers return?",
      "It’s Saturday. Who can approve a PR while the team sleeps?",
      "Try another schedule. Did fewer PRs need review, or did the bots do less work?",
    ];
    const prompt = h("p", { class: "prompt", "aria-live": "polite" });
    const times = ["Friday", "Saturday", "Monday"].map((day, i) =>
      h("button", { class: "rt-btn", onclick: () => show(i) }, day, h("strong", {}, ["16:00", "02:00", "09:00"][i])));
    const modes = ["continuous", "window", "outside", "review-capacity"];
    const labels = ["Continuous", "Business hours", "Outside business hours", "Reviewer available"];
    const schedules = labels.map((name, i) =>
      h("button", { class: "rt-btn schedule", onclick: () => choose(i) }, name, h("output", {}, "—")));
    const report = h("div", { class: "report" });
    let step = 0, selected = 0, page;
    function choose(i) {
      if (!page || i === selected) return;
      selected = i;
      stage.inert = true;
      page.getElementById("schedule").value = modes[i];
      page.getElementById("compare").click();
      page = null;
      show(step);
    }
    function show(i, fresh = false) {
      if (i < 0 || i >= times.length) return false;
      const rewind = i <= step;
      step = i;
      times.forEach((button, n) => button.setAttribute("aria-pressed", String(n === i)));
      schedules.forEach((button, n) => {
        button.disabled = !page;
        button.setAttribute("aria-pressed", String(n === selected));
      });
      prompt.textContent = page ? prompts[i] : "Loading the weekend…";
      if (!page) return true;
      // The portfolio can jump forward to Monday, but Back needs a fresh Friday.
      if (rewind && !fresh) page.getElementById("reset").click();
      if (i) page.getElementById(i === 1 ? "advance" : "monday").click();
      if (i === 2) {
        const backlog = page.getElementById("backlog").textContent;
        schedules[selected].querySelector("output").textContent = backlog.split(" · ")[0];
      }
      return true;
    }
    // Cracktro's PDF and Rank renderer omits iframes. Replay the same four
    // portfolios as native slide content before the renderer takes its snapshot.
    async function still() {
      simulation.leave();
      page = null;
      show(2);
      const { default: town } = await import("../../engine/modules/index.js");
      const rows = modes.map(mode => {
        const input = town.weekendPortfolio(42, mode === "continuous" ? undefined : { mode });
        const run = town.createPortfolio(input);
        run.run(65);
        const state = run.snapshot();
        return { reviews: state.work.filter(w => w.phase === "review").length, credits: state.pools[0].spent };
      });
      const max = Math.max(1, ...rows.map(row => row.reviews));
      prompt.textContent = "Compare the review queue with the credits each schedule spent.";
      report.replaceChildren(
        h("h3", {}, "Monday morning · 09:00 UTC"),
        h("div", { class: "report-row" }, h("b", {}, "Bot schedule"), h("b", {}, "PRs in review"), h("span"), h("b", {}, "Credits")),
        ...rows.map(({ reviews, credits }, i) => {
          schedules[i].querySelector("output").textContent = `${reviews} in review`;
          return h("div", { class: "report-row" }, labels[i],
            h("i", { style: `width:${100 * reviews / max}%` }), h("strong", {}, String(reviews)), h("strong", {}, String(credits)));
        }));
      stage.querySelector(".rt-bar").style.display = "none";
      stage.append(report);
    }
    return slide({
      group: "communities", kicker: "Synthetic weekend · Seed 42 · Not a real-world estimate",
      title: "Bots can fill Monday’s review queue while people sleep",
      lede: "Choose when three bots work. Replay the weekend with another schedule.",
      side: [
        h("b", {}, "Jump to a checkpoint (UTC)"),
        h("div", { class: "clock" }, times), prompt,
        h("div", { class: "queue" }, h("b", {}, "Bot schedule"), "Monday at 09:00"),
        ...schedules,
        h("a", { class: "rt-btn", href: "../studies.html#monday-morning", target: "_blank", rel: "noopener" }, "Open the longer study"),
      ],
      stage,
      enter(dir) {
        report.remove();
        stage.querySelector(".rt-bar").style.display = "";
        selected = 0;
        open.href = src;
        schedules.forEach(button => { button.querySelector("output").textContent = "—"; });
        show(dir < 0 ? 2 : 0);
        simulation.enter();
        const play = stage.querySelector("button");
        const frame = stage.querySelector("iframe");
        play.classList.add("rt-btn", "rt-primary");
        // Keep presenter focus outside the preview, including across schedule reloads.
        stage.inert = true;
        frame.addEventListener("load", () => {
          if (!stage.contains(frame)) return;
          stage.inert = false;
          const doc = frame.contentDocument;
          if (!doc?.getElementById("time")?.textContent) {
            prompt.textContent = "The simulation didn’t start. Open the portfolio to retry.";
            return;
          }
          page = doc;
          open.href = doc.URL;
          doc.querySelector("header").style.display = "none";
          doc.getElementById("schedule").parentElement.hidden = true;
          doc.getElementById("compare").hidden = true;
          show(step, true);
        });
        play.click();
      },
      leave() { page = null; simulation.leave(); },
      extra: {
        stepNav: true, steps: () => [step, 2],
        onNext: () => show(step + 1), onPrev: () => show(step - 1),
        still, describe: i => prompts[i],
      },
      notes: `What: Three bots open pull requests in a synthetic organization while people follow their work calendars.
Why: Bots can spend credits and run checks without a human ready to review. A short queue alone does not prove higher throughput.
When: Ask for a prediction on Friday. Inspect Saturday, then compare all four schedules at Monday 09:00 UTC.`,
    });
  },
});
