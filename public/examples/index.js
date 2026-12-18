import { skins } from "../engine/modules/render/palette.js";
import { issueName, pullName, safeSlug } from "../engine/modules/safe-names.js";

export default (() => {
  // A seeded simulation of one repository's day. Every issue, pull request, run and agent below is SYNTHETIC.
  const random = (seed => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  })(7);
  // What each agent factory is wired to: its intake shows the trigger and its docks the safe outputs. Click one to edit it.
  const WORKFLOWS = {
    "aw-triage": { on: "issues", outputs: ["add-labels", "add-comment"] },
    "aw-ci-doctor": { on: "pull_request", tools: ["bash", "github"], outputs: ["add-comment"] },
    "aw-docs": { on: "push", tools: ["edit", "cache-memory", "repo-memory"], memoryBranch: "memory/docs", outputs: ["add-comment"] },
    "aw-tests": { on: "workflow_dispatch", tools: ["bash", "edit"], outputs: ["create-pull-request"] },
  };
  const sim = {
    clock: 9 * 60, next: 101, issues: [], pulls: [], runs: [], events: [],
    agents: [
      { id: "aw-triage", name: "Issue triage", engine: "copilot", status: "idle", for: null, busy: 0 },
      { id: "aw-ci-doctor", name: "CI doctor", engine: "claude", status: "idle", for: null, busy: 0 },
      { id: "aw-docs", name: "Daily docs", engine: "codex", status: "idle", for: null, busy: 0, memory: 3 },
      { id: "aw-tests", name: "Test improver", engine: "copilot", status: "idle", for: null, busy: 0 },
    ],
    branch: "success",
    // The aw-docs repo-memory branch: a data center whose files open in its content pane.
    notes: ["# Daily docs", "- README: install section is current", "- city.md: data schema reviewed"],
  };
  const time = () => `${String(Math.floor(sim.clock / 60) % 24).padStart(2, "0")}:${String(sim.clock % 60).padStart(2, "0")}`;
  const log = text => { sim.events.push({ time: time(), text }); if (sim.events.length > 12) sim.events.shift(); };
  const id = prefix => `${prefix}${sim.next++}`;
  // Synthetic issue, pull request and run numbers, as GitHub would show them ("#104").
  const num = value => Number(value.slice(value.lastIndexOf("-") + 1));
  const open = list => list.filter(item => item.state === "open" || item.state === "draft");
  const queueRun = (name, target) => {
    const run = { id: id("run-"), name, status: "queued", for: target, age: 0 };
    sim.runs.push(run);
    return run;
  };

  function ready(pull) {
    Object.assign(pull, { state: "open", checks: "pending", review: "pending" });
    queueRun("CI", pull.id);
    log(`${pull.id} is ready for review; CI queued`);
  }
  function merge(pull, by) {
    pull.state = "merged";
    const issue = sim.issues.find(i => i.id === pull.closes);
    if (issue) issue.state = "closed";
    queueRun("CI", "branch");
    log(`${by} merged ${pull.id}${issue ? ` and closed ${issue.id}` : ""}`);
  }

  /** @type {Array<() => void | boolean>} */
  const actions = [
    // Someone files an issue.
    () => open(sim.issues).length < 9 && (() => {
      const issue = { id: id("issue-"), title: issueName(random).title, state: "open", assignee: null, by: random() < 0.6 ? "ducky" : "mona" };
      sim.issues.push(issue);
      log(`${issue.by === "mona" ? "Maintainer" : "Contributor"} opened issue ${issue.id}: ${issue.title}`);
    })(),
    // An idle agentic workflow picks up an unassigned issue.
    () => {
      const agent = sim.agents.find(a => a.status !== "running" && a.id !== "aw-ci-doctor"), issue = open(sim.issues).find(i => !i.assignee);
      if (!agent || !issue) return false;
      Object.assign(agent, { status: "running", for: issue.id, busy: 2 + Math.floor(random() * 3), guidance: "" });
      issue.assignee = agent.engine;
      log(`${agent.name} (${agent.engine}) started on ${issue.id}`);
    },
    // A running agent finishes and opens a draft pull request.
    () => {
      const agent = sim.agents.find(a => a.status === "running" && --a.busy <= 0);
      if (!agent) return false;
      const target = agent.for;
      const failed = random() < 0.15;
      Object.assign(agent, { status: failed ? "failure" : "success" });
      if (failed) { log(`${agent.name} could not finish ${target}`); return; }
      // A workflow with cache-memory or repo-memory remembers each finished run: its memory addon fills up.
      if (agent.memory != null) agent.memory = Math.min(8, agent.memory + 1);
      if (agent.id === "aw-docs") sim.notes = [sim.notes[0], ...sim.notes.slice(1).slice(-10), `- ${target || "main"}: checked the docs`];
      if (target?.startsWith("issue-")) {
        const pull = { id: id("pull-"), title: `Fix: ${agent.guidance || sim.issues.find(i => i.id === target)?.title || target}`, state: "draft", size: 20 + Math.floor(random() * 600), checks: null, review: null, author: agent.engine, closes: target };
        sim.pulls.push(pull);
        log(`${agent.name} opened draft ${pull.id}`);
      } else log(`${agent.name} pushed a fix to ${target}`);
      if (target?.startsWith("pull-")) { const run = queueRun("CI", target); log(`CI queued for ${target} (${run.id})`); }
    },
    // A contributor opens a pull request by hand.
    () => open(sim.pulls).length < 7 && random() < 0.5 && (() => {
      const pull = { id: id("pull-"), title: pullName(random), state: "open", size: 5 + Math.floor(random() * 300), checks: "pending", review: "pending", author: "ducky", closes: null };
      sim.pulls.push(pull);
      queueRun("CI", pull.id);
      log(`Contributor opened ${pull.id}; CI queued`);
    })(),
    // Drafts become ready for review and start CI.
    () => {
      const pull = sim.pulls.find(p => p.state === "draft");
      if (!pull) return false;
      ready(pull);
    },
    // Actions runners pick up queued runs and finish running ones.
    () => {
      const running = sim.runs.find(r => r.status === "running"), queued = sim.runs.find(r => r.status === "queued");
      if (!running && !queued) return false;
      if (running) {
        running.status = random() < 0.75 ? "success" : "failure";
        const pull = sim.pulls.find(p => p.id === running.for);
        if (pull) pull.checks = running.status;
        if (running.for === "branch") { sim.branch = running.status; log(`main is ${running.status === "success" ? "green" : "red"} (${running.id})`); }
        else log(`${running.name} ${running.status === "success" ? "passed" : "failed"} on ${running.for}`);
      }
      if (queued) { queued.status = "running"; const pull = sim.pulls.find(p => p.id === queued.for); if (pull) pull.checks = "running"; if (queued.for === "branch") sim.branch = "running"; }
    },
    // CI doctor investigates a red pull request.
    () => {
      const doctor = sim.agents.find(a => a.id === "aw-ci-doctor"), pull = open(sim.pulls).find(p => p.checks === "failure");
      if (!pull || doctor.status === "running") return false;
      Object.assign(doctor, { status: "running", for: pull.id, busy: 2 });
      pull.checks = "pending";
      log(`CI doctor is investigating ${pull.id}`);
    },
    // The maintainer reviews and merges green pull requests.
    () => {
      const pull = open(sim.pulls).find(p => p.state === "open" && p.checks === "success");
      if (!pull) return false;
      if (pull.review !== "approved") { pull.review = random() < 0.8 ? "approved" : "changes"; log(`Maintainer ${pull.review === "approved" ? "approved" : "requested changes on"} ${pull.id}`); if (pull.review === "changes") queueRun("CI", pull.id); return; }
      merge(pull, "Maintainer");
    },
  ];

  function tick() {
    // The world owns issue edits and expiry. Reconcile before generating new activity.
    if (demoWorld) {
      sim.issues = sim.issues.filter(issue => demoWorld.model.byId.has(issue.id));
      for (const issue of sim.issues) issue.state = demoWorld.model.byId.get(issue.id).state;
    }
    sim.clock += 3 + Math.floor(random() * 6);
    for (const r of sim.runs) r.age++;
    for (const a of sim.agents) if (a.status === "success" || a.status === "failure") if (random() < 0.4) Object.assign(a, { status: "idle", for: null });
    // Try a couple of actions from a shuffled start so the city keeps several stories going at once.
    const start = Math.floor(random() * actions.length);
    let done = 0;
    for (let i = 0; i < actions.length && done < 2; i++) if (actions[(start + i) % actions.length]() !== false) done++;
    // Old history leaves town so the map stays readable.
    const finished = p => p.state === "merged" || p.state === "closed";
    while (sim.pulls.filter(finished).length > 4) sim.pulls.splice(sim.pulls.findIndex(finished), 1);
    sim.runs = sim.runs.filter(r => r.status === "queued" || r.status === "running" || r.age < 8).slice(-12);
  }

  let demoWorld;
  // The viewer's state: references to anything that has left town are dropped.
  function snapshot() {
    const ids = new Set(["branch", ...sim.issues.map(i => i.id), ...sim.pulls.map(p => p.id), ...sim.runs.map(r => r.id), ...sim.agents.map(a => a.id)]);
    const has = value => value && ids.has(value) ? value : undefined;
    const active = id => sim.runs.some(r => r.for === id && (r.status === "running" || r.status === "queued"));
    const flows = [];
    for (const a of sim.agents) if (has(a.for)) flows.push({ from: a.for, to: a.id, label: "assigned", active: a.status === "running" });
    for (const p of sim.pulls) if (has(p.closes) && p.state !== "closed") flows.push({ from: p.closes, to: p.id, label: "fixes", active: p.state !== "merged" });
    for (const r of sim.runs) if (has(r.for)) flows.push({ from: r.for, to: r.id, label: "checks", active: r.status === "running" || r.status === "queued" });
    for (const p of sim.pulls) if (p.state === "merged") flows.push({ from: p.id, to: "branch", label: "merged", active: active("branch") });
    const hot = sim.pulls.filter(p => p.state === "open").map(p => p.id).slice(-3);
    const filed = sim.issues.filter(i => i.state === "open").map(i => i.id).slice(-3);
    const waiting = demoWorld?.model.byId.get("triage-pool")?.items ?? sim.issues.slice(-4).map(i => ({ id: i.id, title: i.title, target: i.id }));
    return {
      name: "octo-org/hello-city",
      stars: 5800,
      // No host: the numbers are synthetic, so the city shows them without linking to github.com.
      host: false,
      branch: { name: "main", status: sim.branch, files: [
        { path: "README.md", content: "# Hello City\n\nRun `node src/hello.js` to greet the town." },
        { path: "src/hello.js", content: 'console.log("Hello, city!");\n' },
      ] },
      issues: sim.issues.map(i => ({ id: i.id, number: num(i.id), title: i.title, state: i.state, assignee: i.assignee || undefined, labels: ["synthetic"] })),
      pulls: sim.pulls.map(p => ({ id: p.id, number: num(p.id), title: p.title, branch: `review/${safeSlug(7, num(p.id))}`,
        state: p.state, size: p.size, checks: p.checks || undefined, review: p.review || undefined, author: p.author, closes: has(p.closes) })),
      runs: sim.runs.map(r => ({ id: r.id, number: num(r.id), name: r.name, status: r.status, for: has(r.for) })),
      deployments: [{ id: "deployment-github-pages", environment: "github-pages", status: "success" }],
      releases: [
        { id: "release-preview", tag: "v1.1.0-rc.1", name: "ARM preview", state: "prerelease", assets: 3, notes: "Try the new ARM builds before the next stable release." },
        { id: "release-stable", tag: "v1.0.0", name: "First stable release", assets: 2, notes: "Includes the command-line tools for macOS and Linux." },
      ],
      agents: sim.agents.map(a => ({ id: a.id, name: a.name, engine: a.engine, status: a.status, for: has(a.for), memory: a.memory, workflow: WORKFLOWS[a.id] })),
      memories: [{ id: "memory/docs", files: [{ path: "notes.md", content: `${sim.notes.join("\n")}\n` }, { path: "style.md", content: "Use sentence case for headings.\nKeep examples runnable.\n" }] }],
      queues: [{ id: "triage-pool", name: "Triage backlog", agent: "aw-triage", items: waiting.filter(item => has(item.target)) }],
      // Docked dependencies: healthy, outdated and sinking with a Dependabot alert.
      dependencies: [
        { id: "dep-react", name: "react", upstream: "react/react", upstreamOwnerId: 102812, version: "18.3.1", latest: "18.3.1", ecosystem: "npm" },
        { id: "dep-lodash", name: "lodash", upstream: "lodash/lodash", upstreamOwnerId: 2565403, version: "4.17.20", latest: "4.17.21", ecosystem: "npm" },
        { id: "dep-axios", name: "axios", upstream: "axios/axios", upstreamOwnerId: 32372333, version: "0.21.1", latest: "1.7.9", severity: "high", number: 3, ecosystem: "npm" },
        { id: "dep-vite", name: "vite", upstream: "vitejs/vite", upstreamOwnerId: 65625612, version: "5.4.0", latest: "5.4.0", ecosystem: "npm" },
        { id: "dep-actions-checkout", name: "actions/checkout", upstreamOwnerId: 44036562, version: "v4", latest: "v4", ecosystem: "actions" },
        { id: "dep-actions-node", name: "actions/setup-node", upstreamOwnerId: 44036562, version: "v3", latest: "v4", ecosystem: "actions" },
        { id: "dep-actions-cache", name: "actions/cache", upstreamOwnerId: 44036562, version: "v4", latest: "v4", ecosystem: "actions" },
        { id: "dep-requests", name: "requests", upstream: "psf/requests", upstreamOwnerId: 50630501, version: "2.31.0", latest: "2.32.3", severity: "moderate", number: 5, ecosystem: "pip" },
        { id: "dep-jinja2", name: "jinja2", upstream: "pallets/jinja", upstreamOwnerId: 16748505, version: "3.1.2", latest: "3.1.5", severity: "critical", number: 8, ecosystem: "pip" },
        { id: "dep-numpy", name: "numpy", upstream: "numpy/numpy", upstreamOwnerId: 288276, version: "2.1.0", latest: "2.1.0", ecosystem: "pip" },
      ],
      // The bank vault in the Actions district: secret names only (GitHub never returns their values) and variables.
      secrets: [
        { name: "NPM_TOKEN", updatedAt: "2026-03-14T09:12:00Z" },
        { name: "DEPLOY_KEY", updatedAt: "2026-02-02T17:40:00Z" },
        { name: "SLACK_WEBHOOK_URL", updatedAt: "2025-11-21T08:05:00Z" },
      ],
      variables: [
        { name: "NODE_VERSION", value: "22", updatedAt: "2026-03-01T10:00:00Z" },
        { name: "DEPLOY_REGION", value: "us-east-1", updatedAt: "2026-01-18T12:30:00Z" },
      ],
      // Hazard plots in the Issues district: open, fixed and dismissed code scanning alerts.
      codeScanning: [
        { id: "scan-12", number: 12, rule: "js/sql-injection", title: "Database query built from user-controlled sources", severity: "critical",
          path: "src/server/search.js", line: 42, message: "This query depends on a user-provided value." },
        { id: "scan-9", number: 9, rule: "js/reflected-xss", title: "Reflected cross-site scripting", severity: "high",
          path: "src/server/render.js", line: 118, message: "Cross-site scripting vulnerability due to a user-provided value." },
        { id: "scan-7", number: 7, rule: "js/missing-rate-limiting", title: "Missing rate limiting", severity: "medium",
          path: "src/server/routes.js", line: 27, message: "This route handler performs a file system access, but is not rate-limited." },
        { id: "scan-4", number: 4, rule: "js/insecure-randomness", title: "Insecure randomness", severity: "low", state: "fixed",
          path: "src/engine/sim.js", line: 61, message: "Math.random() is used in a security context." },
        { id: "scan-2", number: 2, rule: "js/unused-local-variable", title: "Unused variable", severity: "note", state: "dismissed",
          path: "test/util.js", line: 8, message: "Unused variable tmp." },
      ],
      // Repository security advisories: a private report in triage, a draft waiting on its CVE, and published and
      // closed ones.
      advisories: [
        { id: "GHSA-4m6q-9xvc-2hpw", title: "Path traversal in static file server", state: "triage", severity: "high",
          ecosystem: "npm", package: "repotown", reporter: "hubot", description: "A crafted URL reads files outside public/." },
        { id: "GHSA-7c3r-p5gj-x8fm", title: "Prototype pollution in state merge", state: "draft", severity: "critical",
          ecosystem: "npm", package: "repotown", cveState: "requested", description: "Merging untrusted JSON can set Object.prototype keys." },
        { id: "GHSA-q2wh-3f9v-hm6c", title: "Open redirect after sign-in", state: "published", severity: "moderate",
          ecosystem: "npm", package: "repotown", cve: "CVE-2025-31337", description: "The return URL was not checked against the host." },
        { id: "GHSA-j8vr-6xq4-wc2m", title: "Timing leak in token compare", state: "closed", severity: "low",
          ecosystem: "npm", package: "repotown", description: "Not exploitable: tokens are compared after hashing." },
      ],
      people: [
        { id: "mona", avatar: "mona", label: "Maintainer", visits: ["branch", ...hot] },
        { id: "ducky-1", avatar: "ducky", label: "Contributor", visits: filed.length ? filed : ["branch"] },
        { id: "ducky-2", avatar: "ducky", label: "Contributor", visits: [...hot.slice(0, 1), ...filed.slice(0, 2), "branch"] },
      ],
      flows,
      events: sim.events.map(e => ({ ...e, text: `${e.text} (simulated)` })),
    };
  }

  for (let i = 0; i < 36; i++) tick();
  // The demo's agents already own every issue. Give each Creative contributor a distinct starting task.
  function creativeTown(delegate) {
    const data = snapshot();
    const contributors = ["ducky-1", "ducky-2"];
    const tasks = data.issues.filter(i => i.state === "open" && !data.pulls.some(p => p.closes === i.id) &&
      !data.agents.some(a => a.for === i.id));
    contributors.forEach((id, i) => {
      if (tasks[i]) Object.assign(tasks[i], { assignee: "ducky", work: { assigneeId: id } });
    });
    return { data, playbooks: [
      { manifest: "town.codeDraft", developers: delegate ? ["ducky-1"] : contributors },
      ...(delegate ? [{ manifest: "town.delegateDraft", developers: ["ducky-2"] }] : []),
      { manifest: "town.ready", developers: contributors },
      { manifest: "town.review", developers: ["mona"] },
    ] };
  }
  // The city as a small game: the predefined town game on a hand-drawn map (one character per block) with pinned
  // items and a reviewer NPC.
  const game = {
    game: "town",
    seed: "hello-city",
    map: {
      grid: `
        1iii*pp2
        .iii*pp.
        *q==H==*
        .aa*rrr.
        .aa*rrr.
      `,
      // Pins hold a block for specific items, named like GitHub does: "#12", "owner/repo#12" or a URL.
      pins: { 1: "#101", 2: "#116" },
      districts: { pull: "Review row" },
    },
    // Behaviour binds to people here, so the repository data stays portable. Games and scripts are picked by name
    // (RepoTown.games, RepoTown.scripts).
    cast: { mona: "reviewer", "ducky-1": "wander" },
  };
  // A second, deliberately small city: one pull request reviewed by two developers (Mona and Ducky) and the Copilot
  // code reviewer, one step per press. SYNTHETIC like the rest of the demo.
  const REVIEW = [
    { text: "Ducky opens a pull request.", focus: "pull-41", pull: { state: "open", checks: "pending", review: "pending" }, ci: "queued", copilot: "idle", ducky: ["pull-41"], mona: ["branch"] },
    { text: "CI starts and Copilot is requested as a reviewer.", focus: "aw-review", pull: { state: "open", checks: "running", review: "pending" }, ci: "running", copilot: "running", ducky: ["pull-41"], mona: ["branch"] },
    { text: "Copilot suggests changes; CI passes.", focus: "pull-41", pull: { state: "open", checks: "success", review: "changes" }, ci: "success", copilot: "success", ducky: ["pull-41", "aw-review"], mona: ["branch"] },
    { text: "Ducky pushes the suggested fix; CI runs again.", focus: "run-41", pull: { state: "open", checks: "running", review: "pending" }, ci: "running", copilot: "idle", ducky: ["pull-41"], mona: ["branch"] },
    { text: "Mona reviews and approves.", focus: "pull-41", pull: { state: "open", checks: "success", review: "approved" }, ci: "success", copilot: "idle", ducky: ["pull-41"], mona: ["pull-41"] },
    { text: "Mona merges; main redeploys.", focus: "branch", pull: { state: "merged", checks: "success", review: "approved" }, ci: "success", copilot: "idle", ducky: ["branch"], mona: ["pull-41", "branch"], branch: "running" },
  ];
  const reviewState = step => {
    const s = REVIEW[step];
    return {
      name: "octo-org/pr-review",
      branch: { name: "main", status: s.branch || "success" },
      issues: [{ id: "issue-40", title: "Search box loses focus", state: step === REVIEW.length - 1 ? "closed" : "open", assignee: "ducky", labels: ["synthetic"] }],
      pulls: [{ id: "pull-41", title: "Keep focus in the search box", size: 90, author: "ducky", closes: "issue-40", ...s.pull }],
      runs: [{ id: "run-41", name: "CI", status: s.ci, for: "pull-41" }],
      agents: [{ id: "aw-review", name: "Copilot code review", engine: "copilot", status: s.copilot, for: step >= 1 && step <= 2 ? "pull-41" : undefined }],
      people: [
        { id: "mona", avatar: "mona", label: "Maintainer", visits: s.mona },
        { id: "ducky", avatar: "ducky", label: "Contributor", visits: s.ducky },
      ],
      flows: [
        { from: "issue-40", to: "pull-41", label: "fixes", active: step < REVIEW.length - 1 },
        { from: "pull-41", to: "run-41", label: "checks", active: s.ci === "running" || s.ci === "queued" },
        ...(step >= 1 && step <= 2 ? [{ from: "pull-41", to: "aw-review", label: "review", active: step === 1 }, { from: "aw-review", to: "pull-41", label: "suggestions", active: step === 2 }] : []),
        ...(step === 4 ? [{ from: "pull-41", to: "branch", label: "approved", active: true }] : []),
        ...(step === REVIEW.length - 1 ? [{ from: "pull-41", to: "branch", label: "merged", active: true }] : []),
      ],
      events: REVIEW.slice(0, step + 1).map(r => ({ text: `${r.text} (synthetic)` })),
    };
  };
  // Features as buildings: each pull request is a floor. Mona and Ducky play the built-in build game as developers:
  // they rework shoddy floors, approve blocked ones, merge, mark drafts ready and start new floors. SYNTHETIC.
  const FEATURES = {
    name: "octo-org/feature-floors",
    host: false,
    features: [{ id: "feat-search", title: "Search" }, { id: "feat-dark", title: "Dark mode" }, { id: "feat-export", title: "Export" }],
    pulls: [
      { id: "pull-50", title: "Search index", state: "merged", review: "approved", checks: "success", author: "mona", feature: "feat-search", health: 92 },
      { id: "pull-51", title: "Search filters", state: "merged", review: "approved", checks: "success", author: "ducky", feature: "feat-search", health: 74 },
      { id: "pull-52", title: "Search ranking", state: "open", checks: "success", author: "copilot", feature: "feat-search", health: 38 },
      { id: "pull-53", title: "Search history", state: "draft", author: "ducky", feature: "feat-search", health: 70 },
      { id: "pull-60", title: "Dark palette", state: "merged", review: "approved", checks: "success", author: "claude", feature: "feat-dark", health: 81 },
      { id: "pull-61", title: "Dark mode toggle", state: "closed", author: "pi", feature: "feat-dark", health: 22 },
      { id: "pull-62", title: "Dark mode images", state: "open", checks: "success", author: "codex", feature: "feat-dark", health: 77 },
    ],
    people: [{ id: "mona", avatar: "mona", label: "Maintainer" }, { id: "ducky", avatar: "ducky", label: "Contributor" }],
    events: [{ text: "Copilot opened a shoddy Search ranking floor (synthetic)" }],
  };

  // The story, one state per step (0 = the town before the story starts). Everything here is synthetic.
  /** @param {number} step */
  const storyState = step => {
    const ci = step < 2 ? null : { id: "run-35", name: "CI", status: step === 2 ? "running" : step === 3 ? "failure" : "success", for: "pull-35" };
    return {
      name: "octo-org/hello-city",
      branch: { name: "main", status: step === 4 ? "running" : "success" },
      features: [{ id: "feat-search", title: "Search" }, { id: "feat-dark", title: "Dark mode" }],
      issues: [
        { id: "issue-29", title: "Search ignores labels", state: "closed", labels: ["synthetic"] },
        { id: "issue-31", title: "Add a quick start", state: "open", assignee: "mona", labels: ["docs"] },
        { id: "issue-33", title: "Keyboard focus is lost after search", state: "open", labels: ["bug"] },
        ...(step >= 1 ? [{ id: "issue-34", title: "Dark mode flickers on load", state: step === 4 ? "closed" : "open", assignee: step >= 2 ? "copilot" : undefined, labels: ["bug"] }] : []),
      ],
      pulls: [
        { id: "pull-30", title: "Match labels in search", state: "merged", size: 120, checks: "success", review: "approved", author: "ducky", closes: "issue-29", feature: "feat-search", health: 88 },
        { id: "pull-32", title: "Add Primer skins", state: "open", size: 420, checks: "success", review: "pending", author: "ducky", health: 71 },
        { id: "pull-28", title: "Refactor the parser", state: "draft", size: 260, author: "mona", feature: "feat-search", health: 84 },
        ...(step >= 2
          ? [{ id: "pull-35", title: "Fix the dark-mode flicker", state: step === 4 ? "merged" : step === 3 ? "open" : "draft", size: 64,
            checks: ci?.status === "running" ? "running" : ci?.status, review: step === 4 ? "approved" : "pending", author: "copilot", closes: "issue-34", feature: "feat-dark", health: step === 3 ? 46 : 79 }]
          : []),
      ],
      runs: [
        { id: "run-32", name: "CI", status: "success", for: "pull-32" },
        { id: "run-pages", name: "Pages", status: step === 4 ? "running" : "success", for: "branch" },
        ...(ci ? [ci] : []),
      ],
      agents: [
        { id: "aw-triage", name: "Issue triage", engine: "copilot", status: step === 1 ? "running" : "idle", for: step === 1 ? "issue-34" : undefined },
        { id: "aw-coding", name: "Coding agent", engine: "copilot", status: step === 2 ? "running" : step > 2 ? "success" : "idle", for: step >= 2 ? "issue-34" : undefined },
        { id: "aw-ci-doctor", name: "CI doctor", engine: "claude", status: step === 3 ? "running" : step === 4 ? "success" : "idle", for: step >= 3 ? "pull-35" : undefined },
        { id: "aw-docs", name: "Daily docs", engine: "codex", status: "idle" },
      ],
      people: [
        { id: "mona", avatar: "mona", label: "Maintainer", visits: step === 4 ? ["pull-35", "branch"] : ["branch", "pull-32"] },
        { id: "ducky", avatar: "ducky", label: "Contributor", visits: step >= 1 && step < 4 ? ["issue-34", "pull-32"] : ["pull-32", "issue-33"] },
      ],
      flows: [
        ...(step === 1 ? [{ from: "issue-34", to: "aw-triage", label: "triage", active: true }] : []),
        ...(step >= 2 ? [{ from: "issue-34", to: "aw-coding", label: "assigned", active: step === 2 }, { from: "issue-34", to: "pull-35", label: "fixes", active: step < 4 }] : []),
        ...(ci ? [{ from: "pull-35", to: "run-35", label: "checks", active: ci.status === "running" }] : []),
        ...(step >= 3 ? [{ from: "run-35", to: "aw-ci-doctor", label: "investigate", active: step === 3 }] : []),
        ...(step === 4 ? [{ from: "pull-35", to: "branch", label: "merged", active: true }] : []),
      ],
      events: [
        "Mona merged pull-30 and closed issue-29",
        "Ducky filed issue-34: Dark mode flickers on load",
        "Copilot opened a draft fix, pull-35",
        "CI failed on pull-35; the CI doctor is investigating",
        "Mona approved and merged pull-35; issue-34 closed",
      ].slice(0, step + 1).map(text => ({ text: `${text} (synthetic)` })),
    };
  };
  const story = [null, "issue-34", "aw-coding", "run-35", "pull-35"].map((focus, i) => ({ focus, data: storyState(i) }));

  function follow(world) {
    demoWorld = world;
    const off = [];
    const on = (type, handler) => off.push(world.on(type, handler));
    on("pull:ready", e => {
      const pull = sim.pulls.find(p => p.id === e.id && p.state === "draft");
      if (pull) ready(pull);
    });
    on("pull:merged", e => {
      const pull = sim.pulls.find(p => p.id === e.id && p.state === "open");
      if (pull) merge(pull, e.by);
    });
    on("comment:added", e => { if (e.text) log(`${e.by} on ${e.target}: ${e.text}`); });
    on("agent:steered", e => {
      const agent = sim.agents.find(a => a.id === e.id && a.status === "running");
      if (agent) agent.guidance = e.text;
      log(`${e.by} to ${e.id}: ${e.text}`);
    });
    return () => {
      for (const remove of off) remove();
      if (demoWorld === world) demoWorld = null;
    };
  }

  function skin(name) {
    const root = document.documentElement, { scheme, tokens } = skins[name];
    root.dataset.scheme = scheme;
    for (const palette of Object.values(skins)) {
      for (const key of Object.keys(palette.tokens)) root.style.removeProperty(key);
    }
    for (const [key, value] of Object.entries(tokens)) root.style.setProperty(key, value);
    root.style.colorScheme = scheme;
  }
  return { game, snapshot, creativeTown, tick, follow, skin, skins, reviewState, review: REVIEW, story, features: FEATURES };
})();
