import { oneOf } from "../util.js";
import { destination } from "./planning.js";
import { HOUR } from "./calendar.js";
import { agentJob, coding } from "./coding.js";
import { PM_ACTIONS } from "./manifest.js";
import { childOf } from "./objective.js";

const legacy = Object.freeze({ version: 1, mode: "legacy" });
const transit = (ctx, job) => job.action === "review" && ctx.reviewStudy?.transit;
const routedMode = mode => mode !== "remote" && mode !== "coordination";

// An agent question is a nested DeveloperTask. A return trip pauses either task.
export const humanPhase = job => job.returning ? "traveling" : job.response?.phase ?? job.phase;
export const travelLeft = job => job?.returning || (job && humanPhase(job) === "traveling" ? job.left : 0);
export const coordinationLeft = job => job.waitingLeft || job.coordinationLeft || 0;

/** Resolve one action without changing the configured policy or exposing a study treatment. */
export function transitionPolicy(ctx, job) {
  const treatment = transit(ctx, job);
  if (treatment === "coordination") return { version: 1, mode: "coordination", minutes: { handoff: 15 } };
  if (treatment) return { version: 1, mode: treatment === "zero" ? "instant" : treatment };
  const policy = ctx.config.workTransition ?? legacy;
  if (policy.mode !== "hybrid") return policy;
  return { ...policy, mode: policy.physicalActions?.includes(job.action) ? "physical" : "coordination" };
}

export function requiresRoute(ctx, job) {
  return routedMode(transitionPolicy(ctx, job).mode);
}

/** Identify the work, not the actor's current lot or the destination of a walk. */
export function workIdentity(ctx, { action, target }) {
  const item = ctx.items?.get(target), entity = ctx.model?.byId?.get(target);
  const home = ctx.model?.repositoryId || ctx.model?.name;
  const repo = item?.repo || entity?.repo;
  const repository = item?.repositoryId || (repo && repo !== ctx.model?.name ? repo : home);
  const teamOf = id => id && ctx.config.developers?.[id]?.team;
  const team = item?.team || teamOf(item?.author) || teamOf(item?.sponsor) || null;
  return { repository, team, action, target };
}

const causes = ["assignment", "response", "return", "brief", "verify", "incident"];

function workFunction(action) {
  if (PM_ACTIONS.includes(action) || action === "chat") return "planning";
  if (action === "review" || action === "reviewSpec") return "review";
  if (["investigate", "writeTests", "checkBehavior", "explore", "stabilizeTests"].includes(action)) return "quality";
  return "development";
}

/** Quote a single departure. No route lookup, calendar advancement, accounting or random draws. */
export function workTransition(ctx, job, previous, cause, routeSeconds) {
  oneOf(cause, causes, "work transition cause");
  const { mode, minutes } = transitionPolicy(ctx, job);
  const current = workIdentity(ctx, job);
  const crossRepository = !!(previous?.repository && current.repository && previous.repository !== current.repository);
  const crossTeam = !!(previous?.team && current.team && previous.team !== current.team);
  const crossFunctional = !!previous && workFunction(previous.action) !== workFunction(current.action);
  const routed = cause !== "incident" && cause !== "brief" && cause !== "verify" && routedMode(mode);
  const eligible = !routed || Number.isSafeInteger(routeSeconds) && routeSeconds >= 0;
  const physicalSeconds = eligible && routed && mode !== "instant" ? routeSeconds : 0;
  const assignment = cause === "assignment", returning = cause === "return";
  const review = job.action === "review", agent = agentJob(job), treatment = transit(ctx, job);
  const charges = {};
  let coordinationSeconds = 0;
  // Do not buy a second copy of task flow, setup, senior transfer or recovery.
  function charge(key, applies) {
    if (!applies || !minutes[key]) return;
    charges[key] = minutes[key] * 60;
    coordinationSeconds += charges[key];
  }
  if (eligible && minutes) {
    if (cause === "incident") charge("incidentEscalation", true);
    else if (returning) charge("interruptionReturn", true);
    else {
      const objective = job.objectiveId || (job.action === "code" || job.action === "delegate") && childOf(ctx, job.target);
      charge("handoff", !objective && (!treatment || assignment));
      charge("crossRepository", crossRepository);
      charge("crossTeam", crossTeam);
      charge("crossFunctional", crossFunctional);
      charge("contextAcquisition", assignment && !review && !coding(job.action) && !agent &&
        (crossRepository || previous?.target !== current.target));
      charge("reviewPreparation", assignment && review && !ctx.config.setupMinutes && !ctx.reviewStudy?.noPreparation);
      charge("escalation", assignment && job.action === "repair" && job.escalate && !ctx.config.repair?.transferMinutes);
      charge("authorization", crossRepository || assignment && ["assign", "ready", "commitPush"].includes(job.action));
      charge("agentSync", agent && !assignment);
    }
  }
  const waitingSeconds = eligible && !returning && cause !== "incident" ? (minutes?.waiting ?? 0) * 60 : 0;
  const scientificSeconds = physicalSeconds + coordinationSeconds + waitingSeconds;
  const exposure = treatment && eligible &&
    (mode === "instant" ? routeSeconds > 0 : assignment) ? "transit" : null;
  return {
    mode, eligible, reason: eligible ? null : "route unavailable", cause, exposure,
    owner: job.owner, destination: destination(job), crossRepository, crossTeam, crossFunctional, charges,
    resource: physicalSeconds || coordinationSeconds ? "human" : waitingSeconds ? "waiting" : "none",
    physicalSeconds, coordinationSeconds, waitingSeconds, scientificSeconds,
  };
}

/** Forecast without observing routes or leaking execution-only reviewer treatments into selection. */
export function quoteTransitionMinutes(ctx, job, cause) {
  const route = cause === "brief" || cause === "verify" ? 0 : HOUR;
  if (!ctx.config.workTransition) return route / 60;
  const { config, model, items, objective } = ctx;
  const previous = ctx.previousWork?.get(job.owner);
  return workTransition({ config, model, items, objective }, job, previous, cause, route).scientificSeconds / 60;
}
