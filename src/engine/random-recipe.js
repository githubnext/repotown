import { fields, whole } from "./playbooks/manifest.js";

export const PER_REPO = 16;

export function readRecipe(text) {
  const config = JSON.parse(text);
  fields(config, ["world"], "config");
  return recipe(config.world);
}

export function recipe(input) {
  fields(input, ["seed", "size", "repos", "affinity", "experience", "workload", "profile"], "world");
  const size = whole(input.size, 1, Number.MAX_SAFE_INTEGER, "size");
  const minimum = Math.ceil(size / PER_REPO);
  const base = {
    seed: whole(input.seed, 0, 0xffffffff, "seed"),
    size, repos: whole("repos" in input ? input.repos : minimum, minimum, size, "repos"),
    affinity: whole(input.affinity, 0, 100, "affinity"),
    experience: whole(input.experience, 0, 100, "experience"),
  };
  if (!("profile" in input)) return { ...base, workload: whole(input.workload, 1, 2, "workload") };
  if ("workload" in input) throw Error("Choose either profile or workload");
  const { profile } = input;
  fields(profile, ["issues", "pulls", "reviewers"], "profile");
  return { ...base, profile: {
    issues: whole(profile.issues, 0, 32, "issues"),
    pulls: whole(profile.pulls, 0, 16, "pulls"),
    reviewers: whole(profile.reviewers, 2, Math.floor(size / base.repos), "reviewers"),
  } };
}
