// 3D 小零件：地形、水面、建築、樹、車船飛機。所有旅程頁共用。
import * as THREE from './three.min.js?v=4';

const C = new THREE.Color(), V = new THREE.Vector3(), N3 = new THREE.Matrix3();
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b); }

/* ---------- 把很多小零件併成一個網格，手機只要畫一次 ---------- */
const cache = new Map();
const shape = (key, make, open) => { // open：拿掉永遠看不到的底面
  if (open) key += '!'; if (cache.has(key)) return cache.get(key); let g = make(); if (g.index) g = g.toNonIndexed();
  if (open) { const n = g.attributes.normal, keep = []; for (let i = 0; i < n.count; i += 3) if (n.getY(i) > -.98) keep.push(i, i + 1, i + 2); const q = new THREE.BufferGeometry(); for (const k of ['position', 'normal']) { const a = g.attributes[k], o = new Float32Array(keep.length * 3); keep.forEach((v, j) => { o[j * 3] = a.getX(v); o[j * 3 + 1] = a.getY(v); o[j * 3 + 2] = a.getZ(v); }); q.setAttribute(k, new THREE.BufferAttribute(o, 3)); } g.computeBoundingBox(); q.boundingBox = g.boundingBox.clone(); g = q; }
  cache.set(key, g); return g;
};
function rounded(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal;
  const ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const snap = (q, half, inner) => Math.abs(q) > half - 1e-5 ? Math.sign(q) * inner : Math.sign(q) * inner;
    const cx = snap(x, w / 2, ix), cy = snap(y, h / 2, iy), cz = snap(z, d / 2, iz);
    V.set(Math.abs(x) > w / 2 - 1e-5 ? Math.sign(x) : 0, Math.abs(y) > h / 2 - 1e-5 ? Math.sign(y) : 0, Math.abs(z) > d / 2 - 1e-5 ? Math.sign(z) : 0);
    if (V.lengthSq() === 0) V.y = 1; V.normalize();
    p.setXYZ(i, cx + V.x * r, cy + V.y * r, cz + V.z * r); n.setXYZ(i, V.x, V.y, V.z);
  }
  return g;
}
export class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = new THREE.Matrix4(); this.s = []; this.full = 0; }
  open(o) { return !this.full && !(o && (o.rx || o.rz || o.cap)); }
  at(x, y, z, ry = 0, k = 1) { this.s.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(k, k, k))); return this; }
  tilt(rx, ry, rz) { this.full++; this.s.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); return this; }
  end(k = 1) { while (k--) this.m = this.s.pop(); if (!this.s.length) this.full = 0; return this; }
  add(g, color, x = 0, y = 0, z = 0, o = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)), new THREE.Vector3(o.sx || 1, o.sy || 1, o.sz || 1)).premultiply(this.m);
    N3.getNormalMatrix(m); C.set(color);
    const p = g.attributes.position, n = g.attributes.normal; g.boundingBox || g.computeBoundingBox();
    const y0 = g.boundingBox.min.y, yh = Math.max(1e-6, g.boundingBox.max.y - y0), ao = o.ao ?? .2;
    for (let i = 0; i < p.count; i++) {
      const k = 1 - ao * (1 - clamp((p.getY(i) - y0) / yh * 1.6));
      V.fromBufferAttribute(p, i).applyMatrix4(m); this.p.push(V.x, V.y, V.z);
      V.fromBufferAttribute(n, i).applyMatrix3(N3).normalize(); this.n.push(V.x, V.y, V.z);
      this.c.push((C.r * k) ** .4545, (C.g * k) ** .4545, (C.b * k) ** .4545);
    }
    return this;
  }
  // y 一律是底部高度
  box(w, h, d, col, x = 0, y = 0, z = 0, o) { return this.add(shape('box', () => new THREE.BoxGeometry(1, 1, 1), this.open(o)), col, x, y + h / 2, z, { ...o, sx: w, sy: h, sz: d }); }
  rbox(w, h, d, r, col, x = 0, y = 0, z = 0, o) { return this.add(shape(`rb${w},${h},${d},${r}`, () => rounded(w, h, d, r)), col, x, y + h / 2, z, o); }
  cyl(rt, rb, h, col, x = 0, y = 0, z = 0, o = {}) { const s = o.seg || 10; return this.add(shape(`cy${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s), this.open(o)), col, x, y + h / 2, z, o); }
  cone(r, h, col, x = 0, y = 0, z = 0, o = {}) { const s = o.seg || 7; return this.add(shape(`co${s}`, () => { const g = new THREE.ConeGeometry(1, 1, s).toNonIndexed(); g.computeVertexNormals(); return g; }, this.open(o)), col, x, y + h / 2, z, { ...o, sx: r, sy: h, sz: r }); }
  puff(r, col, x = 0, y = 0, z = 0, o = {}) { return this.add(shape('puff', () => new THREE.SphereGeometry(1, 6, 4)), col, x, y, z, { ...o, sx: r * (o.sx || 1), sy: r * (o.sy || 1), sz: r * (o.sz || 1) }); }
  pane(w, h, col, x, y, z, ry) { return this.add(shape('pane', () => new THREE.PlaneGeometry(1, 1)), col, x, y + h / 2, z, { sx: w, sy: h, ry, ao: 0 }); }
  ball(r, col, x = 0, y = 0, z = 0, o = {}) { const d = o.det ?? 1; return this.add(shape(`ba${d}`, () => new THREE.IcosahedronGeometry(1, d)), col, x, y, z, { ...o, sx: r * (o.sx || 1), sy: r * (o.sy || 1), sz: r * (o.sz || 1) }); }
  torus(r, t, col, x = 0, y = 0, z = 0, o = {}) { const a = o.arc || Math.PI * 2; return this.add(shape(`to${r},${t},${a}`, () => new THREE.TorusGeometry(r, t, 6, 28, a)), col, x, y, z, o); }
  roof(w, h, d, col, x = 0, y = 0, z = 0, o) { // 三角屋頂
    return this.add(shape('roof', () => { const A = [-.5, 0, .5], B = [.5, 0, .5], D = [-.5, 0, -.5], E = [.5, 0, -.5], T = [-.5, 1, 0], U = [.5, 1, 0], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([A, B, U, A, U, T, E, D, T, E, T, U, D, A, T, B, E, U].flat(), 3)); g.computeVertexNormals(); return g; }), col, x, y, z, { ...o, sx: w, sy: h, sz: d });
  }
  mesh(mat = litMat()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.n.flatMap((v, i) => i % 3 === 2 ? [v * 127, 0] : [v * 127])), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(this.c.flatMap((v, i) => i % 3 === 2 ? [clamp(v) * 255, 255] : [clamp(v) * 255])), 4, true));
    this.p = this.n = this.c = []; return new THREE.Mesh(g, mat);
  }
}
export const light = { sky: { value: new THREE.Color() }, gnd: { value: new THREE.Color() }, sun: { value: new THREE.Color() }, dir: { value: new THREE.Vector3(0, 1, 0) }, tint: { value: new THREE.Color('#ffffff') } };
const VERT = 'attribute vec3 color;uniform vec3 sky,gnd,sun,dir;', LIT = 'vec3 c=pow(color,vec3(2.2)),N=normalize(mat3(modelMatrix)*normal);vec3 A=c*mix(gnd,sky,N.y*.5+.5),S=c*sun*max(0.,dot(N,dir));';
let lit, glow;
export const litMat = () => lit || (lit = new THREE.ShaderMaterial({ uniforms: light, side: THREE.DoubleSide, vertexShader: VERT + 'varying vec3 o;void main(){' + LIT + 'o=pow(A+S,vec3(.4545));gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 o;void main(){gl_FragColor=vec4(o,1.);}' }));
export const glowMat = () => glow || (glow = new THREE.ShaderMaterial({ uniforms: light, side: THREE.DoubleSide, vertexShader: 'attribute vec3 color;uniform vec3 tint;varying vec3 o;void main(){o=color*tint;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 o;void main(){gl_FragColor=vec4(o,1.);}' }));
export const landMat = (shade, R) => new THREE.ShaderMaterial({ uniforms: { ...light, sh: { value: shade }, R: { value: R } }, vertexShader: VERT + 'uniform float R;varying vec3 a,s;varying vec2 u;void main(){' + LIT + 'a=pow(A+S*.38,vec3(.4545));s=pow(A+S,vec3(.4545));u=vec2(position.x,position.z)/(2.*R)+.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D sh;varying vec3 a,s;varying vec2 u;void main(){gl_FragColor=vec4(mix(a,s,texture2D(sh,u).r),1.);}' });
export const gray = (data, w, h) => { const t = new THREE.DataTexture(data, w, h, THREE.RedFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };

/* ---------- 地圖投影：經緯度 → 場景座標，可把市區放大 ---------- */
export function projector({ lat, lng, km, fish = [], squeeze }) {
  const ky = 110.9, kx = 111.32 * Math.cos(lat * Math.PI / 180);
  const f = fish.map(q => ({ ...q, x: (q.lng - lng) * kx, z: -(q.lat - lat) * ky }));
  return (la, ln) => {
    let x = (ln - lng) * kx, z = -(la - lat) * ky;
    for (const q of f) { const dx = x - q.x, dz = z - q.z, r = Math.hypot(dx, dz) || 1e-6, a = q.a * (1 - Math.exp(-r / q.s)) * Math.exp(-((r / q.l) ** 2)) / r; x += dx * a; z += dz * a; }
    if (squeeze) { const r = Math.hypot(x, z); if (r > squeeze.r) { const k = (squeeze.r + squeeze.a * (1 - Math.exp(-(r - squeeze.r) / squeeze.s))) / r; x *= k; z *= k; } }
    return [x / km, z / km];
  };
}
const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)); return [Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t), t]; };
export const lineDist = (x, z, line) => { let d = 1e9, w = 0; for (let i = 0; i < line.length - 1; i++) { const [q, t] = segDist(x, z, line[i], line[i + 1]); if (q < d) { d = q; w = lerp(line[i][2] || 0, line[i + 1][2] || 0, t); } } return [d, w]; };
export function polyDist(x, z, poly) { // 正數＝陸地
  let d = 1e9, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]; d = Math.min(d, segDist(x, z, a, b)[0]);
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside ? d : -d;
}

/* ---------- 地形：圓盤上的低多邊形地面 ---------- */
export function terrain({ R, cell, height, color, floor = -.35 }) {
  const n = Math.ceil(R / cell / .9) + 1, W = n * 2 + 1, id = new Int32Array(W * W).fill(-1), pos = [], col = [], idx = [], hs = [], r = rng(7);
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    let x = (i + (j & 1 ? .5 : 0)) * cell, z = j * cell * .9; let q = Math.hypot(x, z);
    if (q > R + cell * .95) continue;
    if (q > R - cell * .35) { x *= R / q; z *= R / q; } else { x += (r() - .5) * cell * .35; z += (r() - .5) * cell * .35; }
    const h = Math.max(floor, height(x, z)); id[(j + n) * W + i + n] = pos.length / 3; pos.push(x, h, z); hs.push(h);
  }
  const tri = (a, b, c) => { if (a < 0 || b < 0 || c < 0) return; if (hs[a] <= floor + .02 && hs[b] <= floor + .02 && hs[c] <= floor + .02) return; idx.push(a, b, c); };
  for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) {
    const odd = (j - n) & 1, a = id[j * W + i], b = id[j * W + i + 1], c = id[(j + 1) * W + i], d = id[(j + 1) * W + i + 1];
    if (odd) { tri(a, c, d); tri(a, d, b); } else { tri(a, c, b); tri(b, c, d); }
  }
  return landMesh({ pos: Float32Array.from(pos), idx: Uint32Array.from(idx), color }, R);
}
export function landMesh({ pos, idx, color, tri }, R, shade) { // 每個三角形一個顏色，像剪紙
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g = g.toNonIndexed(); g.computeVertexNormals();
  const p = g.attributes.position, m = g.attributes.normal, n = p.count, col = new Uint8Array(n * 4), out = tri || new Uint8Array(n);
  for (let i = 0; i < n; i += 3) {
    if (!tri) {
      const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      C.set(color(x, z, y, m.getY(i))); const k = .95 + hash(x * 3.1, z * 2.7) * .1; out[i] = clamp((C.r * k) ** .4545) * 255; out[i + 1] = clamp((C.g * k) ** .4545) * 255; out[i + 2] = clamp((C.b * k) ** .4545) * 255;
    }
    for (let q = 0; q < 3; q++) { const o = (i + q) * 4; col[o] = out[i]; col[o + 1] = out[i + 1]; col[o + 2] = out[i + 2]; col[o + 3] = 255; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); const mesh = new THREE.Mesh(g, landMat(shade || gray(new Uint8Array([255]), 1, 1), R)); mesh.userData.raw = { pos, idx, tri: out }; return mesh;
}
export function skirt({ R, bottom, height, land, sea, seg = 180 }) { // 圓盤側面，像切開的蛋糕
  const pos = [], col = [], push = (x, y, z, c, k = 1) => { C.set(c); pos.push(x, y, z); col.push((C.r * k) ** .4545 * 255, (C.g * k) ** .4545 * 255, (C.b * k) ** .4545 * 255, 255); };
  for (let i = 0; i < seg; i++) {
    const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2, ax = Math.cos(a) * R, az = Math.sin(a) * R, bx = Math.cos(b) * R, bz = Math.sin(b) * R;
    const ha = Math.max(0, height(ax * .995, az * .995)), hb = Math.max(0, height(bx * .995, bz * .995)), isLand = ha > .02 || hb > .02;
    const layers = isLand ? [[1, land[0]], [.55, land[1]], [0, land[2]]] : [[1, sea[0]], [.5, sea[1]], [0, sea[2]]];
    let ta = ha, tb = hb;
    for (const [f, c] of [[.62, 0], [.3, 1], [0, 2]]) { const na = bottom + (0 - bottom) * f, nb = na, cc = layers[c][1]; push(ax, ta, az, cc); push(bx, nb, bz, cc, .96); push(ax, na, az, cc, .96); push(ax, ta, az, cc); push(bx, tb, bz, cc); push(bx, nb, bz, cc, .96); ta = na; tb = nb; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(col), 4, true)); g.computeVertexNormals(); return new THREE.Mesh(g, litMat());
}

/* ---------- 水面：靠岸變淺色＋會動的浪花線 ---------- */
export function water({ R, height, sea, shallow, deep, foam = '#ffffff', nshallow = '#1f6f86', ndeep = '#123c5e', size = 160, fall = .55, y = 0 }) {
  const data = sea || new Uint8Array(size * size);
  if (!sea) for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const x = ((i + .5) / size * 2 - 1) * R, z = ((j + .5) / size * 2 - 1) * R, k = j * size + i; data[k] = clamp(-height(x, z) / fall) * 255; }
  const tex = gray(data, size, size);
  const mat = new THREE.ShaderMaterial({
    uniforms: { m: { value: tex }, t: { value: 0 }, n: { value: 0 }, R: { value: R }, a: { value: new THREE.Color(shallow) }, b: { value: new THREE.Color(deep) }, f: { value: new THREE.Color(foam) }, na: { value: new THREE.Color(nshallow) }, nb: { value: new THREE.Color(ndeep) } },
    vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D m;uniform float t,n,R;uniform vec3 a,b,f,na,nb;varying vec2 p;
      void main(){vec2 w=vec2(p.x,-p.y);float d=texture2D(m,w/(2.*R)+.5).r;
        vec3 c=mix(mix(a,na,n),mix(b,nb,n),smoothstep(.0,.95,d));
        float wob=.35+.18*sin(w.x*2.1+w.y*1.3+t*.35)+.12*sin(w.x*-3.7+w.y*4.3-t*.5);
        float band=abs(fract(d*2.6-t*.09+wob*.35)-.5);
        float l=smoothstep(.075,.02,band)*(1.-smoothstep(.3,.82,d));
        l=max(l,(1.-smoothstep(.03,.12,d+wob*.05))*.9);
        float s=smoothstep(1.52,1.72,sin(w.x*1.5+sin(w.y*2.3+t*.2)*1.4+t*.18)+sin(w.y*6.1+sin(w.x*1.1)*1.7-t*.14))*.2*smoothstep(.5,1.,d);
        c=mix(c,mix(f,f*.62,n),clamp(l*.75+s,0.,1.));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(R, 96), mat); mesh.rotation.x = -Math.PI / 2; mesh.position.y = y; mesh.renderOrder = 1; mesh.userData.water = mat; mesh.userData.sea = { data, size }; return mesh;
}
export function blob(R, y, strength = .3) { // 桌面上的柔和影子
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: strength } }, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float k;varying vec2 u;void main(){float d=length(u);gl_FragColor=vec4(.12,.10,.22,k*pow(max(0.,1.-d),1.5));}' });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), mat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = -1; return m;
}

/* ---------- 小模型 ---------- */
export const P = {
  tree(b, x, y, z, k = 1, col = '#4fa866') { b.at(x, y, z, 0, k).cyl(.028, .036, .12, '#8a6244', 0, 0, 0, { seg: 4 }).puff(.145, col, 0, .22, 0, { sy: 1.05 }).end(); },
  pine(b, x, y, z, k = 1, col = '#2f8a5b', snow) { b.at(x, y, z, x * 3, k).cyl(.03, .035, .1, '#7d5a40', 0, 0, 0, { seg: 4 }).cone(.16, .2, col, 0, .07, 0).cone(.125, .18, col, 0, .18, 0).cone(.085, .16, snow ? '#f4fbff' : col, 0, .29, 0).end(); },
  palm(b, x, y, z, k = 1, ry = 0) {
    b.at(x, y, z, ry, k); b.cyl(.024, .032, .34, '#b98a5e', .018, 0, 0, { seg: 5, rz: -.12, ao: 0 }).cyl(.018, .024, .34, '#a87a50', .085, .3, 0, { seg: 5, rz: -.28, ao: 0 });
    const L = shape('leaf', () => { const g = new THREE.BufferGeometry(), A = [0, 0, 0], B = [.17, .035, .062], C = [.17, .035, -.062], D = [.35, -.1, 0], E = [.17, .06, 0]; g.setAttribute('position', new THREE.Float32BufferAttribute([A, B, E, A, E, C, B, D, E, E, D, C].flat(), 3)); g.computeVertexNormals(); return g; });
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; b.add(L, i % 2 ? '#3fae6a' : '#5cc680', .13, .62, 0, { ry: a, ao: 0 }); }
    b.end();
  },
  tower(b, g, x, y, z, w, h, d, col, { ry = 0, win = '#fff2b8', rows, roof } = {}) { // 大樓＋夜裡會亮的窗
    b.at(x, y, z, ry).box(w, h, d, col).box(w * 1.06, .035, d * 1.06, roof || '#ffffff', 0, h, 0).box(w * .3, .06, d * .3, '#d9dde6', w * .15, h + .035, -d * .1).end();
    const n = rows || Math.max(2, Math.round(h / .13)); g.at(x, y, z, ry);
    for (let i = 0; i < n; i++) { const yy = (i + .45) * h / n, q = h / n * .34; g.pane(w * .74, q, win, 0, yy, d / 2 + .004, 0).pane(w * .74, q, win, 0, yy, -d / 2 - .004, Math.PI).pane(d * .74, q, win, w / 2 + .004, yy, 0, Math.PI / 2).pane(d * .74, q, win, -w / 2 - .004, yy, 0, -Math.PI / 2); }
    g.end();
  },
  house(b, x, y, z, w, h, d, wall, roof, ry = 0) { b.at(x, y, z, ry).box(w, h, d, wall).roof(w * 1.15, h * .6, d * 1.25, roof, 0, h, 0).pane(w * .16, h * .5, '#9a6a4a', 0, 0, d / 2 + .006, 0).end(); },
  stall(b, x, y, z, k, a, c = '#ffffff', ry = 0) { b.at(x, y, z, ry, k); for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.cyl(.012, .012, .24, '#a47a55', i * .15, 0, j * .1, { seg: 5 }); b.box(.32, .09, .2, '#e7bd8a', 0, 0, .0); for (let i = 0; i < 5; i++) b.box(.074, .018, .3, i % 2 ? c : a, (i - 2) * .074, .235, .02, { rx: .22, ao: 0 }); b.ball(.028, '#ff8a5c', -.08, .11, .03, { det: 0 }).ball(.028, '#ffd25c', 0, .11, .03, { det: 0 }).ball(.028, '#7ccf7a', .08, .11, .03, { det: 0 }).end(); },
  umbrella(b, x, y, z, k, col) { b.at(x, y, z, 0, k).cyl(.008, .008, .2, '#ffffff', 0, 0, 0, { seg: 5 }).cone(.13, .06, col, 0, .18, 0, { seg: 8 }).box(.07, .02, .16, '#ffffff', .13, 0, .02).end(); },
  cloud(b, k = 1) { b.at(0, 0, 0, 0, k).ball(.3, '#ffffff', 0, 0, 0, { sy: .62, ao: .1 }).ball(.22, '#ffffff', .3, -.03, .02, { sy: .62, ao: .1 }).ball(.2, '#ffffff', -.29, -.04, 0, { sy: .62, ao: .1 }).ball(.18, '#ffffff', .1, .1, .06, { sy: .7, ao: .1 }).end(); },
  car(b, body = '#ff6f7d', o = {}) { // 車頭朝 +z
    b.rbox(.26, .13, .5, .05, body, 0, .06, 0).rbox(.23, .13, .27, .05, o.top || '#ffffff', 0, .17, -.03).box(.2, .075, .012, '#6fc3e8', 0, .195, .106).box(.2, .075, .012, '#6fc3e8', 0, .195, -.166).box(.236, .07, .18, '#6fc3e8', 0, .2, -.03);
    for (const [i, j] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) b.cyl(.058, .058, .05, '#3a3340', i * .125, .035, j * .155, { rz: Math.PI / 2, seg: 12, ao: 0 }).cyl(.026, .026, .054, '#f4efe8', i * .125, .033, j * .155, { rz: Math.PI / 2, seg: 8, ao: 0 });
    b.ball(.022, '#fff3b0', -.08, .13, .25, { det: 0 }).ball(.022, '#fff3b0', .08, .13, .25, { det: 0 });
    if (o.tree) { b.at(0, .33, -.03).tilt(-Math.PI / 2, 0, 0).cyl(.018, .018, .1, '#7d5a40', 0, -.24, 0, { seg: 5 }).cone(.1, .2, '#2f8a5b', 0, -.16, 0).cone(.08, .18, '#37a06a', 0, -.04, 0).cone(.055, .16, '#2f8a5b', 0, .08, 0).end(2).box(.25, .012, .03, '#ffd166', 0, .29, .02); }
    if (o.rack) b.box(.2, .06, .1, '#ffb45c', -.02, .3, -.06).box(.1, .05, .09, '#6fb7ff', .03, .3, .05);
  },
  jeep(b, body = '#ffd34e') { b.rbox(.28, .13, .5, .04, body, 0, .085, 0).box(.26, .02, .2, '#5b4a3e', 0, .215, -.08).box(.24, .11, .014, '#8fd3f0', 0, .215, .06, { rx: -.12 }); for (const i of [-1, 1]) b.cyl(.01, .01, .16, '#4a4048', i * .12, .21, -.17, { seg: 5 }); b.box(.25, .018, .018, '#4a4048', 0, .36, -.17); for (const [i, j] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) b.cyl(.075, .075, .06, '#3a3340', i * .14, .045, j * .16, { rz: Math.PI / 2, seg: 12, ao: 0 }).cyl(.03, .03, .064, '#f4efe8', i * .14, .043, j * .16, { rz: Math.PI / 2, seg: 8, ao: 0 }); b.cyl(.065, .065, .04, '#3a3340', 0, .14, -.27, { rx: Math.PI / 2, seg: 12, ao: 0 }).ball(.024, '#fff8d0', -.08, .17, .25, { det: 0 }).ball(.024, '#fff8d0', .08, .17, .25, { det: 0 }); },
  van(b, body = '#6fc7e8', top = '#ffffff') { b.rbox(.29, .16, .62, .05, body, 0, .06, 0).rbox(.28, .17, .58, .06, top, 0, .2, -.015).box(.286, .08, .42, '#4c6b86', 0, .24, -.03).box(.22, .09, .012, '#8fd3f0', 0, .23, .278); for (const [i, j] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) b.cyl(.06, .06, .05, '#3a3340', i * .135, .035, j * .19, { rz: Math.PI / 2, seg: 12, ao: 0 }).cyl(.026, .026, .054, '#f4efe8', i * .135, .033, j * .19, { rz: Math.PI / 2, seg: 8, ao: 0 }); b.ball(.022, '#fff3b0', -.09, .14, .31, { det: 0 }).ball(.022, '#fff3b0', .09, .14, .31, { det: 0 }); },
  tuktuk(b) { b.rbox(.27, .12, .4, .04, '#3f8fe0', 0, .06, -.04).rbox(.14, .12, .16, .04, '#ffd34e', 0, .06, .2).box(.24, .06, .1, '#ff7a8a', 0, .17, -.12); for (const [i, j] of [[-1, -.2], [1, -.2], [-1, .1], [1, .1]]) b.cyl(.01, .01, .2, '#ffd34e', i * .115, .17, j, { seg: 5 }); b.rbox(.3, .05, .44, .02, '#e2465c', 0, .36, -.05).box(.2, .07, .01, '#9fe0f5', 0, .19, .14); b.cyl(.055, .055, .04, '#3a3340', 0, .03, .24, { rz: Math.PI / 2, seg: 12 }).cyl(.058, .058, .04, '#3a3340', -.13, .03, -.14, { rz: Math.PI / 2, seg: 12 }).cyl(.058, .058, .04, '#3a3340', .13, .03, -.14, { rz: Math.PI / 2, seg: 12 }).ball(.024, '#fff3b0', 0, .15, .29, { det: 0 }); },
  plane(b, tail = '#ff7f9c') { b.ball(.12, '#ffffff', 0, 0, 0, { sz: 3.4, det: 2, ao: .1 }).box(.95, .022, .17, '#eef3f8', 0, -.03, .02, { ao: 0 }).box(.36, .018, .1, '#eef3f8', 0, .03, -.34, { ao: 0 }).box(.022, .2, .13, tail, 0, .05, -.35, { rx: -.25, ao: 0 }).cyl(.035, .035, .12, tail, .2, -.12, .06, { rx: Math.PI / 2, seg: 8 }).cyl(.035, .035, .12, tail, -.2, -.12, .06, { rx: Math.PI / 2, seg: 8 }).box(.13, .035, .03, '#5a86a8', 0, .045, .32, { ao: 0 }); },
  boat(b, hull = '#ff8d6b', sail) { b.ball(.17, hull, 0, .03, 0, { sy: .42, sz: 2, det: 1 }).box(.2, .03, .46, '#fff4e2', 0, .06, 0); if (sail) b.cyl(.01, .01, .5, '#9a7350', 0, .08, 0, { seg: 5 }).cone(.17, .4, sail, 0, .14, -.06, { seg: 3, ry: Math.PI, sz: .2 }); else b.rbox(.16, .1, .22, .03, '#ffffff', 0, .09, -.04).box(.166, .04, .16, '#6fc3e8', 0, .125, -.04); }
};

/* ---------- 靜態場景：平常讀事先算好的檔案（.bin），沒有檔案時才現場產生 ---------- */
export function base({ B, group, R, height, land, sea, side, shadow, seed, extra, sculpt }) {
  const ground = B ? B.ground : (x, z) => Math.max(.01, height(x, z)); let raw = null;
  if (B) {
    const m = (q, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(q.pos, 4)); g.setAttribute('normal', new THREE.BufferAttribute(q.nor, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(q.col, 4, true)); g.setIndex(new THREE.BufferAttribute(q.idx, 1)); const o = new THREE.Mesh(g, mat); o.scale.setScalar(B.unit); o.frustumCulled = false; return o; };
    group.add(landMesh(B.land, R, gray(B.shade, B.shadeN, B.shadeN)), m(B.lit, litMat()), water({ R, sea: B.sea, size: B.seaN, ...sea })); const gl = m(B.glow, glowMat()); group.add(gl);
  } else {
    const b = new Batch(), g = new Batch(), T = terrain({ R, height, ...land }); if (extra) extra(b, g); sculpt(b, g, rng(seed), ground);
    const w = water({ R, height, ...sea }), S = skirt({ R, height, ...side }), L = b.mesh(), G = g.mesh(glowMat()); group.add(T, w, S, L, G); raw = { THREE, land: T, lit: [S, L], glow: G, sea: w.userData.sea, height, R };
  }
  if (shadow) group.add(blob(...shadow)); return { ground, raw };
}
const unzip = async url => { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };
export async function load(url) { // 解開 .bin：座標是整數差分，還原成 GPU 可直接用的陣列
  const buf = await unzip(url), n = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n; o += (4 - o % 4) % 4;
  const take = (T, len) => { o += (4 - o % 4) % 4; const a = new T(buf, o, len); o += len * T.BYTES_PER_ELEMENT; return a; }, sum = a => { for (let i = 1; i < a.length; i++) a[i] += a[i - 1]; return a; };
  const tris = q => { const X = [0, 1, 2].map(() => sum(take(Int16Array, q.nv))), pos = new Int16Array(q.nv * 4); for (let i = 0; i < q.nv; i++) { pos[i * 4] = X[0][i]; pos[i * 4 + 1] = X[1][i]; pos[i * 4 + 2] = X[2][i]; } return pos; }, index = q => { const d = take(Int32Array, q.ni), a = new Uint32Array(q.ni); let p = 0; for (let i = 0; i < q.ni; i++) a[i] = p += d[i]; return a; };
  const mesh = q => { const pos = tris(q), nor = new Int8Array(q.nv * 4), col = new Uint8Array(q.nv * 4).fill(255); for (let k = 0; k < 3; k++) { const a = take(Int8Array, q.nv); for (let i = 0; i < q.nv; i++) nor[i * 4 + k] = a[i]; } for (let k = 0; k < 3; k++) { const a = take(Uint8Array, q.nv); for (let i = 0; i < q.nv; i++) col[i * 4 + k] = a[i]; } return { pos, nor, col, idx: index(q) }; };
  const L = tris(H.land), lp = new Float32Array(H.land.nv * 3); for (let i = 0; i < H.land.nv; i++) for (let k = 0; k < 3; k++) lp[i * 3 + k] = L[i * 4 + k] * H.unit;
  const land = { pos: lp, idx: index(H.land), tri: new Uint8Array(H.land.ni) }, tc = take(Uint8Array, H.land.ni), nt = H.land.ni / 3; for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) land.tri[i * 3 + k] = tc[k * nt + i];
  const lit = mesh(H.lit), glow = mesh(H.glow), sea = take(Uint8Array, H.seaN ** 2), shade = take(Uint8Array, H.shadeN ** 2), hg = take(Int16Array, H.hN ** 2), N = H.hN, R = H.R;
  const ground = (x, z) => { const u = clamp((x / R + 1) / 2) * (N - 1), v = clamp((z / R + 1) / 2) * (N - 1), i = Math.min(N - 2, u | 0), j = Math.min(N - 2, v | 0), a = u - i, b = v - j, q = j * N + i; return lerp(lerp(hg[q], hg[q + 1], a), lerp(hg[q + N], hg[q + N + 1], a), b) * H.unit; };
  return { unit: H.unit, land, lit, glow, sea, seaN: H.seaN, shade, shadeN: H.shadeN, ground };
}
