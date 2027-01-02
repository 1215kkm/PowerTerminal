/* 🖥 다른 PC 의 PT 연결 (2026-10-30 CEO) — 같은 사람이 여러 PC 에 PT 를 깔고, 메인 PC 화면에서 다른 PC 의 세션도 같이 쓴다.
   - 짝 맺기: 메인 PC 에 그 PC 주소 + 그 PC 화면의 4자리 코드 → 그 PC 의 /api/pair 로 열쇠(토큰)를 받아 peers.json 에 둔다.
   - 다른 PC 의 세션은 메인의 세션 목록에 "<PC id>~<세션 id>" 로 섞어 보낸다. 화면은 그 id 를 평소처럼 쓰고,
     메인 서버가 id 에 "~" 가 든 요청(주소·쿼리·본문)과 터미널 연결(/term)을 그 PC 로 대신 보내고 받는다.
   - 주소: 같은 곳이면 내부 주소(192.168…), 다른 곳이면 그 PC 의 외부 주소(터널). 외부 주소는 PT 를 다시 켜면 바뀌므로
     각 PT 가 자기 지금 주소를 사장님 GitHub 비공개 gist 에 적고(gh), 연결이 끊기면 거기서 새 주소를 찾는다.
   보안: 열쇠는 그 PC 의 터미널 전권이다 — 이 파일(peers.json)은 이 PC 데이터 폴더에만 두고 화면에는 내보내지 않는다. */
const http = require('http'), https = require('https'), crypto = require('crypto'), os = require('os'), fs = require('fs'), path = require('path');
const { execFile } = require('child_process');
const WebSocket = require('ws');

