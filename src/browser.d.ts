declare const RepoTown: typeof import("./engine/index.js");

interface Window {
  town: ReturnType<typeof RepoTown.mount>;
}

interface Document {
  modelContext?: {
    registerTool(tool: {
      name: string;
      description: string;
      inputSchema: Record<string, unknown>;
      annotations: { readOnlyHint: boolean; untrustedContentHint: boolean };
      execute(input: Record<string, unknown>, request?: { signal: AbortSignal }): Promise<unknown>;
    }, options: { signal: AbortSignal }): void | Promise<void>;
    waitForToolsUntil?(registration: Promise<unknown>): void;
  };
}
