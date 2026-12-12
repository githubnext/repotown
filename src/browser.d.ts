declare const RepoTown: typeof import("./engine/index.js");

interface Window {
  town: ReturnType<typeof RepoTown.mount>;
}

interface Document {
  modelContext?: {
    registerTool(tool: object): void | Promise<void>;
    waitForToolsUntil?(registration: Promise<unknown>): void;
  };
}
