// 3D 旅程地圖引擎：鏡頭、手勢、地標泡泡、路線動畫。離開畫面、捲動頁面、放著 20 秒沒動都會停止繪圖。
import * as THREE from './three.min.js?v=4';
import { Batch, clamp, lerp, light } from './kit.js?v=4';

const calm = matchMedia('(prefers-reduced-motion: reduce)'), dark = matchMedia('(prefers-color-scheme: dark)');
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isNight = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : dark.matches; };

const REST = 20; // 放著幾秒後停止動畫
export class Stage {
  constructor(world) {
    this.w = world; this.pins = []; this.sel = -1; this.t = 0; this.idle = 0; this.visible = false; this.scrolled = -1e9;
    const el = this.el = document.createElement('div'); el.className = 't3d' + (world.cls ? ' ' + world.cls : ''); el.setAttribute('role', 'group'); el.setAttribute('aria-label', world.label);
    el.innerHTML = `<canvas aria-hidden="true"></canvas><div class="t3d-pins"></div>
      <div class="t3d-tools"><button type="button" class="t3d-play" aria-pressed="false">▶ 跑一次路線</button><button type="button" class="t3d-reset" aria-label="回到原本角度">↺</button></div>
      <div class="t3d-info" hidden></div><div class="t3d-tip"></div>`;
    const q = s => el.querySelector(s); this.cv = q('canvas'); this.pinBox = q('.t3d-pins'); this.info = q('.t3d-info'); this.tip = q('.t3d-tip'); this.playB = q('.t3d-play');
    const r = this.r = new THREE.WebGLRenderer({ canvas: this.cv, antialias: true, alpha: true, stencil: false }); r.autoClear = false;
    this.pr = Math.min(devicePixelRatio || 1, 2); r.setPixelRatio(this.pr);
    const s = this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(32, 1, .5, 120); light.dir.value.set(...SUN).normalize();
    s.add(world.group); this.route = new THREE.Group(); s.add(this.route); this.water = []; this.px = [];
    world.group.traverse(o => { if (o.userData.water) this.water.push(o.userData.water.uniforms); if (o.userData.px) this.px.push(o.userData.px); });
    this.leaders(); this.v = { x: 0, y: 0, z: 0, d: 40, a: 0, p: .9 }; this.goal = { ...this.v }; this.home = { ...this.v };
    this.gesture(); this.theme(); this.tickB = t => this.tick(t);
    dark.addEventListener('change', () => this.theme()); calm.addEventListener('change', () => this.wake());
    new MutationObserver(() => this.theme()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    new ResizeObserver(() => this.size()).observe(el);
    new IntersectionObserver(e => { const on = e[e.length - 1].isIntersecting; document.documentElement.classList.toggle('t3d-on', on); if (on !== this.visible) { this.visible = on; this.wake(); } }).observe(el);
    document.addEventListener('visibilitychange', () => this.wake()); addEventListener('scroll', () => { this.scrolled = performance.now(); if (this.visible && !this.raf) this.wake(); }, { passive: true });
    this.cv.addEventListener('webglcontextlost', e => e.preventDefault()); this.cv.addEventListener('webglcontextrestored', () => this.wake());
    this.playB.onclick = () => this.playing ? this.stop() : this.play();
    q('.t3d-reset').onclick = () => { this.stop(); this.pick(-1); this.goal = { ...this.home }; this.wake(); };
    document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { this.sizes = null; this.wake(); });
  }
  ready() { return this.r.compileAsync(this.scene, this.cam).catch(() => {}); } // 著色器在背景編好才顯示，不卡畫面
  theme() {
    const n = this.night = isNight(), w = this.w, set = (u, c, k) => u.value.set(c).multiplyScalar(k / Math.PI); this.el.classList.toggle('night', n);
    set(light.sky, n ? '#8fa6e8' : '#ffffff', n ? 1.05 : 1.85); set(light.gnd, n ? '#3a3560' : '#ffe6cf', n ? 1.05 : 1.85); set(light.sun, n ? '#a9bcff' : '#fff1d8', n ? 1.15 : 2.25);
    const g = new THREE.Color(n ? '#ffffff' : w.glow); g.convertLinearToSRGB(); light.tint.value.copy(g); for (const u of this.water) u.n.value = n ? 1 : 0;
    this.lead.card.value.set(n ? '#332d44' : '#fffdfa').convertLinearToSRGB(); this.lead.pink.value.set(n ? '#ff8fb1' : '#d63d6d').convertLinearToSRGB(); w.theme && w.theme(n); this.wake();
  }
  size(force) { const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h || (w === this.W && h === this.H && !force)) return; this.W = w; this.H = h; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.lead.vp.value.set(w, h); for (const p of this.px) p.value = h * this.pr / Math.tan(this.cam.fov * Math.PI / 360); if (this.pts) this.frame(this.pts, this.opt, true); this.wake(); }

  /* 鏡頭：把一群點剛好裝進畫面 */
  frame(pts, opt = {}, jump) {
    this.pts = pts; this.opt = opt; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, a = opt.a ?? this.w.view.a, p = opt.p ?? this.w.view.p, asp = (this.W || 340) / (this.H || 340), tv0 = Math.tan(this.cam.fov * Math.PI / 360), [mt, mb, mx] = opt.m || [100, 34, 34], tv = tv0 * Math.max(.45, 1 - (mt + mb) / (this.H || 340)), th = tv0 * asp * Math.max(.6, 1 - 2 * mx / (this.W || 340)); this.base = (mt - mb) / 2; this.shift = this.base; let hw = 0, hh = 0;
    for (const q of pts) { const dx = q[0] - cx, dz = q[1] - cz, u = dx * Math.cos(a) - dz * Math.sin(a), v = dx * Math.sin(a) + dz * Math.cos(a); hw = Math.max(hw, Math.abs(u)); hh = Math.max(hh, Math.abs(v) * Math.cos(p)); }
    const d = clamp(Math.max((hw + (opt.pad ?? .3)) / th, (hh + (opt.pad ?? .3)) / tv) * 1.04, opt.min ?? 9, 60);
    this.home = { x: cx, y: opt.y ?? .3, z: cz, d, a, p }; this.goal = { ...this.home }; if (jump || calm.matches) this.v = { ...this.home };
  }
  /* 換一天：pins = [{x,z,e,label,sub,big,go,html}]，path = 路線點 */
  show({ pins, path, ride, frame, opt, tip, play = true }, jump) {
    this.stop(); this.sel = -1; this.info.hidden = true; this.infoH = null; this.tip.textContent = tip || ''; this.tip.hidden = !tip; this.pinBox.innerHTML = '';
    this.pins = pins.map((p, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 't3d-pin' + (p.big ? ' big' : ''); b.innerHTML = `<span>${esc(p.e)}</span>${p.label ? `<b>${esc(p.label)}</b>` : ''}${p.n ? `<i>${p.n}</i>` : ''}`; b.setAttribute('aria-label', p.aria || p.label);
      b.onclick = () => { this.stop(); p.go ? p.go() : this.pick(i, true); }; this.pinBox.append(b);
      return { ...p, el: b, y: this.w.ground(p.x, p.z) + .06, ox: null };
    });
    this.setRoute(path, ride); this.playB.hidden = !play || !this.curve; this.frame(frame, opt, jump); this.sizes = null; this.settled = false; this.wake();
  }
  setRoute(path, ride) {
    for (const o of [...this.route.children]) { this.route.remove(o); if (o.isMesh) o.geometry.dispose(); } this.curve = null; this.ride = null; this.stopsAt = [];
    if (!path || path.length < 2) return;
    const pts = path.map(p => new THREE.Vector3(p[0], 0, p[1])), curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), L = curve.getLength(), n = Math.max(2, Math.min(420, Math.round(L / .07)));
    const S = curve.getSpacedPoints(n); let ys = S.map(p => this.w.ground(p.x, p.z)); for (let k = 0; k < 6; k++) ys = ys.map((y, i) => Math.max(y, ((ys[i - 1] ?? y) + y + (ys[i + 1] ?? y)) / 3)); S.forEach((p, i) => { p.y = Math.max(ys[i], .0) + .07; });
    this.curve = S; this.len = L;
    this.route.add(this.ribbon(S, L, n));
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    this.stopsAt = this.pins.map(p => { const u0 = p.pi == null ? 0 : cum[p.pi] / (cum[cum.length - 1] || 1); let b = Math.round(u0 * n), bd = 1e9; for (let i = Math.max(0, Math.floor((u0 - .06) * n)); i <= Math.min(n, Math.ceil((u0 + .06) * n)); i++) { const d = (S[i].x - p.x) ** 2 + (S[i].z - p.z) ** 2; if (d < bd - 1e-6) { bd = d; b = i; } } return b / n; });
    if (ride) { this.ride = ride; this.route.add(ride); ride.visible = true; }
    this.u = 0;
  }
  on(u) { const S = this.curve, f = clamp(u) * (S.length - 1), i = Math.min(S.length - 2, Math.floor(f)); return [S[i], S[i + 1], f - i]; }
  ribbon(S, L, n) { // 虛線是一條貼地的帶子，流動由顯示卡處理
    const w = .046 * (this.w.pk || 1), pos = new Float32Array((n + 1) * 6), uv = new Float32Array((n + 1) * 4), idx = [];
    for (let i = 0; i <= n; i++) { const a = S[Math.max(0, i - 1)], b = S[Math.min(n, i + 1)], dx = b.x - a.x, dz = b.z - a.z, k = w / (Math.hypot(dx, dz) || 1), p = S[i]; pos.set([p.x - dz * k, p.y, p.z + dx * k, p.x + dz * k, p.y, p.z - dx * k], i * 6); uv.set([i / n * L, -1, i / n * L, 1], i * 4); if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = this.dash || (this.dash = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { t: { value: 0 }, c: { value: new THREE.Color(this.w.routeColor || '#ff4f81').convertLinearToSRGB() }, k: { value: this.w.dash || .17 }, w: { value: w } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float t,k,w;uniform vec3 c;varying vec2 u;void main(){vec2 q=vec2((fract(u.x/k-t)-.5)*k,u.y*w);float h=k*.5*.62-w;float d=length(vec2(max(abs(q.x)-h,0.),q.y));float a=smoothstep(w,w*.72,d);if(a<.02)discard;gl_FragColor=vec4(c,a);}' }));
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 2; return o;
  }
  leaders() { // 泡泡到地點的細線和圓點，和地圖一起畫，不另外動用網頁排版
    this.lead = { vp: { value: new THREE.Vector2(1, 1) }, card: { value: new THREE.Color() }, pink: { value: new THREE.Color() } }; const V = 66, M = 24, g = new THREE.BufferGeometry(); this.lp = new Float32Array(M * V * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.lp, 3).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0); this.lg = g;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: this.lead, vertexShader: 'uniform vec2 vp;varying float k;void main(){k=position.z;gl_Position=vec4(position.x/vp.x*2.-1.,1.-position.y/vp.y*2.,0.,1.);}', fragmentShader: 'uniform vec3 card,pink;varying float k;void main(){gl_FragColor=vec4(k>.5?pink:card,1.);}' })); m.frustumCulled = false; this.over = new THREE.Scene(); this.over.add(m); this.V = V;
    this.ring = Array.from({ length: 11 }, (_, i) => [Math.cos(i / 10 * 6.2832), Math.sin(i / 10 * 6.2832)]);
  }
  pick(i, fly) {
    this.sel = i; this.pins.forEach((p, k) => p.el.classList.toggle('on', k === i)); const p = this.pins[i];
    this.info.hidden = !p; this.infoH = null; this.shift = (this.base || 0) - (p ? 38 : 0); this.el.classList.toggle('picked', !!p); if (p) { this.info.innerHTML = p.html; const b = this.info.querySelector('[data-see]'); if (b) b.onclick = () => p.see(); if (fly) this.goal = { ...this.goal, x: lerp(this.home.x, p.x, .72), z: lerp(this.home.z, p.z, .72), d: Math.max(this.w.near || 7, this.home.d * .62) }; } this.wake();
  }
  play() { if (!this.curve) return; this.playing = true; this.u = 0; this.wait = .2; this.next = 0; this.pick(-1); this.playB.textContent = '⏸ 停止'; this.playB.setAttribute('aria-pressed', 'true'); this.order = this.pins.map((p, i) => i).filter(i => !this.pins[i].skip); this.target = this.stopU(0); this.u = this.target; this.wake(); }
  stopU(k) { return this.stopsAt[this.order[k]]; }
  stop() { if (!this.playing) return; this.playing = false; this.playB.textContent = '▶ 跑一次路線'; this.playB.setAttribute('aria-pressed', 'false'); this.goal = { ...this.home, a: this.goal.a }; this.wake(); }

  gesture() {
    const c = this.cv, P = new Map(); let moved = 0, pinch = 0, last = 0;
    c.addEventListener('pointerdown', e => { P.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; this.drag = true; this.spin = 0; this.goal.a = this.v.a; this.goal.p = this.v.p; last = e.timeStamp; try { c.setPointerCapture(e.pointerId); } catch (_) {} this.wake(); });
    c.addEventListener('pointermove', e => {
      const o = P.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; P.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.v.d = this.goal.d = clamp(this.goal.d * pinch / d, this.w.near || 6, this.w.far || 48); pinch = d; }
      else { const da = -dx * .0085, dt = Math.max(1, e.timeStamp - last) / 1000; last = e.timeStamp; this.v.a = this.goal.a += da; this.spin = lerp(this.spin, da / dt, .35); if (e.pointerType === 'mouse') this.v.p = this.goal.p = clamp(this.goal.p - dy * .006, .35, 1.32); } this.wake();
    });
    const up = e => { P.delete(e.pointerId); pinch = 0; if (!P.size) { this.drag = false; if (e.timeStamp - last > 70 || calm.matches) this.spin = 0; this.spin = clamp(this.spin, -5, 5); } }; c.addEventListener('pointerup', e => { if (moved < 6 && P.size === 1) { this.stop(); this.pick(-1); } up(e); }); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.goal.d = clamp(this.goal.d * Math.exp(e.deltaY * .004), this.w.near || 6, this.w.far || 48); this.wake(); }, { passive: false });
    c.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  }

  wake() { this.idle = 0; if (!this.raf && this.visible && !document.hidden && this.live) { this.last = 0; this.raf = requestAnimationFrame(this.tickB); } }
  tick(now) {
    this.raf = 0; if (!this.visible || document.hidden || !this.W) return;
    if (now - this.scrolled < 110 && !this.drag) { this.last = 0; this.raf = requestAnimationFrame(this.tickB); return; } // 捲動頁面時讓路
    const ms = this.last ? now - this.last : 16; this.last = now; if (ms < 250) this.pace(ms); this.step(Math.min(.05, ms / 1000));
    if (this.playing || this.idle < (calm.matches ? .6 : REST)) this.raf = requestAnimationFrame(this.tickB);
  }
  pace(ms) { // 真的跑不動才降一次解析度；低耗電模式的 30 幀不算
    this.avg = lerp(this.avg ?? 16, ms, .04); if (++this.fr > 100 || !this.fr) { this.fr = 0; if (this.avg > 38 && this.pr > 1) { this.pr = this.pr > 1.5 ? 1.5 : 1; this.r.setPixelRatio(this.pr); this.size(true); this.avg = 16; } }
  }
  step(dt) {
    const still = calm.matches, g = this.goal, v = this.v; this.idle += dt; const ease = clamp((REST - this.idle) / 2.5); if (!still) this.t += dt * (this.playing ? 1 : ease);
    if (this.playing) this.tour(dt);
    if (!this.drag && Math.abs(this.spin) > .01) { g.a += this.spin * dt; v.a += this.spin * dt; this.spin *= Math.exp(-dt * 3.2); this.idle = Math.min(this.idle, 1); }
    const k = still ? 1 : 1 - Math.exp(-dt * 4.2); for (const q in v) v[q] = lerp(v[q], g[q], k); this.sh = lerp(this.sh ?? this.shift, this.shift, k);
    const a = v.a + (still ? 0 : Math.sin(this.t * .22) * .1), sp = Math.sin(v.p), cp = Math.cos(v.p);
    this.cam.position.set(v.x + Math.sin(a) * sp * v.d, v.y + cp * v.d, v.z + Math.cos(a) * sp * v.d); this.cam.lookAt(v.x, v.y, v.z); this.cam.setViewOffset(this.W, this.H, 0, -this.sh, this.W, this.H); this.cam.updateMatrixWorld();
    for (const u of this.water) u.t.value = this.t; this.w.update && this.w.update(this.t, dt, v);
    if (this.curve) {
      if (!still) { this.dash.uniforms.t.value = this.t * .9 % 1; if (!this.playing) this.u = (this.u + dt * ease * (this.w.speed || .55) / this.len) % 1; }
      if (this.ride) { const [p, q, f] = this.on(this.u), o = this.ride; o.position.lerpVectors(p, q, f); o.position.y -= .045; const want = Math.atan2(q.x - p.x, q.z - p.z); let d = want - o.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); o.rotation.y += d * (still ? 1 : Math.min(1, dt * 9)); o.scale.setScalar((this.w.rideK || 1) * clamp(v.d / 16, .55, 1.5)); if (!still) o.position.y += Math.abs(Math.sin(this.t * 9)) * .012; }
    }
    this.labels(dt); this.r.clear(); this.r.render(this.scene, this.cam); this.r.render(this.over, this.cam);
  }
  tour(dt) {
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) { if (this.next === 0 && this.sel < 0) { this.pick(this.order[0]); this.wait = 1.9; this.next = 1; return; } if (this.next >= this.order.length) { this.stop(); this.pick(-1); return; } this.target = this.stopU(this.next); this.pick(-1); } }
    else { const d = this.target - this.u, m = dt * Math.max(1.6, Math.abs(d) * this.len * 1.1) / this.len; if (Math.abs(d) <= m || calm.matches) { this.u = this.target; this.pick(this.order[this.next]); this.next++; this.wait = calm.matches ? 2.6 : 1.9; } else this.u += Math.sign(d) * m; }
    const [p] = this.on(this.u); this.goal.x = p.x; this.goal.z = p.z; this.goal.d = Math.max(this.w.near || 7, Math.min(this.home.d * .62, this.w.tour || 14));
  }

  /* 地標泡泡：緊跟地點，只有「互相推開的偏移」是慢慢變的 */
  labels(dt) {
    const P = this.pins, W = this.W, H = this.H; if (!P.length) { this.lg.setDrawRange(0, 0); return; } if (!this.sizes) this.sizes = P.map(p => [p.el.offsetWidth || 40, p.el.offsetHeight || 40]);
    if (this.infoH == null) this.infoH = this.info.hidden ? 8 : this.info.offsetHeight + 14; const q = this._v || (this._v = new THREE.Vector3()), low = this.infoH, top = this.playB.hidden ? 14 : 54, on = this._on || (this._on = []); on.length = 0;
    P.forEach((p, i) => { q.set(p.x, p.y, p.z).project(this.cam); p.ax = (q.x * .5 + .5) * W; p.ay = (-q.y * .5 + .5) * H; p.out = p.ax < -30 || p.ax > W + 30 || p.ay < -30 || p.ay > H + 30; [p.w, p.h] = this.sizes[i]; p.tx = p.ax; p.ty = p.ay - p.h * .5 - 16; if (p.out) { p.ox = null; return; } p.nx = p.tx + (p.ox || 0) * .8; p.ny = p.ty + (p.oy || 0) * .8; on.push(p); });
    for (let it = 0; it < 10; it++) {
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const a = on[i], b = on[j], ox = (a.w + b.w) / 2 + 3 - Math.abs(a.nx - b.nx), oy = (a.h + b.h) / 2 + 3 - Math.abs(a.ny - b.ny); if (ox > 0 && oy > 0) { if (ox < oy * 1.15) { const s = (a.nx <= b.nx ? -1 : 1) * ox * .5; a.nx += s; b.nx -= s; } else { const s = (a.ny <= b.ny ? -1 : 1) * oy * .5; a.ny += s; b.ny -= s; } } }
      for (const p of on) { p.nx = clamp(p.nx, p.w / 2 + 5, W - p.w / 2 - 5); p.ny = clamp(p.ny, p.h / 2 + top, H - p.h / 2 - low); }
    }
    const k = this.settled ? 1 - Math.exp(-dt * 9) : 1, V = this.V, B = this.lp; this.settled = true; let o = 0;
    const put = (x, y, c) => { B[o++] = x; B[o++] = y; B[o++] = c; }, disc = (x, y, r, c) => { for (let i = 0; i < 10; i++) { put(x, y, c); put(x + this.ring[i][0] * r, y + this.ring[i][1] * r, c); put(x + this.ring[i + 1][0] * r, y + this.ring[i + 1][1] * r, c); } };
    for (const p of P) {
      if (p.out !== p.was) { p.el.style.visibility = p.out ? 'hidden' : ''; p.was = p.out; } if (p.out) continue; const dx = p.nx - p.tx, dy = p.ny - p.ty; if (p.ox == null) { p.ox = dx; p.oy = dy; } else { p.ox = lerp(p.ox, dx, k); p.oy = lerp(p.oy, dy, k); }
      const x = p.tx + p.ox, y = p.ty + p.oy, m = `translate3d(${(x - p.w / 2).toFixed(1)}px,${(y - p.h / 2).toFixed(1)}px,0)`; if (m !== p.m) p.el.style.transform = p.m = m;
      const l = Math.hypot(p.ax - x, p.ay - y) || 1, nx = -(p.ay - y) / l * 1.25, ny = (p.ax - x) / l * 1.25; put(x + nx, y + ny, 0); put(x - nx, y - ny, 0); put(p.ax + nx, p.ay + ny, 0); put(p.ax + nx, p.ay + ny, 0); put(x - nx, y - ny, 0); put(p.ax - nx, p.ay - ny, 0); disc(p.ax, p.ay, 5.2, 0); disc(p.ax, p.ay, 3.2, 1);
    }
    this.lg.setDrawRange(0, o / 3); this.lg.attributes.position.clearUpdateRanges(); this.lg.attributes.position.addUpdateRange(0, o); this.lg.attributes.position.needsUpdate = true;
  }
}
const SUN = [-9, 15, 9];

