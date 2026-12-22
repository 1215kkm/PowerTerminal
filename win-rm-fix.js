// 이 파일은 server.js 가 맨 먼저 불러온다 (require('./win-rm-fix')). 다른 모듈도 같은 fs 를 쓰므로 한 번에 모두 안전해진다.
const fs = require('fs');
const path = require('path');
/* 🛡 Windows 의 fs.rmSync 를 안전한 구현으로 바꿔 끼운다 — Node 24(v24.13.0 실측)의 rmSync·rmdirSync(recursive)는
   경로에 한글이 있으면(C:\Users\<한글이름>\… 등) 예외도 없이 프로세스를 즉사시킨다(종료 코드 127, try/catch 무력).
   예전에 server.js 몇 곳만 rmTree 로 피했는데, 나중에 만든 다른 PC 파일 받기(peers.js)가 rmSync 를 그대로 써서
   2026-12-22 파일을 받을 때마다 PT 가 통째로 꺼졌다. 곳곳을 피하는 대신 여기서 한 번에 막아, 앞으로 쓰는 코드도 안전하게.
   unlink·rmdir(비재귀)·readdir·lstat 은 같은 경로에서 정상(실측). 링크(정션)는 따라 들어가지 않고 링크만 지운다. */
if (process.platform === 'win32') {
  const rmdir0 = fs.rmdirSync.bind(fs);
  const rmSafe = (p, o) => {
    o = o || {};
    if (p instanceof URL) p = require('url').fileURLToPath(p);
    p = Buffer.isBuffer(p) ? p.toString() : String(p);
    let st; try { st = fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT' && o.force) return; throw e; }
    if (st.isDirectory()) {
      if (!o.recursive) { const e = new Error("EISDIR: is a directory, rm '" + p + "'"); e.code = 'ERR_FS_EISDIR'; throw e; }
      for (const n of fs.readdirSync(p)) rmSafe(path.join(p, n), { recursive: true, force: true });
      rmdir0(p);
    } else {
      try { fs.unlinkSync(p); }
      catch (e) {
        if (e.code === 'ENOENT' && o.force) return;
        if (st.isSymbolicLink() && (e.code === 'EPERM' || e.code === 'EISDIR')) return rmdir0(p);   // 폴더 정션
        if (e.code === 'EPERM') { try { fs.chmodSync(p, 0o666); } catch (e2) {} return fs.unlinkSync(p); }   // 읽기 전용 파일
        throw e;
      }
    }
  };
  fs.rmSync = rmSafe;
  fs.rmdirSync = (p, o) => (o && o.recursive) ? rmSafe(p, { recursive: true }) : rmdir0(p, o);
}
