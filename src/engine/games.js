export { default as SCRIPTS } from "./scripts.js";

// Game id to default NPC script. A person's script or cast assignment takes precedence.
export const GAMES = Object.freeze({
  town: "patrol",
  stroll: "wander",
  greet: "greeter",
  build: "developer",
});
