import type RepoTown from "./engine/index.js";

declare global {
  interface Window {
    town: ReturnType<typeof RepoTown.mount>;
    cracktroDispose?: (reason: "leave") => void;
    RepoTown: typeof RepoTown;
    citySim: typeof import("../public/examples/index.js").default;
    RepoTownCanvasLoad?: (event: string) => void;
    RepoTownCanvasLaunch?: Promise<Record<string, string>>;
    /** The title screen in public/landing.js. */
    RepoTownLanding?: {
      boot(): void;
      ready(choices: null | {
        games(): { title: string; pitch: string; icon: SVGElement; href: string | null; status: string }[];
        creative: string;
        levels(): void;
        random(): void;
        soundOn?: boolean;
        sound?(on: boolean): boolean;
      }): void;
      tour(start: () => () => void): void;
      dismiss(): void;
    };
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
