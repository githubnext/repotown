import { basicSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { oneDark } from "@codemirror/theme-one-dark";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { javascript } from "@codemirror/lang-javascript";
import RepoTown from "../../public/engine/city.js";
import { MAX_MEMORY_FILE } from "../../public/engine/modules/catalog.js";
import { skins } from "../../public/engine/modules/render/palette.js";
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
  "index.html": [html(), "1 · HTML gives the page structure. Rename the town inside <h1>, then run the draft. Try the button before changing its style."],
  "style.css": [css(), "2 · CSS controls appearance. Add border-radius: 12px; to the button rule. Run the draft and compare the corners."],
  "main.js": [javascript(), "3 · JavaScript adds behavior. Count two visitors per click. Try passing a string to next() to see how the optional JSDoc type helps, then fix it."],
};
const $ = id => document.getElementById(id);
const button = id => /** @type {HTMLButtonElement} */ ($(id));
const message = /** @type {HTMLInputElement} */ ($("message"));
const theme = new URLSearchParams(location.search).get("theme");
const skin = Object.hasOwn(skins, theme) ? skins[theme] : matchMedia("(prefers-color-scheme: light)").matches ? skins.daylight : skins.night;
document.documentElement.style.colorScheme = skin.scheme;
for (const [key, value] of Object.entries(skin.tokens)) document.documentElement.style.setProperty(key, value);

let previewPort;
function preview(files, label) {
  previewPort?.close();
  const frame = document.createElement("iframe");
  frame.title = `${label} preview`;
  frame.setAttribute("sandbox", "allow-scripts");
  frame.referrerPolicy = "no-referrer";
  frame.src = "pages-preview.html";
  $("runtime").textContent = "";
  $("showing").textContent = label;
  const channel = new MessageChannel();
  previewPort = channel.port1;
  previewPort.onmessage = ({ data }) => { $("runtime").textContent = data; };
  frame.addEventListener("load", () => {
    if (frame.isConnected) frame.contentWindow.postMessage(files, "*", [channel.port2]);
  }, { once: true });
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
  let active, editor, timer, version = 0, checked = false, saving = false, deploying = null, unavailable = false;
  const states = new Map(), tabs = new Map();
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
  function select(path) {
    if (active) states.set(active, editor.state);
    active = path;
    editor.setState(states.get(path));
    $("hint").textContent = lessons[path][1];
    refresh();
  }
  const worker = new Worker(new URL("./checks.js", import.meta.url), { type: "module" });
  worker.onerror = event => {
    unavailable = true;
    checked = false;
    $("checks").textContent = `Checks unavailable: ${event.message || "Could not load the worker"}`;
    refresh();
  };
  worker.onmessage = ({ data: { id, problems, error } }) => {
    if (id !== version) return;
    checked = !error && !problems.length;
    $("checks").textContent = error ? `Checks failed: ${error}` : checked ? "TypeScript and ESLint passed" :
      problems.length === 1 ? "1 problem" : `${problems.length} problems`;
    for (const { line, column, tool, message } of problems ?? []) {
      const problem = document.createElement("button");
      problem.textContent = `main.js:${line}:${column} · ${tool} · ${message}`;
      problem.onclick = () => {
        select("main.js");
        const row = editor.state.doc.line(line);
        editor.dispatch({ selection: { anchor: Math.min(row.to, row.from + column - 1) }, scrollIntoView: true });
        editor.focus();
      };
      $("problems").append(problem);
    }
    refresh();
  };
  function check() {
    if (unavailable) return;
    clearTimeout(timer);
    checked = false;
    version++;
    $("checks").textContent = "Checking types and lint…";
    $("problems").replaceChildren();
    timer = setTimeout(() => worker.postMessage({ id: version, source: files["main.js"] }), 250);
  }
  for (const path of paths) {
    const tab = document.createElement("button");
    tab.onclick = () => { select(path); editor.focus(); };
    $("files").append(tab);
    tabs.set(path, tab);
    states.set(path, EditorState.create({ doc: files[path], extensions: [
      basicSetup, lessons[path][0], skin.scheme === "dark" ? oneDark : [], EditorView.lineWrapping,
      EditorView.contentAttributes.of({ "aria-label": `Edit ${path}` }),
      EditorView.updateListener.of(update => {
        if (!update.docChanged) return;
        files[path] = update.state.doc.toString();
        if (path === "main.js") check();
        if ($("showing").textContent === "Draft") $("showing").textContent = "Draft · Run again to update";
        refresh();
      }),
    ] }));
  }
  editor = new EditorView({ parent: $("editor"), state: states.get(paths[0]) });
  select(paths[0]);
  check();
  message.oninput = refresh;
  button("run").onclick = () => preview({ ...files }, "Draft");
  button("site").onclick = () => {
    preview(site, `Pages · ${short(published)}`);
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
  if (!head) preview(starter, "Draft");
}

start().catch(error => {
  $("loading").hidden = false;
  $("loading").textContent = `Could not open the workshop: ${error.message}`;
  console.error(error);
});
