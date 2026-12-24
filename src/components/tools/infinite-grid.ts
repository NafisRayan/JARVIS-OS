/* InfiniteGrid — WebGL infinite tile lattice.
 *
 *   const grid = new InfiniteGrid(container, cards, options);
 *   grid.addEventListener("tileclick", (e) => e.detail.card);
 *   grid.destroy();
 *
 * Motion: drag with inertia, wheel zoom, pointer parallax, barrel distortion +
 * vignette + grain post pass, cursor-revealed separator lines in the gaps.
 * Events: "tilesloaded", "tileclick" ({ card }).
 * Throws WebGLUnsupportedError when no WebGL context is available. */

export type GridCard = {
  title: string;
  badge: string;
  image: string;
  description: string;
  tags: string[];
  date: string;
};

export type GridOptions = {
  gridCols: number;
  gridRows: number;
  tileSize: number;
  baseCameraZ: number;
  /** World units/sec of idle diagonal drift (0 = still until dragged). */
  driftSpeed: number;
  bobX: number;
  bobY: number;
  fov: number;
  postProcessParams: { distortionIntensity: number; vignetteDarkness: number };
};

export class WebGLUnsupportedError extends Error {
  constructor() {
    super("WebGL is not available");
  }
}

type VisibleTile = { vx: number; vy: number; w: number; h: number; card: GridCard };
type TileTexture = { tex: WebGLTexture; ready: boolean; aspect: number };

/** Lattice pitch as a multiple of tile size — the gap between tiles. */
const PITCH = 1.3;
/** Pointer travel (px) under which a press counts as a tap, not a drag. */
const TAP_SLOP = 6;
/** Separator line width / reveal radius / alpha, in world units. */
const LINE_WIDTH = 0.0125;
const LINE_REVEAL_RADIUS = 3.4;
const LINE_ALPHA = 0.425;
const TEXTURE_SIZE = 512;

function perspective(fovY: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}

const TILE_VS = `
  attribute vec2 a_pos;
  uniform mat4 u_proj;
  uniform vec2 u_offset;
  uniform vec2 u_size;
  uniform float u_camZ;
  varying vec2 v_uv;
  void main(){
    vec3 p = vec3(a_pos * u_size + u_offset, -u_camZ);
    gl_Position = u_proj * vec4(p, 1.0);
    v_uv = a_pos + 0.5;
  }`;

const TILE_FS = `
  precision highp float;
  uniform sampler2D u_tex;
  uniform vec2 u_uvrange;
  varying vec2 v_uv;
  void main(){
    vec2 uv = (v_uv - 0.5) * u_uvrange + 0.5;
    gl_FragColor = texture2D(u_tex, clamp(uv, 0.002, 0.998));
  }`;

const POST_VS = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main(){
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }`;

const POST_FS = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform float u_dist;
  uniform float u_vig;
  uniform float u_time;
  varying vec2 v_uv;
  void main(){
    vec2 cc = v_uv - 0.5;
    float d = dot(cc, cc);
    vec2 duv = v_uv + cc * d * u_dist * 3.0;
    vec3 col = texture2D(u_tex, clamp(duv, 0.001, 0.999)).rgb;
    float vig = smoothstep(0.95, 0.2, length(cc) * (1.15 + u_vig));
    col *= mix(1.0, vig, clamp(u_vig * 1.5, 0.0, 1.0));
    float g = fract(sin(dot(v_uv + fract(u_time * 0.13), vec2(12.9898, 78.233))) * 43758.5453);
    col += (g - 0.5) * 0.02;
    gl_FragColor = vec4(col, 1.0);
  }`;

/* Separator lines share the tile transform so they move 1:1 with the tiles. */
const LINE_FS = `
  precision mediump float;
  uniform float u_alpha;
  varying vec2 v_uv;
  void main(){
    gl_FragColor = vec4(vec3(1.0), u_alpha);
  }`;

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader compile failed");
  return s;
}

function program(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "program link failed");
  return p;
}

export class InfiniteGrid extends EventTarget {
  readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement;
  private readonly cards: GridCard[];
  private o: GridOptions;
  private readonly gl: WebGLRenderingContext;

