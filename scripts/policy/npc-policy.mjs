import { rank } from "../../src/engine/playbooks/decision.js";
import { bound, infer, quantize } from "../../src/engine/playbooks/inference.js";
import { predict } from "./metrics.mjs";
import { train } from "./train.mjs";

// The board presents actionable offers in utility order. Represent each playbook
// once, by its best offer, so a longer queue doesn't give it more votes.
function playbookChoice(d) {
  const books = new Map(), offers = [];
  const indices = d.offers.map(offer => {
    const book = offer.rule.split("/")[0];
    if (!books.has(book)) {
      books.set(book, offers.length);
      offers.push(offer);
    }
    return books.get(book);
  });
  return { offers, indices };
}

export function trainNpcSelectors(rows, ids, seed, groups = ids.map((_, i) => i)) {
  const pooled = new Map(groups.map(group => [group, []]));
  for (const d of rows) {
    const { offers, indices } = playbookChoice(d);
    if (offers.length > 1) pooled.get(groups[d.slot]).push({ ...d, offers, selected: indices[d.selected] });
  }
  function fit(choices, key) {
    if (!choices.length) return { examples: 0, model: null, alerts: ["no-playbook-choice"] };
    const { model, alerts } = train(choices, null, {}, `${seed}-selector-${key}`);
    return { examples: choices.length, model, alerts };
  }
  const models = new Map([...pooled].map(([group, choices]) => [group, fit(choices, group)]));
  return {
    npcSelectors: ids.map((id, slot) => ({ id, ...models.get(groups[slot]) })),
    townSelector: fit([...pooled.values()].flat(), "town"),
  };
}

export function predictNpc(selectors, d, authority = 1, townSelector = null, shared = null) {
  const selector = selectors[d.slot];
  if (!selector) throw new Error(`No NPC selector for slot ${d.slot}`);
  if (!Number.isFinite(authority) || authority < 0 || authority > 1) throw new RangeError("Invalid residual authority");
  const { offers, indices } = playbookChoice(d);
  const models = [townSelector, selector.model].filter(Boolean);
  if (!models.length || offers.length === 1) return predict(shared ?? "utility", d, authority);
  // Only the shared offer model can change target order within a book.
  // Average all active residuals before quantizing, with utility counted once.
  const scale = authority / (models.length + Number(!!shared));
  const limit = models.reduce((sum, model) => sum + bound(model), shared ? bound(shared) : 0) * scale;
  const adjustments = offers.map(({ features }) => models.reduce((sum, model) => sum + infer(model, features), 0));
  const applied = indices.map((i, j) =>
    quantize((adjustments[i] + (shared ? infer(shared, d.offers[j].features) : 0)) * scale, limit));
  const ranking = rank(d.offers, applied);
  return { applied, ranking, selected: ranking[0] };
}
