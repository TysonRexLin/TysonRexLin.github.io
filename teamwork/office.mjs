#!/usr/bin/env node
// AI 工作室的「收發室」：在你自己的電腦上跑，收集 agent 狀態，並提供即時畫面。
// 不需要安裝任何套件，Node 18 以上即可。
//
//   node office.mjs                開張，然後打開 http://127.0.0.1:4747
//   node office.mjs --lan          同一個 Wi-Fi 的手機也能看（網址會帶鑰匙）
//   node office.mjs --port 5000    換連接埠
//   node office.mjs hooks          印出要貼進 Claude Code 設定的內容
//   node office.mjs report         給 Claude Code 的 hook 呼叫用，不用自己執行

import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const command = args.find((a) => !a.startsWith('-') && !/^\d+$/.test(a)) || 'serve';
const portFlag = args.indexOf('--port');
const PORT = portFlag >= 0 ? Number(args[portFlag + 1]) : 4747;
const LAN = args.includes('--lan');
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error('--port 後面要接 1 到 65535 的數字');
  process.exit(2);
}

const MIN = 60_000;
const HISTORY = 60 * MIN;     // 出勤紀錄保留一小時
const KEEP_GONE = 10 * MIN;   // 下班後鐵捲門再留十分鐘

/* ------------------------------------------------------------------ */
/* report：hook 觸發時執行。先在這裡把內容縮到最少，再送給收發室。        */
/* ------------------------------------------------------------------ */

const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
const clip = (s, n = 48) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};

function describe(tool, input = {}) {
  if (tool === 'Bash' || tool === 'PowerShell') {
    // 指令內容可能有密碼，所以只留說明文字，或第一個字
    const words = String(input.command || '').trim().split(/\s+/).filter((w) => !/^\w+=/.test(w));
    return '跑指令：' + (clip(input.description) || clip(base(words[0]), 24) || '終端機');
  }
  if (['Edit', 'MultiEdit', 'Write', 'NotebookEdit'].includes(tool)) return '修改 ' + clip(base(input.file_path || input.notebook_path));
  if (tool === 'Read') return '讀 ' + clip(base(input.file_path));
  if (tool === 'Grep' || tool === 'Glob') return '在專案裡找東西';
  if (tool === 'WebSearch') return '上網查資料';
  if (tool === 'WebFetch') { try { return '看網頁 ' + new URL(input.url).host; } catch { return '看網頁'; } }
  if (tool === 'Agent' || tool === 'Task') return '派工作給 ' + (clip(input.subagent_type, 24) || '同事');
  if (tool === 'SendMessage') return '跟同事講話';
  if (/^(TodoWrite|Task[A-Z])/.test(tool)) return '更新待辦清單';
  if (tool.startsWith('mcp__')) return '使用 ' + clip(tool.split('__')[1], 24);
  return '使用 ' + clip(tool, 24);
}

function slim(p) {
  const out = {
    ts: Math.round(performance.timeOrigin),
    event: p.hook_event_name,
    session: p.session_id,
    agent: p.agent_id,
    type: p.agent_type,
    project: base(p.cwd),
    source: p.source,
    notice: p.notification_type,
    teammate: p.teammate_name,
    pane: process.env.HERDR_PANE_ID,
    model: p.model,
  };
  if (p.tool_name) {
    out.tool = p.tool_name;
    out.doing = describe(p.tool_name, p.tool_input);
    out.sig = createHash('sha256').update(p.tool_name + JSON.stringify(p.tool_input ?? null)).digest('hex').slice(0, 16);
  }
  return out;
}

async function report() {
  try {
    let raw = '';
    for await (const chunk of process.stdin) raw += chunk;
    const body = JSON.stringify(slim(JSON.parse(raw)));
    await new Promise((done) => {
      const req = http.request({
        host: '127.0.0.1', port: PORT, path: '/hook', method: 'POST', timeout: 800,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-teamwork': '1' },
      }, (res) => { res.resume(); res.on('end', done); });
      req.on('error', done);
      req.on('timeout', () => { req.destroy(); done(); });
      req.end(body);
    });
  } catch { /* 收發室沒開也不能影響 agent 工作 */ }
  process.exit(0);
}

