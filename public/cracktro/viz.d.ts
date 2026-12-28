/// <reference path="./runtime.d.ts" />
export = CracktroViz;
declare global {
/** Data shared by the optional visualization engines, in SVG viewBox units. */
namespace CracktroViz {
  type Point = [number, number];
  interface Size { width?: number; height?: number }
  interface Style {
    id: string;
    label?: string;
    group?: string;
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
    opacity?: number;
    /** Different topology keys fade through a change of representation. */
    topology?: string;
  }
  type Mark = Style & (
    | { kind: "circle"; x: number; y: number; r: number; angles?: [number]; via?: Point[] }
    | { kind: "rect"; x: number; y: number; width: number; height: number; via?: Point[] }
    | { kind: "line"; x1: number; y1: number; x2: number; y2: number }
    | { kind: "polyline" | "polygon"; points: Point[]; pointIds?: string[]; angles?: number[] }
    | { kind: "text"; x: number; y: number; text: string; anchor?: "start" | "middle" | "end"; fontSize?: number; angles?: [number]; via?: Point[] }
  );
  interface Scene {
    width: number;
    height: number;
    summary: string;
    marks: Mark[];
  }
  /** Optional engine declarations augment this registry with their own typed layout. */
  interface Engines {}
  interface Transforms {}
  interface WorkerOptions { signal?: AbortSignal }
  type Operation<K extends keyof Transforms, M extends keyof Transforms[K]> =
    Extract<Transforms[K][M], (...args: never[]) => unknown>;
  type Engine = keyof Engines;
  type Config<K extends Engine> = Parameters<Engines[K]["layout"]>[0];
  type Result<K extends Engine> = ReturnType<Engines[K]["layout"]>;
  const engines: readonly string[];
  type Source = { [K in Engine]: { engine: K; states: readonly Config<K>[] } }[Engine] | { scenes: readonly Scene[] };
  type Output = Source & { host: HTMLElement; progress?: `--${string}` };
  interface View {
    enter(direction: number): void | Promise<void>;
    resume(): void | Promise<void>;
    tick(time: number, frame: CracktroDeck.SlideFrame): void;
    remaining(): number;
    still(): Promise<void>;
    leave(): void;
  }
  function size(config: Size): Required<Size>;
  function id(...parts: (string | number)[]): string;
  function finite(value: number, name: string): number;
  function integer(value: number, name: string, min: number, max: number): number;
  function validate<T extends Scene>(scene: T): T;
  function interpolate(from: Scene, to: Scene, progress: number): Scene;
  function hitTest(scene: Scene, x: number, y: number, tolerance?: number): Mark | undefined;
  function select(scene: Scene, key: string | { id: string; group?: never } | { group: string; id?: never }): Mark[];
  function svg(scene: Scene): SVGSVGElement;
  function compute<K extends Engine>(engine: K, config: Config<K>, options?: WorkerOptions): Promise<Result<K>>;
  function transform<K extends keyof Transforms, M extends keyof Transforms[K]>(engine: K, method: M,
    args: Readonly<Parameters<Operation<K, M>>>, options?: WorkerOptions): Promise<ReturnType<Operation<K, M>>>;
  function mount(host: HTMLElement, source: Source & { progress?: `--${string}` }): View;
  function update(host: HTMLElement, states: readonly Config<Engine>[]): Promise<void>;
  function story(options: CracktroDeck.StepperOptions & {
    host: HTMLElement; scenes: readonly Scene[]; duration?: number;
  }): CracktroDeck.Stepper & { graph: CracktroDeck.SlideGraph };
  function story<K extends Engine>(engine: K, options: CracktroDeck.StepperOptions & {
    host: HTMLElement; states: readonly Config<K>[]; duration?: number;
  }): CracktroDeck.Stepper & { graph: CracktroDeck.SlideGraph };
}
interface Window { CracktroViz?: typeof CracktroViz }
}
