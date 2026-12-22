// 畫面。資料有兩種來源：
//   demo：放在 GitHub Pages 上時用的假資料
//   live：由你電腦上的 office.mjs 提供（它會把 <html data-mode> 改成 live）

const LIVE = document.documentElement.dataset.mode === 'live';
const MIN = 60_000;
const SPAN = 60 * MIN;
const STALL = 10 * MIN;
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/* ---------- 設定 ---------- */

let limit = 5;
try { limit = Number(localStorage.getItem('teamwork.limit')) || 5; } catch { /* 無痕模式 */ }
if (![3, 5, 10, 20].includes(limit)) limit = 5;
$('limit').value = String(limit);
$('limit').addEventListener('change', (e) => {
  limit = Number(e.target.value);
  try { localStorage.setItem('teamwork.limit', String(limit)); } catch { /* 無痕模式 */ }
  render();
});

/* ---------- 名字與時間 ---------- */

const NAMES = {
  lead: '組長', researcher: '研究員', builder: '工程師', reviewer: '審查員',
  Explore: '探路員', Plan: '規劃師', 'general-purpose': '萬用助理', subagent: '助理',
  claude: 'Claude Code', codex: 'Codex',
};
const shortName = (a) => (NAMES[a.role] || a.role) + (a.no > 1 ? ' ' + a.no : '');
let twins = new Set();   // 不同專案裡同名的人，名字後面要加專案才分得出來
const nameOf = (a) => shortName(a) + (a.project && twins.has(shortName(a)) ? `（${a.project}）` : '');
// claude-haiku-4-5-20251001 → Haiku 4.5
const modelOf = (a) => {
  const m = /(opus|sonnet|haiku|fable|mythos)-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?/.exec(a.model || '');
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? '.' + m[3] : ''}` : a.model || '';
};
const span = (ms) => {
  const m = Math.floor(ms / MIN);
  if (m < 1) return '不到 1 分鐘';
  return m < 60 ? `${m} 分鐘` : `${Math.floor(m / 60)} 小時 ${m % 60} 分`;
};

/* ---------- 判斷：做事、等你、還是偷懶 ---------- */

const KIND = {
  working: { group: 'working', label: '做事中' },
  blocked: { group: 'blocked', label: '在等你' },
  done: { group: 'idle', label: '等驗收' },
  standby: { group: 'idle', label: '待命' },
  asleep: { group: 'slack', label: '發呆' },
  stalled: { group: 'slack', label: '可能卡住' },
  loop: { group: 'slack', label: '可能鬼打牆' },
  off: { group: 'off', label: '下班了' },
  unknown: { group: 'idle', label: '狀態不明' },
};

function judge(a, now) {
  if (a.status === 'blocked') return { kind: 'blocked', since: a.since };
  if (a.status === 'off') return { kind: 'off', since: a.since };
  if (a.status === 'unknown') return { kind: 'unknown', since: a.since };
  if (a.status === 'working') {
    if (a.loopSince) return { kind: 'loop', since: a.loopSince };
    if (now - a.last > STALL) return { kind: 'stalled', since: a.last };
    return { kind: 'working', since: a.since };
  }
  if (now - a.since > limit * MIN) return { kind: 'asleep', since: a.since };
  return { kind: a.status === 'done' ? 'done' : 'standby', since: a.since };
}

// 把歷史切成「做事 / 等你 / 偷懶 / 待命 / 不在」的區段
function timeline(a, now) {
  const from = now - SPAN;
  const out = [];
  const add = (g, s, e) => {
    s = Math.max(s, from); e = Math.min(e, now);
    if (e <= s) return;
    const prev = out[out.length - 1];
    if (prev && prev.g === g) prev.e = e; else out.push({ g, s, e });
  };
  if (a.history[0].t > from) add('off', from, a.history[0].t);
  a.history.forEach((h, i) => {
    const s = h.t, isLast = i === a.history.length - 1, e = isLast ? now : a.history[i + 1].t;
    if (h.s === 'idle' || h.s === 'done') {
      add('idle', s, Math.min(e, s + limit * MIN));
      add('slack', s + limit * MIN, e);
    } else if (h.s === 'working') {
      const j = isLast ? judge(a, now) : null;
      const bad = j && (j.kind === 'loop' || j.kind === 'stalled') ? Math.max(j.since, s) : e;
      add('working', s, bad);
      add('slack', bad, e);
    } else add(h.s === 'unknown' ? 'idle' : h.s, s, e);
  });
  return out;
}
const total = (segs, g) => segs.reduce((t, x) => t + (x.g === g ? x.e - x.s : 0), 0);

/* ---------- 建議 ---------- */

const ADVICE = {
  working: ['讓他專心做，不用管他。', ''],
  blocked: ['他停下來了，要等你同意或回答才會繼續。回到他的終端機處理。', ''],
  done: ['先去驗收，再派下一件。沒有下一件就關掉他。', '交件前請補上：\n1. 改了哪些檔案\n2. 怎麼驗證的，附上實際結果\n3. 還有什麼沒做或有風險'],
  standby: ['剛閒下來，可以派工作了。', ''],
  asleep: ['他手上沒有工作。派下一件給他，或直接關掉。', '看一下現在的進度，用三行告訴我：\n1. 已經完成什麼\n2. 還剩什麼\n3. 你建議下一步做什麼\n如果待辦還有沒人做的項目，挑一件開始。'],
  stalled: ['很久沒有動作了。可能在跑很久的指令，也可能當掉了，先看一眼他的終端機。', '先停一下。你現在在等什麼？\n如果同一個指令超過 10 分鐘沒有結果，就中止它，告訴我原因，再換一個方法。'],
  loop: ['他一直重複同樣的動作。在他的終端機按 Esc 打斷，再把這段話貼給他。', '你剛才重複做了同樣的事好幾次，先停下來。\n1. 你想達成什麼\n2. 為什麼一直失敗\n3. 提出一個不一樣的做法，等我同意再做'],
  off: ['他已經交件離開，不用處理。', ''],
  unknown: ['看不出他的狀態，請直接看他的終端機。', ''],
};

/* ---------- 窗戶裡的畫面 ---------- */

const SHIRTS = ['#4c8fc7', '#d9728a', '#3f9f86', '#d99a2b', '#8a78c9', '#6d8791'];
const shirts = new Map();
const shirtOf = (id) => {
  if (!shirts.has(id)) shirts.set(id, SHIRTS[shirts.size % SHIRTS.length]);
  return shirts.get(id);
};

function scene(kind, c) {
  if (kind === 'off') {
    let slats = '';
    for (let y = 6; y < 116; y += 10) slats += `<path d="M0 ${y}h160" stroke="#8b999f" stroke-width="1.5"/>`;
    return wrap(`<rect width="160" height="116" fill="#b4c0c4"/>${slats}<rect x="66" y="98" width="28" height="7" rx="2" fill="#77868c"/>`);
  }
  const dark = kind === 'asleep';
  const dim = kind === 'done' || kind === 'standby' || kind === 'unknown';
  const wall = dark ? '#22333d' : dim ? '#e8c98a' : kind === 'blocked' ? '#ffb5a2' : kind === 'working' ? '#ffdf92' : '#cbbdec';
  const lamp = dark ? '#33464f' : dim ? '#f6e3b6' : '#fffaea';
  const desk = dark ? '#33464f' : '#6e8289';
  const top = dark ? '#40555f' : '#8b9da3';
  const metal = dark ? '#5b6f79' : '#eef3f4';
  const shirt = dark ? `color-mix(in srgb, ${c} 45%, #22333d)` : c;
  const ink = '#1d2c33';

  const head = (x, y, eyes) => `
    <path d="M${x + 20} ${y}v-7" stroke="${ink}" stroke-width="2.5"/><circle cx="${x + 20}" cy="${y - 9}" r="3.5" fill="${shirt}"/>
    <rect x="${x}" y="${y}" width="40" height="30" rx="9" fill="${metal}"/>
    <rect x="${x + 5}" y="${y + 7}" width="30" height="16" rx="6" fill="${ink}"/>${eyes(x + 13, x + 27, y + 15)}`;
  const open = (l, r, y) => `<circle cx="${l}" cy="${y}" r="3" fill="#8ff0d0"/><circle cx="${r}" cy="${y}" r="3" fill="#8ff0d0"/>`;
  const shut = (l, r, y) => `<path d="M${l - 4} ${y}q4 4 8 0M${r - 4} ${y}q4 4 8 0" stroke="#9fb4bd" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  const happy = (l, r, y) => `<path d="M${l - 4} ${y + 2}q4 -6 8 0M${r - 4} ${y + 2}q4 -6 8 0" stroke="#8ff0d0" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
  const dizzy = (l, r, y) => [l, r].map((x) => `<path d="M${x - 3} ${y - 3}l6 6M${x + 3} ${y - 3}l-6 6" stroke="#ffc46b" stroke-width="2.4" stroke-linecap="round"/>`).join('');
  const body = `<path d="M40 92v-14q0-12 12-12h16q12 0 12 12v14z" fill="${shirt}"/>`;

  const screen = {
    working: `<g class="code">${[56, 62, 68, 74, 80].map((y, i) => `<path d="M107 ${y}h${[22, 14, 26, 18, 24][i]}" stroke="#7fe0c0" stroke-width="2.6"/>`).join('')}</g>`,
    blocked: '<path d="M120 57v9M120 71.5v1" stroke="#ff9c8a" stroke-width="4" stroke-linecap="round"/>',
    stalled: '<g class="spin"><circle cx="120" cy="65" r="8" fill="none" stroke="#5a7078" stroke-width="3"/><path d="M120 57a8 8 0 0 1 8 8" fill="none" stroke="#dfe8ea" stroke-width="3"/></g>',
    loop: '<g class="spin"><path d="M112 65a8 8 0 0 1 14-5M128 65a8 8 0 0 1-14 5" fill="none" stroke="#ffc46b" stroke-width="3"/><path d="M127 54v7h-7zM113 76v-7h7z" fill="#ffc46b"/></g>',
    done: '<path d="M112 65l6 6 11-12" fill="none" stroke="#7fe0c0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
    asleep: '<circle cx="120" cy="65" r="2" fill="#4d646e"/>',
  }[kind] || '<path d="M112 65h16" stroke="#5a7078" stroke-width="3" stroke-linecap="round"/>';
  const monitor = `
    <rect x="117" y="82" width="6" height="10" fill="${ink}"/>
    <rect x="98" y="48" width="44" height="34" rx="3" fill="${ink}"/>
    <svg x="101" y="51" width="38" height="28" viewBox="101 51 38 28">${screen}</svg>`;
  const cup = `<rect x="80" y="82" width="11" height="10" rx="2" fill="#fff"/><path d="M91 84.500q5 0 5 3t-5 3" fill="none" stroke="#fff" stroke-width="2"/>
    <path class="steam" d="M83 79q3-3 0-6M88 79q3-3 0-6" stroke="#fff" stroke-width="1.800" fill="none"/>`;
  const hands = `<circle class="type" cx="76" cy="90" r="5" fill="${metal}"/><circle class="type b" cx="88" cy="90" r="5" fill="${metal}"/>`;

  const who = {
    working: body + head(40, 34, open) + hands,
    stalled: body + head(42, 34, open),
    done: body + head(40, 34, happy) + cup,
    standby: body + head(40, 34, open) + cup,
    unknown: body + head(40, 34, (l, r, y) => `<path d="M${l - 3} ${y}h6M${r - 3} ${y}h6" stroke="#9fb4bd" stroke-width="2.4"/>`),
    loop: `<g class="turn">${body}${head(40, 34, dizzy)}</g>`,
    blocked: `${body}<g class="wave"><path d="M73 74L82 42" stroke="${shirt}" stroke-width="9" stroke-linecap="round"/><circle cx="83" cy="37" r="6.5" fill="${metal}"/></g>${head(36, 34, open)}`,
    asleep: `<g class="breathe"><path d="M26 92q2-22 24-22h10v22z" fill="${shirt}"/><g transform="rotate(9 60 78)">${head(44, 62, shut)}</g></g>
      <g fill="#c9bdf0" font-family="system-ui" font-weight="700"><text class="snore" x="82" y="52" font-size="13">Z</text><text class="snore b" x="92" y="38" font-size="18">Z</text></g>`,
  }[kind];

  const blind = kind === 'unknown' ? `<path d="M0 6h160M0 14h160M0 22h160M0 30h160M0 38h160" stroke="#dbe4e6" stroke-width="5"/>` : '';
  return wrap(`<rect width="160" height="116" fill="${wall}"/><rect x="42" y="0" width="76" height="6" rx="2" fill="${lamp}"/>
    ${who}${monitor}<rect y="92" width="160" height="24" fill="${desk}"/><rect y="90" width="160" height="5" fill="${top}"/>${kind === 'working' ? hands : ''}${blind}`);
}
const wrap = (inner) => `<svg viewBox="0 0 160 116" aria-hidden="true">${inner}</svg>`;

