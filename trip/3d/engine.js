// 3D 旅程地圖引擎：鏡頭、手勢、地標泡泡、路線動畫。每頁載入一次，畫面離開視窗就停。
import * as THREE from './three.min.js';
import { Batch, litMat, clamp, lerp } from './kit.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)'), dark = matchMedia('(prefers-color-scheme: dark)');
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isNight = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : dark.matches; };

export class Stage {
  constructor(world) {
    this.w = world; this.pins = []; this.sel = -1; this.t = 0; this.idle = 0; this.visible = false; this.dirty = 3;
    const el = this.el = document.createElement('div'); el.className = 't3d' + (world.cls ? ' ' + world.cls : ''); el.setAttribute('role', 'group'); el.setAttribute('aria-label', world.label);
    el.innerHTML = `<div class="t3d-sky"></div><canvas aria-hidden="true"></canvas><svg class="t3d-lines" aria-hidden="true"></svg><div class="t3d-pins"></div>
      <div class="t3d-tools"><button type="button" class="t3d-play" aria-pressed="false">▶ 跑一次路線</button><button type="button" class="t3d-reset" aria-label="回到原本角度">↺</button></div>
      <div class="t3d-info" hidden></div><div class="t3d-tip"></div>`;
    const q = s => el.querySelector(s); this.cv = q('canvas'); this.svg = q('svg'); this.pinBox = q('.t3d-pins'); this.info = q('.t3d-info'); this.tip = q('.t3d-tip'); this.playB = q('.t3d-play');
    const r = this.r = new THREE.WebGLRenderer({ canvas: this.cv, antialias: true, alpha: true, powerPreference: 'low-power' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    this.maxPR = Math.min(devicePixelRatio || 1, 2); this.pr = this.maxPR; r.setPixelRatio(this.pr);
    const s = this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(32, 1, .1, 200);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#ffffff', 1); this.sun = new THREE.DirectionalLight('#ffffff', 1); s.add(this.hemi, this.sun, this.sun.target);
    const R = world.R + 1, c = this.sun.shadow.camera; this.sun.position.set(...(world.sun || [-9, 15, 9])); this.sun.castShadow = true; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 50; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -.0012; this.sun.shadow.normalBias = .035; this.sun.shadow.intensity = .62;
    s.add(world.group); this.route = new THREE.Group(); s.add(this.route);
    this.v = { x: 0, y: 0, z: 0, d: 40, a: 0, p: .9 }; this.goal = { ...this.v }; this.home = { ...this.v };
    this.gesture(); this.theme();
    dark.addEventListener('change', () => this.theme()); calm.addEventListener('change', () => this.wake());
    new MutationObserver(() => this.theme()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    new ResizeObserver(() => this.size()).observe(el);
    new IntersectionObserver(e => { this.visible = e[e.length - 1].isIntersecting; this.wake(); }).observe(el);
    document.addEventListener('visibilitychange', () => this.wake());
    this.cv.addEventListener('webglcontextlost', e => { e.preventDefault(); }); this.cv.addEventListener('webglcontextrestored', () => { r.shadowMap.needsUpdate = true; this.wake(); });
    this.playB.onclick = () => this.playing ? this.stop() : this.play();
    q('.t3d-reset').onclick = () => { this.stop(); this.pick(-1); this.goal = { ...this.home }; this.wake(); };
    r.shadowMap.needsUpdate = true; document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { this.sizes = null; this.wake(); });
  }
  theme() {
    const n = this.night = isNight(), w = this.w; this.el.classList.toggle('night', n);
    this.hemi.color.set(n ? '#8fa6e8' : '#ffffff'); this.hemi.groundColor.set(n ? '#3a3560' : '#ffe6cf'); this.hemi.intensity = n ? 1.05 : 1.85;
    this.sun.color.set(n ? '#a9bcff' : '#fff1d8'); this.sun.intensity = n ? 1.15 : 2.25;
    w.group.traverse(o => { if (o.userData.water) o.userData.water.uniforms.n.value = n ? 1 : 0; if (o.userData.glow) o.material.color.set(n ? '#ffffff' : o.userData.glow); });
    w.theme && w.theme(n); this.wake();
  }
  size() { const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return; this.W = w; this.H = h; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`); if (this.pts) this.frame(this.pts, this.opt, true); this.wake(); }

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
    this.stop(); this.sel = -1; this.info.hidden = true; this.tip.textContent = tip || ''; this.tip.hidden = !tip; this.pinBox.innerHTML = ''; this.svg.innerHTML = '';
    this.pins = pins.map((p, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 't3d-pin' + (p.big ? ' big' : ''); b.innerHTML = `<span>${esc(p.e)}</span>${p.label ? `<b>${esc(p.label)}</b>` : ''}${p.n ? `<i>${p.n}</i>` : ''}`; b.setAttribute('aria-label', p.aria || p.label);
      b.onclick = () => { this.stop(); p.go ? p.go() : this.pick(i, true); }; this.pinBox.append(b);
      const l = document.createElementNS('http://www.w3.org/2000/svg', 'line'), c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('r', 3.5); this.svg.append(l, c);
      return { ...p, el: b, line: l, dot: c, y: this.w.ground(p.x, p.z) + .06, sx: null };
    });
    this.setRoute(path, ride); this.playB.hidden = !play || !this.curve; this.frame(frame, opt, jump); this.sizes = null; this.wake();
  }
  setRoute(path, ride) {
    for (const o of [...this.route.children]) { this.route.remove(o); o.geometry && o.geometry.dispose(); } this.curve = null; this.ride = null; this.stopsAt = [];
    if (!path || path.length < 2) return;
    const pts = path.map(p => new THREE.Vector3(p[0], 0, p[1])), curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), L = curve.getLength(), n = Math.max(2, Math.min(900, Math.round(L / .05)));
    const S = curve.getSpacedPoints(n); let ys = S.map(p => this.w.ground(p.x, p.z)); for (let k = 0; k < 6; k++) ys = ys.map((y, i) => Math.max(y, ((ys[i - 1] ?? y) + y + (ys[i + 1] ?? y)) / 3)); S.forEach((p, i) => { p.y = Math.max(ys[i], .0) + .07; });
    this.curve = S; this.len = L;
    const dash = this.w.dash || .17, m = Math.min(420, Math.floor(L / dash)), g = new THREE.CapsuleGeometry(.032 * (this.w.pk || 1), .075 * (this.w.pk || 1), 2, 6); g.rotateX(Math.PI / 2);
    const im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: this.w.routeColor || '#ff4f81' }), Math.max(1, m)), M = new THREE.Object3D(); this.dashes = im; this.dashN = m; im.frustumCulled = false; this.route.add(im); this.layDashes(0);
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    this.stopsAt = this.pins.map(p => { const u0 = p.pi == null ? 0 : cum[p.pi] / (cum[cum.length - 1] || 1); let b = Math.round(u0 * n), bd = 1e9; for (let i = Math.max(0, Math.floor((u0 - .06) * n)); i <= Math.min(n, Math.ceil((u0 + .06) * n)); i++) { const d = (S[i].x - p.x) ** 2 + (S[i].z - p.z) ** 2; if (d < bd - 1e-6) { bd = d; b = i; } } return b / n; });
    if (ride) { this.ride = ride; this.route.add(ride); ride.visible = true; }
    this.u = 0;
  }
  on(u) { const S = this.curve, f = clamp(u) * (S.length - 1), i = Math.min(S.length - 2, Math.floor(f)); return [S[i], S[i + 1], f - i]; }
  layDashes(off) { const M = this._o || (this._o = new THREE.Object3D()); for (let i = 0; i < this.dashN; i++) { const [a, b, k] = this.on(((i + off) % this.dashN) / this.dashN); M.position.lerpVectors(a, b, k); M.lookAt(b.x + (b.x - a.x), b.y + (b.y - a.y), b.z + (b.z - a.z)); M.updateMatrix(); this.dashes.setMatrixAt(i, M.matrix); } this.dashes.instanceMatrix.needsUpdate = true; }

  pick(i, fly) {
    this.sel = i; this.pins.forEach((p, k) => p.el.classList.toggle('on', k === i)); const p = this.pins[i];
    this.info.hidden = !p; this.shift = (this.base || 0) - (p ? 38 : 0); this.el.classList.toggle('picked', !!p); if (p) { this.info.innerHTML = p.html; const b = this.info.querySelector('[data-see]'); if (b) b.onclick = () => p.see(); if (fly) this.goal = { ...this.goal, x: lerp(this.home.x, p.x, .72), z: lerp(this.home.z, p.z, .72), d: Math.max(this.w.near || 7, this.home.d * .62) }; } this.wake();
  }
  play() { if (!this.curve) return; this.playing = true; this.u = 0; this.wait = .2; this.next = 0; this.pick(-1); this.playB.textContent = '⏸ 停止'; this.playB.setAttribute('aria-pressed', 'true'); this.order = this.pins.map((p, i) => i).filter(i => !this.pins[i].skip); this.target = this.stopU(0); this.u = this.target; this.wake(); }
  stopU(k) { return this.stopsAt[this.order[k]]; }
  stop() { if (!this.playing) return; this.playing = false; this.playB.textContent = '▶ 跑一次路線'; this.playB.setAttribute('aria-pressed', 'false'); this.goal = { ...this.home, a: this.goal.a }; this.wake(); }

  gesture() {
    const c = this.cv, P = new Map(); let moved = 0, pinch = 0;
    c.addEventListener('pointerdown', e => { P.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; this.drag = true; try { c.setPointerCapture(e.pointerId); } catch (_) {} this.wake(); });
    c.addEventListener('pointermove', e => {
      const o = P.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; P.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.goal.d = clamp(this.goal.d * pinch / d, this.w.near || 6, this.w.far || 48); pinch = d; }
      else { this.goal.a -= dx * .0085; if (e.pointerType === 'mouse') this.goal.p = clamp(this.goal.p - dy * .006, .35, 1.32); } this.idle = 0; this.wake();
    });
    const up = e => { P.delete(e.pointerId); pinch = 0; if (!P.size) this.drag = false; }; c.addEventListener('pointerup', e => { if (moved < 6 && P.size === 1) { this.stop(); this.pick(-1); } up(e); }); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.goal.d = clamp(this.goal.d * Math.exp(e.deltaY * .004), this.w.near || 6, this.w.far || 48); this.wake(); }, { passive: false });
    c.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  }

  wake() { this.dirty = 40; this.idle = 0; if (!this.raf && this.visible && !document.hidden) { this.last = 0; this.raf = requestAnimationFrame(t => this.tick(t)); } }
  tick(now) {
    this.raf = 0; if (!this.visible || document.hidden || !this.W) return;
    this.half = this.idle > 2.5 && !this.playing; if (this.half && (this.odd = !this.odd)) { this.raf = requestAnimationFrame(t => this.tick(t)); return; } // 沒在操作時降到一半幀數，省電
    const dt = this.last ? Math.min(.05, (now - this.last) / 1000) : .016; this.watch(now); this.last = now; this.step(dt);
    if (!calm.matches || --this.dirty > 0 || this.playing) this.raf = requestAnimationFrame(t => this.tick(t));
  }
  watch(now) { // 手機跑不動就自動降解析度
    if (!this.last) return; const ms = (now - this.last) / (this.half ? 2 : 1); if (ms > 200) return; this.avg = lerp(this.avg ?? 16, ms, .05); this.fr = (this.fr || 0) + 1;
    if (this.fr > 90) { if (this.avg > 30 && this.pr > .9) { this.pr = Math.max(.85, this.pr * .8); this.r.setPixelRatio(this.pr); this.size(); } this.fr = 0; }
  }
  step(dt) {
    const still = calm.matches, g = this.goal, v = this.v; if (!still) this.t += dt; this.idle += dt;
    if (this.playing) this.tour(dt);
    const k = still ? 1 : 1 - Math.exp(-dt * (this.drag ? 16 : 3.6)); for (const q in v) v[q] = lerp(v[q], g[q], k);
    const sway = still || this.drag ? 0 : Math.sin(this.t * .22) * .13; this.sw = lerp(this.sw || 0, sway, .04); const a = v.a + this.sw, sp = Math.sin(v.p), cp = Math.cos(v.p);
    this.cam.position.set(v.x + Math.sin(a) * sp * v.d, v.y + cp * v.d, v.z + Math.cos(a) * sp * v.d); this.cam.lookAt(v.x, v.y, v.z); this.sh = lerp(this.sh ?? this.shift, this.shift, k); this.cam.setViewOffset(this.W, this.H, 0, -this.sh, this.W, this.H); this.cam.updateMatrixWorld();
    this.w.group.traverse(o => { if (o.userData.water) o.userData.water.uniforms.t.value = this.t; });
    this.w.update && this.w.update(this.t, dt, v);
    if (this.curve) {
      if (!still) { this.layDashes((this.t * .9) % 1); if (!this.playing) this.u = (this.u + dt * (this.w.speed || .55) / this.len) % 1; }
      if (this.ride) { const [p, q, f] = this.on(this.u), o = this.ride; o.position.lerpVectors(p, q, f); o.position.y -= .045; const want = Math.atan2(q.x - p.x, q.z - p.z); let d = want - o.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); o.rotation.y += d * (still ? 1 : Math.min(1, dt * 9)); const sc = (this.w.rideK || 1) * clamp(v.d / 16, .55, 1.5); o.scale.setScalar(sc); if (!still) o.position.y += Math.abs(Math.sin(this.t * 9)) * .012; }
    }
    this.r.render(this.scene, this.cam); this.labels(dt);
  }
  tour(dt) {
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) { if (this.next === 0 && this.sel < 0) { this.pick(this.order[0]); this.wait = 1.9; this.next = 1; return; } if (this.next >= this.order.length) { this.stop(); this.pick(-1); return; } this.target = this.stopU(this.next); this.pick(-1); } }
    else { const d = this.target - this.u, m = dt * Math.max(1.6, Math.abs(d) * this.len * 1.1) / this.len; if (Math.abs(d) <= m || calm.matches) { this.u = this.target; this.pick(this.order[this.next]); this.next++; this.wait = calm.matches ? 2.6 : 1.9; } else this.u += Math.sign(d) * m; }
    const [p] = this.on(this.u); this.goal.x = p.x; this.goal.z = p.z; this.goal.d = Math.max(this.w.near || 7, Math.min(this.home.d * .62, this.w.tour || 14));
  }

  /* 地標泡泡：投影到畫面後互相推開，不會疊在一起 */
  labels(dt) {
    const P = this.pins, W = this.W, H = this.H; if (!P.length) return; if (!this.sizes) this.sizes = P.map(p => [p.el.offsetWidth || 40, p.el.offsetHeight || 40]);
    const q = this._v || (this._v = new THREE.Vector3()), low = this.info.hidden ? 8 : this.info.offsetHeight + 14, top = this.playB.hidden ? 14 : 54;
    P.forEach((p, i) => { q.set(p.x, p.y, p.z).project(this.cam); p.ax = (q.x * .5 + .5) * W; p.ay = (-q.y * .5 + .5) * H; p.out = p.ax < -30 || p.ax > W + 30 || p.ay < -30 || p.ay > H + 30; const [w, h] = this.sizes[i]; p.w = w; p.h = h; if (p.sx == null) { p.sx = p.ax; p.sy = p.ay - h * .5 - 16; } p.tx = p.ax; p.ty = p.ay - h * .5 - 16; });
    const on = P.filter(p => !p.out); for (const p of on) { p.nx = lerp(p.sx, p.tx, .25); p.ny = lerp(p.sy, p.ty, .25); }
    for (let it = 0; it < 14; it++) {
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const a = on[i], b = on[j], ox = (a.w + b.w) / 2 + 3 - Math.abs(a.nx - b.nx), oy = (a.h + b.h) / 2 + 3 - Math.abs(a.ny - b.ny); if (ox > 0 && oy > 0) { if (ox < oy * 1.15) { const s = (a.nx <= b.nx ? -1 : 1) * ox * .5; a.nx += s; b.nx -= s; } else { const s = (a.ny <= b.ny ? -1 : 1) * oy * .5; a.ny += s; b.ny -= s; } } }
      for (const p of on) { p.nx = clamp(p.nx, p.w / 2 + 5, W - p.w / 2 - 5); p.ny = clamp(p.ny, p.h / 2 + top, H - p.h / 2 - low); }
    }
    const k = this.settled ? 1 - Math.exp(-dt * 14) : 1; this.settled = true;
    for (const p of P) {
      const hide = p.out; p.el.style.visibility = hide ? 'hidden' : ''; p.line.style.display = p.dot.style.display = hide ? 'none' : ''; if (hide) { p.sx = null; continue; }
      p.sx = lerp(p.sx, p.nx, k); p.sy = lerp(p.sy, p.ny, k); p.el.style.transform = `translate(${(p.sx - p.w / 2).toFixed(1)}px,${(p.sy - p.h / 2).toFixed(1)}px)`;
      p.line.setAttribute('x1', p.sx.toFixed(1)); p.line.setAttribute('y1', p.sy.toFixed(1)); p.line.setAttribute('x2', p.ax.toFixed(1)); p.line.setAttribute('y2', p.ay.toFixed(1)); p.dot.setAttribute('cx', p.ax.toFixed(1)); p.dot.setAttribute('cy', p.ay.toFixed(1));
    }
  }
}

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
export const vehicle = fn => { const b = new Batch(); fn(b); const g = new THREE.Group(); g.add(b.mesh(litMat(), false)); return g; };
export const rowHtml = (rows, see) => { const r = rows[0], more = rows.slice(1, 3); return `<div class="t3d-txt"><small>${esc(r.t || '')}</small><b>${esc(r.e || '')} ${esc(r.a)}</b>${more.map(m => `<small>＋${esc(m.t || '')} ${esc(m.a)}</small>`).join('')}</div><div class="t3d-act">${r.nav || r.map ? `<a href="${esc(r.nav || r.map)}" target="_blank" rel="noopener">${r.nav ? '🧭 導航' : '📍 地圖'}</a>` : ''}${see ? '<button type="button" data-see>看細節 ↓</button>' : ''}</div>`; };
export { esc };
