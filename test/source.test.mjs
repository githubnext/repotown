import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSource, readDispatch, renderSource } from "../src/engine/source.js";
import { createDrafts, liveProfile } from "../src/engine/live-table.js";
import { AGENT } from "../src/engine/editor.js";
import { ACTIONS } from "../src/engine/actions-table.js";
import { toMarkdown } from "../src/engine/workflow.js";
import { toYaml } from "../src/engine/actions.js";
import { TRIGGERS, TOOLS, AW_OUTPUTS, NETWORK, PERMISSIONS } from "../src/engine/catalog.js";

test("ready for review is a pull_request activity in Actions and agentic sources", () => {
  const trigger = "ready_for_review";
  for (const on of [[trigger], ["pull_request", trigger]]) {
    const text = toYaml({ workflow: { on, jobs: ["test"] } });
    assert.equal(text.match(/^ {2}pull_request:/gm).length, 1);
    assert.match(text, on.length === 1 ? /types: \[ready_for_review\]/ : /types: \[opened, synchronize, reopened, ready_for_review\]/);
    assert.deepEqual(parseSource(text, "run").spec.on, on);
  }
  const md = toMarkdown({ name: "Review", engine: "copilot", workflow: { on: trigger, outputs: ["noop"] } });
  assert.match(md, /on:\n {2}pull_request:\n {4}types: \[ready_for_review\]/);
  const parsed = parseSource(md, "agent");
  assert.equal(parsed.spec.on, trigger);
  assert.equal(renderSource(parsed, parsed.spec), md);
  const opened = renderSource(parsed, { ...parsed.spec, on: "pull_request" });
  assert.match(opened, /types: \[opened\]/);
  assert.equal(renderSource(parseSource(opened, "agent"), parsed.spec), md);
  const scheduled = renderSource(parsed, { ...parsed.spec, on: "schedule", schedule: "1w" });
  assert.match(scheduled, /on:\n {2}schedule: weekly\n/);
  assert.equal(renderSource(parseSource(scheduled, "agent"), parsed.spec), md);
});

test("promoting a combined agentic PR trigger to ready-only keeps its filters", () => {
  const text = "---\non:\n  pull_request:\n    branches: [dev]\n    types: [opened, ready_for_review]\n---\nReview\n";
  const ready = text.replace("opened, ", "");
  assert.ok(parseSource(text, "agent").kept.includes("on: pull_request: ready_for_review"));
  edit(text, { on: "ready_for_review" }, ready);
  edit(text.replace("on:\n", "on:\n  issues:\n"), { on: "ready_for_review" }, ready);
  edit(text, { reaction: "eyes" }, text.replace("\n---\n", '\n  reaction: "eyes"\n---\n'));
  const inline = "---\non:\n  pull_request: { branches: [dev], types: [ready_for_review] } # review\n---\n";
  edit(inline, { on: "pull_request" }, inline.replace("ready_for_review", "opened"));
});

test("editing ready activity preserves existing PR filters and unrelated workflow sections", () => {
  const text = "on:\n  pull_request:\n    branches: [dev]\n    types: [opened, labeled]\n  custom_event:\njobs: {}\n";
  const original = parseSource(text, "run");
  const both = renderSource(original, { ...original.spec, on: ["pull_request", "ready_for_review"] });
  assert.equal(both, text.replace("labeled]", "labeled, ready_for_review]"));
  const parsed = parseSource(both, "run");
  assert.equal(renderSource(parsed, original.spec), text);
  const only = renderSource(parsed, { ...parsed.spec, on: ["ready_for_review"] });
  assert.equal(only, text.replace("opened, labeled", "ready_for_review"));
  const inline = parseSource("on: [push, pull_request]\njobs: {}\n", "run");
  const expanded = renderSource(inline, { ...inline.spec, on: [...inline.spec.on, "ready_for_review"] });
  assert.equal(expanded.match(/^ {2}pull_request:/gm).length, 1);
  assert.doesNotMatch(expanded, /branches:/);
  assert.deepEqual(parseSource(expanded, "run").spec.on, ["push", "pull_request", "ready_for_review"]);
});

