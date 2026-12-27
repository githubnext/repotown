import { DAY, settings } from "./playbooks/settings.js";
import { DOMAINS } from "./playbooks/manifest.js";
import { accessible, remember, studyPath } from "./playbooks/knowledge.js";
import { connect } from "./playbooks/relationships.js";
import { evidence, standingScore } from "./playbooks/reputation.js";
import { levelAt } from "./playbooks/flow.js";

const domain = w => DOMAINS.includes(w.skill) ? w.skill : w.incident ? "ops" : "api";
const path = (repo, w) => JSON.stringify([repo, domain(w), w.component ?? "root"]);
const documentPath = (repo, w, channel) => JSON.stringify([repo, domain(w), JSON.stringify([channel, w.component ?? "root"])]);
const automated = a => a.kind === "app" || a.kind === "agent";

// Keep the town's decaying relationship and reputation models. The actor on
// each board is a local record, never an additional source of labor.
export function portfolioCommunity(config, saved) {
  const policy = settings({ organization: config.community ?? {} });
  const boards = new Map();
  for (const row of saved ?? []) {
    boards.set(row.id, { actors: new Map(row.actors), components: new Map(row.components), projects: [] });
  }
  function board(repo, time) {
    if (!boards.has(repo)) boards.set(repo, { actors: new Map(), components: new Map(), projects: [] });
    return { org: boards.get(repo), config: policy, now: Math.floor(time * DAY / (config.day ?? 8)) };
  }
  function resident(ctx, actor) {
    const { actors } = ctx.org;
    if (!actors.has(actor.id)) actors.set(actor.id, { id: actor.id, origin: automated(actor) ? "agent" : "resident",
      skills: [], edges: [], evidence: [], learning: 1, access: "write" });
    return actors.get(actor.id);
  }
  function admitted(channel, actor, repo, index) {
    if (!channel.repositories.includes(repo) || index.access.role(actor.id, repo) === "none") return false;
    if (automated(actor)) return channel.agents?.includes(actor.id) === true;
    return channel.members?.includes(actor.id) || channel.teams?.some(id => index.access.members(id).includes(actor.id));
  }
  function practice(index, time, w, actor, row, emit) {
    const ctx = board(w.repo, time), a = resident(ctx, actor);
    let exposure = .5;
    if (w.read) {
      const channel = index.channels.get(w.read.channel);
      if (admitted(channel, actor, w.repo, index) && admitted(channel, actor, w.read.repo, index)) {
        const source = board(w.read.repo, time);
        const component = source.org.components.get(documentPath(w.read.repo, w, channel.id));
        if (component) {
          const reader = { ...source, org: { ...source.org, actors: new Map([[actor.id, {
            ...a, access: index.access.canWrite(actor.id, w.read.repo) ? "write" : "read",
          }]]) } };
          const gain = accessible(reader, actor.id, component);
          if (gain) {
            exposure += gain;
            emit("read", w, { actor: actor.id, from: w.read.repo, channel: channel.id, gain });
          }
        }
      }
    }
    studyPath(ctx, a, path(w.repo, w), exposure);
    row.knowledge = levelAt(row.knowledge, exposure * policy.organization.learningPercent / 100);
  }
  function settle(index, time, w, state, success, emit) {
    const ctx = board(w.repo, time), writer = index.actors.get(w.actor);
    resident(ctx, writer);
    evidence(ctx, writer.id, "delivery", domain(w), success);
    if (policy.organization.lifecycle && !automated(writer)) {
      const delay = Math.min(1, (time - (w.at ?? 0)) / (7 * (config.day ?? 8)));
      state.motivation = Math.max(0, Math.min(1, state.motivation + (success ? .12 : -.1) - delay * .15));
    }
    if (!success) return;
    for (const id of w.approvals) {
      resident(ctx, index.actors.get(id));
      evidence(ctx, id, "review", domain(w), true);
      connect(ctx, writer.id, id, domain(w), "accepted");
      connect(ctx, id, writer.id, domain(w), w.mentoring ? "mentor" : "assist");
    }
    if (w.publish && policy.organization.memory) {
      const channel = index.channels.get(w.publish);
      if (!admitted(channel, writer, w.repo, index)) return;
      const key = documentPath(w.repo, w, channel.id);
      remember(ctx, key, "documentation", writer.id, 1);
      ctx.org.components.get(key).sources.at(-1).channel = channel.id;
      emit("publish", w, { actor: writer.id, channel: channel.id });
    }
  }
  return {
    practice, settle,
    contact(index, time, w, from, to, event) {
      const ctx = board(w.repo, time);
      for (const id of [from, to]) resident(ctx, index.actors.get(id));
      connect(ctx, from, to, domain(w), event);
      connect(ctx, to, from, domain(w), event);
    },
    reputation: (time, id, w) => standingScore(board(w.repo, time), id, domain(w), "delivery", .25),
    snapshot: () => [...boards].map(([id, b]) => ({ id, actors: [...b.actors], components: [...b.components] })),
  };
}
