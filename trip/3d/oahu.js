// 歐胡島：真實海岸線＋威基基局部放大。地標位置為示意。
import * as THREE from './three.min.js';
import { Batch, P, blob, glowMat, litMat, lineDist, lerp, noise, polyDist, projector, rng, skirt, smooth, terrain, water } from './kit.js';
import { roads, vehicle } from './engine.js';
import { OAHU } from './coast.js';

export default function build() {
  const R = 12.6, project = projector({ lat: 21.462, lng: -157.955, km: 3.15, fish: [{ lat: 21.2795, lng: -157.8275, a: 4.6, s: 1.35, l: 14 }] });
  const at = (la, ln) => project(la, ln), coast = OAHU.map(p => at(...p)), line = a => a.map(([la, ln, h]) => [...at(la, ln), h]);
  const koolau = line([[21.315, -157.70, .7], [21.335, -157.745, 1.2], [21.365, -157.79, 1.5], [21.41, -157.84, 1.9], [21.47, -157.895, 1.75], [21.53, -157.93, 1.55], [21.59, -157.965, 1.15], [21.64, -157.995, .55]]);
  const waianae = line([[21.355, -158.10, .7], [21.41, -158.105, 1.35], [21.46, -158.135, 1.7], [21.507, -158.143, 2.25], [21.535, -158.185, 1.4], [21.562, -158.235, .7]]);
  const dh = at(21.2607, -157.8105), koko = at(21.2815, -157.692), hanauma = at(21.2685, -157.6945), chin = at(21.5105, -157.8265), rabbit = at(21.3275, -157.6555);
  const height = (x, z) => {
    const d = polyDist(x, z, coast); let h = d < 0 ? Math.max(-.5, d * .55 - .02) : .02 + smooth(0, .35, d) * .13 + smooth(.4, 3, d) * .16;
    if (d > -.05) {
      const m = smooth(.12, 1.25, d), n = .72 + noise(x * 1.5 + 9, z * 1.5) * .5 + noise(x * 4.2, z * 4.2 + 3) * .16;
      const [a, ha] = lineDist(x, z, koolau), [b, hb] = lineDist(x, z, waianae); h += m * n * (ha * Math.exp(-((a / .95) ** 2)) + hb * Math.exp(-((b / .9) ** 2)));
      const q = Math.hypot(x - dh[0], z - dh[1]); h = Math.max(h, d > 0 ? .1 + .85 * Math.exp(-(((q - .46) / .17) ** 2)) * (1 + (z - dh[1]) * .45) * smooth(-.02, .2, d) : h);
      const k = Math.hypot(x - koko[0], z - koko[1]); h = Math.max(h, d > 0 ? .75 * Math.exp(-((k / .3) ** 2)) * smooth(0, .15, d) : h);
      const y = Math.hypot(x - hanauma[0], z - hanauma[1] - .12); h = Math.min(h, (y - .24) * 1.4);
    }
    const c = Math.hypot(x - chin[0], z - chin[1]), r = Math.hypot((x - rabbit[0]) * .7, z - rabbit[1]); return Math.max(h, .5 - c * 2.4, .3 - r * 1.5);
  };
  const ground = (x, z) => Math.max(.01, height(x, z));
  const color = (x, z, y, ny) => {
    if (Math.hypot(x - dh[0], z - dh[1]) < .78 && y > .3) return y > .68 ? '#c3ad78' : '#a9b56c';
    if (y < .085) return '#f8e3b4'; if (y < .13) return '#d9e59a'; if (y > 1.75) return '#7fa06f'; if (y > 1.05) return ny < .72 ? '#3f8d63' : '#4f9f69'; if (y > .55) return ny < .75 ? '#4d9f68' : '#62b374'; return noise(x * 1.1, z * 1.1) > .56 ? '#a9d977' : '#93cf79';
  };
  const group = new THREE.Group(), b = new Batch(), g = new Batch(), r = rng(21);
  group.add(terrain({ R, cell: .235, height, color }), water({ R, height, shallow: '#8fe9e0', deep: '#48b4e0', fall: .42 }), skirt({ R, bottom: -1.15, height, land: ['#c99b6c', '#b98658', '#a87349'], sea: ['#43b4de', '#2f97c8', '#2580b3'] }), blob(R * 1.32, -1.3, .42));

  // 威基基：飯店、海灘傘、粉紅飯店
  const put = (la, ln) => { const [x, z] = at(la, ln); return [x, ground(x, z) - .03, z]; };
  [[21.2788, -157.8252, .95, '#fff3e6'], [21.2803, -157.8232, .8, '#ffe1cf'], [21.2815, -157.8262, .7, '#e8f4ff'], [21.2768, -157.8218, .85, '#ffffff'], [21.2752, -157.8203, .62, '#ffe9b8'], [21.2822, -157.8300, .9, '#fff7ee'], [21.2838, -157.8325, .72, '#dff3ef'], [21.2852, -157.8362, 1.0, '#ffffff'], [21.2838, -157.8385, .78, '#ffe4d6'], [21.2865, -157.8405, .85, '#eef0ff'], [21.2835, -157.8275, .55, '#ffd9df'], [21.2797, -157.8293, .66, '#fff0c9'], [21.2895, -157.8440, .8, '#f1f7ff'], [21.2925, -157.8530, .95, '#fff3e6'], [21.2945, -157.8575, .8, '#e5f3ff'], [21.3035, -157.8600, 1.15, '#ffffff'], [21.3075, -157.8630, 1.3, '#e9edfb'], [21.3095, -157.8580, .95, '#fff0dc'], [21.3060, -157.8560, .8, '#ffe1e4']].forEach(([la, ln, h, c], i) => { const [x, y, z] = put(la, ln); P.tower(b, g, x, y, z, .19 + r() * .05, h, .15 + r() * .04, c, { ry: .5 + (i % 3) * .16 }); });
  { const [x, y, z] = put(21.2777, -157.8292); b.at(x, y, z, .55).rbox(.34, .24, .14, .02, '#ff9fb6').box(.36, .03, .16, '#ffe3ea', 0, .24, 0).rbox(.1, .36, .16, .02, '#ff9fb6', -.12, 0, 0).rbox(.1, .36, .16, .02, '#ff9fb6', .12, 0, 0).cone(.07, .08, '#fff', -.12, .36, 0, { seg: 4 }).cone(.07, .08, '#fff', .12, .36, 0, { seg: 4 }).end(); }
  // 沿岸棕櫚＋山上的樹
  let n = 0; for (let i = 0; i < 9000 && n < 74; i++) { const x = (r() * 2 - 1) * R, z = (r() * 2 - 1) * R; if (Math.hypot(x, z) > R - .6) continue; const h = height(x, z); if (h > .06 && h < .105) { P.palm(b, x, h - .02, z, .52 + r() * .28, r() * 6); n++; } }
  n = 0; for (let i = 0; i < 9000 && n < 420; i++) { const x = (r() * 2 - 1) * R, z = (r() * 2 - 1) * R, h = height(x, z); if (h > .3 && h < 1.25 && Math.hypot(x - dh[0], z - dh[1]) > 1) { P.tree(b, x, h - .03, z, .55 + r() * .5, ['#3f9d63', '#55b272', '#6fc37d', '#3a8f67'][n % 4]); n++; } }
  const [wx, wz] = at(21.2752, -157.8285);[['#ff6f8f', -.35, -.1], ['#ffd34e', -.12, .0], ['#4fc3e8', .12, .12], ['#ff8d6b', .34, .26]].forEach(([c, dx, dz]) => { const x = wx + dx, z = wz + dz - .12; P.umbrella(b, x, ground(x, z), z, .7, c); });
  // 鳳梨田
  { const [x, z] = at(21.525, -158.035); for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const X = x + (i - 2) * .17, Z = z + (j - 1.5) * .19, y = ground(X, Z); b.ball(.055, '#f3b13c', X, y + .05, Z, { sy: 1.3, det: 1 }).cone(.05, .09, '#4aa564', X, y + .1, Z, { seg: 6 }); } }
  // 蝦餐車、衝浪板、海龜、浮潛、UTV、機場
  { const [x, y, z] = put(21.6765, -157.952); b.at(x, y + .02, z, 2.6, 1.15).rbox(.5, .26, .24, .03, '#fff6ea', 0, .05, 0).box(.5, .05, .245, '#ff7a6b', 0, .1, 0).box(.26, .1, .02, '#6a4b45', -.04, .19, .12).box(.3, .015, .1, '#ff7a6b', -.04, .3, .17, { rx: .3 }).torus(.055, .022, '#ff9a5c', 0, .4, 0, { arc: 4.4 }); for (const i of [-.15, .15]) b.cyl(.05, .05, .27, '#3a3340', i, .05 - .135, 0, { rx: Math.PI / 2, seg: 12 }); b.end(); }
  { const [x, y, z] = put(21.669, -158.047);[['#ff6f8f', 0], ['#ffd34e', .1], ['#4fc3e8', .2]].forEach(([c, d], i) => b.ball(.075, c, x + d + .04, y + .17, z + d * .7 + .03, { sy: 2.6, sz: .22, det: 1, rz: .12 - i * .1 })); }
  { const [x, y, z] = put(21.334, -157.924); b.box(1.15, .02, .15, '#6f7687', x - .1, .13, z + .12, { ry: .12 }); for (let i = -4; i < 5; i++) b.box(.07, .012, .014, '#ffffff', x - .1 + i * .11, .146, z + .12 - i * .0135, { ry: .12, ao: 0 }); b.rbox(.42, .12, .14, .03, '#ffffff', x + .02, .12, z - .14).box(.4, .05, .145, '#6fb7d8', x + .02, .16, z - .14).cyl(.03, .04, .26, '#ffffff', x + .32, .12, z - .16).cyl(.065, .045, .07, '#5a86a8', x + .32, .38, z - .16); }
  { const [x, y, z] = put(21.5215, -157.848); b.at(x, y + .02, z, .8, .8); P.jeep(b, '#ff7a4d'); b.end(); b.box(.5, .012, .012, '#b08a63', x + .1, y + .12, z + .25).box(.5, .012, .012, '#b08a63', x + .1, y + .07, z + .25); for (let i = 0; i < 4; i++) b.box(.018, .15, .018, '#9a7350', x - .13 + i * .155, y, z + .25); }
  // 北岸大浪
  for (let i = 0; i < 4; i++) { const [x, z] = at(21.700 - i * .016, -158.062 - i * .012); b.at(x, -.02, z, -.72, 1).ball(.34, '#8fe3ee', 0, .02, 0, { sy: .55, sz: .42 }).ball(.33, '#ffffff', 0, .14, .06, { sy: .24, sz: .34, ao: 0 }).ball(.08, '#ffffff', .25, .07, .12, { det: 0, ao: 0 }).ball(.07, '#ffffff', -.23, .06, .13, { det: 0, ao: 0 }).end(); }
  const lit = b.mesh(litMat()), glow = g.mesh(glowMat(), false); glow.userData.glow = '#a9cfe6'; group.add(lit, glow);

  // 會動的：海豚、海龜、跳傘、飛機、雲、彩虹
  const obj = fn => { const o = vehicle(fn); group.add(o); return o; };
  const dolph = [0, 1, 2].map(() => obj(q => q.ball(.12, '#6d9fc4', 0, 0, 0, { sz: 2.1, sy: .95, det: 2 }).ball(.095, '#e6f3fb', 0, -.035, .02, { sz: 1.9, sy: .8, det: 1 }).cone(.045, .13, '#5b8fb6', 0, .08, -.02, { seg: 4, rx: -.5 }).ball(.045, '#6d9fc4', 0, -.01, .26, { sz: 1.8, det: 1 }).ball(.1, '#5b8fb6', 0, .01, -.27, { sy: .18, sz: .5, det: 1 }))), dp = at(21.437, -158.232);
  const turtle = obj(q => { q.ball(.15, '#5fae6c', 0, .03, 0, { sy: .55, sz: 1.15 }).ball(.1, '#87cb84', 0, .06, 0, { sy: .55, sz: 1.1 }).ball(.055, '#a8d99a', 0, .035, .2); for (const [i, j] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) q.ball(.07, '#a8d99a', i * .16, .01, j * .11, { sy: .25, sz: .6, ry: i * j * .6 }); }), tp = at(21.632, -158.108);
  const chute = obj(q => { for (let i = 0; i < 7; i++) q.ball(.13, i % 2 ? '#ffffff' : '#ff5f86', (i - 3) * .1, .52 - ((i - 3) ** 2) * .016, 0, { sy: .5, sz: 1.2, ao: 0 }); for (const i of [-.26, -.09, .09, .26]) q.cyl(.004, .004, .42, '#ffffff', i * .5, .1, 0, { rz: -i * 1.05, seg: 4, ao: 0 }); q.ball(.045, '#ffd9bd', 0, .1, 0).ball(.055, '#4d7bd8', 0, .02, 0, { sy: 1.3 }).ball(.035, '#33405e', -.03, -.06, .02, { sy: 1.6 }).ball(.035, '#33405e', .03, -.06, .02, { sy: 1.6 }); }), cp = at(21.5795, -158.183);
  const plane = obj(q => P.plane(q)), hp = at(21.33, -157.93);
  const clouds = [[koolau[3], 2.75, 1.5], [koolau[5], 2.6, 1.15], [waianae[3], 2.95, 1.2], [at(21.30, -158.12), 2.4, .9]].map(([p, y, k]) => { const o = obj(q => P.cloud(q, k)); o.userData = { x: p[0], z: p[1], y }; return o; });
  const bow = new THREE.Group();['#ff8a94', '#ffc07a', '#fff09a', '#a5e6a0', '#9ccdf7', '#c9b2f5'].forEach((c, i) => bow.add(new THREE.Mesh(new THREE.TorusGeometry(3.05 - i * .1, .052, 6, 48, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .62, depthWrite: false })))); { const [x, z] = at(21.445, -157.87); bow.position.set(x, .3, z - .4); bow.rotation.y = .42; } group.add(bow);

  const way = roads(project, { wk: [21.2800, -157.8268], kap: [21.2800, -157.8130], kah: [21.2790, -157.7850], hk: [21.2865, -157.7130], hb: [21.2745, -157.6960], hal: [21.2835, -157.6780], mak: [21.3095, -157.6640], wmo: [21.3400, -157.7120], kai: [21.3920, -157.7420], kan: [21.4100, -157.7980], kahl: [21.4600, -157.8480], kua: [21.5160, -157.8440], kaa: [21.5520, -157.8580], hau: [21.6100, -157.9120], lai: [21.6420, -157.9250], khk: [21.6780, -157.9520], tur: [21.6950, -157.9850], sun: [21.6720, -158.0400], wai: [21.6400, -158.0600], hle: [21.5920, -158.1000], wal: [21.5760, -158.1300], dil: [21.5790, -158.1900], wah: [21.5000, -158.0280], mil: [21.4500, -158.0100], wkl: [21.4030, -158.0020], prl: [21.3980, -157.9700], aie: [21.3780, -157.9300], hnl: [21.3420, -157.9180], dt: [21.3080, -157.8650], ala: [21.2930, -157.8450], kap2: [21.3500, -158.0800], nan: [21.3850, -158.1380], wne: [21.4420, -158.1830] },
    ['wk kap kah hk hb hal mak wmo kai kan kahl kua kaa hau lai khk tur sun wai hle wal dil', 'hle wah mil wkl prl aie hnl dt ala wk', 'wkl kap2 nan wne']);
  const rides = { car: vehicle(q => P.car(q, '#ff7a8f', { rack: 1 })), jeep: vehicle(q => P.jeep(q)), van: vehicle(q => P.van(q)), bus: vehicle(q => P.van(q, '#ffb84d', '#fff6e4')) };
  return {
    label: '歐胡島 3D 地圖', R, group, ground, project, way, view: { a: .12, p: .86 }, near: 5.2, far: 46, tour: 11, speed: .9, direct: 1.1, rideK: 1,
    ride: ['car', 'jeep', 'van', 'van', 'jeep', 'van', 'bus', 'bus'].map(k => rides[k]),
    homeAt: [[21.3325, -157.9190], [21.4, -157.728], [21.5795, -158.1973], [21.2690, -157.6938], [21.5207, -157.8400], [21.4480, -158.1990], [21.2910, -157.8435], [21.2793, -157.8257]], homeFrame: [[-10.2, 1], [10.6, 3], [-2, -8], [3, 9]], homeOpt: { p: .72 }, homeTip: '👆 點 DAY 進當天・左右滑轉地圖',
    places: [
      [/桃園|Taoyuan|名古屋|Chubu|成田|Narita|東京|台北|機上|出發：H-1|租車英文|紅綠燈/, null], [/HNL|Inouye|檀香山/, 21.3325, -157.9190],
      [/Leonard/, 21.2849, -157.8131], [/Halona/, 21.2822, -157.6770], [/Makapu/, 21.3107, -157.6600], [/Kailua/, 21.3972, -157.7290], [/帽子島|Kualoa(%20| )Regional/, 21.5117, -157.8385], [/Giovanni/, 21.6765, -157.9490], [/Tropical Farms/, 21.4985, -157.8530], [/古蘭尼|Kualoa|UTV/, 21.5207, -157.8420],
      [/Banzai|Sunset Beach／|Ehukai/, 21.6660, -158.0500], [/Ted/, 21.6752, -158.0360], [/Waikele/, 21.4033, -158.0060], [/Waimea/, 21.6400, -158.0630], [/Shark/, 21.6500, -158.0590], [/Laniakea/, 21.6188, -158.0840], [/Matsumoto/, 21.5915, -158.1015], [/Ray/, 21.5870, -158.1010], [/開往北岸|Haleiwa/, 21.5930, -158.1030], [/GoJump|北岸 Check|跳傘/, 21.5795, -158.1880],
      [/恐龍灣|Hanauma|入園/, 21.2715, -157.6950], [/出海|海豚＋/, 21.4440, -158.1940], [/Tori Ton/, 21.2938, -157.8259], [/Tamafuji/, 21.2795, -157.8145], [/Ala Moana/, 21.2910, -157.8435], [/Asahi Grill/, 21.2950, -157.8500], [/Patagonia/, 21.2955, -157.8535], [/Kaka/, 21.2975, -157.8600],
      [/Budget|Avis|還車|取車/, 21.2776, -157.8262], [/Sunoco|加滿油/, 21.2857, -157.8338], [/Steak Shack/, 21.2787, -157.8322], [/Happy Hawaiian/, 21.2815, -157.8285], [/Hyatt/, 21.2766, -157.8250], [/Betty/, 21.2803, -157.8272], [/Duke/, 21.2773, -157.8277], [/IHOP/, 21.2810, -157.8283], [/Ross/, 21.2795, -157.8275], [/Maguro/, 21.2776, -157.8230], [/Lulu/, 21.2728, -157.8222], [/IYASUME/, 21.2783, -157.8238], [/Island Vintage Coffee/, 21.2787, -157.8292], [/Ban[aá]n/, 21.2772, -157.8280], [/Bairin/, 21.2798, -157.8316], [/Eggs/, 21.2809, -157.8325], [/Cheeseburger/, 21.2743, -157.8233],
      [/Waffle/, 21.2788, -157.8290], [/Crocs/, 21.2771, -157.8254], [/88 Tees/, 21.2797, -157.8308], [/Kaimana/, 21.2655, -157.8205], [/HI BURGER/, 21.2802, -157.8302], [/Kal[āa]kaua Avenue/, 21.2779, -157.8275], [/Hilton Garden|前往 Waikiki|回 Waikiki|W Line/, 21.2793, -157.8257]
    ],
    update(t) {
      dolph.forEach((o, i) => { const k = ((t * .42 + i * .3) % 1.6) / 1.6, a = t * .1 + i * .5; o.position.set(dp[0] + Math.sin(a) * .5 - i * .28, Math.sin(k * Math.PI * 2) * .42 - .1, dp[1] + k * 1.5 - .9 + i * .25); o.rotation.x = -Math.cos(k * Math.PI * 2) * .85; o.scale.setScalar(1.25); });
      turtle.position.set(tp[0] + Math.sin(t * .2) * .3, .02 + Math.sin(t * 1.4) * .02, tp[1] + Math.cos(t * .2) * .22); turtle.rotation.y = t * .2 + 1.6; turtle.scale.setScalar(1.15);
      const k = (t * .055 + .35) % 1; chute.position.set(cp[0] - .5 + k * .55 + Math.sin(t * .7) * .1, 3.5 - k * 3.2, cp[1] - .25 + Math.cos(t * .5) * .12); chute.rotation.set(0, .4 + Math.sin(t * .5) * .3, Math.sin(t * .9) * .1); chute.scale.setScalar(1.35);
      const q = (t * .05 + .4) % 1; plane.position.set(lerp(hp[0] - 9, hp[0] + 4.5, q), .75 + (q - .5) ** 2 * 7 + (q > .5 ? (q - .5) * 1.5 : 0), lerp(hp[1] + 2.6, hp[1] + .6, q)); plane.rotation.set((q - .5) * -.42, 1.72, 0); plane.scale.setScalar(1.25);
      clouds.forEach((o, i) => o.position.set(o.userData.x + Math.sin(t * .09 + i * 2) * .6, o.userData.y + Math.sin(t * .3 + i) * .05, o.userData.z + Math.cos(t * .07 + i) * .3));
    }, theme(n) { bow.visible = !n; }
  };
}
