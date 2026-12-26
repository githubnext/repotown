import { createMastery, dimensions, registry } from "./mastery.js";
import { fields } from "./engine/modules/playbooks/manifest.js";

export const profileKey = "repotown:mastery";
const maxObservations = 10000;

function decode(json, catalog) {
  const input = JSON.parse(json);
  fields(input, ["version", "evidence"], "mastery profile");
  if (![1, 2].includes(input.version) || !Array.isArray(input.evidence) || input.evidence.length > maxObservations)
    throw new Error("Unsupported or invalid mastery profile");
  const model = createMastery({ catalog });
  let attempt = 0;
  for (const row of input.evidence) {
    if (input.version === 1) {
      row.tick = row.frame;
      delete row.frame;
    }
    if (row.attempt < attempt || !model.record(row)) throw new Error("Duplicate or unordered mastery evidence");
    attempt = row.attempt;
  }
  return { model, attempt, evidence: input.evidence };
}

/** Only the personal campaign host supplies storage. Imports never trust cached scores. */
export function openProfile(storage, catalog = registry) {
  let saved = storage.getItem(profileKey);
  const encode = evidence => JSON.stringify({ version: 2, evidence });
  let state = decode(saved ?? encode([]), catalog);
  function save(next) {
    if (storage.getItem(profileKey) !== saved) throw new Error("Mastery changed in another tab. Reload before saving.");
    if (next === null) storage.removeItem(profileKey);
    else storage.setItem(profileKey, next);
    saved = next;
  }
  return {
    snapshot: () => state.model.snapshot(),
    export: () => encode(state.evidence),
    import(json) {
      const next = decode(json, catalog);
      save(encode(next.evidence));
      state = next;
    },
    reset() {
      save(null);
      state = { model: createMastery({ catalog }), attempt: 0, evidence: [] };
    },
    beginAttempt() {
      let current = state, number = ++state.attempt;
      return input => {
        if (current !== state) {
          current = state;
          number = ++state.attempt;
        }
        if (number !== state.attempt) throw new Error("Stale mastery attempt");
        const row = { ...input, attempt: number };
        if (!state.model.record(row)) return;
        try {
          if (state.evidence.length >= maxObservations) throw new Error("Mastery profile is full");
          save(encode([...state.evidence, row]));
          state.evidence.push(row);
        } catch (error) {
          state = decode(encode(state.evidence), catalog);
          throw error;
        }
      };
    },
  };
}

export function describeMastery({ estimates }, skill = "") {
  if (skill && !Object.hasOwn(estimates, skill)) throw new Error(`Unknown skill: ${skill}`);
  const lines = [];
  for (const [id, item] of Object.entries(estimates)) {
    if (skill && id !== skill) continue;
    const scores = dimensions.filter(d => skill || item.dimensions[d].observations).map(d => {
      const m = item.dimensions[d];
      return `${d}: ${m.stage}` + (m.observations ?
        ` ${Math.round(m.estimate * 100)}% · confidence ${Math.round(m.confidence * 100)}% · ${m.independentSuccesses} independent, ${m.assistedSuccesses} assisted wins` : "");
    });
    if (item.system.observations) scores.push(`system: ${item.system.successes}/${item.system.observations} successful`);
    lines.push(`${id} · ${scores.join(" / ") || "Unobserved"}`);
  }
  return lines.join("\n");
}

export function profileDashboard(panel, profile) {
  const status = panel.querySelector("[role=status]");
  const file = panel.querySelector("input");
  function render() {
    panel.querySelector("pre").textContent = describeMastery(profile.snapshot());
  }
  panel.hidden = false;
  if (!profile) {
    panel.querySelector("[data-export]").disabled = panel.querySelector("[data-import]").disabled = true;
    panel.querySelector("[data-reset]").onclick = () => {
      if (!window.confirm("Delete the unreadable local mastery profile and reload?")) return;
      try {
        window.localStorage.removeItem(profileKey);
        window.location.reload();
      } catch (error) { status.textContent = `Reset failed: ${error.message}`; }
    };
    return;
  }
  panel.ontoggle = render;
  panel.querySelector("[data-export]").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([profile.export()], { type: "application/json" }));
    a.download = "repotown-mastery.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  panel.querySelector("[data-import]").onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files[0];
    file.value = "";
    if (!selected || !window.confirm("Replace local mastery with this profile?")) return;
    try {
      profile.import(await selected.text());
      render();
      status.textContent = "Profile imported.";
    } catch (error) { status.textContent = `Import failed: ${error.message}`; }
  };
  panel.querySelector("[data-reset]").onclick = () => {
    if (!window.confirm("Delete local mastery evidence? Challenge results will stay.")) return;
    try {
      profile.reset();
      render();
      status.textContent = "Profile reset.";
    } catch (error) { status.textContent = `Reset failed: ${error.message}`; }
  };
}
