// Saved cities for the city's repo picker (see city.md, Repo picker): one IndexedDB database per published deployment,
// named "repotown-city:<deployment>", holding every repository's city in one object store of JSON values keyed
// "<repo>#<key>". The picker keeps a synthetic city's state under "state" and a public repository's last snapshot
// under "github". IndexedDB is already per origin, so the deployment is the path a Pages project site lives under
// ("/<repo>/" on <owner>.github.io) and the whole origin ("/") elsewhere. openSaved() resolves null when the browser has
// no IndexedDB (private windows, Node), so callers fall back to an unsaved city.
const PREFIX = "repotown-city", STORE = "city", VERSION = 1;
const root = globalThis;

/** The deployment a page belongs to: "/<repo>/" for a project site on <owner>.github.io, else the whole origin "/". */
const deploymentOf = (location = root.location) => {
  const site = /\.github\.io$/i.test(String(location?.hostname || "")) && String(location?.pathname || "/").match(/^\/([^/]+)\//);
  return site ? `/${site[1]}/` : "/";
};

/** The IndexedDB database name for this deployment: options.database, or "repotown-city:<deployment>". */
const dbName = (options = {}) => (options.database ? String(options.database) : `${PREFIX}:${deploymentOf(options.location)}`);

const repoName = (repo, maxKeyLength = 200) => {
  const name = String(repo ?? "").trim();
  if (!name || name.length > maxKeyLength || name.includes("#")) throw new Error("a saved city needs a repository name");
  return name;
};

const done = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
});

/** Opens the deployment's database: resolves { name, run(mode, act), close() }, or null without IndexedDB. */
async function connect(options) {
  const factory = options.indexedDB ?? root.indexedDB;
  if (!factory || typeof factory.open !== "function") return null;
  const name = dbName(options);
  let db;
  try {
    const request = factory.open(name, VERSION);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE); };
    db = await done(request);
  } catch {
    return null;
  }
  const run = (mode, act) => {
    const tx = db.transaction(STORE, mode);
    const committed = mode === "readonly" ? null : new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction failed"));
    });
    const result = done(act(tx.objectStore(STORE)));
    // Start committing queued writes immediately, even when pagehide is the last event.
    if (committed) tx.commit?.();
    return committed ? Promise.all([result, committed]).then(([value]) => value) : result;
  };
  return { name, run, close: () => db.close() };
}

const keysOf = db => db.run("readonly", s => s.getAllKeys()).then(keys => keys.filter(k => typeof k === "string" && k.includes("#")));

/**
 * Opens a repository's saved city in the deployment's database: resolves { name, repo, get(key), put(key, value),
 * delete(key), clear(), close() } (all async; values are cloned as JSON), or null without IndexedDB.
 * Options: { indexedDB (replaces the browser's factory), database (replaces the deployment's database name), location,
 * maxKeyLength (defaults to 200; the synthetic towns database uses longer normalized recipe keys) }.
 */
async function openSaved(repo, options = {}) {
  const name = repoName(repo, options.maxKeyLength), db = await connect(options);
  if (!db) return null;
  const key = k => `${name}#${k}`;
  return {
    name: db.name, repo: name,
    get: k => db.run("readonly", s => s.get(key(k))).then(v => (v === undefined ? null : v)),
    put: (k, value) => db.run("readwrite", s => s.put(JSON.parse(JSON.stringify(value)), key(k))).then(() => undefined),
    delete: k => db.run("readwrite", s => s.delete(key(k))).then(() => undefined),
    async clear() {
      const mine = (await keysOf(db)).filter(k => k.startsWith(key("")));
      if (mine.length) await db.run("readwrite", s => mine.map(k => s.delete(k)).pop());
    },
    close: () => db.close(),
  };
}

/** The repositories saved in this deployment's database, by name; [] without IndexedDB. options as openSaved's. */
async function listSaved(options = {}) {
  const db = await connect(options);
  if (!db) return [];
  try {
    return [...new Set((await keysOf(db)).map(k => k.slice(0, k.lastIndexOf("#"))))].filter(Boolean).sort();
  } catch {
    return [];
  } finally {
    db.close();
  }
}

export { openSaved, listSaved, dbName, deploymentOf };
