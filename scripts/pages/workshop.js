import RepoTown from "../../public/engine/city.js";
import { MAX_MEMORY_FILE } from "../../public/engine/modules/catalog.js";
import { cloverConsole } from "../../public/engine/modules/clover.js";
import { trackWorkshop } from "../../public/engine/modules/debug.js";
import { skins } from "../../public/engine/modules/render/palette.js";
import { PAGES_PREVIEW_FEATURES } from "../../src/pages-preview.js";
import { openRepository, paths } from "./repository.js";

const starter = {
  "index.html": `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Visitor book</title>
  <link rel="stylesheet" href="./style.css">
  <script type="module" src="./main.js"></script>
</head>
<body>
  <h1>Welcome to RepoTown!</h1>
  <button>Sign the visitor book</button>
  <p>Visitors: <output>0</output></p>
</body>
</html>
`,
  "style.css": `body {
  background: #f6f8fa;
  color: #1f2328;
  font: 16px system-ui;
  text-align: center;
}

button {
  background: #1a7f37;
  color: white;
  border: none;
  padding: 10px 18px;
  cursor: pointer;
}
`,
  "main.js": `const button = document.querySelector("button");
const count = document.querySelector("output");

/** @param {number} visitors */
export function next(visitors) {
  return visitors + 1;
}

if (button && count) {
  button.addEventListener("click", () => {
    count.value = String(next(Number(count.value)));
  });
}
`,
};
const lessons = {
  "index.html": "1 · Rename the town inside <h1> and choose Run draft. Open style.css to change the look or main.js to change how the button counts.",
  "style.css": "2 · Add border-radius: 12px; to the button rule. Run the draft and compare the corners. Open main.js to count visitors in pairs.",
  "main.js": '3 · In next(), change + 1 to + 2. Run the draft and sign twice. Expect 4 visitors. Optional: in the click handler, replace Number(count.value) with "two". Select the error and type Number(count.value) to fix it.',
};
const $ = id => document.getElementById(id);
const button = id => /** @type {HTMLButtonElement} */ ($(id));
const message = /** @type {HTMLInputElement} */ ($("message"));
const theme = new URLSearchParams(location.search).get("theme");
const skin = Object.hasOwn(skins, theme) ? skins[theme] : matchMedia("(prefers-color-scheme: light)").matches ? skins.daylight : skins.night;
document.documentElement.style.colorScheme = skin.scheme;
for (const [key, value] of Object.entries(skin.tokens)) document.documentElement.style.setProperty(key, value);

let previewPort;
const sandboxed = PAGES_PREVIEW_FEATURES.map(feature => `${feature} 'none'`).join("; ");
const text = (value, max) => typeof value === "string" ? value.slice(0, max) : "";
function preview(files, label, navigate) {
  previewPort?.close();
  const frame = document.createElement("iframe");
  frame.title = `${label} preview`;
  frame.setAttribute("sandbox", "allow-scripts");
  frame.allow = sandboxed;
  frame.referrerPolicy = "no-referrer";
  frame.src = "pages-preview.html";
  $("runtime").textContent = "";
  $("preview-status").textContent = "";
  $("showing").textContent = label;
  const channel = new MessageChannel();
  const port = previewPort = channel.port1;
  // The frame runs learner code: accept only bounded strings and known event names.
  port.onmessage = ({ data }) => {
    if (typeof data === "string") {
      $("runtime").textContent = text(data, 500);
      navigate("pagesPreview", "error");
    } else if (data && typeof data === "object") {
      if (typeof data.status === "string") $("preview-status").textContent = text(data.status, 128);
      if (["button", "activate", "output"].includes(data.event)) navigate("pagesPreview", data.event);
    }
  };
  let loaded = false;
  frame.addEventListener("load", async () => {
    if (!frame.isConnected || port !== previewPort) return;
    if (!loaded) {
      loaded = true;
      if (!crypto.subtle) {
        $("runtime").textContent = "Previews require HTTPS or localhost.";
        return;
      }
      // Authorize exactly the module selected for this run before handing over the project.
      const source = new TextEncoder().encode(files["main.js"]);
      const digest = await crypto.subtle.digest("SHA-256", source);
      if (!frame.isConnected || port !== previewPort) return;
      const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
      frame.contentWindow.postMessage(hash, "*", [channel.port2]);
      port.postMessage(files);
      return;
    }
    // A second load means the learner's code navigated or reloaded the frame. Close it rather than show another page.
    port.close();
    previewPort = null;
    frame.remove();
    $("preview-status").textContent = "";
    $("runtime").textContent = "The preview tried to open another page and was closed. Previews stay on this page; run it again.";
    navigate("pagesPreview", "navigated");
  });
  $("preview").replaceChildren(frame);
}

