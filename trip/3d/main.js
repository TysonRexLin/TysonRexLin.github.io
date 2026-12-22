// 入口：頁面先設定 window.TRIP3D = { world, days }，這裡負責把 3D 地圖放進 #slot3d。

const cfg = window.TRIP3D || {}, root = document.documentElement;
const ok = () => { try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch (e) { return false; } };
async function start() {
  if (!ok()) throw new Error('no webgl2');
  const bin = 'DecompressionStream' in window && !cfg.fresh ? import('./kit.js?v=2').then(k => k.load(new URL(`./${cfg.world}.bin?v=2`, import.meta.url))).catch(() => null) : null; // 讀不到就現場產生
  const [{ Stage, dayOf, rowHtml }, { default: build }, baked] = await Promise.all([import('./engine.js?v=2'), import(`./${cfg.world}.js?v=2`), bin]); await new Promise(r => setTimeout(r)); const w = build(baked), stage = new Stage(w); let shown = null;
  const seeRow = j => { const el = cfg.row ? cfg.row(j) : document.getElementById('c' + j)?.closest('.item'); if (!el) return; el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); el.classList.remove('t3d-flash'); void el.offsetWidth; el.classList.add('t3d-flash'); };
  const query = r => { try { return decodeURIComponent((r.map || '').split('query=')[1] || ''); } catch (e) { return ''; } };
  function view(day) {
    if (day == null) return w.homeView ? w.homeView(cfg) : { pins: cfg.days.map((d, i) => { const [x, z] = w.project(...w.homeAt[i]); return { x, z, e: d.icon, label: d.d.replace(/day\s*/i, 'D'), aria: `${d.d} ${d.date} ${d.title}`, big: true, go: () => cfg.local ? go(i) : (location.hash = '#day-' + (i + 1)) }; }), frame: w.homeFrame, opt: { m: [58, 36, 18], pad: .1, ...w.homeOpt }, tip: w.homeTip };
    const d = cfg.days[day], { pins, path } = dayOf(d.rows.map(r => ({ ...r, q: query(r) })), w.places, w.project, w.way, w.direct);
    return { pins: pins.map((p, i) => ({ ...p, e: p.rows[0].e, n: i + 1, aria: `${p.rows[0].t} ${p.rows[0].a}`, html: rowHtml(p.rows, true), see: () => seeRow(p.rows[0].j) })), path, ride: (w.ride || [])[day], frame: pins.length ? pins.map(p => [p.x, p.z]) : w.homeFrame, opt: { min: w.min ?? 7.5, ...(w.dayOpt || [])[day] }, tip: pins.length ? w.dayTip || '👆 點圖示看是哪一站' : w.freeTip || '' };
  }
  function go(day) { const slot = document.getElementById('slot3d'); slot.dataset.day = day == null ? '' : day; place(); }
  if (cfg.local) document.querySelectorAll('[data-t3d-day]').forEach(b => { b.onclick = () => go(b.dataset.t3dDay === '' ? null : +b.dataset.t3dDay); });
  function place() {
    const slot = document.getElementById('slot3d'); if (!slot) return; const day = slot.dataset.day === '' || slot.dataset.day == null ? null : +slot.dataset.day;
    if (stage.el.parentNode !== slot) slot.append(stage.el); document.querySelectorAll('[data-t3d-day]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t3dDay === (slot.dataset.day || ''))));
     slot.classList.add('ready'); stage.size(); if (shown !== String(day)) { const first = shown === null; shown = String(day); stage.show(view(day), first); if (first && !matchMedia('(prefers-reduced-motion: reduce)').matches) { stage.v.d *= 1.55; stage.v.a -= .7; } } stage.wake();
  }
  window.trip3d = { place, stage, world: w }; place(); await stage.ready(); stage.live = true; stage.el.classList.add('live'); stage.wake(); root.classList.add('has3d');
}
start().catch(e => { root.classList.add('no3d'); console.warn('3D 地圖沒有載入，行程照常可用：', e); });
