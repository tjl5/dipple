// WebGL2 drawing. Holds no musical state: main.js hands it plain numbers every frame.
import { POOL_VS, TEXT_VS, MAX_RIPPLES, GRAIN_FS, SCREEN_VS, DOWN_FS, BLUR_FS, FINAL_FS, MAX_DROPS, MAX_LAYERS, PALETTE_W, PALETTE_ROWS } from './glsl.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.lost = false;
    this.palettes = new Float32Array(PALETTE_W * PALETTE_ROWS * 4);
    this.dropA = new Float32Array(MAX_DROPS * 4);
    this.dropB = new Float32Array(MAX_DROPS * 4);
    this.layers = new Float32Array(MAX_LAYERS * 4);
    this.ripples = new Float32Array(MAX_RIPPLES * 4);
    this.generation = 0;       // goes up when textures were lost and must be made again
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.lost = false; this.onRestore?.(); });
    this.init();
  }

  init() {
    const gl = this.gl;
    // Half-float targets let thousands of faint grains add up. Without them we fall back to 8 bits.
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.pool = this.program(POOL_VS, GRAIN_FS);
    this.text = this.program(TEXT_VS, GRAIN_FS);
    this.generation++;
    this.down = this.program(SCREEN_VS, DOWN_FS);
    this.blur = this.program(SCREEN_VS, BLUR_FS);
    this.final = this.program(SCREEN_VS, FINAL_FS);
    this.paletteTex = this.texture(gl.RGBA32F, PALETTE_W, PALETTE_ROWS, gl.RGBA, gl.FLOAT, this.palettes, gl.NEAREST);
    this.targets = null;
    this.w = this.h = 0;
  }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const name = gl.getActiveUniform(p, i).name;
      u[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  texture(internal, w, h, format, type, data, filter) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  target(w, h) {
    const gl = this.gl;
    const tex = this.hdr ? this.texture(gl.RGBA16F, w, h, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR)
      : this.texture(gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.LINEAR);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }

  resize(w, h) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    if (w === this.w && h === this.h && this.targets) return;
    const gl = this.gl;
    for (const t of this.targets || []) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    this.w = this.canvas.width = w; this.h = this.canvas.height = h;
    const q = (n, d) => Math.max(1, Math.round(n / d));
    this.targets = [this.target(w, h), this.target(q(w, 4), q(h, 4)), this.target(q(w, 8), q(h, 8)), this.target(q(w, 8), q(h, 8))];
  }

  /** Fill one palette row with OKLab values. fn(x in 0..1) -> {lightness, chroma, hue} */
  setPalette(row, fn) {
    const at = row * PALETTE_W * 4, data = this.palettes;
    for (let i = 0; i < PALETTE_W; i++) {
      const c = fn(i / (PALETTE_W - 1)), h = (c.hue * Math.PI) / 180;
      data.set([c.lightness, c.chroma * Math.cos(h), c.chroma * Math.sin(h), 1], at + i * 4);
    }
    if (this.lost) return;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, PALETTE_W, 1, gl.RGBA, gl.FLOAT, data.subarray(at, at + PALETTE_W * 4));
  }

  common(prog, f, item, density) {
    const gl = this.gl, u = prog.u;
    gl.useProgram(prog.p);
    gl.uniform1f(u.uTime, f.time); gl.uniform1f(u.uFlow, f.flow);
    gl.uniform2f(u.uView, this.w, this.h);
    gl.uniform2f(u.uOrigin, item.x, item.y);
    gl.uniform1f(u.uScale, item.scale);
    // Grains get finer on sharp screens, but never smaller than one device pixel.
    gl.uniform1f(u.uGrain, Math.max(1, item.scale * 0.8));
    gl.uniform1f(u.uGain, density);
    gl.uniform1i(u.uPalette, 0);
  }

  drawPool(f, s) {
    const gl = this.gl, u = this.pool.u;
    this.common(this.pool, f, s, (520000 * 1.4) / s.count);
    gl.uniform1fv(u.uW, s.weights);
    for (const k of ['Presence', 'Energy', 'Radius', 'Rings', 'Phase', 'Sway', 'Dim', 'Sat', 'Reveal', 'Motion', 'Activity']) gl.uniform1f(u['u' + k], s[k[0].toLowerCase() + k.slice(1)]);
    const drops = s.drops, nd = Math.min(drops.length, MAX_DROPS);
    for (let i = 0; i < nd; i++) {
      const d = drops[i];
      this.dropA.set([d.x, d.y, d.age, d.strength], i * 4);
      this.dropB.set([d.rings, d.speed, d.decay, d.width], i * 4);
    }
    gl.uniform1i(u.uDropCount, nd);
    gl.uniform4fv(u.uDropA, this.dropA); gl.uniform4fv(u.uDropB, this.dropB);
    const nl = Math.min(s.layers.length, MAX_LAYERS);
    for (let i = 0; i < nl; i++) { const l = s.layers[i]; this.layers.set([l.row, l.progress, l.delay, l.soft], i * 4); }
    gl.uniform1i(u.uLayerCount, nl);
    gl.uniform4fv(u.uLayer, this.layers);
    gl.drawArrays(gl.POINTS, 0, s.count);
  }

  /** Upload sampled letter points once per context and keep the texture on the glyph itself. */
  pointTexture(glyph) {
    if (glyph.tex && glyph.generation === this.generation) return glyph.tex;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE1);
    glyph.tex = this.texture(gl.RG32F, 128, glyph.points.length / 256, gl.RG, gl.FLOAT, glyph.points, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);
    glyph.generation = this.generation;
    return glyph.tex;
  }
  freeGlyph(glyph) { if (glyph.tex && glyph.generation === this.generation) this.gl.deleteTexture(glyph.tex); glyph.tex = null; }

  drawText(f, s) {
    const gl = this.gl, u = this.text.u, tex = this.pointTexture(s.glyph);
    const wanted = s.glyph.area * s.density, count = Math.round(Math.min(60000, wanted * f.quality * Math.min(2, Math.max(1, s.scale))));
    this.common(this.text, f, s, (s.gain * wanted) / count);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u.uPoints, 1); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.uPointCount, s.glyph.points.length / 2);
    gl.uniform1f(u.uSize, s.size); gl.uniform2f(u.uSpan, s.glyph.lo, s.glyph.hi);
    gl.uniform1f(u.uScatter, s.scatter); gl.uniform1f(u.uFade, s.fade ?? 1);
    gl.uniform3fv(u.uGather, s.gather); gl.uniform1f(u.uGatherFar, s.gatherFar);
    gl.uniform4fv(u.uBlow, s.blow || [-1, 0, 1, 0]); gl.uniform2fv(u.uSink, s.sink || [-1, 1]);
    const rip = (s.ripples || []).slice(-MAX_RIPPLES);
    rip.forEach((r, i) => this.ripples.set(r, i * 4));
    gl.uniform1i(u.uRippleCount, rip.length); gl.uniform4fv(u.uRipples, this.ripples);
    gl.uniform2fv(u.uRippleShape, s.rippleShape || [27, 0]);
    gl.uniform4fv(u.uShimmer, s.shimmer); gl.uniform2fv(u.uWave, s.wave || [0, 0]);
    gl.uniform1f(u.uBase, s.base || 0); gl.uniform1f(u.uNoise, s.noise); gl.uniform1f(u.uSpread, s.spread ?? 1);
    gl.uniform1i(u.uRow, s.row); gl.uniform1f(u.uMotion, f.motion);
    gl.drawArrays(gl.POINTS, 0, count);
  }

  /** f: {time, flow, quality, motion, pool?, texts?} with positions in device pixels */
  render(f) {
    if (this.lost) return;
    const gl = this.gl, [main, d4, d8, tmp] = this.targets;
    gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, main.fb);
    gl.viewport(0, 0, main.w, main.h);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    if (f.pool) this.drawPool(f, f.pool);
    for (const t of f.texts || []) this.drawText(f, t);
    gl.disable(gl.BLEND);

    const pass = (prog, src, dst, set) => {
      gl.useProgram(prog.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null);
      gl.viewport(0, 0, dst ? dst.w : this.w, dst ? dst.h : this.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(prog.u.uSrc, 0);
      set(prog.u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    pass(this.down, main, d4, (u) => { gl.uniform2f(u.uTexel, 1 / main.w, 1 / main.h); gl.uniform1f(u.uTone, 1); });
    pass(this.down, d4, d8, (u) => { gl.uniform2f(u.uTexel, 0.5 / d4.w, 0.5 / d4.h); gl.uniform1f(u.uTone, 0); });
    const sigma = 0.022 * Math.max(main.w, main.h * 1.2) / 8;
    pass(this.blur, d8, tmp, (u) => { gl.uniform2f(u.uDir, 1 / d8.w, 0); gl.uniform1f(u.uSigma, sigma); });
    pass(this.blur, tmp, d8, (u) => { gl.uniform2f(u.uDir, 0, 1 / d8.h); gl.uniform1f(u.uSigma, sigma); });
    pass(this.final, main, null, (u) => {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, d8.tex);
      gl.uniform1i(u.uBloom, 1); gl.uniform1f(u.uSeed, (f.time * 61.7) % 97);
      gl.activeTexture(gl.TEXTURE0);
    });
  }
}
