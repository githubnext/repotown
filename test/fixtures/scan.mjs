import assert from "node:assert/strict";
import { scan } from "../../scripts/scan-town.mjs";

export const now = Date.parse("2026-06-01T00:00:00Z");
export const at = seconds => new Date(now - 86400000 + Math.round(seconds * 1000)).toISOString();
export const user = id => ({ id, login: `private-login-${id}`, type: "User" });
export const item = (number, extra = {}) => ({ number, created_at: at(0), state: "open", pull: true, user: user(number), ...extra });
export const detail = { additions: 80, deletions: 19, merged_at: null, closed_at: null };
export const comment = (id, seconds, author = user(901)) => ({ id, created_at: at(seconds), user: author });
export const page = (data, next = false, remaining = 500) =>
  `HTTP/2 200 OK\r\nX-RateLimit-Remaining: ${remaining}\r\n${next ? 'Link: <url>; rel="next"\r\n' : ""}\r\n${JSON.stringify(data)}`;

export function runner(rows, respond = (_request) => undefined, calls = []) {
  return async args => {
    calls.push(args);
    if (args[1] === "rate_limit") return "5000";
    const [path, query] = args[1].split("?");
    const [, , repo, kind, id, list] = path.split("/");
    const number = Number(id), index = Number(new URLSearchParams(query).get("page"));
    const source = !id ? "issues" : !list ? "detail" : list === "reviews" ? "review" :
      kind === "issues" ? "issueComment" : "reviewComment";
    return respond({ source, number, repo, index }) ?? page(source === "issues" ? rows : source === "detail" ? detail : []);
  };
}

export async function scanned(run, repositories = ["private/first"], seed = 42) {
  const { world } = await scan(repositories, { now, days: 2, seed, run });
  assert.ok("scan" in world);
  return world;
}

export function timedRun() {
  const rows = Array.from({ length: 10 }, (_, i) => item(i + 1));
  return runner(rows, ({ source, number }) => source === "issueComment" ? page([comment(1, number)]) : undefined);
}
