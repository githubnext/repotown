import { heightOf, roadAt } from "./layout.js";
import { AVATARS } from "./catalog.js";
import { shortcutHint } from "./ui/shortcuts.js";
import { parseRepo, publicRepo } from "./github.js";
import { emptyCity } from "./picker.js";
import { GITHUB_LOGIN } from "./refs.js";
import { fail, isObject } from "./util.js";

// Clockwise at the starting camera angle. Append only, so existing slot IDs stay stable.
const DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const CHANNEL = 4;
const key = name => name.toLowerCase();

function expandSlots(slots, slot) {
  const [x, z] = slots[slot];
  for (const [dx, dz] of DIRECTIONS) {
    if (!slots.some(([u, v]) => u === x + dx && v === z + dz)) slots.push([x + dx, z + dz]);
  }
}

// Align the widest town in each column and the tallest in each row with a clear sailing channel between them.
function tracks(tiles, axis, size) {
  const spans = new Map(), centers = new Map();
  for (const t of tiles) spans.set(t[axis], Math.max(spans.get(t[axis]) || 0, t[size]));
  let edge = 0;
  for (const index of [...spans.keys()].sort((a, b) => a - b)) {
    const half = spans.get(index);
    centers.set(index, { center: edge + half, channel: half + CHANNEL / 2 });
    edge += 2 * half + CHANNEL;
  }
  return centers;
}

function islandLayout(viewers, current, slots) {
  const tiles = slots.map(([dx, dz], slot) => {
    const viewer = viewers[slot];
    if (!viewer) return { slot, dx, dz, viewer, w: 7, h: 7, cx: 0, cz: 0 };
    const { river, bounds } = viewer.layout;
    // Count the quay and docked hulls, not the open water beyond them.
    const top = river ? river.z1 - (river.docks.length || viewer.model.entities.some(e => e.kind === "dependency") ? 1.7 : 0) : roadAt(bounds.minBz) - 1;
    const bottom = roadAt(bounds.maxBz + 1) + 1;
    const x0 = river?.x0 ?? roadAt(bounds.minBx) - 1, x1 = river?.x1 ?? roadAt(bounds.maxBx + 1) + 1;
    return { slot, dx, dz, viewer, w: (x1 - x0) / 2, h: (bottom - top) / 2,
      cx: (x1 + x0) / 2, cz: (bottom + top) / 2 };
  });
  const here = tiles[current], columns = tracks(tiles, "dx", "w"), rows = tracks(tiles, "dz", "h");
  return tiles.map(t => {
    const column = columns.get(t.dx), row = rows.get(t.dz);
    return { ...t, x: column.center - columns.get(here.dx).center + here.cx,
      z: row.center - rows.get(here.dz).center + here.cz, channelX: column.channel, channelZ: row.channel };
  });
}

function passage(a, b) {
  const dx = b.dx - a.dx, dz = b.dz - a.dz;
  const coast = (t, x, z, along = 0) => ({
    x: t.x + x * (t.w + 1.25) - z * along,
    z: t.z + z * (t.h + 1.25) + x * along,
  });
  if (Math.abs(dx) + Math.abs(dz) === 1) return [coast(a, dx, dz, 2.5), coast(b, -dx, -dz, 2.5)];
  // Follow the grid channels, never cutting across an intervening town or future drop tile.
  const sx = Math.sign(dx) || 1, sz = -Math.sign(dz) || 1;
  const x = a.x + sx * a.channelX, z = b.z + sz * b.channelZ;
  if (!dx) return [coast(a, sx, 0), { x, z: a.z }, { x, z: b.z }, coast(b, sx, 0)];
  if (!dz) return [coast(a, 0, sz), { x: a.x, z }, { x: b.x, z }, coast(b, 0, sz)];
  return [coast(a, sx, 0), { x, z: a.z }, { x, z }, { x: b.x, z }, coast(b, 0, sz)];
}

