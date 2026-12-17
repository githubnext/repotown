const { document, location, fetch, setTimeout, clearTimeout, AbortSignal } = globalThis;
const [start, cancel] = document.querySelectorAll("button");
const instructions = document.querySelector("section");
const code = document.querySelector("code");
const status = document.querySelector("#status");
const post = (action, tab = "") => fetch(`/.repotown/auth/${action}`, {
  method: "POST", mode: "same-origin", redirect: "error", cache: "no-store",
  headers: { "X-RepoTown-Tab": tab }, signal: AbortSignal.timeout(25000),
});

let timer, active;
function finish(message) {
  clearTimeout(timer);
  active = null;
  code.textContent = "";
  instructions.hidden = true;
  start.hidden = start.disabled = false;
  status.textContent = message;
}

async function poll(tab) {
  try {
    const response = await post("poll", tab);
    if (active !== tab) return;
    if (response.status === 204) return location.replace("/");
    if (response.status === 202) {
      timer = setTimeout(() => poll(tab), Number(response.headers.get("Retry-After")) * 1000);
      return;
    }
    finish(response.status === 403 ? "Sign-in denied. Check your GitHub account and server access." :
      response.status === 410 || response.status === 400 ? "This code is no longer valid. Start again." :
      "Sign-in unavailable. Try again later.");
  } catch {
    if (active === tab) finish("Lost connection to RepoTown. Start sign-in again.");
  }
}

start.disabled = false;
start.addEventListener("click", async () => {
  start.disabled = true;
  status.textContent = "Requesting a code from GitHub…";
  try {
    const response = await post("login");
    if (response.status !== 200) return finish("Could not get a device code. Try again later.");
    const { userCode, tab, interval, expiresIn } = await response.json();
    active = tab;
    code.textContent = userCode;
    start.hidden = true;
    instructions.hidden = false;
    status.textContent = `Enter this code on GitHub within ${Math.ceil(expiresIn / 60)} min. Keep this tab open while you approve.`;
    document.querySelector("a").focus();
    timer = setTimeout(() => poll(tab), interval * 1000);
  } catch {
    finish("Could not get a device code. Check your connection and try again.");
  }
});
cancel.addEventListener("click", async () => {
  const tab = active;
  active = null;
  clearTimeout(timer);
  cancel.disabled = true;
  try {
    const response = await post("cancel", tab);
    if (response.status !== 204) return location.replace("/");
    finish("Sign-in cancelled.");
    start.focus();
  } catch {
    finish("Could not confirm cancellation. Reload to check your sign-in status.");
  } finally {
    cancel.disabled = false;
  }
});
