import { fail, random } from "./util.js";

// Keep every combination suitable for classrooms and workplaces. Never copy seed text into a name.
const adjectives = ["bright", "calm", "clear", "gentle", "golden", "green", "quiet", "sunny"];
const places = ["brook", "garden", "grove", "harbor", "hill", "lake", "meadow", "valley"];
const areas = ["search", "billing", "reports", "profiles", "notifications"];
const demoIssues = [
  "Improve sign-in tests", "Check dark mode contrast", "Update installation steps", "Check the build cache",
  "Handle empty settings", "Add an export option", "Speed up startup", "Correct spelling in the guide",
  "Retry network requests", "Update build tools", "Clarify error messages", "Check time zones",
  "Add image descriptions", "Review style warnings", "Reduce memory use", "Support more devices",
];
const topics = new Map([
  ["ui", "interface"], ["api", "service"], ["db", "database"], ["ops", "monitoring"],
  ["ci", "build"], ["test", "test suite"], ["a11y", "accessibility"], ["release", "release process"],
]);

const pick = (rng, words) => words[Math.floor(rng() * words.length)];

export function safeSlug(seed, number) {
  if (!Number.isSafeInteger(number) || number < 1) fail("Name number must be a positive integer");
  const rng = random(`${seed}:${number}`);
  return `${pick(rng, adjectives)}-${pick(rng, places)}-${number}`;
}

function topic(domain) {
  return topics.get(domain) ?? fail("Unknown naming domain");
}

export function issueName(rng, domain = undefined) {
  if (domain === undefined) return { title: pick(rng, demoIssues) };
  const area = pick(rng, areas);
  return { area, title: `${pick(rng, ["Improve", "Fix", "Test"])} the ${topic(domain)} for ${area}` };
}

export function pullName(rng, domain = undefined) {
  if (domain === undefined) return pick(rng, ["Improve the guide", "Update the parser", "Update a dependency", "Add an example"]);
  return `${pick(rng, ["Update", "Review", "Check"])} the ${topic(domain)}`;
}

export function planName(domain, epic, index) {
  const action = epic && index === 0 ? "Epic: improve" : index === 2 ? "Test" : "Improve";
  return `${action} the ${topic(domain)}`;
}
