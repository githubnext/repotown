import { DAY, HOUR, WEEK } from "./settings.js";

// Simulation time starts at midnight on Monday; intervals are half-open.
export const WORK_START = 9 * HOUR, WORK_END = 17 * HOUR;

export const onDuty = now => now % WEEK < 5 * DAY && now % DAY >= WORK_START && now % DAY < WORK_END;

// Scheduled seconds between simulation time zero and now, excluding weekends.
export function scheduledSeconds(now) {
  const day = Math.floor(now % WEEK / DAY);
  return (Math.floor(now / WEEK) * 5 + Math.min(day, 5)) * (WORK_END - WORK_START) +
    (day < 5 ? Math.min(WORK_END - WORK_START, Math.max(0, now % DAY - WORK_START)) : 0);
}
