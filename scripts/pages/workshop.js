import RepoTown from "../../public/engine/city.js";
import { MAX_MEMORY_FILE } from "../../public/engine/modules/catalog.js";
import { cloverConsole } from "../../public/engine/modules/clover.js";
import { trackWorkshop } from "../../public/engine/modules/debug.js";
import { skins } from "../../public/engine/modules/render/palette.js";
import { PAGES_PREVIEW_FEATURES } from "../../src/pages-preview.js";
import { openRepository } from "./repository.js";
import { visitorCounter as definition } from "./visitor-counter.js";

const paths = Object.keys(definition.initialFiles);
const storageKey = `repotown:pages:${definition.id}`;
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
function preview(files, label, navigate, observe = null) {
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
  function fail(message) {
    $("runtime").textContent = message;
    observe?.({ error: true });
  }
  port.onmessage = ({ data }) => {
    if (port !== previewPort) return;
    if (typeof data === "string") {
      fail(text(data, 500));
      navigate("pagesPreview", "error");
    } else if (data && typeof data === "object") {
      if (typeof data.status === "string") $("preview-status").textContent = text(data.status, 128);
      if (["button", "activate", "output"].includes(data.event)) navigate("pagesPreview", data.event);
      if (data.evidence || data.visit) observe?.(data);
    }
  };
  let loaded = false;
  frame.addEventListener("load", async () => {
    if (!frame.isConnected || port !== previewPort) return;
    if (!loaded) {
      loaded = true;
      if (!crypto.subtle) {
        fail("Previews require HTTPS or localhost.");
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
    fail("The preview tried to open another page and was closed. Previews stay on this page; run it again.");
    navigate("pagesPreview", "navigated");
  });
  $("preview").replaceChildren(frame);
}

const branch = (head, files) => head ? { head, files: paths.map(path => ({ path, content: files[path] })) } : { files: [] };
const short = oid => oid.slice(0, 7);

async function start() {
  let saved = localStorage.getItem(storageKey);
  const draft = JSON.parse(saved ?? "{}");
  const project = draft.project ?? definition.repository;
  const repo = await openRepository(paths, project);
  let { head, published } = repo;
  let main = head ? await repo.read(head) : null;
  let site = published === head ? main : published ? await repo.read(published) : null;
  const files = { ...(draft.files ?? main ?? definition.initialFiles) };
  let proof = draft.proof ?? {}, stale = draft.stale ?? false;
  message.value = draft.message ?? "";
  $("project").textContent = definition.title;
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
  let firstProblem, current, pending = false;
  const hints = new Map();
  function save() {
    try {
      if (localStorage.getItem(storageKey) !== saved) throw new Error("Workshop changed in another tab. Copy your edits before reloading.");
      const value = JSON.stringify({ project, files, proof, stale, message: message.value });
      localStorage.setItem(storageKey, value);
      saved = value;
      $("storage").textContent = "";
    } catch (error) {
      $("storage").textContent = `Draft not saved: ${error.message}`;
    }
  }
  function workshop(question) {
    const publish = /\b(commit|publish|deploy|deployment|workflow|pages|save|site)\b/i.test(question);
    if (/\b(checks?|errors?|problems?|typescript|eslint|lint|types?|ts\d+)\b/i.test(question) || (publish && firstProblem && !deploying)) {
      if (!checked && !firstProblem) return "See JavaScript checks for the current status. Both checks need to pass before you can commit.";
      if (checked) return "TypeScript and ESLint passed for main.js. Check the current challenge in Run draft too.";
      const { tool, line } = firstProblem;
      return `${publish ? "Fix JavaScript problems before committing. " : ""}${tool} on main.js line ${line}. Select the first problem and compare that line with the one above it.`;
    }
    if (publish) return [$("status").textContent, $("next").textContent,
      "Only committed files go to the simulated site. Nothing is pushed to GitHub."].filter(Boolean).join("\n");
    if (/\b(preview|run|draft)\b/i.test(question))
      return "Run draft previews your current edits. Run it again after each change. View Pages shows the last successful deployment instead.";
    if (!current) return "Workshop complete. Compare the published site with your draft.";
    const hint = Math.min((hints.get(current) ?? 0) + 1, current.hints.length);
    hints.set(current, hint);
    return `Hint ${hint}/${current.hints.length} · ${current.hints[hint - 1]}`;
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
    const { challenges } = definition;
    const evidence = { files, preview: proof, stale, checked, head, dirty: !!dirty.length, published };
    const index = challenges.findIndex(challenge => !challenge.validate(evidence));
    current = challenges[index];
    $("step").textContent = `${current ? index + 1 : challenges.length}/${challenges.length} ·`;
    $("challenge").textContent = current?.title ?? "Workshop complete";
    $("criteria").textContent = current?.criteria ?? `Your counter is live on simulated Pages at ${short(published)}.`;
    $("result").textContent = pending ? "Checking the preview…" :
      stale ? "Draft changed. Run draft to check your work." :
      current?.action || !current ? "" :
      proof.module && !proof.counted && $("showing").textContent !== "Draft" ? "Run draft to test this revision." : definition.feedback(proof);
    $("changes").textContent = !main ? `${paths.length} new files` : dirty.length ? `${dirty.length} changed` : "No changes";
    $("revision").textContent = head ? `main · ${short(head)}` : "main · No commits";
    for (const [path, tab] of tabs) {
      tab.setAttribute("aria-pressed", String(path === active));
      tab.textContent = path + (main && dirty.includes(path) ? " •" : "");
    }
    button("restart").disabled = saving || !!deploying;
    button("commit").disabled = pending || stale || current?.action !== "commit" || saving || !dirty.length || !message.value.trim() || !!large || !checked;
    button("deploy").disabled = pending || stale || (current && current.action !== "deploy") || !head || !!deploying || saving || !!dirty.length;
    button("site").disabled = !published;
    button("site").textContent = published ? `View Pages · ${short(published)}` : "View Pages";
    $("next").textContent = large ? `Shorten ${large} to ${MAX_MEMORY_FILE} characters before committing.` :
      deploying ? `Deploying ${short(deploying.oid)}. New edits stay in your draft.` :
      stale || (current && !current.action) ? "Drafts stay in this browser. Verify the counter before committing or deploying." :
      dirty.length ? "Enter a message to commit your verified draft locally." :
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
    editor.setAttribute("aria-describedby", "criteria result");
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
      pending = false;
      stale = true;
      save();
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
  message.oninput = () => { save(); refresh(); };
  button("restart").onclick = () => {
    if (!confirm("Start over with empty files and a new local repository? This replaces the current draft and leaves other projects alone.")) return;
    try {
      if (localStorage.getItem(storageKey) !== saved) throw new Error("Workshop changed in another tab. Reload first.");
      localStorage.setItem(storageKey, JSON.stringify({ project: `${storageKey}:${crypto.randomUUID()}` }));
      location.reload();
    } catch (error) {
      $("storage").textContent = `Could not restart: ${error.message}`;
    }
  };
  button("run").onclick = () => {
    navigate("pagesPreview", "draft");
    const run = definition.begin(files, stale ? {} : proof);
    pending = true;
    refresh();
    preview({ ...files }, "Draft", navigate, data => {
      if (!pending && stale) return;
      pending = false;
      stale = false;
      proof = run;
      definition.observe(proof, data);
      save();
      refresh();
    });
  };
  button("site").onclick = () => {
    navigate("pagesPreview", "published");
    pending = false;
    refresh();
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
      save();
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