function printHooks() {
  const script = fileURLToPath(import.meta.url).replace(/\\/g, '/');
  const cmd = `node "${script}" report` + (PORT === 4747 ? '' : ` --port ${PORT}`);
  const events = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure',
    'PermissionRequest', 'Notification', 'Stop', 'StopFailure', 'SubagentStart', 'SubagentStop',
    'TeammateIdle', 'PreCompact', 'SessionEnd'];
  const hooks = {};
  for (const e of events) {
    const h = { type: 'command', command: cmd, timeout: 5 };
    if (e !== 'SessionEnd') h.async = true;   // 背景執行，不拖慢 agent
    hooks[e] = [{ hooks: [h] }];
  }
  console.log(JSON.stringify({ hooks }, null, 2));
}

/* ------------------------------------------------------------------ */
/* serve：記住每個 agent 的狀態                                          */
/* ------------------------------------------------------------------ */

const agents = new Map();
let herdrOn = false;
let hookSeen = 0;

function hire(id, info, status, now) {
  const sameName = [...agents.values()].filter((a) => a.group === info.group && a.role === info.role).length;
  const a = {
    id, ...info, no: sameName + 1, status, since: now, last: now, doing: '',
    sigs: [], loopSince: 0, history: [{ s: status, t: now }], gone: 0, eventTs: 0, herdrAt: 0,
  };
  agents.set(id, a);
  return a;
}

function setStatus(a, status, now) {
  if (a.status === status) return;
  a.status = status;
  a.since = now;
  a.history.push({ s: status, t: now });
}

// 連續四次一模一樣，或最近八次只在兩件事之間打轉
function looping(sigs) {
  const four = sigs.slice(-4), eight = sigs.slice(-8);
  return (four.length === 4 && new Set(four).size === 1) || (eight.length === 8 && new Set(eight).size <= 2);
}

function onHook(p, now = Date.now()) {
  if (typeof p.session !== 'string' || typeof p.event !== 'string') return;
  hookSeen = now;
  const mainId = 'c:' + p.session;

  if (p.event === 'TeammateIdle') {
    for (const a of agents.values()) {
      if (a.group === mainId && a.id !== mainId && p.teammate && (a.id.includes(p.teammate) || a.role === p.teammate)) {
        setStatus(a, 'done', now); a.last = now; a.doing = '手上的工作做完了';
      }
    }
    return;
  }

  const id = p.agent ? `${mainId}:${p.agent}` : mainId;
  const gone = p.event === 'SessionEnd' || p.event === 'SubagentStop';
  let a = agents.get(id);
  if (!a) {
    if (gone) return;
    a = hire(id, {
      source: 'claude', group: mainId, project: clip(p.project, 40),
      role: clip(p.type, 40) || (p.agent ? 'subagent' : 'lead'),
    }, 'idle', now);
  }
  if (p.pane && !p.agent) a.pane = p.pane;

  // hook 在背景執行，抵達順序可能顛倒：比較舊的事件只更新「還活著」
  a.last = now;
  const ts = Number(p.ts) || now;
  if (ts < a.eventTs) return;
  a.eventTs = ts;
  if (typeof p.model === 'string' && p.model) a.model = clip(p.model, 60);   // 每次都更新，中途換模型也看得到
  a.gone = 0;

  // Herdr 看得到同一個 agent 時，忙不忙以 Herdr 為準
  const herdrKnows = now - a.herdrAt < 8000;
  const set = (s, doing) => {
    if (!herdrKnows || s === 'off') setStatus(a, s, now);
    if (doing !== undefined) a.doing = doing;
  };
  const clearLoop = () => { a.sigs = []; a.loopSince = 0; };

  switch (p.event) {
    case 'SessionStart':
      if (p.source !== 'compact') { clearLoop(); set('idle', '剛進辦公室'); }
      break;
    case 'UserPromptSubmit': clearLoop(); set('working', '讀你交代的事'); break;
    case 'SubagentStart': clearLoop(); set('working', '剛接到工作'); break;
    case 'PreToolUse':
      a.sigs = [...a.sigs, p.sig].slice(-8);
      if (looping(a.sigs)) a.loopSince ||= now; else a.loopSince = 0;
      if (p.tool === 'AskUserQuestion') set('blocked', '有問題想問你');
      else if (p.tool === 'ExitPlanMode') set('blocked', '計畫寫好了，等你看');
      else set('working', clip(p.doing, 60));
      break;
    case 'PostToolUse': case 'PostToolUseFailure': set('working'); break;
    case 'PreCompact': set('working', '整理筆記'); break;
    case 'PermissionRequest': set('blocked', '想' + clip(p.doing, 50) + '，等你同意'); break;
    case 'Notification':
      if (['permission_prompt', 'agent_needs_input', 'elicitation_dialog', 'elicitation_url_dialog'].includes(p.notice)) {
        set('blocked', a.status === 'blocked' ? a.doing : '等你回覆');
      }
      break;
    case 'Stop': clearLoop(); set('done', '做完了'); break;
    case 'StopFailure': clearLoop(); set('blocked', '遇到錯誤，停下來了'); break;
    case 'SubagentStop': clearLoop(); set('off', '交件下班'); a.gone = now; break;
    case 'SessionEnd':
      for (const x of agents.values()) {
        if (x.group === mainId && !x.gone) { x.loopSince = 0; setStatus(x, 'off', now); x.doing = '下班了'; x.gone = now; }
      }
      break;
  }
}

