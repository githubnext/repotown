import { parseArgs } from "node:util";
import { fridayCohort, fridayInvestigation, fridayPair, fridayPolicies } from "../public/cracktro/studies/friday-release-model.js";
import { scenario } from "../public/cracktro/studies/monday-morning-model.js";
import { createPortfolio } from "../src/engine/portfolio.js";
import { portfolioObserver } from "../src/engine/portfolio-provenance.js";
import { portfolioCalendars, slotAvailable } from "../src/engine/portfolio-calendars.js";
import { createProvenance, authorityAt, temporalBetween, temporalCriticalPath } from "../src/engine/provenance.js";
import { responseDesk } from "../src/engine/ecosystem/response.js";
import { securityReview } from "../src/engine/ecosystem/policy.js";
import { weekendPortfolio } from "../src/engine/enterprise-example.js";
import { random } from "../src/engine/util.js";
import * as calendar from "../src/engine/playbooks/calendar.js";
import { isMain } from "../src/is-main.mjs";

export const tools = { scenario, createPortfolio, portfolioObserver, createProvenance, authorityAt, temporalBetween,
  responseDesk, securityReview, weekendPortfolio, random, portfolioCalendars, slotAvailable, ...calendar };

export function followFriday(seed, policy) {
  return fridayCohort(seed, fridayPolicies[policy], tools);
}

export function replayFriday({ seed, subject, policies, hours, capture = false }) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
      typeof subject !== "string" || !/^case-(?:[0-9]|1[01])-[01]$/.test(subject) ||
      !Array.isArray(policies) || !policies.length || new Set(policies).size !== policies.length ||
      policies.some(policy => !Object.hasOwn(fridayPolicies, policy)) ||
      !Number.isInteger(hours) || hours < 0 || hours > 14 * 168 || typeof capture !== "boolean")
    throw new Error("Invalid Friday replay");
  const runs = policies.map(policy => ({ policy, run: fridayPair(seed, fridayPolicies[policy], tools), frames: [] }));
  for (let hour = 0; hour < hours; hour++) for (const { run, frames } of runs) {
    run.step();
    if (capture) frames.push(run.frame());
  }
  return { seed, subject, hours, arms: runs.map(({ policy, run, frames }) => {
    const calendar = capture ? { calendar: frames } : {};
    return { policy, ...fridayInvestigation(run, subject, temporalCriticalPath), ...calendar };
  }) };
}

if (isMain(import.meta.url)) {
  const { values, positionals } = parseArgs({ options: {
    seed: { type: "string" }, case: { type: "string" }, policy: { type: "string", multiple: true },
    hours: { type: "string" }, calendar: { type: "boolean" },
  } });
  if (positionals.length || !/^(0|[1-9]\d*)$/.test(values.seed ?? "") || !values.case || !values.policy ||
      values.hours !== undefined && !/^(0|[1-9]\d*)$/.test(values.hours))
    throw new Error("Usage: node scripts/friday-release-replay.mjs --seed N --case case-W-I --policy NAME [--policy NAME] [--hours N] [--calendar]");
  console.log(JSON.stringify(replayFriday({ seed: Number(values.seed), subject: values.case, policies: values.policy,
    hours: values.hours === undefined ? 14 * 168 : Number(values.hours), capture: !!values.calendar }), null, 2));
}
