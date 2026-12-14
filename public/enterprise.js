import { DOMAINS, fields, whole, STARTERS } from "./engine/modules/playbooks/manifest.js";
import { random } from "./engine/modules/util.js";
import { autosave, loadOf, saveOf } from "./engine/modules/picker.js";
import { dbName, listSaved, openSaved } from "./engine/modules/saved.js";

const storage = { database: `${dbName()}:enterprises` };
const PER_REPO = 16, MAP_SIZE = 8;

function recipe(input) {
  fields(input, ["seed", "size", "repos", "affinity", "experience", "workload"], "enterprise");
  const size = whole(input.size, 1, Number.MAX_SAFE_INTEGER, "size");
  const minimum = Math.ceil(size / PER_REPO);
  return {
    seed: whole(input.seed, 0, 0xffffffff, "seed"),
    size, repos: whole("repos" in input ? input.repos : minimum, minimum, size, "repos"),
    affinity: whole(input.affinity, 0, 100, "affinity"),
    experience: whole(input.experience, 0, 100, "experience"),
    workload: whole(input.workload, 1, 2, "workload"),
  };
}

export function enterprise(input, first = 1) {
  const config = recipe(input);
  whole(first, 1, config.repos, "repo");
  const length = Math.min(MAP_SIZE, config.repos - first + 1);
  const [home, ...neighbors] = Array.from({ length }, (_, i) => repository(config, first + i, length));
  return { config, ...home, neighbors, links: false, islands: length > 1 ? "map" : false, room: false };
}

function repository({ seed: root, size, repos, affinity, experience, workload }, number, maxRepos) {
  const seed = number === 1 ? root : `${root}:${number}`;
  const rng = random(seed), pick = array => array[Math.floor(rng() * array.length)];
  const base = Math.floor(size / repos), extra = size % repos;
  const count = base + Number(number <= extra);
  const offset = (number - 1) * base + Math.min(number - 1, extra);
  const developers = {};
  // Round cumulative totals so small repositories don't skew the enterprise-wide mix.
  const share = (n, percent) => Math.floor(n / 100) * percent + Math.round(n % 100 * percent / 100);
  const before = share(offset, affinity), after = share(offset + count, affinity);
  let delegates = after - before, experts = share(after, experience) - share(before, experience);
  const people = Array.from({ length: count }, (_, i) => {
    const id = `dev-${offset + i + 1}`, team = `Team ${1 + i % Math.ceil(count / 6)}`;
    const agent = rng() * (count - i) < delegates;
    const expert = agent && rng() * delegates < experts;
    if (agent) delegates--;
    if (expert) experts--;
    const domain = pick(DOMAINS);
    developers[id] = { team, sessionLimit: agent ? 2 : 0, proficiency: expert ? "experienced" : "learning",
      affinity: { [domain]: 5 } };
    const label = `${team} · ${domain} · ${agent ? "Copilot" : "Manual"}`;
    return { id, label, avatar: pick(["mona", "ducky"]), script: "idle" };
  });
  const issues = Array.from({ length: count * workload }, (_, i) => {
    const domain = pick(DOMAINS), area = pick(["search", "billing", "reports", "profiles", "notifications"]);
    return { id: `issue-${i + 1}`, number: i + 1, title: `${pick(["Improve", "Fix", "Test"])} ${area} · ${domain}`,
      work: { domain, regions: [area], priority: pick(["security", "maintenance", "ux"]) } };
  });
  const data = { name: `synthetic-${root}/repo-${number}`, host: false, people, issues };
  const game = { seed, maxRepos, simulation: { developers, weeklyCoins: count * 50 }, features: { clover: false } };
  return { data, game };
}