/* ---------- 更新畫面 ---------- */

let state = null;
let error = '';
let opened = null;
const cards = new Map();   // id → 窗戶的 DOM，避免每次重畫讓動畫重來

function render() {
  const now = state ? state.now + (performance.now() - state.at) : Date.now();
  const team = (state?.agents || []).map((a) => ({ a, j: judge(a, now), segs: timeline(a, now) }));
  const names = team.map((t) => shortName(t.a));
  twins = new Set(names.filter((n, i) => names.indexOf(n) !== i));
  renderHeadline(team);
  renderWindows(team, now);
  renderTodo(team, now);
  renderLog(team);
  if (opened) renderSheet(team.find((t) => t.a.id === opened), now);
}

function renderHeadline(team) {
  const count = (g) => team.filter((t) => KIND[t.j.kind].group === g).length;
  const parts = [];
  if (count('working')) parts.push(`${count('working')} 個在做事`);
  if (count('slack')) parts.push(`${count('slack')} 個在偷懶`);
  if (count('blocked')) parts.push(`${count('blocked')} 個在等你`);
  const lines = !team.length ? ['辦公室還沒有人']
    : parts.length ? parts : [count('idle') ? '大家都在待命' : '大家都下班了'];
  if (LIVE && !state) lines.splice(0, 9, error ? '連不上收發室' : '開燈中');
  const key = lines.join();
  if ($('headline').dataset.key !== key) {
    $('headline').dataset.key = key;
    $('headline').replaceChildren(...lines.map((l) => el('span', '', l + ' ')));
  }

  const notice = $('notice');
  const text = LIVE
    ? error || (state ? `${state.herdr ? '已接上 Herdr' : '沒偵測到 Herdr'}，${state.hooks ? '已收到 Claude Code 的回報' : '還沒收到 Claude Code 的回報'}` : '')
    : '這是示範，裡面的 agent 都是假的。點窗戶看每種狀態該怎麼處理。';
  if (notice.dataset.key !== text) {
    notice.dataset.key = text;
    notice.replaceChildren(text);
    if (!LIVE) { const a = el('a', '', '接上你自己的 agent'); a.href = '#connect'; notice.append(a); }
  }
}