test("dispatch roles use frontmatter only and require nonempty manual inputs for inferred workers", () => {
  const read = yaml => readDispatch(`---\n${yaml}\n---\nsafe-outputs:\n  dispatch-workflow:\n`);
  assert.equal(read("on:\n  workflow_dispatch:\n    inputs: {}").dispatchRole, null);
  assert.equal(read("on:\n  workflow_dispatch:\n  push:\n    inputs:\n      task:").dispatchRole, null);
  assert.equal(read("on:\n  schedule: daily\n  workflow_dispatch:\n    inputs: { task: { type: string } }").dispatchRole, "worker");
  assert.equal(read("safe-outputs:\n  dispatch-workflow: {}").dispatchRole, "orchestrator");
  assert.deepEqual(read("safe-outputs:\n  dispatch-workflow: { workflows: [a, 'b'] }").targets, ["a", "b"]);
});

const AGENTIC = `---
# Triage new issues
on:
  issues:
    types: [opened, reopened]
  workflow_dispatch:
  reaction: eyes
  roles: all
permissions:
  contents: read
  issues: read
  actions: write
engine:
  id: copilot
  model: gpt-5
network:
  allowed:
    - defaults
    - "*.example.com"
  firewall: true
tools:
  github:
    toolsets: [issues, labels]
  serena: ["go"]
safe-outputs:
  add-labels:
    allowed: [bug, enhancement]
  add-comment:
  staged: true
timeout-minutes: 15
mcp-servers:
  tavily:
    url: https://mcp.tavily.com
---

# Issue triage

Label the issue.
`;

test("parseSource reads the repo-memory branch-name and keeps it as written", () => {
  const p = parseSource("---\ntools:\n  repo-memory:\n    branch-name: memory/triage\n  edit:\n---\nHi\n", "agent");
  assert.equal(p.spec.memoryBranch, "memory/triage");
  assert.match(renderSource(p, { ...p.spec, tools: ["repo-memory"] }), / {2}repo-memory:\n {4}branch-name: memory\/triage\n---/);
  assert.throws(() => renderSource(p, { ...p.spec, memoryBranch: "memory/other" }), /kept as written/);
  assert.equal(parseSource("---\ntools:\n  repo-memory:\n---\n", "agent").spec.memoryBranch, "");
});

test("parseSource reads gh-aw blocks and lists what stays as written; an unchanged spec gives the file back", () => {
  const p = parseSource(AGENTIC, "agent");
  assert.deepEqual({ ...p.spec, prompt: undefined }, { on: "issues", schedule: null, reaction: "eyes", stopAfter: null, engine: "copilot", model: "gpt-5", network: ["defaults"], permissions: ["contents", "issues"],
    tools: ["github"], outputs: ["add-labels", "add-comment"], memoryBranch: "", timeoutMinutes: 15, imports: [], maxAic: null, maxDailyAic: null, prompt: undefined });
  assert.equal(p.spec.prompt, "\n# Issue triage\n\nLabel the issue.\n");
  assert.deepEqual(p.kept, ["mcp-servers:", "on: workflow_dispatch", "on: roles", "network: allowed: *.example.com", "network: firewall",
    "permissions: actions", "tools: serena", "safe-outputs: staged"]);
  assert.equal(renderSource(p, p.spec), AGENTIC);
  const crlf = AGENTIC.replace(/\n/g, "\r\n");
  assert.equal(renderSource(parseSource(crlf, "agent"), parseSource(crlf, "agent").spec), crlf);
});

test("gh-aw schedule presets round-trip and edit only the schedule value", () => {
  const text = "---\non:\n  schedule: 'daily' # run regularly\n  workflow_dispatch:\n---\n\nRun checks.\n";
  const p = parseSource(text, "agent");
  assert.equal(p.spec.schedule, "1d");
  for (const [schedule, yaml] of [["1h", "hourly"], ["12h", "every 12 hours"], ["1d", "daily"], ["1w", "weekly"]]) {
    const edited = renderSource(p, { ...p.spec, schedule });
    assert.equal(edited, text.replace("'daily'", `'${yaml}'`));
    const exported = toMarkdown({ workflow: { on: "schedule", schedule } });
    assert.ok(exported.includes(`\n  schedule: ${yaml}\n`));
    assert.equal(parseSource(exported, "agent").spec.schedule, schedule);
  }
  const custom = text.replace(" 'daily'", "\n    - cron: '30 5 * * 1'");
  const c = parseSource(custom, "agent");
  assert.equal(c.spec.schedule, null);
  assert.throws(() => renderSource(c, { ...c.spec, schedule: "1h" }), /custom schedule/);
  assert.equal(renderSource(c, { ...c.spec, prompt: "\nAnother prompt.\n" }), custom.replace("Run checks.", "Another prompt."));
});

