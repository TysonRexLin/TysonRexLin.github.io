// 花蓮聖誕：水晶球裡的北台灣，紅車載著聖誕樹走 國3 → 國5 → 蘇花改。地標位置為示意。
import * as THREE from './three.min.js?v=2';
import { P, base, lineDist, noise, polyDist, projector, rng, smooth } from './kit.js?v=2';
import { roads, vehicle } from './engine.js?v=2';
import { TAIWAN } from './coast.js?v=2';

export default function build(B) {
  const R = 10.9, project = projector({ lat: 24.36, lng: 121.27, km: 10, fish: [{ lat: 23.9765, lng: 121.6125, a: 14, s: 3, l: 30 }] }), at = (la, ln) => project(la, ln);
  const near = TAIWAN.map(p => at(...p)), coast = near.filter((p, i) => { const k = Math.hypot(...p) < R + 4; return k || Math.hypot(...near[(i + 1) % near.length]) < R + 4 || i % 6 === 0; });
  const line = a => a.map(([la, ln, h]) => [...at(la, ln), h]);
  const central = line([[24.56, 121.72, .9], [24.45, 121.58, 1.6], [24.36, 121.44, 2.5], [24.20, 121.36, 2.3], [24.09, 121.32, 2.5], [23.90, 121.26, 2.3], [23.70, 121.20, 2.3], [23.47, 121.05, 2.6], [23.2, 121.0, 2.4]]), snow = line([[24.20, 121.05, 1.1], [24.383, 121.232, 2.7], [24.52, 121.36, 1.9], [24.70, 121.48, 1.4], [24.87, 121.62, 1.0], [25.0, 121.78, .6]]), sea = line([[23.86, 121.555, .45], [23.68, 121.50, .8], [23.45, 121.41, .85], [23.2, 121.35, .8]]), yms = at(25.17, 121.55);
  const lake = at(23.930, 121.507), cliff = line([[24.40, 121.735, .85], [24.30, 121.69, 1.15], [24.20, 121.625, 1.35], [24.12, 121.58, .9]]), tree = [7.15, -4.1];
  const height = (x, z) => {
    const q = Math.hypot(x - tree[0], z - tree[1]), isle = .34 - q * .26; if (q < 1.6 && isle > -.1) return isle;
    const d = polyDist(x, z, coast); if (d < 0) return Math.max(-.5, d * .5 - .02);
    let h = .03 + smooth(0, .3, d) * .11 + smooth(.4, 3, d) * .1; const m = smooth(.08, .8, d), n = .74 + noise(x * 1.7 + 4, z * 1.7) * .46 + noise(x * 4.5, z * 4.5) * .15, G = (l, w) => { const [a, k] = lineDist(x, z, l); return k * Math.exp(-((a / w) ** 2)); };
    h += m * n * Math.max(G(central, 1.15), G(snow, .95), G(cliff, .42), G(sea, .34)); const y = Math.hypot(x - yms[0], z - yms[1]); h += .75 * Math.exp(-((y / .5) ** 2)) * smooth(0, .4, d) * n;
    const c = Math.hypot((x - lake[0]) * .8, z - lake[1]); if (c < .9) { h = h * smooth(.3, .9, c) + .13 * (1 - smooth(.3, .9, c)); h = Math.min(h, (c - .27) * .9); } return h;
  };
  const color = (x, z, y, ny) => {
    if (Math.hypot(x - tree[0], z - tree[1]) < 1.6) return y > .05 ? '#ffffff' : '#e8f3fb'; if (y < .07) return '#f1e2c2'; if (y > 1.85) return '#ffffff'; if (y > 1.4) return noise(x * 2.4, z * 2.4) + (y - 1.4) > .62 ? '#f6fcff' : '#8fc4a8'; if (y > .8) return ny < .6 ? '#5fa583' : '#74b792'; if (y > .4) return '#80c295'; return noise(x * 1.2, z * 1.2) > .58 ? '#a9d8a0' : '#94cf97';
  };
  const group = new THREE.Group(), spa = at(23.497, 121.372), millAt = [[24.325, 120.555], [24.29, 120.535], [24.355, 120.575]].map(p => at(...p)), r = rng(77);
  const { ground, raw } = base({ B, group, R, height, seed: 25, land: { cell: .215, color, floor: -.3 }, sea: { shallow: '#a9ecea', deep: '#5fbbe2', fall: .4, size: 200 }, side: { bottom: -.75, land: ['#d8b48e', '#c79c74', '#b5875f'], sea: ['#5ab9e0', '#4aa9d4', '#3b97c5'] }, sculpt(b, g, r, ground) {
  const Y = (x, z) => ground(x, z) - .02, put = (la, ln) => { const [x, z] = at(la, ln); return [x, Y(x, z), z]; };

  // 水晶球底座＋燈串
  b.cyl(R + .16, R + .16, .5, '#f3c96a', 0, -.95, 0, { seg: 96, ao: 0 }).cyl(R + .34, R + .5, .34, '#d2453f', 0, -1.22, 0, { seg: 96, ao: .1 }).cyl(R + .5, R + 1.02, .95, '#b9332f', 0, -2.16, 0, { seg: 96, ao: .25 }).cyl(R + 1.08, R + 1.08, .2, '#f3c96a', 0, -2.34, 0, { seg: 96, ao: 0 });
  for (let i = 0; i < 44; i++) { const a = (i + .5) / 44 * 6.283; g.ball(.2, ['#ffd34e', '#ff7a7a', '#7fe0a0', '#7cc8ff'][i % 4], Math.cos(a) * (R + .76), -1.56, Math.sin(a) * (R + .76), { ao: 0 }); }
  // 雪松
  let n = 0; const route = line([[24.17, 120.72], [24.55, 120.8], [24.8, 121.18], [25.03, 121.6], [24.86, 121.81], [24.6, 121.84], [24.31, 121.755], [23.98, 121.6], [23.5, 121.37]]);
  for (let i = 0; i < 12000 && n < 430; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * (R - .35), x = Math.cos(a) * q, z = Math.sin(a) * q; if (Math.hypot(x - tree[0], z - tree[1]) < 2) continue; const h = height(x, z); if (h < .13 || h > 1.6 || (h < .34 && r() < .8) || lineDist(x, z, route)[0] < .22 || Math.hypot(x - at(23.977, 121.61)[0], z - at(23.977, 121.61)[1]) < 1.1) continue; P.pine(b, x, h - .03, z, .62 + r() * .5, ['#2f8a5b', '#3f9d6a', '#2a7a55'][n % 3], h > .55 || n % 4 === 0); n++; }
  // 台中、台北、宜蘭
  for (const [la, ln, k, m] of [[24.15, 120.67, 1, 9], [25.04, 121.54, 1.15, 13], [24.79, 121.0, .7, 5], [24.75, 121.755, .6, 5]]) for (let i = 0; i < m; i++) { const [x0, z0] = at(la, ln), a = i * 2.4, q = .11 * Math.sqrt(i) * 1.5, x = x0 + Math.cos(a) * q, z = z0 + Math.sin(a) * q; if (height(x, z) < .08) continue; P.tower(b, g, x, Y(x, z), z, .13, (.2 + r() * .42) * k, .12, ['#fff6ea', '#ffe3d6', '#e8f1ff', '#fff0c4'][i % 4], { ry: r() * .6, win: '#ffe39a' }); }
  { const [x, y, z] = put(25.03, 121.575); b.box(.17, .2, .17, '#8fcfc0', x, y, z); for (let i = 0; i < 6; i++) b.cyl(.105, .075, .14, i % 2 ? '#8fcfc0' : '#a6ddcf', x, y + .2 + i * .14, z, { seg: 4, ry: .785 }); b.cone(.03, .24, '#ffffff', x, y + 1.04, z, { seg: 6 }); g.ball(.03, '#fff0a0', x, y + 1.27, z); }
  // 高美濕地風車（會轉）
  for (const [x, z] of millAt) b.cyl(.018, .032, .62, '#ffffff', x, Y(x, z), z, { seg: 8 });
  // 關西服務區、雪隧口
  { const [x, y, z] = put(24.80, 121.18); b.at(x, y, z + .02, .3).rbox(.52, .14, .26, .03, '#fff6ea').roof(.58, .13, .32, '#d2653f', 0, .14, 0).box(.4, .06, .01, '#7cc3e0', 0, .04, .132).cyl(.012, .012, .34, '#ffffff', .4, 0, .1, { seg: 5 }).box(.13, .13, .02, '#3f8fe0', .4, .3, .1).end(); }
  { const [x, y, z] = put(24.878, 121.79); b.at(x, y, z, 1.9, 1.2).box(.5, .32, .16, '#cfc8d6').cyl(.12, .12, .17, '#4a4458', 0, .0, 0, { rx: Math.PI / 2, seg: 16 }).torus(.125, .022, '#ffffff', 0, .085, .085, { arc: Math.PI }).box(.56, .04, .2, '#ffffff', 0, .32, 0).end(); }
  // 台泥 DAKA：圓筒、廠房、咖啡
  { const [x, y, z] = put(24.306, 121.748); b.at(x - .06, y, z, .4, 1.15); for (let i = 0; i < 3; i++) b.cyl(.085, .085, .42, '#f2eee6', -.24 + i * .175, 0, -.12, { seg: 14 }).cone(.09, .07, '#6fb08a', -.24 + i * .175, .42, -.12, { seg: 14 }); b.rbox(.5, .14, .2, .03, '#ffffff', 0, 0, .13).box(.5, .03, .21, '#6fb08a', 0, .13, .13).box(.4, .06, .01, '#7cc3e0', 0, .04, .232).cyl(.05, .036, .1, '#ffffff', .3, .2, .13, { seg: 12 }).cyl(.052, .052, .02, '#8a5a3c', .3, .295, .13, { seg: 12 }).end(); }
  // 花蓮市：飯店、夜市、貨櫃咖啡、松園、七星潭
  { const [x, y, z] = put(23.9775, 121.6215); b.at(x, y, z, .35).rbox(.36, .52, .2, .03, '#fffdf6').rbox(.4, .06, .24, .02, '#4fae9a', 0, .52, 0).rbox(.5, .12, .3, .03, '#ffe3c8').end(); for (let i = 0; i < 4; i++) g.box(.28, .045, .004, '#ffe39a', x + .102 * Math.sin(.35), y + .16 + i * .09, z + .102 * Math.cos(.35), { ry: .35, ao: 0 }); }
  { const [x, y, z] = put(23.9715, 121.6135); for (let i = 0; i < 6; i++) P.stall(b, x + (i % 3 - 1) * .27, y, z + (i > 2 ? .19 : -.12), .62, ['#e2465c', '#2f9d6a', '#ffc24d'][i % 3], '#ffffff', i > 2 ? 0 : 3.14); for (let i = 0; i < 9; i++) g.ball(.02, ['#ffd25c', '#ff8a7a', '#8fe0a8'][i % 3], x - .42 + i * .105, y + .3 - Math.sin(i / 8 * 3.14) * .06, z + .03, { det: 0, ao: 0 }); }
  { const [x, y, z] = put(23.9497, 121.6095); b.at(x, y, z, .5); [[0, 0, 0, 0], [.02, .1, .02, .5], [-.03, .2, 0, 0], [.02, .3, .02, .5], [0, .4, 0, -.2]].forEach(([X, H, Z, a], i) => b.box(.42, .095, .13, i % 2 ? '#f4f4f0' : '#ffffff', X, H, Z, { ry: a }).box(.1, .06, .134, i % 2 ? '#3f8f68' : '#7cc3e0', X, H + .018, Z, { ry: a, ao: 0 })); b.end(); }
  { const [x, y, z] = put(23.987, 121.6135); P.house(b, x, y, z, .24, .11, .14, '#fff1dc', '#8a5f4a', .2); for (const [i, j] of [[-.22, .05], [.22, -.03], [-.16, -.18], [.13, .2]]) P.pine(b, x + i, Y(x + i, z + j), z + j, .8, '#2a7a55'); }
  { const [x0, z0] = at(24.0290, 121.6300); for (let i = 0; i < 26; i++) { const x = x0 + (r() - .5) * .5, z = z0 + (r() - .5) * .9, h = height(x, z); if (h > -.02 && h < .16) b.ball(.028 + r() * .025, ['#b9bfca', '#d9dde4', '#98a2b0'][i % 3], x, Math.max(.02, h), z, { sy: .6, det: 1 }); } }
  for (const [la, ln, c, f] of [[23.9800, 121.6035, '#ffe9d6', '#e2705f'], [23.9745, 121.6070, '#fff6ea', '#5fae9a'], [23.9755, 121.6105, '#e8f1ff', '#ef8a6b'], [23.9825, 121.6085, '#ffe0e4', '#7fa6d8'], [23.9700, 121.6050, '#fff0c4', '#e2705f'], [23.9850, 121.6040, '#ffffff', '#f0b354'], [23.9680, 121.6090, '#e9f7ee', '#ef8a6b'], [23.9640, 121.6040, '#ffe9d6', '#5fae9a'], [23.9770, 121.5990, '#fff6ea', '#7fa6d8']]) { const [x, y, z] = put(la, ln); P.house(b, x, y, z, .2, .12, .15, c, f, r() * .8 - .2); }
  // 瑞穗溫泉
  { const [x, z] = spa, y = Y(x, z); b.cyl(.27, .29, .07, '#b9a894', x, y, z, { seg: 18 }).cyl(.225, .225, .012, '#f0b84a', x, y + .066, z, { seg: 18, ao: 0 }); for (let i = 0; i < 9; i++) { const a = i * .698; b.ball(.055, i % 2 ? '#c9c2c9' : '#a9a3b0', x + Math.cos(a) * .285, y + .05, z + Math.sin(a) * .285, { sy: .7 }); } P.house(b, x - .46, Y(x - .46, z - .16), z - .16, .3, .15, .2, '#fff1dc', '#8a5f4a', .5); b.ball(.045, '#ffd9bd', x + .06, y + .11, z + .02).box(.06, .016, .05, '#ffffff', x + .06, y + .15, z + .02); }
  // 海上大聖誕樹、禮物、雪人
  { const [x, z] = tree, y = .28; b.cyl(.13, .16, .3, '#7d5a40', x, y - .05, z, { seg: 10 }); [[.98, .85, .2], [.8, .78, .72], [.62, .7, 1.2], [.44, .62, 1.62], [.26, .5, 2.0]].forEach(([q, h, e], i) => b.cone(q, h, i % 2 ? '#2a8a5a' : '#247a50', x, y + e, z, { seg: 14 }).cone(q * .5, h * .5, '#ffffff', x, y + e + h * .505, z, { seg: 14, ao: 0 })); const c = ['#ff6b6b', '#ffd34e', '#7cc8ff', '#ff9fd0', '#fff4c0']; for (let i = 0; i < 46; i++) { const u = i / 46, a = u * 6.283 * 5.2, h = .28 + u * 2.0, q = .95 * (1 - u) + .1; g.ball(.052, c[i % 5], x + Math.cos(a) * q, y + h, z + Math.sin(a) * q, { ao: 0 }); } for (let i = 0; i < 5; i++) g.cone(.075, .2, '#ffe45c', x - Math.sin(i * 1.2566) * .1, y + 2.58 + Math.cos(i * 1.2566) * .1 - .1, z, { rz: i * 1.2566, seg: 4, ao: 0 }); g.ball(.1, '#ffe45c', x, y + 2.58, z, { ao: 0 });
    [[-.75, .62, .3, '#e2465c', '#ffffff'], [-.32, .92, .24, '#4fa8e0', '#ffe45c'], [.5, .86, .28, '#ffc24d', '#e2465c'], [.92, .4, .22, '#8fd3a0', '#ffffff']].forEach(([dx, dz, s, a, d], i) => b.at(x + dx, Math.max(.02, height(x + dx, z + dz)) - .02, z + dz, i * .5).box(s, s * .8, s, a).box(s * 1.03, s * .82, s * .2, d, 0, 0, 0, { ao: 0 }).box(s * .2, s * .82, s * 1.03, d, 0, 0, 0, { ao: 0 }).ball(s * .16, d, -s * .13, s * .88, 0, { sx: 1.4 }).ball(s * .16, d, s * .13, s * .88, 0, { sx: 1.4 }).end());
    b.at(x - 1.12, .06, z + .05, .5).ball(.16, '#ffffff', 0, .12, 0, { det: 2 }).ball(.115, '#ffffff', 0, .33, 0, { det: 2 }).ball(.085, '#ffffff', 0, .49, 0, { det: 2 }).cone(.02, .1, '#ff9a4d', 0, .44, .1, { rx: 1.57, seg: 6 }).ball(.013, '#3a3340', -.03, .52, .075, { det: 0 }).ball(.013, '#3a3340', .03, .52, .075, { det: 0 }).cyl(.09, .09, .02, '#3a3340', 0, .56, 0).cyl(.06, .06, .1, '#3a3340', 0, .57, 0).torus(.095, .025, '#e2465c', 0, .41, 0, { rx: 1.57 }).end(); }
  } });
  const glass = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 1 }, c: { value: new THREE.Color('#ffffff') } }, vertexShader: 'varying vec3 n,v;void main(){vec4 q=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-q.xyz;gl_Position=projectionMatrix*q;}', fragmentShader: 'uniform float k;uniform vec3 c;varying vec3 n,v;void main(){vec3 N=normalize(n),V=normalize(v);float f=pow(1.-abs(dot(N,V)),3.2);float s=smoothstep(.965,.99,dot(N,normalize(vec3(-.52,.62,.58))))*.55+smoothstep(.985,.997,dot(N,normalize(vec3(-.30,.74,.60))))*.4;gl_FragColor=vec4(c,(f*.62+s*.7)*k);}' });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R + .12, 64, 28, 0, Math.PI * 2, 0, Math.PI / 2), glass); dome.renderOrder = 5; dome.position.y = -.45; group.add(dome);
  const mills = millAt.map(([x, z]) => { const y = ground(x, z) - .02, o = vehicle(q => { q.ball(.032, '#ffffff', 0, 0, 0); for (let i = 0; i < 3; i++) q.box(.03, .27, .01, '#ffffff', -Math.sin(i * 2.094) * .14, Math.cos(i * 2.094) * .14 - .135, .02, { rz: i * 2.094, ao: 0 }); }); o.position.set(x, y + .62, z + .03); group.add(o); return o; });

  const obj = fn => { const o = vehicle(fn); group.add(o); return o; };
  const swans = [0, 1].map(i => obj(q => q.ball(.085, '#ffffff', 0, .03, 0, { sy: .6, sz: 1.4 }).cyl(.016, .022, .12, '#ffffff', 0, .06, .09, { rx: .25, seg: 6 }).ball(.03, '#ffffff', 0, .185, .125).cone(.012, .05, '#ff9a4d', 0, .16, .165, { rx: 1.57, seg: 5 }).ball(.05, i ? '#ff9fc0' : '#7cc8ff', 0, .08, -.02, { sy: .7 })));
  const steam = [0, 1, 2, 3, 4].map(() => { const o = obj(q => q.ball(.07, '#ffffff', 0, 0, 0, { ao: 0 })); o.children[0].material = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .6, depthWrite: false }); return o; });
  const whale = obj(q => q.ball(.22, '#6aa3cf', 0, 0, 0, { sz: 1.7, sy: .85, det: 2 }).ball(.19, '#eef6fb', 0, -.06, .05, { sz: 1.6, sy: .7, det: 2 }).ball(.13, '#5b93c0', -.1, .09, -.42, { sy: .25, sz: .7, ry: .6 }).ball(.13, '#5b93c0', .1, .09, -.42, { sy: .25, sz: .7, ry: -.6 }).ball(.02, '#2c3550', -.18, .02, .2, { det: 0 }).ball(.02, '#2c3550', .18, .02, .2, { det: 0 })), wp = [6.6, 3.2];
  const boat = obj(q => P.boat(q, '#e2465c')), clouds = [[-1.2, 4.0, -1.5, 1.1], [1.6, 4.3, 2.2, .9], [-4.2, 3.7, 3.2, 1]].map(([x, y, z, k]) => { const o = obj(q => P.cloud(q, k)); o.userData = { x, y, z }; return o; });
  // 球裡的雪
  const N = 420, sp = new Float32Array(N * 3), sd = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * (R - .7), top = Math.sqrt(Math.max(1, (R - .3) ** 2 - q * q)) - .6; sp.set([Math.cos(a) * q, Math.min(8.5, top), Math.sin(a) * q], i * 3); sd.set([r(), .28 + r() * .35, i], i * 3); }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); fg.setAttribute('s', new THREE.BufferAttribute(sd, 3));
  const flakes = new THREE.Points(fg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, px: { value: 1 } }, vertexShader: 'attribute vec3 s;uniform float t,px;void main(){float h=1.-fract(t*s.y/position.y+s.x);vec4 q=modelViewMatrix*vec4(position.x+sin(t*.6+s.z)*.14,h*position.y,position.z+cos(t*.5+s.z*1.3)*.14,1.);gl_Position=projectionMatrix*q;gl_PointSize=clamp(px*.075/-q.z,1.5,9.);}', fragmentShader: 'void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,1.,1.,smoothstep(.5,.3,d)*.85);}' })); flakes.frustumCulled = false; flakes.userData.px = flakes.material.uniforms.px; group.add(flakes);

  const way = roads(project, { tc: [24.160, 120.690], ml: [24.480, 120.790], tf: [24.680, 120.910], hc: [24.770, 121.060], gx: [24.795, 121.180], lt: [24.870, 121.280], sx: [24.945, 121.390], zh: [24.985, 121.500], ng: [25.035, 121.620], sd: [24.990, 121.670], xs: [24.930, 121.720], tcg: [24.865, 121.808], yl: [24.740, 121.775], lod: [24.660, 121.790], su: [24.600, 121.835], na: [24.460, 121.785], hp: [24.312, 121.748], cq: [24.190, 121.655], xc: [24.120, 121.632], bf: [24.020, 121.612], hl: [23.985, 121.606], ja: [23.955, 121.585], sf: [23.850, 121.520], fl: [23.740, 121.450], gf: [23.665, 121.420], rs: [23.500, 121.385], ly: [23.935, 121.515] }, ['tc ml tf hc gx lt sx zh ng sd xs tcg yl lod su na hp cq xc bf hl ja sf fl gf rs', 'ja ly sf']);
  const car = vehicle(q => P.car(q, '#e8504a', { tree: 1, top: '#fff6ea' }));
  return {
    raw, glow: '#ffffff', label: '聖誕花蓮 3D 水晶球', cls: 'xmas', R: R + 1, group, ground, project, way, view: { a: .5, p: .74 }, near: 4.6, far: 46, tour: 9, min: 6.5, speed: .85, direct: .9, dash: .16, routeColor: '#e2304f', rideK: 1.05,
    ride: [car, car, car], homeAt: [[24.306, 121.752], [23.497, 121.372], [24.596, 121.845]], homeFrame: [[-R - .9, 0], [R + .9, 0], [0, 0]], homeOpt: { m: [40, 40, 6], pad: .1, y: .55, p: .92 }, homeTip: '👆 點 Day 看當天路線', dayOpt: [{ a: .62 }, { a: .5 }, { a: .62 }],
    places: [
      [/台中出發|回到台中/, 24.150, 120.680, '🏠'], [/關西/, 24.797, 121.178, '🅿️'], [/DAKA/, 24.309, 121.752, '☕'], [/公正包子/, 23.9752, 121.6075, '🥟'], [/松園/, 23.9875, 121.6130, '🌲'], [/七星潭/, 24.0290, 121.6270, '🌊'], [/臭豆腐/, 23.9730, 121.6040, '🍢'], [/東大門/, 23.9715, 121.6135, '🏮'],
      [/鯉魚潭/, 23.9340, 121.5180, '🦢'], [/星巴克/, 23.9500, 121.6090, '☕'], [/液香/, 23.9745, 121.6105, '🥣'], [/文創園區/, 23.9765, 121.6050, '🎨'], [/炸蛋/, 23.9800, 121.6125, '🍳'], [/虎爺|瑞穗泡湯/, 23.500, 121.378, '♨️'], [/剝皮辣椒/, 23.9762, 121.6150, '🌶️'], [/香扁食/, 23.9805, 121.6035, '🥟'], [/蘇澳/, 24.596, 121.838, '🚧'], [/福容|飯店早餐|退房|開回花蓮/, 23.9775, 121.6210, '🏨']
    ],
    update(t, dt, v) {
      glass.uniforms.k.value = smooth(17, 27, v.d); dome.visible = v.d > 17; mills.forEach((o, i) => { o.rotation.z = -t * (1.1 + i * .2); });
      swans.forEach((o, i) => { const a = t * .22 + i * 3.1; o.position.set(lake[0] + Math.cos(a) * .15, .02, lake[1] + Math.sin(a) * .13); o.rotation.y = -a; o.scale.setScalar(.72); });
      steam.forEach((o, i) => { const k = (t * .28 + i / 5) % 1; o.position.set(spa[0] + Math.sin(i * 2.3 + k * 2) * .11, .2 + k * .75, spa[1] + Math.cos(i * 1.7) * .1); o.scale.setScalar(.6 + k * 1.3); o.children[0].material.opacity = .62 * (1 - k); });
      const k = (t * .16) % 1; whale.position.set(wp[0] + Math.sin(t * .1) * .6, Math.sin(k * 6.283) * .2 - .06, wp[1] - 1 + k * 2); whale.rotation.x = -Math.cos(k * 6.283) * .4; boat.position.set(7.1 + Math.sin(t * .08) * .8, .02 + Math.sin(t * 1.3) * .015, .6 + Math.cos(t * .08) * 1.0); boat.rotation.y = t * .08 + 1.57; boat.scale.setScalar(1.1);
      clouds.forEach((o, i) => o.position.set(o.userData.x + Math.sin(t * .08 + i * 2) * .6, o.userData.y, o.userData.z));
      flakes.material.uniforms.t.value = t;
    }
  };
}
