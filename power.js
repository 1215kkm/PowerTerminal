/* ⏻ 다른 PC 끄기·다시 시작·잠자기 · ⚡ 꺼진 PC 켜기(Wake-on-LAN) · 🚀 PC 를 켜면 PT 자동 시작 (2026-12-31 CEO
   "원격 연결해 둔 다른 장소의 컴퓨터를 부팅이나 종료가 되게").
   - 끄기 등: 그 PC 의 PT 에 /peer/<PC>/api/power 로 부탁한다. 그 PC 주인이 ⚙ 설정에서 「끄기·다시 시작 허용」을 켜 둔 PC 만 (그 PC 서버가 막는다).
     끄기는 shutdown /s = 빠른 시작을 쓰지 않는 완전한 끄기라 Wake-on-LAN 으로 다시 켤 수 있다. 15초 뒤에 꺼지고, 그 PC 앞에서는 shutdown /a 로 멈출 수 있다.
   - 켜기: 꺼진 PC 는 PT 가 안 도니 이 PC 와 「켜져 있는 다른 연결된 PC 모두」가 그 PC 랜카드 주소(MAC)로 깨우기 신호를 보낸다.
     같은 공유기 안의 PC 가 보낸 신호만 닿는다 — 다른 장소 PC 를 켜려면 그곳에 켜져 있는 PC 가 한 대 있어야 한다.
     MAC 은 그 PC 가 켜져 있을 때 10분마다 받아 peers.json 에 둔다(꺼진 뒤에는 물어볼 수 없으니).
   - 자동 시작: 윈도우 시작 프로그램 폴더에 지금 PT 를 띄운 런처(start.bat / start-routines.bat)의 바로 가기를 둔다.
     다시 켜진 PC 가 로그인 화면에 멈춰 있으면 PT 가 안 뜬다 — 자동 로그인은 그 PC 에서 사람이 켠다(netplwiz). */
const dgram = require('dgram'), os = require('os'), fs = require('fs'), path = require('path');
const { execFile } = require('child_process');

