import { fridayInvestigation, fridayPair, fridayPolicies } from "./cracktro/studies/friday-release-model.js";
import { scenario } from "./cracktro/studies/monday-morning-model.js";
import { createPortfolio } from "./engine/modules/portfolio.js";
import { portfolioObserver } from "./engine/modules/portfolio-provenance.js";
import { portfolioCalendars, slotAvailable } from "./engine/modules/portfolio-calendars.js";
import { createProvenance, authorityAt, temporalBetween, temporalCriticalPath } from "./engine/modules/provenance.js";
import { responseDesk } from "./engine/modules/ecosystem/response.js";
import { securityReview } from "./engine/modules/ecosystem/policy.js";
import { weekendPortfolio } from "./engine/modules/enterprise-example.js";
import { random } from "./engine/modules/util.js";
import * as calendar from "./engine/modules/playbooks/calendar.js";

const tools = { scenario, createPortfolio, portfolioObserver, portfolioCalendars, slotAvailable,
  createProvenance, authorityAt, temporalBetween, responseDesk, securityReview, weekendPortfolio, random, ...calendar };

self.onmessage = async ({ data }) => {
  try {
    const { seed, subject, policies, hours } = data;
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
        typeof subject !== "string" || !/^case-(?:[0-9]|1[01])-[01]$/.test(subject) ||
        !Array.isArray(policies) || policies.length !== 2 ||
        policies.some(policy => !Object.hasOwn(fridayPolicies, policy)) ||
        !Number.isInteger(hours) || hours < 1 || hours > 14 * 168)
      throw new Error("Invalid Friday replay");
    const runs = policies.map(policy => ({ policy, run: fridayPair(seed, fridayPolicies[policy], tools), frames: [] }));
    for (let hour = 0; hour < hours; hour++) {
      for (const { run, frames } of runs) {
        run.step();
        frames.push(run.frame());
      }
      if ((hour + 1) % 24 === 0 || hour + 1 === hours) {
        self.postMessage({ type: "progress", completed: hour + 1, total: hours });
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    self.postMessage({ type: "complete", seed, subject, hours, arms: runs.map(({ policy, run, frames }) => ({
      policy, ...fridayInvestigation(run, subject, temporalCriticalPath), calendar: frames,
    })) });
  } catch (error) {
    self.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
