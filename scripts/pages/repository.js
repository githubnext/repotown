import FS from "@isomorphic-git/lightning-fs";
import { add, commit, Errors, init, readBlob, resolveRef } from "isomorphic-git";

export const paths = ["index.html", "style.css", "main.js"];
const pages = "/pages.json";

export async function openRepository() {
  const fs = new FS("repotown-pages");
  const repo = { fs, dir: "/site" };
  await init({ ...repo, defaultBranch: "main" });
  async function resolveHead() {
    try {
      return await resolveRef({ ...repo, ref: "HEAD" });
    } catch (error) {
      if (error instanceof Errors.NotFoundError) return null;
      throw error;
    }
  }
  async function lastRun() {
    try {
      const { published, conclusion, deployment } = JSON.parse(await fs.promises.readFile(pages, "utf8"));
      return { published, conclusion, deployment };
    } catch (error) {
      if (error.code === "ENOENT") return { published: null, conclusion: "cancelled", deployment: null };
      throw error;
    }
  }
  async function read(oid) {
    const files = {};
    for (const filepath of paths) {
      const { blob } = await readBlob({ ...repo, oid, filepath });
      files[filepath] = new TextDecoder().decode(blob);
    }
    return files;
  }
  return {
    head: await resolveHead(), ...await lastRun(), read,
    async commit(files, message, head) {
      if (await resolveHead() !== head) throw new Error("main changed in another tab. Reload before committing.");
      for (const filepath of paths) {
        await fs.promises.writeFile(`${repo.dir}/${filepath}`, files[filepath], "utf8");
        await add({ ...repo, filepath });
      }
      const oid = await commit({ ...repo, message, disallowEmpty: true,
        author: { name: "You", email: "learner@repotown.invalid" } });
      await fs.promises.flush();
      return oid;
    },
    async finishRun(oid, conclusion, deployment) {
      // A failed run can leave an earlier commit live, or skip the deploy job entirely.
      const published = conclusion === "success" ? oid : (await lastRun()).published;
      await fs.promises.writeFile(pages, JSON.stringify({ published, conclusion, deployment }), "utf8");
      await fs.promises.flush();
    },
  };
}
