import { Code, CityError } from "../net/rpc.js";
import { defineCardGame } from "./game.js";

const SERVICE = "/cracktro.city.v1.CardGame";

// Connections are assigned seats by the hosting application, never by an RPC request.
export function createCardGameService() {
  const games = new Map(), watchers = new Set();
  function get(id) {
    if (typeof id !== "string" || !games.has(id)) throw new CityError(Code.NOT_FOUND, "Card game not found.");
    return games.get(id);
  }
  function broadcast(id) {
    for (const watcher of [...watchers]) {
      if (watcher.game !== id) continue;
      try { watcher.update(); }
      catch (error) {
        watchers.delete(watcher);
        console.error("Card-game stream failed:", error.message);
      }
    }
  }
  function bind(resolveSeat) {
    function access(request) {
      const { game, policies, acts } = get(request.game);
      const seat = resolveSeat(request.game);
      if (seat !== null && seat !== 0 && seat !== 1) throw new CityError(Code.PERMISSION_DENIED, "No card-game access.");
      return { game, policies, acts, seat };
    }
    return {
      [`${SERVICE}/Snapshot`]: { handler(request) {
        const { game, seat } = access(request);
        return game.project(seat);
      } },
      [`${SERVICE}/Legal`]: { handler(request) {
        const { game, seat } = access(request);
        return { actions: seat === null ? [] : game.legal(seat) };
      } },
      [`${SERVICE}/History`]: { handler(request) {
        const { game, seat } = access(request);
        return { entries: game.history(seat) };
      } },
      [`${SERVICE}/Explain`]: { handler(request) {
        const { game, seat } = access(request);
        if (seat === null) throw new CityError(Code.PERMISSION_DENIED, "Spectators cannot inspect card-game commands.");
        if (typeof request.command?.id === "string" && request.command.id.startsWith("@npc:"))
          throw new CityError(Code.INVALID_ARGUMENT, "Reserved card-game command ID.");
        return game.explain(seat, request.command);
      } },
      [`${SERVICE}/Decide`]: { handler(request) {
        const { game, policies, seat } = access(request);
        if (seat === null || !policies[seat]) throw new CityError(Code.PERMISSION_DENIED, "No card-game policy for this seat.");
        const snapshot = game.project(seat);
        if (snapshot.status !== "playing" || snapshot.active !== seat)
          throw new CityError(Code.FAILED_PRECONDITION, "The policy seat is not active.");
        const policy = policies[seat], state = policy.state();
        try { return { ...policy.decide(game, seat), revision: snapshot.revision }; }
        finally { policy.restore(state); }
      } },
      [`${SERVICE}/Command`]: { handler(request) {
        const { game, seat } = access(request);
        if (seat === null) throw new CityError(Code.PERMISSION_DENIED, "Spectators cannot submit card-game commands.");
        if (typeof request.command?.id === "string" && request.command.id.startsWith("@npc:"))
          throw new CityError(Code.INVALID_ARGUMENT, "Reserved card-game command ID.");
        const before = game.project(seat).revision;
        const result = game.submit(seat, request.command);
        if (game.project(seat).revision !== before) broadcast(request.game);
        return result;
      } },
      [`${SERVICE}/Act`]: { handler(request) {
        const { game, policies, acts, seat } = access(request);
        if (seat === null) throw new CityError(Code.PERMISSION_DENIED, "Spectators cannot advance card-game policies.");
        if (typeof request.id !== "string" || !request.id || request.id.length > 80 ||
            !Number.isSafeInteger(request.revision) || request.revision < 0)
          throw new CityError(Code.INVALID_ARGUMENT, "A policy action requires an ID and expected revision.");
        const key = JSON.stringify([seat, request.id]), previous = acts.get(key);
        if (previous) {
          if (previous.expected !== request.revision) throw new CityError(Code.ABORTED, "Conflicting policy action ID.");
          return structuredClone(previous.result);
        }
        if (acts.size >= 10000) throw new CityError(Code.UNAVAILABLE, "Card-game policy action budget exceeded.");
        const snapshot = game.project(seat), revision = snapshot.revision;
        if (request.revision !== revision) throw new CityError(Code.ABORTED, "Stale card-game revision.");
        if (snapshot.status !== "playing") throw new CityError(Code.FAILED_PRECONDITION, "The game is not active.");
        const active = snapshot.active, policy = policies[active];
        if (!policy) return { acted: false, waiting: true, revision };
        const randomState = policy.state();
        let decision;
        try {
          decision = policy.decide(game, active);
          if (decision.action) game.submit(active, { id: `@npc:${seat}:${request.id}`, revision, ...decision.action });
        } catch (error) {
          policy.restore(randomState);
          throw error;
        }
        const result = active === seat ? { ...decision, acted: !!decision.action, revision: revision + Number(!!decision.action) } :
          { acted: !!decision.action, revision: revision + Number(!!decision.action) };
        if (decision.action) broadcast(request.game);
        acts.set(key, { expected: revision, result });
        return structuredClone(result);
      } },
      [`${SERVICE}/Watch`]: { stream: true, handler(request, ctx) {
        const { game, seat } = access(request);
        if (watchers.size >= 128) throw new CityError(Code.UNAVAILABLE, "Too many card-game watchers.");
        let outstanding = 0, pending = false, previous = null;
        const watcher = { game: request.game, update() {
          if (outstanding >= 4) { pending = true; return; }
          pending = false;
          const current = game.project(seat);
          let delta;
          if (!previous) delta = { full: true, revision: current.revision, state: current };
          else {
            const changes = {};
            for (const [key, value] of Object.entries(current))
              if (JSON.stringify(value) !== JSON.stringify(previous[key])) changes[key] = value;
            delta = { full: false, revision: current.revision, baseRevision: previous.revision, changes };
          }
          if (ctx.stream.send(delta)) { outstanding++; previous = current; }
          else watchers.delete(watcher);
        } };
        watchers.add(watcher);
        ctx.onCancel(() => watchers.delete(watcher));
        ctx.stream.onAck = n => {
          outstanding = Math.max(0, outstanding - n);
          if (pending) watcher.update();
        };
        watcher.update();
      } },
    };
  }
  return {
    add(id, definition, seed, controllers = [null, null], town = null, options = {}) {
      if (typeof id !== "string" || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(id) || games.has(id) || games.size >= 32)
        throw new TypeError("Invalid or duplicate card-game ID.");
      if (!Array.isArray(controllers) || controllers.length !== 2) throw new TypeError("Expected two card-game controllers.");
      const compiled = defineCardGame(definition);
      const policies = controllers.map((controller, seat) => controller === null ? null : compiled.policy(controller, `${seed}:policy:${seat}`));
      const game = compiled.create(seed, { ...options, town });
      games.set(id, { game, policies, acts: new Map(), seed, controllers: structuredClone(controllers) });
      return game;
    },
    checkpoint(id) {
      const { game, policies, acts, seed, controllers } = get(id);
      return structuredClone({ version: 1, game: game.checkpoint(), seed, controllers,
        policyStates: policies.map(policy => policy?.state() ?? null), acts: [...acts] });
    },
    restore(id, checkpoint, town = null) {
      if (typeof id !== "string" || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(id) || games.has(id) || games.size >= 32)
        throw new TypeError("Invalid or duplicate card-game ID.");
      const saved = structuredClone(checkpoint);
      if (!saved || typeof saved !== "object" || Array.isArray(saved) || saved.version !== 1 ||
          Object.keys(saved).some(key => !["version", "game", "seed", "controllers", "policyStates", "acts"].includes(key)) ||
          !Array.isArray(saved.controllers) || saved.controllers.length !== 2 ||
          !Array.isArray(saved.policyStates) || saved.policyStates.length !== 2 ||
          !Array.isArray(saved.acts) || saved.acts.length > 10000)
        throw new TypeError("Invalid card-game service checkpoint.");
      const compiled = defineCardGame(saved.game?.definition);
      const policies = saved.controllers.map((controller, seat) => controller === null ? null :
        compiled.policy(controller, `${saved.seed}:policy:${seat}`));
      for (let seat = 0; seat < 2; seat++) {
        if (policies[seat]) policies[seat].restore(saved.policyStates[seat]);
        else if (saved.policyStates[seat] !== null) throw new TypeError("Invalid card-game policy checkpoint.");
      }
      const acts = new Map();
      for (const pair of saved.acts) {
        if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== "string" || acts.has(pair[0]) ||
            !pair[1] || !Number.isSafeInteger(pair[1].expected) || pair[1].expected < 0 ||
            !pair[1].result || typeof pair[1].result !== "object")
          throw new TypeError("Invalid card-game policy receipt.");
        acts.set(pair[0], pair[1]);
      }
      const game = compiled.create(saved.seed, { town, maxActions: saved.game.actionLimit,
        maxTurns: saved.game.turnLimit ?? undefined, checkpoint: saved.game });
      games.set(id, { game, policies, acts, seed: saved.seed, controllers: saved.controllers });
      return game;
    },
    bind,
  };
}

export { SERVICE as CARD_GAME_SERVICE };
