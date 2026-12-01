/* ============================================================
   InfiniteGrid — WebGL infinite tile-grid component system
   ------------------------------------------------------------
   Vanilla port of the <InfiniteGrid> component API:

     const grid = new InfiniteGrid(container, cardData, options)
     options = {
       gridCols, gridRows, tileSize, baseCameraZ,
       postProcessParams: { distortionIntensity, vignetteDarkness }
     }
     events: "tilesloaded", "tilehover"

   cardData item: { title, badge, image, description, tags, date }
   Motion: continuous diagonal drift, drag inertia, wheel zoom,
   pointer parallax, barrel distortion + vignette post pass.
   ============================================================ */
"use strict";

/* ---------- tiny mat4 helpers ---------- */
function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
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
    /* barrel / pincushion distortion */
    vec2 duv = v_uv + cc * d * u_dist * 3.0;
    vec3 col = texture2D(u_tex, clamp(duv, 0.001, 0.999)).rgb;
    /* vignette */
    float vig = smoothstep(0.95, 0.2, length(cc) * (1.15 + u_vig));
    col *= mix(1.0, vig, clamp(u_vig * 1.5, 0.0, 1.0));
    /* film grain */
    float g = fract(sin(dot(v_uv + fract(u_time * 0.13), vec2(12.9898, 78.233))) * 43758.5453);
    col += (g - 0.5) * 0.02;
    gl_FragColor = vec4(col, 1.0);
  }`;

/* separating lines — thin white quads drawn in the dark gaps between cubes,
   positioned from the same per-tile loop + uniforms as the tiles, so they
   move 1:1 with the cubes */
const LINE_VS = `
  attribute vec2 a_pos;
  uniform mat4 u_proj;
  uniform vec2 u_offset;
  uniform vec2 u_size;
  uniform float u_camZ;
  varying vec2 v_uv;
  void main(){
    /* 0.02 world behind the tiles: no coplanar z-fighting (the shimmer) */
    vec3 p = vec3(a_pos * u_size + u_offset, -u_camZ - 0.02);
    gl_Position = u_proj * vec4(p, 1.0);
    v_uv = a_pos + 0.5;
  }`;

const LINE_FS = `
  precision mediump float;
  uniform float u_alpha;
  varying vec2 v_uv;
  void main(){
    /* soft edges: mostly solid core with a thin feathered rim (visible AND
       antialiased — hard 3px edges flicker at subpixel offsets) */
    float e = min(min(v_uv.x, 1.0 - v_uv.x), min(v_uv.y, 1.0 - v_uv.y));
    float aa = smoothstep(0.0, 0.06, e);
    gl_FragColor = vec4(vec3(1.0), u_alpha * aa);
  }`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

class InfiniteGrid extends EventTarget {
  constructor(container, cardData, options = {}) {
    super();
    this.container = container;
    this.cardData = cardData;
    this.o = Object.assign(
      { gridCols: 4, gridRows: 4, tileSize: 3, baseCameraZ: 10, driftSpeed: 0.32, fov: 45 },
      options
    );
    this.pp = Object.assign({ distortionIntensity: -0.2, vignetteDarkness: 0 }, options.postProcessParams || {});

    this.canvas = document.createElement("canvas");
    this.canvas.className = "grid-canvas";
    container.appendChild(this.canvas);

    const gl = this.canvas.getContext("webgl", { antialias: true, alpha: false });
    if (!gl) { this.fallback(); return; }
    this.gl = gl;

    /* geometry */
    const quad = new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]);
    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    const postBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, postBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.postBuf = postBuf;

    /* programs */
    this.tileProg = program(gl, TILE_VS, TILE_FS);
    this.postProg = program(gl, POST_VS, POST_FS);
    this.tileU = {
      proj: gl.getUniformLocation(this.tileProg, "u_proj"),
      offset: gl.getUniformLocation(this.tileProg, "u_offset"),
      size: gl.getUniformLocation(this.tileProg, "u_size"),
      camZ: gl.getUniformLocation(this.tileProg, "u_camZ"),
      uvrange: gl.getUniformLocation(this.tileProg, "u_uvrange"),
      tex: gl.getUniformLocation(this.tileProg, "u_tex"),
    };

    /* separating-lines pass — thin quads in the gaps, same transform as tiles */
    this.lineProg = program(gl, LINE_VS, LINE_FS);
    this.lineU = {
      proj: gl.getUniformLocation(this.lineProg, "u_proj"),
      offset: gl.getUniformLocation(this.lineProg, "u_offset"),
      size: gl.getUniformLocation(this.lineProg, "u_size"),
      camZ: gl.getUniformLocation(this.lineProg, "u_camZ"),
      alpha: gl.getUniformLocation(this.lineProg, "u_alpha"),
    };
    this.lineI = 0; this.lineT = 0; this._px = 0; this._py = 0;
    this.lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    this.lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.postU = {
      tex: gl.getUniformLocation(this.postProg, "u_tex"),
      dist: gl.getUniformLocation(this.postProg, "u_dist"),
      vig: gl.getUniformLocation(this.postProg, "u_vig"),
      time: gl.getUniformLocation(this.postProg, "u_time"),
    };

    /* textures */
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    this.textures = [];
    this.loaded = 0;
    this.cardData.forEach((c, i) => this._loadTexture(c.image, i));

    /* motion state */
    this.cam = { x: 0, y: 0, z: this.o.baseCameraZ, zTarget: this.o.baseCameraZ };
    this.vel = { x: 0, y: 0 };
    this.par = { x: 0, y: 0, tx: 0, ty: 0 };
    this.dragging = false;
    this.running = true;
    this.hoverTile = null;
    this.mouseW = { x: 0, y: 0 };

    this._bindEvents();
    this._resize();
    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(container);
    requestAnimationFrame((t) => this._tick(t));
  }

  _loadTexture(src, i) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([10, 10, 10]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures[i] = { tex, ready: false, aspect: 1 };
    const img = new Image();
    img.onload = () => {
      /* bake a 512² POT texture (cover-crop, high-quality resample) so we can
         use mipmaps + anisotropic filtering — keeps tiles crisp instead of
         GPU-magnifying the small source crops */
      const POT = 512;
      const c = document.createElement("canvas");
      c.width = POT; c.height = POT;
      const x = c.getContext("2d");
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = "high";
      const s = Math.max(POT / img.naturalWidth, POT / img.naturalHeight);
      const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
      x.drawImage(img, (POT - dw) / 2, (POT - dh) / 2, dw, dh);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      this.textures[i].ready = true;
      this.textures[i].aspect = 1;
      if (++this.loaded === this.cardData.length) {
        this.dispatchEvent(new CustomEvent("tilesloaded"));
      }
    };
    img.onerror = () => { if (++this.loaded === this.cardData.length) this.dispatchEvent(new CustomEvent("tilesloaded")); };
    img.src = src;
  }

  fallback() {
    this.canvas.remove();
    this.container.classList.add("grid-fallback");
    const strip = document.createElement("div");
    strip.className = "grid-fallback-strip";
    for (let r = 0; r < 2; r++) {
      for (let rep = 0; rep < 2; rep++) {
        this.cardData.forEach((c) => {
          const im = document.createElement("img");
          im.src = c.image;
          strip.appendChild(im);
        });
      }
    }
    this.container.appendChild(strip);
    this.dispatchEvent(new CustomEvent("tilesloaded"));
  }

  setRunning(v) { this.running = v; }

  /* ---------- interaction ---------- */
  _bindEvents() {
    const c = this.canvas;
    c.style.touchAction = "none";
    let lastX = 0, lastY = 0, lastT = 0;
    c.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      lastX = e.clientX; lastY = e.clientY; lastT = performance.now();
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener("pointermove", (e) => {
      const r = c.getBoundingClientRect();
      this.par.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      this.par.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      this._px = e.clientX - r.left;
      this._py = e.clientY - r.top;
      this.lineT = 1;
      if (!this.dragging) return;
      const now = performance.now();
      const dt = Math.max((now - lastT) / 1000, 0.008);
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      const k = this.o.tileSize * 0.0045;
      this.cam.x -= dx * k;
      this.cam.y += dy * k;
      this.vel.x = (-dx * k) / dt;
      this.vel.y = (dy * k) / dt;
      lastX = e.clientX; lastY = e.clientY; lastT = now;
    });
    const up = () => (this.dragging = false);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("pointerleave", () => {
      this.par.tx = 0; this.par.ty = 0;
      this.hoverCard = null;
      this._emitHover(null, 0, 0);
    });
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.cam.zTarget = Math.min(this.o.baseCameraZ * 1.9, Math.max(this.o.baseCameraZ * 0.5, this.cam.zTarget + e.deltaY * 0.006));
    }, { passive: false });
    this.canvas.addEventListener("mousemove", (e) => this._pick(e));
  }

  /* ---------- hover picking ---------- */
  _pick(e) {
    const r = this.canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const halfH = Math.tan((this.o.fov * Math.PI) / 360) * this.cam.z;
    const halfW = halfH * (r.width / r.height);
    let found = null, bestD = Infinity;
    const visible = this._visible || [];
    for (const t of visible) {
      const sx = r.width / 2 + (t.vx / halfW) * (r.width / 2);
      const sy = r.height / 2 - (t.vy / halfH) * (r.height / 2);
      const hw = (t.w / 2 / halfW) * (r.width / 2), hh = (t.h / 2 / halfH) * (r.height / 2);
      if (Math.abs(mx - sx) < hw && Math.abs(my - sy) < hh) {
        const d = Math.abs(mx - sx) + Math.abs(my - sy);
        if (d < bestD) { bestD = d; found = t.card; }
      }
    }
    this.hoverCard = found;
    this._emitHover(found, e.clientX, e.clientY);
  }
  _emitHover(card, x, y) {
    this.dispatchEvent(new CustomEvent("tilehover", { detail: card ? { card, x, y } : null }));
  }

  /* ---------- sizing / fbo ---------- */
  _resize() {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(this.container.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.container.clientHeight * dpr));
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w; this.canvas.height = h;
    const gl = this.gl;
    if (this.fbo) {
      gl.deleteTexture(this.fboTex);
      gl.deleteFramebuffer(this.fbo);
      if (this.fboDepth) gl.deleteRenderbuffer(this.fboDepth);
    }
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
    /* depth attachment so tiles can occlude the line pass */
    this.fboDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.fboDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.fboDepth);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /* ---------- render loop ---------- */
  _tick(now) {
    if (!this.gl) return;
    requestAnimationFrame((t) => this._tick(t));
    if (!this.running || document.hidden) return;
    const t = now * 0.001;
    if (!this._last) this._last = t;
    const dt = Math.min(t - this._last, 0.05);
    this._last = t;

    /* motion integration */
    if (!this.dragging) {
      this.cam.x += (this.vel.x + this.o.driftSpeed) * dt;
      this.cam.y += (this.vel.y + this.o.driftSpeed * 0.55) * dt;
      const decay = Math.exp(-2.4 * dt);
      this.vel.x *= decay; this.vel.y *= decay;
    }
    /* wrap the camera into one lattice period — unbounded drift makes float32
       vertex math lose precision at large magnitudes (visible tile/line shake) */
    {
      const pitch = this.o.tileSize * 1.3;
      const periodX = pitch * this.o.gridCols, periodY = pitch * this.o.gridRows;
      this.cam.x -= Math.floor(this.cam.x / periodX) * periodX;
      this.cam.y -= Math.floor(this.cam.y / periodY) * periodY;
    }
    this.cam.z += (this.cam.zTarget - this.cam.z) * Math.min(1, dt * 5);
    this.par.x += (this.par.tx - this.par.x) * Math.min(1, dt * 2.2);
    this.par.y += (this.par.ty - this.par.y) * Math.min(1, dt * 2.2);
    /* line reveal intensity: quick fade-in near cursor, slower fade-out */
    this.lineI += (this.lineT - this.lineI) * Math.min(1, dt * (this.lineT > this.lineI ? 9 : 3.2));
    const bobX = Math.sin(t * 0.31) * 0.1, bobY = Math.cos(t * 0.23) * 0.07;
    const cx = this.cam.x + bobX + this.par.x * 0.55;
    const cy = this.cam.y + bobY + this.par.y * 0.4;

    this._render(t, cx, cy);
  }

  _render(t, cx, cy) {
    const gl = this.gl;
    const W = this.canvas.width, H = this.canvas.height;
    const aspect = W / H;
    const halfH = Math.tan((this.o.fov * Math.PI) / 360) * this.cam.z;
    const halfW = halfH * aspect;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.012, 0.012, 0.012, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.tileProg);
    gl.uniformMatrix4fv(this.tileU.proj, false, perspective((this.o.fov * Math.PI) / 180, aspect, 0.1, 100));
    gl.uniform1f(this.tileU.camZ, this.cam.z);
    gl.uniform1i(this.tileU.tex, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const loc = gl.getAttribLocation(this.tileProg, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    /* infinite lattice: wrap tile indices around the camera */
    const th = this.o.tileSize;
    const tw = th;                                   // square tiles
    const Sx = tw * 1.3, Sy = th * 1.3;              // lattice pitch
    const ex = this.o.gridCols * Sx, ey = this.o.gridRows * Sy;
    const n0 = Math.floor((cx - halfW) / Sx) - 1, n1 = Math.ceil((cx + halfW) / Sx) + 1;
    const m0 = Math.floor((cy - halfH) / Sy) - 1, m1 = Math.ceil((cy + halfH) / Sy) + 1;
    this._visible = [];

    for (let m = m0; m <= m1; m++) {
      const row = ((m % this.o.gridRows) + this.o.gridRows) % this.o.gridRows;
      for (let n = n0; n <= n1; n++) {
        const col = ((n % this.o.gridCols) + this.o.gridCols) % this.o.gridCols;
        const idx = (row * this.o.gridCols + col) % this.cardData.length;
        const wx = n * Sx, wy = m * Sy;
        const vx = wx - cx, vy = wy - cy;
        if (Math.abs(vx) > halfW + tw || Math.abs(vy) > halfH + th) continue;
        const tex = this.textures[idx];
        if (!tex || !tex.ready) continue;
        const card = this.cardData[idx];
        const tileAspect = tw / th;
        const uvr = tex.aspect > tileAspect ? [tileAspect / tex.aspect, 1] : [1, tex.aspect / tileAspect];
        gl.bindTexture(gl.TEXTURE_2D, tex.tex);
        gl.uniform2f(this.tileU.offset, vx, vy);
        gl.uniform2f(this.tileU.size, tw, th);
        gl.uniform2f(this.tileU.uvrange, uvr[0], uvr[1]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        this._visible.push({ vx, vy, w: tw, h: th, card });
      }
    }

    /* ruled-grid separating lines — thin white lines through every gap,
       revealed near the cursor and fading with distance. Segments are
       centered on the GAP centers (half-pitch offsets) and span corner to
       corner (full pitch) so they connect into continuous lines. */
    if (this.lineI > 0.003) {
      const Sx = tw * 1.3, Sy = th * 1.3;
      const lw = 0.0125; // 50% thinner than the clone default
      const mvx = (this._px / Math.max(this.canvas.clientWidth, 1) - 0.5) * 2 * halfW;
      const mvy = -(this._py / Math.max(this.canvas.clientHeight, 1) - 0.5) * 2 * halfH;
      gl.useProgram(this.lineProg);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniformMatrix4fv(this.lineU.proj, false, perspective((this.o.fov * Math.PI) / 180, aspect, 0.1, 100));
      gl.uniform1f(this.lineU.camZ, this.cam.z);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      const lloc = gl.getAttribLocation(this.lineProg, "a_pos");
      gl.enableVertexAttribArray(lloc);
      gl.vertexAttribPointer(lloc, 2, gl.FLOAT, false, 0, 0);
      const R = 5.2; /* reveal radius around the cursor, world units */
      const n0 = Math.floor((cx - halfW) / Sx) - 1, n1 = Math.ceil((cx + halfW) / Sx) + 1;
      const m0 = Math.floor((cy - halfH) / Sy) - 1, m1 = Math.ceil((cy + halfH) / Sy) + 1;
      for (let m = m0; m <= m1; m++) {
        for (let n = n0; n <= n1; n++) {
          const gx = n * Sx + Sx * 0.5, gy = m * Sy + Sy * 0.5; // gap center
          const vx = gx - cx, vy = gy - cy;
          if (Math.abs(vx) < halfW + lw && Math.abs(vy) < halfH + Sy) {
            const dist = Math.abs(vx - mvx) + Math.abs(vy - mvy);
            if (dist < R) {
              const a = (1 - dist / R) * this.lineI * 0.85;
              gl.uniform2f(this.lineU.offset, vx, vy);
              gl.uniform2f(this.lineU.size, lw, Sy); // corner to corner
              gl.uniform1f(this.lineU.alpha, a);
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }
          }
          const hx = n * Sx + Sx * 0.5, hy = m * Sy + Sy * 0.5; // gap center
          const hx2 = hx - cx, hy2 = hy - cy;
          if (Math.abs(hx2) < halfW + Sx && Math.abs(hy2) < halfH + lw) {
            const dist = Math.abs(hx2 - mvx) + Math.abs(hy2 - mvy);
            if (dist < R) {
              const a = (1 - dist / R) * this.lineI * 0.85;
              gl.uniform2f(this.lineU.offset, hx2, hy2);
              gl.uniform2f(this.lineU.size, Sx, lw); // corner to corner
              gl.uniform1f(this.lineU.alpha, a);
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }
          }
        }
      }
    }

    /* post pass */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.postProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.uniform1i(this.postU.tex, 0);
    gl.uniform1f(this.postU.dist, this.pp.distortionIntensity);
    gl.uniform1f(this.postU.vig, this.pp.vignetteDarkness);
    gl.uniform1f(this.postU.time, t);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.postBuf);
    const ploc = gl.getAttribLocation(this.postProg, "a_pos");
    gl.enableVertexAttribArray(ploc);
    gl.vertexAttribPointer(ploc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}


export default InfiniteGrid;

