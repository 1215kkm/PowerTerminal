/* 🖥 이 PC 화면 미리보기 — 관제 지도 카드에 「지금 이 PC 화면」을 작게 보여 준다 (2027-01-02 CEO
   「관제에서 컴퓨터 화면을 보이게 하면 켜 있는 컴퓨터를 직관적으로 파악하기 쉬워」 — CrownyClass 학생앱의 원격 보기를 PT 로).
   - 관제를 연 메인 PC 는 /peer/<이 PC>/api/screen 으로 부탁한다. 이 PC 주인이 ⚙ 설정에서 「끄기·다시 시작 허용」을 켠 PC 만
     (peers.js guestAllowed) — 이 PC 를 끌 수 있게 맡긴 PC 에게만 화면도 보여 준다.
   - 윈도우: 숨은 powershell 하나를 띄워 두고 한 줄 부탁마다 주 모니터를 찍어 줄인 JPEG 를 돌려준다(매번 새로 띄우면 느려서).
     아무도 안 보면 90초 뒤 끈다. 잠금 화면·로그인 화면은 못 찍는다(윈도우가 막는다) → error 'locked'.
   - 맥: screencapture + sips (처음 한 번 맥이 「화면 기록」 허락을 묻는다). 그 밖(리눅스)은 'unsupported'.
   - 보는 동안 그 PC 에 표시는 띄우지 않는다 (2027-01-02 CEO 「원격 보기 중 표시는 하지 마」). */
const { spawn, execFile } = require('child_process'), os = require('os'), fs = require('fs'), path = require('path');

module.exports = function screenshotModule(app) {
  const IS_WIN = process.platform === 'win32', IS_MAC = process.platform === 'darwin';
  const PS = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type 'using System;using System.Runtime.InteropServices;public class PtDpi{[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();}'
[PtDpi]::SetProcessDPIAware() | Out-Null
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
[Console]::Out.WriteLine('READY')
while ($true) {
  $line = [Console]::In.ReadLine(); if ($line -eq $null) { break }
  try {
    $a = $line.Split(' '); $w = [int]$a[0]; $q = [long]$a[1]
    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size); $g.Dispose()
    if ($w -gt $b.Width) { $w = $b.Width }
    $h = [int]([Math]::Round($b.Height * $w / $b.Width))
    $sm = New-Object System.Drawing.Bitmap $w, $h
    $g2 = [System.Drawing.Graphics]::FromImage($sm); $g2.InterpolationMode = 'HighQualityBilinear'; $g2.DrawImage($bmp, 0, 0, $w, $h); $g2.Dispose(); $bmp.Dispose()
    $ms = New-Object IO.MemoryStream
    $p = New-Object System.Drawing.Imaging.EncoderParameters 1
    $p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), $q
    $sm.Save($ms, $enc, $p); $sm.Dispose()
    [Console]::Out.WriteLine('OK ' + $b.Width + ' ' + $b.Height + ' ' + [Convert]::ToBase64String($ms.ToArray()))
  } catch { [Console]::Out.WriteLine('ERR ' + ($_.Exception.Message -replace '\\s+', ' ')) }
}`;
  let ps = null, waiters = [], ready = null, idleT = null;
  function helper() {
    if (ps) return ready;
    const me = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    ps = me; let buf = '', onReady; ready = new Promise(r => { onReady = r; });
    me.stdout.on('data', d => {
      buf += d.toString('latin1');
      let i; while ((i = buf.indexOf('\n')) >= 0) {
        const ln = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
        if (ln === 'READY') { onReady(true); continue; }
        const w = waiters.shift(); if (w) w(ln);
      }
    });
    const dead = () => { if (ps === me) ps = null; onReady(false); for (const w of waiters.splice(0)) w('ERR helper_exit'); };
    me.on('exit', dead); me.on('error', dead);
    return ready;
  }
  let chain = Promise.resolve();
  function grabWin(w, q) {   // 한 번에 하나씩 (powershell 은 한 줄씩 답한다)
    const job = chain.then(async () => {
      clearTimeout(idleT); idleT = setTimeout(() => { if (ps) { try { ps.kill(); } catch (e) {} ps = null; } }, 90000);
      if (!(await helper()) || !ps) return { error: 'helper' };
      const ln = await new Promise(r => {
        const f = x => { clearTimeout(t); r(x); };
        const t = setTimeout(() => { const k = waiters.indexOf(f); if (k >= 0) waiters.splice(k, 1); r('ERR timeout'); }, 15000);
        waiters.push(f); ps.stdin.write(w + ' ' + q + '\n');
      });
      if (ln.startsWith('OK ')) { const [, sw, sh, b64] = ln.split(' '); return { w: +sw, h: +sh, img: 'data:image/jpeg;base64,' + b64 }; }
      const msg = ln.slice(4);
      return { error: /handle|핸들|invalid|올바르지|유효하지/i.test(msg) ? 'locked' : 'capture', detail: msg.slice(0, 200) };
    });
    chain = job.catch(() => {});
    return job;
  }
  function grabMac(w, q) {
    return new Promise(res => {
      const f = path.join(os.tmpdir(), 'pt-screen-' + process.pid + '.jpg');
      execFile('screencapture', ['-x', '-m', '-t', 'jpg', f], { timeout: 15000 }, err => {
        if (err) return res({ error: 'capture', detail: String(err.message).slice(0, 200) });
        execFile('sips', ['-Z', String(w), '-s', 'formatOptions', String(q), f], { timeout: 15000 }, () => {
          try { const b = fs.readFileSync(f); fs.unlinkSync(f); res({ img: 'data:image/jpeg;base64,' + b.toString('base64') }); } catch (e) { res({ error: 'capture' }); }
        });
      });
    });
  }
  const cache = new Map();      // 'w:q' → { at, r } — 여러 창이 동시에 봐도 1초 안이면 한 번만 찍는다
  app.get('/api/screen', async (req, res) => {
    if (!IS_WIN && !IS_MAC) return res.json({ error: 'unsupported' });
    const w = Math.max(160, Math.min(1920, parseInt(req.query.w, 10) || 400));
    const q = Math.max(30, Math.min(90, parseInt(req.query.q, 10) || (w > 800 ? 70 : 55)));
    const k = w + ':' + q, c = cache.get(k);
    if (c && Date.now() - c.at < 1000) return res.json(c.r);
    const r = await (IS_WIN ? grabWin(w, q) : grabMac(w, q));
    r.at = Date.now(); cache.set(k, { at: r.at, r });
    res.json(r);
  });
};