  private readonly quadBuf: WebGLBuffer;
  private readonly lineBuf: WebGLBuffer;
  private readonly postBuf: WebGLBuffer;
  private readonly tileProg: WebGLProgram;
  private readonly lineProg: WebGLProgram;
  private readonly postProg: WebGLProgram;
  private readonly tileU: Record<"proj" | "offset" | "size" | "camZ" | "uvrange" | "tex", WebGLUniformLocation | null>;
  private readonly lineU: Record<"proj" | "offset" | "size" | "camZ" | "alpha", WebGLUniformLocation | null>;
  private readonly postU: Record<"tex" | "dist" | "vig" | "time", WebGLUniformLocation | null>;

  private fbo: WebGLFramebuffer | null = null;
  private fboTex: WebGLTexture | null = null;
  private fboDepth: WebGLRenderbuffer | null = null;
  private readonly textures: TileTexture[] = [];
  private loaded = 0;

  private readonly cam: { x: number; y: number; z: number; zTarget: number };
  private readonly vel = { x: 0, y: 0 };
  private readonly par = { x: 0, y: 0, tx: 0, ty: 0 };
  private dragging = false;
  private running = true;
  private destroyed = false;
  private visible: VisibleTile[] = [];
  private lineI = 0;
  private lineT = 0;
  private px = 0;
  private py = 0;
  private last = 0;
  private raf = 0;
  private readonly ro: ResizeObserver;
  private readonly abort = new AbortController();

  constructor(container: HTMLElement, cards: GridCard[], options: GridOptions) {
    super();
    this.container = container;
    this.cards = cards;
    this.o = options;

    this.canvas = document.createElement("canvas");
    this.canvas.className = "absolute inset-0 block size-full touch-none";
    const gl = this.canvas.getContext("webgl", { antialias: true, alpha: false });
    if (!gl) throw new WebGLUnsupportedError();
    this.gl = gl;
    container.appendChild(this.canvas);

    this.quadBuf = this.buffer([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]);
    // Lines use a [-1,1] quad: LINE_WIDTH is tuned against this doubled extent.
    this.lineBuf = this.buffer([-1, -1, 1, -1, -1, 1, 1, 1]);
    this.postBuf = this.buffer([-1, -1, 1, -1, -1, 1, 1, 1]);

    this.tileProg = program(gl, TILE_VS, TILE_FS);
    this.lineProg = program(gl, TILE_VS, LINE_FS);
    this.postProg = program(gl, POST_VS, POST_FS);
    const u = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n);
    this.tileU = {
      proj: u(this.tileProg, "u_proj"),
      offset: u(this.tileProg, "u_offset"),
      size: u(this.tileProg, "u_size"),
      camZ: u(this.tileProg, "u_camZ"),
      uvrange: u(this.tileProg, "u_uvrange"),
      tex: u(this.tileProg, "u_tex"),
    };
    this.lineU = {
      proj: u(this.lineProg, "u_proj"),
      offset: u(this.lineProg, "u_offset"),
      size: u(this.lineProg, "u_size"),
      camZ: u(this.lineProg, "u_camZ"),
      alpha: u(this.lineProg, "u_alpha"),
    };
    this.postU = {
      tex: u(this.postProg, "u_tex"),
      dist: u(this.postProg, "u_dist"),
      vig: u(this.postProg, "u_vig"),
      time: u(this.postProg, "u_time"),
    };

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    cards.forEach((c, i) => this.loadTexture(c.image, i));

    this.cam = { x: 0, y: 0, z: options.baseCameraZ, zTarget: options.baseCameraZ };
    this.bindEvents();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  /** Pauses rendering (e.g. while the view is hidden). */
  setRunning(running: boolean) {
    this.running = running;
  }