const branch = (head, files) => head ? { head, files: paths.map(path => ({ path, content: files[path] })) } : { files: [] };
const short = oid => oid.slice(0, 7);

async function start() {
  const repo = await openRepository();
  let { head, published } = repo;
  let main = head ? await repo.read(head) : null;
  let site = published === head ? main : published ? await repo.read(published) : null;
  const files = { ...(main ?? starter) };
  $("loading").hidden = true;
  document.querySelector("main").hidden = false;
  window.town = RepoTown.mount($("city"), {
    id: "town", islands: false, readOnly: true, realTime: true, links: false,
    counters: ["running", "failing", "deployments"],
    onViewPages: () => button("site").click(),
    data: {
      name: "octo/visitor-book", host: false, branch: branch(head, main),
      runs: [{ id: "pages", name: "Publish to Pages", status: repo.conclusion, workflow: {
        on: ["workflow_dispatch"], jobs: [{ id: "docs" }, { id: "deploy", needs: ["docs"] }],
        permissions: ["contents:read", "pages:write", "id-token:write"],
      } }],
      deployments: repo.deployment ? [{ id: "deployment-github-pages", environment: "github-pages", status: repo.deployment, run: "pages" }] : [],
    },
    game: { seed: 33, maxRepos: 1, economy: false, map: { grid: "*Hr\n~=s", ring: 0, townHall: "city" },
      features: Object.fromEntries(Object.keys(RepoTown.features).map(key => [key, ["runs", "deployments", "motion"].includes(key)])) },
  });
  const viewer = window.town.viewer, world = viewer.world;
  const failed = "Workflow failed · Run again to retry";
  if (repo.conclusion === "failure") $("status").textContent = failed;
  let active, timer, version = 0, checked = false, saving = false, deploying = null, unavailable = false;
  let firstProblem;
  function workshop(question) {
    const publish = /\b(commit|publish|deploy|deployment|workflow|pages|save|site)\b/i.test(question);
    if (/\b(checks?|errors?|problems?|typescript|eslint|lint|types?|ts\d+)\b/i.test(question) || (publish && firstProblem && !deploying)) {
      if (!checked && !firstProblem) return "See JavaScript checks for the current status. Both checks need to pass before you can commit.";
      if (checked) return "TypeScript and ESLint passed for main.js. That doesn't test the behavior. Run draft and try the button twice.";
      const { tool, line } = firstProblem;
      const tip = tool === "TS2345" ? "Compare the argument with the parameter type. The output value is text; Number converts it to a number." :
        tool.startsWith("TS2304") ? "JavaScript treats an unquoted word as a name. To add two visitors, use the number 2." :
        tool === "ESLint no-unused-vars" ? "Find the unused name. Use it in the calculation or remove its declaration." :
        "Read the diagnostic and check that line and the one above it.";
      return `${publish ? "Fix JavaScript problems before committing. " : ""}${tool} on main.js line ${line}. Select the first problem to jump there. ${tip}`;
    }
    if (publish) return [$("status").textContent, $("next").textContent,
      "Only committed files go to the simulated site. Nothing is pushed to GitHub."].filter(Boolean).join("\n");
    if (/\b(preview|run|draft)\b/i.test(question))
      return "Run draft previews your current edits. Run it again after each change. View Pages shows the last successful deployment instead.";
    const path = /\bhtml\b/i.test(question) ? "index.html" : /\bcss\b/i.test(question) ? "style.css" :
      /\b(javascript|js)\b/i.test(question) ? "main.js" : active;
    if (path === "index.html") return "In index.html, find <h1> and </h1>. Change just the text between those tags. Run draft. Did the heading change without changing the button?";
    if (path === "style.css") return "In style.css, find the button rule. Put border-radius inside its braces, not the body rule. Compare 0 and 12px with Run draft.";
    return "In main.js, follow the click listener to next(). What does it add to visitors? Change that amount, run the draft and predict the count after two clicks.";
  }
  await cloverConsole(viewer, null, $("clover"), { workshop });
  const editors = new Map(), tabs = new Map();
  const lines = $("lines");
  const navigate = trackWorkshop(viewer, () => ({
    file: active,
    focused: document.activeElement === editors.get(active) ? active : $("preview").contains(document.activeElement) ? "preview" : null,
  }));
  function refresh() {
    const dirty = paths.filter(path => main?.[path] !== files[path]);
    const large = paths.find(path => files[path].length > MAX_MEMORY_FILE);
    $("changes").textContent = !main ? "3 new files" : dirty.length ? `${dirty.length} changed` : "No changes";
    $("revision").textContent = head ? `main · ${short(head)}` : "main · No commits";
    for (const [path, tab] of tabs) {
      tab.setAttribute("aria-pressed", String(path === active));
      tab.textContent = path + (main && dirty.includes(path) ? " •" : "");
    }
    button("commit").disabled = saving || !dirty.length || !message.value.trim() || !!large || !checked;
    button("deploy").disabled = !head || !!deploying || saving || !!dirty.length;
    button("site").disabled = !published;
    button("site").textContent = published ? `View Pages · ${short(published)}` : "View Pages";
    $("next").textContent = large ? `Shorten ${large} to ${MAX_MEMORY_FILE} characters before committing.` :
      deploying ? `Deploying ${short(deploying.oid)}. New edits stay in your draft.` :
      dirty.length ? "Run your draft, fix any JavaScript errors and enter a commit message. Changes are saved locally when you commit." :
      head === published ? "Choose View site at the airport or View Pages here. Edits won’t change the site until you deploy again." :
      "Run the workflow to deploy main. Follow the Actions factory and look for the Pages airport.";
  }
  function numberLines(editor) {
    lines.textContent = editor.value.split("\n").map((_, i) => i + 1).join("\n");
    lines.scrollTop = editor.scrollTop;
  }
  function select(path) {
    if (active) editors.get(active).hidden = true;
    active = path;
    const editor = editors.get(path);
    editor.hidden = false;
    numberLines(editor);
    $("hint").textContent = lessons[path];
    refresh();
    return editor;
  }
  const worker = new Worker(new URL("./checks.js", import.meta.url), { type: "module" });
  worker.onerror = event => {
    navigate("pagesChecks", "unavailable");
    firstProblem = null;
    unavailable = true;
    checked = false;
    $("checks").textContent = `Checks unavailable: ${event.message || "Could not load the worker"}`;
    refresh();
  };
  worker.onmessage = ({ data: { id, problems, error } }) => {
    if (id !== version) return;
    firstProblem = problems?.[0] && { tool: problems[0].tool, line: problems[0].line };
    checked = !error && !problems.length;
    navigate("pagesChecks", error ? "unavailable" : checked ? "passed" : "problems");
    $("checks").textContent = error ? `Checks failed: ${error}` : checked ? "TypeScript and ESLint passed" :
      problems.length === 1 ? "1 problem" : `${problems.length} problems`;
    for (const { line, column, length, tool, message } of problems ?? []) {
      const problem = document.createElement("button");
      const location = `main.js:${line}:${column}`;
      problem.textContent = `Go to ${location} · ${tool} · ${message}`;
      problem.onclick = () => {
        const editor = select("main.js");
        const offset = editor.value.split("\n").slice(0, line - 1).reduce((pos, row) => pos + row.length + 1, column - 1);
        editor.focus();
        editor.setSelectionRange(offset, offset + length);
        navigate("pagesProblem", location);
      };
      $("problems").append(problem);
    }
    refresh();
  };
  function check() {
    if (unavailable) return;
    firstProblem = null;
    clearTimeout(timer);
    checked = false;
    version++;
    $("checks").textContent = "Checking types and lint…";
    $("problems").replaceChildren();
    timer = setTimeout(() => worker.postMessage({ id: version, source: files["main.js"] }), 250);
  }
  for (const path of paths) {
    const tab = document.createElement("button");
    tab.onclick = () => select(path).focus();
    $("files").append(tab);
    tabs.set(path, tab);
    const editor = document.createElement("textarea");
    editor.setAttribute("aria-label", `Edit ${path}`);
    editor.setAttribute("aria-describedby", "hint");
    editor.onfocus = () => navigate("pagesEditor", path);
    editor.spellcheck = false;
    editor.autocapitalize = "off";
    editor.setAttribute("autocorrect", "off");
    editor.wrap = "off";
    editor.hidden = true;
    editor.defaultValue = files[path];
    editor.onscroll = () => { if (path === active) lines.scrollTop = editor.scrollTop; };
    editor.oninput = () => {
      files[path] = editor.value;
      numberLines(editor);
      if (path === "main.js") check();
      if ($("showing").textContent === "Draft") $("showing").textContent = "Draft · Run again to update";
      refresh();
    };
    editors.set(path, editor);
    $("editor").append(editor);
  }
  select(paths[0]);
  check();
  message.oninput = refresh;
  button("run").onclick = () => {
    navigate("pagesPreview", "draft");
    preview({ ...files }, "Draft", navigate);
  };
  button("site").onclick = () => {
    navigate("pagesPreview", "published");
    preview(site, `Pages · ${short(published)}`, navigate);
    $("preview").querySelector("iframe").focus();
  };
  button("commit").onclick = async () => {
    const snapshot = { ...files }, title = message.value.trim();
    saving = true;
    $("failure").textContent = "";
    refresh();
    try {
      head = await repo.commit(snapshot, title, head);
      main = snapshot;
      const state = RepoTown.toState(world.model);
      Object.assign(state.branch, branch(head, main));
      state.events.push({ time: "", text: `You committed ${short(head)}: ${title}` });
      viewer.update(state);
      message.value = "";
    } catch (error) {
      $("failure").textContent = `Could not commit: ${error.message}`;
    } finally {
      saving = false;
      refresh();
    }
  };
  button("deploy").onclick = () => {
    $("failure").textContent = "";
    if (!world.dispatchRun("pages")) {
      $("failure").textContent = "Pages could not start. Inspect the Actions factory.";
      return;
    }
    deploying = { oid: head, files: main };
    viewer.focus("pages");
    $("status").textContent = "Queued";
    refresh();
  };
  world.on("actions:started", ({ id }) => {
    if (id === "pages") $("status").textContent = "Running";
  });
  world.on("actions:completed", async ({ id, conclusion }) => {
    if (id !== "pages" || !deploying) return;
    try {
      const deployment = world.model.entities.find(item => item.kind === "deployment");
      await repo.finishRun(deploying.oid, conclusion, deployment?.state);
      if (conclusion === "success") {
        published = deploying.oid;
        site = deploying.files;
        viewer.fit();
        $("status").textContent = `Published ${short(published)}`;
      } else $("status").textContent = failed;
    } catch (error) {
      $("failure").textContent = `Could not save deployment: ${error.message}`;
      $("status").textContent = "Pages not saved";
    } finally {
      deploying = null;
      refresh();
    }
  });
  // Never run a saved project just because the page was opened.
  if (!head) preview(starter, "Draft", navigate);
}

window.RepoTown = RepoTown;
// The diagnostics client waits on town.loading while IndexedDB opens, before mount replaces this handle.
const loading = start();
Object.assign(window, { town: { loading } });
loading.catch(error => {
  $("loading").hidden = false;
  $("loading").textContent = `Could not open the workshop: ${error.message}`;
  console.error(error);
});
