window.CracktroDeck.slide({
  id: "world-portal",
  css: `
    .s-world-portal .rt-side { font-size: 24px; }
    .s-world-portal .rt-side .rt-note { font-size: 21px; }
    .s-world-portal .wp-check { border: 2px solid var(--rt-line); border-radius: 12px;
      background: var(--rt-panel); padding: 16px; font: 500 20px/1.5 var(--mono); }
  `,
  build: ({ h, town, slide, tags, tag, button }) => {
    const home = {
      data: {
        name: "demo/coast",
        issues: [{ id: "tide", number: 1, title: "Publish the tide chart" }],
        people: [
          { id: "dev-1", label: "Ada", avatar: "mona", script: "patrol", visits: ["tide"] },
          { id: "dev-2", label: "Kit", avatar: "ducky", script: "patrol", visits: ["tide"] },
        ],
      },
      game: { game: "town", seed: 42, maxRepos: 2 },
    };
    const seeded = { world: { seed: 42, size: 12, repos: 2, affinity: 50, experience: 50, workload: 1 } };
    const prompt = "Inspect a developer to see their repository, script and route.";
    const check = h("div", { class: "wp-check", role: "status" }, prompt);
    const t = town({
      title: "Repository islands",
      variants: [
        { label: "Portal", config: home },
        { label: "Seed 42", config: seeded },
      ],
      hint: "Play, then Q or E to visit another island without moving anyone. Shift+Esc returns to the slide.",
      onVariant(i) {
        lab.hidden = i !== 0;
        comparison.hidden = i === 0;
      },
    });
    let picked;
    t.el.addEventListener("load", e => {
      if (e.target.tagName !== "IFRAME") return;
      picked = null;
      check.textContent = prompt;
    }, true);

    const inspect = (label, id) => button(label, null, { onclick: () => t.run((v, w) => {
      v.closeInspector();
      if (!v.world.npc(id)) v.guide(v.guideActions().find(a => a.id.startsWith("island:"))?.id);
      const here = w.town.viewer;
      const npc = here.world.npc(id);
      if (!npc) return;
      picked = id;
      here.guide(`entity:${id}`);
      here.inspect(id);
      check.replaceChildren(h("b", {}, `Last check: ${id} · ${here.model.name}`),
        h("div", {}, `Script: ${npc.script} · Route stops: ${npc.person.visits.length}`));
    }) });

    const portal = button("Open portal", null, { class: "rt-btn rt-primary", onclick: () => t.run((v, w) => {
      v.closeInspector();
      // Only adding a simulated neighbour on the map enables the game's portal.
      if (!v.world.portal) {
        v.el.querySelector(".ccity-empty-island")?.click();
        v.el.querySelector('[aria-label="Add a simulated town"]')?.click();
        w.town.viewer.guide("island:0");
      }
      const gate = v.world.portal;
      if (!gate) {
        check.textContent = "Could not add the simulated island. Reset and try again.";
        return;
      }
      v.guide(`entity:${gate.id}`);
      v.inspect(gate.id);
      const chooser = v.el.querySelector('select[aria-label="Developer"]');
      const option = Array.from(chooser?.options ?? []).find(o => o.text.includes(`(${picked})`));
      if (option) {
        chooser.selectedIndex = option.index;
        chooser.dispatchEvent(new w.Event("change"));
      }
    }) });

    const lab = h("div", {},
      h("ol", {},
        h("li", {}, "Check a developer’s route.", h("div", { class: "rt-seg" }, inspect("Inspect Ada", "dev-1"), inspect("Inspect Kit", "dev-2"))),
        h("li", {}, "Open the portal to add a simulated island. Confirm the developer and choose ", h("b", {}, "Teleport to"), ".", h("div", {}, portal)),
        h("li", {}, "Inspect them again. What changed?")));
    const comparison = h("div", { hidden: true },
      h("p", {}, "These islands start with six developers each. Inspect someone from each team."),
      h("div", { class: "rt-seg" }, inspect("Inspect dev-1", "dev-1"), inspect("Inspect dev-7", "dev-7")));
    const sl = slide({
      group: "world", kicker: "Repository portal",
      title: "Move a developer without moving their work",
      lede: "The script travels. Routes, work items and playbook assignments stay local.",
      side: [
        tags("implemented", "simulated"), lab, comparison, check,
        h("p", { class: "rt-note" }, h("b", {}, "Who can travel? "), "Developers must finish playbook work, meetings and on-call duties first. Coding agents can’t travel."),
        h("p", { class: "rt-note" }, tag("gap"), " The generated ", h("b", {}, "Seed 42"), " world starts with two islands but no portal."),
      ],
      towns: [t],
      stateTabs: t.variants,
      statePanels: [lab, comparison],
      stateButtons: () => [...lab.querySelectorAll(".rt-seg button"), ...comparison.querySelectorAll("button")],
      notes: "In Portal, inspect Ada or Kit in the synthetic coastal town, then open the portal. The first use adds a simulated neighbour through the repository map. Choose Teleport to and inspect the same ID: the patrol script travels but the visit to the tide chart stays home. Send them back to restore the route. Reset clears practice progress. Seed 42 shows a separate generated world of twelve developers in two towns; neither has a portal. Public GitHub towns and coding agents cannot participate.",
    });
    sl.el.classList.add("s-world-portal");
    return sl;
  },
});
