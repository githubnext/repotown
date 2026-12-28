// The repository-city vocabulary: entity kinds and their states, mascots, agent engines, zones and limits.
const STATES = {
  issue: ["open", "closed"],
  pull: ["draft", "open", "merged", "closed"],
  run: ["queued", "running", "success", "failure", "cancelled"],
  deployment: ["queued", "pending", "running", "success", "failure", "inactive", "unknown"],
  release: ["published", "prerelease"],
  agent: ["idle", "running", "success", "failure"],
  // Dependency boats carry external releases; a Dependabot alert sinks the bow.
  dependency: ["healthy", "outdated", "alert"],
  // A code scanning alert is a hazard plot in the Issues district: open until fixed in code or dismissed.
  scan: ["open", "fixed", "dismissed"],
  // A repository security advisory, as GitHub models it: a private vulnerability report waits in triage until a
  // maintainer accepts it as a draft or closes it; a draft is published or closed; a closed one reopens as a draft.
  // Only GitHub withdraws a published advisory.
  advisory: ["triage", "draft", "published", "closed", "withdrawn"],
  // A repo-memory branch's data center, derived: empty, stored (it holds files) or writing (a workflow using it runs).
  memory: ["empty", "stored", "writing"],
  // The Actions secrets and variables bank, derived: empty (nothing configured) or stored.
  bank: ["empty", "stored"],
  planetarium: ["installed"],
  observatory: ["installed"],
  // Findings of the SOC 2 evidence check: potential violations, evidence gaps, or no exceptions observed. Never a certification.
  soc2: ["review", "unknown", "clear"],
  queue: ["waiting", "empty"],
  playbook: ["empty", "disabled", "enabled"],
  // The playbook simulation's meeting room: idle between briefings, in session while residents attend one.
  meeting: ["idle", "active"],
  portal: ["open"],
  // Derived from a feature's floors (its pull requests), never set in data.
  feature: ["planned", "building", "blocked", "shipped"],
};
const CHECKS = ["success", "failure", "running", "pending"];
const REVIEWS = ["approved", "changes", "pending"];
const BRANCH_STATES = ["success", "failure", "running", "pending"];
// Dependabot alert severities, mildest first: a worse alert leaks more oil.
const SEVERITIES = ["low", "moderate", "high", "critical"];
// Code scanning alert severities, mildest first: rule severities (note to error), then security severities.
const SCAN_SEVERITIES = ["note", "warning", "error", "low", "medium", "high", "critical"];
// An advisory's CVE: requested from GitHub (the CNA), reserved after GitHub's review, published once the advisory is.
const CVE_STATES = ["requested", "reserved", "published"];
// Offline catalog of import-based engines from github/gh-aw/.github/aw/engines.json.
const DECLARATIVE_ENGINES = {
  aider: "Aider", crush: "Crush", cursor: "Cursor", "deepseek-harness": "DeepSeek Harness", factory: "Factory Droid",
  goose: "Goose", kiro: "Kiro", langgraph: "LangGraph", "mini-swe-agent": "mini-SWE-agent", opencode: "OpenCode", "pydantic-ai": "Pydantic AI",
};
const ENGINE_NAMES = { codex: "Codex", claude: "Claude", copilot: "Copilot", pi: "Pi", agy: "Antigravity", ...DECLARATIVE_ENGINES };
const ENGINES = Object.keys(ENGINE_NAMES);
const MODEL_ROUTERS = { router: "Automatic", "router/economy": "Economy", "router/balanced": "Balanced", "router/robust": "Robust" };
export const AVATAR_NAMES = {
  mona: "Mona", ducky: "Ducky", waypoint: "Waypoint", tusk: "Professor Tusk",
  pip: "Pip", patch: "Patch", beacon: "Beacon", howl: "Howl",
};
const AVATARS = Object.keys(AVATAR_NAMES);
export function residentName(person) {
  const name = AVATAR_NAMES[person.avatar];
  return person.id === person.avatar ? name : `${name} (${person.id})`;
}
const AVATAR_FILES = Object.fromEntries(AVATARS.map(id => [id, `assets/avatars/${id}.jpg`]));
// The town hall's reserved id: flows and runs reference the default branch as "branch".
const HALL = "branch";
// The Actions secrets and variables bank's reserved id. GitHub caps a repository at 100 secrets and 500 variables.
const BANK = "actions:secrets", MAX_SECRETS = 100, MAX_VARIABLES = 500, MAX_VARIABLE_VALUE = 4000;
// The local lot residents walk to for a playbook briefing. Repository ids never use the reserved prefix.
const MEETING_ROOM = "meeting:room";
const CAFETERIA = "meeting:cafeteria";
// Keep the dependency district for existing maps; boats and release docks ignore land zoning.
const KINDS = ["issue", "pull", "run", "agent", "dependency", "queue", "deployment"];
// Building kinds that take a lot in another kind's district: a feature building stands with the pull requests.
const ZONE_OF = { feature: "pull", memory: "agent", bank: "run", scan: "issue", advisory: "issue", planetarium: "agent" };
const zoneOf = kind => ZONE_OF[kind] || kind;
// Each zone grows toward its own diagonal from the town hall. Maps may override.
const ZONES = { issue: [-1, -1], pull: [1, -1], run: [1, 1], agent: [-1, 1], dependency: [0, 1], queue: [-1, 0], deployment: [1, 0] };
const KIND_NAMES = { hall: "Default branch", issue: "Issue", pull: "Pull request", feature: "Feature", run: "Actions run", deployment: "Deployment", release: "Release", agent: "Agentic workflow", dependency: "Dependency", scan: "Code scanning alert", advisory: "Security advisory", memory: "Repo memory", bank: "Actions secrets and variables", queue: "Work queue", person: "Person", planetarium: "UI extension", observatory: "Observability Center", soc2: "SOC 2 evidence check", playbook: "Playbook", meeting: "Meeting room", portal: "Portal" };
const BUILDINGS = { hall: "town hall", issue: "zoned plot", pull: "construction", feature: "construction stack", run: "factory", deployment: "airport", release: "Shipyard dock", agent: "agent factory", dependency: "docked boat", scan: "hazard plot", advisory: "quarantine plot", memory: "data center", bank: "bank vault", queue: "crate stack", person: "walker", planetarium: "planetarium", observatory: "receiving station", soc2: "audit archive", playbook: "crafting table", meeting: "meeting room" };
const DISTRICTS = { issue: "Issues", pull: "Pull requests", run: "Actions", deployment: "Deployments", agent: "Agents", dependency: "Dependencies", queue: "Work queues" };
export const PLAYBOOK_ICONS = { investigate: "search", review: "git-pull-request", ready: "git-pull-request-draft", repair: "tools", code: "code", delegate: "agent",
  createIssue: "issue-opened", createEpic: "git-branch", assign: "agent", place: "repo-push", closeEpic: "issue-closed", meeting: "calendar", standup: "comment-discussion", chat: "comment",
  specify: "file-code", clarify: "comment-discussion", reviewSpec: "eye", writeTests: "file-code", checkBehavior: "check-circle", explore: "search", commitPush: "repo-push",
  stabilizeTests: "tools" };
