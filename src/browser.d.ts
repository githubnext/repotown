import type RepoTown from "./engine/index.js";

declare global {
  interface Window {
    town: ReturnType<typeof RepoTown.mount>;
    cracktroDispose?: () => void;
    RepoTown: typeof RepoTown;
    citySim: typeof import("../public/examples/index.js").default;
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
}
