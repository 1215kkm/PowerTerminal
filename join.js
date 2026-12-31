'use strict';
/* ＋ 설치 링크로 PC 추가 (2026-12-31 CEO 「같은 네트워크에 아직 설치 안 된 곳 PT·git·node·클로드·GPT 자동 설치 버튼」 ·
   「메인 컴퓨터와 같은 네트워크는 아님 — 학원 강사 PC 에서 학생 PC 들에 설치」).
   PT 가 없는 PC 에는 원격으로 명령을 받을 프로그램이 없다 → 그 PC 에서 링크를 한 번 열어 설치 파일 하나를 실행하게 한다.
   ① 이 PC(링크를 만든 PC)가 30분짜리 한 번용 코드를 만든다 — 같은 학원 PC 는 이 PC 의 내부 주소로, 다른 곳은 외부(터널) 주소로 연다.
   ② 설치 파일(.bat → PowerShell)이 git·Node(winget)·PT(git clone, 없으면 ZIP)·고른 AI(npm)를 깔고, join.json 을 남기고 PT 를 켠다.
   ③ 새 PT 가 켜지면 join.json 을 보고 이 PC 에 「붙여 줘」(claim: 자기 주소·연결 코드). 이 PC 가 그 PC 를 잇고,
      고른 다른 PC(집의 메인 PC 등)에도 대신 부탁한다(relay — 그 PC 가 이 PC 에게 「전부」를 준 경우만).
   ④ 새 PT 는 이어진 PC 들에게 「전부 주기」·「끄기·로그아웃 허용」을 켜고, PC 를 켜면 PT 자동 시작을 켠다.
   설치 단계는 설치 파일이 이 PC 에 알려 와 관제 지도 창에 줄마다 보인다. */
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');

