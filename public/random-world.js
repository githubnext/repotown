import { ACTION_TARGETS, DOMAINS, whole, STARTERS, PM_ACTIONS } from "./engine/modules/playbooks/manifest.js";
import { MAX_RECIPE_BYTES, PER_REPO, mapProfile, readRecipe, recipe, samplePull } from "./engine/modules/random-recipe.js";
import recipes from "./engine/recipes.json" with { type: "json" };
import { random } from "./engine/modules/util.js";
import { issueName, pullName, safeSlug } from "./engine/modules/safe-names.js";
import { autosave, checkpointOf, loadOf, saveOf } from "./engine/modules/picker.js";
import { dbName, listSaved, openSaved } from "./engine/modules/saved.js";

const storage = { database: `${dbName()}:worlds`, maxKeyLength: MAX_RECIPE_BYTES };
const MAP_SIZE = 9;

export function randomWorld(input, first = 1) {
  const config = recipe(input);
  whole(first, 1, config.repos, "repo");
  const length = Math.min(MAP_SIZE, config.repos - first + 1);
  const [home, ...neighbors] = Array.from({ length }, (_, i) => repository(config, first + i, length));
  return { config, ...home, neighbors, links: false, islands: length > 1 ? "map" : false, room: false };
}

function repository(config, number, maxRepos) {
  const { seed: root, size, repos, affinity, experience, workload, profile } = config;
  const name = `synthetic-${root}/${safeSlug(root, number)}`;
  const rng = random(name), pick = array => array[Math.floor(rng() * array.length)];
  const base = Math.floor(size / repos), extra = size % repos;
  const count = base + Number(number <= extra);
  const teams = Math.ceil(count / 6);
  const teamName = index => `Team ${index + 1}`;
  const offset = (number - 1) * base + Math.min(number - 1, extra);
  const developers = {};
  // Round cumulative totals so small repositories don't skew the overall mix.
  const share = (n, percent) => Math.floor(n / 100) * percent + Math.round(n % 100 * percent / 100);
  const before = share(offset, affinity), after = share(offset + count, affinity);
  let delegates = after - before, experts = share(after, experience) - share(before, experience);
  const people = Array.from({ length: count }, (_, i) => {
    const id = `dev-${offset + i + 1}`, team = teamName(i % teams);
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
  const issues = Array.from({ length: profile?.issues ?? count * workload }, (_, i) => {
    const domain = pick(DOMAINS), { area, title } = issueName(rng, domain);
    return { id: `issue-${i + 1}`, number: i + 1, title,
      work: { domain, regions: [area], priority: pick(["security", "maintenance", "ux"]), unplaced: true } };
  });
  const data = { name, host: false, people, issues };
  if (profile) data.pulls = Array.from({ length: profile.pulls }, (_, i) => {
    const pullNumber = issues.length + i + 1, domain = pick(DOMAINS), author = pick(people);
    const pull = { id: `pull-${pullNumber}`, number: pullNumber, title: `${pullName(rng, domain)} (${pullNumber})`,
      branch: `review/${safeSlug(name, pullNumber)}`, base: "main",
      author: author.avatar, checks: "success", review: "pending", work: { domain, authorId: author.id } };
    if (config.scan) {
      const { size, first, seconds } = samplePull(config, number, pull.id);
      if (size !== null) pull.size = size;
      if (config.scan.gameplay.timing === "offers" && seconds !== null) pull.work.responsePlan = { first, seconds };
    }
    return pull;
  });
  for (let i = 0; i < teams; i++) {
    const id = i === 0 ? `pm-${number}` : `pm-${number}-${i + 1}`, team = teamName(i);
    developers[id] = { role: "pm", sessionLimit: 0, team };
    people.push({ id, label: `Program manager · ${team}`, avatar: "waypoint", script: "idle" });
  }
  const game = { seed: root, maxRepos, simulation: { developers, weeklyCoins: count * 50 } };
  return { data, game };
}

export function enableStarters(world, profile = undefined) {
  const roster = world.playbooks.roster(), { developers } = world.game.simulation;
  const staff = roster.filter(id => developers[id]?.role !== "pm");
  const managers = roster.filter(id => developers[id]?.role === "pm");
  for (const book of STARTERS) {
    if (["town.assign", "town.chat", "town.ready", "town.codeDraft", "town.delegateDraft"].includes(book.id)) continue;
    const action = book.contributes.find(row => row.rule).rule.action.id;
    if (ACTION_TARGETS[action] === "work" && !world.game.simulation.specifications.length) continue;
    const planning = PM_ACTIONS.includes(action);
    const ids = planning ? managers : staff.filter((id, index) => {
      if (profile && book.id === "town.review") return index < profile.reviewers;
      const agent = developers[id]?.sessionLimit > 0;
      return book.id === "town.delegate" ? agent : book.id === "town.code" ? !agent : true;
    });
    if (ids.length) world.playbooks.enable(book, ids);
  }
}

export async function openWorld(town, practice = false) {
  if (practice) return {
    start(world) { if (world.playbooks) enableStarters(world, town.config.profile); },
    flush() {}, stop() {},
  };
  const store = await openSaved(JSON.stringify(town.config), storage);
  const towns = [town, ...town.neighbors];
  const byName = new Map(towns.map(repo => [repo.data.name, repo]));
  try {
    await Promise.all(towns.map(async repo => {
      const saved = loadOf(await store?.get(repo.data.name));
      if (saved) Object.assign(repo, { data: saved.data, lots: saved.lots, playbookState: saved.playbooks,
        actionState: saved.actions, ecosystemState: saved.ecosystem, checkpoint: checkpointOf(saved) });
    }));
  } catch (error) {
    store.close();
    throw error;
  }
  const savers = [];
  function start(world) {
    const name = world.model.name, repo = byName.get(name);
    if (!repo.lots && world.playbooks) enableStarters(world, town.config.profile);
    if (!store) return;
    if (!repo.lots) store.put(name, saveOf(world)).catch(error => console.warn("Could not save town:", error));
    savers.push(autosave(world, { repo: name, put: (_, value) => store.put(name, value) }));
  }
  if (!store) console.warn("Town storage unavailable. Bookmark the address to keep the starting town.");
  const flush = () => Promise.all(savers.map(saver => saver.flush()));
  window.addEventListener("pagehide", flush);
  return { start, flush, stop() {
    window.removeEventListener("pagehide", flush);
    for (const saver of savers) saver.stop();
    if (store) flush().finally(store.close);
  } };
}

function scanDetails(config, repo) {
  const { asOf, days, observed, gameplay } = config.scan;
  const { bands, sampled, truncatedRepos, unknownSize, issueRate, pullRate } = observed;
  const { all } = bands;
  const details = document.createElement("details"), summary = document.createElement("summary");
  summary.textContent = `Starting PRs · ${gameplay.timing === "offers" ? "Review offers" : "Reference only"} · ${days} days to ${asOf}`;
  details.append(summary);
  function line(text) {
    const p = document.createElement("p");
    p.textContent = text;
    details.append(p);
  }
  if (!observed.people) line("No human creations observed.");
  if (mapProfile(observed, config.repos).clamped) line("Starting profile adjusted to playable limits.");
  line(truncatedRepos ? `${truncatedRepos} truncated repositories. Rates unavailable.` :
    `Human openings per repository-day: ${issueRate.toFixed(2)} issues, ${pullRate.toFixed(2)} PRs.`);
  line(`Sample: ${sampled} PRs, ${unknownSize} missing sizes. ${all.open} open at cutoff, ${all.closedUnmerged} closed unmerged, ${all.merge.n} merged.`);
  line(`No response observed: ${all.noResponseOpen} still open, ${all.noResponseEnded} ended. Incomplete histories: ${all.incomplete}.`);
  line(`Repository ${repo} · Synthetic first responses, not predictions. Upper decile simulated (cap ${gameplay.tailCap}× p90).`);
  for (let i = 1; i <= config.profile.pulls; i++) {
    const number = config.profile.issues + i;
    const { band, size, pairBand, pairN, first, timingBand, n, seconds } = samplePull(config, repo, `pull-${number}`);
    const lines = band ? `${size} lines (${band}, n=${bands[band].n})` : "size missing";
    const source = name => name === "all" ? "all sizes fallback" : name;
    const component = `${first || "unknown"} first (${source(pairBand)}, n=${pairN})`;
    const delay = seconds !== null ? `${seconds}s` : "unavailable (<10 observations); standard human policy";
    line(`#${number} · ${lines} · ${component} · ${delay}${first ? ` (${source(timingBand)}, n=${n})` : ""}`);
  }
  return details;
}

export function worldDialog(theme, current, practice = false, display = new URLSearchParams(), repo = 1) {
  const dialog = /** @type {HTMLDialogElement} */ (document.querySelector("#world"));
  const form = /** @type {HTMLFormElement} */ (dialog.querySelector("#world-form"));
  const previous = dialog.querySelector("#previous");
  if (current?.scan) dialog.querySelector("header").after(scanDetails(current, repo));
  const url = (world, repo = 1) => {
    const query = new URLSearchParams(display);
    query.set("config", JSON.stringify({ world }));
    if (practice) query.set("practice", "");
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
    if (input.name in current && (input !== repos || current.repos !== Math.ceil(current.size / PER_REPO))) input.value = current[input.name];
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
  const presets = /** @type {HTMLFormElement} */ (dialog.querySelector("#preset-world"));
  const select = presets.querySelector("select");
  presets.hidden = !recipes.length;
  for (const { name, world } of recipes) select.add(new Option(`${name} · ${world.size} developers`));
  presets.onsubmit = async event => {
    event.preventDefault();
    const { world } = recipes[select.selectedIndex];
    await listing;
    location.href = url(world);
  };
  const load = /** @type {HTMLFormElement} */ (dialog.querySelector("#load-world"));
  load.onsubmit = async event => {
    event.preventDefault();
    try {
      const file = load.querySelector("input").files[0];
      if (file.size > MAX_RECIPE_BYTES) throw Error("Town recipes must be at most 32 KiB.");
      const world = readRecipe(await file.text());
      await listing;
      location.href = url(world);
    } catch (error) {
      load.querySelector("[role=alert]").textContent = `Could not load town: ${error.message}`;
    }
  };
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
    if (practice) {
      previous.textContent = "Practice starts fresh without loading or saving towns.";
      return;
    }
    previous.textContent = "Loading towns…";
    listing = listSaved(storage);
    const keys = await listing;
    previous.textContent = keys.length ? "" : "No towns saved in this browser.";
    for (const key of keys) {
      let config;
      try {
        config = recipe(JSON.parse(key));
      } catch (error) {
        console.warn("Invalid saved town:", error);
        previous.append("A saved town could not be read.");
        continue;
      }
      const link = document.createElement("a"), detail = document.createElement("small");
      link.href = url(config);
      link.textContent = `${config.size} developers · ${config.repos} repos · ${config.affinity}% agentic`;
      const work = "profile" in config ? `${config.profile.issues} issues and ${config.profile.pulls} PRs/repo` : `${config.workload} issues/resident`;
      detail.textContent = `${config.experience}% experienced · ${work} · Seed ${config.seed}`;
      link.append(detail);
      previous.append(link);
    }
  };
}
