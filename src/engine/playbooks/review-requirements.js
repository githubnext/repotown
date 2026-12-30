export const routeMinimum = route => Number(route === "human" || route === "mixed");
export const humanGoal = (required, route) => Math.max(required, routeMinimum(route));

// Votes and reviewers belong to the current head; push paths clear them on revision.
export function reviewRequirements(p) {
  const required = p.humanGoal ?? p.required, approvals = p.votes.length;
  return { required, approvals, outstanding: Math.max(0, required - approvals),
    needed: approvals < required, met: approvals >= required };
}

export const isContributor = (p, id) => p.contributors.includes(id);

export function reviewerExclusion(p, id) {
  if (isContributor(p, id)) return "Contributor cannot review";
  if (p.reviewers.includes(id)) return "Already reviewed this head";
  return null;
}
