import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const C4_DOC_PATH = join(REPO_ROOT, "spec/architecture-c4.md");
const WORKFLOW_MD_PATH = join(REPO_ROOT, ".github/workflows/c4-architecture.md");
const WORKFLOW_LOCK_PATH = join(REPO_ROOT, ".github/workflows/c4-architecture.lock.yml");

const C4_ELEMENT_RE = /^\s*(?:Person|Person_Ext|System|System_Ext|SystemDb|SystemDb_Ext|Container|Container_Ext|ContainerDb|ContainerQueue|Component|Component_Ext|ComponentDb|ComponentQueue|Deployment_Node|Node)\(\s*([A-Za-z0-9_]+)\s*,/gm;
const C4_BOUNDARY_RE = /^\s*(?:Enterprise_Boundary|System_Boundary|Container_Boundary|Boundary)\(\s*([A-Za-z0-9_]+)\s*,/gm;
const C4_REL_RE = /^\s*(?:Rel|BiRel|Rel_U|Rel_D|Rel_L|Rel_R|Rel_Back)\(\s*([A-Za-z0-9_.-]+)\s*,\s*([A-Za-z0-9_.-]+)\s*,/gm;

// Intentional runtime-generated or build-artifact paths documented in C4 diagrams/invariants.
const RUNTIME_OR_BUILD_PREFIXES = [
  ".repotown",
  "public/engine/city.js",
  "public/engine/modules",
];

test("C4 architecture specification covers all four C4 levels, valid Mermaid aliases, and real repo paths", () => {
  assert.ok(existsSync(C4_DOC_PATH), "spec/architecture-c4.md must exist");
  const doc = readFileSync(C4_DOC_PATH, "utf8");

  // All 3 RepoTown missions and key unified subsystems must be documented
  for (const requiredPhrase of [
    "Faithful Simulation of GitHub",
    "Educational Game",
    "Predictive Scientific Laboratory",
    "createStudiesService",
    "./repotown",
    "src/studies/",
    "src/cli/",
    "src/mcp/server.mjs",
    "src/engine/clover-studies.js",
    "src/server/studies-http.mjs",
    "src/runtime/serve.mjs",
    "World & Simulation Orchestrator",
    "Software Architecture Model",
    "CracktroSim Trial Executor",
    "browser-local state",
    "com.github.copilot/extensions/repotown/",
    "scripts/empirical/",
  ]) {
    assert.ok(doc.includes(requiredPhrase), `spec/architecture-c4.md must mention "${requiredPhrase}"`);
  }

  assert.match(
    doc,
    /Deployment_Node\(gha_runners[\s\S]*Container\(ci_verify[\s\S]*Container\(awf_agents[\s\S]*Rel\(ci_verify,\s*pages_cdn/,
    "GitHub Actions deployment must group CI and maintainer containers and publish to Pages",
  );
  assert.match(
    doc,
    /Rel\(diag_cli,\s*serve_http,\s*"Queries and drives an isolated loopback preview session"/,
    "headless diagnostics must be documented as calling the preview server",
  );

  // Extract fenced mermaid blocks and verify all C4 diagram types
  const mermaidBlocks = [...doc.matchAll(/```mermaid\n([\s\S]*?)```/g)].map(m => m[1]);
  assert.ok(mermaidBlocks.length >= 7, `expected at least 7 Mermaid views, found ${mermaidBlocks.length}`);

  const headers = mermaidBlocks.map(block => block.trim().split(/\s+/)[0]);
  for (const requiredType of ["C4Context", "C4Container", "C4Component", "classDiagram", "C4Dynamic", "C4Deployment"]) {
    assert.ok(headers.includes(requiredType), `missing Mermaid diagram type: ${requiredType}`);
  }
  assert.ok(
    headers.filter(h => h === "C4Component").length >= 3,
    "expected dedicated C4Component views for Studies/CLI/MCP, Engine, and Runtime/Server/Canvas",
  );

  // Verify every C4 diagram declares valid alphanumeric/underscore aliases for every Rel/BiRel endpoint
  for (const block of mermaidBlocks) {
    const kind = block.trim().split(/\s+/)[0];
    if (!kind.startsWith("C4")) continue;

    const declared = new Set();
    for (const [, id] of block.matchAll(C4_ELEMENT_RE)) declared.add(id);
    for (const [, id] of block.matchAll(C4_BOUNDARY_RE)) declared.add(id);
    assert.ok(declared.size >= 4, `${kind} diagram must declare elements`);

    const rels = [...block.matchAll(C4_REL_RE)];
    assert.ok(rels.length >= 2, `${kind} diagram must declare relationships`);
    for (const [, from, to] of rels) {
      assert.match(from, /^[A-Za-z0-9_]+$/, `invalid C4 alias "${from}" in ${kind}`);
      assert.match(to, /^[A-Za-z0-9_]+$/, `invalid C4 alias "${to}" in ${kind}`);
      assert.ok(declared.has(from), `undeclared source alias "${from}" in ${kind}`);
      assert.ok(declared.has(to), `undeclared target alias "${to}" in ${kind}`);
    }
  }

  // Verify explicit repo-relative links and inline path tokens resolve in the checkout
  for (const [, linkTarget] of doc.matchAll(/\]\((?!https?:\/\/|#)([^)]+)\)/g)) {
    const cleanTarget = linkTarget.split("#")[0];
    const resolved = resolve(join(REPO_ROOT, "spec"), cleanTarget);
    assert.ok(existsSync(resolved), `broken markdown link in spec/architecture-c4.md: ${linkTarget}`);
  }

  const rootPrefixes = /^(?:\.\/repotown$|repotown$|package\.json$|plugin\.json$|\.gitignore$|(?:src|public|scripts|spec|skills|test|\.github|com\.github\.copilot)\/[A-Za-z0-9_./-]+)$/;
  for (const [, codeSpan] of doc.matchAll(/`([^`\n]+)`/g)) {
    const trimmed = codeSpan.trim().replace(/^\.\//, "");
    if (!rootPrefixes.test(trimmed)) continue;
    if (trimmed.includes("*") || trimmed.includes("<") || trimmed.includes("{")) continue;
    if (RUNTIME_OR_BUILD_PREFIXES.some(p => trimmed === p || trimmed.startsWith(`${p}/`))) continue;
    const clean = trimmed.replace(/\/$/, "");
    assert.ok(
      existsSync(join(REPO_ROOT, clean)),
      `non-existent repository path referenced in spec/architecture-c4.md: \`${codeSpan}\``,
    );
  }
});

test("c4-architecture gh-aw workflow enforces read-only permissions, scoped allowed-files, and compiled lockfile", () => {
  assert.ok(existsSync(WORKFLOW_MD_PATH), ".github/workflows/c4-architecture.md must exist");
  assert.ok(existsSync(WORKFLOW_LOCK_PATH), ".github/workflows/c4-architecture.lock.yml must exist");

  const workflow = readFileSync(WORKFLOW_MD_PATH, "utf8");
  const lock = readFileSync(WORKFLOW_LOCK_PATH, "utf8");

  assert.match(workflow, /^strict:\s*true$/m);
  assert.match(workflow, /^intent:\s*\S+/m);
  assert.match(workflow, /skip-if-match:\s*'is:pr is:open "gh-aw-workflow-id: c4-architecture" in:body'/);
  assert.doesNotMatch(workflow, /^\s*(?:contents|issues|pull-requests):\s*write$/m);
  assert.match(workflow, /^\s*network:\n\s*allowed:\s*\[\]$/m);
  assert.match(workflow, /^\s+node-version: ['"]>=26\.15\.1 <27['"]$/m);
  assert.match(lock, /^\s+node-version: ['"]>=26\.15\.1 <27['"]$/m);
  assert.match(workflow, /^\x20{4}protected-files: blocked$/m);
  assert.match(workflow, /^\x20{4}exclude-lock-yml: true$/m);

  const configuredPaths = workflow.match(/\x20{4}allowed-files:\n((?:\x20{6}- "[^"]+"\n)+)/)?.[1];
  assert.ok(configuredPaths, "workflow must declare create-pull-request allowed-files");
  const allowedPaths = [...configuredPaths.matchAll(/^\x20{6}- "([^"]+)"$/gm)].map(([, p]) => p);
  assert.deepEqual(allowedPaths, ["spec/architecture-c4.md"]);

  const publishSection = workflow.slice(workflow.indexOf("## 4. Publish once"));
  const publishPaths = [...publishSection.matchAll(/^- `([^`]+)`$/gm)].map(([, p]) => p);
  assert.deepEqual(publishPaths, allowedPaths);
  assert.match(publishSection, /If any path outside this list remains[\s\S]*report_incomplete/);
  assert.match(publishSection, /create one local\s+commit[\s\S]*`create_pull_request` requires a commit/i);
  assert.match(publishSection, /Do not push/);

  const bashBlock = workflow.match(/^\x20{2}bash:\n((?:\x20{4}- .*\n)+)/m)?.[1];
  assert.ok(bashBlock, "workflow must declare its bash allowlist");
  const allowedCommands = [...bashBlock.matchAll(/^\x20{4}- (.+)$/gm)]
    .map(([, cmd]) => cmd.replace(/^(["'])(.*)\1$/, "$2"));
  // Copilot CLI matches these grants by executable, with Git scoped by subcommand.
  assert.deepEqual(allowedCommands.sort(), [
    "./repotown:*",
    "git add:*",
    "git checkout:*",
    "git commit:*",
    "git diff:*",
    "git status:*",
    "node:*",
    "npm:*",
  ], "workflow must grant only the supported CLI tools and scoped Git subcommands");

  const verificationBlock = workflow.match(/^3\. Run each verification command and require zero errors:\n((?:\x20{3}- `[^`\n]+`\n)+)/m)?.[1];
  assert.ok(verificationBlock, "workflow must require all verification commands to pass");
  const verificationCommands = [...verificationBlock.matchAll(/^\x20{3}- `([^`]+)`$/gm)].map(([, cmd]) => cmd);
  assert.deepEqual(verificationCommands.sort(), [
    "node --test test/c4-architecture.test.mjs",
    "npm run lint",
    "npm run statebyte",
    "npm run typecheck",
  ], "workflow must explicitly require C4, StateByte, lint, and typecheck verification");

  assert.match(lock, /^# gh-aw-metadata:/m);
  assert.match(lock, /"strict":true/);
});
