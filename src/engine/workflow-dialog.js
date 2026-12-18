// The for-real city's new workflow dialog: in write mode, the player builds an agentic workflow (a gh-aw .md source)
// or an Actions workflow (.yml) on an empty lot. Propose sends workflow.create, which commits the file to a new city/
// branch and opens a pull request; nothing reaches the default branch until someone merges it.
import { backBar, slideClose } from "./ui/dialog.js";

const DIR = ".github/workflows/";
const NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/** The starter file for kind ("agent" or "run"): a file name stem, an extension and its text. */
export function workflowStarter(kind) {
  return kind === "agent" ? {
    stem: "issue-triage", ext: ".md", content: `---
on:
  issues:
    types: [opened]
permissions:
  contents: read
  issues: read
safe-outputs:
  add-comment:
---

# Issue triage

Read the new issue and comment with a short summary, the likely area of the code,
and any missing information the author should add.
`,
  } : {
    stem: "ci", ext: ".yml", content: `name: CI
on:
  push:
  pull_request:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: echo "Add your build and test steps here"
`,
  };
}

/** The workflow path for a file name the player typed, or null when it is not a valid new workflow file name. */
export function workflowPath(kind, name) {
  const ext = kind === "agent" ? ".md" : ".yml";
  let file = String(name || "").trim().replace(/^\.github\/workflows\//, "");
  if (!file) return null;
  if (!/\.(md|ya?ml)$/i.test(file)) file += ext;
  if (!NAME.test(file) || /\.lock\.ya?ml$/i.test(file) || (kind === "agent") !== /\.md$/i.test(file)) return null;
  return DIR + file;
}

/**
 * Builds the dialog. propose(path, content) sends the write and resolves its result ({ id }) or null when the player
 * called it off; opened(id, path) shows the pull request it opened. Returns { el, open(kind), resume(), close() }: resume
 * reopens the dialog with what the player wrote.
 */
export function workflowDialog(h, octicon, { repo, propose, opened }) {
  const close = h("button", { type: "button", "aria-label": "Close" }, octicon("x", "currentColor"));
  const heading = h("h2");
  const intro = h("p", { class: "ccity-workflow-intro" });
  const name = h("input", { type: "text", required: true, autocomplete: "off", spellcheck: "false" });
  const content = h("textarea", { rows: "16", required: true, spellcheck: "false", class: "ccity-workflow-source", "aria-label": "Workflow file" });
  const error = h("div", { role: "alert", class: "ccity-is-status" });
  const submit = h("button", { type: "submit", class: "ccity-is-file" }, octicon("git-pull-request", "currentColor"), "Propose");
  const form = h("form", { class: "ccity-is-form" },
    h("label", {}, h("span", {}, `File in ${DIR}`), name),
    h("label", {}, h("span", {}, "Contents"), content),
    error,
    h("div", { class: "ccity-is-actions" }, submit),
    h("small", {}, `Opens a pull request in ${repo} from a new city/ branch. Nothing runs until someone merges it.`));
  const back = backBar(h, octicon, () => slideClose(el, () => el.close()), "Close");
  const el = h("dialog", { class: "ccity-details ccity-workflow", "aria-label": "New workflow" },
    back.el, h("div", { class: "ccity-details-bar" }, octicon("workflow", "currentColor"), `${repo} / New workflow`, close), heading, intro, form);
  let kind = "run", busy = false;
  close.addEventListener("click", () => el.close());
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    const path = workflowPath(kind, name.value);
    if (!path) {
      error.textContent = kind === "agent" ? "Name a new .md file, such as issue-triage.md." : "Name a new .yml file, such as ci.yml.";
      name.focus();
      return;
    }
    busy = submit.disabled = true; error.textContent = "Proposing\u2026";
    try {
      const result = await propose(path, content.value);
      error.textContent = "";
      if (!result) return;
      el.close();
      opened(result.id, path);
    } catch (e) {
      error.textContent = String(e?.message || e);
    } finally { busy = submit.disabled = false; }
  });
  return {
    el,
    get isOpen() { return el.open; },
    open(next) {
      kind = next === "agent" ? "agent" : "run";
      const starter = workflowStarter(kind);
      heading.textContent = kind === "agent" ? "New agentic workflow" : "New Actions workflow";
      intro.textContent = kind === "agent"
        ? "Write a gh-aw workflow in Markdown. The city compiles its lock file when gh aw is installed."
        : "Write a GitHub Actions workflow in YAML.";
      name.value = starter.stem + starter.ext;
      content.value = starter.content;
      error.textContent = "";
      if (!el.open) el.showModal();
      name.focus();
      return true;
    },
    resume() {
      if (!el.open) el.showModal();
      submit.focus();
    },
    close() { if (el.open) el.close(); },
  };
}
