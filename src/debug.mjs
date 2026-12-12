// Node ESM entry for the shared RepoTown debug logger (public/engine/debug.js), whatever the host package's module type.
// Usage: import createDebug from "./debug.mjs"; const log = createDebug("repotown:serve"); log("serving %s", file);
// Enable with DEBUG=repotown:* (or REPOTOWN_DEBUG, which takes precedence); see public/engine/debug.js.
import "../public/engine/debug.js";

/** @type {((namespace: string) => ((...args: any[]) => void) & { enabled: boolean, namespace: string, extend(sub: string, sep?: string): any }) & { enable(patterns: string): void, disable(): string, enabled(namespace: string): boolean, log: (...args: any[]) => void }} */
const createDebug = /** @type {any} */ (globalThis).RepoTownDebug;
export default createDebug;