test("renderSource rewrites only the changed blocks and keeps every other line, setting and section", () => {
  const p = parseSource(AGENTIC, "agent");
  const out = renderSource(p, { ...p.spec, on: "workflow_dispatch", reaction: null, engine: "claude", network: ["defaults", "node"], permissions: ["contents"],
    tools: ["github", "bash"], outputs: ["add-labels"], timeoutMinutes: 20, prompt: `${p.spec.prompt}\nMore.\n` }, { branch: "main", name: "Triage" });
  assert.equal(out, `---
# Triage new issues
on:
  workflow_dispatch:
  roles: all
permissions:
  contents: read
  actions: write
engine:
  id: claude
  model: gpt-5
network:
  allowed:
    - defaults
    - "*.example.com"
    - node
  firewall: true
tools:
  github:
    toolsets: [issues, labels]
  serena: ["go"]
  bash:
safe-outputs:
  add-labels:
    allowed: [bug, enhancement]
  staged: true
timeout-minutes: 20
mcp-servers:
  tavily:
    url: https://mcp.tavily.com
---

# Issue triage

Label the issue.

More.
`);
  assert.equal(parseSource(out, "agent").spec.on, "workflow_dispatch", "picking a kept trigger drops the old one");
  // A new trigger takes the old one's place, with its default settings; new sections join the frontmatter.
  const swapped = renderSource(p, { ...p.spec, on: "slash_command", imports: ["shared/reporting.md"] }, { name: "Issue triage" });
  assert.match(swapped, /^on:\n {2}slash_command:\n {4}name: issue-triage\n {2}workflow_dispatch:\n/m);
  assert.match(swapped, /mcp-servers:\n {2}tavily:\n {4}url: https:\/\/mcp\.tavily\.com\nimports:\n {2}- shared\/reporting\.md\n---\n/);
  assert.throws(() => renderSource(p, { ...p.spec, tools: ["nope"] }), /tools has "nope"/);
});

test("parts blocks cannot encode are locked, and GitHub Actions files keep their jobs", () => {
  const agent = parseSource("---\non: issues\npermissions: read-all\n---\nHi\n", "agent");
  assert.equal(agent.locked.permissions, "permissions: read-all");
  assert.ok(agent.kept.includes("permissions: read-all"));
  assert.throws(() => renderSource(agent, { ...agent.spec, permissions: ["issues"] }), /permissions: read-all: kept as written/);
  assert.match(renderSource(agent, { ...agent.spec, tools: ["github"] }), /^---\non: issues\npermissions: read-all\ntools:\n {2}github:\n---\nHi\n$/);

  const ci = "name: CI\non: [push, pull_request]  # every change\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n";
  const p = parseSource(ci, "run");
  assert.deepEqual([p.spec.on, p.spec.permissions, p.kept], [["push", "pull_request"], [], ["name:", "jobs:"]]);
  assert.equal(renderSource(p, { ...p.spec, on: ["push", "workflow_dispatch"] }), ci.replace("on: [push, pull_request]  # every change", "on: [push, workflow_dispatch]"));
  // A schedule needs a cron, so on: becomes a map; new permissions go before jobs:, and a write scope covers its read.
  const out = renderSource(p, { ...p.spec, on: ["push", "schedule"], permissions: ["contents:read", "contents:write"] });
  assert.equal(out, "name: CI\non:\n  push:\n  schedule:\n    - cron: \"0 6 * * *\"\npermissions:\n  contents: write\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n");
  const target = parseSource("on:\n  pull_request_target:\n    types: [opened]\njobs: {}\n", "run");
  assert.deepEqual([target.spec.on, target.kept], [[], ["jobs:", "on: pull_request_target"]]);
  assert.equal(renderSource(target, { ...target.spec, on: ["workflow_dispatch"] }), "on:\n  pull_request_target:\n    types: [opened]\n  workflow_dispatch:\njobs: {}\n");
});

