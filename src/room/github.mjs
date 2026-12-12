// GitHub username lookup for the live room, used when a phone can't reach api.github.com itself (its unauthenticated
// quota is 60 requests an hour per address, which a venue's shared Wi-Fi spends fast). serve.mjs passes it to
// room/server.mjs, which never spawns processes itself. It runs `gh api users/<login>` with the presenter's gh login.
import { execFile } from "node:child_process";
import { GITHUB_LOGIN } from "./server.mjs";

/**
 * Returns `lookup(login)` for createRoom: `{ login, type }` for an existing account, null for an unknown one, and a
 * rejection when gh is missing, signed out, rate limited or offline.
 * @param {{ gh?: string, timeout?: number }} [options]
 */
export function ghLookup({ gh = "gh", timeout = 10_000 } = {}) {
  return login => new Promise((resolve, reject) => {
    if (!GITHUB_LOGIN.test(login)) return resolve(null);
    execFile(gh, ["api", `users/${login}`, "--jq", ".type + \" \" + .login"], {
      timeout, maxBuffer: 64 * 1024, windowsHide: true, env: { ...process.env, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" },
    }, (error, stdout, stderr) => {
      if (!error) {
        const [type, name] = String(stdout).trim().split(" ");
        return resolve(name && GITHUB_LOGIN.test(name) ? { login: name, type } : null);
      }
      if (/\bHTTP 404\b|Not Found/i.test(String(stderr))) return resolve(null);
      reject(new Error(error.code === "ENOENT" ? `${gh} is not installed` : String(stderr).trim().split("\n")[0] || error.message));
    });
  });
}
