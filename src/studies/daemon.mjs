#!/usr/bin/env node
// Detached background worker process for persistent RepoTown study runs (`--background`).
// Handles SIGTERM/SIGINT cleanly so `repotown studies cancel <RUN_ID>` preserves partial checkpoints.
import { parseArgs } from "node:util";
import { isMain } from "../is-main.mjs";
import { executePersistedRun } from "./store.mjs";

export async function runStudyDaemon(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: {
      "run-dir": { type: "string" },
      jobs: { type: "string" },
      "failed-only": { type: "boolean" },
      trajectory: { type: "boolean" },
    },
    strict: true,
  });

  const runDir = values["run-dir"];
  if (!runDir) {
    throw new Error("Missing required --run-dir for study daemon.");
  }

  const abortController = new AbortController();
  const handleSignal = () => {
    abortController.abort();
  };
  process.on("SIGTERM", handleSignal);
  process.on("SIGINT", handleSignal);

  try {
    await executePersistedRun({
      runDir,
      jobs: values.jobs !== undefined ? Number(values.jobs) : undefined,
      failedOnly: Boolean(values["failed-only"]),
      trajectory: Boolean(values.trajectory),
      signal: abortController.signal,
    });
    return 0;
  } catch {
    // Error/budget state and events are already persisted to state.json / events.jsonl / logs.jsonl
    return 1;
  } finally {
    process.off("SIGTERM", handleSignal);
    process.off("SIGINT", handleSignal);
  }
}

if (isMain(import.meta.url)) {
  const code = await runStudyDaemon(process.argv.slice(2));
  if (code !== 0) process.exitCode = code;
}
