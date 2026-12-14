window.CracktroDeck.slide({
  id: "auto-mixed",
  css: `
    .s-auto-mixed .rt-card { gap: 12px; font-size: 23px; }
    .s-auto-mixed .rt-card b { font-size: 27px; }
    .s-auto-mixed .rt-btn[hidden] { display: none; }
    .s-auto-mixed .rt-facts { font-size: 22px; }
    .s-auto-mixed .rt-btn:disabled { color: var(--rt-muted); cursor: default; }
  `,
  build: ({ h, town, slide, tags, button, facts }) => {
    const title = "Station map hides platform 3";
    const required = 2;
    const t = town({
      title: "demo/platform · Map repair",
      flags: ["cityTime"],
      config: {
        data: {
          name: "demo/platform",
          agents: [{
            id: "patch", name: "Map repair", engine: "copilot",
            workflow: {
              on: "issues", tools: ["github", "edit"], outputs: ["create-pull-request"],
              prompt: "Propose a map fix for each new issue.",
            },
          }],
          people: [
            { id: "jo", label: "Jo", avatar: "mona", script: "idle" },
            { id: "sam", label: "Sam", avatar: "ducky", script: "idle" },
          ],
        },
        game: { game: "town", seed: 2, simulation: { requiredReviewers: required, meetings: [], flakePercent: 0 } },
        playbooks: [{ manifest: "town.review", developers: ["jo"] }],
        view: { select: "patch", focus: "patch", motion: false },
      },
      hint: "Time pauses between turns. Inspect the closed issue before its lot disappears. Reset to replay.",
    });
    const heading = h("b", {}, "Loading Map repair…"), prompt = h("p"), evidence = h("div", { role: "status", "aria-atomic": "true" });
    const next = button("File issue", null, { class: "rt-btn rt-primary" });
    const wait = button("Wait a day");
    const inspect = (label, get) => button(label, null, { onclick: () => t.run(v => {
      const id = get(v.world)?.id;
      if (id) { v.select(id); v.focus(id); v.inspect(id); }
    }) });
    let issueId, pullId;
    const issue = world => world.model.byId.get(issueId);
    const pull = world => world.model.byId.get(pullId);
    const factory = inspect("Factory", world => world.model.byId.get("patch"));
    const report = inspect("Issue", issue), proposal = inspect("Pull request", pull);

    function render(world) {
      const ticket = issue(world), pr = pull(world), work = pr && world.playbooks.inspect(pr.id);
      const { trace } = world.playbooks.snapshot();
      const reviews = trace.filter(e => e.target === pr?.id && e.action === "review" && e.type === "completed");
      const approvals = work?.votes.length ?? reviews.filter(e => e.result === "Approved").length;
      const { day, value } = world.economy();
      const assigned = trace.findLast(e => e.type === "enabled" && e.id === "town.review")?.developers ?? [];
      const decision = id => reviews.find(e => e.owner === id)?.result ??
        (work?.owners.includes(id) ? "Reviewing" : assigned.includes(id) ? "Assigned" : "Not assigned");
      evidence.replaceChildren(facts([
        ["Map repair", world.model.byId.get("patch").state],
        ["Issue", ticket?.state ?? (issueId ? "Closed · lot expired" : "Not filed")],
        ["Pull request", pr ? `${pr.state} · checks: ${pr.checks || "none"}` : "Not delivered"],
        ["Jo", decision("jo")],
        ["Sam", decision("sam")],
        ["Approvals", `${approvals} of ${required} · ${value} Value`],
      ]));
      report.disabled = !ticket;
      proposal.disabled = !pr;
      wait.hidden = !approvals || pr?.state !== "open" || assigned.includes("sam");
      next.disabled = false;
      const turn = (step, text, label, action) => {
        heading.textContent = `Day ${day} · ${step}`;
        prompt.textContent = text;
        next.textContent = label;
        next.onclick = action;
      };
      if (!issueId) turn("Report a missing platform", `File “${title}” to start the Map repair factory.`, "File issue", file);
      else if (!pr) turn("Follow the fix", "Map repair runs on new issues. Its courier will bring a linked pull request.", "Deliver pull request", deliver);
      else if (pr.state === "merged") {
        if (ticket) turn("The merge closed the issue", "Inspect the completed report now. Its lot disappears one game day after closure.", "Advance one day", advance);
        else {
          turn("The issue lot expired", "The merged pull request remains. Inspect it or reset to replay.", "Completed", null);
          next.disabled = true;
        }
      } else if (pr.state === "closed") {
        turn("Pull request closed", "Inspect the proposal or reset to replay.", "Closed", null);
        next.disabled = true;
      } else if (approvals && !assigned.includes("sam")) {
        turn("Who can still approve?", `${work.reason}. Jo can’t vote twice. Give Sam the review playbook or wait with Jo alone.`, "Assign Sam + 1 day", assign);
      } else {
        turn("Run the review playbook", !approvals && !pr.checks ? "No CI checks are configured. Jo can review the factory’s pull request." : work?.reason,
          "Advance one day", advance);
      }
    }

    const act = fn => () => t.run((v, w) => {
      v.closeInspector();
      const id = fn(v.world, game => w.RepoTown.advanceTime("town", { game }), w);
      if (id) { v.select(id); v.focus(id); }
      render(v.world);
    });
    const file = act((world, tick) => {
      tick(1);
      issueId = world.fileIssue({ title, body: "Platform 3 should appear next to platform 2 at every zoom level." });
      tick(0.5);
      return issueId;
    });
    const deliver = act((world, tick) => {
      tick(6);
      // Expiring the issue clears the pull request's closes link.
      pullId = world.model.entities.find(e => e.kind === "pull" && e.closes === issueId)?.id;
      return pullId;
    });
    const day = (world, tick) => { tick(20); return pull(world)?.id; };
    const advance = act(day);
    wait.onclick = advance;
    const assign = act((world, tick, w) => {
      world.playbooks.enable(w.RepoTown.playbooks.find(b => b.id === "town.review"), ["jo", "sam"]);
      return day(world, tick);
    });
    wait.hidden = true;
    next.disabled = report.disabled = proposal.disabled = true;
    t.el.addEventListener("load", event => {
      const w = event.target.contentWindow;
      if (!w || w !== t.win() || w.location.href === "about:blank") return;
      t.run(v => {
        if (w !== t.win() || v !== w.town?.viewer) return;
        issueId = null;
        pullId = null;
        render(v.world);
      });
    }, true);
    const out = slide({
      group: "automation",
      kicker: "Programming automation · Factory and residents",
      title: "Give the factory’s fix a second reviewer",
      lede: "Only Jo has the review playbook. Will waiting another day help?",
      towns: [t],
      stateButtons: () => [factory, report, proposal],
      enter() { report.disabled = proposal.disabled = true; },
      restoreOverview: () => t.run(v => v.closeInspector()),
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "rt-card" }, h("div", { role: "status", "aria-atomic": "true" }, heading, prompt),
          h("div", { class: "rt-seg" }, next, wait)),
        evidence,
        h("div", { class: "rt-card" }, h("b", {}, "Inspect the evidence"), h("div", { class: "rt-seg" }, factory, report, proposal)),
      ],
      notes: "File the issue and deliver Map repair’s pull request. No CI checks are configured. Advance one day for Jo’s review. Wait or assign Sam the same playbook. Two distinct approvals let the pull request merge, closing the linked issue. Inspect the issue, then advance one day to see its lot disappear while the merged pull request remains.",
    });
    out.el.classList.add("s-auto-mixed");
    return out;
  },
});