test("drafts keep changes per workflow file across building ids, and the live profile edits them", () => {
  const drafts = createDrafts(), file = { path: ".github/workflows/ci.yml", sha: "a".repeat(40), head: "b".repeat(40), branch: "main", kind: "run", content: "on: push\njobs: {}\n" };
  drafts.load("run-1", file);
  const runs = [];
  const profile = liveProfile(ACTIONS, drafts, { run: e => runs.push(e.id), save: async () => "" });
  assert.deepEqual(profile.stations.map(st => st.id), ["triggers", "permissions", "search", "yaml"]);
  assert.deepEqual(Object.keys(profile.groups), ["on", "perm"]);
  assert.equal(drafts.dirty("run-1"), false);
  profile.set(null, "run-1", { ...profile.spec({ id: "run-1" }), on: ["push", "workflow_dispatch"] });
  assert.equal(drafts.text("run-1"), "on: [push, workflow_dispatch]\njobs: {}\n");
  assert.equal(drafts.dirty("run-1"), true);
  assert.equal(drafts.load("run-2", file), drafts.load("run-1", file), "the next run of the same workflow finds the draft");
  assert.equal(drafts.dirty("run-2"), true);
  profile.dispatch(null, { id: "run-2" });
  assert.deepEqual(runs, ["run-2"]);
  drafts.saved("run-2");
  assert.equal(drafts.dirty("run-2"), false);
  assert.deepEqual(liveProfile(AGENT, drafts, {}).stations.map(st => st.id), ["craft", "engine", "network", "permissions", "settings", "search", "md"]);
});

function edit(text, patch, expected) {
  const original = parseSource(text, "agent");
  const spec = { ...original.spec, ...patch };
  assert.equal(renderSource(original, structuredClone(original.spec)), text);
  const result = renderSource(original, spec);
  assert.equal(result, expected);
  const again = parseSource(result, "agent");
  assert.deepEqual(again.spec, spec);
  assert.equal(renderSource(again, again.spec), expected);
}

test("model editing round-trips top-level and legacy nested selections without changing other settings", () => {
  const top = '---\nengine: copilot\nmodel: "router/economy" # cost\n---\nPrompt\n';
  edit(top, { model: "router/robust" }, top.replace("router/economy", "router/robust"));
  edit(top, { model: "" }, '---\nengine: copilot\n---\nPrompt\n');
  edit("---\nmodel: agent\n---\n", { model: "null" }, '---\nmodel: "null"\n---\n');
  const nested = "---\nengine:\n    id: copilot\n    model: 'gpt-5' # pinned\n    version: latest\n---\nPrompt\n";
  edit(nested, { model: "router/balanced" }, nested.replace("gpt-5", "router/balanced"));
  edit(nested, { model: "" }, nested.replace("    model: 'gpt-5' # pinned\n", ""));
  const draft = createDrafts();
  draft.load("a", { kind: "agent", path: ".github/workflows/test.md", content: top, sha: "a" });
  draft.set("a", { ...draft.spec("a"), model: "copilot/gpt-5" });
  assert.equal(draft.dirty("a"), true);
  draft.saved("a");
  assert.equal(draft.spec("a").model, "copilot/gpt-5");
  assert.equal(draft.dirty("a"), false);
  for (const yaml of ["model: [a, b]", "model: ${{ inputs.model }}", "model: router\nmodel: router/economy",
    "engine:\n  id: copilot\n  model: gpt-5\nmodel: router", "engine:\n  id: copilot\n  model: gpt-5\n  model: gpt-6"]) {
    const text = `---\n${yaml}\n---\nBefore`;
    const parsed = parseSource(text, "agent");
    assert.throws(() => renderSource(parsed, { ...parsed.spec, model: "router/robust" }), /kept as written/);
    assert.equal(renderSource(parsed, { ...parsed.spec, prompt: "After" }), text.replace("Before", "After"));
  }
});

test("simulation queue deliveries do not add unsupported gh-aw keys", () => {
  const text = toMarkdown({ name: "Triage", workflow: { outputs: ["enqueue", "create-issue"] } });
  assert.deepEqual(parseSource(text, "agent").spec.outputs, ["create-issue"]);
  assert.doesNotMatch(text, /^\s*enqueue:/m);
});

for (const on of Object.keys(TRIGGERS)) {
  test(`exported ${on} workflow survives a tile edit with every catalog entry`, () => {
    const workflow = { on, tools: Object.keys(TOOLS), outputs: Object.keys(AW_OUTPUTS), network: Object.keys(NETWORK),
      permissions: Object.keys(PERMISSIONS), imports: ["shared/setup.md"], stopAfter: "+2d", reaction: "eyes" };
    const text = toMarkdown({ name: "Example", workflow });
    const { spec } = parseSource(text, "agent");
    for (const [key, value] of Object.entries(workflow)) assert.deepEqual(spec[key], value);
    edit(text, { engine: "claude" }, text.replace("engine: copilot", "engine: claude"));
  });
}