  /** Applies a new viewport composition (columns/rows/camera distance). */
  setOptions(options: GridOptions) {
    this.o = options;
    this.cam.zTarget = options.baseCameraZ;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.abort.abort();
    const gl = this.gl;
    for (const t of this.textures) gl.deleteTexture(t.tex);
    if (this.fboTex) gl.deleteTexture(this.fboTex);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.fboDepth) gl.deleteRenderbuffer(this.fboDepth);
    for (const b of [this.quadBuf, this.lineBuf, this.postBuf]) gl.deleteBuffer(b);
    for (const p of [this.tileProg, this.lineProg, this.postProg]) gl.deleteProgram(p);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.canvas.remove();
  }

  private buffer(data: number[]): WebGLBuffer {
    const gl = this.gl;
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return b;
  }

  private loadTexture(src: string, i: number) {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([10, 10, 10]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures[i] = { tex, ready: false, aspect: 1 };

    const done = () => {
      if (++this.loaded === this.cards.length) this.dispatchEvent(new Event("tilesloaded"));
    };
    const img = new Image();
    img.onload = () => {
      if (this.destroyed) return;
      // Bake a power-of-two square (cover-crop) so mipmaps + anisotropic
      // filtering keep tiles crisp at every zoom level.
      const c = document.createElement("canvas");
      c.width = TEXTURE_SIZE;
      c.height = TEXTURE_SIZE;
      const x = c.getContext("2d")!;
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = "high";
      const s = Math.max(TEXTURE_SIZE / img.naturalWidth, TEXTURE_SIZE / img.naturalHeight);
      const dw = img.naturalWidth * s;
      const dh = img.naturalHeight * s;
      x.drawImage(img, (TEXTURE_SIZE - dw) / 2, (TEXTURE_SIZE - dh) / 2, dw, dh);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
      if (aniso) {
        gl.texParameterf(
          gl.TEXTURE_2D,
          aniso.TEXTURE_MAX_ANISOTROPY_EXT,
          Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
        );
      }
      this.textures[i].ready = true;
      done();
    };
    img.onerror = done;
    img.src = src;
  }

  private bindEvents() {
    const c = this.canvas;
    const signal = this.abort.signal;
    let lastX = 0;
    let lastY = 0;
    let lastT = 0;
    let downX = 0;
    let downY = 0;
    let moved = 0;

    c.addEventListener(
      "pointerdown",
      (e) => {
        this.dragging = true;
        lastX = downX = e.clientX;
        lastY = downY = e.clientY;
        lastT = performance.now();
        moved = 0;
        c.setPointerCapture(e.pointerId);
      },
      { signal },
    );
    c.addEventListener(
      "pointermove",
      (e) => {
        const r = c.getBoundingClientRect();
        this.par.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        this.par.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
        this.px = e.clientX - r.left;
        this.py = e.clientY - r.top;
        this.lineT = 1;
        if (!this.dragging) {
          c.style.cursor = this.pick(e.clientX, e.clientY) ? "pointer" : "";
          return;
        }
        const now = performance.now();
        const dt = Math.max((now - lastT) / 1000, 0.008);
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY));
        const k = this.o.tileSize * 0.0045;
        this.cam.x -= dx * k;
        this.cam.y += dy * k;
        this.vel.x = (-dx * k) / dt;
        this.vel.y = (dy * k) / dt;
        lastX = e.clientX;
        lastY = e.clientY;
        lastT = now;
      },
      { signal },
    );
    c.addEventListener(
      "pointerup",
      (e) => {
        this.dragging = false;
        if (moved > TAP_SLOP) return;
        const card = this.pick(e.clientX, e.clientY);
        if (card) this.dispatchEvent(new CustomEvent("tileclick", { detail: { card } }));
      },
      { signal },
    );
    c.addEventListener("pointercancel", () => (this.dragging = false), { signal });
    c.addEventListener(
      "pointerleave",
      () => {
        this.par.tx = 0;
        this.par.ty = 0;
      },
      { signal },
    );
    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const base = this.o.baseCameraZ;
        this.cam.zTarget = Math.min(base * 1.9, Math.max(base * 0.5, this.cam.zTarget + e.deltaY * 0.006));
      },
      { passive: false, signal },
    );
  }

  /** Card under a viewport point, or null. */
  private pick(clientX: number, clientY: number): GridCard | null {
    const r = this.canvas.getBoundingClientRect();
    const mx = clientX - r.left;
    const my = clientY - r.top;
    const halfH = Math.tan((this.o.fov * Math.PI) / 360) * this.cam.z;
    const halfW = halfH * (r.width / r.height);
    let found: GridCard | null = null;
    let best = Infinity;
    for (const t of this.visible) {
      const sx = r.width / 2 + (t.vx / halfW) * (r.width / 2);
      const sy = r.height / 2 - (t.vy / halfH) * (r.height / 2);
      const hw = (t.w / 2 / halfW) * (r.width / 2);
      const hh = (t.h / 2 / halfH) * (r.height / 2);
      if (Math.abs(mx - sx) < hw && Math.abs(my - sy) < hh) {
        const d = Math.abs(mx - sx) + Math.abs(my - sy);
        if (d < best) {
          best = d;
          found = t.card;
        }
      }
    }
    return found;
  }

  private resize() {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(this.container.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.container.clientHeight * dpr));
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    const gl = this.gl;
    if (this.fboTex) gl.deleteTexture(this.fboTex);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.fboDepth) gl.deleteRenderbuffer(this.fboDepth);

    this.fboTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
    this.fboDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.fboDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.fboDepth);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private tick(now: number) {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame((t) => this.tick(t));
    if (!this.running || document.hidden) {
      this.last = 0;
      return;
    }
    const t = now * 0.001;
    if (!this.last) this.last = t;
    const dt = Math.min(t - this.last, 0.05);
    this.last = t;

    if (!this.dragging) {
      this.cam.x += (this.vel.x + this.o.driftSpeed) * dt;
      this.cam.y += (this.vel.y + this.o.driftSpeed * 0.55) * dt;
      const decay = Math.exp(-2.4 * dt);
      this.vel.x *= decay;
      this.vel.y *= decay;
    }
    // Wrap the camera into one lattice period: unbounded drift loses float32
    // precision in the vertex math (visible shake).
    const pitch = this.o.tileSize * PITCH;
    const periodX = pitch * this.o.gridCols;
    const periodY = pitch * this.o.gridRows;
    this.cam.x -= Math.floor(this.cam.x / periodX) * periodX;
    this.cam.y -= Math.floor(this.cam.y / periodY) * periodY;
    this.cam.z += (this.cam.zTarget - this.cam.z) * Math.min(1, dt * 5);
    this.par.x += (this.par.tx - this.par.x) * Math.min(1, dt * 2.2);
    this.par.y += (this.par.ty - this.par.y) * Math.min(1, dt * 2.2);
    // Line reveal: quick fade-in near the cursor, slower fade-out.
    this.lineI += (this.lineT - this.lineI) * Math.min(1, dt * (this.lineT > this.lineI ? 9 : 3.2));
    const bobX = Math.sin(t * 0.31) * this.o.bobX;
    const bobY = Math.cos(t * 0.23) * this.o.bobY;
    this.render(t, this.cam.x + bobX + this.par.x * 0.55, this.cam.y + bobY + this.par.y * 0.4);
  }

  private render(t: number, cx: number, cy: number) {
    const gl = this.gl;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const aspect = W / H;
    const halfH = Math.tan((this.o.fov * Math.PI) / 360) * this.cam.z;
    const halfW = halfH * aspect;
    const proj = perspective((this.o.fov * Math.PI) / 180, aspect, 0.1, 100);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(9 / 255, 9 / 255, 9 / 255, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.tileProg);
    gl.uniformMatrix4fv(this.tileU.proj, false, proj);
    gl.uniform1f(this.tileU.camZ, this.cam.z);
    gl.uniform1i(this.tileU.tex, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const loc = gl.getAttribLocation(this.tileProg, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    // Infinite lattice: wrap tile indices around the camera.
    const th = this.o.tileSize;
    const tw = th;
    const Sx = tw * PITCH;
    const Sy = th * PITCH;
    const n0 = Math.floor((cx - halfW) / Sx) - 1;
    const n1 = Math.ceil((cx + halfW) / Sx) + 1;
    const m0 = Math.floor((cy - halfH) / Sy) - 1;
    const m1 = Math.ceil((cy + halfH) / Sy) + 1;
    const { gridCols, gridRows } = this.o;
    this.visible = [];

    for (let m = m0; m <= m1; m++) {
      const row = ((m % gridRows) + gridRows) % gridRows;
      for (let n = n0; n <= n1; n++) {
        const col = ((n % gridCols) + gridCols) % gridCols;
        const idx = (row * gridCols + col) % this.cards.length;
        const vx = n * Sx - cx;
        const vy = m * Sy - cy;
        if (Math.abs(vx) > halfW + tw || Math.abs(vy) > halfH + th) continue;
        const tex = this.textures[idx];
        if (!tex?.ready) continue;
        const uvr = tex.aspect > 1 ? [1 / tex.aspect, 1] : [1, tex.aspect];
        gl.bindTexture(gl.TEXTURE_2D, tex.tex);
        gl.uniform2f(this.tileU.offset, vx, vy);
        gl.uniform2f(this.tileU.size, tw, th);
        gl.uniform2f(this.tileU.uvrange, uvr[0], uvr[1]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        this.visible.push({ vx, vy, w: tw, h: th, card: this.cards[idx] });
      }
    }

    if (this.lineI > 0.003) this.renderLines(proj, cx, cy, halfW, halfH, Sx, Sy, tw, th, n0, n1, m0, m1);

    // Post pass: distortion + vignette + grain onto the screen.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.postProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.uniform1i(this.postU.tex, 0);
    gl.uniform1f(this.postU.dist, this.o.postProcessParams.distortionIntensity);
    gl.uniform1f(this.postU.vig, this.o.postProcessParams.vignetteDarkness);
    gl.uniform1f(this.postU.time, t);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.postBuf);
    const ploc = gl.getAttribLocation(this.postProg, "a_pos");
    gl.enableVertexAttribArray(ploc);
    gl.vertexAttribPointer(ploc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Thin white quads in the gaps between tiles, faded by cursor distance. */
  private renderLines(
    proj: Float32Array,
    cx: number,
    cy: number,
    halfW: number,
    halfH: number,
    Sx: number,
    Sy: number,
    tw: number,
    th: number,
    n0: number,
    n1: number,
    m0: number,
    m1: number,
  ) {
    const gl = this.gl;
    const mvx = (this.px / Math.max(this.canvas.clientWidth, 1) - 0.5) * 2 * halfW;
    const mvy = -(this.py / Math.max(this.canvas.clientHeight, 1) - 0.5) * 2 * halfH;
    gl.useProgram(this.lineProg);
    gl.uniformMatrix4fv(this.lineU.proj, false, proj);
    gl.uniform1f(this.lineU.camZ, this.cam.z);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    const lloc = gl.getAttribLocation(this.lineProg, "a_pos");
    gl.enableVertexAttribArray(lloc);
    gl.vertexAttribPointer(lloc, 2, gl.FLOAT, false, 0, 0);

    const draw = (vx: number, vy: number, w: number, h: number) => {
      const dist = Math.abs(vx - mvx) + Math.abs(vy - mvy);
      if (dist >= LINE_REVEAL_RADIUS) return;
      gl.uniform2f(this.lineU.offset, vx, vy);
      gl.uniform2f(this.lineU.size, w, h);
      gl.uniform1f(this.lineU.alpha, (1 - dist / LINE_REVEAL_RADIUS) * this.lineI * LINE_ALPHA);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    for (let m = m0; m <= m1; m++) {
      for (let n = n0; n <= n1; n++) {
        const vx = n * Sx + Sx * 0.5 - cx; // vertical gap
        const vy = m * Sy - cy;
        if (Math.abs(vx) < halfW + LINE_WIDTH && Math.abs(vy) < halfH + th) draw(vx, vy, LINE_WIDTH, Sy * 0.96);
        const hx = n * Sx - cx; // horizontal gap
        const hy = m * Sy + Sy * 0.5 - cy;
        if (Math.abs(hx) < halfW + tw && Math.abs(hy) < halfH + LINE_WIDTH) draw(hx, hy, Sx * 0.96, LINE_WIDTH);
      }
    }
  }
}
