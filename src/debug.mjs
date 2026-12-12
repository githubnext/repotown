// Node entry for the shared RepoTown debug logger.
// Usage: import createDebug from "./debug.mjs"; const log = createDebug("repotown:serve"); log("serving %s", file);
// Enable with DEBUG=repotown:* (or REPOTOWN_DEBUG, which takes precedence); see public/engine/debug.js.
export { default } from "../public/engine/debug.js";
