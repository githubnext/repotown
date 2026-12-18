import { createHash, randomUUID } from "node:crypto";
import { linkSync, lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { ghRunner } from "../../../src/server/real.mjs";

const day = 86400000;
const iso = ms => new Date(ms).toISOString();
const stat = path => lstatSync(path, { throwIfNoEntry: false });

function directory(root, name) {
    const path = join(root, name);
    mkdirSync(path, { recursive: true, mode: 0o700 });
    if (!stat(path).isDirectory()) throw new Error(`${name} must be a regular directory`);
    return path;
}

// Publish complete files only, without replacing a player's playbooks.
function install(path, value) {
    const tmp = `${path}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify(value) + "\n", { flag: "wx", mode: 0o600 });
    try {
        linkSync(tmp, path);
        return true;
    } catch (error) {
        if (error.code !== "EEXIST") throw error;
        return false;
    } finally {
        unlinkSync(tmp);
    }
}

function savedFit(path, repository) {
    const file = stat(path);
    if (!file) return false;
    if (!file.isFile()) throw new Error("NPC fit report must be a regular file");
    const invalid = new Error(`Invalid NPC fit report for ${repository}; move it aside and reopen the canvas to retry`);
    let report;
    try {
        report = JSON.parse(readFileSync(path, "utf8"));
    } catch (error) {
        if (error instanceof SyntaxError) throw invalid;
        throw error;
    }
    if (report?.repository !== repository || !report.design?.settings?.town?.npcs?.length ||
        !report.policy?.weights?.length || !report.playbooks?.length) throw invalid;
    return true;
}

async function train(repo, run, now, seed) {
    const { scan } = await import("../../../scripts/scan-town.mjs");
    const { fitTown } = await import("../../../scripts/policy/fit-town.mjs");
    const { fitPlaybooks } = await import("../../../scripts/policy/fit.mjs");
    const { timestamp } = await import("../../../scripts/policy/history.mjs");
    // End at 09:00 UTC, the start of a simulated workday. Reserve two 48-hour windows for evaluation.
    const morning = 9 * 3600000;
    const end = Math.floor((now - morning) / day) * day + morning;
    const start = end - 14 * day, split = end - 4 * day;
    const recipe = await scan([repo], { days: (split - start) / day, seed, now: split, run });
    const { town, books } = await fitTown(recipe);
    const list = async (kind, fields, projection) => JSON.parse(await run([kind, "list", `--repo=${repo}`, "--state=all",
        "--limit=300", `--json=${fields}`, "--jq", projection]));
    const [pulls, issues] = await Promise.all([
        list("pr", "number,createdAt,reviews", "map({number,createdAt,reviews:[.reviews[] | {state,submittedAt}]})"),
        list("issue", "createdAt", "map(.createdAt)"),
    ]);
    // A full nested reviews page may omit the first decision.
    const history = { split: iso(split), asOf: iso(end), windows: [], pulls: pulls.filter(p => {
        const opened = timestamp(p.createdAt);
        return opened >= start && opened < end && p.reviews.length < 100;
    }) };
    // Never count a truncated issue list as evidence that earlier windows were quiet.
    const dates = issues.map(timestamp);
    const first = dates.length === 300 ? Math.min(...dates) : start;
    for (let at = start; at < end; at += 2 * day) {
        if (at < first) continue;
        history.windows.push({ number: history.windows.length + 1, createdAt: iso(at),
            issues: dates.filter(t => at <= t && t < at + 2 * day).map(t => ({ createdAt: iso(t) })) });
    }
    const supported = rows => [[start, split], [split, end]].every(([from, until]) =>
        rows.some(r => timestamp(r.createdAt) >= from && timestamp(r.createdAt) + 2 * day <= until));
    const targets = books.filter(book => {
        if (book.id === "town.review") return supported(history.pulls);
        if (book.id === "town.createIssue") return supported(history.windows) &&
            history.windows.some(w => w.issues.length && timestamp(w.createdAt) < split);
        return false;
    });
    if (!targets.length) throw new Error("Not enough recent issue or PR history for a fit; retry on next open");
    const report = fitPlaybooks(history, targets, { perNpc: true, budget: 4, developmentSeeds: 2, holdoutSeeds: 2 }, null, town);
    return { ...report, recipe };
}

export async function fitCheckout({ root, repo }, { now = Date.now(), env = process.env, run = null } = {}) {
    const host = env.GH_HOST || URL.parse(env.GITHUB_SERVER_URL)?.host || "github.com";
    const repository = `${host}/${repo}`.toLowerCase();
    const key = createHash("sha256").update(repository).digest("hex").slice(0, 16);
    const books = directory(directory(root, ".repotown"), "playbooks");
    const dir = directory(books, ".fit"), archive = join(dir, `canvas-${key}.json`);
    if (savedFit(archive, repository)) return "Reusing saved NPC fit";
    const lock = `${archive}.lock`;
    // Multiple sessions can open the same checkout. Recover abandoned locks after a provider restart.
    const previous = stat(lock);
    if (previous && !previous.isFile()) throw new Error("NPC fit lock must be a regular file");
    if (previous && Date.now() - previous.mtimeMs > 15 * 60000) unlinkSync(lock);
    try {
        writeFileSync(lock, "", { flag: "wx", mode: 0o600 });
    } catch (error) {
        if (error.code === "EEXIST") return "NPC fit already running";
        throw error;
    }
    try {
        if (savedFit(archive, repository)) return "Reusing saved NPC fit";
        const gh = ghRunner({ env: { ...env, GH_HOST: host } });
        const read = async args => {
            try {
                return await gh(args);
            } catch (error) {
                throw new Error(`Could not read ${repo} with gh ${args[0]}; check access and quota`, { cause: error });
            }
        };
        const report = await train(repo, run ?? read, now, parseInt(key.slice(0, 8), 16));
        const installed = [];
        for (const book of report.playbooks) {
            const id = `fit.${book.id}`;
            if (install(join(books, `${id}.json`), { ...book, id })) installed.push(id);
        }
        if (!install(archive, { ...report, repository, installed })) throw new Error("Cannot replace an existing NPC fit");
        return `Saved NPC fit in .repotown/playbooks/.fit/canvas-${key}.json (${installed.length} new playbooks)`;
    } finally {
        unlinkSync(lock);
    }
}

if (!isMainThread) parentPort.postMessage(await fitCheckout(workerData));