function onHerdr(list, now = Date.now()) {
  const seen = new Set();
  for (const h of list) {
    if (!h || typeof h.terminal_id !== 'string') continue;
    const status = ['idle', 'working', 'blocked', 'done'].includes(h.agent_status) ? h.agent_status : 'unknown';

    // 同一個 agent 如果也有裝 hook，就併成一扇窗
    const twin = [...agents.values()].find((a) => a.source === 'claude' && a.id === a.group && !a.gone
      && ((h.agent_session && a.id === 'c:' + h.agent_session.value) || (a.pane && a.pane === h.pane_id)));
    if (twin) {
      agents.delete('h:' + h.terminal_id);
      if (status !== 'unknown') {
        twin.herdrAt = now;
        setStatus(twin, status, now);
        if (status === 'working') twin.doing = twin.doing.replace(/^想(.*)，等你同意$/, '$1');   // 你已經按了同意
      }
      continue;
    }

    const id = 'h:' + h.terminal_id;
    seen.add(id);
    const role = clip(h.name || h.display_agent || h.agent, 40) || 'agent';
    const a = agents.get(id) || hire(id, {
      source: 'herdr', group: h.workspace_id, role, project: clip(base(h.foreground_cwd || h.cwd), 40),
    }, status, now);
    a.role = role;
    a.gone = 0;
    a.doing = clip(h.title || h.terminal_title_stripped || h.terminal_title, 60);
    a.last = now;
    setStatus(a, status, now);
  }
  for (const a of agents.values()) {
    if (a.source === 'herdr' && !seen.has(a.id) && !a.gone) { setStatus(a, 'off', now); a.gone = now; a.doing = '下班了'; }
  }
}

function pollHerdr() {
  execFile('herdr', ['agent', 'list'], { timeout: 4000, windowsHide: true, maxBuffer: 4 << 20 }, (err, stdout) => {
    let wait = 2000;
    if (err) {
      herdrOn = false;
      onHerdr([]);
      wait = err.code === 'ENOENT' ? 30_000 : 5000;
    } else {
      try {
        const data = JSON.parse(stdout);
        const list = data?.result?.agents;
        herdrOn = Array.isArray(list);
        if (herdrOn) onHerdr(list);
      } catch { herdrOn = false; }
    }
    setTimeout(pollHerdr, wait);
  });
}

