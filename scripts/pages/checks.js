import ts from "typescript";
import { Linter } from "eslint-linter-browserify";
import js from "@eslint/js";
import globals from "globals";

const entry = "main.js";
const linter = new Linter();
/** @type {Record<string, string>} */
const files = {};
async function loadLibraries() {
  const response = await fetch(new URL("./libs.json", import.meta.url));
  if (!response.ok) throw new Error(`TypeScript libraries: HTTP ${response.status}`);
  Object.assign(files, await response.json());
}
let loading;
let version = 0;
const service = ts.createLanguageService({
  getCompilationSettings: () => ({
    allowJs: true, checkJs: true, noEmit: true, strictNullChecks: true, types: [],
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleDetection: ts.ModuleDetectionKind.Force,
    lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
  }),
  getCurrentDirectory: () => "",
  getDefaultLibFileName: () => "lib.es2022.d.ts",
  getScriptFileNames: () => [entry],
  getScriptVersion: file => file === entry ? String(version) : "0",
  getScriptSnapshot: file => Object.hasOwn(files, file) ? ts.ScriptSnapshot.fromString(files[file]) : undefined,
  fileExists: file => Object.hasOwn(files, file),
  readFile: file => Object.hasOwn(files, file) ? files[file] : undefined,
});

self.onmessage = async ({ data: { id, source } }) => {
  try {
    loading ??= loadLibraries();
    await loading;
    files[entry] = source;
    version++;
    const problems = [...service.getSyntacticDiagnostics(entry), ...service.getSemanticDiagnostics(entry)].map(d => {
      const { line, character } = d.file.getLineAndCharacterOfPosition(d.start);
      return { line: line + 1, column: character + 1, length: d.length, tool: `TS${d.code}`, message: ts.flattenDiagnosticMessageText(d.messageText, "\n") };
    });
    const lint = linter.verify(source, {
      languageOptions: { ecmaVersion: 2022, sourceType: "module", globals: globals.browser },
      rules: js.configs.recommended.rules,
    }, { filename: entry, allowInlineConfig: false });
    for (const { line, column, endLine, endColumn, message, ruleId } of lint) {
      const duplicate = ruleId === "no-undef" && problems.find(p => p.line === line && p.column === column && p.tool === "TS2304");
      if (duplicate) {
        duplicate.tool += " + ESLint no-undef";
        continue;
      }
      const length = endLine === line && endColumn ? endColumn - column : 0;
      problems.push({ line, column, length, message, tool: ruleId ? `ESLint ${ruleId}` : "ESLint" });
    }
    self.postMessage({ id, problems });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
