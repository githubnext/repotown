// Names an object rule's keys so a validation error says how to repair the value.
export function expectedKeys(rule) {
  const required = rule.required ?? [];
  const optional = Object.entries(rule.properties ?? {}).filter(([key, value]) => value !== false && !required.includes(key)).map(([key]) => key);
  if (!required.length && !optional.length) return "";
  const parts = [required.length && `required: ${required.join(", ")}`, optional.length && `optional: ${optional.join(", ")}`].filter(Boolean);
  return ` (${parts.join("; ")})`;
}