// Each sign is an Octicon on its GitHub state colour (theme token), the same pairing github.com uses.
const SIGNS = {
  "issue:open": ["issue-opened", "open"], "issue:closed": ["issue-closed", "done"], "issue:not-planned": ["circle-slash", "idle"],
  "pull:open": ["git-pull-request", "open"], "pull:draft": ["git-pull-request-draft", "idle"],
  "pull:merged": ["git-merge", "done"], "pull:closed": ["git-pull-request-closed", "fail"],
  // An open pull request without an approving review blocks its building until a developer approves it.
  "pull:blocked": ["circle-slash", "warn"],
  "pull:conflict": ["x-circle", "fail"],
  "feature:planned": ["stack", "idle"], "feature:building": ["tools", "run"], "feature:blocked": ["circle-slash", "warn"], "feature:shipped": ["package", "done"],
  "run:queued": ["clock", "idle"], "run:running": ["sync", "run"], "run:success": ["check-circle", "ok"],
  "run:failure": ["x-circle", "fail"], "run:cancelled": ["circle-slash", "idle"],
  "deployment:queued": ["clock", "idle"], "deployment:pending": ["hourglass", "run"], "deployment:running": ["sync", "run"],
  "deployment:success": ["rocket", "ok"], "deployment:failure": ["x-circle", "fail"],
  "deployment:inactive": ["circle-slash", "idle"], "deployment:unknown": ["globe", "idle"],
  "release:published": ["tag", "ok"], "release:prerelease": ["hourglass", "run"],
  "agent:idle": ["workflow-ai", "idle"], "agent:pending": ["clock", "idle"], "agent:running": ["workflow-ai", "agent"], "agent:success": ["check-circle", "ok"], "agent:failure": ["x-circle", "fail"], "agent:threat": ["shield-x", "fail"],
  "lab:idle": ["agent", "idle"], "lab:running": ["agent", "agent"],
  "dependency:healthy": ["package", "ok"], "dependency:outdated": ["hourglass", "warn"], "dependency:alert": ["zap", "fail"],
  "scan:open": ["shield", "warn"], "scan:fixed": ["shield-check", "done"], "scan:dismissed": ["shield-x", "idle"],
  "advisory:triage": ["shield", "fail"], "advisory:draft": ["shield-lock", "fail"], "advisory:published": ["megaphone", "done"],
  "advisory:closed": ["shield-x", "idle"], "advisory:withdrawn": ["circle-slash", "idle"],
  "memory:empty": ["database", "idle"], "memory:stored": ["database", "info"], "memory:writing": ["sync", "agent"],
  "bank:empty": ["lock", "idle"], "bank:stored": ["lock", "info"],
  "queue:waiting": ["stack", "warn"], "queue:empty": ["stack", "idle"],
  "planetarium:installed": ["star-fill", "ok"],
  "soc2:review": ["shield", "warn"], "soc2:unknown": ["search", "idle"], "soc2:clear": ["book", "info"],
  "meeting:idle": ["calendar", "idle"], "meeting:active": ["comment-discussion", "run"],
  "portal:open": ["sync", "accent"],
  "playbook:empty": ["plus", "accent"], "playbook:enabled": ["check-circle", "ok"],
  ...Object.fromEntries(Object.entries(PLAYBOOK_ICONS).map(([action, icon]) => [`playbook:${action}`, [icon, "idle"]])),
};
// Agentic workflow blocks, each [name, octicon, tone]: the WHEN trigger, the DO tools and the THEN safe outputs.
// Triggers and outputs the city has no building for still export to gh-aw; they run from the crafting table.
const TRIGGERS = {
  issues: ["Issue opened", "issue-opened", "open"], pull_request: ["Pull request opened", "git-pull-request", "open"],
  ready_for_review: ["Ready for review", "git-pull-request-draft", "open"],
  issue_comment: ["Comment added", "comment", "info"], schedule: ["Schedule", "clock", "run"],
  workflow_dispatch: ["Manual run", "play", "agent"], push: ["Push to branch", "repo-push", "done"],
  pull_request_review: ["Review submitted", "eye", "open"], workflow_run: ["CI run completed", "workflow", "run"],
  slash_command: ["Slash command", "command-palette", "agent"], discussion: ["Discussion created", "comment-discussion", "info"],
  discussion_comment: ["Discussion comment", "comment-discussion", "info"], release: ["Release published", "rocket", "done"],
};
const TOOLS = {
  github: ["GitHub", "workflow", "idle"], edit: ["Edit files", "pencil", "idle"], bash: ["Bash", "terminal", "idle"],
  "web-fetch": ["Web fetch", "globe", "idle"], "web-search": ["Web search", "search", "idle"],
  "cache-memory": ["Cache memory", "database", "info"], "repo-memory": ["Repo memory", "git-branch", "info"],
  "comment-memory": ["Comment memory", "comment", "info"],
  playwright: ["Playwright", "browser", "idle"], "agentic-workflows": ["Agentic workflows", "workflow-ai", "agent"],
};
const AW_OUTPUTS = {
  "create-issue": ["Create issue", "issue-opened", "open"], "add-comment": ["Add comment", "comment", "info"],
  "create-pull-request": ["Create pull request", "git-pull-request", "open"], "add-labels": ["Add labels", "tag", "warn"],
  "close-issue": ["Close issue", "issue-closed", "done"], "update-issue": ["Update issue", "pencil", "warn"],
  "remove-labels": ["Remove labels", "tag", "idle"], "assign-to-agent": ["Assign to agent", "agent", "agent"],
  "add-reviewer": ["Add reviewer", "eye", "info"], "create-pull-request-review-comment": ["Review comment", "comment", "open"],
  "push-to-pull-request-branch": ["Push to PR branch", "repo-push", "open"], "close-pull-request": ["Close pull request", "git-pull-request-closed", "fail"],
  "create-discussion": ["Create discussion", "comment-discussion", "info"], "create-code-scanning-alert": ["Code scanning alert", "shield", "fail"],
  "upload-asset": ["Upload asset", "package", "idle"], "missing-tool": ["Report missing tool", "tools", "warn"],
  noop: ["No-op", "circle-slash", "idle"],
};
const OUTPUTS = { ...AW_OUTPUTS, enqueue: ["Enqueue work (City only)", "stack", "warn"] };
// network: allowed ecosystem identifiers and read-only permissions: scopes (gh-aw writes only through safe outputs).
const NETWORK = {
  defaults: ["Defaults", "globe", "info"], github: ["GitHub", "net-github", "idle"], node: ["Node.js", "net-node", "ok"],
  python: ["Python", "net-python", "info"], go: ["Go", "net-go", "open"], java: ["Java", "net-java", "warn"],
  dotnet: [".NET", "net-dotnet", "agent"], ruby: ["Ruby", "net-ruby", "fail"], rust: ["Rust", "net-rust", "warn"],
  containers: ["Containers", "net-containers", "info"], playwright: ["Playwright", "net-playwright", "idle"], "linux-distros": ["Linux distros", "net-linux-distros", "idle"],
};
const PERMISSIONS = {
  contents: ["Contents", "file-code", "idle"], issues: ["Issues", "issue-opened", "open"], "pull-requests": ["Pull requests", "git-pull-request", "open"],
  discussions: ["Discussions", "comment-discussion", "info"], actions: ["Actions", "play", "run"], checks: ["Checks", "check-circle", "ok"],
  statuses: ["Statuses", "sync", "run"], "security-events": ["Security events", "shield", "fail"],
};
// on: reaction: the emoji gh-aw adds to the triggering issue, pull request or comment.
const REACTIONS = { "+1": "\u{1F44D}", "-1": "\u{1F44E}", laugh: "\u{1F604}", confused: "\u{1F615}", heart: "\u2764\uFE0F", hooray: "\u{1F389}", rocket: "\u{1F680}", eyes: "\u{1F440}" };
for (const [prefix, blocks] of [["on", TRIGGERS], ["do", TOOLS], ["out", OUTPUTS]]) for (const [id, [, icon, tone]] of Object.entries(blocks)) SIGNS[`${prefix}:${id}`] = [icon, tone];
const MAX_ENTITIES = 2000, MAX_PEOPLE = 64, MAX_FLOWS = 400, MAX_EVENTS = 50;
// Agentic workflow memory: the tools that keep memory between runs, and the most entries a factory's memory shows.
const MEMORY_TOOLS = ["cache-memory", "repo-memory", "comment-memory"], MAX_MEMORY = 8;
// gh-aw repo-memory: the branch a workflow keeps its files on (default memory/default), and a data center's limits.
const MEMORY_BRANCH = "memory/default", MAX_MEMORY_FILES = 16, MAX_MEMORY_FILE = 4000;

export {
  STATES, SEVERITIES, SCAN_SEVERITIES, CVE_STATES, CHECKS, REVIEWS, BRANCH_STATES, ENGINES, ENGINE_NAMES, DECLARATIVE_ENGINES, MODEL_ROUTERS, AVATARS, AVATAR_FILES, HALL, BANK, MAX_SECRETS, MAX_VARIABLES, MAX_VARIABLE_VALUE, MEETING_ROOM, CAFETERIA, KINDS, ZONE_OF, zoneOf, ZONES,
  KIND_NAMES, BUILDINGS, DISTRICTS, SIGNS, TRIGGERS, TOOLS, OUTPUTS, AW_OUTPUTS, NETWORK, PERMISSIONS, REACTIONS, MAX_ENTITIES, MAX_PEOPLE, MAX_FLOWS, MAX_EVENTS,
  MEMORY_TOOLS, MAX_MEMORY, MEMORY_BRANCH, MAX_MEMORY_FILES, MAX_MEMORY_FILE,
};
