import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmod, constants, cp, lstat, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { join, resolve } from "node:path";
import { isMain } from "../is-main.mjs";
import { cloverSkills } from "../server/clover.mjs";
import { checkoutRemote, repoFromEnv } from "../server/repo.mjs";

const root = resolve(import.meta.dirname, "../..");
const socketName = "preview.sock";

function bridge(a, b) {
  a.on("close", () => b.destroy());
  b.on("close", () => a.destroy());
  a.pipe(b).pipe(a);
}

// AWF has no published ports. The guest offers a connection through a host-owned
// socket in the read-only workspace. Neither side needs network access to the host.
function relay() {
  const clients = new Set(), guests = new Set(), sockets = new Set();
  function listener(waiting, peers) {
    const server = createServer(socket => {
      sockets.add(socket);
      socket.on("error", () => socket.destroy());
      socket.on("close", () => { sockets.delete(socket); waiting.delete(socket); });
      function pair() {
        const peer = peers.values().next().value;
        if (!peer) return waiting.add(socket);
        peers.delete(peer);
        bridge(peer, socket);
      }
      // An idle browser preconnect must not consume the guest's waiting socket.
      if (waiting === clients) socket.once("readable", () => socket.readableLength ? pair() : socket.destroy());
      else pair();
    });
    server.maxConnections = 128;
    return server;
  }
  const tcp = listener(clients, guests), ipc = listener(guests, clients);
  return {
    tcp, ipc,
    close() {
      tcp.close();
      ipc.close();
      for (const socket of sockets) socket.destroy();
    },
  };
}

function offer(server) {
  const socket = connect(join(root, socketName));
  function failed(error) {
    console.error(`serve: AWF relay: ${error.message}`);
    process.exitCode = 1;
    server.close();
  }
  socket.once("error", failed);
  const close = () => socket.destroy();
  server.once("close", close);
  // Replenish the waiting connection as soon as a browser starts its request.
  socket.once("readable", () => {
    server.off("close", close);
    if (!server.listening) return close();
    socket.off("error", failed);
    socket.on("error", close);
    offer(server);
    if (!socket.readableLength) return close();
    const preview = connect(server.address().port, "127.0.0.1");
    preview.on("error", close);
    bridge(socket, preview);
  });
}

async function policyPath(cwd) {
  const dir = join(cwd, ".repotown"), file = join(dir, "awf.json");
  if (!(await lstat(dir)).isDirectory()) throw new Error(".repotown must be a directory, not a link");
  const stat = await lstat(file);
  if (!stat.isFile() || stat.nlink !== 1) throw new Error(".repotown/awf.json must be a regular file, not a link");
  return file;
}

// CLI --mount would replace the operator's container.mounts. Stage a disposable
// runtime instead, leaving both the checkout and the policy outside the workspace.
async function stageRuntime(cwd, workspace, copilotSdk) {
  const files = ["src", "public", "package.json"];
  if (copilotSdk) {
    files.push("node_modules");
    for (const [name, text] of await cloverSkills(cwd)) {
      const skill = join(workspace, ".repotown", "skills", name);
      await mkdir(skill, { recursive: true });
      await writeFile(join(skill, "SKILL.md"), text);
    }
  }
  for (const file of files) {
    await cp(join(root, file), join(workspace, file), {
      recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE,
    });
  }
}

export async function runAwf({ port, copilotSdk = false, city = undefined }, args) {
  if (process.platform !== "linux") throw new Error("--awf requires a local Linux desktop with Docker/runc");
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("--port must be an integer from 0 to 65535");
  const cwd = process.cwd(), config = await policyPath(cwd);
  const temp = await mkdtemp("/tmp/repotown-awf-");
  const workspace = join(temp, "runtime"), home = join(temp, "home");
  const proxy = relay();
  try {
    await mkdir(workspace);
    await mkdir(home, { mode: 0o700 });
    await stageRuntime(cwd, workspace, copilotSdk);
    const socket = join(workspace, socketName);
    await once(proxy.ipc.listen(socket), "listening");
    // The parent is private on the host; AWF drops to the runner UID in the guest.
    await chmod(socket, 0o666);
    await once(proxy.tcp.listen(port, "127.0.0.1"), "listening");
    const bound = /** @type {import("node:net").AddressInfo} */ (proxy.tcp.address()).port;
    const { PATH, SUDO_UID, SUDO_GID, SUDO_USER, COPILOT_GITHUB_TOKEN, GH_TOKEN } = process.env;
    const env = { PATH, SUDO_UID, SUDO_GID, SUDO_USER, HOME: home, GITHUB_WORKSPACE: workspace };
    const flags = ["--config", config, "--home", home,
      "--private-host-socket-dir", join(cwd, ".repotown")];
    if (copilotSdk) env.COPILOT_GITHUB_TOKEN = COPILOT_GITHUB_TOKEN;
    if (city || copilotSdk) {
      env.GH_TOKEN = GH_TOKEN;
      const repo = city?.repo || repoFromEnv(process.env) || checkoutRemote(cwd, process.env);
      if (repo) flags.push("--env", `REPO=${repo}`);
      for (const key of ["GH_HOST", "GITHUB_SERVER_URL"])
        if (process.env[key]) flags.push("--env", `${key}=${process.env[key]}`);
    }
    const child = spawn("awf", [...flags, "--", "node", join(workspace, "src/runtime/awf.mjs"), String(bound), ...args],
      { cwd: workspace, env, stdio: ["ignore", "inherit", "inherit"] });
    const stop = signal => child.kill(signal);
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    try {
      const [code, signal] = await once(child, "close");
      if (signal) throw new Error(`awf exited on ${signal}`);
      process.exitCode = code;
    } finally {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
    }
  } finally {
    proxy.close();
    await rm(temp, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) {
  const { main } = await import("./serve.mjs");
  const server = await main(process.argv.slice(3), Number(process.argv[2]));
  if (server) offer(server);
}