for (const [name, text] of [
  ["mixed line endings", "\uFEFF---  \r\nname: Example\ntools:\r\n  github:\n  future: true\r\n--- \n# Title\r\nEnd"],
  ["no newline after the closing delimiter", "---\ntools:\n  github:\n---"],
  ["literal delimiter inside YAML", "---\ndescription: |-\n  ---\n  tools: not a tile\ntools:\n  github:\n---\n\n---\n"],
  ["long prompt with embedded fences", `---\ntools:\n  github:\n---\n\n${"abc ".repeat(1000)}\n---\n\`\`\`yaml\non: push\n\`\`\`\n`],
]) {
  test(`tile edits preserve ${name}`, () => {
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    edit(text, { tools: ["github", "bash"] }, text.replace(/(^ {2}github:\r?\n(?: {2}future: true\r?\n)?)/m, `$1  bash:${eol}`));
  });
}

test("prompt-only edits preserve the exact frontmatter, including mixed endings and unsupported YAML", () => {
  const front = "---\r\non: {push: {branches: [dev]}}\ntools: &tools\r\n  custom: true\n---\n";
  edit(front + "Before", { prompt: "After\n" }, front + "After\r\n");
  edit("Just markdown\n", { tools: ["bash"] }, "---\ntools:\n  bash:\n---\nJust markdown\n");
});

for (const [name, yaml, field, change] of /** @type {const} */ ([
  ["flow map trigger", "on: {issues: {types: [opened]}}", "reaction", "eyes"],
  ["list trigger", "on:\n  - issues\n  - custom", "stopAfter", "+1d"],
  ["aliased trigger", "on: *events", "reaction", "eyes"],
  ["anchored tools", "tools: &shared\n  github:", "tools", ["bash"]],
  ["duplicate section", "tools:\n  github:\n\"tools\":\n  bash:", "tools", []],
  ["duplicate nested key", "engine:\n  id: copilot\n  id: claude", "engine", "claude"],
  ["both timeout spellings", "timeout_minutes: 10\ntimeout-minutes: 15", "timeoutMinutes", 20],
  ["duplicate imports", "imports: [a.md, a.md]", "imports", ["b.md"]],
  ["too many imports", `imports: [${Array.from({ length: 9 }, (_, i) => `${i}.md`).join(", ")}]`, "imports", ["b.md"]],
  ["structured imports", "imports:\n  - path: shared/example.md\n    inputs: {}", "imports", ["b.md"]],
  ["custom reaction", "on:\n  issues:\n  reaction: future", "reaction", "eyes"],
  ["complex allowed list", "network:\n  allowed: [defaults, {custom: true}]", "network", ["node"]],
])) {
  test(`${name} stays opaque without blocking independent edits`, () => {
    const text = `---\n${yaml}\n---\nBefore`;
    const p = parseSource(text, "agent");
    assert.ok(p.locked[field]);
    assert.throws(() => renderSource(p, { ...p.spec, [field]: change }), /kept as written/);
    edit(text, { prompt: "After" }, text.replace("Before", "After"));
    edit(text, { outputs: ["add-comment"] }, text.replace("---\nBefore", "safe-outputs:\n  add-comment:\n---\nBefore"));
  });
}

test("map removals retain comments, unknown siblings, nested settings and following sections", () => {
  const text = `---
tools: # inventory
    github:
        toolsets: [issues]
    bash:
        - "echo hello"

    # Keep the custom tool
    custom tool:
        script: |
            echo hello
safe-outputs:
  add-comment:
# Next section
future key: [a, b]
---
Body`;
  edit(text, { tools: ["github"], outputs: [] }, text.replace('    bash:\n        - "echo hello"\n', "").replace("safe-outputs:\n  add-comment:\n", ""));
});

test("network changes retain domain spelling, custom indent, comments and sibling settings", () => {
  const text = `---
network:
  allowed: # keep
      - 'node' # old
      # Important
      - '*.internal'  # DNS
      - "github"
  firewall: true
---
`;
  edit(text, { network: ["github", "python"] }, text.replace("      - 'node' # old\n", "").replace("  firewall:", "      - python\n  firewall:"));
  const flow = `---\nnetwork:\n  allowed: ["a,b # x", 'github', node] # keep\n---`;
  edit(flow, { network: ["github", "go"] }, flow.replace(", node]", ", go]"));
  const repeated = `---\nnetwork:\n  allowed: ['example.org', "example.org", "a] # b", node] # [keep]\n---`;
  edit(repeated, { network: ["go"] }, repeated.replace(", node]", ", go]"));
});

