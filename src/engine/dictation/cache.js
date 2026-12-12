// Transformers.js uses the full, revision-specific model URL as its cache key.
// Use ArrayBuffers (including on WebKit) and keep individual IDB records small.
const CHUNK = 16 * 1024 * 1024;

export async function modelCache() {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open("repotown-dictation-models", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  db.onversionchange = () => db.close();

  function transaction(mode, run) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("files", mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || new Error("Model cache transaction failed"));
      try {
        run(tx.objectStore("files"), value => { result = value; });
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  }

  const get = key => transaction("readonly", (store, done) => {
    const request = store.get(key);
    request.onsuccess = () => done(request.result);
  });

  return {
    keys() {
      return transaction("readonly", (store, done) => {
        // Metadata keys are strings; chunk keys are arrays, which sort after them.
        const request = store.getAllKeys(IDBKeyRange.upperBound([]));
        request.onsuccess = () => done(new Set(request.result));
      });
    },
    async match(key) {
      const meta = await get(key);
      if (!meta) return;
      // Let the runtime fill its own buffer without assembling another full
      // copy of the weights in memory.
      let offset = 0;
      const body = new ReadableStream({
        async pull(controller) {
          if (offset === meta.size) return controller.close();
          const chunk = await get([key, offset]);
          if (chunk?.byteLength !== Math.min(CHUNK, meta.size - offset)) throw new Error("Incomplete cached model");
          controller.enqueue(new Uint8Array(chunk));
          offset += chunk.byteLength;
        },
      });
      return new Response(body, { headers: { "Content-Length": String(meta.size), "Content-Type": meta.type } });
    },
    async put(key, response) {
      const bytes = await response.arrayBuffer();
      // Commit the file and its metadata atomically, even if the worker is cancelled.
      return transaction("readwrite", store => {
        store.put({ size: bytes.byteLength, type: response.headers.get("Content-Type") || "application/octet-stream" }, key);
        for (let offset = 0; offset < bytes.byteLength; offset += CHUNK) {
          store.put(bytes.slice(offset, offset + CHUNK), [key, offset]);
        }
      });
    },
  };
}
