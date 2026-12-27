// Project only fields visible in the existing issue-intelligence path.
export function issueDecisionEvidence(entity) {
  if (entity?.kind !== "issue" || entity.state !== "open" || entity.repo) return null;
  const text = { title: entity.label.slice(0, 160), labels: entity.labels.slice(), body: entity.body.slice(0, 400) };
  return { text, key: JSON.stringify(text) };
}

// Only public, current entity fields enter this projection. File contents are
// compared locally and never sent to an assessment provider.
export function decisionEntityEvidence(entity, model) {
  if (entity?.kind === "issue") return issueDecisionEvidence(entity);
  if (entity?.kind !== "pull" || !["open", "draft"].includes(entity.state) || entity.repo || model?.host) return null;
  const text = { title: entity.label.slice(0, 160), body: entity.body.slice(0, 400) };
  const issue = model?.byId.get(entity.closes);
  if (issue?.kind === "issue" && !issue.repo) {
    text.issueTitle = issue.label.slice(0, 160);
    text.issueBody = issue.body.slice(0, 400);
  }
  if (Array.isArray(entity.files) && Array.isArray(model?.branch?.files)) {
    const base = new Map(model.branch.files.map(file => [file.path, file.content]));
    const changed = [];
    for (const file of entity.files) {
      if (base.get(file.path) !== file.content) changed.push(file.path);
      base.delete(file.path);
    }
    changed.push(...base.keys());
    text.changedFiles = [...new Set(changed)].sort().slice(0, 100);
  }
  return { text, key: JSON.stringify(text) };
}

export function projectDecisionEvidence(definition, entity, model) {
  if (definition.visibility !== "public") return null;
  const observation = decisionEntityEvidence(entity, model);
  if (!observation || entity.kind !== definition.entity) return null;
  const text = Object.fromEntries(definition.evidence.filter(field => Object.hasOwn(observation.text, field))
    .map(field => [field, observation.text[field]]));
  return { text, key: JSON.stringify(text) };
}

/**
 * Fingerprints are not anonymization: short or predictable evidence may be guessed.
 * @param {string} normalizedEvidence
 */
export async function evidenceFingerprint(normalizedEvidence) {
  const bytes = new TextEncoder().encode(normalizedEvidence);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
