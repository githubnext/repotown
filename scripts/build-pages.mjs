import { build } from "esbuild";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const outdir = join(root, "public/engine/pages");

export async function buildPages(check) {
  function emit(file, text) {
    if (!check) writeFileSync(file, text);
    else if (readFileSync(file, "utf8") !== text) throw new Error(`${file} is stale; run npm run build`);
  }
  if (!check) mkdirSync(outdir, { recursive: true });
  const notices = {};
  for (const name of ["workshop", "checks", "git"]) {
    const result = await build({
      absWorkingDir: root, entryPoints: [name === "git" ? "scripts/git.js" : `scripts/pages/${name}.js`], outdir,
      bundle: true, format: "esm", minify: true, write: false, metafile: true,
      external: ["./public/engine/*"],
      // isomorphic-git expects the Node Buffer API, scoped to this bundle.
      ...(name !== "checks" && { inject: ["scripts/pages/buffer.js"] }),
    });
    for (const file of result.outputFiles) emit(file.path, file.text);
    for (const input of Object.keys(result.metafile.inputs).sort()) {
      const pkg = input.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1];
      if (!pkg || notices[pkg]) continue;
      const folder = join(root, "node_modules", pkg);
      const license = readdirSync(folder).find(file => /^licen[sc]e(-MIT|\.(txt|md))?$/i.test(file));
      if (license) notices[pkg] = readFileSync(join(folder, license), "utf8");
      else if (pkg === "diff3") notices[pkg] = ["diff3.js", "onp.js"].map(file =>
        readFileSync(join(folder, file), "utf8").split("\n\n")[0]).join("\n");
      else {
        const { author, license } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
        notices[pkg] = { author, license };
      }
    }
  }
  emit(join(outdir, "notices.json"), JSON.stringify(notices));
  // Follow TypeScript's reference graph rather than shipping the compiler's Node filesystem host.
  const libs = {};
  function include(name) {
    const file = `lib.${name}.d.ts`;
    if (libs[file]) return;
    const source = readFileSync(join(root, "node_modules/typescript/lib", file), "utf8");
    libs[file] = source;
    for (const [, ref] of source.matchAll(/\/\/\/ <reference lib="([^"]+)"/g)) include(ref);
  }
  for (const name of ["es2022", "dom", "dom.iterable"]) include(name);
  emit(join(outdir, "libs.json"), JSON.stringify(libs));
}