function sweep(now = Date.now()) {
  for (const a of agents.values()) {
    if (a.gone && now - a.gone > KEEP_GONE) { agents.delete(a.id); continue; }
    while (a.history.length > 1 && a.history[1].t < now - HISTORY) a.history.shift();
  }
}

function snapshot(now = Date.now()) {
  sweep(now);
  return {
    now, herdr: herdrOn, hooks: hookSeen > 0,
    agents: [...agents.values()].map((a) => ({
      id: a.id, source: a.source, group: a.group, role: a.role, no: a.no, project: a.project, model: a.model,
      status: a.status, since: a.since, last: a.last, doing: a.doing, loopSince: a.loopSince, history: a.history,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* 網頁伺服器                                                            */
/* ------------------------------------------------------------------ */

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
};
const KEY = randomBytes(12).toString('hex');
const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const sameKey = (k) => typeof k === 'string' && k.length === KEY.length && timingSafeEqual(Buffer.from(k), Buffer.from(KEY));

async function handle(req, res) {
  const send = (code, body = '', headers = {}) => {
    res.writeHead(code, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...headers });
    res.end(body);
  };
  const url = new URL(req.url, 'http://x');
  const local = isLocal(req);

  if (local) {
    // 擋掉別的網站假冒本機網址來偷看
    if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) return send(403, 'forbidden');
  } else {
    const cookie = /(?:^|;\s*)teamwork=([0-9a-f]+)/.exec(req.headers.cookie || '')?.[1];
    if (sameKey(url.searchParams.get('key'))) {
      return send(302, '', { location: '/', 'set-cookie': `teamwork=${KEY}; HttpOnly; SameSite=Strict; Path=/` });
    }
    if (!sameKey(cookie)) return send(403, '鑰匙不對，請用終端機印出來的完整網址打開', { 'content-type': 'text/plain; charset=utf-8' });
  }

  if (req.method === 'POST' && url.pathname === '/hook') {
    // 只收本機的 hook；瀏覽器裡的網頁沒辦法帶這個標頭跨站送過來
    if (!local || req.headers['x-teamwork'] !== '1') return send(403);
    let raw = '';
    for await (const c of req) { raw += c; if (raw.length > 20_000) return send(413); }
    try { onHook(JSON.parse(raw)); } catch { return send(400); }
    return send(204);
  }
  if (req.method !== 'GET') return send(405);
  if (url.pathname === '/state') return send(200, JSON.stringify(snapshot()), { 'content-type': 'application/json' });

  const file = FILES[url.pathname];
  if (!file) return send(404, 'not found');
  let body = await readFile(path.join(HERE, file[0]), 'utf8');
  if (file[0] === 'index.html') body = body.replace('data-mode="demo"', 'data-mode="live"');
  return send(200, body, { 'content-type': file[1] });
}

function serve() {
  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => { console.error(e.message); if (!res.headersSent) res.writeHead(500); res.end(); });
  });
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE'
      ? `連接埠 ${PORT} 已經有人在用。可能已經開張了，或改用：node office.mjs --port ${PORT + 1}`
      : e.message);
    process.exit(1);
  });
  server.listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`AI 工作室開張了：http://127.0.0.1:${PORT}`);
    if (LAN) {
      const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal);
      for (const i of ips) console.log(`手機（同一個 Wi-Fi）打開：http://${i.address}:${PORT}/?key=${KEY}`);
      console.log('這個網址等於鑰匙，不要貼給別人。每次重開都會換一把。');
    }
    console.log('按 Ctrl+C 打烊');
  });
  pollHerdr();
}

if (command === 'report') report();
else if (command === 'hooks') printHooks();
else if (command === 'serve') serve();
else { console.error('不認得的指令：' + command); process.exit(2); }
