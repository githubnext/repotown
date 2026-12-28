import { compareUtility } from "../playbooks/decision.js";
import { revise } from "./security.js";

// A seat offers one shift per day. Only the offer board and personal feedback
// cross this boundary, never the experiment's condition population.
/** @type {Array<[string, number, number, number, number, number]>} */
const roles = [
  // role, expertise, report quality, attendance, reservation utility, contract fee
  ["independent", .65, .76, .48, .65, 0],
  ["professional", .88, .91, .88, 1, 5],
  ["internal", .74, .84, .82, .6, 2],
  ["bounty", .68, .68, .76, 1.2, 0],
  ["consultancy", .92, .95, .9, 1, 6],
  ["automated", .56, .48, 1, 0, 1],
];

export function researchMarket(draw, specialties, turnover, posts = 0) {
  const history = new Map();
  let exits = 0, entries = 0;
  function hire(seat, day) {
    const retained = seat >= 18;
    const [role, skill, quality, availability, cost, fee] = roles[retained ? 2 : seat % roles.length];
    const id = `${role}-${seat}-${day}`;
    const person = { id, role, fee, retained, seat, effort: 0, last: day, experience: new Map(),
      skill: skill * (.8 + .25 * draw(id, "skill")), quality: quality * (.85 + .2 * draw(id, "quality")),
      availability, cost: cost * (.7 + .6 * draw(id, "cost")), reputation: .4 + .5 * draw(id, "standing"),
      specialty: specialties[Math.floor(draw(id, "specialty") * specialties.length)] };
    history.set(id, person);
    return person;
  }
  const roster = Array.from({ length: 18 + posts }, (_, i) => hire(i, 0));

  function allocate(day, offers, commission) {
    const attendance = new Map();
    const shifts = [];
    const order = roster.filter(Boolean).sort((a, b) => draw(day, a.id, "order") - draw(day, b.id, "order"));
    for (const p of order) {
      if (draw(day, p.id, "attendance") >= p.availability) continue;
      const choices = [];
      for (const o of offers) {
        if (!o.scoped && !(o.voluntary && p.role === "independent")) continue;
        const volunteer = p.role === "independent" && !o.program;
        if (!p.retained && !volunteer && (!o.roles.includes(p.role) || p.reputation < o.eligibility)) continue;
        if (!p.retained && p.fee && o.remaining < p.fee || p.role === "bounty" && !o.reward) continue;
        const interest = p.experience.get(o.project) ?? .5;
        const competition = (attendance.get(o.project) ?? 0) + o.competition;
        const prize = Math.min(o.remaining, o.expectedReward) * o.reputation * interest *
          o.validationChance / (1 + .3 * competition);
        const uncertainty = draw(day, p.id, o.project, "belief") - .5;
        const value = (p.fee || prize) + (p.role === "independent" ? .48 : 0) +
          .45 * interest + uncertainty - p.cost;
        if (value > 0) choices.push({ o, numerator: Math.round(1000 * value),
          expectedMinutes100: Math.round(6000 / (p.skill + (p.specialty === o.topic ? .25 : 0))) });
      }
      const choice = choices.sort(compareUtility)[0];
      if (!choice) continue;
      const { o } = choice;
      commission(o, p);
      p.effort++;
      p.last = day;
      attendance.set(o.project, (attendance.get(o.project) ?? 0) + 1);
      shifts.push({ actor: p.id, role: p.role, project: o.project, quality: p.quality,
        expertise: p.skill, specialty: p.specialty, fee: p.fee, reward: o.reward });
    }
    for (const [i, p] of roster.entries()) {
      if (!p) {
        if (draw(day, i, "entry") < .35) { roster[i] = hire(i, day); entries++; }
      } else if (p.role !== "automated" && draw(day, p.id, "exit") <
          turnover * (1.4 - p.reputation + (day - p.last > 5 ? .5 : 0))) {
        roster[i] = null;
        exits++;
      }
    }
    return shifts;
  }
  function feedback(id, project, topic, merit, experience) {
    const p = history.get(id);
    p.reputation = revise(p, { reputation: merit }).reputation;
    const trust = p.experience.get(project) ?? .5;
    p.experience.set(project, revise({ trust }, { trust: experience }).trust);
    if (merit > 0) {
      p.specialty = topic;
      p.skill = Math.min(1, p.skill + .025);
    }
  }
  function metrics() {
    const active = [...history.values()].filter(p => p.effort);
    const effort = active.reduce((n, p) => n + p.effort, 0);
    return { participants: active.length, effort, entries, exits,
      retention: active.length ? active.filter(p => roster.includes(p)).length / active.length : -1,
      concentration: effort ? active.reduce((n, p) => n + (p.effort / effort) ** 2, 0) : -1 };
  }
  function participation() {
    return roles.map(([role]) => {
      const participants = [...history.values()].filter(p => p.role === role && p.effort);
      return { role, count: participants.length, shifts: participants.reduce((n, p) => n + p.effort, 0) };
    });
  }
  return { allocate, feedback, metrics, participation };
}