test("editing imports preserves block and flow spellings and comments", () => {
  const block = "---\nimports: # shared\n- 'a.md' # keep\n- b.md\n# next\n---\n";
  edit(block, { imports: ["a.md", "c.md"] }, block.replace("b.md", "c.md"));
  const flow = `---\nimports: ["a.md", b.md] # shared\n---`;
  edit(flow, { imports: ["a.md", "c.md"] }, flow.replace("b.md", "c.md"));
  edit(flow, { imports: ["b.md", "a.md"] }, flow.replace('"a.md", b.md', 'b.md, "a.md"'));
  edit(block, { imports: ["b.md", "a.md"] }, block.replace("- 'a.md' # keep\n- b.md", "- b.md\n- 'a.md' # keep"));
});

test("declarative engines export their definition without replacing local imports or pins", () => {
  for (const path of ["shared/goose.md", "github/gh-aw/.github/workflows/shared/goose.md@v1"]) {
    const md = toMarkdown({ workflow: { engine: "goose", imports: [path] } });
    assert.deepEqual(parseSource(md, "agent").spec.imports, [path]);
  }
  const text = "---\nengine: copilot\nimports: [shared/setup.md] # keep\n---\n";
  const drafts = createDrafts();
  drafts.load("a", { path: "a.md", kind: "agent", content: text });
  const select = engine => drafts.set("a", { ...drafts.spec("a"), engine });
  select("aider");
  select("pydantic-ai");
  const exported = drafts.text("a"), parsed = parseSource(exported, "agent");
  assert.equal(parsed.spec.engine, "pydantic-ai");
  assert.equal(parsed.spec.imports.length, 2);
  assert.equal(parsed.spec.imports[0], "shared/setup.md");
  assert.match(parsed.spec.imports[1], /^pydantic\/pydantic-ai\/src\/pydantic_ai_harness\/gh-aw\/pydantic\.md@[a-f0-9]{40}$/);
  assert.equal(renderSource(parsed, parsed.spec), exported);
  select("copilot");
  assert.equal(drafts.text("a"), text);

  const locked = parseSource("---\nimports:\n  - path: shared/a.md\n    inputs: {}\n---\n", "agent");
  assert.throws(() => renderSource(locked, { ...locked.spec, engine: "cursor" }), /cannot add the engine import/);
});

test("selecting a third trigger promotes its original configuration without losing other triggers", () => {
  const text = "---\non:\n  issues:\n  push:\n    branches: [release]\n  schedule: weekly\n  future: true\n---";
  edit(text, { on: "schedule", schedule: "1w" }, text.replace("  schedule: weekly\n", "").replace("  issues:", "  schedule: weekly"));
  const flow = `---\non: [issues, "future: event"]  # events\n---`;
  edit(flow, { reaction: "eyes" }, `---\non:  # events\n  issues:\n  "future: event":\n  reaction: "eyes"\n---`);
});

test("changing settings preserves quoted keys, values and adjacent comments", () => {
  const text = `---
'on':
  issues:
  'reaction': 'eyes' # feedback
  stop-after: "+1d" # limit
engine:
  "id" :  'copilot'  # provider
  # untouched
  model: custom
timeout_minutes: 10  # deadline
---`;
  edit(text, { engine: "claude", reaction: "heart", stopAfter: "+2h", timeoutMinutes: 20 },
    text.replace("copilot", "claude").replace("eyes", "heart").replace("+1d", "+2h").replace("10", "20"));
});

test("drafts reject destructive collisions and can still save an independent change", () => {
  const drafts = createDrafts();
  drafts.load("a", { path: "a.md", kind: "agent", content: AGENTIC });
  const base = drafts.spec("a");
  assert.throws(() => drafts.set("a", { ...base, permissions: ["actions"] }), /permissions: actions/);
  assert.throws(() => drafts.set("a", { ...base, engine: null }), /extra settings/);
  assert.equal(drafts.dirty("a"), false);
  drafts.set("a", { ...base, prompt: "Updated" });
  drafts.saved("a");
  assert.equal(drafts.text("a"), AGENTIC.slice(0, -base.prompt.length) + "Updated");
  assert.equal(drafts.dirty("a"), false);
});