function renderWindows(team, now) {
  const box = $('windows');
  if (!team.length) {
    if (box.dataset.empty !== '1') {
      const d = el('div', 'vacant');
      d.append(el('p', '', '目前沒有 agent 在這棟樓裡。'));
      const p = el('p', '', '在 Herdr 或裝好 hook 的 Claude Code 裡開始工作，窗戶就會亮起來。');
      const a = el('a', '', '看設定步驟'); a.href = '#connect';
      p.append(a); d.append(p);
      cards.clear(); box.replaceChildren(d); box.dataset.empty = '1';
    }
    return;
  }
  if (box.dataset.empty === '1') { box.replaceChildren(); box.dataset.empty = ''; }
  const alive = new Set(team.map((t) => t.a.id));
  for (const [id, c] of cards) if (!alive.has(id)) { c.root.remove(); cards.delete(id); }

  for (const { a, j } of team) {
    let c = cards.get(a.id);
    if (!c) {
      const root = el('button', 'window');
      root.type = 'button';
      c = { root, pane: el('span', 'pane'), name: el('b'), model: el('span', 'model'), stat: el('span'), doing: el('span', 'doing') };
      const plate = el('span', 'plate'), top = el('span', 'top');
      top.append(c.name, c.model);
      plate.append(top, c.stat, c.doing);
      root.append(c.pane, plate);
      root.addEventListener('click', () => openSheet(a.id));
      cards.set(a.id, c);
      box.append(root);
    }
    if (c.kind !== j.kind) { c.kind = j.kind; c.pane.innerHTML = scene(j.kind, shirtOf(a.id)); }
    setText(c.name, nameOf(a));
    setText(c.model, modelOf(a));
    setText(c.stat, ['working', 'off', 'unknown'].includes(j.kind) ? KIND[j.kind].label : `${KIND[j.kind].label} ${span(now - j.since)}`);
    setText(c.doing, (['idle', 'off'].includes(KIND[j.kind].group) || j.kind === 'asleep' ? a.project : a.doing) || a.project || '');
  }
}
const setText = (n, t) => { if (n.textContent !== t) n.textContent = t; };

