export default class InfiniteGrid extends EventTarget {
  gl: WebGLRenderingContext | null;
  o: Record<string, number> & { gridCols: number; gridRows: number; tileSize: number; baseCameraZ: number; driftSpeed: number; fov: number };
  cam: { x: number; y: number; z: number; zTarget: number };
  hoverCard: unknown;
  cardData: Array<Record<string, unknown>>;
  canvas: HTMLCanvasElement;
  constructor(container: HTMLElement, cardData: Array<Record<string, unknown>>, options?: Record<string, unknown>);
  setRunning(v: boolean): void;
  addEventListener(
    type: "tilesloaded" | "tilehover",
    listener: (e: CustomEvent) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
}
