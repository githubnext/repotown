import { elements } from "./engine/modules/dom.js";
import { catalog, dashboard, lastRun, registerStudy, resolveStudy, runStudy, savedStudies, shareLink, studyLink } from "./studies.js";

const h = elements(document);
const main = document.querySelector("main");
const status = document.querySelector('[role="status"]');
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 3 });

function download(label, file, data) {
  return h("button", { onclick() {
    const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    h("a", { href, download: file }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  } }, label);
}

function results(study, rows) {
  const { entry, design, spec } = study;
  const summary = dashboard(study, rows);
  const bars = h("div");
  const select = h("select", {}, entry.metrics.map(name => h("option", {}, name)));
  select.onchange = () => {
    const values = summary.map(row => row.means[select.selectedIndex]);
    const max = Math.max(...values.map(Math.abs)) || 1;
    bars.replaceChildren(...summary.map(({ arm }, i) => h("div", { class: "bar" }, arm,
      h("span", { style: { width: `${100 * Math.abs(values[i]) / max}%` } }), h("strong", {}, number.format(values[i])))));
  };
  select.onchange();
  const header = names => h("thead", {}, h("tr", {}, names.map(name => h("th", { scope: "col" }, name))));
  const row = (label, values) => h("tr", {}, h("th", { scope: "row" }, label), values.map(n => h("td", {}, number.format(n))));
  return h("section", {}, h("h2", {}, "Study dashboard"),
    h("p", {}, `Mean per arm at step ${design.steps} across ${design.seeds.length} matched seed(s). Synthetic results, not GitHub measurements.`),
    h("label", {}, "Compare ", select), bars,
    h("div", { class: "scroll" }, h("table", {}, header(["Arm", ...entry.metrics]),
      h("tbody", {}, summary.map(item => row(item.arm, item.means))))),
    h("details", {}, h("summary", {}, `Individual trials (${rows.length})`),
      h("div", { class: "scroll" }, h("table", {}, header(["Arm", "Seed", ...entry.metrics]),
        h("tbody", {}, rows.map(item => row(item.arm, [item.seed, ...entry.metrics.map(name => item.state[name])])))))),
    download("Download results", `${spec.id}-results.json`, { study: spec, design, rows }));
}

async function render() {
  const hash = decodeURIComponent(location.hash.slice(1));
  const saved = savedStudies();
  if (!hash) {
    main.append(h("h1", {}, "RepoTown studies"), h("p", {}, "Compare policies on the same seeds. Runs stay in your browser and never change your town."),
      h("p", {}, "Create a study in Clover chat: ", h("code", {}, "/studies create my-review review-gates 7,19")));
    for (const spec of [...Array.from(catalog.keys(), id => ({ id })), ...saved]) {
      const entry = catalog.get(spec.template ?? spec.id);
      main.append(h("article", {}, h("h2", {}, h("a", { href: studyLink(spec) }, entry.title, ` · ${spec.id}`)),
        h("p", {}, entry.question)));
    }
    return;
  }
  const study = await resolveStudy(hash.startsWith("{") ? JSON.parse(hash) : hash);
  const { spec, entry, design, runs } = study;
  const actions = h("div", { class: "actions" });
  const output = h("div");
  const run = h("button", { class: "primary", async onclick() {
    run.disabled = true;
    output.replaceChildren();
    try {
      status.textContent = "Starting study…";
      const result = await runStudy(study, (done, total) => { status.textContent = `Running ${done} / ${total} trials…`; });
      output.append(results(study, result.rows));
      status.textContent = "Run complete. Saved in this browser.";
    } catch (error) { status.textContent = error.message; }
    finally { run.disabled = false; }
  } }, "Run study");
  actions.append(run, h("button", { async onclick() {
    try {
      await navigator.clipboard.writeText(shareLink(spec));
      status.textContent = "Study link copied. Results stay in this browser.";
    } catch { status.textContent = `Copy this link: ${shareLink(spec)}`; }
  } }, "Copy study link"), download("Download entry", `${spec.id}.json`, spec));
  if (!catalog.has(spec.id) && !saved.some(item => JSON.stringify(item) === JSON.stringify(spec))) {
    const save = h("button", { async onclick() {
      try {
        await registerStudy(spec);
        save.remove();
        status.textContent = "Added to your studies.";
      } catch (error) { status.textContent = error.message; }
    } }, "Register study");
    actions.append(save);
  }
  const replay = entry.id === "dummy" ? "./cracktro/studies/dummy.html" : `https://githubnext.github.io/repotown/cracktro/#com-${entry.id}`;
  main.append(h("h1", {}, entry.title), h("small", {}, spec.id), h("p", {}, entry.question),
    h("p", {}, `${Object.keys(design.arms).length} arms · ${design.seeds.length} seeds · ${design.steps} steps · ${runs.length} trials`),
    h("details", {}, h("summary", {}, "Inputs and assumptions"), h("pre", {}, JSON.stringify(design, null, 2))),
    h("p", {}, h("a", { href: `https://github.com/githubnext/repotown/blob/main/spec/empirical/${entry.odd}` }, "Study design (ODD)"),
      " · ", h("a", { href: replay }, "Original interactive example")), actions, output);
  const rows = lastRun(study);
  if (rows) output.append(results(study, rows));
}

window.addEventListener("hashchange", () => location.reload());
render().catch(error => { status.textContent = error.message; });