/* ---------- 沿著道路走：節點＋最短路 ---------- */
export function roads(project, nodes, edges) {
  const X = {}; for (const k in nodes) X[k] = project(...nodes[k]); const adj = {}; const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (const chain of edges) { const c = chain.split(' '); for (let i = 0; i < c.length - 1; i++) { const [a, b] = [c[i], c[i + 1]], d = D(X[a], X[b]); (adj[a] = adj[a] || []).push([b, d]); (adj[b] = adj[b] || []).push([a, d]); } }
  const nearest = p => { let k, d = 1e9; for (const n in X) { const q = D(p, X[n]); if (q < d) { d = q; k = n; } } return k; };
  return (a, b, direct = 1) => {
    if (D(a, b) < direct) return [a, b]; const s = nearest(a), e = nearest(b), dist = { [s]: 0 }, prev = {}, left = new Set(Object.keys(X));
    while (left.size) { let u, m = 1e9; for (const k of left) if ((dist[k] ?? 1e9) < m) { m = dist[k]; u = k; } if (!u || u === e) break; left.delete(u); for (const [v, w] of adj[u] || []) if (m + w < (dist[v] ?? 1e9)) { dist[v] = m + w; prev[v] = u; } }
    const mid = []; for (let k = e; k; k = prev[k]) mid.unshift(X[k]); while (mid.length > 1 && D(a, mid[1]) < D(mid[0], mid[1])) mid.shift(); while (mid.length > 1 && D(b, mid[mid.length - 2]) < D(mid[mid.length - 1], mid[mid.length - 2])) mid.pop();
    return [a, ...mid, b];
  };
}
/* 從行程文字找出地點：places = [[正則, 緯度, 經度]]，找不到就不放圖示，不會亂標；同一個地點只放一個圖示 */
export function dayOf(rows, places, project, way, direct) {
  const pins = [], path = [];
  rows.forEach((r, j) => {
    const text = `${r.a} ${r.q || ''}`, hit = places.find(p => p[0].test(text)); if (!hit || hit[1] == null) return;
    const [x, z] = project(hit[1], hit[2]), last = path[path.length - 1];
    if (!last) path.push([x, z]); else if (Math.hypot(last[0] - x, last[1] - z) > .03) for (const p of way(last, [x, z], direct).slice(1)) { const l = path[path.length - 1]; if (Math.hypot(l[0] - p[0], l[1] - p[1]) > .03) path.push(p); }
    const same = pins.find(p => Math.hypot(p.x - x, p.z - z) < .03); if (same) same.rows.push({ ...r, j }); else pins.push({ x, z, rows: [{ ...r, e: r.e || hit[3], j }], pi: path.length - 1 });
  });
  return { pins, path };
}
export const vehicle = fn => { const b = new Batch(); fn(b); const g = new THREE.Group(); g.add(b.mesh()); return g; };
export const rowHtml = (rows, see) => { const r = rows[0], more = rows.slice(1, 3); return `<div class="t3d-txt"><small>${esc(r.t || '')}</small><b>${esc(r.e || '')} ${esc(r.a)}</b>${more.map(m => `<small>＋${esc(m.t || '')} ${esc(m.a)}</small>`).join('')}</div><div class="t3d-act">${r.nav || r.map ? `<a href="${esc(r.nav || r.map)}" target="_blank" rel="noopener">${r.nav ? '🧭 導航' : '📍 地圖'}</a>` : ''}${see ? '<button type="button" data-see>看細節 ↓</button>' : ''}</div>`; };
export { esc };
