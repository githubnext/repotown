// Participant requests must never spend the presenter's authenticated gh quota.
import { GITHUB_LOGIN } from "./server.mjs";

export async function publicLookup(login) {
  if (!GITHUB_LOGIN.test(login)) return null;
  const response = await fetch(`https://api.github.com/users/${login}`, {
    credentials: "omit", redirect: "error", signal: AbortSignal.timeout(10000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub username lookup failed: HTTP ${response.status}`);
  const { login: name, type } = await response.json();
  return name && GITHUB_LOGIN.test(name) ? { login: name, type } : null;
}