function renderTodo(team, now) {
  const rank = { blocked: 0, loop: 1, stalled: 2, asleep: 3, done: 4 };
  const list = team.filter((t) => t.j.kind in rank).sort((x, y) => rank[x.j.kind] - rank[y.j.kind] || x.j.since - y.j.since);
  const rows = list.map(({ a, j }) => ({ id: a.id, g: KIND[j.kind].group, title: `${nameOf(a)}${KIND[j.kind].label} ${span(now - j.since)}`, text: ADVICE[j.kind][0] }));
  const key = JSON.stringify(rows);
  if ($('todo').dataset.key === key) return;
  $('todo').dataset.key = key;
  if (!rows.length) return $('todo').replaceChildren(el('li', 'none', team.length ? '沒有，大家都在忙。' : '目前沒有。'));
  $('todo').replaceChildren(...rows.map((r) => {
    const li = el('li'), b = el('button'), s = el('span');
    b.type = 'button';
    s.append(el('b', '', r.title), el('span', '', r.text));
    b.append(el('i', r.g), s);
    b.addEventListener('click', () => openSheet(r.id));
    li.append(b);
    return li;
  }));
}

const logRows = new Map();
function renderLog(team) {
  const box = $('log');
  const alive = new Set(team.map((t) => t.a.id));
  for (const [id, r] of logRows) if (!alive.has(id)) { r.root.remove(); logRows.delete(id); }
  const order = [...team].sort((x, y) => total(y.segs, 'slack') - total(x.segs, 'slack'));
  order.forEach(({ a, segs }, i) => {
    let r = logRows.get(a.id);
    if (!r) {
      r = { root: el('button', 'card'), name: el('b'), sum: el('span'), strip: el('span', 'strip') };
      r.root.type = 'button';
      const who = el('span', 'who');
      who.append(r.name, r.sum);
      r.root.append(who, r.strip);
      r.root.addEventListener('click', () => openSheet(a.id));
      logRows.set(a.id, r);
    }
    setText(r.name, nameOf(a));
    const m = (g) => Math.round(total(segs, g) / MIN);
    setText(r.sum, `做事 ${m('working')} 分，等你 ${m('blocked')} 分，偷懶 ${m('slack')} 分`);
    r.strip.replaceChildren(...segs.map((s) => {
      const n = el('i', s.g);
      n.style.flexGrow = ((s.e - s.s) / 1000).toFixed(1);
      n.title = `${SEG[s.g]} ${span(s.e - s.s)}`;
      return n;
    }));
    if (box.children[i] !== r.root) box.insertBefore(r.root, box.children[i] || null);
  });
}
const SEG = { working: '做事', blocked: '等你', slack: '偷懶', idle: '待命', off: '不在' };

