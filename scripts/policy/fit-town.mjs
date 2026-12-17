import RepoTown from "../../src/engine/index.js";
import { loadOf } from "../../src/engine/picker.js";
import { collectionFor } from "./history.mjs";

// Read the same starting board as the game, without advancing it or resuming jobs.
export async function fitTown(input) {
  let world;
  if (input?.world) {
    const { randomWorld, enableStarters } = await import("../../public/random-world.js");
    const home = randomWorld(input.world);
    world = RepoTown.createWorld(home.data, home.game);
    enableStarters(world, "profile" in home.config ? home.config.profile : undefined);
  } else {
    if (input === "creative") {
      const { default: demo } = await import("../../public/examples/index.js");
      const { agents, sessions } = RepoTown.defineGame(demo.game).features;
      input = { game: demo.game, ...demo.creativeTown(agents && sessions) };
    }
    const saved = loadOf(input);
    if (!input?.data || (input.format && !saved)) throw new Error("Expected a town config, saved city or world recipe");
    const entries = saved ? saved.playbooks?.books ?? [] : input.playbooks ?? [];
    if (!Array.isArray(entries)) throw new Error("Expected a town playbooks array");
    world = RepoTown.createWorld(input.data, saved ? { simulation: saved.playbooks?.config } : input.game);
    if (!world.playbooks) throw new Error("Expected a simulated town with an NPC board");
    const seen = new Set();
    for (const { manifest, developers, enabled } of entries) {
      if (saved && typeof enabled !== "boolean") throw new Error("Invalid saved playbook status");
      if (enabled === false) continue;
      const book = typeof manifest === "string" ? RepoTown.playbooks.find(b => b.id === manifest) : manifest;
      if (!book) throw new Error(`Unknown town playbook: ${manifest}`);
      if (seen.has(book.id)) throw new Error(`Duplicate town playbook: ${book.id}`);
      seen.add(book.id);
      world.playbooks.enable(book, developers);
    }
  }
  const board = world.playbooks;
  const entries = board.entries().filter(b => b.enabled && b.developers.length);
  const npcs = board.roster().map(id => ({
    id, playbooks: entries.flatMap(({ manifest, developers }) => {
      const binding = developers.find(d => d.id === id);
      return binding ? [{ ...binding, id: manifest.id }] : [];
    }),
  }));
  const books = entries.map(b => b.manifest);
  const events = books.flatMap(b => b.contributes.filter(c => c.rule).map(({ rule }) =>
    `${collectionFor(rule.action.id)}[].${rule.fit.events}`));
  const listing = { name: world.model.name, npcs, events };
  return { books, listing, town: { ...listing, developers: board.settings.developers } };
}