export async function openEnterprise(town) {
  const store = await openSaved(JSON.stringify(town.config), storage);
  const towns = [town, ...town.neighbors];
  const byName = new Map(towns.map(repo => [repo.data.name, repo]));
  try {
    await Promise.all(towns.map(async repo => {
      const saved = loadOf(await store?.get(repo.data.name));
      if (saved) Object.assign(repo, { data: saved.data, lots: saved.lots, playbookState: saved.playbooks });
    }));
  } catch (error) {
    store.close();
    throw error;
  }
  const savers = [];
  function start(world) {
    const name = world.model.name, repo = byName.get(name);
    if (!repo.lots && world.playbooks) {
      const roster = world.playbooks.roster();
      for (const book of STARTERS) {
        const ids = roster.filter(id => {
          const agent = repo.game.simulation.developers[id].sessionLimit > 0;
          return book.id === "town.delegate" ? agent : book.id === "town.code" ? !agent : true;
        });
        if (ids.length) world.playbooks.enable(book, ids);
      }
    }
    if (!store) return;
    if (!repo.lots) store.put(name, saveOf(world)).catch(error => console.warn("Could not save enterprise:", error));
    savers.push(autosave(world, { repo: name, put: (_, value) => store.put(name, value) }));
  }
  if (!store) console.warn("Enterprise storage unavailable. Bookmark the address to keep the starting town.");
  const flush = () => Promise.all(savers.map(saver => saver.flush()));
  window.addEventListener("pagehide", flush);
  return { start, flush, stop() {
    window.removeEventListener("pagehide", flush);
    for (const saver of savers) saver.stop();
    if (store) flush().finally(store.close);
  } };
}

export function enterpriseDialog(theme, current) {
  const dialog = /** @type {HTMLDialogElement} */ (document.querySelector("#enterprise"));
  const form = /** @type {HTMLFormElement} */ (dialog.querySelector("#enterprise-form"));
  const previous = dialog.querySelector("#previous");
  const url = (enterprise, repo = 1) => {
    const query = new URLSearchParams({ config: JSON.stringify({ enterprise }) });
    if (repo !== 1) query.set("repo", String(repo));
    if (theme() !== "night") query.set("theme", theme());
    return `?${query}`;
  };
  const size = form.querySelector("input"), repos = /** @type {HTMLInputElement} */ (form.querySelector('[name="repos"]'));
  const visit = /** @type {HTMLFormElement} */ (dialog.querySelector("#visit-repo"));
  if (current?.repos > 1) {
    visit.hidden = false;
    const target = visit.querySelector("input");
    target.max = String(current.repos);
    target.placeholder = `1–${current.repos}`;
    visit.onsubmit = event => {
      event.preventDefault();
      location.href = url(current, target.valueAsNumber);
    };
  }
  size.max = String(Number.MAX_SAFE_INTEGER);
  if (current) for (const input of form.querySelectorAll("input")) {
    if (input !== repos || current.repos !== Math.ceil(current.size / PER_REPO)) input.value = current[input.name];
  }
  const describeSize = () => {
    const minimum = Math.ceil(size.valueAsNumber / PER_REPO) || 1;
    repos.min = String(minimum);
    repos.max = size.value;
    repos.placeholder = `Auto (${minimum})`;
    dialog.querySelector("#representation").textContent =
      `Up to ${PER_REPO} developers per repository. Maps show up to ${MAP_SIZE} repositories at a time.`;
  };
  size.oninput = describeSize;
  describeSize();
  let listing;
  form.onsubmit = async event => {
    event.preventDefault();
    const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, Number(value)]));
    if (!repos.value) delete values.repos;
    // Finish opening the deployment database before navigating away on the first visit.
    await listing;
    location.href = url(recipe({ ...values, seed: crypto.getRandomValues(new Uint32Array(1))[0] }));
  };
  document.getElementById("generate").onclick = async () => {
    dialog.showModal();
    previous.textContent = "Loading towns…";
    listing = listSaved(storage);
    const keys = await listing;
    previous.textContent = keys.length ? "" : "No towns saved in this browser.";
    for (const key of keys) {
      let config;
      try {
        config = recipe(JSON.parse(key));
      } catch (error) {
        console.warn("Invalid saved enterprise:", error);
        previous.append("A saved town could not be read.");
        continue;
      }
      const link = document.createElement("a"), detail = document.createElement("small");
      link.href = url(config);
      link.textContent = `${config.size} developers · ${config.repos} repos · ${config.affinity}% agentic`;
      detail.textContent = `${config.experience}% experienced · ${config.workload} issues/resident · Seed ${config.seed}`;
      link.append(detail);
      previous.append(link);
    }
  };
}
