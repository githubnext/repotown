import { fail } from "../util.js";
import { commitAndPush } from "./git.js";
import { draw, fields } from "./manifest.js";
import { availableActor, participate } from "./organization.js";
import { practice } from "./knowledge.js";
import { known, MAX_DEFECTS, produce } from "./quality.js";
import { assignFindings, waitFor, workOnFinding } from "./repairs.js";
import { HOUR, WEEK } from "./settings.js";

const enabled = ctx => ctx.config.organization?.lifecycle && ctx.config.community && !ctx.history;
const available = (ctx, t) => ctx.org.actors.get(t.author)?.origin === "outside" && availableActor(ctx, t.author);
const owns = (t, e) => e?.kind === t.kind && e.state === "open" && (t.kind === "issue" || e.work?.authorId === t.author);
const sameHead = (t, p) => t.followUp?.episode === p.episode && t.followUp.revision === p.revision;

export function validateOutsideReplies(ctx) {
  const due = n => Number.isSafeInteger(n) && n >= ctx.now;
  const authors = new Map();
  for (const t of ctx.community.tracked) {
    if (enabled(ctx) && t.kind === "pull" && ctx.org.actors.get(t.author)?.origin === "outside") authors.set(t.id, t.author);
    if (t.questionAt === undefined && t.followUp === undefined) continue;
    if (!enabled(ctx) || ctx.org.actors.get(t.author)?.origin !== "outside" ||
        t.questionAt !== undefined && (!due(t.questionAt) || t.questionAt > ctx.now + HOUR))
      fail("Invalid saved outside reply");
    if (t.followUp === undefined) continue;
    const f = t.followUp;
    fields(f, ["episode", "revision", "replyAt", "started", "pushAt"], "saved outside follow-up");
    if (t.kind !== "pull" || !Number.isSafeInteger(f.episode) || f.episode < 1 ||
        !Number.isSafeInteger(f.revision) || f.revision < 0 ||
        f.replyAt !== undefined && (!due(f.replyAt) || f.replyAt > ctx.now + HOUR || f.started !== undefined) ||
        (f.started !== undefined || f.pushAt !== undefined) && (!Number.isSafeInteger(f.started) ||
          f.started < t.opened || f.started > ctx.now || !due(f.pushAt) || f.pushAt <= f.started ||
          f.pushAt - f.started > MAX_DEFECTS * WEEK))
      fail("Invalid saved outside follow-up");
  }
  // A player's review can trigger a real PR run without handing future reviews to the board.
  return (p, e) => p.revision > 0 && !!p.author && authors.get(p.id) === p.author && e.work?.authorId === p.author;
}

function replyAt(ctx, t, ...reason) {
  const key = [ctx.seed, ctx.model.name, "outside-reply", t.author, t.id, ...reason];
  if (draw(100, ...key) < ctx.config.organization.replyPercent) return ctx.now + (5 + draw(56, ...key, "delay")) * 60;
}

export function outsideQuestion(ctx, target, by) {
  if (!enabled(ctx)) return;
  const t = ctx.community.tracked.find(row => row.id === target);
  if (!t || t.author === by || t.questionAt !== undefined || !owns(t, ctx.model.byId.get(target)) || !available(ctx, t)) return;
  const at = replyAt(ctx, t, "question", ctx.now);
  if (at === undefined) return;
  t.questionAt = at;
  ctx.dirty = true;
}

// A failed run on its own (for example a flake) is not a request to rewrite code.
function feedback(p, e) {
  if (e.review === "changes" && (!p.managed || p.reviewers.length)) return "review";
  if (e.checks === "failure" && known(p).some(b => b.blocking && b.found === "test" && !b.attempts)) return "test";
}

