const { document, location, navigator, fetch, setTimeout, clearTimeout, AbortSignal } = globalThis;
const start = document.createElement("button");
const cancel = document.createElement("button");
const instructions = document.createElement("section");
const status = document.querySelector("#status");

const row = document.createElement("div");
row.className = "device-code";
const code = document.createElement("code");
const copy = document.createElement("button");
const copyLabel = "Copy code";
copy.id = "copy";
copy.type = "button";
copy.textContent = copyLabel;
copy.setAttribute("aria-live", "polite");
const copyError = document.createElement("p");
copyError.id = "copy-error";
copyError.setAttribute("role", "status");
row.append(code, copy);

/** @param {HTMLAnchorElement} link @param {URL} verification */
export function deviceLogin(link, verification) {
  start.id = "start";
  start.className = "primary";
  start.append(...link.childNodes);
  link.replaceWith(start, instructions);
  status.textContent = "Get a one-time code, then approve it on GitHub to enter the town.";
  document.querySelector(".notice span").textContent =
    "Only approve a sign-in you started here. Never share a code or enter one sent by someone else.";
  const label = document.createElement("span");
  label.append("Open ", verification.host, verification.pathname);
  link.href = verification.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.append(start.querySelector("svg").cloneNode(true), label);
  cancel.id = "cancel";
  cancel.textContent = "Cancel";
  instructions.hidden = true;
  instructions.append(row, copyError, link, cancel);
}

const post = (action, tab = "") => fetch(`/.repotown/auth/${action}`, {
  method: "POST", mode: "same-origin", redirect: "error", cache: "no-store",
  headers: { "X-RepoTown-Tab": tab }, signal: AbortSignal.timeout(25000),
});

const expired = "This code is no longer valid. Start again.";
let timer, expiryTimer, active;
function hideCode() {
  code.textContent = "";
  copy.textContent = copyLabel;
  copyError.textContent = "";
  instructions.hidden = true;
}
function stopPolling() {
  clearTimeout(timer);
  clearTimeout(expiryTimer);
  active = null;
  hideCode();
}
function finish(message) {
  stopPolling();
  start.hidden = start.disabled = false;
  status.textContent = message;
}

function expire() {
  if (timer !== null) return finish(expired);
  // A poll sent before expiry may already have established a session.
  hideCode();
  status.textContent = "Checking sign-in…";
}

async function poll(tab) {
  timer = null;
  try {
    const response = await post("poll", tab);
    if (active !== tab) return;
    if (response.status === 204) return location.replace("/");
    if (response.status === 202) {
      if (instructions.hidden) return finish(expired);
      timer = setTimeout(() => poll(tab), Number(response.headers.get("Retry-After")) * 1000);
      return;
    }
    finish(response.status === 403 ? "Sign-in denied. Check your GitHub account and server access." :
      response.status === 410 || response.status === 400 ? expired :
      "Sign-in unavailable. Try again later.");
  } catch {
    if (active === tab) finish("Lost connection to RepoTown. Start sign-in again.");
  }
}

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
    const lifetime = expiresIn < 60 ? `${expiresIn} sec` : `${Math.ceil(expiresIn / 60)} min`;
    status.textContent = `Enter this code on GitHub within ${lifetime}. Keep this tab open while you approve.`;
    copy.focus();
    expiryTimer = setTimeout(expire, expiresIn * 1000);
    timer = setTimeout(() => poll(tab), interval * 1000);
  } catch {
    finish("Could not get a device code. Check your connection and try again.");
  }
});
copy.addEventListener("click", async () => {
  const tab = active;
  if (!tab || instructions.hidden) return;
  copyError.textContent = "";
  try {
    await navigator.clipboard.writeText(code.textContent);
    if (active === tab && !instructions.hidden) copy.textContent = "Copied";
  } catch {
    if (active !== tab || instructions.hidden) return;
    copy.textContent = copyLabel;
    copyError.textContent = "Couldn’t copy automatically. Select the code and copy it manually.";
  }
});
cancel.addEventListener("click", async () => {
  const tab = active;
  stopPolling();
  cancel.disabled = true;
  status.textContent = "Cancelling sign-in…";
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
