import { REVIEW_EFFORT } from "./ai-trust.js";
import { reviewEffort } from "./architecture.js";
import { expected, minutes, sample } from "./manifest.js";
import { sizeOf } from "./settings.js";

// Only the historical policy distinguishes submission origin. Risk uses
// reported conflicts, not the private duration draw or latent defect state.
function override(policy, verificationMinutes, { identity, priority, conflicts, revision }) {
  if (policy === "verification" || policy === "legacy") return identity?.engine ? verificationMinutes : null;
  if (policy === "fixed") return verificationMinutes;
  if (policy === "risk-based")
    return verificationMinutes * (priority === "security" || conflicts > 0 || revision > 0 ? 2 : 1);
  return null;
}

function quotation({ policy, size, overrideMinutes }, baseMinutes, architectureMinutes) {
  return { policy, baseMinutes, size, architectureMinutes, overrideMinutes,
    minutes: (overrideMinutes ?? baseMinutes) * size + architectureMinutes };
}

export function quoteReview(ctx, item, entity, model, architecture) {
  const trust = ctx.config.aiTrust;
  const policy = trust ? trust.reviewEffort ?? REVIEW_EFFORT.default : "baseline";
  const size = sizeOf(item.revision > 0 && item.lastSize != null ? { size: item.lastSize } : entity);
  const overrideMinutes = override(policy, trust?.verificationMinutes, item);
  // Pull numbers and commit IDs can depend on submission order across arms.
  const matchedKey = policy === "matched" ?
    ["matched-review-v1", ctx.seed, entity.repo || ctx.model.name, entity.closes ?? entity.id, item.episode, item.revision] : null;
  const terms = { policy, size, overrideMinutes, matchedKey };
  const estimate = quotation(terms, expected(minutes(model, "work")) / 100, architecture ? reviewEffort(item) : 0);
  return { ...terms, expectedMinutes100: Math.round(estimate.minutes * 100) };
}

// Keep the offer's price terms, but sample only on assignment and use the
// current architecture plan. Delay, setup and conflicts have separate clocks.
export function assignReview(offer, item) {
  const key = offer.reviewQuote.matchedKey ?? [...offer.key, offer.rule, "work"];
  return quotation(offer.reviewQuote, sample(minutes(offer.model, "work"), ...key), reviewEffort(item));
}
