import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["public/engine/city.js", "public/engine/modules/**", "public/engine/pages/**", "public/engine/vendor/**", "dist/**", "_site/**", "public/cracktro/**", ".agents/skills/cracktro/**"] },
  js.configs.recommended,
  {
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-unused-vars": ["error", { args: "all", argsIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
  {
    files: ["src/runtime/serve.mjs", "src/server/{real,tasks}.mjs"],
    rules: { "no-control-regex": "off" }, // Reject control characters in paths and user input.
  },
  {
    files: ["**/*.mjs"],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  {
    files: ["src/engine/**/*.js", "scripts/**/*.js", "public/**/*.js", "test/fixtures/*.js", "test/*.browser.test.mjs",
      "test/{diagnose,dictation}.test.mjs", "test/{analytics,dashboard-town,ui}.bench.mjs", "test/clover-lab.mjs"],
    languageOptions: { globals: globals.browser },
  },
  { files: ["public/engine/debug.js"], languageOptions: { globals: { process: "readonly" } } },
  {
    files: ["src/room/phone/page.mjs", "scripts/policy/live-study.mjs"],
    languageOptions: { globals: globals.browser },
  },
];
