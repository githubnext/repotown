import { elements } from "./engine/modules/dom.js";
import { labDesign } from "./engine/modules/lab.js";
import { OCTICONS, octiconSvg } from "./engine/modules/octicons.js";
import { catalog, lastRun, resolveStudy, runStudy, savedStudies, showStudy } from "./studies.js";

const storageKey = "repotown.lab.v1";
const examples = {
  swarm: { kind: "swarm", id: "station-upgrade", title: "Station upgrade", seed: 11, days: 5,
    tasks: [
      { id: "clock", title: "Repair the station clock" },
      { id: "board", title: "Update the departure board", after: ["clock"] },
      { id: "signs", title: "Refresh platform signs" },
    ] },
  scenario: { kind: "scenario", id: "station-review", title: "Station review",
    issues: ["Document the station clock reset"], pulls: [{ title: "Repair the station clock", checks: "failure" }] },
};

export function createLab(viewer, footer, theme) {
  const doc = footer.ownerDocument;
  const h = elements(doc);
  const template = /** @type {HTMLTemplateElement} */ (doc.getElementById("lab-template"));
  const panel = /** @type {HTMLDialogElement} */ (template.content.firstElementChild.cloneNode(true));
  const button = h("button", { class: "lab-toggle", type: "button", "aria-haspopup": "dialog", title: "Open the Lab control center" },
    octiconSvg(doc, OCTICONS.beaker, "currentColor"), "Lab");
  footer.append(button);
  viewer.el.append(panel);
  const study = /** @type {HTMLSelectElement} */ (panel.querySelector("#lab-study"));
  const run = /** @type {HTMLButtonElement} */ (panel.querySelector("#lab-run"));
  const results = /** @type {HTMLButtonElement} */ (panel.querySelector("#lab-results"));
  const saved = /** @type {HTMLSelectElement} */ (panel.querySelector("#lab-design"));
  const save = /** @type {HTMLButtonElement} */ (panel.querySelector("#lab-save"));
  const launch = /** @type {HTMLButtonElement} */ (panel.querySelector("#lab-launch"));
  const cancel = /** @type {HTMLButtonElement} */ (panel.querySelector("#lab-cancel"));
  const discard = /** @type {HTMLButtonElement} */ (panel.querySelector("#lab-discard"));
  const preview = /** @type {HTMLElement} */ (panel.querySelector("#lab-preview"));
  const scenarioLink = /** @type {HTMLAnchorElement} */ (panel.querySelector("#lab-open-scenario"));
  const report = panel.querySelector("#lab-report");
  const studyStatus = panel.querySelector("#lab-study-status");
  const designStatus = panel.querySelector("#lab-design-status");
  const swarmStatus = panel.querySelector("#lab-swarm-status");
  /** @type {Map<string, {id: string, template?: string}>} */
  let studies;
  let designs, draft, studyBusy = false, worker, destroyed = false;
  if (viewer.debugId !== "town") {
    const suffix = `-${viewer.debugId}`;
    for (const selector of ["[id]", "[for]", "[aria-labelledby]"]) {
      const attr = selector.slice(1, -1);
      for (const el of [...(panel.matches(selector) ? [panel] : []), ...panel.querySelectorAll(selector)])
        el.setAttribute(attr, el.getAttribute(attr) + suffix);
    }
  }

  function options(select, choices, placeholder) {
    const previous = select.value;
    select.replaceChildren(...(placeholder ? [h("option", { value: "" }, placeholder)] : []),
      ...[...choices].map(([value, name]) => h("option", { value }, name)));
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
  }

  function refreshDesigns() {
    designs = new Map(JSON.parse(localStorage.getItem(storageKey) ?? "[]").map(input => {
      const design = labDesign(input);
      return [design.id, design];
    }));
    options(saved, [...designs].map(([id, d]) => [id, `${d.kind === "swarm" ? "Swarm" : "Scenario"}: ${d.title}`]), "Choose a saved design");
  }

  function displayDesign() {
    const design = draft ?? designs?.get(saved.value);
    preview.hidden = !design;
    save.hidden = discard.hidden = !draft;
    save.textContent = draft && designs?.has(draft.id) ? "Replace saved design" : "Save design";
    launch.hidden = !!draft || design?.kind !== "swarm";
    launch.disabled = !!worker;
    scenarioLink.hidden = !!draft || design?.kind !== "scenario";
    scenarioLink.removeAttribute("href");
    if (!design) return;
    const swarm = design.kind === "swarm";
    const name = `${draft ? "Draft · " : ""}${swarm ? "Swarm" : "Scenario"}: ${design.title}`;
    preview.replaceChildren(h("h3", {}, name), h("p", {},
      `${design.id} · Seed ${design.seed} · ${swarm
        ? `${design.agents} agents · ${design.reviewers} reviewers · ${design.runners} CI runners · ${design.days} simulated days`
        : `${design.residents} residents · ${design.issues.length} issues · ${design.pulls.length} pull requests`}`),
    h("ul", {}, (swarm
      ? design.tasks.map(task => `${task.title} (${task.id}) · ${task.minutes} min${task.after.length ? ` · After ${task.after.join(", ")}` : ""}`)
      : [...design.issues.map(title => `Issue: ${title}`), ...design.pulls.map(pull => `PR: ${pull.title} · Checks ${pull.checks}`)])
      .map(row => h("li", {}, row))));
    if (!scenarioLink.hidden) {
      const url = new URL("./", location.href);
      url.hash = new URLSearchParams({ labScenario: JSON.stringify(design), theme: theme() }).toString();
      scenarioLink.href = url.href;
    }
  }

  async function checkResults() {
    const value = study.value;
    results.disabled = true;
    const selected = await resolveStudy(studies.get(value));
    if (study.value === value && !studyBusy) results.disabled = !lastRun(selected);
  }

  function studyError(error) {
    studyStatus.textContent = error.message;
  }

  function open(design = null) {
    if (!studyBusy) {
      try {
        studies = new Map([...catalog.keys()].map(id => [id, { id }]));
        for (const spec of savedStudies()) studies.set(spec.id, spec);
        options(study, [...studies].map(([id, spec]) => [id, catalog.get(id)?.title ?? `${id} (saved: ${spec.template})`]), null);
        run.disabled = !study.value;
        checkResults().catch(studyError);
      } catch (error) {
        run.disabled = results.disabled = true;
        studyError(error);
      }
    }
    try { refreshDesigns(); }
    catch (error) { designStatus.textContent = error.message; }
    if (design) {
      draft = design;
      designStatus.textContent = "Review this draft. Saving does not launch anything.";
    }
    displayDesign();
    if (!panel.open) panel.showModal();
    if (design) preview.focus();
  }

  button.onclick = () => open();
  study.onchange = () => {
    studyStatus.textContent = "";
    checkResults().catch(studyError);
  };
  run.onclick = async () => {
    if (studyBusy) return;
    studyBusy = study.disabled = run.disabled = results.disabled = true;
    studyStatus.textContent = "Starting study…";
    try {
      const selected = await resolveStudy(studies.get(study.value));
      await runStudy(selected, (done, total) => { studyStatus.textContent = `${done} / ${total} trials complete`; });
      studyStatus.textContent = `${selected.spec.id}: ${selected.runs.length} trials complete.`;
    } catch (error) { studyError(error); }
    finally {
      studyBusy = study.disabled = run.disabled = false;
      await checkResults().catch(studyError);
    }
  };
  results.onclick = async () => {
    results.disabled = true;
    try {
      // The City dashboard manages its own focus after the Lab closes.
      panel.close();
      await showStudy(viewer, await resolveStudy(studies.get(study.value)));
    } catch (error) {
      studyError(error);
      if (!destroyed) open();
    } finally { results.disabled = false; }
  };

  for (const [kind, example] of Object.entries(examples)) {
    panel.querySelector(`[data-example="${kind}"]`).addEventListener("click", () => open(labDesign(example)));
  }
  saved.onchange = () => {
    draft = null;
    designStatus.textContent = "";
    displayDesign();
  };
  discard.onclick = () => {
    draft = null;
    designStatus.textContent = "Draft discarded.";
    displayDesign();
    saved.focus();
  };
  save.onclick = () => {
    if (!draft) return;
    try {
      refreshDesigns();
      designs.set(draft.id, draft);
      localStorage.setItem(storageKey, JSON.stringify([...designs.values()]));
      refreshDesigns();
      saved.value = draft.id;
      designStatus.textContent = `Saved ${draft.title}. Nothing has launched.`;
      draft = null;
      displayDesign();
      saved.focus();
    } catch (error) { designStatus.textContent = `Could not save: ${error.message}`; }
  };
  function finish(text) {
    const focused = doc.activeElement === cancel;
    worker?.terminate();
    worker = null;
    cancel.hidden = true;
    displayDesign();
    swarmStatus.textContent = text;
    if (focused && !launch.hidden) launch.focus();
  }
  cancel.onclick = () => finish("Swarm canceled.");
  launch.onclick = () => {
    const design = designs?.get(saved.value);
    if (worker || design?.kind !== "swarm") return;
    swarmStatus.textContent = `Launching ${design.title}…`;
    report.replaceChildren();
    try {
      const active = new Worker(new URL("./engine/modules/lab-worker.js", import.meta.url), { type: "module" });
      worker = active;
      launch.disabled = true;
      cancel.hidden = false;
      cancel.focus();
      active.onmessage = ({ data }) => {
        if (worker !== active) return;
        if (data.error) finish(`Swarm failed: ${data.error}`);
        else if (data.report) {
          const { lead, criticalPath, tasks } = data.report;
          finish(`${design.title}: ${lead === null ? "objective incomplete at cutoff" : `objective delivered in ${Math.round(lead / 60)} simulated minutes`}.`);
          report.replaceChildren(h("p", {}, `Critical path: ${criticalPath.join(" → ")}`),
            h("ul", {}, tasks.map(task => h("li", {}, `${task.id}: ${task.state}`))));
        } else swarmStatus.textContent = `${design.title}: day ${data.day} / ${data.days} complete.`;
      };
      active.onerror = event => {
        if (worker === active) finish(`Swarm worker failed: ${event.message || "could not load the simulator"}.`);
      };
      active.postMessage(design);
    } catch (error) { finish(`Could not launch swarm: ${error.message}`); }
  };
  return { open, destroy() { destroyed = true; worker?.terminate(); worker = null; panel.remove(); button.remove(); } };
}