function shippingLanes(tiles, ecosystem = false) {
  const occupied = tiles.filter(t => t.viewer), lanes = [];
  const byName = new Map(occupied.map(t => [key(t.viewer.model.name), t]));
  const releases = t => t.viewer.model.entities.filter(e => e.kind === "release");
  const add = (from, to, release, dependency = null) => {
    const path = passage(from, to);
    lanes.push({ from, to, release, dependency, path });
  };
  for (const to of occupied) {
    for (const dep of to.viewer.model.entities) {
      if (dep.kind !== "dependency" || !dep.upstream) continue;
      const from = byName.get(key(dep.upstream));
      if (!from || from === to) continue;
      if (ecosystem) {
        // A repository release tag is not evidence of a package publication.
        add(from, to, null, dep);
        if (lanes.length === 48) return lanes;
        continue;
      }
      const match = version => version && releases(from).find(e => e.tag === version || e.tag.replace(/^v/, "") === version.replace(/^v/, ""));
      add(from, to, match(dep.latest) || match(dep.version), dep);
    }
  }
  if (ecosystem) return lanes;
  // Share release news even when anonymous GitHub snapshots have no dependency graph.
  const published = t => releases(t).find(e => e.state === "published") || releases(t)[0];
  for (const t of occupied.slice(1)) {
    if (lanes.some(l => (l.from === t && !l.to.slot) || (l.to === t && !l.from.slot))) continue;
    if (published(t)) add(t, tiles[0], published(t));
    else if (published(tiles[0])) add(tiles[0], t, published(tiles[0]));
  }
  return lanes;
}

function deliveries(snapshot, lanes, previous) {
  const events = new Map(), repos = new Map(snapshot.repositories.map(r => [r.name, r]));
  const key = (repo, name) => `${repo}:${name}`;
  for (const event of snapshot.history) {
    if (["published", "available", "disclosed"].includes(event.type)) events.set(event.name, event);
    else if (event.changes || event.name) {
      for (const change of event.changes ?? [event]) events.set(key(event.repo, change.name), { ...event, version: change.version });
    }
  }
  for (const lane of lanes) {
    const { to, dependency } = lane, repo = repos.get(to.viewer.model.name), name = dependency.label;
    const route = key(to.viewer.model.name, name);
    const local = events.get(route), release = events.get(name);
    const event = (release?.id ?? -1) > (local?.id ?? -1) ? release : local;
    const step = repo?.prs.find(pr => pr.packages.includes(name))?.state;
    const stage = repo?.alerts.includes(name) ? "alert" : step || event?.type || dependency.state;
    const version = event?.version || dependency.version;
    const cargo = `${name}@${version} · ${stage}`;
    const old = previous.get(route);
    lane.delivery = { cargo, event: event?.id, start: old?.event === event?.id ? old?.start : null,
      position: stage === "published" ? 0.1 : stage === "available" || step ? 0.5 : 0.9 };
    previous.set(route, lane.delivery);
  }
}

function sailingPosition(path, progress) {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p.x - path[i].x, p.z - path[i].z));
  let distance = progress * lengths.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < lengths.length - 1 && distance > lengths[i]) distance -= lengths[i++];
  const a = path[i], b = path[i + 1], dx = b.x - a.x, dz = b.z - a.z;
  return { x: a.x + dx * distance / lengths[i], z: a.z + dz * distance / lengths[i], angle: Math.atan2(dz, dx) };
}

function renderBudget(options = {}) {
  if (!isObject(options)) fail("renderBudget must be an object");
  for (const key of Object.keys(options)) {
    if (!["minFps", "minRepos", "maxRepos"].includes(key)) fail(`Unknown renderBudget option: ${key}`);
  }
  const { minFps = 30, minRepos = 1, maxRepos = 9 } = options;
  if (!Number.isFinite(minFps) || minFps <= 0) fail("renderBudget.minFps must be positive");
  if (!Number.isSafeInteger(minRepos) || minRepos < 1) fail("renderBudget.minRepos must be a positive integer");
  if (!Number.isSafeInteger(maxRepos) || maxRepos < minRepos) fail("renderBudget.maxRepos must be an integer >= minRepos");
  let limit = maxRepos, fps = null, seconds = 0, frames = 0, headroom = 0;
  return {
    get limit() { return limit; },
    get fps() { return fps; },
    sample(dt, count) {
      if (dt <= 0 || dt > 1) {
        seconds = frames = headroom = 0;
        fps = null;
        return false;
      }
      seconds += dt;
      frames++;
      if (seconds < 1) return false;
      fps = frames / seconds;
      seconds = frames = 0;
      if (count <= minRepos) { headroom = 0; return false; }
      // Shed one detailed town per slow second; require sustained headroom to add one back.
      const previous = limit;
      headroom = fps >= minFps * 1.2 ? headroom + 1 : 0;
      if (fps < minFps) limit = Math.max(minRepos, Math.min(count, limit) - 1);
      else if (headroom >= 3 && limit < Math.min(count, maxRepos)) limit++;
      if (previous !== limit) headroom = 0;
      return previous !== limit;
    },
  };
}