module.exports = function powerModule(app, ctx) {
  const { ROOT, getPeers, savePeers, baseOf, jget, jpost } = ctx;
  const IS_WIN = process.platform === 'win32';
  const SKIP_NIC = /virtual|vmware|vbox|hyper-v|vethernet|wsl|tailscale|zerotier|hamachi|loopback|bluetooth|docker|npcap|\btap\b|\btun\b/i;
  const WIFI = /wi-?fi|wlan|wireless|무선/i;
  const MAC_RE = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/;
  const bcastOf = (ip, mask) => {
    const i = String(ip).split('.').map(Number), m = String(mask).split('.').map(Number);
    if (i.length !== 4 || m.length !== 4 || m.every(x => x === 255)) return '';
    return i.map((x, k) => (x & m[k]) | (~m[k] & 255)).join('.');
  };
  function nics() {
    const out = [];
    for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
      if (SKIP_NIC.test(name)) continue;
      for (const a of addrs || []) {
        const mac = String(a.mac || '').toLowerCase();
        if (a.family !== 'IPv4' || a.internal || !MAC_RE.test(mac) || mac === '00:00:00:00:00:00' || /^169\.254\./.test(a.address)) continue;
        out.push({ name, mac, ip: a.address, bcast: bcastOf(a.address, a.netmask), wifi: WIFI.test(name) });
      }
    }
    return out;
  }
  const DRY = process.env.PT_POWER_DRY === '1', dryLog = [];   // 시험용 — 진짜로 끄지 않고 명령만 적는다
  const run = (cmd, args, timeout) => new Promise(resolve => execFile(cmd, args, { windowsHide: true, timeout: timeout || 8000, encoding: 'latin1' }, (e, so) => resolve(e ? null : String(so || ''))));

  const act = (cmd, args) => DRY ? (dryLog.push([cmd, ...args].join(' ')), Promise.resolve('')) : run(cmd, args, 30000);   // 끄기·잠자기 명령
  // ── 이 PC 가 깨우기 신호를 받을 준비가 됐는지 (랜카드 깨우기 켜짐 · 빠른 시작 · 자동 로그인) — 60초 보관
  let readyCache = null, readyAt = 0;
  async function readiness() {
    if (!IS_WIN) return {};
    if (readyCache && Date.now() - readyAt < 60000) return readyCache;
    const [armed, fast, auto] = await Promise.all([
      run('powercfg', ['/devicequery', 'wake_armed'], 15000),
      run('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power', '/v', 'HiberbootEnabled']),
      run('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon', '/v', 'AutoAdminLogon'])]);
    readyCache = {
      nicArmed: armed == null ? null : /ethernet|gbe|gigabit|realtek|intel\(r\).*connection|killer|lan|network|controller/i.test(armed),
      fastStartup: fast == null ? null : /0x1\b/.test(fast),
      autoLogin: auto == null ? null : /AutoAdminLogon\s+REG_SZ\s+1/.test(auto) };
    readyAt = Object.values(readyCache).includes(null) ? 0 : Date.now();   // 못 물어본 게 있으면 다음에 다시
    return readyCache;
  }

  // ── 🛰 장소 알아보기 — 같은 공유기에 붙은 PC 는 공유기(기본 게이트웨이)의 MAC 이 같다. 그걸 줄여 「장소 id」 로 쓴다
  //    (집·사무실이 둘 다 192.168.0.x 여도 공유기가 다르면 다른 곳). 못 알아내면 내부 주소 앞 세 자리. 10분 보관
  let lanCache = '', lanAt = 0, lanJob = null;
  function lanId() {
    if (process.env.PT_LAN_ID) return Promise.resolve(process.env.PT_LAN_ID);   // 시험용 — 다른 장소인 척
    if (lanCache && Date.now() - lanAt < 10 * 60000) return Promise.resolve(lanCache);
    if (lanJob) return lanJob;
    const sub = () => { const n = nics()[0]; return n ? 'net-' + n.ip.split('.').slice(0, 3).join('.') : ''; };
    const ps = "$r=Get-NetRoute -DestinationPrefix 0.0.0.0/0 -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1; if ($r) { (Get-NetNeighbor -IPAddress $r.NextHop -ErrorAction SilentlyContinue | Select-Object -First 1).LinkLayerAddress }";
    lanJob = (IS_WIN ? run('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], 15000) : Promise.resolve(null)).then(out => {
      const mac = String(out || '').trim().toLowerCase().replace(/-/g, ':');
      lanCache = MAC_RE.test(mac) && mac !== '00:00:00:00:00:00' ? 'gw-' + require('crypto').createHash('sha1').update(mac).digest('hex').slice(0, 10) : sub();
      lanAt = Date.now(); return lanCache;
    }).finally(() => { lanJob = null; });
    return lanJob;
  }
  setTimeout(() => lanId().catch(() => {}), 5000);

  // ── 🚀 자동 시작 (윈도우 시작 프로그램 폴더의 바로 가기)
  const startupDir = () => process.env.PT_STARTUP_DIR || path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
  const LNK = () => path.join(startupDir(), 'PowerTerminal.lnk');
  function launcher() {
    const env = process.env.PT_LAUNCHER;
    if (env && fs.existsSync(env)) return env;
    // 옛 런처로 띄운 PT — 루틴 판(브랜치가 main 이 아님)이면 start-routines.bat. start.bat 은 main 으로 되돌리니 루틴 판에 쓰면 안 된다
    const r = path.join(ROOT, 'start-routines.bat');
    let head = ''; try { head = fs.readFileSync(path.join(ROOT, '.git', 'HEAD'), 'utf8'); } catch (e) {}
    if (fs.existsSync(r) && head && !/refs\/heads\/main\s*$/.test(head)) return r;
    return path.join(ROOT, 'start.bat');
  }
  const autostartOn = () => IS_WIN && fs.existsSync(LNK());
  function setAutostart(on) {
    if (!IS_WIN) return Promise.resolve(false);
    if (!on) { try { fs.unlinkSync(LNK()); } catch (e) {} return Promise.resolve(true); }
    const q = s => "'" + String(s).replace(/'/g, "''") + "'", bat = launcher();
    const ps = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut(${q(LNK())});$s.TargetPath=${q(bat)};$s.WorkingDirectory=${q(path.dirname(bat))};$s.WindowStyle=7;$s.Description='PowerTerminal';$s.Save()`;
    return run('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], 20000).then(() => autostartOn());
  }

  // ── ⚡ 깨우기 신호(매직 패킷): FF×6 + MAC×16 을 내 랜카드마다 그 망 전체(브로드캐스트)로, 9·7번 포트로 세 번
  const magic = mac => { const m = Buffer.from(mac.replace(/:/g, ''), 'hex'), b = Buffer.alloc(102, 0xff); for (let k = 0; k < 16; k++) m.copy(b, 6 + k * 6); return b; };
  function sendWake(macs) {
    macs = [...new Set([].concat(macs || []).map(x => String(x).toLowerCase().replace(/-/g, ':')).filter(x => MAC_RE.test(x) && x !== '00:00:00:00:00:00'))].slice(0, 8);
    if (!macs.length) return Promise.resolve(0);
    const list = nics().filter(n => n.bcast); if (!list.length) list.push({ ip: undefined, bcast: '255.255.255.255' });
    let sent = 0;
    return new Promise(resolve => {
      const socks = [];
      for (const n of list) {
        const s = dgram.createSocket('udp4'); socks.push(s);
        s.on('error', () => {});
        s.bind(0, n.ip, () => {
          try { s.setBroadcast(true); } catch (e) {}
          for (let rep = 0; rep < 3; rep++) for (const mac of macs) for (const dst of new Set([n.bcast, '255.255.255.255'])) for (const port of [9, 7])
            s.send(magic(mac), port, dst, err => { if (!err) sent++; });
        });
      }
      setTimeout(() => { for (const s of socks) try { s.close(); } catch (e) {} resolve(sent); }, 1200);
    });
  }

  // ── 이 PC 정보 (화면 · 그리고 연결된 다른 PC 가 MAC 을 받아 갈 때)
  app.get('/api/power/info', async (req, res) => {
    const g = req.ptGuest;
    const ns = nics().map(n => ({ name: n.name, mac: n.mac, wifi: n.wifi, ip: n.ip }));
    if (g) return res.json({ macs: ns.map(n => n.mac), wired: ns.some(n => !n.wifi), canPower: IS_WIN, youCanPower: !!g.power, lan: await lanId().catch(() => '') });
    const ready = await readiness();
    res.json({ platform: process.platform, canPower: IS_WIN, lan: await lanId().catch(() => ''), nics: ns, wired: ns.some(n => !n.wifi), autostart: autostartOn(), launcher: path.basename(launcher()), ready });
  });
  app.post('/api/autostart', async (req, res) => {
    if (req.ptGuest) return res.status(403).json({ error: 'not_shared' });
    if (!IS_WIN) return res.status(400).json({ error: 'windows_only' });
    const on = !!(req.body && req.body.on), ok = await setAutostart(on);
    res.json({ ok: ok && autostartOn() === on, autostart: autostartOn() });
  });
  // ⏻ 이 PC 끄기 · 다시 시작 · 잠자기 · 멈추기. 손님(다른 PC)은 이 PC 주인이 허용했을 때만 (peers.js guestAllowed)
  let lastPower = 0, pendingT = null;
  app.post('/api/power', (req, res) => {
    const a = String((req.body && req.body.action) || '');
    if (!['shutdown', 'restart', 'sleep', 'cancel'].includes(a)) return res.status(400).json({ error: 'action' });
    if (!IS_WIN) return res.status(400).json({ error: 'windows_only' });
    if (a === 'cancel') { clearTimeout(pendingT); act('shutdown', ['/a']); return res.json({ ok: true, action: a }); }
    if (Date.now() - lastPower < 5000) return res.status(429).json({ error: 'too_fast' });
    lastPower = Date.now();
    const sec = Math.max(5, Math.min(600, Number(req.body.delay) || 15));
    const who = req.ptGuest ? (req.ptGuest.name || 'PC') : 'PowerTerminal';
    console.log(`  ⏻ ${a} — ${who} 의 요청 (${a === 'sleep' ? '3' : sec}초 뒤)`);
    res.json({ ok: true, action: a, delay: a === 'sleep' ? 3 : sec });
    clearTimeout(pendingT);
    pendingT = setTimeout(() => {
      if (a === 'sleep') act('powershell', ['-NoProfile', '-NonInteractive', '-Command', "Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)"]);
      else act('shutdown', [a === 'restart' ? '/r' : '/s', '/t', String(sec), '/c', `PowerTerminal: ${who} 에서 ${a === 'restart' ? '다시 시작을' : '끄기를'} 요청했어요. 멈추려면 명령 창에 shutdown /a`]);
    }, a === 'sleep' ? 3000 : 500);
  });
  // ⚡ 이 PC 가 대신 깨우기 신호를 보낸다 (다른 연결된 PC 의 부탁 — 같은 망의 꺼진 PC 를 켜려고)
  let wakeTimes = [];
  app.post('/api/power/wake', async (req, res) => {
    wakeTimes = wakeTimes.filter(t => Date.now() - t < 60000);
    if (wakeTimes.length >= 10) return res.status(429).json({ error: 'too_fast' });
    wakeTimes.push(Date.now());
    if (DRY) dryLog.push('wake ' + [].concat((req.body && req.body.macs) || []).join(','));
    const n = await sendWake(req.body && req.body.macs);
    res.json({ ok: n > 0, sent: n });
  });

  // ── 연결된 PC 의 MAC·허용 여부를 켜져 있을 때 받아 둔다
  async function learn(p) {
    const b = await baseOf(p).catch(() => null); if (!b) return false;
    try {
      const j = await jget(b, '/api/power/info', p.token, 6000);
      const macs = [].concat(j.macs || []).filter(x => MAC_RE.test(x)).slice(0, 8);
      const was = JSON.stringify([p.wake && p.wake.macs, p.canPower, p.lan]);
      if (j.lan) p.lan = String(j.lan).slice(0, 40);
      if (macs.length) p.wake = { macs, wired: !!j.wired, at: Date.now() };
      p.canPower = !!(j.canPower && j.youCanPower);
      if (JSON.stringify([p.wake && p.wake.macs, p.canPower, p.lan]) !== was) savePeers();
      return true;
    } catch (e) { return false; }   // 옛 PT(404) — 끄기·켜기를 못 쓴다
  }
  // 켜져 있는 PC 를 10분 넘게 안 물어봤으면 뒤에서 한 번 (설정 화면을 열 때 · 그 PC 가 다시 켜졌을 때 바로 알게)
  const learning = new Set();
  function maybeLearn(p) {
    if (learning.has(p.id) || Date.now() - (p.wakeAskAt || 0) < (p.canPower ? 10 * 60000 : 30000)) return;
    p.wakeAskAt = Date.now(); learning.add(p.id);
    learn(p).catch(() => {}).finally(() => learning.delete(p.id));
  }
  const learnAll = () => Promise.all(getPeers().map(p => learn(p).catch(() => {})));
  setTimeout(() => learnAll(), 30000);
  setInterval(() => learnAll(), 10 * 60000).unref();

  // 메인: 꺼진 그 PC 켜기 — 이 PC 와, 켜져 있는 다른 연결된 PC 모두에서 신호를 보낸다
  app.post('/api/peers/:id/wake', async (req, res) => {
    const p = getPeers().find(x => x.id === req.params.id); if (!p) return res.status(404).json({ error: 'no peer' });
    const macs = (p.wake && p.wake.macs) || [];
    if (!macs.length) return res.status(400).json({ error: 'no_mac' });
    const via = [];
    if (await sendWake(macs)) via.push('');   // '' = 이 PC
    await Promise.all(getPeers().filter(o => o.id !== p.id).map(async o => {
      const b = await Promise.race([baseOf(o).catch(() => null), new Promise(r => setTimeout(() => r(null), 4000))]); if (!b) return;
      try { const { j } = await jpost(b, '/api/power/wake', o.token, { macs }, 8000); if (j && j.ok) via.push(o.name || 'PC'); } catch (e) {}
    }));
    res.json({ ok: via.length > 0, via });
  });
  // 메인: 그 PC 의 끄기 허용 여부를 지금 다시 확인 (설정 화면을 열 때)
  app.post('/api/peers/:id/power-check', async (req, res) => {
    const p = getPeers().find(x => x.id === req.params.id); if (!p) return res.status(404).json({ error: 'no peer' });
    const ok = await learn(p);
    res.json({ ok, canPower: !!p.canPower, wake: !!(p.wake && p.wake.macs.length) });
  });

  if (DRY) app.get('/api/power/dry-log', (req, res) => res.json(dryLog));
  return { learn, maybeLearn, sendWake, nics, lanId };
};