export function outsideWake(ctx) {
  if (!enabled(ctx)) return Infinity;
  let wake = Infinity;
  for (const t of ctx.community.tracked) {
    wake = Math.min(wake, t.questionAt ?? Infinity, t.followUp?.replyAt ?? Infinity, t.followUp?.pushAt ?? Infinity);
    if (t.kind !== "pull") continue;
    const p = ctx.items.get(t.id), e = ctx.model.byId.get(t.id);
    // A review or CI run may have finished later in the same board step.
    if (p && !sameHead(t, p) && owns(t, e) && feedback(p, e) && available(ctx, t)) return ctx.now + 1;
  }
  return wake;
}

function submit(ctx, p, t, seconds, publishRepair) {
  const job = { owner: t.author, target: t.id, head: p.head, key: [ctx.seed, t.author, p.key, p.head],
    assisted: false, policy: "batched", files: p.files };
  const r = p.repair;
  waitFor(p, Math.max(r.since ?? 0, ctx.now - seconds), null);
  assignFindings(job, p);
  workOnFinding(job, p, seconds * 100);
  r.humanSeconds += seconds;
  r.activeMinutes = (r.humanSeconds + r.agentSeconds) / 60;
  job.changedLines = job.findingIndexes.reduce((n, i) => n + p.bugs[i].components.length, 0) || p.files.length;
  commitAndPush(ctx, job);
  participate(ctx, t.author, "repair", seconds);
  practice(ctx, t.author, p, 1, "outside", `outside-repair:${p.id}:${t.author}:r${p.revision ?? 0}:${ctx.now}`);
  publishRepair(p, job);
}

export function stepOutsideReplies(ctx, host, publishRepair, record) {
  if (!enabled(ctx)) return;
  for (const t of ctx.community.tracked) {
    const p = ctx.items.get(t.id), e = ctx.model.byId.get(t.id);
    if (!p || !owns(t, e) || !available(ctx, t)) {
      delete t.questionAt;
      delete t.followUp;
      continue;
    }
    const reply = (reason, text) => {
      if (!host.comment(t.id, text, t.author)) return false;
      participate(ctx, t.author, "comment");
      record("outside-reply", { owner: t.author, target: t.id, reason });
      return true;
    };
    if (t.questionAt <= ctx.now) {
      delete t.questionAt;
      reply("question", t.kind === "issue" ? `I reported this in ${p.domain}. ${ctx.linked.has(t.id) ?
        "There’s a linked pull request now." : "I’m still waiting for a fix."}` :
        `My change touches ${p.domain}. ${e.checks ? `The current check status is ${e.checks}.` : "I don’t have check results yet."}`);
    }
    if (t.kind !== "pull") continue;
    const reason = feedback(p, e);
    if (!reason) { delete t.followUp; continue; }
    if (!sameHead(t, p)) {
      const { episode, revision } = p;
      t.followUp = { episode, revision, replyAt: replyAt(ctx, t, episode, revision) };
      if (p.repair && ![...ctx.jobs.values()].some(j => j.target === t.id)) waitFor(p, ctx.now, "repair");
    }
    const f = t.followUp;
    if (!(f.replyAt <= ctx.now || f.pushAt <= ctx.now)) continue;
    // A local draft does not reserve the PR. A resident claim or a changed head takes precedence.
    if (p.ci || p.readyRun || p.extra || p.specification || ctx.editing(t.id) ||
        [...ctx.jobs.values()].some(j => j.target === t.id)) {
      t.followUp = { episode: p.episode, revision: p.revision };
      continue;
    }
    const units = known(p).reduce((n, b) => n + b.units, 0);
    const seconds = units ? Math.ceil(units / 100) : 15 * 60;
    if (f.replyAt !== undefined) {
      delete f.replyAt;
      if (!reply(reason, reason === "review" ? "Thanks for the review. I’ll work on the changes you requested." :
        "I saw the failing tests. I’ll work on the reported findings.")) continue;
      if (!p.repair) produce(ctx, p, e);
      waitFor(p, ctx.now, "repair");
      f.started = ctx.now;
      f.pushAt = ctx.now + seconds;
    } else {
      delete t.followUp;
      if (ctx.now - f.started === seconds) submit(ctx, p, t, seconds, publishRepair);
    }
  }
}