function createIslands(h, home, createViewer, github, { maxRepos, startOnMap, onIsland, onAssignment = null, neighbors = [], budget }) {
  if (neighbors.length + 1 > maxRepos) throw new Error("Starting islands exceed game.maxRepos");
  const viewers = [home], slots = [[0, 0]];
  let team = !home.world.live && home.model.people.some(p => AVATARS.includes(p.avatar)) ? home : null;
  // Players can pick any free slot, so the viewer array can have gaps.
  const full = () => viewers.filter(Boolean).length >= maxRepos;
  expandSlots(slots, 0);
  for (const neighbor of neighbors) {
    const slot = viewers.length;
    const viewer = createViewer(slot, neighbor.data, null, neighbor);
    viewer.el.hidden = true;
    viewers.push(viewer);
    if (!full()) expandSlots(slots, slot);
  }
  if (onAssignment) for (const viewer of viewers) viewer.world.enablePortal(viewer === home);
  let current = 0, overview = false, destination = 0, request = 0;
  const button = (text, title, action) => {
    const b = h("button", { type: "button", title, "aria-label": title }, text);
    b.addEventListener("click", action);
    return b;
  };
  const layer = h("div", { class: "ccity-islands" });
  const ecosystem = home.world.ecosystem, previous = new Map();
  // A registry update or deployment can change cargo without moving a single
  // dock. Batch notifications from all mounted towns into one observation.
  let cargoChanged = false;
  const unsubscribe = ecosystem ? viewers.map(v => v.world.on("ecosystem:event", () => { cargoChanged = true; })) : [];
  let labels = [], ships = [];
  const input = h("input", { placeholder: "owner/name or repository URL", required: true, autocomplete: "off", "aria-label": "Public GitHub repository" });
  const status = h("p", { role: "status" });
  const submit = h("button", { type: "submit" }, "Add repository");
  const form = h("form", {}, input, submit);
  const sample = button("Add simulated town", "Add a simulated town", () => add(null));
  const dialog = h("dialog", { class: "ccity-details ccity-island-form", "aria-label": "Add repository" },
    h("div", { class: "ccity-details-bar" }, h("h2", {}, "Add repository"), button("Cancel", "Cancel", () => dialog.close())),
    h("p", {}, "Open a public GitHub repository anonymously, read only."), form, status, sample);
  dialog.addEventListener("keydown", e => e.stopPropagation());
  dialog.addEventListener("close", () => { if (!dialog.open) request++; });
  form.addEventListener("submit", e => { e.preventDefault(); add(input.value); });
  // A rejection describes the text that was submitted; editing it withdraws the error.
  input.addEventListener("input", () => {
    if (input.getAttribute("aria-invalid") !== "true") return;
    input.removeAttribute("aria-invalid");
    status.textContent = "";
  });
  function choose(tile, text) {
    if (viewers[tile.slot]) return visit(tile.slot);
    if (full()) return;
    destination = tile.slot;
    status.textContent = "";
    input.removeAttribute("aria-invalid");
    submit.disabled = false;
    input.value = text ?? "";
    dialog.showModal();
    if (text != null) add(text);
    else input.focus();
  }
  const duplicate = name => viewers.some(v => v && key(v.model.name) === key(name));
  async function add(text) {
    if (!dialog.open || full()) return;
    const token = ++request;
    let client, data;
    try {
      if (text === null) {
        let n = destination;
        while (duplicate(`synthetic/island-${n}`)) n++;
        const release = home.model.entities.find(e => e.kind === "release" && e.state === "published" && e.tag.length <= 40);
        const linked = home.model.repo && GITHUB_LOGIN.test(home.model.repo.split("/")[0]) && release;
        data = { ...emptyCity(`synthetic/island-${n}`), events: [],
          issues: [{ id: "harbor", title: "Expand the harbor", number: 1 }],
          releases: [{ id: "first", tag: "v1.0.0", assets: 2 }],
          dependencies: linked ? [{ id: "home", name: home.model.repo, upstream: home.model.repo, version: release.tag }] : [] };
        // Simulated islands share the project's developers rather than cloning Mona and Ducky.
        if (team) data.people = [];
      } else {
        const name = parseRepo(text, github);
        if (duplicate(name)) throw new Error(`${name} is already on the map.`);
        submit.disabled = true;
        status.textContent = `Loading ${name}\u2026`;
        client = publicRepo(name, github);
        await client.refresh();
        if (token !== request || !dialog.open) return;
        if (!client.data) throw new Error(client.error);
        if (duplicate(client.data.name)) throw new Error(`${client.data.name} is already on the map.`);
      }
      viewers[destination] = createViewer(destination, data, client);
      if (!client) {
        team ??= viewers[destination];
        const towns = viewers.filter(v => v && !v.world.live);
        if (towns.length > 1) for (const town of towns) {
          town.world.enablePortal(town === team);
          town.sync();
        }
      }
      if (!full()) expandSlots(slots, destination);
    } catch (error) {
      client?.stop();
      status.textContent = error.message;
      if (text !== null) input.setAttribute("aria-invalid", "true");
      submit.disabled = false;
      input.focus();
      return;
    }
    dialog.close();
    visit(destination, null, true);
  }
  function portalLinks(close) {
    const towns = viewers.filter(v => v?.world.portal), here = viewers[current];
    const people = towns.flatMap(from => from.world.travelers().map(id => ({ from, id })));
    if (!people.length) return [h("p", { role: "status" }, "No developers are available to teleport right now.")];
    const developer = h("select", { class: "ccity-portal-developer", "aria-label": "Developer" }, people.map(({ from, id }) =>
      h("option", {}, `${from.model.byId.get(id).label} (${id}) \u00b7 ${from.model.name}`)));
    const targets = h("div"), notice = h("p", { role: "status" });
    function destinations() {
      const { from, id } = people[developer.selectedIndex];
      notice.textContent = "";
      targets.replaceChildren();
      for (const to of towns) {
        if (to === from || from !== here && to !== here) continue;
        const label = `${onAssignment ? "Assign work in" : "Teleport to"} ${to.model.name}`;
        const send = button(label, label, () => {
          if (onAssignment) {
            close();
            onAssignment(id, to.model.name);
            return;
          }
          const error = from.world.teleport(id, to.world);
          if (error) { notice.textContent = error; return; }
          close();
          from.sync();
          to.sync();
          visit(viewers.indexOf(to));
          to.portalArrival(id);
        });
        send.className = "ccity-session";
        targets.append(send);
      }
    }
    developer.selectedIndex = Math.max(0, people.findIndex(p => p.from === here));
    developer.addEventListener("change", destinations);
    destinations();
    return [h("p", {}, onAssignment ? "Choose a developer and a destination. Travel follows the next work assignment." :
      "Choose a developer. Work and playbooks stay in their repository."), developer, targets, notice];
  }
  function visit(slot, entity = null, map = false) {
    const old = viewers[current], viewer = viewers[slot];
    const origin = { slot: current, camera: old.camera() };
    if (old !== viewer) {
      const overlay = old.el.closest(".ccity-fs");
      if (overlay) old.fullscreen(false);
      old.setIslands(null);
      old.setCommand("islands.toggle", null);
      old.el.hidden = true;
      old.cancel();
      current = slot;
      viewer.el.hidden = false;
      viewer.resume();
      if (overlay) viewer.fullscreen(true);
    }
    show(map, origin);
    if (old !== viewer) onIsland?.(viewer);
    if (entity) { viewer.select(entity.id); viewer.focus(entity.id); }
  }
  function cycle(delta) {
    if (viewers.length === 1) return show(true);
    let slot = current;
    do { slot = (slot + delta + viewers.length) % viewers.length; } while (!viewers[slot]);
    visit(slot);
  }
  function show(value, origin = null) {
    const changed = value !== overview;
    overview = value;
    const viewer = viewers[current];
    if (!viewer.el.contains(layer)) {
      viewer.el.querySelector(".ccity-hud").before(layer);
      if (!full()) viewer.el.append(dialog);
    }
    const toggleLabel = overview ? "Return to town" : viewer.model.name;
    viewer.setCommand("islands.toggle", {
      label: toggleLabel, title: `${toggleLabel} \u00b7 ${shortcutHint("islands.toggle")}`,
      pressed: overview, run: () => show(!overview),
    });
    refresh(true, origin);
    if (changed || origin) {
      const count = viewers.filter(Boolean).length;
      viewer.announce(overview ? `Repository map: ${count} ${count === 1 ? "repository" : "repositories"}. Choose an island to visit, or press G to return to town.` :
        `${viewer.model.name}: town view.`);
    }
    if (origin || viewer.el.contains(viewer.el.ownerDocument.activeElement)) viewer.el.querySelector(".ccity-gl").focus({ preventScroll: true });
  }
  function refresh(frame = false, origin = null) {
    const layout = islandLayout(viewers, current, slots);
    const tiles = full() ? layout.filter(t => t.viewer) : layout;
    const participants = ecosystem && tiles.filter(t => t.viewer?.world.ecosystem === ecosystem);
    const here = layout[current];
    // Growing a town changes its footprint, not which neighbors should keep running.
    const distance = t => Math.hypot(t.dx - here.dx, t.dz - here.dz);
    const towns = tiles.filter(t => t.viewer).sort((a, b) => distance(a) - distance(b));
    for (const t of towns) {
      const { model, layout } = t.viewer;
      t.roof = model.entities.reduce((top, e) => Math.max(top, heightOf(e, layout.lots.get(e.id)) + 0.9), 2.5);
    }
    const lanes = shippingLanes(tiles, !!ecosystem);
    if (ecosystem && lanes.length) deliveries(ecosystem.view(), lanes, previous);
    cargoChanged = false;
    // Simulation updates can refresh the layout after drawing. Keep positioned labels
    // attached so they never flash at the origin or lose keyboard focus between frames.
    const nextLabels = tiles.map(({ slot, viewer }, i) => {
      const name = viewer?.model.name;
      const title = name ? `Visit ${name}` : `Add repository on island ${slot}`;
      const existing = labels[i];
      if (existing?.dataset.island === String(slot) && existing.title === title) return existing;
      const slash = name?.indexOf("/");
      const label = slash > 0 ? [h("span", {}, name.slice(0, slash + 1)), name.slice(slash + 1)] : name;
      const b = button(label, title, () => choose({ slot }));
      b.hidden = true;
      b.dataset.island = slot;
      if (!name) {
        // The canvas handles the entire tile. Keep a tab stop for keyboard placement.
        b.className = "ccity-empty-island";
      }
      return b;
    });
    if (labels.length !== nextLabels.length || nextLabels.some((b, i) => b !== labels[i])) {
      labels = nextLabels;
      layer.replaceChildren(...labels);
    }
    labels.forEach((b, i) => {
      if (tiles[i].slot !== current) b.removeAttribute("aria-current");
      else {
        b.setAttribute("aria-current", "location");
        if (!overview) b.hidden = true;
      }
    });
    const nextShips = lanes.map(({ from, to, release, dependency, delivery }, i) => {
      const cargo = delivery?.cargo ?? [release?.tag, dependency && `${dependency.label} ${dependency.version}`].filter(Boolean).join(" / ");
      const title = `${from.viewer.model.name} \u2192 ${to.viewer.model.name}: ${cargo}`;
      if (delivery && ships[i]?.title === title) return ships[i];
      const b = button(h("span", {}, delivery?.cargo ?? (release?.tag || dependency.label)), title, () => {
        if (dependency && (from.slot === current || (!release && to.slot !== current))) visit(to.slot, dependency);
        else visit(from.slot, release);
      });
      b.className = delivery ? "ccity-cargo ccity-delivery" : "ccity-cargo";
      b.hidden = true;
      return b;
    });
    for (const [i, ship] of ships.entries()) if (nextShips[i] !== ship) ship.remove();
    ships = nextShips;
    for (const ship of ships) if (!ship.parentNode) layer.append(ship);
    function drop(tile, e) {
      e.preventDefault();
      const uri = e.dataTransfer.getData("text/uri-list").split(/\r?\n/).find(s => s && !s.startsWith("#"));
      if (tile && !tile.viewer) choose(tile, uri || e.dataTransfer.getData("text/plain"));
    }
    function position(b, p, width, height) {
      const hidden = p.x < 0 || p.x > width || p.y < 0 || p.y > height;
      if (b.hidden !== hidden) {
        // A hidden control drops keyboard focus to the page; keep stepping through the city instead.
        if (hidden && b === b.ownerDocument.activeElement) viewers[current].el.querySelector(".ccity-gl").focus({ preventScroll: true });
        b.hidden = hidden;
      }
      if (!b.hidden) b.style.transform = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px) translate(-50%,-50%)`;
    }
    viewers[current].setIslands({
      overview, tiles, lanes, current, refresh, choose, drop,
      towns, budget, ecosystem, participants,
      focused: () => tiles.find((t, i) => !t.viewer && labels[i] === layer.ownerDocument.activeElement),
      at: p => tiles.find(t => Math.abs(p.x - t.x) <= t.w && Math.abs(p.z - t.z) <= t.h && (overview || t.slot !== current)),
      draw(project, width, height, zoom, route) {
        if (cargoChanged && lanes.length) {
          deliveries(ecosystem.view(), lanes, previous);
          lanes.forEach(({ from, to, delivery }, i) => {
            const label = `${from.viewer.model.name} → ${to.viewer.model.name}: ${delivery.cargo}`;
            const ship = ships[i];
            if (ship.title === label) return;
            ship.title = label;
            ship.setAttribute("aria-label", label);
            ship.firstChild.textContent = delivery.cargo;
          });
          cargoChanged = false;
        }
        const compact = zoom < 7, distant = zoom < 4.5;
        layer.classList.toggle("ccity-compact-map", compact);
        layer.classList.toggle("ccity-distant-map", distant);
        for (const [i, t] of tiles.entries()) {
          const b = labels[i];
          if (!overview && t.slot === current) continue;
          const p = project(t.x, t.z);
          if (t.viewer && !distant) {
            p.y += Math.abs(project(t.x + t.w, t.z).y - p.y) + Math.abs(project(t.x, t.z + t.h).y - p.y);
          }
          position(b, p, width, height);
        }
        lanes.forEach((lane, i) => {
          const p = project(lane.boat.x, lane.boat.z);
          if (lane.delivery) ships[i].classList.toggle("ccity-route", route?.dep.name === lane.dependency.label && route.to.repo.name === lane.to.viewer.model.name);
          position(ships[i], { x: p.x, y: p.y - (compact ? 0 : 14) }, width, height);
        });
      },
      key(k) {
        if (k === "g") show(!overview);
        else if (k === "q" || k === "e") cycle(k === "q" ? -1 : 1);
        else if (k === "Escape" && overview) show(false);
        else if (overview && ["i", "b", "[", "]", "enter"].includes(k)) { show(false); return false; }
        else return false;
        return true;
      },
      links(e, close) {
        if (e.kind === "portal") return portalLinks(close);
        return lanes.flatMap(({ from, to, release, dependency }) => {
          const target = dependency === e ? from : release === e ? to : null;
          if (!target) return [];
          const label = `Visit ${target.viewer.model.name}`;
          const link = button(label, label, () => { close(); visit(target.slot, dependency === e ? release : dependency); });
          link.className = "ccity-session";
          return [link];
        });
      },
    }, frame, origin);
  }
  show(startOnMap);
  return {
    get viewer() { return viewers[current]; },
    destroy() {
      request++;
      for (const off of unsubscribe) off();
      viewers[current].setIslands(null);
      for (const viewer of viewers.slice(1)) viewer?.destroy();
    },
  };
}

export { createIslands, expandSlots, islandLayout, shippingLanes, sailingPosition, renderBudget };
