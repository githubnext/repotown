import { fork } from "node:child_process";
import { once } from "node:events";
import { startPreview } from "../../src/runtime/serve.mjs";

// Pi accepts a single foreground command, not shell backgrounding or redirection.
if (process.send) {
  const { url } = await startPreview({ port: 4329 });
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Preview returned HTTP ${response.status}`);
  await response.body.cancel();
  setTimeout(() => process.exit(0), 35 * 60_000).unref();
  process.send({ url, pid: process.pid });
  process.disconnect();
} else {
  const child = fork(import.meta.filename, [], {
    detached: true, stdio: ["ignore", "ignore", "pipe", "ipc"],
  });
  child.stderr.pipe(process.stderr);
  try {
    const [ready] = await Promise.race([
      once(child, "message"),
      once(child, "exit").then(([code, signal]) => {
        throw new Error(`Playtest server exited before readiness: ${signal ?? code}`);
      }),
    ]);
    child.stderr.destroy();
    console.log(`Ready: ${ready.url} PID: ${ready.pid}`);
    child.unref();
  } catch (error) {
    child.kill();
    throw error;
  }
}