/* ---------- 詳細資料 ---------- */

const sheet = $('sheet');
function openSheet(id) {
  opened = id;
  render();
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener('close', () => { opened = null; });
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
$('sheet-close').addEventListener('click', () => sheet.close());
$('sheet-copy').addEventListener('click', (e) => copy($('sheet-prompt').textContent, e.currentTarget));
$('sheet-demo').hidden = LIVE;

function renderSheet(t, now) {
  if (!t) { if (sheet.open) sheet.close(); return; }
  const { a, j, segs } = t;
  setText($('sheet-name'), shortName(a) + (a.project ? `（${a.project}）` : ''));
  setText($('sheet-state'), `${KIND[j.kind].label} ${span(now - j.since)}${a.doing ? '，' + a.doing : ''}`);
  setText($('sheet-model'), '模型：' + (modelOf(a) || (a.source === 'herdr' ? 'Herdr 沒有提供' : '等他第一次動作才會知道')));
  setText($('sheet-advice'), ADVICE[j.kind][0]);
  $('sheet-nudge').hidden = !ADVICE[j.kind][1];
  setText($('sheet-prompt'), ADVICE[j.kind][1]);
  const clock = (ms) => new Date(ms).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
  $('sheet-table').tBodies[0].replaceChildren(...segs.filter((s) => s.g !== 'off').reverse().map((s) => {
    const tr = el('tr'), what = el('td');
    what.append(el('i', 'k ' + s.g), SEG[s.g]);
    tr.append(el('td', '', clock(s.s)), what, el('td', '', span(s.e - s.s)));
    return tr;
  }));
  if (!LIVE) for (const b of $('sheet-poses').children) b.setAttribute('aria-pressed', String(b.dataset.kind === j.kind));
}

async function copy(text, button) {
  const before = button.dataset.label ||= button.textContent;
  let ok = true;
  try { await navigator.clipboard.writeText(text); } catch {
    // http 的區網網址不能用新的剪貼簿功能，改用舊方法
    const ta = el('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    (sheet.open ? sheet : document.body).append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  button.textContent = ok ? '已複製' : '複製失敗，請長按選取文字';
  setTimeout(() => { button.textContent = before; }, 2000);
}

/* ---------- 說明頁 ---------- */

for (const pre of document.querySelectorAll('pre[data-copy]')) {
  const box = el('div', 'copyable'), b = el('button', '', '複製');
  b.type = 'button';
  pre.replaceWith(box);
  box.append(pre, b);
  b.addEventListener('click', () => copy(pre.textContent, b));
}

const ROLES = [
  ['researcher', 'Haiku', '查資料、讀文件、弄懂現有的程式。只看不改。'],
  ['builder', 'Sonnet', '寫程式、改檔案、實際跑過一次。失敗兩次就回報，不硬試。'],
  ['reviewer', 'Opus', '上線前挑毛病，自己重跑測試。只找問題，不動手修。'],
];
$('roles').append(...ROLES.map(([id, model, text]) => {
  const d = el('div', 'role'), a = el('a', '', '看完整設定');
  a.href = `https://github.com/TysonRexLin/TysonRexLin.github.io/blob/main/teamwork/agents/${id}.md`;
  d.append(el('h3', '', NAMES[id]), el('p', '', text), el('p', 'uses', '模型：' + model), a);
  return d;
}));

function route() {
  const id = ['office', 'team', 'connect'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'office';
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== id;
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.hash === '#' + id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();

/* ---------- 資料來源 ---------- */

function startDemo() {
  const t0 = Date.now();
  const ago = (m) => t0 - m * MIN;
  const make = (role, model, status, doing, hist, extra = {}) => {
    const history = hist.map(([s, m]) => ({ s, t: ago(m) }));
    return { id: 'demo-' + role, source: 'demo', role, model, no: 1, project: '示範專案', status, since: history.at(-1).t, last: t0, doing, loopSince: 0, history, ...extra };
  };
  const agents = [
    make('lead', 'claude-opus-5-6', 'working', '派工作給 builder', [['working', 58], ['done', 41], ['working', 38]]),
    make('researcher', 'claude-haiku-5-5', 'done', '做完了', [['working', 55], ['blocked', 40], ['working', 34], ['done', 13]]),
    make('builder', 'claude-sonnet-5-6', 'working', '修改 app.js', [['idle', 57], ['working', 36], ['blocked', 21], ['working', 19]]),
    make('reviewer', 'claude-opus-5-6', 'blocked', '想跑指令：跑測試，等你同意', [['idle', 50], ['working', 27], ['blocked', 4]]),
    make('測試員', 'claude-sonnet-5-6', 'working', '跑指令：重跑測試', [['idle', 45], ['working', 30]], { loopSince: ago(7) }),
    make('文件員', 'claude-haiku-5-5', 'done', '做完了', [['working', 33], ['done', 2]]),
  ];
  state = { now: t0, at: performance.now(), agents };

  const chores = {
    'demo-lead': ['派工作給 builder', '讀 README.md', '更新待辦清單', '跟同事講話'],
    'demo-builder': ['修改 app.js', '跑指令：啟動網站', '讀 style.css', '修改 index.html'],
  };
  let n = 0;
  setInterval(() => {
    n += 1;
    for (const a of agents) {
      if (a.status === 'working' && chores[a.id] && !a.frozen) { a.doing = chores[a.id][n % 4]; a.last = Date.now(); }
      if (a.loopSince) a.last = Date.now();
    }
    render();
  }, 4000);

  // 讓人試每一種狀態
  const poses = {
    working: ['working', 1, '修改 app.js'], blocked: ['blocked', 4, '想跑指令：安裝套件，等你同意'], done: ['done', 1, '做完了'],
    asleep: ['idle', limit + 8, '沒有工作'], loop: ['working', 9, '跑指令：重跑測試'], stalled: ['working', 14, '跑指令：打包網站'], off: ['off', 1, '交件下班'],
  };
  $('sheet-poses').append(...Object.entries(poses).map(([kind, [status, mins, doing]]) => {
    const b = el('button', '', KIND[kind].label);
    b.type = 'button';
    b.dataset.kind = kind;
    b.addEventListener('click', () => {
      const a = agents.find((x) => x.id === opened);
      const now = Date.now(), m = kind === 'asleep' ? limit + 8 : mins;
      a.history = a.history.filter((h) => h.t < now - m * MIN);
      a.history.push({ s: status, t: now - m * MIN });
      Object.assign(a, {
        status, doing, since: now - m * MIN, frozen: kind === 'stalled',
        last: kind === 'stalled' ? now - 12 * MIN : now, loopSince: kind === 'loop' ? now - 6 * MIN : 0,
      });
      render();
    });
    return b;
  }));
  render();
}

async function poll() {
  try {
    const res = await fetch('state', { cache: 'no-store' });
    if (res.status === 403) throw new Error('鑰匙過期了，請用終端機最新印出來的網址重新打開。');
    if (!res.ok) throw new Error('收發室回應異常，請重開 office.mjs。');
    state = { ...(await res.json()), at: performance.now() };
    error = '';
  } catch (e) {
    if (state) state.at = performance.now();   // 斷線時讓時鐘停住
    error = e instanceof TypeError ? '收發室沒有回應。請確認電腦上的 office.mjs 還開著，畫面停在最後一次的狀態。' : e.message;
  }
  render();
  setTimeout(poll, document.hidden ? 10_000 : 2000);
}

if (LIVE) { render(); poll(); } else startDemo();
