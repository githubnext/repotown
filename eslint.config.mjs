import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["public/engine/city.js", "dist/**", "_site/**"] },
  js.configs.recommended,
  {
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-unused-vars": ["error", { ignoreRestSiblings: true }],
    },
  },
  { files: ["test/**/*.mjs"], rules: { "no-regex-spaces": "off" } },
  {
    files: ["src/runtime/serve.mjs", "src/server/{real,tasks}.mjs"],
    rules: { "no-control-regex": "off" }, // Reject control characters in paths and user input.
  },
  {
    files: ["**/*.mjs"],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  {
    files: ["src/engine/**/*.js"],
    languageOptions: { sourceType: "commonjs", globals: globals.browser },
  },
  {
    files: ["public/**/*.js", "test/fixtures/*.js"],
    languageOptions: { sourceType: "script", globals: { ...globals.browser, RepoTown: "readonly" } },
  },
  { files: ["public/engine/*.js"], languageOptions: { globals: { module: "readonly", process: "readonly" } } },
  { files: ["public/play.js"], languageOptions: { globals: { citySim: "readonly" } } },
  {
    files: ["src/room/phone/page.mjs"],
    languageOptions: { globals: globals.browser },
  },
];