module.exports = function joinModule(ctx) {
  const { config, PORT, dataFile, readJson, getTunnelUrl, getPeersApi } = ctx;
  const codes = new Map();   // code → { code, at, exp, max, ai, apps, power, relay:[pid], steps:[{at, s, pc}], st, claims:[{name, machineId}], pcs:{PC: {st, at, results}} }
  const TTL = 30 * 60e3, REPO = 'https://github.com/1215kkm/PowerTerminal';
  const live = c => { const r = codes.get(String(c || '')); return r && Date.now() < r.exp ? r : null; };
  const self = (p, m, b) => fetch('http://127.0.0.1:' + PORT + p, { method: m || 'GET', headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(60000) })
    .then(async r => { let j = null; try { j = await r.json(); } catch (e) {} return { status: r.status, j }; }).catch(e => ({ status: 0, j: { error: String(e.message || e) } }));
  const lanIps = () => { const o = []; for (const a of Object.values(os.networkInterfaces()).flat()) if (a && a.family === 'IPv4' && !a.internal) o.push(a.address);
    const rank = ip => /^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3; return o.sort((x, y) => rank(x) - rank(y)); };
  const baseOfReq = req => { const h = String(req.headers.host || ''); const tun = req.socket.__ptTunnel || req.headers['cf-ray'] || req.headers['x-forwarded-proto'] === 'https'; return (tun ? 'https://' : 'http://') + h; };
  const step = (r, s, pc) => { pc = String(pc || '').slice(0, 40).toUpperCase(); r.steps.push({ at: Date.now(), s: String(s).slice(0, 60), pc }); if (r.steps.length > 400) r.steps.shift(); r.st = String(s).slice(0, 60);
    if (pc) { r.pcs[pc] = Object.assign(r.pcs[pc] || {}, { st: String(s).slice(0, 60), at: Date.now() }); } };
  const full = r => r.claims.length >= r.max;
  const AI = { claude: '@anthropic-ai/claude-code', codex: '@openai/codex', gemini: '@google/gemini-cli' };
  const AIRUN = { claude: 'claude', codex: 'codex login', gemini: 'gemini' };
  // 같이 깔 프로그램 (2026-12-31 CEO 「km-crownyclass 학생앱도 설치되게 — crownyclass.com 에 최신 버전」). 사이트 다운로드 단추와 같은 GitHub 최신 릴리스.
  // Velopack 설치 파일 — --silent 로 창 없이 사용자 폴더(%LOCALAPPDATA%)에 깔고, 이미 있으면 건너뛴다(앱이 스스로 업데이트한다).
  const APPS = { crownyStudent: { url: 'https://github.com/1215kkm/CrownyClass-Student/releases/latest/download/CrownyClassStudent-win-Setup.exe', dir: 'CrownyClassStudent', exe: 'ClassCareStudent.exe', name: 'CrownyClass 학생앱 / student app' } };

  function page(r, base, ko) {
    const T = ko ? { t: 'PowerTerminal 설치', h: '이 PC 에 PowerTerminal 설치', d: '아래 단추로 설치 파일을 받아 실행하세요. git · Node.js · PowerTerminal · AI 가 자동으로 깔리고 강사 PC 에 연결됩니다.',
      b: '⬇ 설치 파일 받기', s: ['브라우저가 「위험할 수 있는 파일」이라고 하면 「유지」(계속)', '받은 「PowerTerminal-setup.bat」을 더블클릭', '「Windows 의 PC 보호」 창이 뜨면 「추가 정보 → 실행」', '관리자 확인 창이 뜨면 「예」', '끝나면 AI 로그인 창에서 로그인'], ex: '이 링크는 {m}분 뒤 끝나요.', mac: '윈도우 PC 전용이에요. 맥은 pominal.com 에서 직접 설치하세요.' }
      : { t: 'PowerTerminal setup', h: 'Install PowerTerminal on this PC', d: 'Download and run the setup file. git · Node.js · PowerTerminal · AI install automatically and the PC links to the instructor PC.',
      b: '⬇ Download setup file', s: ['If the browser says the file may be harmful, choose "Keep"', 'Double-click "PowerTerminal-setup.bat"', 'If "Windows protected your PC" appears: More info → Run anyway', 'Click "Yes" if Windows asks for administrator permission', 'Log in to the AI when its window opens'], ex: 'This link ends in {m} min.', mac: 'Windows only. On a Mac install from pominal.com.' };
    const m = Math.max(1, Math.round((r.exp - Date.now()) / 60e3));
    return `<!DOCTYPE html><html lang="${ko ? 'ko' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${T.t}</title>
<style>body{margin:0;font-family:Pretendard,'Malgun Gothic',system-ui,sans-serif;background:#0b1020;color:#e5e7eb;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
.c{background:#000;border:1px solid #374151;border-radius:16px;max-width:560px;width:100%;padding:28px}h1{font-size:24px;margin:0 0 10px;letter-spacing:-.03em}p{color:#cbd5e1;line-height:1.6;font-size:16px}
a.b{display:block;text-align:center;background:linear-gradient(90deg,#7c3aed,#db2777);color:#fff;font-weight:800;font-size:18px;padding:16px;border-radius:12px;text-decoration:none;margin:18px 0}
a.b:active{transform:scale(.97)}ol{padding-left:22px;line-height:1.9;font-size:15px}small{color:#9ca3af;font-size:13px}</style></head><body><div class="c">
<h1>💻 ${T.h}</h1><p>${T.d}</p><a class="b" href="${base}/join/${r.code}/PowerTerminal-setup.bat" download>${T.b}</a>
<ol>${T.s.map(x => '<li>' + x + '</li>').join('')}</ol><small>${T.ex.replace('{m}', m)} · ${T.mac}</small></div></body></html>`;
  }
  function bat(base, code) {
    const u = base + '/join/' + code + '/install.ps1';
    return ['@echo off', 'chcp 65001 >nul', 'title PowerTerminal setup', 'echo.', 'echo   PowerTerminal setup - please wait (5-10 min)...', 'echo.',
      `powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; $w=New-Object Net.WebClient; $w.Encoding=[Text.Encoding]::UTF8; iex $w.DownloadString('${u}')"`,
      'echo.', 'pause', ''].join('\r\n');
  }
  function ps1(base, r) {
    const ai = r.ai.filter(a => AI[a]);
    return `$ErrorActionPreference = 'Continue'
$Main = '${base}'; $Code = '${r.code}'
function Say($s, $msg) { Write-Host ''; Write-Host "  == $msg" -ForegroundColor Cyan; try { Invoke-RestMethod -Method Post -Uri "$Main/join/$Code/progress" -Body (@{ step = $s; pc = $env:COMPUTERNAME } | ConvertTo-Json) -ContentType 'application/json' -TimeoutSec 8 | Out-Null } catch {} }
function Fresh { $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') }
function Has($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
function WG($id) { if (Has winget) { winget install --id $id -e --silent --accept-package-agreements --accept-source-agreements } else { Write-Host '  winget 이 없어요 (Windows 10 1809+ / App Installer 필요)' -ForegroundColor Yellow } ; Fresh }
Say 'start' '설치 시작 / starting'
if (-not (Has git)) { Say 'git' 'git 설치 / installing git'; WG 'Git.Git' }
if (-not (Has node)) { Say 'node' 'Node.js 설치 / installing Node.js'; WG 'OpenJS.NodeJS.LTS' }
if (-not (Has node)) { Say 'fail:node' 'Node.js 를 못 깔았어요 — nodejs.org 에서 LTS 를 깔고 이 파일을 다시 실행하세요'; Start-Process 'https://nodejs.org/en/download'; exit 1 }
$Dir = Join-Path $env:USERPROFILE 'PowerTerminal'
Say 'pt' 'PowerTerminal 받기 / downloading PowerTerminal'
if (Test-Path (Join-Path $Dir 'server.js')) { if (Has git) { git -C $Dir pull --ff-only } }
elseif (Has git) { git clone --depth 1 '${REPO}.git' $Dir }
if (-not (Test-Path (Join-Path $Dir 'server.js'))) {
  $z = Join-Path $env:TEMP 'pt-main.zip'; Invoke-WebRequest -UseBasicParsing '${REPO}/archive/refs/heads/main.zip' -OutFile $z
  $t = Join-Path $env:TEMP ('pt-' + [guid]::NewGuid()); Expand-Archive $z $t -Force; New-Item -ItemType Directory -Force $Dir | Out-Null
  Copy-Item -Recurse -Force (Join-Path $t 'PowerTerminal-main\\*') $Dir }
if (-not (Test-Path (Join-Path $Dir 'server.js'))) { Say 'fail:pt' 'PowerTerminal 을 못 받았어요 — 인터넷 연결을 확인하세요'; exit 1 }
Say 'deps' '구성 요소 설치 (1~3분) / components'
Push-Location $Dir; npm install --no-audit --no-fund --loglevel=error; Pop-Location
${(r.apps || []).filter(k => APPS[k]).map(k => { const A = APPS[k]; return `$ad = Join-Path $env:LOCALAPPDATA '${A.dir}'
if (-not (Test-Path (Join-Path $ad 'current\\${A.exe}'))) { Say 'app:${k}' '${A.name} 설치 / installing'
  $f = Join-Path $env:TEMP '${A.dir}-Setup.exe'; try { Invoke-WebRequest -UseBasicParsing '${A.url}' -OutFile $f; Start-Process -FilePath $f -ArgumentList '--silent' -Wait } catch { Say 'fail:app' "${A.name} 설치 실패 / failed: $_" } }
$ae = Join-Path $ad 'current\\${A.exe}'; if ((Test-Path $ae) -and -not (Get-Process '${A.exe.replace(/\.exe$/, '')}' -ErrorAction SilentlyContinue)) { Start-Process $ae }`; }).join('\n')}
${ai.map(a => `if (-not (Has '${AIRUN[a].split(' ')[0]}')) { Say 'ai:${a}' '${a} 설치 / installing ${a}'; npm install -g '${AI[a]}'; Fresh }`).join('\n')}
$Data = Join-Path $env:USERPROFILE '.powerterminal'; New-Item -ItemType Directory -Force $Data | Out-Null
[IO.File]::WriteAllText((Join-Path $Data 'join.json'), (@{ main = $Main; code = $Code; at = [DateTimeOffset]::Now.ToUnixTimeMilliseconds() } | ConvertTo-Json))
Say 'launch' 'PowerTerminal 켜기 / starting PowerTerminal'
Start-Process -FilePath (Join-Path $Dir 'start.bat') -WorkingDirectory $Dir
${ai.map(a => `if (Has '${AIRUN[a].split(' ')[0]}') { Start-Process powershell -ArgumentList '-NoExit','-Command','Write-Host "  ${a} 로그인 / log in" -ForegroundColor Magenta; ${AIRUN[a]}' }`).join('\n')}
Write-Host ''; Write-Host '  끝났어요. 열린 AI 창에서 로그인하세요. / Done — log in to the AI in its window.' -ForegroundColor Green
`;
  }

  // ── 누구나(코드로) — 토큰 검사보다 앞에 둔다
  function publicRoutes(app) {
    app.get('/join/:code', (req, res) => {
      const r = live(req.params.code); const ko = /^ko|,\s*ko/i.test(String(req.headers['accept-language'] || ''));
      if (!r || full(r)) return res.status(410).send(`<meta charset="utf-8"><h2 style="font-family:sans-serif">${ko ? '이 설치 링크는 끝났어요 — 새 링크를 받으세요.' : 'This setup link has ended — ask for a new one.'}</h2>`);
      step(r, 'opened');
      res.type('html').send(page(r, baseOfReq(req), ko));
    });
    app.get('/join/:code/PowerTerminal-setup.bat', (req, res) => {
      const r = live(req.params.code); if (!r || full(r)) return res.status(410).end();
      res.setHeader('Content-Disposition', 'attachment; filename="PowerTerminal-setup.bat"'); res.type('application/octet-stream').send(bat(baseOfReq(req), r.code));
    });
    app.get('/join/:code/install.ps1', (req, res) => {
      const r = live(req.params.code); if (!r || full(r)) return res.status(410).end();
      res.type('text/plain; charset=utf-8').send(ps1(baseOfReq(req), r));
    });
    app.post('/join/:code/progress', (req, res) => {
      const r = live(req.params.code); if (!r) return res.status(410).end();
      const s = String((req.body && req.body.step) || ''); if (/^[\w:.-]{1,40}$/.test(s)) step(r, s, String((req.body && req.body.pc) || '').replace(/[<>"'&\s]/g, ''));
      res.json({ ok: true });
    });
    // 새 PT 가 「붙여 줘」 — 그 PC 주소들과 연결 코드. 한 번만
    app.post('/join/:code/claim', async (req, res) => {
      const r = live(req.params.code); if (!r) return res.status(410).json({ error: 'expired' });
      const b = req.body || {};
      if (r.claims.some(c => c.machineId && c.machineId === String(b.machineId || ''))) return res.status(409).json({ error: 'used' });
      if (full(r)) return res.status(409).json({ error: 'used' });
      const pc = String(b.pairCode || ''), addrs = [].concat(b.addrs || []).map(String).filter(a => /^https?:\/\/[\w.:\-[\]]+\/?$/.test(a)).slice(0, 8);
      if (!/^\d{4}$/.test(pc) || !addrs.length) return res.status(400).json({ error: 'bad' });
      const cl = { name: String(b.name || 'PC').slice(0, 40), machineId: String(b.machineId || '').slice(0, 64), at: Date.now() }; r.claims.push(cl); step(r, 'pairing', cl.name);
      const res1 = await addPeer(addrs, pc, cl.name);
      const results = [{ pc: config.pcName || os.hostname(), ok: !!res1, me: true }];
      const grant = res1 ? [config.machineId] : [];
      const api = getPeersApi && getPeersApi();
      for (const pid of r.relay) {   // 집의 메인 PC 등에도 — 그 PC 가 이 PC 에게 「전부」를 줬어야 된다
        let ok = false, m = '', nm = pid, err = '';
        try { const o = api && await api.relayJoin(pid, { addrs, pairCode: pc, name: cl.name }); ok = !!(o && o.ok); m = (o && o.machineId) || ''; nm = (o && o.peerName) || pid; if (!ok) err = (o && o.error) || 'send'; } catch (e) { err = 'send'; }
        results.push({ pc: nm, ok, err }); if (ok && m) grant.push(m);
      }
      r.pcs[cl.name] = Object.assign(r.pcs[cl.name] || {}, { results }); step(r, grant.length ? 'paired' : 'fail:pair', cl.name);
      res.json({ ok: grant.length > 0, grant, share: 'all', power: r.power });
    });
  }
  async function addPeer(addrs, pairCode, name) {
    for (const a of addrs) { const { j } = await self('/api/peers', 'POST', { addr: a, code: pairCode, name }); if (j && j.ok) return j; }
    return null;
  }

  // ── 이 PC 주인만 (토큰 검사 뒤 · 손님 막음은 peers.js)
  function ownerRoutes(app) {
    app.post('/api/join/create', (req, res) => {
      if (req.ptGuest) return res.status(403).json({ error: 'owner only' });
      const b = req.body || {};
      const r = { code: crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, 'x').slice(0, 8), at: Date.now(), exp: Date.now() + TTL,
        ai: [].concat(b.ai || ['claude']).filter(a => AI[a]), power: b.power !== false, apps: [].concat(b.apps || []).filter(k => APPS[k]), relay: [].concat(b.relay || []).map(String).slice(0, 5), steps: [], st: 'made',
        max: Math.min(60, Math.max(1, parseInt(b.max, 10) || 1)), claims: [], pcs: {} };
      codes.set(r.code, r); for (const [k, v] of codes) if (Date.now() > v.exp + 3600e3) codes.delete(k);
      const t = getTunnelUrl ? getTunnelUrl() : '';
      res.json({ ok: true, code: r.code, exp: r.exp, max: r.max, lan: lanIps().map(ip => 'http://' + ip + ':' + PORT + '/join/' + r.code), tunnel: t ? t.replace(/\/+$/, '') + '/join/' + r.code : '' });
    });
    app.get('/api/join/status/:code', (req, res) => { const r = codes.get(req.params.code); if (!r) return res.json({ error: 'none' }); res.json(Object.assign({}, r, { expired: Date.now() > r.exp })); });
    app.post('/api/join/cancel/:code', (req, res) => { const r = codes.get(req.params.code); if (r) r.exp = 0; res.json({ ok: true }); });
    // 다른 PC(링크를 만든 강사 PC)가 대신 부탁 — 이 PC 도 그 새 PC 를 잇는다
    app.post('/api/join/relay', async (req, res) => {
      const b = req.body || {}, pc = String(b.pairCode || ''), addrs = [].concat(b.addrs || []).map(String).filter(a => /^https?:\/\//.test(a)).slice(0, 8);
      if (!/^\d{4}$/.test(pc) || !addrs.length) return res.status(400).json({ error: 'bad' });
      // 다른 곳(집)에서는 그 PC 의 내부 주소로 못 간다 — 외부(터널) 주소부터
      const order = addrs.filter(a => /^https:/.test(a)).concat(addrs.filter(a => !/^https:/.test(a)));
      const j = await addPeer(order, pc, String(b.name || 'PC').slice(0, 40));
      res.json(j ? { ok: true, machineId: config.machineId, peerName: config.pcName || os.hostname() } : { ok: false, error: 'unreachable' });
    });
  }

  // ── 새로 깐 PT: join.json 이 있으면 켜진 뒤 붙여 달라고 한다
  async function boot() {
    const f = dataFile('join.json'); if (!fs.existsSync(f)) return;
    let j; try { j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return; }
    if (!j || !j.main || !j.code) return;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    await sleep(3000);
    // 외부 주소(터널)가 생길 때까지 최대 90초 — 집의 메인 PC 는 그 주소로만 들어올 수 있다
    for (let i = 0; i < 45 && !(getTunnelUrl && getTunnelUrl()) && !process.env.PT_NO_TUNNEL; i++) await sleep(2000);
    const t = getTunnelUrl ? getTunnelUrl() : '';
    const addrs = (t ? [t] : []).concat(lanIps().map(ip => 'http://' + ip + ':' + PORT));
    let out = null;
    console.log('  ＋ 설치 링크: ' + j.main + ' 에 연결 부탁 (' + addrs.length + '개 주소)');
    for (let i = 0; i < 5 && !out; i++) {
      try {
        const r = await fetch(String(j.main).replace(/\/+$/, '') + '/join/' + j.code + '/claim', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: config.pcName || os.hostname(), addrs, pairCode: config.pairCode, machineId: config.machineId }), signal: AbortSignal.timeout(120000) });
        const o = await r.json().catch(() => null);
        if (r.status === 410 || r.status === 409) { out = { ok: false, gone: true }; break; }
        if (o) out = o;
      } catch (e) { console.log('  ＋ 설치 링크 연결 다시 시도: ' + (e.message || e)); await sleep(5000); }
    }
    if (out && out.ok) {
      // 이어 준 PC 들에게 「전부」·「끄기·로그아웃 허용」
      const api = getPeersApi && getPeersApi(); let left = out.grant.slice();
      for (let i = 0; i < 20 && left.length && api; i++) {
        left = left.filter(m => !api.grantByMachine(m, { share: out.share || 'all', power: out.power !== false }));
        if (left.length) await sleep(2000);
      }
      if (process.env.PT_POWER_DRY === '1') console.log('  ＋ (시험) PC 켜면 PT 자동 시작 — 건너뜀'); else await self('/api/autostart', 'POST', { on: true });
      try { await fetch(String(j.main).replace(/\/+$/, '') + '/join/' + j.code + '/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ step: 'done', pc: os.hostname() }), signal: AbortSignal.timeout(8000) }); } catch (e) {}
    }
    if (out) { try { fs.renameSync(f, dataFile('join-done.json')); } catch (e) {} }
    console.log('  ＋ 설치 링크 연결: ' + (out && out.ok ? '됨 (' + out.grant.length + '대)' : '안 됨'));
  }
  return { publicRoutes, ownerRoutes, boot };
};