module.exports = function peersModule(app, ctx) {
  const { dataFile, readJson, config, saveConfig, PORT, getTunnelUrl } = ctx;
  const FILE = dataFile('peers.json');
  let peers = (() => { try { const a = readJson(FILE); return Array.isArray(a) ? a : []; } catch (e) { return []; } })();
  const save = () => { try { fs.writeFileSync(FILE, JSON.stringify(peers, null, 2)); } catch (e) {} };
  if (!config.machineId) { config.machineId = crypto.randomBytes(6).toString('hex'); try { saveConfig(); } catch (e) {} }
  const ID_RE = /^[a-z0-9]{6,12}$/i;
  const byId = id => peers.find(p => p.id === id);
  let powerApi = null;   // ⏻⚡ power.js (맨 아래에서 붙인다)

  // ── 작은 HTTP 도우미 (응답 본문 Buffer, 머리글 포함)
  function req(base, method, pth, { headers = {}, body = null, timeout = 8000 } = {}) {
    return new Promise((resolve, reject) => {
      let u; try { u = new URL(pth, base); } catch (e) { return reject(e); }
      const mod = u.protocol === 'https:' ? https : http;
      const r = mod.request(u, { method, headers, timeout }, res => {
        const chunks = []; res.on('data', c => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      r.on('timeout', () => r.destroy(new Error('timeout')));
      r.on('error', reject);
      if (body) r.write(body);
      r.end();
    });
  }
  const jget = async (base, pth, token, timeout) => {
    const r = await req(base, 'GET', pth, { headers: { 'x-pt-token': token || '' }, timeout });
    if (r.status !== 200) throw new Error('HTTP ' + r.status);
    return JSON.parse(r.body.toString('utf8'));
  };
  const normAddr = a => {
    a = String(a || '').trim().replace(/\/+$/, '');
    if (!a) return '';
    if (!/^https?:\/\//i.test(a)) a = 'http://' + a;
    try { const u = new URL(a); if (u.protocol === 'http:' && !u.port && /^\d+\.\d+\.\d+\.\d+$|^localhost$/i.test(u.hostname)) u.port = '7777'; return u.origin; } catch (e) { return ''; }
  };
  // 그 PC 의 /api/info 로 주소 후보를 모은다: 지금 쓴 주소 → 내부 주소들 → 외부 주소
  const candidates = (info, used) => {
    const out = [];
    const add = u => { u = normAddr(u); if (u && !out.includes(u)) out.push(u); };
    if (used) add(used);
    for (const ip of (info.ips || [])) add('http://' + ip + ':' + (info.port || 7777));
    if (info.tunnelUrl) add(info.tunnelUrl);
    return out;
  };

  // ── 주소 알림판(gist): 내 지금 주소를 적고, 다른 PC 의 새 주소를 읽는다. gh 가 없거나 로그인 안 돼 있으면 조용히 건너뛴다
  const GIST_NAME = 'powerterminal-addresses.json';
  let gistId = config.peerGistId || '';
  const gh = (args, input) => new Promise(resolve => {
    const p = execFile('gh', args, { windowsHide: true, timeout: 20000, maxBuffer: 4 * 1024 * 1024 }, (e, so) => resolve(e ? null : String(so || '')));
    if (input != null) { try { p.stdin.end(input); } catch (e) {} }
  });
  async function findGist() {
    if (gistId) return gistId;
    const out = await gh(['api', 'gists?per_page=100']);
    if (!out) return '';
    try { const g = JSON.parse(out).find(x => x.files && x.files[GIST_NAME]); if (g) { gistId = g.id; config.peerGistId = gistId; saveConfig(); } } catch (e) {}
    return gistId;
  }
  let boardCache = null, boardAt = 0;
  async function readBoard() {
    if (boardCache && Date.now() - boardAt < 120000) return boardCache;
    boardCache = await readBoardNow(); boardAt = Date.now(); return boardCache;
  }
  async function readBoardNow() {
    const id = await findGist(); if (!id) return {};
    const out = await gh(['api', 'gists/' + id]);
    try { return JSON.parse(JSON.parse(out).files[GIST_NAME].content) || {}; } catch (e) { return {}; }
  }
  let lastPub = '';
  async function publishMe() {
    const info = { name: os.hostname(), port: PORT, tunnelUrl: getTunnelUrl() || '', ips: lanIps(), at: Date.now() };
    const sig = JSON.stringify([info.tunnelUrl, info.ips]);
    if (sig === lastPub || !info.tunnelUrl || !(config.isPeer || peers.length)) return;   // 연결된 PC 일 때만 (폰 연결만 쓰는 PC 는 안 적는다)
    let id = await findGist();
    let board = id ? await readBoard() : {};
    board[config.machineId] = info;
    const content = JSON.stringify(board, null, 2);
    if (!id) {   // 처음: 비공개 gist 를 만든다 (주소만 적는다 — 열쇠는 절대 안 적는다)
      const out = await gh(['api', 'gists', '--input', '-'], JSON.stringify({ description: 'PowerTerminal PC addresses (no keys)', public: false, files: { [GIST_NAME]: { content } } }));
      try { gistId = JSON.parse(out).id; config.peerGistId = gistId; saveConfig(); } catch (e) { return; }
    } else {
      const out = await gh(['api', '-X', 'PATCH', 'gists/' + id, '--input', '-'], JSON.stringify({ files: { [GIST_NAME]: { content } } }));
      if (!out) return;
    }
    lastPub = sig;
  }
  function lanIps() {
    const ips = [];
    for (const addrs of Object.values(os.networkInterfaces())) for (const a of addrs) if (a.family === 'IPv4' && !a.internal) ips.push(a.address);
    return ips;
  }
  setTimeout(() => publishMe().catch(() => {}), 20000);
  setInterval(() => publishMe().catch(() => {}), 5 * 60000);

  // ── 살아 있는 주소 찾기 (마지막에 된 주소 → 나머지 후보 → 알림판)
  const working = new Map();   // peer id → { base, at }
  /* 꺼진 PC 를 찾느라 이 PC 가 느려지면 안 된다 (2026-11-10: 맥이 꺼져 있자 세션 목록 하나에 11초 — 노트·붙여넣기가 멈춤).
     한 번 못 찾으면 30초 동안은 바로 「없음」, 찾는 중이면 그 찾기를 같이 기다린다(동시에 여러 번 찾지 않는다). */
  const failAt = new Map(), finding = new Map();
  /* 한 번 삐끗했다고 「끊김」 이 되면 안 된다 (2026-11-10: 맥 터널이 20번에 1번꼴로 응답을 놓치자 화면이 붙었다 끊겼다 반복).
     마지막으로 된 때(lastOk)에서 GRACE 안이면 실패해도 「연결됨」 으로 두고 지난 목록을 그대로 보여 준다. 계속 안 되면 그때 끊김. */
  const lastOk = new Map(), GRACE = 25000;
  const recentlyOk = p => Date.now() - (lastOk.get(p.id) || 0) < GRACE;
  function baseOf(p, force) {
    const w = working.get(p.id);
    if (w && !force && Date.now() - w.at < 60000) return Promise.resolve(w.base);
    if (!force && Date.now() - (failAt.get(p.id) || 0) < (recentlyOk(p) ? 3000 : 30000)) return Promise.resolve(null);   // 방금까지 되던 PC 는 3초 뒤 다시 찾는다
    if (finding.has(p.id)) return finding.get(p.id);
    const job = findBase(p).then(b => { if (b) { failAt.delete(p.id); lastOk.set(p.id, Date.now()); } else failAt.set(p.id, Date.now()); return b; }).finally(() => finding.delete(p.id));
    finding.set(p.id, job);
    return job;
  }
  async function findBase(p) {
    const tryBase = async b => { try { const info = await jget(b, '/api/info', p.token, 3500); p.urls = candidates(info, b); p.name = p.name || info.pcName || info.host || ''; p.denied = false; return b; } catch (e) { if (/HTTP 40[13]/.test(e.message)) p.denied = true; return null; } };   // 401 = 그 PC 가 연결을 끊었다(열쇠 취소)
    for (const b of (p.urls || [])) { const ok = await tryBase(b); if (ok) { working.set(p.id, { base: ok, at: Date.now() }); save(); return ok; } }
    if (p.denied) { working.delete(p.id); return null; }   // 그 PC 가 연결을 끊었다 — 새 주소를 찾아도 소용없다
    if (p.machineId) {   // 다른 곳에 있는 PC — 알림판에서 그 PC 의 새 주소
      const board = await readBoard(), e = board[p.machineId];
      if (e) for (const b of candidates(e)) { const ok = await tryBase(b); if (ok) { working.set(p.id, { base: ok, at: Date.now() }); save(); return ok; } }
    }
    working.delete(p.id);
    return null;
  }


  /* ── 👥 손님 열쇠 (2026-11-09 CEO) — 「메인이 그 PC 를 전부 쓰기」 와 「필요한 세션 몇 개만 쓰기」, 그리고 두 PC 가 서로.
     짝을 맺을 때 이 PC 의 터미널 전권 열쇠(config.token) 대신 그 PC 전용 열쇠를 준다. 그 열쇠로 무엇을 쓸 수 있는지는
     이 PC 가 정한다(share: all = 전부 / some = 고른 세션만 / none = 안 줌) — 막는 것도 이 PC 서버가 한다(화면에서 숨기는 게 아니라).
     짝은 양쪽으로 맺는다: 코드를 넣은 쪽(A)이 상대(B)에게 자기 주소와 B 전용 열쇠도 같이 준다. A 는 처음엔 아무것도 안 준다(none) —
     A 의 ⚙ 설정에서 B 에게 줄 세션을 고르면 B 화면에 나온다. 누가 어느 세션을 쓰는 중인지 양쪽 다 보인다. */
  const GFILE = dataFile('guests.json');
  let guests = (() => { try { const a = readJson(GFILE); return Array.isArray(a) ? a : []; } catch (e) { return []; } })();
  const saveG = () => { try { fs.writeFileSync(GFILE, JSON.stringify(guests, null, 2)); } catch (e) {} };
  const myName = () => String(config.pcName || os.hostname() || 'PC').slice(0, 30);
  const myUrls = () => { const o = lanIps().map(ip => 'http://' + ip + ':' + PORT); const t = getTunnelUrl(); if (t) o.push(t); return o; };
  const guestOf = t => (t && guests.find(g => g.token === t)) || null;
  const newGuest = (machineId, name, share) => {
    let g = guests.find(x => machineId && x.machineId === machineId);
    if (!g) { g = { id: crypto.randomBytes(3).toString('hex') + 'gu', machineId, share: share || 'none', sessions: [] }; guests.push(g); }
    Object.assign(g, { name: String(name || g.name || 'PC').slice(0, 30), token: crypto.randomBytes(24).toString('hex'), at: Date.now() });
    saveG(); return g;
  };
  const pk = p => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const canSess = (g, sid) => g.share === 'all' || (g.share === 'some' && (g.sessions || []).includes(sid));
  // 손님 요청이 되는지 — some 이면 고른 세션에 걸린 요청만 (주소의 세션 id, ?sid·?id, 본문 sid·id, 또는 그 세션 폴더 path)
  function guestAllowed(g, r) {
    const p = r.path, m = r.method;
    if (/^\/api\/(peers|guests|pair|peerfiles|rtree\/merge$|me-name)/.test(p)) return false;   // 연결 설정은 손님이 못 바꾼다
    if (p === '/api/peer-hello' && m === 'POST') return true;   // 「내 주소가 바뀌었어요」 — 무엇을 줬든 받는다
    // ⏻⚡ power.js — 랜카드 주소 묻기·깨우기 신호 대신 보내기는 연결된 PC 면 누구나, 이 PC 끄기·다시 시작은 주인이 허용한 PC 만
    if (p === '/api/power/info' && m === 'GET') return true;
    if (p === '/api/power/wake' && m === 'POST') return true;
    if (p === '/api/power') return m === 'POST' && !!g.power;
    if (p === '/api/ai-login' && m === 'GET') return true;                    // 🔒 로그인 됐는지 (몇 개) 만
    if (p === '/api/ai-logout') return m === 'POST' && !!g.power;            // 🔒 AI 로그아웃도 「끄기 허용」 한 PC 만
    if (p.startsWith('/api/ai-login/')) return !!g.power;
    if (p === '/api/screen') return m === 'GET' && !!g.power;                   // 🖥 화면 미리보기도 「끄기 허용」 한 PC 에게만 (screenshot.js)                      // 🔑 AI 로그인 시키기도 같은 허용
    if (p.startsWith('/api/join/')) return p === '/api/join/relay' && m === 'POST' && g.share === 'all';   // ＋ 설치 링크: 「전부」 준 PC 만 대신 잇기 부탁
    if (p === '/api/autostart' || p.startsWith('/api/map')) return false;   // 🛰 관제 지도는 이 PC 주인만
    if (p === '/api/handoffs' && m === 'GET') return true;                   // 걸러서 준다 (server.js)
    g.seen = Date.now();
    if (g.share === 'all') return true;
    if (m === 'GET' && (p === '/api/info' || p === '/api/sessions' || p === '/api/sessions-mem')) return true;
    if (g.share !== 'some') return false;
    const pv = p.match(/^\/preview\/([^/]+)/);   // 🌐 세션 폴더 미리보기(html 화면) — 준 세션만
    if (pv) return canSess(g, decodeURIComponent(pv[1]));
    const sm = p.match(/^\/api\/sessions\/([^/]+)(\/.*)?$/);
    if (sm) return !(m === 'DELETE' && !sm[2]) && canSess(g, decodeURIComponent(sm[1]));   // 세션 지우기는 주인만
    if (/^\/api\/(sessions|rtree\/(receive|start))\/?$/.test(p) && m !== 'GET') return false;   // 새 세션 만들기도 주인(또는 「전부」)만 — 고른 세션 폴더로 새로 여는 것까지 막는다
    const q = r.query || {}, b = (r.body && typeof r.body === 'object') ? r.body : {};
    const sid = q.sid || q.id || b.sid || b.id || b.to;   // b.to = 🤝 다른 PC 의 AI 가 이 세션에 시키는 요청(/api/voice)
    if (sid) return canSess(g, String(sid));
    const fp = q.path || b.path;
    if (fp) return getSessions().some(s => canSess(g, s.id) && pk(s.path) === pk(fp));
    return false;
  }
  const filterSessions = (g, list) => list.filter(s => canSess(g, s.id));
  // 누가 내 세션을 쓰는 중 (손님 터미널 연결) / 내가 그 PC 세션을 쓰는 중 (중계 연결)
  const using = new Map();      // 내 세션 id → Map(손님 id → 연결 수)
  const bridging = new Map();   // "<PC>~<세션>" → 연결 수
  const bump = (m, k, d) => { const n = (m.get(k) || 0) + d; if (n > 0) m.set(k, n); else m.delete(k); };
  function useStart(g, sid, ws) {
    if (!using.has(sid)) using.set(sid, new Map());
    bump(using.get(sid), g.id, 1); g.seen = Date.now();
    const e = { gid: g.id, sid, ws }; gsocks.add(e);
    ws.on('close', () => { gsocks.delete(e); const u = using.get(sid); if (u) { bump(u, g.id, -1); if (!u.size) using.delete(sid); } });
  }
  // 주던 세션을 빼거나 연결을 끊으면 그 PC 가 이미 열어 둔 터미널도 바로 닫는다 (새 요청만 막으면 열린 창으로는 계속 쓸 수 있었다)
  const gsocks = new Set();
  const cutGuests = () => { for (const e of [...gsocks]) { const g = guests.find(x => x.id === e.gid); if (!g || !canSess(g, e.sid)) { gsocks.delete(e); try { e.ws.close(); } catch (x) {} } } };
  const usedBy = sid => [...((using.get(sid) || new Map()).keys())].map(id => (guests.find(g => g.id === id) || {}).name).filter(Boolean);
  // 짝 맺기 받는 쪽: 코드가 맞으면 서버(server.js /api/pair)가 부른다. 상대가 자기 주소·열쇠를 같이 보냈으면 나도 그 PC 를 잇는다
  function pairGuest(body) {
    const back = (body && body.back) || {};
    const g = newGuest(String(back.machineId || ''), back.name || 'PC', 'none');   // 처음엔 아무것도 안 준다 — 줄 세션은 이 PC 주인이 ⚙ 설정에서 고른다 (2026-11-10 CEO: 세 번째 PC 가 내 코드를 넣고 들어오자 세션이 전부 보였다)
    if (back.machineId && back.token && back.machineId !== config.machineId) {
      let p = peers.find(x => x.machineId === back.machineId);
      if (!p) { p = { id: crypto.randomBytes(3).toString('hex') + 'pc' }; peers.push(p); }
      Object.assign(p, { token: String(back.token), machineId: String(back.machineId), name: String(back.name || 'PC').slice(0, 30), urls: [].concat(back.urls || []).map(normAddr).filter(Boolean).slice(0, 8), at: Date.now() });
      save(); working.delete(p.id); sessCache.delete(p.id);
    }
    return { token: g.token, name: myName(), machineId: config.machineId };
  }
  // ⚙ 설정: 이 PC 이름
  app.post('/api/me-name', (req2, res) => {
    const n = String((req2.body && req2.body.name) || '').trim().slice(0, 30);
    config.pcName = n; saveConfig(); res.json({ ok: true, name: myName() });
  });
  // ⚙ 설정: 그 PC 에게 줄 내 세션
  app.patch('/api/guests/:id', (req2, res) => {
    const g = guests.find(x => x.id === req2.params.id); if (!g) return res.status(404).json({ error: 'no guest' });
    const b = req2.body || {};
    if (['all', 'some', 'none'].includes(b.share)) g.share = b.share;
    if (Array.isArray(b.sessions)) g.sessions = b.sessions.map(String).filter(x => ID_RE.test(x)).slice(0, 200);
    if (typeof b.power === 'boolean') g.power = b.power;   // ⏻ 그 PC 가 이 PC 를 끄기·다시 시작·잠자기 해도 되는지
    saveG(); cutGuests(); res.json({ ok: true });
  });
  // 🔑 연결 코드를 바꾸면 — 이 PC 를 쓰던 다른 PC 의 열쇠를 모두 버린다 (열린 터미널도 닫힌다)
  function revokeGuests() { const n = guests.length; guests = []; saveG(); cutGuests(); return n; }
  /* 📍 내 주소가 바뀌면(PC 를 다시 켜면 외부 주소가 새로 생긴다) 이어 둔 PC 들에 직접 알린다 — 그 PC 들 주소는 그대로이니 닿는다.
     둘 다 다시 켜져 서로 옛 주소만 알 때는 주소 알림판(gist)이 마지막 길. 같은 주소가 계속 되는 Tailscale(100.x)이면 이것도 필요 없다. */
  let lastHello = '';
  async function helloPeers() {
    const urls = myUrls(), sig = JSON.stringify(urls) + '|' + myName();
    if (sig === lastHello || !peers.length) return;
    let allOk = true;
    await Promise.all(peers.map(async p => {
      const b = await baseOf(p).catch(() => null); if (!b) { allOk = false; return; }
      try { const { r } = await jpost(b, '/api/peer-hello', p.token, { machineId: config.machineId, name: myName(), urls }, 10000); if (r.status !== 200 && r.status !== 403) allOk = false; } catch (e) { allOk = false; }
    }));
    if (allOk) lastHello = sig;
  }
  setTimeout(() => helloPeers().catch(() => {}), 25000);
  setInterval(() => helloPeers().catch(() => {}), 60000);
  app.post('/api/peer-hello', (req2, res) => {
    const g = req2.ptGuest, b = req2.body || {};
    if (!g || !b.machineId || g.machineId !== b.machineId) return res.status(403).json({ error: 'guest only' });
    const p = peers.find(x => x.machineId === b.machineId);
    if (p) { const u = [].concat(b.urls || []).map(normAddr).filter(Boolean).slice(0, 8); if (u.length) p.urls = u; working.delete(p.id); save(); }
    if (b.name) g.name = String(b.name).slice(0, 30);
    saveG(); res.json({ ok: true });
  });
  app.delete('/api/guests/:id', (req2, res) => { guests = guests.filter(x => x.id !== req2.params.id); saveG(); cutGuests(); res.json({ ok: true }); });

  // ── 짝 맺기·목록·끊기
  app.get('/api/peers', async (req2, res) => {
    const titleOf = (pid, sid) => lastTitle.get(pid + '~' + sid) || sid;
    const gView = g => g && { id: g.id, share: g.share, sessions: g.sessions || [], seen: g.seen || 0, power: !!g.power,
      usingNow: [...using.entries()].filter(([, m]) => m.has(g.id)).map(([sid]) => (getSessions().find(o => o.id === sid) || {}).title || sid) };
    const list = await Promise.all(peers.map(async p => {
      const b = await Promise.race([baseOf(p).catch(() => null), new Promise(r => setTimeout(() => r(null), 1500))]);   // 꺼진 PC 를 찾느라 설정 화면이 멈추지 않게
      if (b && powerApi) powerApi.maybeLearn(p);
      const mine = [...bridging.keys()].filter(k => k.startsWith(p.id + '~')).map(k => titleOf(p.id, k.slice(p.id.length + 1)));
      const c = sessCache.get(p.id);
      return { id: p.id, name: p.name, online: !!b || (!p.denied && recentlyOk(p)), addr: b || (p.urls || [])[0] || '', at: p.at, canPower: !!p.canPower, wake: !!(p.wake && (p.wake.macs || []).length), theirCount: c ? c.list.filter(o => o && o.id && !o.autoClose).length : null,
               usingNow: mine, hidden: (p.hidden || []).map(sid => ({ sid, title: lastTitle.get(p.id + '~' + sid) || sid })), guest: gView(guests.find(g => g.machineId && g.machineId === p.machineId)) };
    }));
    // 나를 이었지만 나는 그 PC 를 안 이은 경우(옛 버전 PT) — 그 PC 에게 줄 것만 고를 수 있게
    const lone = guests.filter(g => !peers.some(p => p.machineId && p.machineId === g.machineId)).map(g => ({ id: '', name: g.name, online: false, lone: true, guest: gView(g) }));
    const mySess = getSessions().filter(o => !o.autoClose).map(o => ({ id: o.id, title: o.title }));
    res.json({ me: { name: myName(), host: os.hostname(), machineId: config.machineId, ips: lanIps(), port: PORT, tunnelUrl: getTunnelUrl() || '', board: !!gistId }, peers: list.concat(lone), mySessions: mySess });
  });
  app.post('/api/peers', async (req2, res) => {
    const addr = normAddr(req2.body && req2.body.addr), code = String((req2.body && req2.body.code) || '').trim();
    if (!addr) return res.status(400).json({ error: 'addr' });
    if (!/^\d{4}$/.test(code)) return res.status(400).json({ error: 'code' });
    let token = '';
    const backTok = crypto.randomBytes(24).toString('hex');   // 그 PC 가 나를 쓸 열쇠 — 처음엔 아무 세션도 안 준다
    try {
      const r = await req(addr, 'POST', '/api/pair', { headers: { 'Content-Type': 'application/json', 'x-pt-peer': '1' }, body: JSON.stringify({ code, back: { machineId: config.machineId, name: myName(), urls: myUrls(), token: backTok } }), timeout: 8000 });
      if (r.status === 401) return res.status(401).json({ error: 'bad_code' });
      if (r.status === 429) return res.status(429).json({ error: 'too_many' });
      const ck = [].concat(r.headers['set-cookie'] || []).join(';');
      try { const j = JSON.parse(r.body.toString('utf8')); if (j && j.token) token = String(j.token); } catch (e) {}   // 새 PT: 이 PC 전용 열쇠
      if (!token) token = (ck.split('cc_token=')[1] || '').split(';')[0];
      if (!token) { const info = await jget(addr, '/api/info', '', 4000).catch(() => null); token = info && info.token || ''; }   // 같은 PC(localhost)면 코드 없이 통과 — 정보에서 받는다
    } catch (e) { return res.status(502).json({ error: 'unreachable', detail: e.message }); }
    if (!token) return res.status(401).json({ error: 'bad_code' });
    let info; try { info = await jget(addr, '/api/info', token, 6000); } catch (e) { return res.status(502).json({ error: 'unreachable', detail: e.message }); }
    if (info.machineId && info.machineId === config.machineId) return res.status(400).json({ error: 'self' });
    let p = peers.find(x => info.machineId && x.machineId === info.machineId);
    if (!p) { p = { id: crypto.randomBytes(3).toString('hex') + 'pc' }; peers.push(p); }
    Object.assign(p, { token, machineId: info.machineId || '', name: (req2.body && String(req2.body.name || '').trim().slice(0, 30)) || info.pcName || info.host || addr, urls: candidates(info, addr), at: Date.now() });
    save(); working.set(p.id, { base: addr, at: Date.now() }); sessCache.delete(p.id);
    if (info.machineId) {   // 그 PC 가 나를 쓸 열쇠 (그 PC 가 새 PT 일 때만 쓰인다)
      let g = guests.find(x => x.machineId === info.machineId);
      if (!g) { g = { id: crypto.randomBytes(3).toString('hex') + 'gu', machineId: info.machineId, share: 'none', sessions: [] }; guests.push(g); }
      Object.assign(g, { name: p.name, token: backTok, at: Date.now() }); saveG();
    }
    res.json({ ok: true, peer: { id: p.id, name: p.name } });
  });
  // 다른 PC 세션의 ✕ = 이 화면에서만 빼기 (그 PC 의 세션을 지우지 않는다 — 그 PC 에서는 계속 돈다). 새로고침해도 빠진 채로
  app.post('/api/peers/:id/hide', (req2, res) => {
    const p = byId(req2.params.id); if (!p) return res.status(404).json({ error: 'no peer' });
    const sid = String((req2.body && req2.body.sid) || ''), on = !(req2.body && req2.body.show);
    if (!ID_RE.test(sid)) return res.status(400).json({ error: 'sid' });
    p.hidden = (p.hidden || []).filter(x => x !== sid); if (on) p.hidden.push(sid);
    p.hidden = p.hidden.slice(-300); save(); sessCache.delete(p.id); res.json({ ok: true });
  });
  app.patch('/api/peers/:id', (req2, res) => {
    const p = byId(req2.params.id); if (!p) return res.status(404).json({ error: 'no peer' });
    if (typeof req2.body.name === 'string') p.name = req2.body.name.trim().slice(0, 30) || p.name;
    save(); res.json({ ok: true });
  });
  app.delete('/api/peers/:id', (req2, res) => {
    const gone = byId(req2.params.id);
    if (gone && gone.machineId) { guests = guests.filter(g => g.machineId !== gone.machineId); saveG(); cutGuests(); }   // 끊으면 그 PC 가 나를 쓰던 열쇠도 버린다
    peers = peers.filter(p => p.id !== req2.params.id); save(); working.delete(req2.params.id); sessCache.delete(req2.params.id);
    res.json({ ok: true });
  });

  // ── 다른 PC 세션 목록 (메인의 /api/sessions 에 섞는다). 연결이 끊겨도 마지막 목록을 '연결 끊김' 으로 남겨 화면 칸이 사라지지 않게
  const sessCache = new Map();   // peer id → { at, list }
  const lastTitle = new Map();   // '<PC>~<세션>' → 제목 (설정의 「내가 쓰는 중」 — sessCache 는 요청마다 비워진다)
  async function peerSessions() {
    const out = [];
    await Promise.all(peers.map(async p => {
      let c = sessCache.get(p.id);
      if (!c || Date.now() - c.at > 2500) {
        // 새로 받아 오기 — 1.2초 안에 오면 그걸 쓰고, 늦으면 지난 목록을 먼저 내보낸다(받아 오기는 뒤에서 마저)
        const job = refreshPeer(p, c);
        const got = (c && !c.online) ? null : await Promise.race([job, new Promise(r => setTimeout(() => r(null), 1200))]);   // 지난번에 꺼져 있던 PC 는 기다리지 않는다 (켜져 있던 PC 는 1.2초까지 새 목록을 기다린다)
        c = got || sessCache.get(p.id) || c;
      }
      let list = c ? c.list : [], online = !!(c && c.online);
      if (!online && p.denied) list = [];   // 그 PC 가 연결을 끊었으면 남겨 둔 칸도 뺀다
      for (const s of list) if (s && s.id) lastTitle.set(p.id + '~' + s.id, s.title || s.id);
      const hid = new Set(p.hidden || []);   // 이 화면에서 ✕ 로 뺀 그 PC 세션
      for (const s of list) if (s && s.id && !s.autoClose && !hid.has(s.id)) out.push(Object.assign({}, s, { id: p.id + '~' + s.id, peer: p.id, peerName: p.name, peerOnline: online, alive: online && s.alive }));
    }));
    return out;
  }

  const refreshing = new Map();
  function refreshPeer(p, c) {
    if (refreshing.has(p.id)) return refreshing.get(p.id);
    const job = (async () => {
      let list = c ? c.list : [], online = false;
      const b = await baseOf(p).catch(() => null);
      if (b) { try { list = await jget(b, '/api/sessions', p.token, 5000); online = true; lastOk.set(p.id, Date.now()); } catch (e) { if (/HTTP 40[13]/.test(e.message)) p.denied = true; if (!recentlyOk(p) || p.denied) working.delete(p.id); } }
      if (!online && !p.denied && c && c.online && recentlyOk(p)) online = true;   // 잠깐 삐끗 — 지난 목록 그대로, 연결됨 유지
      const v = { at: Date.now(), list, online }; sessCache.set(p.id, v); return v;
    })().finally(() => refreshing.delete(p.id));
    refreshing.set(p.id, job);
    return job;
  }

  // ── "~" 가 든 요청을 그 PC 로 (주소·쿼리·본문 속 "<PC>~" 를 지우고 보낸다. 응답 JSON 의 세션 id 에는 다시 붙인다)
  const tildeRe = () => new RegExp('\\b(' + peers.map(p => p.id).join('|') + ')~', 'g');
  function prefixIds(v, pid) {
    if (Array.isArray(v)) return v.map(x => prefixIds(x, pid));
    if (v && typeof v === 'object') {
      const o = {};
      for (const [k, x] of Object.entries(v)) o[k] = (k === 'id' && typeof x === 'string' && ID_RE.test(x)) ? pid + '~' + x : prefixIds(x, pid);
      if (typeof o.id === 'string' && o.id.startsWith(pid + '~') && 'path' in o) { o.peer = pid; o.peerName = (byId(pid) || {}).name || ''; }
      return o;
    }
    return v;
  }
  async function proxy(req2, res, pid, pathAndQuery) {
    pathAndQuery = pathAndQuery.replace(/([?&])token=[^&]*&?/, '$1').replace(/[?&]$/, '');   // 메인 화면의 열쇠는 떼고 그 PC 열쇠(머리글)로 보낸다
    const p = byId(pid); if (!p) return res.status(404).json({ error: 'no peer' });
    const b = await baseOf(p).catch(() => null);
    if (!b) return res.status(502).json({ error: 'peer_offline', peer: p.name });
    let body = req2.rawBody && req2.rawBody.length ? req2.rawBody : null;
    if (body) body = Buffer.from(body.toString('utf8').replace(new RegExp('\\b' + pid + '~', 'g'), ''), 'utf8');
    const headers = { 'x-pt-token': p.token };
    if (req2.headers['content-type']) headers['content-type'] = req2.headers['content-type'];
    if (req2.headers.range) headers.range = req2.headers.range;   // 🎬 나눠 받기(폰 동영상)
    if (body) headers['content-length'] = body.length;
    let r;
    try { r = await req(b, req2.method, pathAndQuery, { headers, body, timeout: 60000 }); }
    catch (e) { working.delete(pid); return res.status(502).json({ error: 'peer_offline', detail: e.message }); }
    sessCache.delete(pid);
    const ct = String(r.headers['content-type'] || '');
    res.status(r.status);
    if (/json/.test(ct)) { try { return res.json(prefixIds(JSON.parse(r.body.toString('utf8')), pid)); } catch (e) {} }
    if (ct) res.setHeader('Content-Type', ct);
    for (const h of ['content-disposition', 'content-security-policy', 'x-content-type-options', 'content-range', 'accept-ranges', 'x-pt-size']) if (r.headers[h]) res.setHeader(h, r.headers[h]);   // 받을 때 파일 이름·미리보기 보호
    res.send(r.body);
  }
  // /peer/<PC>/api/... = 그 PC 의 API 를 그대로 (폴더 고르기 등). 세션을 새로 만드는 것도 여기로
  app.all(/^\/peer\/([a-z0-9]+)(\/api\/.*)$/i, (req2, res) => proxy(req2, res, req2.params[0], req2.url.replace(/^\/peer\/[a-z0-9]+/i, '')));
  // 🌐 그 PC 세션 폴더의 html 을 화면으로 (노트 모드·터미널에서 .html 경로를 눌렀을 때). 상대경로 그림·css 도 같은 앞머리로 따라온다
  app.get(/^\/peer\/([a-z0-9]+)(\/preview\/.*)$/i, (req2, res) => proxy(req2, res, req2.params[0], req2.url.replace(/^\/peer\/[a-z0-9]+/i, '')));
  // 그 밖의 /api/ 요청 중 "<PC>~" 가 든 것
  app.use((req2, res, next) => {
    if (!peers.length || !req2.path.startsWith('/api/')) return next();
    const hm = req2.method === 'DELETE' && req2.path.match(/^\/api\/sessions\/([a-z0-9]+)~([a-z0-9]+)$/i);
    if (hm && byId(hm[1])) {   // 옛 화면이 보내는 ✕ 도 지우기 대신 빼기로
      const p = byId(hm[1]); p.hidden = (p.hidden || []).filter(x => x !== hm[2]).concat(hm[2]).slice(-300); save(); sessCache.delete(p.id);
      return res.json({ ok: true, hidden: true });
    }
    const re = tildeRe();
    const hay = req2.url + ' ' + (req2.rawBody ? req2.rawBody.toString('utf8') : '');
    const m = re.exec(hay); if (!m) return next();
    proxy(req2, res, m[1], req2.url.replace(tildeRe(), ''));
  });

  // ── 터미널 연결(/term?id=<PC>~<세션>) 중계
  async function wsBridge(ws, id) {
    const i = id.indexOf('~'), pid = id.slice(0, i), sid = id.slice(i + 1), p = byId(pid);
    if (!p) { ws.close(); return; }
    const pending = []; let up = null, closed = false;
    ws.on('message', (m, bin) => { if (up && up.readyState === 1) up.send(m, { binary: bin }); else pending.push([m, bin]); });
    ws.on('close', () => { closed = true; if (up) try { up.close(); } catch (e) {} });
    const b = await baseOf(p).catch(() => null);
    if (!b || closed) { try { ws.send(JSON.stringify({ type: 'out', data: '\r\n\x1b[33m[PT] ' + (p.name || 'PC') + ' 에 연결할 수 없어요 — 그 PC 의 PT 가 켜져 있는지 확인하세요.\x1b[0m\r\n' })); } catch (e) {} ws.close(); return; }
    up = new WebSocket(b.replace(/^http/, 'ws') + '/term?id=' + encodeURIComponent(sid) + '&token=' + encodeURIComponent(p.token), { maxPayload: 64 * 1024 * 1024 });
    up.on('open', () => { bump(bridging, id, 1); up.once('close', () => bump(bridging, id, -1)); for (const [m, bin] of pending.splice(0)) up.send(m, { binary: bin }); });
    up.on('message', (m, bin) => { if (ws.readyState === 1) ws.send(m, { binary: bin }); });
    up.on('close', () => { working.delete(pid); try { ws.close(); } catch (e) {} });
    up.on('error', () => { working.delete(pid); try { ws.close(); } catch (e) {} });
  }

  // 메모리 표시용 — 다른 PC 세션의 메모리도 같은 id 로
  async function peerMem() {
    const out = {};
    await Promise.all(peers.map(async p => {
      const w = working.get(p.id); if (!w) return;
      try { const m = await jget(w.base, '/api/sessions-mem', p.token, 4000); for (const [k, v] of Object.entries(m.sessions || {})) out[p.id + '~' + k] = v; } catch (e) {}
    }));
    return out;
  }

  /* ── 🌿🖥 다른 PC 로 tree 보내기 / 합치기 (3단계)
     보내기(메인): 지금 작업 상태(커밋 안 한 변경 포함 — git stash create 는 원본을 건드리지 않는다)를 git 묶음(bundle) 하나로
       → 그 PC 가 ~/PT-trees/<이름>-treeN 에 풀어 새 브랜치로 → 대화 기록을 넣고 세션을 띄운다(Claude 는 --continue 로 이어감).
     합치기(메인): 그 PC 가 한 일을 커밋하고 새로 생긴 커밋만 묶어 돌려준다 → 메인이 원래 레포에 받아 지금 브랜치로 합친다.
     GitHub 이 없어도 된다. 추적 안 되는 파일(.env·node_modules·큰 결과물)은 안 간다. */
  const { git, gitMainRoot, claudeProjectDir, getSessions, addSessionRecord } = ctx;
  const tmpFile = ext => path.join(os.tmpdir(), 'pt-' + crypto.randomBytes(5).toString('hex') + ext);
  const safeName = s => String(s || 'repo').replace(/[^\w가-힣.-]/g, '_').slice(0, 40) || 'repo';
  const readBody = (r, limit) => new Promise((resolve, reject) => {   // JSON 이 아닌 본문(묶음 파일)을 파일로
    const f = tmpFile('.bundle'), out = fs.createWriteStream(f); let n = 0;
    r.on('data', c => { n += c.length; if (n > limit) { r.destroy(); out.destroy(); reject(new Error('too big')); } });
    r.pipe(out); out.on('finish', () => resolve(f)); out.on('error', reject); r.on('error', reject);
  });
  function upload(base, pth, token, file) {
    return new Promise((resolve, reject) => {
      const u = new URL(pth, base), mod = u.protocol === 'https:' ? https : http;
      const r = mod.request(u, { method: 'POST', timeout: 30 * 60000, headers: { 'x-pt-token': token, 'content-type': 'application/octet-stream', 'content-length': fs.statSync(file).size } }, res => {
        let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(new Error('HTTP ' + res.statusCode + ' ' + d.slice(0, 200))); } });
      });
      r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', reject);
      fs.createReadStream(file).pipe(r);
    });
  }
  const jpost = async (base, pth, token, obj, timeout) => {
    const body = Buffer.from(JSON.stringify(obj), 'utf8');
    const r = await req(base, 'POST', pth, { headers: { 'x-pt-token': token, 'content-type': 'application/json', 'content-length': body.length }, body, timeout: timeout || 60000 });
    return { r, j: (() => { try { return JSON.parse(r.body.toString('utf8')); } catch (e) { return null; } })() };
  };
  const errOf = e => String((e && (e.stderr || e.message)) || e || '').trim().slice(0, 400);

  // 메인: 이 세션을 그 PC 의 새 tree 로
  app.post('/api/sessions/:id/remote-tree', async (req2, res) => {
    const s = getSessions().find(x => x.id === req2.params.id), p = byId(req2.body && req2.body.peer);
    if (!s || !p) return res.status(404).json({ error: 'no session / peer' });
    res.json(await sendTree(p, s, req2.body || {}));
  });
  // s = 보낼 폴더의 세션(또는 { path, title, agent, model }) · o = { account, gptAccount, noConv, title, agent, model }
  async function sendTree(p, s, o) {
    const top = await gitMainRoot(s.path).catch(() => null);
    if (!top) return { error: 'not_git' };
    const b = await baseOf(p).catch(() => null);
    if (!b) return { error: 'peer_offline' };
    const file = tmpFile('.bundle'), ref = 'refs/pt-send/' + crypto.randomBytes(4).toString('hex');
    try {
      // 커밋 안 한 변경은 알아보기 쉬운 커밋 하나로 (stash create 는 'WIP on …' 이라는 두 부모 커밋이라 합칠 때 기록이 지저분했다). 원본 폴더·브랜치는 그대로
      const head = (await git(s.path, ['rev-parse', 'HEAD'], 8000)).trim();
      const st = (await git(s.path, ['stash', 'create'], 60000)).trim();
      let sha = head;
      if (st) {
        let who = ''; try { who = (await git(s.path, ['config', 'user.email'], 5000)).trim(); } catch (e) {}
        sha = (await git(s.path, (who ? [] : ['-c', 'user.name=PowerTerminal', '-c', 'user.email=powerterminal@localhost']).concat(['commit-tree', st + '^{tree}', '-p', head, '-m', 'PT: uncommitted work sent to ' + (p.name || 'another PC')]), 60000)).trim();
      }
      await git(s.path, ['update-ref', ref, sha], 8000);
      try { await git(s.path, ['bundle', 'create', file, ref], 30 * 60000); } finally { git(s.path, ['update-ref', '-d', ref], 8000).catch(() => {}); }
      const q = new URLSearchParams({ name: safeName(path.basename(top)), ref });
      const got = await upload(b, '/api/rtree/receive?' + q, p.token, file);
      if (!got || got.error) return { error: (got && got.error) || 'receive failed' };
      // 대화 기록 (Claude) — 그 PC 에서 --continue 로 이어 가게. 너무 크면(25MB↑) 대화 없이 시작
      let conv = null;
      if (!o.noConv && (!s.agent || s.agent === 'claude')) {
        try {
          const a = claudeProjectDir(s.path);
          const last = fs.readdirSync(a).filter(f => f.endsWith('.jsonl')).map(f => ({ f, t: fs.statSync(path.join(a, f)).mtimeMs, n: fs.statSync(path.join(a, f)).size })).sort((x, y) => y.t - x.t)[0];
          if (last && last.n < 25 * 1048576) conv = { name: last.f, data: fs.readFileSync(path.join(a, last.f), 'utf8') };
        } catch (e) {}
      }
      const { j } = await jpost(b, '/api/rtree/start', p.token, {
        dir: got.dir, branch: got.branch, n: got.n, conv, title: String(o.title || s.title || '').replace(/^tree\d+\s*·\s*/, ''), agent: o.agent || s.agent || 'claude', model: o.model || s.model || 'default',
        account: o.account, gptAccount: o.gptAccount,
        rtree: { home: config.machineId, homeName: os.hostname(), homePath: top, homeSess: s.id || '', base: sha, branch: got.branch } });
      if (!j || j.error) return { error: (j && j.error) || 'start failed' };
      sessCache.delete(p.id);
      return Object.assign(prefixIds(j, p.id), { carried: !!conv });
    } catch (e) { return { error: errOf(e) }; }
    finally { fs.promises.unlink(file).catch(() => {}); }
  }
  // 그 PC: 묶음 받아 풀기
  app.post('/api/rtree/receive', async (req2, res) => {
    const name = safeName(req2.query.name), ref = String(req2.query.ref || '');
    if (!/^refs\/pt-send\/[0-9a-f]+$/.test(ref)) return res.status(400).json({ error: 'ref' });
    let file;
    try { file = await readBody(req2, 8 * 1024 * 1048576); } catch (e) { return res.json({ error: errOf(e) }); }
    try {
      const root = path.join(os.homedir(), 'PT-trees'); fs.mkdirSync(root, { recursive: true });
      // 번호는 폴더를 먼저 만들어 잡는다 — 두 곳에서 동시에 보내도 같은 tree 번호로 부딪치지 않게 (있으면 다음 번호)
      let n = 2, dir; for (; n < 100; n++) { dir = path.join(root, name + '-tree' + n); try { fs.mkdirSync(dir); break; } catch (e) { if (e.code !== 'EEXIST') throw e; } }
      const branch = 'pt/' + name + '-tree' + n;
      await git(root, ['init', '-q', dir], 30000);
      await git(dir, ['fetch', '-q', file, ref + ':refs/heads/' + branch], 30 * 60000);
      await git(dir, ['checkout', '-q', branch], 10 * 60000);
      res.json({ ok: true, dir, branch, n });
    } catch (e) { res.json({ error: errOf(e) }); }
    finally { fs.promises.unlink(file).catch(() => {}); }
  });
  // 그 PC: 대화 기록 넣고 세션 띄우기
  app.post('/api/rtree/start', (req2, res) => {
    const o = req2.body || {};
    if (!o.dir || !fs.existsSync(o.dir) || !String(o.dir).startsWith(path.join(os.homedir(), 'PT-trees'))) return res.status(400).json({ error: 'dir' });
    if (o.conv && o.conv.name && /^[\w.-]+\.jsonl$/.test(o.conv.name)) {
      try { const d = claudeProjectDir(o.dir); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, o.conv.name), o.conv.data); } catch (e) {}
    }
    const sess = { id: crypto.randomBytes(4).toString('hex'), title: 'tree' + (o.n || 2) + ' · ' + String(o.title || path.basename(o.dir)).slice(0, 80),
      path: o.dir, previewUrl: '', agent: o.agent || 'claude', model: o.model || 'default', cmd: '', rtree: o.rtree || {} };
    const acc = parseInt(o.account, 10), g = parseInt(o.gptAccount, 10);
    if (acc > 1) sess.account = acc;
    if (g > 1) sess.gptAccount = g;
    try { addSessionRecord(sess); } catch (e) { return res.json({ error: errOf(e) }); }
    res.json(sess);
  });
  // 메인: 그 PC tree 의 일을 받아 원래 레포에 합치기
  app.post('/api/rtree/merge', async (req2, res) => {
    const p = byId(req2.body && req2.body.peer), sid = String((req2.body && req2.body.sid) || '');
    if (!p || !ID_RE.test(sid)) return res.status(400).json({ error: 'peer / session' });
    const b = await baseOf(p).catch(() => null);
    if (!b) return res.json({ error: 'peer_offline' });
    const file = tmpFile('.bundle');
    try {
      const body = Buffer.from(JSON.stringify({ sid }), 'utf8');
      const r = await req(b, 'POST', '/api/rtree/pack', { headers: { 'x-pt-token': p.token, 'content-type': 'application/json', 'content-length': body.length }, body, timeout: 30 * 60000 });
      if (!/octet-stream/.test(String(r.headers['content-type'] || ''))) { let j = null; try { j = JSON.parse(r.body.toString('utf8')); } catch (e) {} return res.json({ error: (j && j.error) || 'pack failed' }); }
      const branch = String(r.headers['x-pt-branch'] || ''), home = String(r.headers['x-pt-home'] || ''), homePath = decodeURIComponent(String(r.headers['x-pt-homepath'] || ''));
      if (home !== config.machineId) return res.json({ error: 'not_home' });
      if (!/^pt\/[\w가-힣.-]+$/.test(branch) || !homePath || !fs.existsSync(homePath)) return res.json({ error: 'home repo missing: ' + homePath });
      fs.writeFileSync(file, r.body);
      await git(homePath, ['fetch', '-q', file, '+' + branch + ':' + branch], 30 * 60000);
      const cur = (await git(homePath, ['rev-parse', '--abbrev-ref', 'HEAD'], 8000)).trim();
      let who = ''; try { who = (await git(homePath, ['config', 'user.email'], 5000)).trim(); } catch (e) {}   // 이름이 안 정해진 PC 에서도 합침 커밋이 되게
      await git(homePath, (who ? [] : ['-c', 'user.name=PowerTerminal', '-c', 'user.email=powerterminal@localhost']).concat(['merge', '--no-edit', branch]), 120000);
      // 합친 지점을 그 PC 에 알려 다음 합치기는 그 뒤에 한 일만 (같은 걸 또 합쳤다고 나오지 않게)
      jpost(b, '/api/rtree/merged', p.token, { sid, head: String(r.headers['x-pt-head'] || '') }, 15000).catch(() => {});
      res.json({ ok: true, base: cur, branch, commits: +(r.headers['x-pt-commits'] || 0) });
    } catch (e) { res.json({ error: errOf(e) }); }
    finally { fs.promises.unlink(file).catch(() => {}); }
  });
  // 그 PC: tree 의 일을 커밋하고 새 커밋만 묶어 보낸다
  app.post('/api/rtree/pack', async (req2, res) => {
    const s = getSessions().find(x => x.id === (req2.body && req2.body.sid));
    if (!s || !s.rtree || !s.rtree.base) return res.json({ error: 'not a remote tree' });
    const file = tmpFile('.bundle');
    try {
      if ((await git(s.path, ['status', '--porcelain'], 30000)).trim()) {
        let who = ''; try { who = (await git(s.path, ['config', 'user.email'], 5000)).trim(); } catch (e) {}
        const idArgs = who ? [] : ['-c', 'user.name=PowerTerminal', '-c', 'user.email=powerterminal@localhost'];
        await git(s.path, ['add', '-A'], 10 * 60000);
        await git(s.path, idArgs.concat(['commit', '-q', '-m', 'PT: work done on ' + os.hostname()]), 120000);
      }
      const branch = (await git(s.path, ['rev-parse', '--abbrev-ref', 'HEAD'], 8000)).trim();
      const n = +(await git(s.path, ['rev-list', '--count', s.rtree.base + '..' + branch], 30000)).trim() || 0;
      if (!n) return res.json({ error: 'nothing' });
      await git(s.path, ['bundle', 'create', file, branch, '^' + s.rtree.base], 30 * 60000);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('x-pt-head', (await git(s.path, ['rev-parse', branch], 8000)).trim());
      res.setHeader('x-pt-branch', branch); res.setHeader('x-pt-home', s.rtree.home || ''); res.setHeader('x-pt-homepath', encodeURIComponent(s.rtree.homePath || '')); res.setHeader('x-pt-commits', String(n));
      res.send(fs.readFileSync(file));
    } catch (e) { res.json({ error: errOf(e) }); }
    finally { fs.promises.unlink(file).catch(() => {}); }
  });

  /* ── 📥 결과물 가져오기 / 📤 소재 보내기 (2026-10-30 CEO) — git 에 안 들어가는 결과물(mp4·이미지)을 PC 사이로.
     그 PC 쪽: 세션 작업 폴더 안만 보이고 꺼낼 수 있다(밖으로 나가는 경로는 막는다). 비밀 파일은 표시해서 가져오기 전에 한 번 더 묻는다.
     메인 쪽: 받는 대로 '<파일>.ptpart' 에 이어 쓰고 다 받으면 이름을 바꾼다 — 끊기면 받은 데까지 이어서. */
  const SECRET_RE = /(^|[\\/])(\.env(\.[^\\/]*)?|[^\\/]*\.(pem|key|p12|pfx|jks|keystore)|id_(rsa|dsa|ecdsa|ed25519)|credentials(\.json)?|service-account[^\\/]*\.json|\.npmrc|\.pypirc)$/i;
  const SKIP_DIRS = new Set(['.git', 'node_modules', '.pt-worktrees', '__pycache__', '.venv', 'venv', '.next']);
  // 미리보기로 브라우저가 바로 보여 줄 수 있는 것만 (html 은 글자로 — 받은 페이지가 PT 화면 안에서 돌지 않게)
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon',
    pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4' };
  const TEXT_EXT = new Set('txt md markdown json js mjs cjs ts tsx jsx css scss html htm xml csv tsv log yml yaml ini toml py rb go rs java kt c h cpp cs php sh bat ps1 sql env gitignore'.split(' '));
  const CRC_T = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
  const crc32 = (buf, prev) => { let c = ~(prev || 0); for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return ~c; };
  const inside = (root, rel) => {   // 작업 폴더 밖이면 null
    if (root === '') {   // 💽 PC 전체(sid '*') — 절대경로만. 빈 값 = 드라이브 목록(여기엔 파일을 못 둔다)
      let r = String(rel || '').trim(); if (!r) return '';
      if (/^[A-Za-z]:$/.test(r)) r += '/';
      return (path.isAbsolute(r) && (process.platform !== 'win32' || /^[A-Za-z]:[\\/]/.test(r))) ? path.resolve(r) : null;
    }
    const full = path.resolve(root, String(rel || '').replace(/^[\\/]+/, ''));
    const r = path.resolve(root);
    return (full === r || full.startsWith(r + path.sep)) ? full : null;
  };
  /* sid '*' = 이 PC 전체(2026-11-20 CEO: 「메인컴퓨터 폴더 모두 갈 수 있게」). 주인 열쇠·「전부」 준 PC 만 —
     고른 세션만 받은 PC 는 server.js 의 guestAllowed 가 canSess('*') 거짓으로 막는다(세션 폴더 안만 그대로). */
  const ALL_PC = { id: '*', path: '' };
  const sessOf = sid => sid === '*' ? ALL_PC : getSessions().find(x => x.id === sid);
  // 그 PC: 폴더 목록(최근 바뀐 것부터). recursive=1 이면 아래 파일 전부(폴더 통째로 가져올 때)
  app.get('/api/files/list', (req2, res) => {
    const s = sessOf(req2.query.sid); if (!s) return res.status(404).json({ error: 'no session' });
    const all = s.id === '*', canAbs = !req2.ptGuest || req2.ptGuest.share === 'all';
    if (all && !(req2.query.dir || '') && req2.query.recursive !== '1') {   // 💽 드라이브 목록 (맥·리눅스는 / 부터)
      if (process.platform === 'win32') {
        const items = [];
        for (const L of 'CDEFGHIJKLMNOPQRSTUVWXYZAB') { const d = L + ':\\'; try { fs.readdirSync(d); items.push({ name: L + ':', rel: L + ':/', dir: true, drive: true, size: 0, mtime: 0 }); } catch (e) {} }
        return res.json({ root: '', dir: '', all: true, canAbs, items });
      }
      req2.query.dir = '/';
    }
    const dir = inside(s.path, req2.query.dir || ''); if (!dir) return res.status(400).json({ error: 'outside' });
    const rel = f => all ? f.split(path.sep).join('/') : path.relative(s.path, f).split(path.sep).join('/');
    try {
      if (req2.query.recursive === '1') {
        const out = [], walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (SKIP_DIRS.has(e.name)) continue; const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.isFile()) { const st = fs.statSync(f); out.push({ rel: rel(f), size: st.size, mtime: st.mtimeMs, secret: SECRET_RE.test(e.name) }); } if (out.length > 20000) return; } };
        walk(dir); return res.json({ files: out });
      }
      const items = fs.readdirSync(dir, { withFileTypes: true }).filter(e => !SKIP_DIRS.has(e.name) && (e.isDirectory() || e.isFile()) && !(all && /^(\$|System Volume Information$)/i.test(e.name))).map(e => {
        const f = path.join(dir, e.name); let st = null; try { st = fs.statSync(f); } catch (x) {}
        return { name: e.name, rel: rel(f), dir: e.isDirectory(), size: st && !e.isDirectory() ? st.size : 0, mtime: st ? st.mtimeMs : 0, secret: !e.isDirectory() && SECRET_RE.test(e.name) };
      }).sort((a, b) => b.mtime - a.mtime);
      res.json({ root: s.path, dir: rel(dir), all, canAbs, items });
    } catch (e) { res.json({ error: errOf(e) }); }
  });
  // 그 PC: 파일 내주기 (start 부터 — 이어 받기)
  app.get('/api/files/get', (req2, res) => {
    const s = sessOf(req2.query.sid); if (!s) return res.status(404).end();
    const f = inside(s.path, req2.query.rel); if (!f) return res.status(400).end();
    let st; try { st = fs.statSync(f); } catch (e) { return res.status(404).end(); }
    if (!st.isFile()) return res.status(400).end();
    const start = Math.max(0, Math.min(st.size, parseInt(req2.query.start, 10) || 0));
    // 📂 브라우저로 받기(dl=1)·미리보기(inline=1) — 밖에서 외부 주소로 들어온 기기가 이 PC 파일을 받아 갈 때
    const nm = path.basename(f), q8 = encodeURIComponent(nm);
    if (req2.query.inline === '1') {
      const ext = path.extname(nm).slice(1).toLowerCase();
      const type = MIME[ext] || (TEXT_EXT.has(ext) ? 'text/plain; charset=utf-8' : 'application/octet-stream');
      res.setHeader('Content-Type', type); res.setHeader('X-Content-Type-Options', 'nosniff');
      // 받은 HTML·SVG 가 PT 화면의 열쇠로 무언가 하지 못하게 — 글자를 품을 수 있는 종류에만. 동영상·PDF 에 걸면 브라우저가 플레이어·PDF 보기를 막는다
      if (!/^(image\/(png|jpe?g|gif|webp|bmp|x-icon|vnd\.microsoft\.icon)|video\/|audio\/|application\/pdf)/.test(type)) res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'");
      res.setHeader('Content-Disposition', "inline; filename*=UTF-8''" + q8);
    } else {
      res.setHeader('Content-Type', 'application/octet-stream');
      if (req2.query.dl === '1') res.setHeader('Content-Disposition', 'attachment; filename="' + nm.replace(/[^\x20-\x7e]|"/g, '_') + "\"; filename*=UTF-8''" + q8);
    }
    /* 나눠 받기 — 「Range: bytes=시작-끝」 이면 그 부분만 206 으로. 아이폰 사파리는 동영상·소리를 꼭 이렇게 받는다(없으면 재생 안 됨) */
    let s0 = start, e0 = st.size - 1;
    const rg = !req2.query.start && /^bytes=(\d*)-(\d*)$/.exec(String(req2.headers.range || '').trim());
    res.setHeader('Accept-Ranges', 'bytes');
    if (rg && (rg[1] !== '' || rg[2] !== '')) {
      if (rg[1] === '') s0 = Math.max(0, st.size - Number(rg[2]));
      else { s0 = Number(rg[1]); if (rg[2] !== '') e0 = Math.min(st.size - 1, Number(rg[2])); }
      if (s0 >= st.size || s0 > e0) { res.setHeader('Content-Range', 'bytes */' + st.size); return res.status(416).end(); }
      res.status(206); res.setHeader('Content-Range', 'bytes ' + s0 + '-' + e0 + '/' + st.size);
    }
    res.setHeader('Content-Length', Math.max(0, e0 - s0 + 1)); res.setHeader('x-pt-size', st.size);
    if (s0 >= st.size || req2.method === 'HEAD') return res.end();
    fs.createReadStream(f, { start: s0, end: e0 }).pipe(res);
  });
  /* 📦 여러 개·폴더를 zip 하나로 (브라우저로 받기) — 라이브러리 없이 흘려 쓴다: 파일마다 deflate 로 눌러 바로 보내고
     크기·CRC 는 뒤(데이터 설명자)에 적는다. 4GB·6만5천 개를 넘으면 zip64 가 필요해 미리 막는다.
     plan=1 이면 개수·크기·비밀 파일만 알려 준다(받기 전 확인). secrets=1 이 아니면 비밀 파일(.env·키)은 뺀다. */
  app.get('/api/files/zip', (req2, res) => {
    const s = sessOf(req2.query.sid); if (!s) return res.status(404).json({ error: 'no session' });
    const base = inside(s.path, req2.query.dir || ''); if (!base) return res.status(400).json({ error: 'outside' });
    let names = []; try { names = JSON.parse(req2.query.names || '[]'); } catch (e) {}
    if (!Array.isArray(names) || !names.length) return res.status(400).json({ error: 'nothing selected' });
    const list = [];
    const walk = (full, rel) => {
      let st; try { st = fs.statSync(full); } catch (e) { return; }
      if (st.isDirectory()) { for (const e of fs.readdirSync(full, { withFileTypes: true })) { if (!SKIP_DIRS.has(e.name) && list.length <= 65000) walk(path.join(full, e.name), rel + '/' + e.name); } }
      else if (st.isFile()) list.push({ full, rel, size: st.size, mtime: st.mtime, secret: SECRET_RE.test(path.basename(full)) });
    };
    for (const n of names) { const f = inside(base, String(n)); if (f && f !== base) walk(f, String(n).replace(/\\/g, '/')); }
    const secrets = list.filter(x => x.secret).map(x => x.rel);
    const use = req2.query.secrets === '1' ? list : list.filter(x => !x.secret);
    const total = use.reduce((a, x) => a + x.size, 0);
    if (req2.query.plan === '1') return res.json({ count: use.length, total, secrets, tooBig: total > 4e9 || use.length > 65000 });
    if (!use.length) return res.status(400).json({ error: 'empty' });
    if (total > 4e9 || use.length > 65000) return res.status(413).json({ error: 'too big for one zip (4GB / 65,000 files)' });
    const zname = (names.length === 1 ? path.basename(String(names[0])) : (path.basename(base) || 'files')) + '.zip';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="' + zname.replace(/[^\x20-\x7e]|"/g, '_') + "\"; filename*=UTF-8''" + encodeURIComponent(zname));
    const zlib = require('zlib');
    const central = []; let off = 0, aborted = false;
    req2.on('close', () => { aborted = true; });
    const put = b => new Promise(r => { off += b.length; if (res.write(b)) r(); else res.once('drain', r); });
    const dosT = d => ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff;
    const dosD = d => (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;
    (async () => {
      for (const it of use) {
        if (aborted) return;
        const nameB = Buffer.from(it.rel, 'utf8'), at = off;
        const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0808, 6); h.writeUInt16LE(8, 8);
        h.writeUInt16LE(dosT(it.mtime), 10); h.writeUInt16LE(dosD(it.mtime), 12); h.writeUInt16LE(nameB.length, 26);
        await put(Buffer.concat([h, nameB]));
        let crc = 0, csize = 0, usize = 0;
        await new Promise(done => {
          const src = fs.createReadStream(it.full), def = zlib.createDeflateRaw({ level: 6 });
          src.on('data', c => { crc = crc32(c, crc); usize += c.length; });
          src.on('error', () => def.end());
          def.on('data', c => { csize += c.length; off += c.length; if (!res.write(c)) { def.pause(); res.once('drain', () => def.resume()); } });
          def.on('end', done);
          src.pipe(def);
        });
        const dd = Buffer.alloc(16); dd.writeUInt32LE(0x08074b50, 0); dd.writeUInt32LE(crc >>> 0, 4); dd.writeUInt32LE(csize, 8); dd.writeUInt32LE(usize, 12);
        await put(dd);
        const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0808, 8); c.writeUInt16LE(8, 10);
        c.writeUInt16LE(dosT(it.mtime), 12); c.writeUInt16LE(dosD(it.mtime), 14); c.writeUInt32LE(crc >>> 0, 16); c.writeUInt32LE(csize, 20); c.writeUInt32LE(usize, 24);
        c.writeUInt16LE(nameB.length, 28); c.writeUInt32LE(at, 42);
        central.push(Buffer.concat([c, nameB]));
      }
      const cd = Buffer.concat(central), cdAt = off;
      const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(central.length, 8); e.writeUInt16LE(central.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(cdAt, 16);
      await put(cd); await put(e); res.end();
    })().catch(() => { try { res.destroy(); } catch (e) {} });
  });
  // 그 PC: 파일 받기 (📤 메인 → 그 PC)
  /* 📋 같은 PC 안에서 복사·잘라내기 → 붙여넣기 (2026-11-20 CEO). 세션 폴더 안끼리만(다른 세션 폴더로도 됨).
     plan=1 이면 개수·크기·겹치는 이름만 알려 준다. 진행률은 /api/files/paste-progress. 같은 드라이브 잘라내기는 이름만 바꿔 바로 끝난다. */
  const pjobs = new Map();
  const rk = p => process.platform === 'win32' ? p.toLowerCase() : p;
  const uniqName = (dir, name) => {
    if (!fs.existsSync(path.join(dir, name))) return name;
    const i = name.lastIndexOf('.'), b = i > 0 ? name.slice(0, i) : name, e = i > 0 ? name.slice(i) : '';
    for (let k = 2; k < 10000; k++) { const n = b + ' (' + k + ')' + e; if (!fs.existsSync(path.join(dir, n))) return n; }
    return b + ' (' + Date.now() + ')' + e;
  };
  const walkAll = (p, out) => {
    const st = fs.lstatSync(p);
    if (st.isDirectory()) { out.push({ p, dir: true }); for (const n of fs.readdirSync(p)) { walkAll(path.join(p, n), out); if (out.length > 200000) throw new Error('too many files'); } }
    else if (st.isFile()) out.push({ p, size: st.size });
    return out;
  };
  const copyOne = (src, dst, onBytes) => new Promise((ok, no) => {
    const r = fs.createReadStream(src), w = fs.createWriteStream(dst);
    r.on('data', c => onBytes(c.length)); r.on('error', no); w.on('error', no); w.on('finish', ok); r.pipe(w);
  });
  app.post('/api/files/paste', (req2, res) => {
    const b = req2.body || {};
    const to = sessOf(b.sid), from = sessOf(b.from);
    if (!to || !from) return res.status(404).json({ error: 'no session' });
    if (req2.ptGuest && !canSess(req2.ptGuest, from.id)) return res.status(403).json({ error: 'not_shared' });   // 손님은 받은 세션끼리만
    const destDir = inside(to.path, b.dir || ''), srcDir = inside(from.path, b.fromDir || '');
    if (!destDir || !srcDir) return res.status(400).json({ error: 'outside' });
    const names = (Array.isArray(b.names) ? b.names : []).map(String).filter(n => n && !/[\\/]/.test(n) && n !== '.' && n !== '..');
    const srcs = names.map(n => path.join(srcDir, n)).filter(p => fs.existsSync(p));
    if (!srcs.length) return res.json({ error: 'gone' });
    const move = b.mode === 'move', samePlace = rk(srcDir) === rk(destDir);
    for (const s of srcs) if (rk(destDir) === rk(s) || rk(destDir).startsWith(rk(s) + path.sep)) return res.json({ error: 'into_self' });
    if (move && samePlace) return res.json({ error: 'same_place' });
    const exists = samePlace ? [] : srcs.map(s => path.basename(s)).filter(n => fs.existsSync(path.join(destDir, n)));
    if (b.plan) {
      let total = 0, count = 0;
      try { for (const s of srcs) for (const x of walkAll(s, [])) if (!x.dir) { total += x.size; count++; } } catch (e) { return res.json({ error: errOf(e) }); }
      return res.json({ ok: true, count, total, exists });
    }
    const conflict = ['overwrite', 'rename', 'skip'].includes(b.conflict) ? b.conflict : 'rename';
    const job = crypto.randomBytes(6).toString('hex');
    const st = { done: 0, total: 0, n: 0, count: 0, cur: '', finished: false, error: '', made: [], move };
    pjobs.set(job, st); res.json({ ok: true, job });
    (async () => {
      try {
        const plan = [];
        for (const s of srcs) {
          let dst = path.join(destDir, path.basename(s));
          if (fs.existsSync(dst)) {
            if (samePlace || conflict === 'rename') dst = path.join(destDir, uniqName(destDir, path.basename(s)));
            else if (conflict === 'skip') continue;
            else if (fs.statSync(s).isDirectory() !== fs.statSync(dst).isDirectory()) fs.rmSync(dst, { recursive: true, force: true });   // 파일↔폴더 덮어쓰기
          }
          const list = walkAll(s, []);
          for (const x of list) if (!x.dir) { st.total += x.size; st.count++; }
          plan.push({ s, dst, list });
        }
        for (const it of plan) {
          if (move && !fs.existsSync(it.dst)) {   // 같은 드라이브면 이름만 바꿔 바로
            try { fs.renameSync(it.s, it.dst); for (const x of it.list) if (!x.dir) { st.done += x.size; st.n++; } st.made.push(path.basename(it.dst)); continue; }
            catch (e) { if (!['EXDEV', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; }
          }
          for (const x of it.list) {
            const target = path.join(it.dst, path.relative(it.s, x.p));
            if (x.dir) { fs.mkdirSync(target, { recursive: true }); continue; }
            fs.mkdirSync(path.dirname(target), { recursive: true });
            st.cur = path.basename(x.p);
            await copyOne(x.p, target, n => { st.done += n; });
            try { const ss = fs.statSync(x.p); fs.utimesSync(target, ss.atime, ss.mtime); } catch (e) {}
            st.n++;
          }
          if (move) fs.rmSync(it.s, { recursive: true, force: true });
          st.made.push(path.basename(it.dst));
        }
      } catch (e) { st.error = errOf(e); }
      st.finished = true; st.cur = '';
      setTimeout(() => pjobs.delete(job), 10 * 60000);
    })();
  });
  app.get('/api/files/paste-progress', (req2, res) => res.json(pjobs.get(String(req2.query.job || '')) || { error: 'no job' }));
  // 📁＋ 새 폴더 (붙여넣을 곳 만들기)
  app.post('/api/files/mkdir', (req2, res) => {
    const b = req2.body || {}, s = sessOf(b.sid); if (!s) return res.status(404).json({ error: 'no session' });
    const name = String(b.name || '').trim();
    if (!name || /[\\/:*?"<>|]/.test(name) || name === '.' || name === '..' || name.length > 200) return res.json({ error: 'bad_name' });
    const d = inside(s.path, (b.dir ? b.dir + '/' : '') + name); if (!d) return res.status(400).json({ error: 'outside' });
    if (fs.existsSync(d)) return res.json({ error: 'exists' });
    try { fs.mkdirSync(d); res.json({ ok: true }); } catch (e) { res.json({ error: errOf(e) }); }
  });

  app.post('/api/files/put', (req2, res) => {
    const s = sessOf(req2.query.sid); if (!s) return res.status(404).json({ error: 'no session' });
    const f = inside(s.path, req2.query.rel); if (!f || f === path.resolve(s.path)) return res.status(400).json({ error: 'outside' });
    try { fs.mkdirSync(path.dirname(f), { recursive: true }); } catch (e) {}
    const part = f + '.ptpart', out = fs.createWriteStream(part);
    req2.pipe(out);
    out.on('finish', () => { try { fs.renameSync(part, f); res.json({ ok: true }); } catch (e) { res.json({ error: errOf(e) }); } });
    out.on('error', e => res.json({ error: errOf(e) }));
  });

  // 메인: 가져오기 작업 (진행률은 /api/peerfiles/progress 로)
  const jobs = new Map();
  const destOf = (p, s) => (s && s.rtree && s.rtree.home === config.machineId && s.rtree.homePath && fs.existsSync(s.rtree.homePath))
    ? s.rtree.homePath : path.join(os.homedir(), 'Downloads', 'PT-' + safeName(p.name || 'PC'), safeName(String((s && s.title) || 'session').replace(/^tree\d+\s*·\s*/, '')));
  async function remoteSess(p, b, sid) { try { return (await jget(b, '/api/sessions', p.token, 8000)).find(x => x.id === sid) || null; } catch (e) { return null; } }
  // 받을 곳과 겹치는 파일 미리 보기
  app.post('/api/peerfiles/plan', async (req2, res) => {
    const p = byId(req2.body && req2.body.peer), sid = String((req2.body && req2.body.sid) || '');
    if (!p || !ID_RE.test(sid)) return res.status(400).json({ error: 'peer / session' });
    const b = await baseOf(p).catch(() => null); if (!b) return res.json({ error: 'peer_offline' });
    const s = await remoteSess(p, b, sid); if (!s) return res.json({ error: 'no session' });
    const dest = destOf(p, s);
    const files = [];
    for (const it of [].concat(req2.body.items || [])) {
      if (it.dir) { try { const j = await jget(b, '/api/files/list?' + new URLSearchParams({ sid, dir: it.rel, recursive: '1' }), p.token, 60000); files.push(...(j.files || [])); } catch (e) {} }
      else files.push({ rel: it.rel, size: it.size || 0, secret: !!it.secret });
    }
    const exists = files.filter(f => { const t = inside(dest, f.rel); return t && fs.existsSync(t); }).map(f => f.rel);
    res.json({ dest, files, exists, total: files.reduce((a, f) => a + (f.size || 0), 0), secrets: files.filter(f => f.secret).map(f => f.rel) });
  });
  app.post('/api/peerfiles/pull', async (req2, res) => {
    const p = byId(req2.body && req2.body.peer), sid = String((req2.body && req2.body.sid) || '');
    if (!p || !ID_RE.test(sid)) return res.status(400).json({ error: 'peer / session' });
    const b = await baseOf(p).catch(() => null); if (!b) return res.json({ error: 'peer_offline' });
    const s = await remoteSess(p, b, sid); if (!s) return res.json({ error: 'no session' });
    const dest = destOf(p, s), mode = req2.body.mode === 'rename' ? 'rename' : 'overwrite';
    const files = [].concat(req2.body.files || []).filter(f => f && f.rel);
    const job = { id: crypto.randomBytes(4).toString('hex'), total: files.reduce((a, f) => a + (f.size || 0), 0), done: 0, cur: '', n: 0, count: files.length, dest, saved: [], error: '', finished: false };
    jobs.set(job.id, job);
    res.json({ job: job.id, dest });
    for (const f of files) {
      let target = inside(dest, f.rel); if (!target) continue;
      if (mode === 'rename' && fs.existsSync(target)) { const ext = path.extname(target), base = target.slice(0, target.length - ext.length); let k = 2; while (fs.existsSync(base + ' (' + k + ')' + ext)) k++; target = base + ' (' + k + ')' + ext; }
      job.cur = f.rel; job.n++;
      try {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const part = target + '.ptpart';
        for (let tries = 0; ; tries++) {   // 끊기면 받은 데까지 이어서 (3번까지)
          let have = 0; try { have = fs.statSync(part).size; } catch (e) {}
          try {
            await new Promise((resolve, reject) => {
              const u = new URL('/api/files/get?' + new URLSearchParams({ sid, rel: f.rel, start: String(have) }), b), mod = u.protocol === 'https:' ? https : http;
              const r = mod.get(u, { headers: { 'x-pt-token': p.token }, timeout: 120000 }, rs => {
                if (rs.statusCode !== 200) { rs.resume(); return reject(new Error('HTTP ' + rs.statusCode)); }
                const out = fs.createWriteStream(part, { flags: 'a' });
                rs.on('data', c => { job.done += c.length; });
                rs.pipe(out); out.on('finish', resolve); out.on('error', reject); rs.on('error', reject);
              });
              r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', reject);
            });
            break;
          } catch (e) { if (tries >= 2) throw e; await new Promise(r => setTimeout(r, 2000)); }
        }
        try { fs.rmSync(target, { force: true }); } catch (e) {}
        fs.renameSync(part, target);
        job.saved.push(path.relative(dest, target));
      } catch (e) { job.error = f.rel + ': ' + errOf(e); break; }
    }
    job.finished = true; job.cur = '';
    setTimeout(() => jobs.delete(job.id), 10 * 60000);
  });
  app.get('/api/peerfiles/progress', (req2, res) => res.json(jobs.get(req2.query.job) || { error: 'no job' }));
  // 메인: 📤 이 PC(브라우저에서 고른 파일) → 그 PC 세션 폴더
  app.post('/api/peerfiles/push', async (req2, res) => {
    const p = byId(req2.query.peer), sid = String(req2.query.sid || ''), rel = String(req2.query.rel || '');
    if (!p || !ID_RE.test(sid) || !rel) return res.status(400).json({ error: 'peer / session / name' });
    const b = await baseOf(p).catch(() => null); if (!b) { req2.resume(); return res.json({ error: 'peer_offline' }); }
    const u = new URL('/api/files/put?' + new URLSearchParams({ sid, rel }), b), mod = u.protocol === 'https:' ? https : http;
    const headers = { 'x-pt-token': p.token, 'content-type': 'application/octet-stream' };
    if (req2.headers['content-length']) headers['content-length'] = req2.headers['content-length'];
    const r = mod.request(u, { method: 'POST', headers, timeout: 30 * 60000 }, rs => { let d = ''; rs.on('data', c => d += c); rs.on('end', () => { try { res.json(JSON.parse(d)); } catch (e) { res.json({ error: 'HTTP ' + rs.statusCode }); } }); });
    r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', e => { if (!res.headersSent) res.json({ error: errOf(e) }); });
    req2.pipe(r);
  });

  // 그 PC: 메인이 여기까지 합쳤다
  app.post('/api/rtree/merged', (req2, res) => {
    const s = getSessions().find(x => x.id === (req2.body && req2.body.sid)), h = String((req2.body && req2.body.head) || '');
    if (!s || !s.rtree || !/^[0-9a-f]{40}$/.test(h)) return res.json({ error: 'bad' });
    s.rtree.base = h; s.rtree.mergedAt = Date.now(); try { ctx.saveSessions(); } catch (e) {}
    res.json({ ok: true });
  });

  // ⏻ 끄기·다시 시작·잠자기 · ⚡ Wake-on-LAN · 🚀 자동 시작 (power.js)
  powerApi = require('./power')(app, { ROOT: __dirname, getPeers: () => peers, savePeers: save, baseOf, jget, jpost });

  /* ── 🛰 관제 지도 (public/control-map.js) — 장소(공유기) › PC › 세션, 그리고 그 사이를 오간 일(handoffs).
     이 PC 기록 + 켜져 있는 연결된 PC 마다 /api/handoffs 를 모은다 (PC 마다 2.5초 보관 — 지도는 2.5초마다 묻는다). */
  const hfCache = new Map();
  async function peerHandoffs(p, b) {
    const c = hfCache.get(p.id);
    if (c && Date.now() - c.at < 2500) return c.list;
    let list = c ? c.list : [];
    try { const j = await jget(b, '/api/handoffs', p.token, 4000); if (Array.isArray(j)) list = j; } catch (e) {}
    hfCache.set(p.id, { at: Date.now(), list });
    return list;
  }
  // 🔒 그 PC 의 AI 로그인 상태 (20초 기억 · 옛 PT 는 null)
  const aiCache = new Map();
  // ⬆ 그 PC 의 PT 버전 (/api/info 는 옛 PT · 아무것도 안 준 손님에게도 열려 있다) — 20초마다 다시
  const verCache = new Map();
  function peerVer(p, b) {
    const c = verCache.get(p.id);
    const ask = () => jget(b, '/api/info', p.token, 2500).catch(() => null).then(v => { const ver = v && v.version || (c && c.v) || ''; verCache.set(p.id, { at: Date.now(), v: ver, tools: v ? (v.tools || null) : (c && c.tools) || null }); return ver; });
    if (!c) { verCache.set(p.id, { at: Date.now(), v: '' }); return Promise.race([ask(), new Promise(r => setTimeout(() => r(''), 600))]); }
    if (Date.now() - c.at > 20000) { c.at = Date.now(); ask(); }
    return c.v;
  }
  const MY_VER = (() => { try { return require('./package.json').version; } catch (e) { return ''; } })();
  // 지도를 늦추지 않게 — 기억한 값을 바로 주고, 오래됐으면 뒤에서 새로 묻는다 (처음 한 번만 잠깐 기다림)
  async function peerAi(p, b) {
    const c = aiCache.get(p.id);
    const ask = () => jget(b, '/api/ai-login', p.token, 2500).catch(() => null).then(v => { aiCache.set(p.id, { at: Date.now(), v }); return v; });
    if (!c) { aiCache.set(p.id, { at: Date.now(), v: null }); return Promise.race([ask(), new Promise(r => setTimeout(() => r(null), 600))]); }
    if (Date.now() - c.at > 20000) { c.at = Date.now(); ask(); }
    return c.v;
  }
  const forgetAi = id => aiCache.delete(id);
  app.get('/api/map', async (req2, res) => {
    const pcs = await Promise.all(peers.map(async p => {
      const b = await Promise.race([baseOf(p).catch(() => null), new Promise(r => setTimeout(() => r(null), 1500))]);
      if (b && powerApi) powerApi.maybeLearn(p);
      const ev = b ? await peerHandoffs(p, b) : ((hfCache.get(p.id) || {}).list || []);
      const ai = b ? await peerAi(p, b) : null;
      const ver = b ? await peerVer(p, b) : ((verCache.get(p.id) || {}).v || '');
      return { id: p.id, m: p.machineId || '', name: p.name, online: !!b || (!p.denied && recentlyOk(p)), canPower: !!p.canPower, wake: !!(p.wake && (p.wake.macs || []).length), lan: p.lan || '', ai, ver, tools: (verCache.get(p.id) || {}).tools || null, ev };
    }));
    const seen = new Set(), events = [];
    for (const h of [].concat(ctx.getHandoffs ? ctx.getHandoffs() : [], ...pcs.map(x => x.ev))) {
      const k = (h.to && h.to.m) + ':' + h.id; if (seen.has(k)) continue; seen.add(k);
      if (Date.now() - h.at < 6 * 3600e3 || Date.now() - (h.end || 0) < 6 * 3600e3) events.push(h);
    }
    events.sort((a, b) => a.at - b.at);
    res.json({ me: { m: config.machineId, name: myName(), lan: powerApi ? await powerApi.lanId().catch(() => '') : '', ai: ctx.aiLogin ? ctx.aiLogin() : null, ver: MY_VER, tools: ctx.tools ? ctx.tools() : null },
      pcs: pcs.map(({ ev, ...x }) => x), events: events.slice(-300), prefs: config.mapPrefs || {} });
  });
  // 지도 설정: ⭐ 메인 PC · 📍 장소 이름 · 🤖 PC 마다 쓸 AI
  app.post('/api/map/prefs', (req2, res) => {
    const b = req2.body || {}, pr = config.mapPrefs = config.mapPrefs || {};
    const key = s => /^[\w:.-]{1,60}$/.test(String(s));
    if (Array.isArray(b.stars)) pr.stars = b.stars.map(String).filter(key).slice(0, 20);
    if (b.place && key(b.place.lan)) { pr.places = pr.places || {}; const n = String(b.place.name || '').trim().slice(0, 30); if (n) pr.places[b.place.lan] = n; else delete pr.places[b.place.lan]; }
    if (b.pos && typeof b.pos === 'object') {   // 🖐 끌어다 놓은 자리 (place:<장소> · pc:<PC>)
      pr.pos = b.pos.reset ? {} : (pr.pos || {});
      const k = String(b.pos.k || ''), c = v => Math.max(-50000, Math.min(50000, Math.round(Number(v) || 0)));
      if (!b.pos.reset && /^(place|pc):[\w:.?-]{1,80}$/.test(k)) { const dx = c(b.pos.dx), dy = c(b.pos.dy); if (dx || dy) pr.pos[k] = { dx, dy }; else delete pr.pos[k]; }
      const ks = Object.keys(pr.pos); if (ks.length > 300) for (const x of ks.slice(0, ks.length - 300)) delete pr.pos[x];
    }
    if (b.ai && key(b.ai.m)) { pr.ai = pr.ai || {}; if (b.ai.agent) pr.ai[b.ai.m] = { agent: String(b.ai.agent).slice(0, 20), model: String(b.ai.model || 'default').slice(0, 60) }; else delete pr.ai[b.ai.m]; }
    saveConfig(); res.json({ ok: true, prefs: pr });
  });

  /* 📐 배치 템플릿 (2026-12-31 CEO 「추천 3단계 배치 템플릿 진행해」)
     「어느 PC 에서 어떤 역할의 AI 세션을 띄우는지」를 저장해 두었다가, 새 프로젝트에 한 번에 다시 깐다.
     역할 = { m: PC, title: 역할 이름, agent·model, path: 저장할 때의 폴더, prompt: 세션이 뜨면 처음 보낼 지시 }.
     적용: 이 PC = 그 폴더로 새 세션 · 다른 PC = 「새 프로젝트」면 git 묶음을 보내 그 PC 의 PT-trees 에 tree(다른 PC 로 tree 보내기와 같음),
     「저장된 폴더 그대로」면 그 PC 의 그 폴더로 새 세션. AI 가 입력을 받을 준비가 되면(화면 아래 안내가 보이면) 첫 지시를 보낸다. */
  const LAY_FILE = dataFile('layouts.json');
  let layouts = (() => { try { const a = readJson(LAY_FILE); return Array.isArray(a) ? a : []; } catch (e) { return []; } })();
  const saveLay = () => { try { fs.writeFileSync(LAY_FILE, JSON.stringify(layouts, null, 1)); } catch (e) {} };
  const S = (v, n) => String(v == null ? '' : v).slice(0, n);
  const cleanRole = r => ({ m: S(r && r.m, 40), pc: S(r && r.pc, 60), title: S(r && r.title, 80).trim() || 'AI',
    agent: /^[\w-]{1,20}$/.test(r && r.agent) ? r.agent : 'claude', model: S((r && r.model) || 'default', 60), path: S(r && r.path, 400), prompt: S(r && r.prompt, 4000) });
  app.get('/api/map/layouts', (q, res) => res.json({ layouts }));
  app.post('/api/map/layouts', (q, res) => {
    const b = q.body || {}, roles = (Array.isArray(b.roles) ? b.roles : []).slice(0, 60).map(cleanRole).filter(r => r.m);
    if (!roles.length) return res.status(400).json({ error: 'roles' });
    let L = b.id ? layouts.find(x => x.id === b.id) : null;
    if (!L) { L = { id: crypto.randomBytes(4).toString('hex'), at: Date.now() }; layouts.unshift(L); }
    Object.assign(L, { name: S(b.name, 60).trim() || 'Layout', roles, upd: Date.now() });
    if (b.project !== undefined) L.project = S(b.project, 400);
    layouts = layouts.slice(0, 50); saveLay(); res.json({ ok: true, layout: L, layouts });
  });
  app.delete('/api/map/layouts/:id', (q, res) => { layouts = layouts.filter(x => x.id !== q.params.id); saveLay(); res.json({ ok: true, layouts }); });
  const applyJobs = new Map();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  app.get('/api/map/apply/:id', (q, res) => { const j = applyJobs.get(q.params.id); res.json(j || { error: 'none' }); });
  app.post('/api/map/layouts/:id/apply', (q, res) => {
    const L = layouts.find(x => x.id === q.params.id); if (!L) return res.status(404).json({ error: 'none' });
    const b = q.body || {}, mode = b.mode === 'same' ? 'same' : 'project', proj = S(b.project, 400).trim();
    if (mode === 'project' && (!proj || !fs.existsSync(proj))) return res.json({ error: 'no_folder' });
    if (mode === 'project' && L.project !== proj) { L.project = proj; saveLay(); }
    if ([...applyJobs.values()].some(j => !j.done && j.lay === L.id)) return res.json({ error: 'running' });
    const job = { id: crypto.randomBytes(4).toString('hex'), lay: L.id, name: L.name, mode, project: proj, at: Date.now(), done: false,
      steps: L.roles.map((r, i) => ({ i, m: r.m, pc: r.pc, title: r.title, st: 'wait', prompt: !!r.prompt })) };
    applyJobs.set(job.id, job); if (applyJobs.size > 20) applyJobs.delete(applyJobs.keys().next().value);
    res.json({ ok: true, job });
    runApply(job, L).catch(() => {}).then(() => { job.done = true; job.end = Date.now(); });
  });
  async function runApply(job, L) {
    const isGit = job.mode === 'project' ? !!(await gitMainRoot(job.project).catch(() => null)) : false;
    // PC 마다 차례로(같은 PC 의 tree 번호가 엉키지 않게), PC 끼리는 동시에
    const byPc = new Map();
    L.roles.forEach((r, i) => { if (!byPc.has(r.m)) byPc.set(r.m, []); byPc.get(r.m).push([r, job.steps[i]]); });
    await Promise.all([...byPc.entries()].map(async ([m, list]) => { for (const [r, st] of list) await applyRole(job, L, r, st, isGit); }));
  }
  async function applyRole(job, L, r, st, isGit) {
    const fail = err => { st.st = 'fail'; st.err = err; };
    try {
      const self = r.m === config.machineId, p = self ? null : peers.find(x => x.machineId === r.m);
      if (!self && !p) return fail('no_pc');
      const want = { title: r.title, agent: r.agent, model: r.model };
      st.st = 'make';
      let sid = '', base = null;
      if (self) {
        const dir = job.mode === 'project' ? job.project : r.path;
        if (!dir || !fs.existsSync(dir)) return fail('no_folder');
        const resp = await fetch('http://127.0.0.1:' + PORT + '/api/sessions', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify(Object.assign({ path: dir }, want)) }).catch(() => null);
        const j = resp && await resp.json().catch(() => null);
        if (!j || !j.id) return fail((j && j.error) || 'create');
        sid = j.id; st.sid = j.id; st.got = j.title; st.reused = !!j.reused;
      } else {
        base = await baseOf(p).catch(() => null);
        if (!base) return fail('offline');
        if (job.mode === 'project') {
          if (!isGit) return fail('not_git');
          const j = await sendTree(p, { path: job.project, title: r.title, agent: r.agent, model: r.model }, Object.assign({ noConv: true }, want));
          if (!j || j.error || !j.id) return fail((j && j.error) || 'create');
          sid = String(j.id).split('~').pop(); st.got = j.title;
        } else {
          if (!r.path) return fail('no_folder');
          const { r: rr, j } = await jpost(base, '/api/sessions', p.token, Object.assign({ path: r.path }, want), 60000);
          if (rr && rr.status === 403) return fail('share');
          if (!j || !j.id) return fail((j && j.error) ? String(j.error).slice(0, 120) : 'create');
          sid = j.id; st.got = j.title; st.reused = !!j.reused; sessCache.delete(p.id);
        }
        st.sid = p.id + '~' + sid;
      }
      if (!r.prompt || !/^(claude|codex|gemini)$/.test(r.agent)) { st.st = 'ok'; return; }
      // AI 가 입력을 받을 준비가 될 때까지(최대 3분) — 이 PC 는 화면 신호, 다른 PC 는 그 PC 의 /api/schedules 상태
      st.st = 'boot';
      let ready = false;
      for (const t0 = Date.now(); Date.now() - t0 < 180000 && !ready;) {
        await sleep(3000);
        try {
          if (self) { const sg = ctx.getSignal && ctx.getSignal(sid); ready = !!(sg && sg.ready); }
          else { const j = await jget(base, '/api/schedules', p.token, 8000); ready = !!(j && j.states && j.states[sid] && j.states[sid].ready); }
        } catch (e) {}
      }
      if (!ready) return fail('not_ready');
      await sleep(1500);
      st.st = 'send';
      const body = { to: sid, text: r.prompt, raw: true, ask: false, via: 'map' };
      let ok = false;
      if (self) { const resp = await fetch('http://127.0.0.1:' + PORT + '/api/voice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null); const j = resp && await resp.json().catch(() => null); ok = !!(j && j.ok); }
      else { const { j } = await jpost(base, '/api/voice', p.token, body, 30000); ok = !!(j && j.ok); }
      if (!ok) return fail('send');
      st.st = 'ok';
    } catch (e) { fail(errOf(e)); }
  }

  /* ⬆ 그 PC 의 PT 를 메인과 같은 (최신) 버전으로 (2026-12-31 CEO 「PT 예전 버전 있는 곳들도 메인에서 메인과 동일한 버전으로」).
     그 PC 의 /api/reboot 를 부른다 — 오래전부터 있던 「다시 켜기」: 세션을 저장하고 75 로 끝내면 start.bat 이 최신을 받아(git pull · 없으면 ZIP) 다시 켠다.
     옛 PT 도 그 PC 가 이 PC 에게 「전부」를 줬으면 된다(손님 규칙). 아니면 403 → share. */
  app.post('/api/map/pt-update', async (q, res) => {
    const ids = [].concat((q.body && q.body.ids) || []).map(String).slice(0, 60);
    if (q.body && q.body.whenIdle) return res.json({ ok: true, queued: true, results: queueIdle(ids), ver: MY_VER });   // 🕊 일 끝나면
    const out = await Promise.all(ids.map(async id => {
      const p = byId(id); if (!p) return { id, ok: false, err: 'no_pc' };
      const b = await baseOf(p).catch(() => null); if (!b) return { id, name: p.name, ok: false, err: 'offline' };
      const { r } = await jpost(b, '/api/reboot', p.token, {}, 10000).catch(() => ({ r: { status: 0 } }));
      if (r.status === 403) return { id, name: p.name, ok: false, err: 'share' };
      if (r.status !== 200) return { id, name: p.name, ok: false, err: 'send' };
      verCache.delete(p.id); working.delete(p.id);
      return { id, name: p.name, ok: true };
    }));
    res.json({ ok: true, results: out, ver: MY_VER });
  });
  app.post('/api/map/ai-forget', (q, res) => { for (const id of [].concat((q.body && q.body.ids) || [])) forgetAi(String(id)); res.json({ ok: true }); });
  /* ⏰ 예약 (AI 로그아웃 · 끄기 · 다시 시작 · 잠자기) + 🕊 일 끝나면 PT 업데이트 (2027-01-01 CEO 「ai 로그아웃 및 컴퓨터 종료 예약기능」)
     이 PC(메인) 가 시각을 재고, 그 시각에 고른 PC 들에게 지금 있는 단추와 같은 요청(/api/ai-logout · /api/power)을 보낸다.
     → 받는 PC 는 옛 PT 여도 되지만, 이 PC 가 그 시각에 켜져 있어야 한다. 대상 키 = 'self'(이 PC) 또는 연결된 PC id.
     「일하는 중이면 기다림」: 그 PC 의 세션이 모두 쉬는 중(일·선택 기다림 없음)으로 45초 이어지면 실행. 예약은 최대 60분 기다린 뒤 그래도 실행,
     업데이트는 12시간 안에 쉬는 순간이 안 오면 안 한다. 둘 다 map-mj.json 에 적어 두어 이 PC 가 다시 켜져도 이어 간다. */
  const JOB_FILE = dataFile('map-jobs.json');
  const mj = (() => { try { const j = readJson(JOB_FILE); return j && typeof j === 'object' ? j : {}; } catch (e) { return {}; } })();
  for (const k of ['sched', 'idle', 'runs']) if (!Array.isArray(mj[k])) mj[k] = [];
  const saveJobs = () => { try { fs.writeFileSync(JOB_FILE, JSON.stringify(mj, null, 1)); } catch (e) {} };
  const selfCall = async (method, u, body, ms) => {
    const r = await fetch('http://127.0.0.1:' + PORT + u, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(ms || 15000) });
    return { r: { status: r.status }, j: await r.json().catch(() => null) };
  };
  const keyName = k => k === 'self' ? myName() : ((byId(k) || {}).name || k);
  // 그 PC 에 일하는 세션이 있나 → { busy, ask } · { off } · null(모름)
  async function busyOf(k) {
    let list = null;
    try {
      if (k === 'self') list = (await selfCall('GET', '/api/sessions', null, 8000)).j;
      else { const p = byId(k); if (!p) return null; const b = await baseOf(p).catch(() => null); if (!b) return { off: true }; list = await jget(b, '/api/sessions', p.token, 8000); }
    } catch (e) { return null; }
    if (!Array.isArray(list)) return null;
    const live = list.filter(s => s && s.alive !== false && !s.autoClose);
    return { busy: live.filter(s => s.busy).length, ask: live.filter(s => s.ask).length };
  }
  // 그 PC 에 요청 하나 → 'ok' 또는 오류 낱말
  async function callPc(k, u, body, ms) {
    try {
      if (k === 'self') { const { r, j } = await selfCall('POST', u, body, ms); return r.status === 200 && (!j || j.ok !== false) ? 'ok' : (j && j.error) || 'send'; }
      const p = byId(k); if (!p) return 'no_pc';
      const b = await baseOf(p).catch(() => null); if (!b) return 'offline';
      const { r, j } = await jpost(b, u, p.token, body, ms || 15000).catch(() => ({ r: { status: 0 }, j: null }));
      if (r.status === 403) return 'share';
      return r.status === 200 && (!j || j.ok !== false) ? 'ok' : (j && j.error) || 'send';
    } catch (e) { return 'send'; }
  }
  const IDLE_HOLD = Number(process.env.PT_IDLE_HOLD_MS) || 45000;
  // 쉬는 중이 IDLE_HOLD 동안 이어질 때까지 (limit ms 안에) — true = 쉬는 중 · false = 시간 다 됨 · 'off' = 꺼짐
  async function waitIdle(k, limit, st) {
    let since = 0;
    for (const t0 = Date.now(); Date.now() - t0 < limit;) {
      const b = await busyOf(k);
      if (b && b.off) return 'off';
      if (b && !b.busy && !b.ask) { if (!since) since = Date.now(); if (Date.now() - since >= IDLE_HOLD) return true; if (st) st.st = 'idle'; }
      else { since = 0; if (st) st.st = 'busy'; }
      await sleep(Math.min(15000, Math.max(2000, IDLE_HOLD / 3)));
    }
    return false;
  }

  // ── 🕊 일 끝나면 업데이트: { id, k, name, at, st:'wait'|'sent'|'fail'|'expired'|'cancel', note, end }
  let idleBusy = false;
  async function idleTick() {
    if (idleBusy) return; idleBusy = true;
    try {
      let dirty = false;
      for (const e of mj.idle) {
        if (e.st !== 'wait') continue;
        if (Date.now() - e.at > 12 * 3600e3) { e.st = 'expired'; e.end = Date.now(); dirty = true; continue; }
        if (e.k === 'self' && mj.idle.some(x => x !== e && x.k !== 'self' && x.st === 'wait' && Date.now() - x.at < 3600e3)) { e.note = 'others'; continue; }   // 메인은 다른 PC 들 먼저 (1시간까지)
        const b = await busyOf(e.k);
        if (!b || b.off) { e.since = 0; e.note = b && b.off ? 'off' : 'unk'; continue; }
        if (b.busy || b.ask) { e.since = 0; e.note = b.ask ? 'ask' : 'busy'; continue; }
        if (!e.since) { e.since = Date.now(); e.note = 'idle'; continue; }
        if (Date.now() - e.since < IDLE_HOLD) continue;
        e.st = 'sending'; saveJobs();
        const r = await callPc(e.k, '/api/reboot', {}, 10000);
        e.st = r === 'ok' ? 'sent' : 'fail'; e.err = r === 'ok' ? undefined : r; e.end = Date.now(); dirty = true;
        if (r === 'ok' && e.k !== 'self') { verCache.delete(e.k); working.delete(e.k); }
        saveJobs();
        if (r === 'ok' && e.k === 'self') break;   // 이 PC 가 곧 다시 켜진다
      }
      const old = mj.idle.length;
      mj.idle = mj.idle.filter(e => e.st === 'wait' || e.st === 'sending' || Date.now() - (e.end || e.at) < 24 * 3600e3).slice(-200);
      if (dirty || old !== mj.idle.length) saveJobs();
    } finally { idleBusy = false; }
  }
  function queueIdle(ids) {
    const out = [];
    for (const k of ids) {
      if (k !== 'self' && !byId(k)) { out.push({ id: k, ok: false, err: 'no_pc' }); continue; }
      mj.idle = mj.idle.filter(e => !(e.k === k && e.st === 'wait'));
      mj.idle.push({ id: crypto.randomBytes(4).toString('hex'), k, name: keyName(k), at: Date.now(), st: 'wait' });
      out.push({ id: k, name: keyName(k), ok: true, queued: true });
    }
    saveJobs(); setTimeout(() => idleTick().catch(() => {}), 500);
    return out;
  }
  app.post('/api/map/idle-update/cancel', (q, res) => {
    const ids = new Set([].concat((q.body && q.body.ids) || []).map(String));
    for (const e of mj.idle) if (e.st === 'wait' && (!ids.size || ids.has(e.k))) { e.st = 'cancel'; e.end = Date.now(); }
    saveJobs(); res.json({ ok: true, idle: mj.idle });
  });

  // ── ⏰ 예약: { id, on, time:'HH:MM', days:[0..6] (비면 한 번 · date), date:'YYYY-MM-DD', keys:[], logout, power:''|'shutdown'|'restart'|'sleep', wait, at, slot }
  const POWERS = ['', 'shutdown', 'restart', 'sleep'];
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const slotOf = (s, d) => { const [h, m] = s.time.split(':').map(Number); const x = new Date(d); x.setHours(h, m, 0, 0); return x; };
  function nextRun(s, from) {
    if (!s.on) return 0;
    const now = from || new Date();
    for (let i = 0; i < 8; i++) {
      const d = new Date(now); d.setDate(d.getDate() + i);
      const x = slotOf(s, d);
      if (x.getTime() < now.getTime() - 15 * 60000) continue;
      if (s.days.length ? s.days.includes(x.getDay()) : ymd(x) === s.date) { if (ymd(x) + ' ' + s.time !== s.slot) return x.getTime(); }
    }
    return 0;
  }
  const schedView = () => mj.sched.map(s => Object.assign({}, s, { next: nextRun(s), names: s.keys.map(keyName) }));
  app.get('/api/map/jobs', (q, res) => res.json({ sched: schedView(), runs: mj.runs.slice(-20), idle: mj.idle, now: Date.now(), tz: -new Date().getTimezoneOffset() }));
  app.post('/api/map/sched', (q, res) => {
    const b = q.body || {};
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.time || ''))) return res.status(400).json({ error: 'time' });
    const keys = [...new Set([].concat(b.keys || []).map(String).filter(k => k === 'self' || byId(k)))].slice(0, 80);
    if (!keys.length) return res.status(400).json({ error: 'keys' });
    const power = POWERS.includes(b.power) ? b.power : '';
    if (!power && !b.logout) return res.status(400).json({ error: 'what' });
    const days = [...new Set([].concat(b.days || []).map(Number).filter(n => n >= 0 && n <= 6))].sort();
    let s = b.id ? mj.sched.find(x => x.id === b.id) : null;
    if (!s) { s = { id: crypto.randomBytes(4).toString('hex'), at: Date.now() }; mj.sched.push(s); }
    Object.assign(s, { on: b.on !== false, time: b.time, days, keys, logout: !!b.logout, power, wait: b.wait !== false, slot: s.slot || '' });
    if (!days.length) {   // 한 번: 오늘 그 시각이 아직이면 오늘, 지났으면 내일
      const now = new Date(), x = slotOf(s, now); if (x.getTime() <= now.getTime()) x.setDate(x.getDate() + 1); s.date = ymd(x);
    } else delete s.date;
    mj.sched = mj.sched.slice(-50); saveJobs();
    res.json({ ok: true, sched: schedView() });
  });
  app.post('/api/map/sched/:id/toggle', (q, res) => {
    const s = mj.sched.find(x => x.id === q.params.id); if (!s) return res.status(404).json({ error: 'none' });
    s.on = !!(q.body && q.body.on);
    if (s.on && !s.days.length) { const now = new Date(), x = slotOf(s, now); if (x.getTime() <= now.getTime()) x.setDate(x.getDate() + 1); s.date = ymd(x); }
    saveJobs(); res.json({ ok: true, sched: schedView() });
  });
  app.delete('/api/map/sched/:id', (q, res) => { mj.sched = mj.sched.filter(x => x.id !== q.params.id); saveJobs(); res.json({ ok: true, sched: schedView() }); });
  // 지금 바로 한 번 (시험 · 「지금 실행」)
  app.post('/api/map/sched/:id/run', (q, res) => {
    const s = mj.sched.find(x => x.id === q.params.id); if (!s) return res.status(404).json({ error: 'none' });
    const run = startRun(s, 'now'); res.json({ ok: true, run });
  });
  app.post('/api/map/runs/:id/cancel', (q, res) => { const r = mj.runs.find(x => x.id === q.params.id); if (r && !r.done) { r.cancel = true; saveJobs(); } res.json({ ok: true }); });
  function startRun(s, why) {
    const run = { id: crypto.randomBytes(4).toString('hex'), sid: s.id, at: Date.now(), why, time: s.time, logout: s.logout, power: s.power, wait: s.wait, done: false,
      steps: s.keys.map(k => ({ k, name: keyName(k), st: 'wait' })) };
    mj.runs.push(run); mj.runs = mj.runs.slice(-30); saveJobs();
    const t = L => console.log('  ⏰ 예약 ' + L);
    t(`${s.time} 실행 — ${run.steps.length}대 · ${[s.logout ? 'AI 로그아웃' : '', s.power].filter(Boolean).join(' → ')}`);
    (async () => {
      const one = async st => {
        try {
          if (s.wait) {
            st.st = 'busy';
            const w = await waitIdle(st.k, Number(process.env.PT_SCHED_WAIT_MS) || 3600e3, st);
            if (w === 'off') { st.st = 'skip'; st.err = 'offline'; return; }
            st.waited = w !== true;   // true 가 아니면 60분 다 기다리고 그대로 한다
          }
          if (run.cancel) { st.st = 'cancel'; return; }
          if (s.logout) {
            st.st = 'logout';
            const r = await callPc(st.k, '/api/ai-logout', { kinds: ['claude', 'gpt', 'gemini'] }, 25000);
            if (r !== 'ok') { st.st = 'fail'; st.err = r; if (!s.power || r === 'offline') return; }
            else { st.out = true; forgetAi(st.k); }
          }
          if (s.power) {
            if (run.cancel) { st.st = 'cancel'; return; }
            st.st = 'power';
            const r = await callPc(st.k, '/api/power', { action: s.power }, 15000);
            if (r !== 'ok') { st.st = 'fail'; st.err = r; return; }
          }
          st.st = 'ok';
        } catch (e) { st.st = 'fail'; st.err = 'send'; }
        finally { st.end = Date.now(); saveJobs(); }
      };
      // 이 PC(메인) 를 끄거나 다시 켜는 건 다른 PC 들을 다 보낸 뒤에
      await Promise.all(run.steps.filter(x => x.k !== 'self').map(one));
      const me = run.steps.find(x => x.k === 'self'); if (me) await one(me);
      run.done = true; run.end = Date.now(); saveJobs();
      t(`${s.time} 끝 — ✅ ${run.steps.filter(x => x.st === 'ok').length} · ❌ ${run.steps.filter(x => x.st !== 'ok').length}`);
    })().catch(() => {});
    return run;
  }
  function schedTick() {
    const now = new Date();
    for (const s of mj.sched) {
      if (!s.on) continue;
      const x = slotOf(s, now), key = ymd(x) + ' ' + s.time;
      if (s.slot === key || now < x || now - x > 15 * 60000) continue;   // 이 PC 가 꺼져 있다 15분 안에 켜지면 늦게라도
      if (s.days.length ? !s.days.includes(x.getDay()) : s.date !== ymd(x)) continue;
      s.slot = key; if (!s.days.length) s.on = false;
      saveJobs(); startRun(s, 'time');
    }
  }
  // 이 PC 가 다시 켜졌을 때 끝나지 않은 실행은 「끊김」으로
  for (const r of mj.runs) if (!r.done) { r.done = true; r.end = Date.now(); for (const st of r.steps) if (!/^(ok|fail|skip|cancel)$/.test(st.st)) { st.st = 'fail'; st.err = 'restart'; } }
  setInterval(() => { try { schedTick(); } catch (e) {} idleTick().catch(() => {}); }, Number(process.env.PT_JOB_TICK_MS) || 20000);
  // ＋ 설치 링크 (join.js): 다른 PC 에게 「그 새 PC 도 이어 줘」
  async function relayJoin(pid, body) {
    const p = byId(pid); if (!p) return { ok: false, error: 'no_pc' };
    const b = await baseOf(p).catch(() => null); if (!b) return { ok: false, error: 'offline', peerName: p.name };
    const { r, j } = await jpost(b, '/api/join/relay', p.token, body, 90000).catch(e => ({ r: { status: 0 }, j: null }));
    if (r.status === 403) return { ok: false, error: 'share', peerName: p.name };
    return Object.assign({}, j || { ok: false, error: 'send' }, { peerName: p.name });
  }
  // 새로 깐 PC: 이어 준 PC 에게 「전부」·「끄기 허용」
  function grantByMachine(mid, o) {
    const g = guests.find(x => x.machineId && x.machineId === mid); if (!g) return false;
    if (o.share) g.share = o.share; if (typeof o.power === 'boolean') g.power = o.power; saveG(); return true;
  }
  return { relayJoin, grantByMachine, peerSessions, wsBridge, peerMem, guestOf, guestAllowed, filterSessions, revokeGuests, canSess, useStart, usedBy, pairGuest, myName, isPeerId: id => typeof id === 'string' && id.includes('~') && !!byId(id.split('~')[0]), publishMe };
};
