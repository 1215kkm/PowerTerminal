'use strict';
/* 🛰 관제 지도 (2026-12-31 CEO) — 여러 장소 · 여러 PC 의 AI 세션이 한 프로젝트를 나눠 할 때, 일이 어디서 어디로 오가는지 한 화면에서 보고 조종한다.
   - 가운데 = 메인 PC (이 PC + ⭐ 로 고른 PC). 같은 공유기에 있는 PC 는 가까운 원, 다른 장소는 바깥 원에 장소 상자로 묶인다 → 메인에서 퍼져 나가는 모양.
   - 선 = 일이 오간 기록(서버 handoffs): 파랑 흐르는 점선 = 가는 중 · 노랑 빠른 점선 = 받은 쪽이 일하는 중 · 초록 = 답이 돌아옴 · 빨강 = 실패.
   - 버튼은 한 곳(아래 「고른 것」 판)에만 — PC 를 누르면 그 PC 의 끄기·켜기·AI, 세션을 누르면 요청 보내기·열기·AI.
   - 오른쪽 「들어온 요청」 목록을 누르면 그 선과 두 세션이 밝아지고 요청 글·답이 펼쳐진다.
   데이터: GET /api/map (장소·PC·기록) + GET /api/sessions (세션 상태, 다른 PC 세션은 "<PC>~<세션>"). 열려 있는 동안 2.5초마다. */
(() => {
  const KO = {
    title: '🛰 관제 지도', fit: '전체 보기', close: '닫기', inbox: '📥 들어온 요청', active: '진행 중', all: '전체',
    me: '나', voice: '음성', thisPc: '이 PC', place: '장소', placeMine: '이 PC 가 있는 곳', placeUnknown: '장소 모름',
    st: { queued: '앞 일 끝나면', sent: '가는 중', work: '일하는 중', done: '답 옴', fail: '실패', lost: '모름' },
    pick: 'PC 나 세션을 누르세요 — 여기에 할 수 있는 일이 모입니다. Ctrl(⌘)+누르기 = 세션 여러 개.',
    sendTo: '{n} 에게 요청', sendPh: '할 일을 적으세요 (Ctrl+Enter = 보내기)', send: '보내기', sent: '{n}개 세션에 보냈어요', open: '세션 열기',
    shutdown: '⏻ 끄기', restart: '🔄 다시 시작', sleep: '🌙 잠자기', wake: '⚡ 켜기', star: '⭐ 메인 PC', unstar: '⭐ 메인에서 빼기',
    placeName: '📍 장소 이름', placeQ: '이 장소 이름 (비우면 기본값)', newSess: '＋ 이 PC 에 세션',
    ai: '🤖 사용할 AI', aiScope1: '이 PC', aiScopeAll: '모든 PC', aiApply: '지금 세션에 적용', aiSaved: '{n} 의 기본 AI 를 저장했어요 — 새 세션에 씁니다',
    aiApplyQ: '{n} 의 AI 세션 {k}개를 {a} 로 바꿀까요?\n바꾸는 세션은 다시 시작됩니다(대화는 이어짐). 일하는 중인 세션은 건너뜁니다.',
    aiDone: '{k}개 바꿈', aiSkip: ' · 일하는 중이라 건너뜀 {b}개', aiNone: '바꿀 AI 세션이 없어요',
    off: '꺼짐', on: '켜짐', noPower: '그 PC 의 ⚙ 설정에서 이 PC 에 「끄기·다시 시작·잠자기·AI 로그아웃: 허용」을 켜야 해요', noMac: '켜기: 그 PC 가 켜져 있을 때 한 번 연결돼야 해요',
    pwQ: { shutdown: '{n} 을(를) 끌까요? 15초 뒤 꺼집니다.', restart: '{n} 을(를) 다시 시작할까요? 15초 뒤 다시 시작합니다.', sleep: '{n} 을(를) 잠자기로 둘까요?' },
    pwDone: '{n}: 요청했어요', pwFail: '하지 못했어요', wakeSent: '{n} 에 깨우기 신호를 보냈어요 ({v})', more: '+{k}개 더', sessions: '세션 {k}개',
    legend: '선 색', empty: '아직 오간 요청이 없어요. 세션을 누르고 아래에서 요청을 보내 보세요.', ans: '답', req: '요청', ago: '{t} 전',
    dragPlace: '끌어서 이 장소를 통째로 옮기기', dragPlaceT: '끌기 = 장소 통째로 옮기기 · 누르기 = 이름 바꾸기', dragPc: '끌기 = 이 PC 만 옮기기 · 누르기 = 고르기',
    grpSum: 'PC {n}대 · 켜짐 {on} · 꺼짐 {off}', grpSelf: '이 PC 는 빠짐', grpAll: '이 장소 PC 모두',
    grp: { shutdown: '⏻ 모두 끄기 ({n})', restart: '🔄 모두 다시 시작 ({n})', sleep: '🌙 모두 잠자기 ({n})' }, grpWake: '⚡ 꺼진 PC 모두 켜기 ({n})',
    grpCant: '끄기 허용이 안 된 PC 는 빠져요: {n} — 그 PC 의 ⚙ 설정 → 다른 PC 에서 허용', grpNoMac: '켜기 정보가 없어 못 켜는 PC: {n} — 한 번 켜진 상태로 PT 1.90.128 이상이어야 해요',
    grpQ: { shutdown: '「{p}」 PC {n}대를 모두 끌까요? 15초 뒤 꺼집니다.\n{names}', restart: '「{p}」 PC {n}대를 모두 다시 시작할까요? 15초 뒤 다시 시작합니다.\n{names}', sleep: '「{p}」 PC {n}대를 모두 잠자기로 둘까요?\n{names}' },
    grpVerb: { shutdown: '끄기', restart: '다시 시작', sleep: '잠자기', wake: '켜기 신호', cancel: '취소', logout: 'AI 로그아웃' },
    aiLogin: 'AI 로그인', aiOut: '🔒 모두 로그아웃됨', aiOld: '그 PC 의 PT 를 1.90.131 이상으로 올리면 보여요', logout: '🔒 AI 로그아웃',
    logoutQ: '{n} 의 AI(Claude·GPT·Gemini) 로그인을 모두 지울까요?\n지금 도는 AI 세션은 닫히고, 다시 쓰려면 그 PC 에서 다시 로그인해야 해요.',
    logoutQs: '「{n}」 PC {c}대의 AI(Claude·GPT·Gemini) 로그인을 모두 지울까요?\n{names}\n지금 도는 AI 세션은 닫히고, 다시 쓰려면 각 PC 에서 다시 로그인해야 해요.',
    logoutDone: 'AI 로그아웃: ✅ {ok}대 · ❌ {bad}대 · 닫은 세션 {s}개', grpAiSum: 'AI 로그인된 PC {n}대 / 로그아웃할 수 있는 PC {all}대', grpLogout: '🔒 모두 AI 로그아웃 ({n})', grpDone: '{a} 보냄: ✅ {ok}대 · ❌ {bad}대', grpCancel: '↩ 모두 취소 ({s}초 안)',
    tpl: '📐 배치 템플릿', tplT: '어느 PC 에 어떤 역할의 AI 를 띄울지 저장해 두고, 새 프로젝트에 한 번에 깔기',
    tplNone: '아직 저장한 템플릿이 없어요.\n① 지도에서 세션을 누르고 Ctrl(⌘)+누르기로 더 고른 뒤\n② 아래 [＋ 고른 세션으로 새 템플릿] 을 누르세요.',
    tplNew: '＋ 고른 세션으로 새 템플릿 ({n}개)', tplNewHint: '지도에서 세션을 누르고 Ctrl(⌘)+누르기로 여러 개 고르면 그 배치로 만들어요',
    tplDel: '지우기', tplRm: '빼기', tplBlank: '＋ 빈 템플릿', tplApply: '▶ 적용', tplEdit: '고치기', tplDelQ: '「{n}」 템플릿을 지울까요?', tplSum: 'PC {p}대 · AI {a}개',
    tplClose: '닫기', tplBackList: '‹ 목록으로', tplName: '템플릿 이름', tplNamePh: '예: 웹사이트 팀 (설계·개발·테스트)',
    tplRole: '역할 이름', tplPc: 'PC', tplAgent: 'AI', tplModel: '모델', tplPrompt: '켜지면 처음 보낼 지시 (비우면 안 보냄) — 예: 너는 테스트 담당. 요청받으면 시험하고 결과만 답해',
    tplAddRole: '＋ 역할 추가', tplSave: '저장', tplSaved: '템플릿을 저장했어요', tplPath: '저장된 폴더: ', tplNoRole: '역할이 하나도 없어요',
    tplModeProj: '📁 새 프로젝트 폴더', tplModeSame: '📌 저장된 폴더 그대로', tplProj: '프로젝트 폴더 (이 PC)', tplProjPh: '예: D:\\projects\\new-site',
    tplProjHint: '이 PC 는 이 폴더로 세션을 열고, 다른 PC 에는 이 폴더를 복사해 그 PC 의 PT-trees 에 tree 로 엽니다 (git 폴더여야 해요 — 다른 PC 로 tree 보내기와 같아요).',
    tplSameHint: '각 PC 에서 저장할 때의 폴더로 세션을 다시 엽니다 (같은 팀을 다시 켤 때).',
    tplGo: '▶ 적용 — PC {p}대에 AI {a}개 만들기', tplOff: '꺼진 PC: {n} — 지도에서 ⚡ 켜기 후 적용하세요', tplRunning: '적용하는 중…', tplDone: '끝: ✅ {ok}개 · ❌ {bad}개',
    tplStep: { wait: '차례 기다리는 중', make: '세션 만드는 중', makeP: '프로젝트 복사 · 세션 만드는 중', boot: 'AI 켜지는 중 (첫 지시 기다림)', send: '첫 지시 보내는 중', ok: '✅ 완료', okP: '✅ 완료 · 첫 지시 보냄' },
    tplErr: { no_pc: '연결된 PC 가 아니에요', offline: 'PC 가 꺼져 있어요 — 지도에서 ⚡ 켜기 후 다시', not_git: '프로젝트 폴더가 git 이 아니라 다른 PC 로 복사 못 해요 — 「저장된 폴더 그대로」로 하거나 그 폴더를 git 으로', no_folder: '폴더가 없어요', share: '그 PC 가 이 PC 에게 「전부」를 주지 않아 세션을 못 만들어요 — 그 PC 의 ⚙ 설정 → 다른 PC → 전부', not_ready: '세션은 만들었지만 3분 안에 AI 가 준비되지 않아 첫 지시는 못 보냈어요', send: '세션은 만들었지만 첫 지시 보내기 실패', create: '세션을 못 만들었어요', running: '이 템플릿은 이미 적용하는 중이에요' },
    loading: 'PC·세션 정보를 불러오는 중… (연결된 PC 가 많으면 몇 초 걸려요)', loadFail: '아직 못 불러왔어요 — 2.5초마다 다시 시도합니다',
    reset: '배치 처음대로', resetT: '끌어서 옮긴 자리를 모두 처음 자리로', resetQ: '끌어서 옮긴 장소·PC 자리를 모두 처음대로 돌릴까요?',
    busy: '일하는 중', idle: '쉬는 중', dead: '꺼짐', ask: '선택 기다림', btn: '관제 지도 — 여러 PC 의 AI 가 주고받는 일을 한눈에 보고 조종', btnTx: '관제',
  };
  const EN = {
    title: '🛰 Control map', fit: 'Fit', close: 'Close', inbox: '📥 Requests', active: 'Active', all: 'All',
    me: 'Me', voice: 'Voice', thisPc: 'This PC', place: 'Place', placeMine: 'Where this PC is', placeUnknown: 'Unknown place',
    st: { queued: 'queued', sent: 'on its way', work: 'working', done: 'answered', fail: 'failed', lost: 'unknown' },
    pick: 'Click a PC or a session — everything you can do with it appears here. Ctrl(⌘)+click = several sessions.',
    sendTo: 'Request to {n}', sendPh: 'Write the task (Ctrl+Enter = send)', send: 'Send', sent: 'Sent to {n} session(s)', open: 'Open session',
    shutdown: '⏻ Shut down', restart: '🔄 Restart', sleep: '🌙 Sleep', wake: '⚡ Turn on', star: '⭐ Main PC', unstar: '⭐ Not main',
    placeName: '📍 Place name', placeQ: 'Name of this place (empty = default)', newSess: '＋ Session on this PC',
    ai: '🤖 AI to use', aiScope1: 'This PC', aiScopeAll: 'All PCs', aiApply: 'Apply to sessions now', aiSaved: 'Saved the default AI for {n} — used for new sessions',
    aiApplyQ: 'Switch {k} AI session(s) on {n} to {a}?\nThey restart (the conversation continues). Busy sessions are skipped.',
    aiDone: '{k} switched', aiSkip: ' · {b} busy, skipped', aiNone: 'No AI sessions to switch',
    off: 'off', on: 'on', noPower: "Turn on 「Allow shutdown/restart/AI log out」 for this PC in that PC's ⚙ Settings", noMac: 'Turn on: it has to be connected once while it is on',
    pwQ: { shutdown: 'Shut down {n}? It turns off in 15 seconds.', restart: 'Restart {n}? It restarts in 15 seconds.', sleep: 'Put {n} to sleep?' },
    pwDone: '{n}: requested', pwFail: 'Could not do it', wakeSent: 'Sent the wake-up signal to {n} ({v})', more: '+{k} more', sessions: '{k} sessions',
    legend: 'Lines', empty: 'No requests yet. Click a session and send one below.', ans: 'Answer', req: 'Request', ago: '{t} ago',
    dragPlace: 'Drag to move this whole place', dragPlaceT: 'Drag = move the whole place · click = rename', dragPc: 'Drag = move just this PC · click = select',
    grpSum: '{n} PCs · {on} on · {off} off', grpSelf: 'this PC excluded', grpAll: 'All PCs here',
    grp: { shutdown: '⏻ Shut down all ({n})', restart: '🔄 Restart all ({n})', sleep: '🌙 Sleep all ({n})' }, grpWake: '⚡ Turn on all off PCs ({n})',
    grpCant: 'Left out (power not allowed): {n} — allow it on that PC: ⚙ Settings → Other PCs', grpNoMac: 'Cannot turn on (no wake info): {n} — needs PT 1.90.128+ while on once',
    grpQ: { shutdown: 'Shut down all {n} PCs in "{p}"? They turn off in 15 seconds.\n{names}', restart: 'Restart all {n} PCs in "{p}"? They restart in 15 seconds.\n{names}', sleep: 'Put all {n} PCs in "{p}" to sleep?\n{names}' },
    grpVerb: { shutdown: 'Shut down', restart: 'Restart', sleep: 'Sleep', wake: 'Wake signal', cancel: 'Cancel', logout: 'AI log out' },
    aiLogin: 'AI login', aiOut: '🔒 All logged out', aiOld: 'Update that PC to PT 1.90.131+ to see this', logout: '🔒 Log out AI',
    logoutQ: 'Remove every AI login (Claude · GPT · Gemini) on {n}?\nRunning AI sessions close; you will need to log in on that PC again.',
    logoutQs: 'Remove every AI login (Claude · GPT · Gemini) on all {c} PCs in "{n}"?\n{names}\nRunning AI sessions close; each PC needs a new login.',
    logoutDone: 'AI log out: ✅ {ok} · ❌ {bad} · {s} sessions closed', grpAiSum: '{n} PCs logged in / {all} PCs you may log out', grpLogout: '🔒 Log out AI on all ({n})', grpDone: '{a} sent: ✅ {ok} · ❌ {bad}', grpCancel: '↩ Cancel all ({s}s left)',
    tpl: '📐 Layouts', tplT: 'Save which PC runs which AI role, then set it all up for a new project in one go',
    tplNone: 'No layouts yet.\n① Click a session on the map, Ctrl(⌘)+click to pick more\n② Press [+ New layout from picked sessions] below.',
    tplNew: '+ New layout from picked sessions ({n})', tplNewHint: 'Click sessions on the map (Ctrl/⌘+click for more) to build a layout from them',
    tplDel: 'Delete', tplRm: 'Remove', tplBlank: '+ Empty layout', tplApply: '▶ Apply', tplEdit: 'Edit', tplDelQ: 'Delete layout "{n}"?', tplSum: '{p} PCs · {a} AIs',
    tplClose: 'Close', tplBackList: '‹ Back to list', tplName: 'Layout name', tplNamePh: 'e.g. Web team (design · build · test)',
    tplRole: 'Role name', tplPc: 'PC', tplAgent: 'AI', tplModel: 'Model', tplPrompt: 'First instruction once ready (empty = none), e.g. You are the tester. Test when asked and reply briefly',
    tplAddRole: '+ Add role', tplSave: 'Save', tplSaved: 'Layout saved', tplPath: 'Saved folder: ', tplNoRole: 'No roles yet',
    tplModeProj: '📁 New project folder', tplModeSame: '📌 Saved folders', tplProj: 'Project folder (this PC)', tplProjPh: 'e.g. D:\\projects\\new-site',
    tplProjHint: 'This PC opens sessions in this folder; other PCs get a copy as a tree in their PT-trees (must be a git folder — same as Send tree to another PC).',
    tplSameHint: 'Each PC reopens sessions in the folder saved with the layout (to restart the same team).',
    tplGo: '▶ Apply — create {a} AIs on {p} PCs', tplOff: 'Off: {n} — turn them on (⚡) on the map first', tplRunning: 'Applying…', tplDone: 'Done: ✅ {ok} · ❌ {bad}',
    tplStep: { wait: 'Waiting its turn', make: 'Creating session', makeP: 'Copying project · creating session', boot: 'AI starting (waiting to send first instruction)', send: 'Sending first instruction', ok: '✅ Done', okP: '✅ Done · first instruction sent' },
    tplErr: { no_pc: 'Not a linked PC', offline: 'PC is off — turn it on (⚡) on the map and retry', not_git: 'Project folder is not git, so it cannot be copied to other PCs — use "Saved folders" or make it a git folder', no_folder: 'Folder not found', share: 'That PC does not give this PC "All", so no session can be created — on that PC: ⚙ Settings → Other PCs → All', not_ready: 'Session created, but the AI was not ready within 3 minutes, so the first instruction was not sent', send: 'Session created, but sending the first instruction failed', create: 'Could not create the session', running: 'This layout is already being applied' },
    loading: 'Loading PCs and sessions… (a few seconds with many linked PCs)', loadFail: 'Not loaded yet — retrying every 2.5 seconds',
    reset: 'Reset layout', resetT: 'Put every moved place and PC back', resetQ: 'Put every place and PC you moved back where it started?',
    busy: 'working', idle: 'idle', dead: 'off', ask: 'waiting for a choice', btn: 'Control map — see and steer the work AIs pass between your PCs', btnTx: 'Control',
  };
  const L = () => ((typeof LANG !== 'undefined' && LANG === 'ko') ? KO : EN);
  const fmt = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => o[k] != null ? o[k] : '');
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NS = 'http://www.w3.org/2000/svg';
  const COLOR = { queued: '#60a5fa', sent: '#60a5fa', work: '#fbbf24', done: '#4ade80', fail: '#f87171', lost: '#6b7280' };
  const CARD_W = 230, HEAD_H = 50, ROW_H = 26, MAX_ROWS = 8;
  const SCR_W = CARD_W - 12, SCR_H = Math.round(SCR_W * 9 / 16);   // 🖥 카드 속 화면 미리보기 (16:9)

  let root = null, data = null, sessList = [], timer = null, view = { x: 0, y: 0, k: 1 }, fitted = false;
  let sel = { pc: null, sids: [] }, hi = null, inboxMode = 'active', openEv = null, aiScope = 'one', drag = null, layout = null;

  /* ── 화면 틀 ─────────────────────────────────────────────── */
  function css() {
    if (document.getElementById('cmapCss')) return;
    const st = document.createElement('style'); st.id = 'cmapCss';
    st.textContent = `
body.cmap-on #grid{visibility:hidden}   /* 관제가 덮는 동안 뒤 터미널 수십 개를 안 그린다 — 크기는 그대로라 터미널 줄 수 안 바뀜 (2027-01-02 「관제 열어 두니 점점 렉」: 브라우저 91% → 33%) */
#cmap{position:fixed;inset:0;z-index:900;background:#0b1020;color:#e5e7eb;display:grid;grid-template-columns:1fr 400px;grid-template-rows:48px 1fr auto;font-size:13px}
#cmap .cm-top{grid-column:1/3;display:flex;align-items:center;gap:10px;padding:0 12px;border-bottom:1px solid #1f2937;background:#111827}
#cmap .cm-top b{font-size:15px;white-space:nowrap}
#cmap .cm-top button .ic{margin-right:4px}
#cmap .cm-top button.on{background:#312e81;border-color:#6366f1}
#cmap .scr-bg{fill:#0b1220;stroke:#1f2937}
#cmap .scr-t{fill:#9ca3af;font-size:12px}
#cmap image.scr{cursor:zoom-in}
#cmapScrBig{position:absolute;inset:48px 0 0 0;z-index:20;background:rgba(3,7,18,.88);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;gap:10px}
#cmapScrBig .hd{display:flex;align-items:center;gap:10px;width:min(1280px,100%);font-size:15px}
#cmapScrBig .hd b{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cmapScrBig .hd span{color:#9ca3af;font-size:13px}
#cmapScrBig img{max-width:min(1280px,100%);max-height:calc(100% - 60px);border-radius:10px;border:1px solid #374151;background:#000;object-fit:contain}
#cmapScrBig .msg{color:#d1d5db;font-size:15px;padding:40px}
#cmapScrBig button{min-width:44px;min-height:40px}
#cmap .cm-leg{display:flex;gap:10px;align-items:center;color:#9ca3af;font-size:12px;flex-wrap:wrap}
#cmap .cm-leg i{display:inline-block;width:22px;height:0;border-top:3px dashed;vertical-align:middle;margin-right:4px}
#cmap .cm-sp{flex:1}
#cmap button{font-family:inherit;font-size:12px;padding:6px 11px;border-radius:8px;border:1px solid #374151;background:#1f2937;color:#f3f4f6;cursor:pointer;white-space:nowrap}
#cmap button:hover:not(:disabled){background:#374151;border-color:#6b7280}
#cmap button:active:not(:disabled){transform:scale(.96)}
#cmap button:disabled{opacity:.45;cursor:default}
#cmap button.pri{background:linear-gradient(90deg,#7c3aed,#db2777);border-color:transparent;font-weight:700}
#cmap button.warn{border-color:#b45309}
#cmap button.on{background:#166534;border-color:#4ade80;font-weight:700}
#cmap .cm-x{width:34px;height:34px;padding:0;font-size:18px;background:#374151;border:1px solid #6b7280;color:#fff}
#cmap .cm-stage{position:relative;overflow:hidden;cursor:grab;background:radial-gradient(circle at 50% 50%,#111a33 0,#0b1020 70%)}
#cmap .cm-stage.drag{cursor:grabbing}
#cmap .cm-stage{touch-action:none}   /* 폰: 손가락 끌기 · 두 손가락 확대를 브라우저가 가로채지 않게 (2027-01-02 CEO 「모바일에서 지도가 안 움직이고 확대도 안 돼」) */
#cmap .cm-zm{position:absolute;right:12px;bottom:12px;display:flex;flex-direction:column;gap:6px;z-index:3}
#cmap .cm-zm button{width:42px;height:42px;padding:0;font-size:20px;font-weight:700;border-radius:10px;background:#1f2937cc}
#cmapTpl .plq{width:100%;font-size:16px!important}
#cmapTpl .plg{font-size:13px;color:#cbd5e1;margin:6px 2px 0;display:flex;gap:8px;align-items:center}
#cmapTpl .plr{display:flex;gap:10px;align-items:center;border:1px solid #1f2937;border-radius:12px;padding:10px 12px;background:#0f172a;cursor:pointer;width:100%;text-align:left;font-size:14px;color:#f3f4f6}
#cmapTpl .plr:hover{border-color:#6366f1;background:#1e1b4b}
#cmapTpl .plr .dt{width:10px;height:10px;border-radius:50%;flex:0 0 10px}
#cmapTpl .plr .nm{flex:1;min-width:0}
#cmapTpl .plr .nm b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cmapTpl .plr .nm small{display:block;color:#9ca3af;font-size:12px;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cmapTpl .plr .bd{white-space:nowrap;font-size:13px}
#cmapTpl .plr.off{opacity:.55}
#cmapTpl .plr.sel{border-color:#a78bfa}
#cmapTpl .plf{display:flex;gap:6px;flex-wrap:wrap}
#cmap svg{width:100%;height:100%;display:block;user-select:none}
#cmap{grid-template-columns:1fr var(--cmsw,400px)}
#cmap .cm-side{grid-row:2/4;grid-column:2;border-left:1px solid #1f2937;background:#0f172a;display:flex;flex-direction:column;min-height:0;position:relative}
#cmap .cm-ibw,#cmap .cm-ask{zoom:var(--cmz,1.15);display:flex;flex-direction:column;min-height:0;flex:1}
#cmap .cm-ask[hidden],#cmap .cm-ibw[hidden]{display:none}
#cmap .cm-rs{position:absolute;left:-4px;top:0;bottom:0;width:8px;cursor:col-resize;z-index:2}
#cmap .cm-rs:hover,#cmap .cm-rs.on{background:rgba(167,139,250,.35)}
#cmap .cm-fs{font-size:12px;padding:3px 8px;font-weight:700}
#cmap .cm-ask .ah{display:flex;align-items:center;gap:6px;padding:10px 12px 6px}
#cmap .cm-ask .ah b{font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cmap .cm-ask .ar{display:flex;gap:6px;align-items:center;padding:0 12px 8px;font-size:12px;color:#9ca3af}
#cmap .cm-ask .ar select{flex:1;min-width:0;font-size:13px}
#cmap .cm-ask .al{flex:1;overflow:auto;padding:0 10px 8px;min-height:0}
#cmap .cm-ask .q{margin:10px 0 4px auto;max-width:92%;background:#312e81;border:1px solid #4338ca;border-radius:12px 12px 4px 12px;padding:8px 10px;white-space:pre-wrap;word-break:break-word;font-size:13px;width:fit-content}
#cmap .cm-ask .qm{display:flex;gap:6px;justify-content:flex-end;align-items:center;font-size:11px;color:#6b7280}
#cmap .cm-ask .qm button{font-size:11px;padding:2px 8px}
#cmap .cm-ask .a{margin:6px 0 4px;max-width:96%;background:#111827;border:1px solid #1f2937;border-radius:12px 12px 12px 4px;padding:8px 10px;white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:1.6;color:#e5e7eb}
#cmap .cm-ask .a.run{color:#fbbf24;border-style:dashed}
#cmap .cm-ask .a .cd{color:#6b7280;font-size:11px}
#cmap .cm-ask .ai{display:flex;gap:6px;padding:8px 10px 10px;border-top:1px solid #1f2937;align-items:flex-end}
#cmap .cm-ask .ai textarea{flex:1;min-height:52px;max-height:200px;resize:vertical;background:#0b1020;color:#f3f4f6;border:1px solid #374151;border-radius:8px;padding:8px;font-family:inherit;font-size:13px}
#cmap .cm-ask .ai button{padding:10px 14px;font-size:13px}
#cmap .cm-ask .nt{color:#9ca3af;padding:16px 4px;line-height:1.7;font-size:13px}
#cmap .cm-side h3{margin:0;padding:10px 12px 6px;font-size:14px;display:flex;align-items:center;gap:6px}
#cmap .cm-tabs{display:flex;gap:0;padding:0 12px 8px}
#cmap .cm-tabs button{border-radius:0;flex:1}
#cmap .cm-tabs button:first-child{border-radius:8px 0 0 8px}#cmap .cm-tabs button:last-child{border-radius:0 8px 8px 0}
#cmap .cm-list{overflow:auto;flex:1;padding:0 8px 10px}
#cmap .cm-ev{border:1px solid #1f2937;border-radius:10px;padding:8px 10px;margin:6px 0;cursor:pointer;background:#111827}
#cmap .cm-ev:hover{border-color:#4b5563}
#cmap .cm-ev.hi{border-color:#a78bfa;background:#1e1b4b}
#cmap .cm-ev .r1{display:flex;gap:6px;align-items:center;font-size:12px}
#cmap .cm-ev .r1 .who{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}
#cmap .cm-ev .chip{font-size:11px;font-weight:700;padding:1px 7px;border-radius:99px;color:#0b1020;flex:0 0 auto}
#cmap .cm-ev .tx{color:#cbd5e1;font-size:12px;margin-top:4px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-all}
#cmap .cm-ev.open .tx{display:block;-webkit-line-clamp:unset;white-space:pre-wrap}
#cmap .cm-ev .an{margin-top:6px;padding-top:6px;border-top:1px dashed #374151;color:#a7f3d0;font-size:12px;white-space:pre-wrap;word-break:break-all}
#cmap .cm-ev .tm{color:#6b7280;font-size:11px;flex:0 0 auto}
#cmap .cm-empty{color:#9ca3af;padding:20px 12px;line-height:1.7}
#cmap .cm-bar{grid-column:1;border-top:1px solid #1f2937;background:#111827;padding:10px 12px;display:flex;flex-direction:column;gap:8px;max-height:46vh;overflow:auto}
#cmap .cm-bar .hd{font-weight:700;font-size:14px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#cmap .cm-bar .hd small{color:#9ca3af;font-weight:400}
#cmap .cm-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
#cmap .cm-row .lb{color:#9ca3af;font-size:12px;min-width:84px}
#cmap .cm-bar textarea{flex:1;min-width:200px;min-height:44px;max-height:140px;resize:vertical;background:#0b1020;color:#f3f4f6;border:1px solid #374151;border-radius:8px;padding:8px;font-family:inherit;font-size:13px}
#cmap select{background:#0b1020;color:#f3f4f6;border:1px solid #374151;border-radius:8px;padding:6px 8px;font-family:inherit;font-size:12px}
#cmap .cm-hint{color:#9ca3af;font-size:12px}
#cmapTpl{position:absolute;inset:0;z-index:5;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px}
#cmapTpl .dl{background:#000;border:1px solid #374151;border-radius:16px;width:min(920px,100%);max-height:calc(100vh - 32px);display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.6)}
#cmapTpl .dh{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #1f2937}
#cmapTpl .dh b{font-size:16px;flex:1}
#cmapTpl .db{overflow:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px;min-height:0}
#cmapTpl .df{display:flex;gap:8px;align-items:center;justify-content:flex-end;padding:12px 14px;border-top:1px solid #1f2937;flex-wrap:wrap}
#cmapTpl .df .cm-hint{flex:1;min-width:200px}
#cmapTpl .df button{font-size:14px;padding:10px 16px}
#cmapTpl .tl{display:flex;gap:8px;align-items:center;border:1px solid #1f2937;border-radius:12px;padding:10px 12px;background:#0f172a}
#cmapTpl .tl .nm{flex:1;min-width:0}
#cmapTpl .tl .nm b{font-size:14px}
#cmapTpl .tl .nm small{display:block;color:#9ca3af;font-size:12px;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cmapTpl .tl button{font-size:13px;padding:8px 12px}
#cmapTpl input,#cmapTpl textarea{background:#0b1020;color:#f3f4f6;border:1px solid #374151;border-radius:8px;padding:8px;font-family:inherit;font-size:14px;box-sizing:border-box}
#cmapTpl .rl{border:1px solid #1f2937;border-radius:12px;padding:10px;background:#0f172a;display:grid;grid-template-columns:150px 1fr 150px 160px auto;gap:8px;align-items:center}
#cmapTpl .rl textarea{grid-column:1/6;min-height:60px;max-height:160px;resize:vertical;width:100%}
#cmapTpl .rl .fp{grid-column:1/6;color:#6b7280;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cmapTpl .rl select,#cmapTpl .rl input{width:100%;min-width:0}
#cmapTpl .jrow{display:flex;flex-wrap:wrap;gap:8px 18px;margin-top:8px}
#cmapTpl .jgrp{border:1px solid #1f2937;border-radius:12px;padding:8px 12px;margin-top:8px;background:#0f172a}
#cmapTpl .jgrp .jrow{margin-top:2px}
#cmapTpl .jck{display:inline-flex;align-items:center;gap:8px;font-size:14px;cursor:pointer;min-height:32px}
#cmapTpl .jck input{width:18px;height:18px}
#cmapTpl .jurl{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#cmapTpl .jurl small{flex:0 0 100%;color:#9ca3af;font-size:12px}
#cmapTpl .jurl code{flex:1;min-width:0;overflow-wrap:anywhere;background:#0b1020;border:1px solid #374151;border-radius:8px;padding:8px;font-size:13px;color:#f3f4f6}
#cmapTpl .jurl button{font-size:13px;padding:8px 12px}
#cmapTpl .tg{display:inline-flex}
#cmapTpl .tg button{border-radius:0;font-size:13px;padding:9px 14px}
#cmapTpl .tg button:first-child{border-radius:8px 0 0 8px}#cmapTpl .tg button:last-child{border-radius:0 8px 8px 0}
#cmapTpl .st{display:flex;gap:8px;align-items:center;border-bottom:1px solid #1f2937;padding:8px 2px;font-size:13px}
#cmapTpl .st .w{flex:0 0 170px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cmapTpl .st .r{flex:1;min-width:0;color:#cbd5e1}
#cmapTpl .st.ok .r{color:#4ade80}#cmapTpl .st.fail .r{color:#f87171}#cmapTpl .st.run .r{color:#fbbf24}
#cmapTpl .sum{color:#cbd5e1;font-size:13px;line-height:1.6}
@media (max-width:760px){#cmapTpl .rl{grid-template-columns:1fr 1fr auto}#cmapTpl .rl [data-rm]{grid-column:3;grid-row:1}#cmapTpl .rl [data-k=model]{grid-column:2/4}#cmapTpl .rl textarea,#cmapTpl .rl .fp{grid-column:1/4}#cmapTpl .tl .nm{flex-basis:100%}#cmapTpl .tl{flex-wrap:wrap}#cmapTpl .st .w{flex-basis:110px}}
#cmap .pc rect.card{fill:#111827;stroke:#374151;stroke-width:1.5}
#cmap .pc.hub rect.card{stroke:#a78bfa;stroke-width:2.5}
#cmap .pc.off rect.card{fill:#0f1422;stroke-dasharray:5 4}
#cmap .pc.sel rect.card{stroke:#f472b6;stroke-width:3}
#cmap .pc text{fill:#e5e7eb;font-size:13px}
#cmap .pc text.sub{fill:#9ca3af;font-size:11px}
#cmap .pc .row rect{fill:transparent}
#cmap .pc .row:hover rect{fill:#1f2937}
#cmap .pc .row.sel rect{fill:#3b0764}
#cmap .pc .row.hi rect{fill:#1e3a8a}
#cmap .pc .row text{font-size:12px}
#cmap .place{fill:rgba(124,58,237,.05);stroke:#4c1d95;stroke-dasharray:8 6;stroke-width:1.5;cursor:move}
#cmap .place:hover{stroke:#a78bfa;fill:rgba(124,58,237,.09)}
#cmap .place.sel{stroke:#f472b6;stroke-width:3;stroke-dasharray:none;fill:rgba(244,114,182,.06)}
#cmap .place-t{fill:#a78bfa;font-size:13px;font-weight:700;cursor:move}
#cmap .place-t:hover{fill:#ddd6fe;text-decoration:underline}
#cmap .spoke{stroke:#1f2a44;stroke-width:2}
#cmap .edge{fill:none;stroke-width:2.6}
#cmap .edge.run{stroke-dasharray:9 7;animation:cmflow 1.1s steps(6) infinite}   /* 흐름 선은 초당 6번만 움직인다 — 60번이면 큰 그림 전체를 계속 다시 칠해 렉 (2027-01-02) */
#cmap .edge.work{stroke-dasharray:5 5;animation:cmflow .55s steps(3) infinite}
#cmap .edge.old{opacity:.28}
#cmap .edge.hi{stroke-width:5;opacity:1}
#cmap .edge.dim{opacity:.1}
@keyframes cmflow{to{stroke-dashoffset:-32}}
body.cmap-on #grid *{animation-play-state:paused!important}
@keyframes cmblink{50%{opacity:.25}}
@media (max-width:760px){
  #cmap{grid-template-columns:1fr;grid-template-rows:48px minmax(38vh,1fr) auto auto}   /* 폰: PC 를 골라 아래 판 · 요청 칸이 열려도 지도가 38% 는 남게 (2027-01-02 — 전엔 지도가 36px 로 찌그러짐) */
  #cmap .cm-side{grid-row:4;grid-column:1;max-height:28vh;border-left:0;border-top:1px solid #1f2937}
  #cmap .cm-side.asking{max-height:28vh;height:28vh}
  #cmap .cm-rs{display:none}
  #cmap .cm-bar{grid-row:3;max-height:26vh;overflow:auto}
  #cmap .cm-leg{display:none}
  #cmap .cm-top button .tx{display:none}#cmap .cm-top button .ic{margin:0;font-size:15px}
  #cmap .cm-top{gap:4px;padding:0 8px}#cmap .cm-top button{padding:6px 7px;min-width:32px}#cmap #cmapReset,#cmap #cmapTplBtn{display:none}   /* 폰: 위 줄이 한 화면에 (배치 되돌리기 · 템플릿은 PC 에서) */
}`;
    document.head.appendChild(st);
  }
  function ensureBtn() {
    if (document.getElementById('cmapBtn')) return;
    // 2026-12-31 CEO 「관제 버튼은 우측 상단 루틴 버튼 자리에, 다른 아이콘으로 루틴 버튼 크기로」 — ＋ 세션 바로 왼쪽(루틴 · 자동 실행은 한 칸 왼쪽으로)
    const add = document.getElementById('btnAdd'); if (!add) return;
    const b = document.createElement('button'); b.id = 'cmapBtn'; b.type = 'button';
    b.innerHTML = '<svg width="16" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5v4M12 11.5 6.6 17M12 11.5l5.4 5.5"/></svg> <span class="cmapBtnTx">' + E(L().btnTx) + '</span>';
    b.title = L().btn; b.onclick = () => open();
    add.parentNode.insertBefore(b, add);
  }

  function open() {
    css();
    if (root) return;
    const t = L();
    root = document.createElement('div'); root.id = 'cmap';
    root.innerHTML = `<div class="cm-top"><b>${E(t.title)}</b>
        <span class="cm-leg"><span><i style="border-color:${COLOR.sent}"></i>${E(t.st.sent)}</span><span><i style="border-color:${COLOR.work}"></i>${E(t.st.work)}</span>
        <span><i style="border-color:${COLOR.done};border-top-style:solid"></i>${E(t.st.done)}</span><span><i style="border-color:${COLOR.fail};border-top-style:solid"></i>${E(t.st.fail)}</span></span>
        <span class="cm-sp"></span><button id="cmapUpdAll" hidden></button><button id="cmapIssBtn" hidden class="warn" title="${E(SCT().issT)}" aria-label="${E(SCT().iss)}"><span class="ic">⚠</span><span class="tx"></span></button><button id="cmapPlBtn" title="${E(PLT().btnT)}" aria-label="${E(PLT().btn)}"><span class="ic">📋</span><span class="tx">${E(PLT().btn)}</span></button><button id="cmapScrBtn" class="${scrShow ? 'on' : ''}" title="${E(SST().btnT)}" aria-label="${E(SST().btn)}" aria-pressed="${scrShow}"><span class="ic">🖥</span><span class="tx">${E(SST().btn)}</span></button><button id="cmapSchBtn" title="${E(SCT().btnT)}" aria-label="${E(SCT().btn)}"><span class="ic">⏰</span><span class="tx">${E(SCT().btn)}</span></button><button id="cmapLgBtn" title="${E(LGT().btnT)}" aria-label="${E(LGT().btn)}"><span class="ic">🔑</span><span class="tx">${E(LGT().btn)}</span></button><button id="cmapJoinBtn" title="${E(JT().btnT)}" aria-label="${E(JT().btn)}"><span class="ic">＋</span><span class="tx">${E(JT().btn)}</span></button><button id="cmapTplBtn" title="${E(t.tplT)}" aria-label="${E(t.tpl)}"><span class="ic">📐</span><span class="tx">${E(t.tpl.replace('📐 ', ''))}</span></button><button id="cmapReset" title="${E(t.resetT)}" aria-label="${E(t.reset)}"><span class="ic">↺</span><span class="tx">${E(t.reset)}</span></button><button id="cmapFit" aria-label="${E(t.fit)}"><span class="ic">⤢</span><span class="tx">${E(t.fit)}</span></button><button class="cm-x" id="cmapClose" title="${E(t.close)}">✕</button></div>
      <div class="cm-stage" id="cmapStage"><div id="cmapLoad" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#9ca3af;font-size:14px;pointer-events:none">${E(t.loading)}</div><svg id="cmapSvg"><defs></defs><g id="cmapVp"></g></svg><div class="cm-zm"><button data-zm="1" title="${E(PLT().zin)}" aria-label="${E(PLT().zin)}">＋</button><button data-zm="-1" title="${E(PLT().zout)}" aria-label="${E(PLT().zout)}">－</button></div></div>
      <div class="cm-side" id="cmapSide"><div class="cm-rs" id="cmapRs" title="${E(AT().rsT)}"></div>
        <div class="cm-ibw" id="cmapIb"><h3>${E(t.inbox)} <small id="cmapCnt" style="color:#9ca3af;font-weight:400"></small><span class="cm-sp"></span><button class="cm-fs" data-fs="-1" title="${E(AT().fsDn)}">A−</button><button class="cm-fs" data-fs="1" title="${E(AT().fsUp)}">A+</button></h3>
        <div class="cm-tabs"><button data-ib="active">${E(t.active)}</button><button data-ib="all">${E(t.all)}</button></div>
        <div class="cm-list" id="cmapList"></div></div>
        <div class="cm-ask" id="cmapAsk" hidden></div></div>
      <div class="cm-bar" id="cmapBar"></div>`;
    document.body.appendChild(root); document.body.classList.add('cmap-on');
    const defs = root.querySelector('defs');
    for (const [k, c] of Object.entries(COLOR)) {
      const m = document.createElementNS(NS, 'marker');
      m.setAttribute('id', 'cmA-' + k); m.setAttribute('viewBox', '0 0 10 10'); m.setAttribute('refX', '9'); m.setAttribute('refY', '5');
      m.setAttribute('markerWidth', '7'); m.setAttribute('markerHeight', '7'); m.setAttribute('orient', 'auto-start-reverse');
      m.innerHTML = `<path d="M0,0 L10,5 L0,10 z" fill="${c}"/>`; defs.appendChild(m);
    }
    root.querySelector('#cmapClose').onclick = close;
    root.querySelector('#cmapFit').onclick = () => { fitted = false; draw(); };
    root.querySelector('#cmapTplBtn').onclick = () => { jnClose(); lgClose(); scClose(); plClose(); tplOpen(); };
    root.querySelector('#cmapPlBtn').onclick = () => pl ? plClose() : plOpen();
    root.querySelectorAll('[data-zm]').forEach(b => { b.addEventListener('pointerdown', e => e.stopPropagation()); b.onclick = () => { const r = root.querySelector('#cmapStage').getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, b.dataset.zm > 0 ? 1.25 : 1 / 1.25); }; });
    root.querySelector('#cmapJoinBtn').onclick = () => jnOpen();
    root.querySelector('#cmapLgBtn').onclick = () => lgOpen(null);
    root.querySelector('#cmapSchBtn').onclick = () => scOpen('list');
    root.querySelector('#cmapScrBtn').onclick = e => {
      scrShow = !scrShow; try { localStorage.setItem('pt_cmapScr', scrShow ? '1' : '0'); } catch (x) {}
      e.currentTarget.classList.toggle('on', scrShow); e.currentTarget.setAttribute('aria-pressed', scrShow);
      drawSig = ''; draw(); if (scrShow) scrTick();
    };
    root.querySelector('#cmapIssBtn').onclick = () => scOpen('iss');
    root.querySelector('#cmapUpdAll').onclick = e => { if (e.currentTarget.dataset.w) return scOpen('list'); const l = layout ? layout.M.pcs.filter(p => p.online && behind(p) && !idleOf(p)) : []; if (l.length) ptUpdate(l, UT().everyone, e.currentTarget); };
    root.querySelector('#cmapReset').onclick = async () => {
      if (!confirm(L().resetQ)) return;
      const r = await api('POST', '/api/map/prefs', { pos: { reset: true } }); if (r && r.prefs) data.prefs = r.prefs;
      for (const k of Object.keys(localOff)) delete localOff[k];
      fitted = false; draw();
    };
    root.querySelectorAll('[data-ib]').forEach(b => b.onclick = () => { inboxMode = b.dataset.ib; paintInbox(); });
    sideInit();
    document.addEventListener('keydown', onKey);
    bindPanZoom();
    const sv = viewLoad(); if (sv) { view = sv; fitted = true; } else fitted = false;   // 보던 자리 · 크기 그대로 다시 열기 (2027-01-02 CEO)
    sel = { pc: null, sids: [] }; hi = null; openEv = null;
    paintBar();
    refresh();
    timer = setInterval(refresh, 2500);
    scrTimer = setInterval(scrTick, SCR_EVERY); setTimeout(scrTick, 1500);
  }
  function close() {
    clearInterval(timer); timer = null; clearInterval(scrTimer); scrTimer = null; scrBigClose(); plClose(); lgClose(); tplClose(); scClose(); askStop();
    document.removeEventListener('keydown', onKey);
    if (root) root.remove(); root = null; layout = null; document.body.classList.remove('cmap-on');
  }
  function onKey(e) {
    if (e.key !== 'Escape' || !root || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (scrBigOn) return scrBigClose();
    if (pl) return plClose();
    if (jn) return jnClose();
    if (lg) return lgClose();
    if (sc) return scBack();
    if (tpl) return tplBack();   // 📐 창이 열려 있으면 한 단계 뒤로 (맨 처음 창에서만 닫힘)
    close();
  }

  /* 2.5초마다 그림 전체를 새로 그리면 PC 가 많을 때 브라우저가 쉬지 못했다 (2027-01-02 「관제 열어 두니 점점 렉」)
     → 보이는 것이 바뀐 때만 다시 그린다. 끌기 · 고르기는 draw() 를 바로 부른다. 30초마다 한 번은 시간 글자(「다시 켜지는 중」 등) 때문에 그린다. */
  let drawSig = '';
  function drawIfChanged() {
    const sig = JSON.stringify([data, sessList.map(x => [x.id, x.title, x.alive, x.peerOnline, x.agent, x.model, !!x.ask, (x.quiet || 0) > 20 * 60000]).sort((p, q) => p[0] < q[0] ? -1 : 1),   // 서버는 PC 가 답한 순서로 준다 — 순서만 바뀐 건 변화 아님
      jobsData && [jobsData.sched.map(x => [x.id, x.on, x.time, x.keys]), (jobsData.idle || []).map(e => [e.k, e.st])], sel, hi && hi.id, Math.floor(Date.now() / 30000)]);
    if (sig === drawSig && root.querySelector('#cmapVp').childNodes.length) return paintDots();
    drawSig = sig; draw();
  }
  // 일하는 중 ↔ 쉬는 중은 자주 바뀐다 — 그림은 그대로 두고 점 색 · 말풍선만
  function paintDots() {
    const t = L(), by = new Map(sessList.map(x => [x.id, x]));
    if (layout) for (const p of layout.M.pcs) for (const x of p.sess) { const n = x.id && by.get(x.id); if (n) { x.busy = !!n.busy; x.ask = !!n.ask; } }   // 판 · 고르기 창이 보는 값도 새로
    root.querySelectorAll('#cmapVp circle[data-sid]').forEach(c => {
      const s = by.get(c.dataset.sid); if (!s) return;
      const alive = s.alive !== false && s.peerOnline !== false, col = !alive ? '#4b5563' : s.ask ? '#f472b6' : s.busy ? '#fbbf24' : '#22c55e';
      if (c.getAttribute('fill') !== col) c.setAttribute('fill', col);
      const tip = c.parentNode.querySelector('title[data-tip]');
      if (tip) { const st = s.ask ? t.ask : !alive ? t.dead : s.busy ? t.busy : t.idle; tip.textContent = tip.textContent.replace(/ — [^·]+ · /, ' — ' + st + ' · '); }
    });
  }
  async function refresh() {
    const [m, s] = await Promise.all([api('GET', '/api/map', null, 8000), api('GET', '/api/sessions', null, 8000)]);
    if (!root) return;
    if (m && m.me) data = m;
    if (Array.isArray(s)) sessList = s.filter(x => x && x.id && !x.autoClose && !x.routineRun);
    const ld = root.querySelector('#cmapLoad');
    if (!data) { if (ld && m && m.error) ld.textContent = L().loadFail; return; }
    if (ld) ld.remove();
    if (touchAt && Date.now() - touchAt < 3000) return;   // 손가락으로 움직이는 중 — 끝나고 그린다
    drawIfChanged(); paintInbox(); paintBar(true); paintJobs(); if (pl) plPaint();
    jobsLoad().then(ok => { if (ok && root) { drawIfChanged(); paintBar(true); paintJobs(); } });
    if (scrShow && layout && layout.M.pcs.some(p => scrOn(p) && !scrCache.has(p.key))) scrTick();   // 🖥 아직 그림 없는 카드(처음 · 새로 켜진 PC)는 바로 (나머지는 8초마다)
  }

  /* ── 📐 배치 템플릿 창 — 목록 › 고치기 / 적용 (✕·Esc 는 한 단계 뒤로) ─────────── */
  let tpl = null;   // { view: 'list'|'edit'|'apply', lays, cur, job, mode, proj }
  const AGS = [['claude', '🟣 Claude'], ['codex', '🟢 Codex (GPT)'], ['gemini', '🔵 Gemini'], ['shell', '⬛ Shell']];
  const mdOpts = (ag, md) => typeof modelOptionsFor === 'function' && ag !== 'shell' ? modelOptionsFor(ag, md || 'default') : `<option value="default">default</option>`;
  const allPcs = () => (layout && layout.M ? layout.M.pcs : []);
  const pcByM = m => allPcs().find(p => p.m === m);
  async function tplOpen(view) {
    const r = await api('GET', '/api/map/layouts');
    tpl = Object.assign(tpl || {}, { view: view || 'list', lays: (r && r.layouts) || [] });
    tplPaint();
  }
  /* ＋ PC 추가 — 설치 링크 (join.js). 학생 PC 에서 링크를 열어 설치 파일 하나만 실행하면 git·Node·PT·AI 설치,
     이 PC(와 고른 PC)에 자동 연결 · 전부 주기 · 끄기 허용 · PC 켜면 PT 자동 시작 */
  const JNS = {
    ko: { btn: 'PC 추가', btnT: '아직 PT 가 없는 PC 에 설치 링크로 설치 — git·Node·PT·AI 자동 설치, 이 PC 에 자동 연결', title: '＋ PC 추가 (설치 링크)',
      ai: '깔 AI', apps: '같이 깔 프로그램', appN: { crownyStudent: 'CrownyClass 학생앱' }, relay: '새 PC 를 어느 PC 에 더 이을까요? (선택)', relayHint: '새 PC 는 이 PC 에 늘 이어져요. 아래는 이미 연결된 PC 들 — 고르면 새 PC 가 그 PC 에도 이어져요(예: 학원 강사 PC). 그 PC 가 이 PC 에게 「전부」를 줬어야 돼요', relayNone: '(지금 켜진 연결 PC 가 없어요)', relayAll: '이 장소 모두',
      notListed: '같은 네트워크의 PT 없는 PC 는 여기에 안 나와요 — 이 링크로 설치하면 그때 지도에 생겨요.',
      power: '이은 PC 가 이 새 PC 를 끄기·다시 시작·잠자기·AI 로그아웃 하도록 허용', make: '링크 만들기', again: '새 링크',
      what: '설치되면 자동으로: 이 PC 와 연결 · 「그 PC 에게 줄 세션: 전부」 · 끄기 허용 · PC 켜면 PT 자동 시작. 링크는 30분 동안, 정한 대수만큼 쓸 수 있어요.',
      max: '이 링크로 설치할 PC 수', maxT: '학생 PC 11대면 11 — 다 쓰면 링크가 닫혀요', pcs: '설치 중인 PC', used: '{n} / {m}대',
      net: '인터넷 주소 (다른 곳에서도 열림)', lan: '같은 공유기 주소', copy: '복사', copied: '복사했어요', noTun: '외부 주소가 아직 없어요 — 같은 공유기 PC 에서만 열 수 있어요',
      how: '학생 PC 에서: ① 이 주소를 브라우저로 열기 ② 「설치 파일 받기」(위험 경고가 뜨면 「유지」) → 받은 파일 더블클릭 ③ 「추가 정보 → 실행」 · 관리자 확인 「예」 ④ 끝나면 AI 창에서 로그인',
      wait: '기다리는 중 — 학생 PC 에서 아직 안 열었어요', left: '{m}분 남음', close: '닫기', cancel: '링크 끝내기', endQ: '이 링크를 끝낼까요? (쓰는 중이던 설치도 연결은 안 돼요)',
      st: { made: '링크 만듦', opened: '링크 열림', download: '설치 파일 받음', start: '설치 시작', git: 'git 설치 중', node: 'Node.js 설치 중', pt: 'PT 받는 중', deps: '구성 요소 설치 (1~3분)',
        'ai:claude': 'Claude 설치 중', 'ai:codex': 'GPT(codex) 설치 중', 'ai:gemini': 'Gemini 설치 중', 'app:crownyStudent': 'CrownyClass 학생앱 설치 중', 'fail:app': '❌ 프로그램 설치 실패', launch: 'PT 켜는 중 — 외부 주소 기다림 (최대 1분 반)', pairing: '연결하는 중',
        paired: '연결됨 — 설정 거는 중', done: '✅ 끝 — 지도에 나타나요 (AI 로그인은 그 PC 에서)', 'fail:node': '❌ Node.js 를 못 깔았어요', 'fail:pt': '❌ PT 를 못 받았어요 (인터넷)', 'fail:pair': '❌ 연결 실패' },
      err: { share: '그 PC 가 이 PC 에게 「전부」를 줘야 대신 이어요', offline: '꺼져 있음', no_pc: '연결 목록에 없음', unreachable: '새 PC 에 못 닿음', send: '보내기 실패' },
      res: '연결 결과', ok: '이어짐', bad: '안 이어짐' },
    en: { btn: 'Add PC', btnT: 'Install PT on a PC that has none, with a setup link — git · Node · PT · AI install and it links to this PC', title: '＋ Add PC (setup link)',
      ai: 'AI to install', apps: 'Also install', appN: { crownyStudent: 'CrownyClass student app' }, relay: 'Also link the new PC to (optional)', relayHint: 'The new PC always links to this PC. These are PCs already linked — pick any to link the new PC to them too (e.g. the instructor PC). That PC must give this PC "All"', relayNone: '(no linked PC is on)', relayAll: 'All here',
      notListed: 'PCs without PT on the same network are not listed — they appear on the map once installed with this link.',
      power: 'Let linked PCs shut down / restart / sleep / log out AI on the new PC', make: 'Make link', again: 'New link',
      what: 'After setup, automatically: linked to this PC · "sessions to give: All" · power allowed · PT starts with the PC. The link works for 30 min, for as many PCs as you set.',
      max: 'PCs to install with this link', maxT: 'e.g. 11 for 11 student PCs — the link closes when used up', pcs: 'PCs being set up', used: '{n} / {m} PCs',
      net: 'Internet address (opens anywhere)', lan: 'Same router address', copy: 'Copy', copied: 'Copied', noTun: 'No internet address yet — only PCs on the same router can open it',
      how: 'On the new PC: ① open this address in a browser ② "Download setup file" ("Keep" if warned) → double-click it ③ "More info → Run anyway" · "Yes" for administrator ④ log in to the AI at the end',
      wait: 'Waiting — not opened on the new PC yet', left: '{m} min left', close: 'Close', cancel: 'End link', endQ: 'End this link? (a setup in progress will not link)',
      st: { made: 'Link made', opened: 'Link opened', download: 'Setup file downloaded', start: 'Setup started', git: 'Installing git', node: 'Installing Node.js', pt: 'Downloading PT', deps: 'Installing components (1–3 min)',
        'ai:claude': 'Installing Claude', 'ai:codex': 'Installing GPT (codex)', 'ai:gemini': 'Installing Gemini', 'app:crownyStudent': 'Installing CrownyClass student app', 'fail:app': '❌ App install failed', launch: 'Starting PT — waiting for its internet address (up to 1.5 min)', pairing: 'Linking',
        paired: 'Linked — applying settings', done: '✅ Done — it shows on the map (log in to the AI on that PC)', 'fail:node': '❌ Could not install Node.js', 'fail:pt': '❌ Could not download PT (internet)', 'fail:pair': '❌ Could not link' },
      err: { share: 'that PC must give this PC "All"', offline: 'off', no_pc: 'not linked', unreachable: 'cannot reach the new PC', send: 'send failed' },
      res: 'Link result', ok: 'linked', bad: 'not linked' },
  };
  const JT = () => (L() === KO ? JNS.ko : JNS.en);
  let jn = null;   // { ai:Set, relay:Set, power, r:{code,lan,tunnel,exp}, s:status, poll }
  /* 🔑 AI 로그인 시키기 — PC 마다 그 PC 가 직접 로그인 (server.js /api/ai-login/*). 메인 화면에서는 주소를 열고(허용), Claude 는 나온 코드를 붙여 넣는다.
     전체 = 위쪽 🔑 단추, 장소 = 장소 판, 한 대 = PC 판 — 셋 다 같은 창에서 미리 고른 PC 만 다르다. */
  const LGS = {
    ko: { btn: 'AI 로그인', btnT: '연결된 PC 들을 AI 에 로그인시키기 — 전체 · 장소 · 한 대씩', pcBtn: '🔑 AI 로그인', grpBtn: '🔑 모두 AI 로그인 ({n})', title: '🔑 AI 로그인 시키기',
      what: '고른 PC 마다 그 PC 가 직접 로그인을 시작해요. 아래에 생기는 [로그인 주소 열기] 를 눌러 이 브라우저에서 「허용」 → Claude 는 화면에 나온 코드를 복사해 그 줄 칸에 붙여 넣으세요. GPT 는 보이는 코드를 넣기만 하면 끝나요. 로그인 파일은 PC 마다 따로 생겨요(복사 아님).',
      kind: '어느 AI', claude: '🟣 Claude', gpt: '🟢 GPT (Codex)', pcs: 'PC', all: '모두', place: '이 장소 모두', cant: '「끄기·로그아웃 허용」 을 안 준 PC 는 못 해요: {n}', none: '고를 수 있는 PC 가 없어요', go: '로그인 시작 ({n}대)',
      st: { starting: '시작하는 중…', wait: '주소 열고 허용해 주세요', code_sent: '확인 중…', done: '✅ 로그인 됨', fail: '❌ 안 됨' },
      open: '🔗 로그인 주소 열기', paste: '나온 코드 붙여 넣기', send: '보내기', devCode: '넣을 코드', copy: '📋 복사', copied: '복사했어요', retry: '다시', cancel: '취소',
      err: { old: '그 PC 의 PT 를 업데이트해 주세요 (⬆)', no_url: '로그인 주소가 안 나왔어요', bad_code: '코드가 틀렸어요 — 다시 붙여 넣으세요', exit: '로그인이 끝나 버렸어요', timeout: '15분이 지나 만료됐어요', cancel: '취소함', spawn: '그 PC 에 AI 가 안 깔려 있어요', share: '그 PC 가 허용을 안 했어요', net: '연결이 안 돼요' },
      sum: '✅ {ok} · 진행 중 {w} · ❌ {bad}', close: '닫기', cancelAll: '남은 것 모두 취소', note: '그 PC 의 주인 계정이 아닌 내 계정으로 로그인돼요. 같은 계정을 여러 대에서 쓰면 사용량을 같이 써요.' },
    en: { btn: 'AI login', btnT: 'Log linked PCs into AI — all, by place, or one', pcBtn: '🔑 Log in AI', grpBtn: '🔑 Log in AI on all ({n})', title: '🔑 Log PCs into AI',
      what: 'Each chosen PC starts its own login. Click [Open login page] below, allow it in this browser, then for Claude copy the code it shows and paste it into that row. For GPT just enter the code shown. Each PC gets its own login (nothing is copied).',
      kind: 'Which AI', claude: '🟣 Claude', gpt: '🟢 GPT (Codex)', pcs: 'PCs', all: 'All', place: 'Whole place', cant: 'PCs that have not allowed "shutdown & logout" are left out: {n}', none: 'No PC to choose', go: 'Start login ({n})',
      st: { starting: 'Starting…', wait: 'Open the page and allow', code_sent: 'Checking…', done: '✅ Logged in', fail: '❌ Failed' },
      open: '🔗 Open login page', paste: 'Paste the code', send: 'Send', devCode: 'Code to enter', copy: '📋 Copy', copied: 'Copied', retry: 'Retry', cancel: 'Cancel',
      err: { old: 'Update PT on that PC (⬆)', no_url: 'No login page came up', bad_code: 'Wrong code — paste it again', exit: 'The login ended', timeout: 'Expired after 15 min', cancel: 'Cancelled', spawn: 'That AI is not installed there', share: 'That PC has not allowed it', net: 'Cannot reach it' },
      sum: '✅ {ok} · in progress {w} · ❌ {bad}', close: 'Close', cancelAll: 'Cancel the rest', note: 'They log into your account. Using one account on many PCs shares its usage.' },
  };
  const LGT = () => (L() === KO ? LGS.ko : LGS.en);
  let lg = null;
  const lgUrl = (pc, u) => (pc.self ? '' : '/peer/' + pc.id) + u;
  function lgOpen(keys) {
    plClose();
    tplClose(); jnClose(); scClose();
    const cand = allPcs().filter(p => p.online && (p.self || p.canPower));
    lg = { kind: 'claude', sel: new Set(keys ? keys.filter(k => cand.some(p => p.key === k)) : cand.map(p => p.key)), rows: null };
    lgPaint();
  }
  function lgClose() { if (lg && lg.poll) clearInterval(lg.poll); lg = null; const d = root && root.querySelector('#cmapTpl'); if (d && d.dataset.lg) d.remove(); }
  function lgShell(body, foot) {
    let d = root.querySelector('#cmapTpl');
    if (d && !d.dataset.lg) d.remove(), d = null;
    if (!d) { d = document.createElement('div'); d.id = 'cmapTpl'; d.dataset.lg = '1'; root.appendChild(d); d.addEventListener('click', e => { if (e.target === d) lgClose(); }); }
    const keep = {}; d.querySelectorAll('input[data-lgc]').forEach(i => { keep[i.dataset.lgc] = i.value; });
    const sc = d.querySelector('.db') ? d.querySelector('.db').scrollTop : 0;
    d.innerHTML = `<div class="dl" style="width:min(720px,100%)"><div class="dh"><b>${E(LGT().title)}</b><button class="cm-x" id="cmapLgX" title="${E(LGT().close)}">✕</button></div>
      <div class="db">${body}</div><div class="df">${foot}</div></div>`;
    d.querySelectorAll('input[data-lgc]').forEach(i => { if (keep[i.dataset.lgc] != null) i.value = keep[i.dataset.lgc]; });
    d.querySelector('.db').scrollTop = sc;
    d.querySelector('#cmapLgX').onclick = lgClose;
    return d;
  }
  function lgPaint() {
    if (!lg || !root) return;
    const t = LGT();
    if (lg.rows) return lgPaintRows();
    const online = allPcs().filter(p => p.online), cand = online.filter(p => p.self || p.canPower), cant = online.filter(p => !p.self && !p.canPower);
    const gm = new Map(); for (const p of cand) { const n = (p.place && p.place.name) || '?'; if (!gm.has(n)) gm.set(n, []); gm.get(n).push(p); }
    const ck = (on, attr, label) => `<label class="jck"><input type="checkbox" ${attr}${on ? ' checked' : ''}> ${E(label)}</label>`;
    const body = `<div class="cm-hint" style="font-size:13px;line-height:1.6">${E(t.what)}</div>
      <div class="cm-row"><span class="lb">${E(t.kind)}</span>${['claude', 'gpt'].map(k => `<label class="jck"><input type="radio" name="lgk" value="${k}"${lg.kind === k ? ' checked' : ''}> ${E(t[k])}</label>`).join('')}</div>
      <div class="cm-row"><span class="lb">${E(t.pcs)}</span>${cand.length ? ck(cand.every(p => lg.sel.has(p.key)), 'data-lga="1"', t.all) : `<span class="cm-hint">${E(t.none)}</span>`}</div>
      ${[...gm.entries()].map(([n, l]) => `<div class="jgrp"><div class="cm-row">${ck(l.every(p => lg.sel.has(p.key)), `data-lgg="${E(n)}"`, '📍 ' + n + ' — ' + t.place)}</div>
        <div class="cm-row" style="padding-left:18px;gap:6px 14px">${l.map(p => { const r = aiAcc(p, lg.kind); return `<label class="jck" style="align-items:flex-start"><input type="checkbox" data-lgp="${E(p.key)}"${lg.sel.has(p.key) ? ' checked' : ''} style="margin-top:2px"> <span>${E(p.name + (p.self ? ' ★' : ''))}<small style="display:block;font-size:12px;color:${r.col}">${E(r.tx)}</small></span></label>`; }).join('')}</div></div>`).join('')}
      ${cant.length ? `<div class="cm-hint">${E(fmt(t.cant, { n: cant.map(p => p.name).join(', ') }))}</div>` : ''}
      <div class="cm-hint">${E(t.note)}</div>`;
    const d = lgShell(body, `<button id="cmapLgC">${E(t.close)}</button><button class="pri" id="cmapLgGo"${lg.sel.size ? '' : ' disabled'}>${E(fmt(t.go, { n: lg.sel.size }))}</button>`);
    d.querySelectorAll('input[name=lgk]').forEach(i => i.onchange = () => { lg.kind = i.value; lgPaint(); });   // 고른 AI 의 계정 상태로 다시
    const a = d.querySelector('[data-lga]'); if (a) a.onchange = () => { cand.forEach(p => a.checked ? lg.sel.add(p.key) : lg.sel.delete(p.key)); lgPaint(); };
    d.querySelectorAll('[data-lgg]').forEach(i => i.onchange = () => { (gm.get(i.dataset.lgg) || []).forEach(p => i.checked ? lg.sel.add(p.key) : lg.sel.delete(p.key)); lgPaint(); });
    d.querySelectorAll('[data-lgp]').forEach(i => i.onchange = () => { i.checked ? lg.sel.add(i.dataset.lgp) : lg.sel.delete(i.dataset.lgp); lgPaint(); });
    d.querySelector('#cmapLgC').onclick = lgClose;
    d.querySelector('#cmapLgGo').onclick = () => lgStart(cand.filter(p => lg.sel.has(p.key)));
  }
  async function lgStart(list) {
    lg.rows = list.map(pc => ({ pc, kind: lg.kind, st: 'starting', url: '', code: '', err: '' }));
    lgPaint();
    await Promise.all(lg.rows.map(r => lgStartOne(r)));
    if (lg && !lg.poll) lg.poll = setInterval(lgPoll, 2500);
  }
  async function lgStartOne(r) {
    Object.assign(r, { st: 'starting', err: '', url: '', code: '' }); if (lg) lgPaint();
    const x = await api('POST', lgUrl(r.pc, '/api/ai-login/start'), { kind: r.kind }, 30000).catch(() => null);
    if (!x || !x.job) { r.st = 'fail'; r.err = x && x.error === 'forbidden' ? 'share' : x ? 'old' : 'net'; }
    else Object.assign(r, x.job, { err: x.job.err || (x.job.url ? '' : 'no_url') }), (!x.job.url && r.st !== 'done') && (r.st = 'fail');
    if (lg) lgPaint();
  }
  async function lgPoll() {
    if (!lg || !lg.rows) return;
    const live = lg.rows.filter(r => r.st === 'wait' || r.st === 'code_sent' || r.st === 'starting');
    if (!live.length) return;
    await Promise.all(live.map(async r => {
      const x = await api('GET', lgUrl(r.pc, '/api/ai-login/job?kind=' + r.kind), null, 8000).catch(() => null);
      if (x && x.job) { const before = r.st; Object.assign(r, { st: x.job.st, url: x.job.url || r.url, code: x.job.code || r.code, err: x.job.err, tail: x.job.tail }); if (before !== r.st && r.st === 'done') barSig = ''; }
    }));
    if (lg) lgPaint();
    if (lg && !lg.rows.some(r => r.st === 'wait' || r.st === 'code_sent' || r.st === 'starting')) { clearInterval(lg.poll); lg.poll = null; setTimeout(refresh, 500); }
  }
  function lgPaintRows() {
    const t = LGT(), rs = lg.rows;
    // 2.5초마다 다시 그리면 붙여 넣던 칸의 포커스가 날아간다 → 바뀐 게 있을 때만
    const sig = JSON.stringify(rs.map(r => [r.st, r.err, r.url, r.code, r.st === 'fail' ? r.tail : '']));
    if (sig === lg.sig && root.querySelector('#cmapTpl[data-lg]')) return; lg.sig = sig;
    const ok = rs.filter(r => r.st === 'done').length, bad = rs.filter(r => r.st === 'fail').length;
    const body = `<div class="cm-hint" style="font-size:13px;line-height:1.6">${E(t.what)}</div>` + rs.map((r, i) => {
      const live = r.st === 'wait' || r.st === 'code_sent';
      const col = r.st === 'done' ? '#4ade80' : r.st === 'fail' ? '#f87171' : '#fbbf24';
      let act = '';
      if (live && r.url) act += `<a class="lgopen" href="${E(r.url)}" target="_blank" rel="noopener"><button class="pri" tabindex="-1">${E(t.open)}</button></a>`;
      if (live && r.kind === 'claude') act += `<input data-lgc="${i}" placeholder="${E(t.paste)}" style="flex:1;min-width:160px"><button data-lgs="${i}">${E(t.send)}</button>`;
      if (live && r.kind === 'gpt' && r.code) act += `<span class="cm-hint">${E(t.devCode)}</span><b style="font-size:18px;letter-spacing:2px">${E(r.code)}</b><button data-lgy="${i}">${E(t.copy)}</button>`;
      if (r.st === 'fail') act += `<button data-lgr="${i}">${E(t.retry)}</button>`;
      if (live) act += `<button data-lgx="${i}">${E(t.cancel)}</button>`;
      return `<div class="jgrp"><div class="cm-row"><b style="min-width:110px">${E(r.pc.name)}${r.pc.self ? ' ★' : ''}</b><span class="cm-hint">${E(t[r.kind])}</span>
        <span style="color:${col};font-size:13px">${E(t.st[r.st] || r.st)}${r.err && t.err[r.err] ? ' — ' + E(t.err[r.err]) : ''}</span></div>
        ${act ? `<div class="cm-row" style="flex-wrap:wrap">${act}</div>` : ''}${r.st === 'fail' && r.tail ? `<div class="cm-hint" style="white-space:pre-wrap;font-size:11px">${E(r.tail)}</div>` : ''}</div>`;
    }).join('');
    const live = rs.some(r => r.st === 'wait' || r.st === 'code_sent' || r.st === 'starting');
    const d = lgShell(body, `<span class="cm-hint">${E(fmt(t.sum, { ok, w: rs.length - ok - bad, bad }))}</span>${live ? `<button class="warn" id="cmapLgXa">${E(t.cancelAll)}</button>` : ''}<button id="cmapLgC">${E(t.close)}</button>`);
    d.querySelector('#cmapLgC').onclick = lgClose;
    const xa = d.querySelector('#cmapLgXa'); if (xa) xa.onclick = async () => { await Promise.all(rs.filter(r => r.st === 'wait' || r.st === 'code_sent').map(r => api('POST', lgUrl(r.pc, '/api/ai-login/cancel'), { kind: r.kind }).catch(() => null))); setTimeout(lgPoll, 800); };
    const send = async i => { const r = rs[i], inp = d.querySelector(`input[data-lgc="${i}"]`), v = inp && inp.value.trim(); if (!v) return; r.st = 'code_sent'; r.err = ''; inp.value = ''; lgPaint();
      const x = await api('POST', lgUrl(r.pc, '/api/ai-login/code'), { kind: r.kind, code: v }, 15000).catch(() => null); if (!x || !x.ok) { r.st = 'fail'; r.err = (x && x.error === 'no_job') ? 'exit' : 'net'; } lgPaint(); };
    d.querySelectorAll('[data-lgs]').forEach(b => b.onclick = () => send(+b.dataset.lgs));
    d.querySelectorAll('input[data-lgc]').forEach(inp => inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); send(+inp.dataset.lgc); } });
    d.querySelectorAll('[data-lgy]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(rs[+b.dataset.lgy].code); flashToast(t.copied); } catch (e) {} });
    d.querySelectorAll('[data-lgr]').forEach(b => b.onclick = async () => { await lgStartOne(rs[+b.dataset.lgr]); if (lg && !lg.poll) lg.poll = setInterval(lgPoll, 2500); });
    d.querySelectorAll('[data-lgx]').forEach(b => b.onclick = async () => { const r = rs[+b.dataset.lgx]; await api('POST', lgUrl(r.pc, '/api/ai-login/cancel'), { kind: r.kind }).catch(() => null); setTimeout(lgPoll, 800); });
  }
  function jnClose() { if (jn && jn.poll) clearInterval(jn.poll); jn = null; const d = root && root.querySelector('#cmapTpl'); if (d && d.dataset.jn) d.remove(); }
  function jnOpen() {
    lgClose(); tplClose(); scClose(); plClose();
    jn = { ai: new Set(['claude']), apps: new Set(['crownyStudent']), relay: new Set(), power: true };
    jnPaint();
  }
  function jnShell(body, foot) {
    let d = root.querySelector('#cmapTpl');
    if (!d) { d = document.createElement('div'); d.id = 'cmapTpl'; d.dataset.jn = '1'; root.appendChild(d); d.addEventListener('click', e => { if (e.target === d) jnClose(); }); }
    d.innerHTML = `<div class="dl" style="width:min(680px,100%)"><div class="dh"><b>${E(JT().title)}</b><button class="cm-x" id="cmapJnX" title="${E(JT().close)}">✕</button></div>
      <div class="db">${body}</div><div class="df">${foot}</div></div>`;
    d.querySelector('#cmapJnX').onclick = jnClose;
    return d;
  }
  function jnPaint() {
    if (!jn || !root) return;
    const t = JT();
    if (jn.r) return jnPaintLink();
    const others = allPcs().filter(p => !p.self && p.online && p.id);
    const gm = new Map(); for (const p of others) { const n = (p.place && p.place.name) || '?'; if (!gm.has(n)) gm.set(n, []); gm.get(n).push(p); }
    const groups = [...gm.entries()];
    const ck = (on, attr, label) => `<label class="jck"><input type="checkbox" ${attr}${on ? ' checked' : ''}> ${E(label)}</label>`;
    const body = `<div class="cm-hint" style="font-size:13px;line-height:1.6">${E(t.what)}</div>
      <div><b>${E(t.ai)}</b><div class="jrow">${[['claude', 'Claude'], ['codex', 'GPT (codex)'], ['gemini', 'Gemini']].map(([k, n]) => ck(jn.ai.has(k), `data-ai="${k}"`, n)).join('')}</div></div>
      <div><b>${E(t.apps)}</b><div class="jrow">${Object.entries(t.appN).map(([k, n]) => ck(jn.apps.has(k), `data-app="${k}"`, n)).join('')}</div></div>
      <div><b>${E(t.relay)}</b><div class="cm-hint" style="font-size:12px;line-height:1.5;margin-top:4px">${E(t.relayHint)}</div>${others.length ? groups.map(([pn, ps]) => `<div class="jgrp"><label class="jck jgh"><input type="checkbox" data-rlg="${E(pn)}"${ps.every(p => jn.relay.has(p.id)) ? ' checked' : ''}> <b>📍 ${E(pn)}</b> <small class="cm-hint">${E(t.relayAll)}</small></label><div class="jrow">${ps.map(p => ck(jn.relay.has(p.id), `data-rl="${E(p.id)}"`, p.name)).join('')}</div></div>`).join('') : `<div class="jrow"><span class="cm-hint">${E(t.relayNone)}</span></div>`}
        <div class="cm-hint" style="font-size:12px;margin-top:6px">${E(t.notListed)}</div></div>
      <div>${ck(jn.power, 'id="cmapJnPw"', t.power)}</div>
      <label class="jck"><b>${E(t.max)}</b> <input id="cmapJnMax" type="number" min="1" max="60" value="${jn.max || 1}" style="width:80px"> <small class="cm-hint">${E(t.maxT)}</small></label>`;
    const d = jnShell(body, `<button id="cmapJnC">${E(t.close)}</button><button class="pri" id="cmapJnMk">${E(t.make)}</button>`);
    d.querySelectorAll('[data-ai]').forEach(b => b.onchange = () => { b.checked ? jn.ai.add(b.dataset.ai) : jn.ai.delete(b.dataset.ai); });
    d.querySelectorAll('[data-app]').forEach(b => b.onchange = () => { b.checked ? jn.apps.add(b.dataset.app) : jn.apps.delete(b.dataset.app); });
    d.querySelectorAll('[data-rl]').forEach(b => b.onchange = () => { b.checked ? jn.relay.add(b.dataset.rl) : jn.relay.delete(b.dataset.rl); jnPaint(); });
    d.querySelectorAll('[data-rlg]').forEach(b => b.onchange = () => { const ps = gm.get(b.dataset.rlg) || []; ps.forEach(p => b.checked ? jn.relay.add(p.id) : jn.relay.delete(p.id)); jnPaint(); });
    d.querySelector('#cmapJnPw').onchange = e => { jn.power = e.target.checked; };
    d.querySelector('#cmapJnMax').oninput = e => { jn.max = Math.min(60, Math.max(1, parseInt(e.target.value, 10) || 1)); };
    d.querySelector('#cmapJnC').onclick = jnClose;
    d.querySelector('#cmapJnMk').onclick = async e => {
      e.target.disabled = true;
      const r = await api('POST', '/api/join/create', { ai: [...jn.ai], apps: [...jn.apps], relay: [...jn.relay], power: jn.power, max: jn.max || 1 });
      if (!r || !r.ok) { e.target.disabled = false; return flashToast('❌ ' + ((r && r.error) || 'error')); }
      jn.r = r; jn.s = null; jnPaint();
      jn.poll = setInterval(async () => { if (!jn || !jn.r) return; const s = await api('GET', '/api/join/status/' + jn.r.code, null, 5000); if (jn && s && !s.error) { jn.s = s; jnPaintLink(); } }, 2000);
    };
  }
  function jnPaintLink() {
    const t = JT(), r = jn.r, s = jn.s || { steps: [], st: 'made', exp: r.exp, max: r.max, claims: [] };
    const viaNet = !/^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);   // 원격(집 PC 를 밖에서 연 상태)이면 인터넷 주소가 먼저
    const urls = [];
    const lan0 = (r.lan || [])[0];   // 서버가 192.168 → 10 → 172 순으로 준다 (172 는 가상 랜카드일 때가 많다)
    if (viaNet) { if (r.tunnel) urls.push([t.net, r.tunnel]); if (lan0) urls.push([t.lan, lan0]); }
    else { if (lan0) urls.push([t.lan, lan0]); if (r.tunnel) urls.push([t.net, r.tunnel]); }
    const first = urls[0] ? urls[0][1] : '';
    const row = ([k, u], i) => `<div class="jurl"><small>${E(k)}</small><code>${E(u)}</code><button data-cp="${i}">${E(t.copy)}</button></div>`;
    const m = Math.max(0, Math.round((s.exp - Date.now()) / 60e3));
    const tm = at => new Date(at).toLocaleTimeString().replace(/:\d\d(?=\D*$)/, '');
    const pcs = Object.entries(s.pcs || {}).sort((a, b) => a[0].localeCompare(b[0]));
    const steps = pcs.map(([n, x]) => `<div class="st"><span class="w">${E(n)}</span><span style="flex:1">${E(t.st[x.st] || x.st)}${(x.results || []).length ? ' — ' + x.results.map(q => (q.ok ? '✅ ' : '❌ ') + E(q.pc) + (q.err ? ' (' + E(t.err[q.err] || q.err) + ')' : '')).join(' · ') : ''}</span><small class="cm-hint">${tm(x.at)}</small></div>`).join('');
    const res = '';
    const body = `${r.tunnel ? '' : `<div class="cm-hint" style="color:#fbbf24">${E(t.noTun)}</div>`}
      <div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap"><canvas id="cmapJnQr" width="160" height="160" style="border-radius:10px;flex:0 0 auto"></canvas>
        <div style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:8px">${urls.map(row).join('')}<div class="cm-hint" style="font-size:13px;line-height:1.6">${E(t.how)}</div></div></div>
      <div><b>${E(t.pcs)}</b> <small class="cm-hint">${pcs.length ? '' : E(t.wait) + ' · '}${E(fmt(t.used, { n: (s.claims || []).length, m: s.max || 1 }))} · ${E(fmt(t.left, { m }))}</small>${steps}</div>${res}`;
    const d = jnShell(body, `<button id="cmapJnEnd">${E(t.cancel)}</button><button id="cmapJnNew">${E(t.again)}</button><button class="pri" id="cmapJnC">${E(t.close)}</button>`);
    const cv = d.querySelector('#cmapJnQr'); if (first && typeof drawQR === 'function') { try { drawQR(cv, first); } catch (e) { cv.remove(); } } else cv.remove();
    d.querySelectorAll('[data-cp]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(urls[+b.dataset.cp][1]); flashToast(t.copied); } catch (e) {} });
    d.querySelector('#cmapJnC').onclick = jnClose;
    d.querySelector('#cmapJnNew').onclick = () => { if (jn.poll) clearInterval(jn.poll); jn.poll = null; jn.r = null; jnPaint(); };
    d.querySelector('#cmapJnEnd').onclick = async () => { if (!confirm(t.endQ)) return; await api('POST', '/api/join/cancel/' + r.code); jnClose(); };
  }
  function tplClose() { if (tpl && tpl.poll) clearInterval(tpl.poll); tpl = null; const d = root && root.querySelector('#cmapTpl'); if (d) d.remove(); }
  function tplBack() {
    if (!tpl) return;
    if (tpl.view === 'list') return tplClose();
    if (tpl.poll) { clearInterval(tpl.poll); tpl.poll = null; }
    tpl.view = 'list'; tpl.job = null; tplOpen('list');
  }
  function tplShell(title, body, foot) {
    let d = root.querySelector('#cmapTpl');
    if (!d) { d = document.createElement('div'); d.id = 'cmapTpl'; root.appendChild(d); d.addEventListener('click', e => { if (e.target === d) tplBack(); }); }
    d.innerHTML = `<div class="dl"><div class="dh"><b>${title}</b><button class="cm-x" id="cmapTplX" title="${E(L().close)}">✕</button></div>
      <div class="db">${body}</div><div class="df">${foot}</div></div>`;
    d.querySelector('#cmapTplX').onclick = tplBack;
    return d;
  }
  function tplPaint() {
    if (!tpl || !root) return;
    const t = L();
    if (tpl.view === 'edit') return tplPaintEdit();
    if (tpl.view === 'apply') return tplPaintApply();
    const nSel = sel.sids.length;
    const body = tpl.lays.length ? tpl.lays.map(l => {
      const pcs = new Set(l.roles.map(r => r.m));
      const who = l.roles.map(r => (pcByM(r.m) || { name: r.pc }).name + ': ' + r.title).join(' · ');
      return `<div class="tl"><div class="nm"><b>${E(l.name)}</b><small>${E(fmt(t.tplSum, { p: pcs.size, a: l.roles.length }))} — ${E(who)}</small></div>
        <button class="pri" data-ap="${E(l.id)}">${E(t.tplApply)}</button><button data-ed="${E(l.id)}">${E(t.tplEdit)}</button><button data-del="${E(l.id)}">${E(t.tplDel)}</button></div>`;
    }).join('') : `<div class="cm-empty" style="white-space:pre-line">${E(t.tplNone)}</div>`;
    const foot = `<span class="cm-hint">${nSel ? '' : E(t.tplNewHint)}</span><button id="cmapTplBlank">${E(t.tplBlank)}</button>
      <button class="pri" id="cmapTplNew"${nSel ? '' : ' disabled'}>${E(fmt(t.tplNew, { n: nSel }))}</button><button id="cmapTplClose">${E(t.tplClose)}</button>`;
    const d = tplShell(E(t.tpl), body, foot);
    d.querySelector('#cmapTplClose').onclick = tplClose;
    d.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => { tpl.cur = tpl.lays.find(l => l.id === b.dataset.ap); tpl.job = null; tpl.mode = null; tpl.view = 'apply'; tplPaint(); });
    d.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => { tpl.cur = JSON.parse(JSON.stringify(tpl.lays.find(l => l.id === b.dataset.ed))); tpl.view = 'edit'; tplPaint(); });
    d.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      const l = tpl.lays.find(x => x.id === b.dataset.del); if (!l || !confirm(fmt(t.tplDelQ, { n: l.name }))) return;
      const r = await api('DELETE', '/api/map/layouts/' + l.id); if (r && r.layouts) tpl.lays = r.layouts; tplPaint();
    });
    d.querySelector('#cmapTplBlank').onclick = () => { tpl.cur = { name: '', roles: [] }; tpl.view = 'edit'; tplPaint(); };
    d.querySelector('#cmapTplNew').onclick = () => {
      const ss = sel.sids.map(sessByKey).filter(Boolean);
      if (!ss.length) return;
      tpl.cur = { name: '', roles: ss.map(s => ({ m: s.pc.m, pc: s.pc.name, title: String(s.title || '').replace(/^tree\d+\s*·\s*/, ''), agent: s.agent || 'claude', model: s.model || 'default', path: s.path || '', prompt: '' })) };
      tpl.view = 'edit'; tplPaint();
    };
  }
  function tplPaintEdit() {
    const t = L(), c = tpl.cur, pcs = allPcs();
    const pcOpts = m => pcs.map(p => `<option value="${E(p.m)}"${p.m === m ? ' selected' : ''}>${E(p.name)}${p.online ? '' : ' (⚫)'}</option>`).join('')
      + (m && !pcs.some(p => p.m === m) ? `<option value="${E(m)}" selected>?</option>` : '');
    const rows = c.roles.map((r, i) => `<div class="rl" data-i="${i}">
      <select data-k="m" aria-label="${E(t.tplPc)}" title="${E(t.tplPc)}">${pcOpts(r.m)}</select>
      <input data-k="title" value="${E(r.title)}" placeholder="${E(t.tplRole)}" aria-label="${E(t.tplRole)}">
      <select data-k="agent" aria-label="${E(t.tplAgent)}">${AGS.map(([v, n]) => `<option value="${v}"${r.agent === v ? ' selected' : ''}>${E(n)}</option>`).join('')}</select>
      <select data-k="model" aria-label="${E(t.tplModel)}">${mdOpts(r.agent, r.model)}</select>
      <button data-rm="${i}" title="${E(t.tplRm)}">${E(t.tplRm)}</button>
      <textarea data-k="prompt" placeholder="${E(t.tplPrompt)}">${E(r.prompt || '')}</textarea>
      ${r.path ? `<div class="fp" title="${E(r.path)}">${E(t.tplPath + r.path)}</div>` : ''}</div>`).join('') || `<div class="cm-empty">${E(t.tplNoRole)}</div>`;
    const body = `<label class="cm-hint">${E(t.tplName)}</label><input id="cmapTplName" value="${E(c.name || '')}" placeholder="${E(t.tplNamePh)}">
      ${rows}<div><button id="cmapTplAdd">${E(t.tplAddRole)}</button></div>`;
    const d = tplShell(E(t.tpl) + ' · ' + E(t.tplEdit), body, `<button id="cmapTplBk">${E(t.tplBackList)}</button><button class="pri" id="cmapTplSave"${c.roles.length ? '' : ' disabled'}>${E(t.tplSave)}</button>`);
    const sync = () => {
      c.name = d.querySelector('#cmapTplName').value;
      d.querySelectorAll('.rl').forEach(el => { const r = c.roles[+el.dataset.i]; el.querySelectorAll('[data-k]').forEach(f => { r[f.dataset.k] = f.value; }); r.pc = (pcByM(r.m) || { name: r.pc }).name; });
    };
    d.querySelectorAll('.rl select[data-k="agent"]').forEach(sl => sl.onchange = () => { sync(); const r = c.roles[+sl.closest('.rl').dataset.i]; r.model = 'default'; tplPaintEdit(); });
    d.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { sync(); c.roles.splice(+b.dataset.rm, 1); tplPaintEdit(); });
    d.querySelector('#cmapTplAdd').onclick = () => {
      sync(); const p = (sel.pc && pcByM((layout.M.byKey.get(sel.pc) || {}).m)) || pcs[0];
      const pref = ((data.prefs || {}).ai || {})[p.m] || {};
      c.roles.push({ m: p.m, pc: p.name, title: '', agent: pref.agent || 'claude', model: pref.model || 'default', path: '', prompt: '' }); tplPaintEdit();
      const last = d.querySelector('.rl:last-of-type input[data-k="title"]'); if (last) last.focus();
    };
    d.querySelector('#cmapTplBk').onclick = tplBack;
    d.querySelector('#cmapTplSave').onclick = async () => {
      sync();
      if (!c.name.trim()) c.name = c.roles.map(r => r.title).filter(Boolean).slice(0, 3).join(' · ') || 'Layout';
      const r = await api('POST', '/api/map/layouts', c);
      if (!r || !r.ok) { flashToast((r && r.error) || 'error'); return; }
      flashToast(L().tplSaved); tpl.lays = r.layouts; tpl.view = 'list'; tplPaint();
    };
  }
  function tplPaintApply() {
    const t = L(), l = tpl.cur, job = tpl.job;
    if (!tpl.mode) tpl.mode = 'project';
    if (tpl.proj == null || tpl.projFor !== l.id) {
      const hub = allPcs().find(p => p.self), first = hub && hub.sess.find(s => s.path);
      tpl.proj = l.project || (first ? first.path : ''); tpl.projFor = l.id;
    }
    const pcs = [...new Set(l.roles.map(r => r.m))], off = pcs.map(pcByM).filter(p => p && !p.online).map(p => p.name);
    let body = `<div class="sum"><b style="font-size:15px">${E(l.name)}</b> — ${E(fmt(t.tplSum, { p: pcs.length, a: l.roles.length }))}</div>`;
    if (!job) {
      body += `<div class="tg"><button data-md="project" class="${tpl.mode === 'project' ? 'on' : ''}">${E(t.tplModeProj)}</button><button data-md="same" class="${tpl.mode === 'same' ? 'on' : ''}">${E(t.tplModeSame)}</button></div>`;
      body += tpl.mode === 'project'
        ? `<label class="cm-hint">${E(t.tplProj)}</label><input id="cmapTplProj" value="${E(tpl.proj)}" placeholder="${E(t.tplProjPh)}"><div class="cm-hint">${E(t.tplProjHint)}</div>`
        : `<div class="cm-hint">${E(t.tplSameHint)}</div>`;
      if (off.length) body += `<div class="cm-hint" style="color:#fbbf24">⚠ ${E(fmt(t.tplOff, { n: off.join(', ') }))}</div>`;
    }
    const steps = job ? job.steps : l.roles.map((r, i) => ({ i, m: r.m, pc: r.pc, title: r.title, st: '' }));
    body += steps.map(st => {
      const pcn = (pcByM(st.m) || { name: st.pc }).name;
      const cls = st.st === 'ok' ? 'ok' : st.st === 'fail' ? 'fail' : st.st && st.st !== 'wait' ? 'run' : '';
      const txt = !st.st ? '' : st.st === 'fail' ? '❌ ' + (t.tplErr[st.err] || st.err || '')
        : st.st === 'ok' ? (st.prompt ? t.tplStep.okP : t.tplStep.ok) + (st.got ? ' — ' + st.got : '')
        : st.st === 'make' && job && job.mode === 'project' && !(pcByM(st.m) || {}).self ? t.tplStep.makeP : t.tplStep[st.st] || st.st;
      return `<div class="st ${cls}"><span class="w" title="${E(pcn + ' · ' + st.title)}">${E(pcn)} · ${E(st.title)}</span><span class="r">${E(txt)}</span></div>`;
    }).join('');
    let foot;
    if (!job) foot = `<button id="cmapTplBk">${E(t.tplBackList)}</button><button class="pri" id="cmapTplGo">${E(fmt(t.tplGo, { p: pcs.length, a: l.roles.length }))}</button>`;
    else if (!job.done) foot = `<span class="cm-hint">${E(t.tplRunning)}</span><button class="pri" disabled>${E(t.tplRunning)}</button>`;
    else { const ok = job.steps.filter(s => s.st === 'ok').length; foot = `<span class="cm-hint" style="font-size:14px;color:#e5e7eb">${E(fmt(t.tplDone, { ok, bad: job.steps.length - ok }))}</span><button id="cmapTplBk">${E(t.tplBackList)}</button><button class="pri" id="cmapTplClose">${E(t.tplClose)}</button>`; }
    const d = tplShell(E(t.tpl) + ' · ' + E(t.tplApply.replace('▶ ', '')), body, foot);
    d.querySelectorAll('[data-md]').forEach(b => b.onclick = () => { const i = d.querySelector('#cmapTplProj'); if (i) tpl.proj = i.value; tpl.mode = b.dataset.md; tplPaintApply(); });
    const bk = d.querySelector('#cmapTplBk'); if (bk) bk.onclick = tplBack;
    const cl = d.querySelector('#cmapTplClose'); if (cl) cl.onclick = tplClose;
    const go = d.querySelector('#cmapTplGo');
    if (go) go.onclick = async () => {
      const i = d.querySelector('#cmapTplProj'); if (i) tpl.proj = i.value.trim();
      go.disabled = true; go.textContent = t.tplRunning;
      const r = await api('POST', '/api/map/layouts/' + l.id + '/apply', { mode: tpl.mode, project: tpl.proj });
      if (!r || !r.ok) { flashToast(t.tplErr[r && r.error] || (r && r.error) || 'error'); go.disabled = false; go.textContent = fmt(t.tplGo, { p: pcs.length, a: l.roles.length }); return; }
      l.project = tpl.proj; tpl.job = r.job; tplPaintApply();
      tpl.poll = setInterval(async () => {
        if (!tpl || !tpl.job) return;
        const j = await api('GET', '/api/map/apply/' + tpl.job.id);
        if (!tpl || !j || j.error) return;
        tpl.job = j; if (tpl.view === 'apply') tplPaintApply();
        if (j.done) { clearInterval(tpl.poll); tpl.poll = null; refresh(); }
      }, 1500);
    };
  }

  /* ── 지도 모양 만들기: 장소 › PC › 세션 ─────────────────────────── */
  function model() {
    const me = data.me, prefs = data.prefs || {}, stars = new Set(prefs.stars || []);
    const pcs = [{ key: me.m, id: '', m: me.m, name: me.name, online: true, self: true, lan: me.lan, canPower: true, wake: false, ai: me.ai, ver: me.ver || '', tools: me.tools || null }]
      .concat((data.pcs || []).map(p => ({ key: p.m || p.id, id: p.id, m: p.m, name: p.name, online: p.online, lan: p.lan, canPower: p.canPower, wake: p.wake, ai: p.ai, ver: p.ver || '', tools: p.tools || null })));
    const byKey = new Map(pcs.map(p => [p.key, p]));
    for (const p of pcs) { p.sess = []; p.hub = p.self || stars.has(p.m); }
    const peerOf = id => (data.pcs || []).find(p => p.id === id);
    for (const s of sessList) {
      let pc;
      if (s.peer) { const pp = peerOf(s.peer); pc = pp && byKey.get(pp.m || pp.id); } else pc = byKey.get(me.m);
      if (!pc) continue;
      const sid = s.peer ? s.id.slice(s.peer.length + 1) : s.id;
      pc.sess.push({ key: pc.m + ':' + sid, id: s.id, sid, title: s.title || sid, agent: s.agent || 'claude', model: s.model || 'default', path: s.path || '',
        busy: !!s.busy, alive: s.alive !== false && s.peerOnline !== false, ask: !!s.ask, quiet: s.quiet || 0, pc });
    }
    // 기록에만 나오는 세션(이 PC 에 안 준 세션끼리 주고받은 것) — 흐리게 자리만
    for (const h of data.events || []) for (const end of [h.from, h.to]) {
      if (!end || !end.sid) continue;
      const pc = byKey.get(end.m); if (!pc || pc.sess.some(x => x.sid === end.sid)) continue;
      pc.sess.push({ key: pc.m + ':' + end.sid, id: '', sid: end.sid, title: end.title || end.sid, ghost: true, pc });
    }
    // 장소
    const places = new Map();
    for (const p of pcs) {
      const lan = p.lan || ('?' + p.key);
      if (!places.has(lan)) places.set(lan, { lan, pcs: [], name: (prefs.places || {})[p.lan] || '' });
      places.get(lan).pcs.push(p); p.place = places.get(lan);
    }
    const myPlace = byKey.get(me.m).place;
    for (const pl of places.values()) if (!pl.name) pl.name = pl === myPlace ? L().placeMine : pl.lan.startsWith('?') ? L().placeUnknown : L().place + ' ' + ([...places.values()].filter(x => !x.lan.startsWith('?')).indexOf(pl) + 1);
    return { pcs, byKey, places: [...places.values()], myPlace };
  }
  const cardH = p => topH(p) + Math.min(p.sess.length, MAX_ROWS) * ROW_H + (p.sess.length > MAX_ROWS ? ROW_H : 0) + 10;

  // 메인 PC(가운데)에서 퍼져 나가게: 같은 장소의 PC 는 안쪽 원, 다른 장소는 바깥 원에 장소마다 한 덩어리
  function place(M) {
    const pos = new Map();
    const hubs = M.pcs.filter(p => p.hub);
    hubs.forEach((p, i) => pos.set(p.key, { x: (i - (hubs.length - 1) / 2) * (CARD_W + 50), y: 0 }));
    const hubW = hubs.length * (CARD_W + 50);
    // 같은 곳 PC: 메인 둘레 안쪽 원 (오른쪽부터 시계 방향) — 하나뿐이면 오른쪽 옆
    const near = M.myPlace.pcs.filter(p => !p.hub);
    const r1 = Math.max(150 + hubW / 2, near.length * 70);
    near.forEach((p, i) => { const a = (i * 2 * Math.PI) / Math.max(near.length, 1); pos.set(p.key, { x: Math.cos(a) * (r1 + CARD_W / 2), y: Math.sin(a) * (r1 * 0.8) }); });
    // 다른 장소: 바깥 원 — 왼쪽부터 장소마다 한 덩어리, 장소 안의 PC 는 2~3 열
    const far = M.places.filter(pl => pl !== M.myPlace);
    const inner = Math.max(r1 + CARD_W, 260) + (near.length ? CARD_W : 0);
    far.forEach((pl, k) => {
      const a = Math.PI + (far.length > 1 ? (k - (far.length - 1) / 2) * Math.min(1.1, (2 * Math.PI) / far.length) : 0);
      const others = pl.pcs.filter(p => !p.hub), n = others.length, cols = Math.min(n, n > 4 ? 3 : 2);
      const r2 = inner + 120 + cols * 40;
      const cx = Math.cos(a) * r2 * 1.15, cy = Math.sin(a) * r2 * 0.75;
      // 줄 높이 = 그 줄에서 제일 큰 상자 + 사이 75 (2026-12-31 CEO 「그룹 안 위아래 간격 반으로」 — 예전엔 줄마다 210 고정이라 빈 상자 사이가 150, 세션 많은 상자는 겹쳤다)
      const rows = Math.ceil(n / cols), rh = Array.from({ length: rows }, (_, r) => Math.max(...others.slice(r * cols, r * cols + cols).map(cardH)));
      const GAP_Y = 75, tot = rh.reduce((x, h) => x + h, 0) + GAP_Y * (rows - 1);
      const ry = []; let acc = -tot / 2; for (let r = 0; r < rows; r++) { ry.push(acc + rh[r] / 2); acc += rh[r] + GAP_Y; }
      others.forEach((p, i) => pos.set(p.key, { x: cx + ((i % cols) - (cols - 1) / 2) * (CARD_W + 36), y: cy + ry[Math.floor(i / cols)] }));
    });
    // 겹치지 않게 — 다른 장소 덩어리를 메인 쪽에서 바깥으로 밀어낸다 (큰 장소가 메인 상자를 덮던 문제)
    const bb = pl => { const xs = [], ys = []; for (const p of pl.pcs) { const q = pos.get(p.key); if (!q) continue; xs.push(q.x - CARD_W / 2, q.x + CARD_W / 2); ys.push(q.y - cardH(p) / 2, q.y + cardH(p) / 2); } return xs.length ? { x0: Math.min(...xs) - 50, x1: Math.max(...xs) + 50, y0: Math.min(...ys) - 60, y1: Math.max(...ys) + 40 } : null; };
    const hit = (a, b) => a && b && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    const done = [bb(M.myPlace)];
    for (const pl of far) {
      let b = bb(pl); if (!b) continue;
      let ux = (b.x0 + b.x1) / 2, uy = (b.y0 + b.y1) / 2; const len = Math.hypot(ux, uy) || 1; ux = len > 1 ? ux / len : -1; uy = len > 1 ? uy / len : 0;
      for (let i = 0; i < 80 && done.some(d => hit(d, b)); i++) { for (const p of pl.pcs) { const q = pos.get(p.key); if (q && !p.hub) { q.x += ux * 60; q.y += uy * 60; } } b = bb(pl); }
      done.push(b);
    }
    // 🖐 사람이 끌어다 놓은 자리 (장소 통째 · PC 하나) — 메인 PC 에 저장된 만큼 옮긴다
    for (const pl of M.places) { const o = offOf('place:' + pl.lan); for (const p of pl.pcs) { const q = pos.get(p.key), o2 = offOf('pc:' + p.key); if (q) { q.x += o.dx + o2.dx; q.y += o.dy + o2.dy; } } }
    return pos;
  }
  // ── 끌어서 옮기기: 장소 상자 = 그 장소 PC 전부, PC 카드 머리 = 그 PC 하나. 손을 떼면 메인 PC 에 저장
  const localOff = {};
  let itemDrag = null, dragRaf = 0;
  function offOf(k) { return localOff[k] || (((data && data.prefs) || {}).pos || {})[k] || { dx: 0, dy: 0 }; }
  let touchAt = 0;   // 손가락이 지도에 닿아 있는 동안 마지막으로 움직인 때 (0 = 안 닿음)
  function startItem(e, k, onClick) {   // 마우스 전용 — 손가락은 bindTouch
    if (e.button !== 0 || e.pointerType === 'touch') return;
    e.stopPropagation(); e.preventDefault();
    const b = offOf(k);
    itemDrag = { k, x: e.clientX, y: e.clientY, base: { dx: b.dx, dy: b.dy }, moved: false, onClick };
    window.addEventListener('pointermove', itemMove);
    window.addEventListener('pointerup', itemUp, { once: true });
  }
  function itemMove(e) {
    if (!itemDrag) return;
    const dx = e.clientX - itemDrag.x, dy = e.clientY - itemDrag.y;
    if (!itemDrag.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
    itemDrag.moved = true; root && root.querySelector('#cmapStage').classList.add('drag');
    localOff[itemDrag.k] = { dx: Math.round(itemDrag.base.dx + dx / view.k), dy: Math.round(itemDrag.base.dy + dy / view.k) };
    if (!dragRaf) dragRaf = requestAnimationFrame(() => { dragRaf = 0; draw(); });
  }
  function cancelItem() {   // 고른 카드를 끌다가 손가락이 하나 더 닿으면 = 확대 · 축소 (카드는 제자리로)
    if (!itemDrag) return;
    window.removeEventListener('pointermove', itemMove); window.removeEventListener('pointerup', itemUp);
    delete localOff[itemDrag.k]; itemDrag = null; if (root) root.querySelector('#cmapStage').classList.remove('drag'); draw();
  }
  async function itemUp() {
    window.removeEventListener('pointermove', itemMove);
    const d = itemDrag; itemDrag = null;
    if (root) root.querySelector('#cmapStage').classList.remove('drag');
    if (!d) return;
    if (!d.moved) { if (d.onClick) d.onClick(); return; }
    const o = localOff[d.k];
    const r = await api('POST', '/api/map/prefs', { pos: { k: d.k, dx: o.dx, dy: o.dy } });
    if (r && r.prefs) { data.prefs = r.prefs; delete localOff[d.k]; }
  }

  /* ── 그리기 ─────────────────────────────────────────────── */
  const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; };
  function rowY(p, sess) { const i = p.sess.indexOf(sess); return topH(p) + (i < MAX_ROWS ? i : MAX_ROWS) * ROW_H + ROW_H / 2; }
  /* 🖥 화면 미리보기 (2027-01-02 CEO 「관제에서 컴퓨터 화면이 보이면 켜 있는 컴퓨터를 직관적으로 파악」) — screenshot.js
     켜져 있고 「끄기 허용」을 받은 PC(와 이 PC) 카드에 지금 화면을 작게. 8초마다 한 장씩, 동시에 4대까지만 부탁한다.
     카드 그림을 누르면 크게 (1.5초마다 새로). 꺼진 PC 는 그림 칸이 없어서 켜진 PC 가 한눈에 보인다. */
  const SST = () => (typeof LANG !== 'undefined' && LANG === 'ko') ? {
    btn: '화면', btnT: '카드에 각 PC 화면 보이기 / 숨기기', bigT: '누르면 크게 보기', load: '화면 불러오는 중…', locked: '🔒 잠금 화면', old: '⬆ PT 업데이트하면 보여요',
    deny: '그 PC ⚙ 설정에서 「끄기 허용」을 켜야 보여요', unsup: '이 PC 는 화면을 못 보내요', fail: '화면을 못 받았어요', net: '연결이 안 돼요', ago: '{s}초 전', close: '닫기'
  } : {
    btn: 'Screens', btnT: 'Show / hide each PC screen on the cards', bigT: 'Click to enlarge', load: 'Loading screen…', locked: '🔒 Lock screen', old: '⬆ Update PT to see it',
    deny: 'Turn on “Allow shutdown” in that PC’s ⚙ settings', unsup: 'This PC cannot send its screen', fail: 'Could not get the screen', net: 'Not reachable', ago: '{s}s ago', close: 'Close'
  };
  const SCR_EVERY = 8000;
  let scrShow = (() => { try { return localStorage.getItem('pt_cmapScr') !== '0'; } catch (e) { return true; } })();
  let scrTimer = null, scrBusy = false, scrBigOn = null, scrBigT = null;
  const scrCache = new Map();   // pc key → { img, err, at }
  const scrOn = p => scrShow && p.online;   // 켜진 PC 는 모두 그림 칸 — 허용 안 받은 PC 는 칸에 그 까닭
  const scrUrl = (p, w) => (p.self ? '' : '/peer/' + p.id) + '/api/screen?w=' + w;
  const scrErr = r => !r ? 'net' : r.img ? '' : r.error === 'locked' ? 'locked' : r.error === 'unsupported' ? 'unsup' : r.status === 404 ? 'old' : r.status === 403 || r.error === 'not_shared' ? 'deny' : r.offline || r.error === 'network' ? 'net' : 'fail';
  function scrApply(key, im, st) {
    if (!root) return;
    im = im || root.querySelector('image[data-scr="' + CSS.escape(key) + '"]'); st = st || root.querySelector('text[data-scrt="' + CSS.escape(key) + '"]');
    if (!im) return;
    const c = scrCache.get(key), t = SST();
    if (c && c.img) { if (im.getAttribute('href') !== c.img) im.setAttribute('href', c.img); }
    else im.removeAttribute('href');
    if (st) st.textContent = !c ? t.load : c.img ? '' : t[c.err] || t.fail;
  }
  async function scrTick() {
    if (!root || !scrShow || scrBusy || document.hidden || !layout) return;
    scrBusy = true;
    try {
      const list = layout.M.pcs.filter(scrOn), q = list.slice();
      const one = async () => { for (let p; (p = q.shift());) {
        if (!p.self && !p.canPower) { scrCache.set(p.key, { err: 'deny', at: Date.now() }); scrApply(p.key); continue; }
        if (!p.self && p.ver && vlt(p.ver, '1.90.141')) { scrCache.set(p.key, { err: 'old', at: Date.now() }); scrApply(p.key); continue; }   // 화면 보내기가 없는 옛 PT
        const r = await api('GET', scrUrl(p, 440), null, 15000);
        const err = scrErr(r), old = scrCache.get(p.key);
        scrCache.set(p.key, err ? { err, at: Date.now(), img: err === 'net' && old ? old.img : '' } : { img: r.img, at: Date.now() });
        scrApply(p.key);
      } };
      await Promise.all([one(), one(), one(), one()]);
    } finally { scrBusy = false; }
  }
  function scrBigClose() { clearTimeout(scrBigT); scrBigT = null; scrBigOn = null; const d = root && root.querySelector('#cmapScrBig'); if (d) d.remove(); }
  function scrBig(p) {
    scrBigClose(); scrBigOn = p.key;
    const t = SST(), d = document.createElement('div'); d.id = 'cmapScrBig';
    d.innerHTML = '<div class="hd"><b>🖥 ' + E(p.name) + '</b><span id="cmapScrAgo"></span><button id="cmapScrX" title="' + E(t.close) + '">✕</button></div>'
      + '<div class="msg" id="cmapScrMsg">' + E(t.load) + '</div><img id="cmapScrImg" alt="" hidden>';
    root.appendChild(d);
    d.onclick = e => { if (e.target === d) scrBigClose(); };
    d.querySelector('#cmapScrX').onclick = scrBigClose;
    const c = scrCache.get(p.key); if (c && c.img) { const im = d.querySelector('#cmapScrImg'); im.src = c.img; im.hidden = false; d.querySelector('#cmapScrMsg').hidden = true; }
    const loop = async () => {
      if (scrBigOn !== p.key || !root) return;
      const r = await api('GET', scrUrl(p, 1280), null, 15000);
      if (scrBigOn !== p.key || !root) return;
      const err = scrErr(r), im = d.querySelector('#cmapScrImg'), msg = d.querySelector('#cmapScrMsg');
      if (!err) { im.src = r.img; im.hidden = false; msg.hidden = true; d.querySelector('#cmapScrAgo').textContent = new Date().toLocaleTimeString(); }
      else if (im.hidden) { msg.textContent = t[err] || t.fail; }
      else d.querySelector('#cmapScrAgo').textContent = t[err] || t.fail;
      scrBigT = setTimeout(loop, document.hidden ? 5000 : 1500);
    };
    loop();
  }
  const topH = p => HEAD_H + (scrOn(p) ? SCR_H + 6 : 0);
  function draw() {
    if (!root || !data) return;
    const M = model(), pos = place(M), vp = root.querySelector('#cmapVp'), t = L();
    vp.innerHTML = '';
    const gPlace = el('g', {}, vp), gSpoke = el('g', {}, vp), gEdge = el('g', {}, vp), gCard = el('g', {}, vp);
    const box = p => { const q = pos.get(p.key); return { x: q.x - CARD_W / 2, y: q.y - cardH(p) / 2, w: CARD_W, h: cardH(p) }; };
    // 장소 상자
    for (const pl of M.places) {
      const bs = pl.pcs.map(box); if (!bs.length) continue;
      const x0 = Math.min(...bs.map(b => b.x)) - 26, y0 = Math.min(...bs.map(b => b.y)) - 40, x1 = Math.max(...bs.map(b => b.x + b.w)) + 26, y1 = Math.max(...bs.map(b => b.y + b.h)) + 22;
      const pr = el('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 22, class: 'place' + (sel.place === pl.lan ? ' sel' : '') }, gPlace);
      el('title', {}, pr).textContent = t.dragPlace;
      pr.addEventListener('pointerdown', e => startItem(e, 'place:' + pl.lan, () => selectPlace(pl.lan)));
      const tt = el('text', { x: x0 + 16, y: y0 + 24, class: 'place-t' }, gPlace); tt.textContent = '📍 ' + pl.name;
      el('title', {}, tt).textContent = t.dragPlaceT;
      tt.addEventListener('pointerdown', e => startItem(e, 'place:' + pl.lan, () => selectPlace(pl.lan)));
      pr.dataset.mk = tt.dataset.mk = 'place:' + pl.lan;
    }
    // 메인에서 퍼지는 바큇살
    const hubs = M.pcs.filter(p => p.hub);
    for (const p of M.pcs) if (!p.hub && hubs.length) { const a = pos.get(hubs[0].key), b = pos.get(p.key); el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'spoke' }, gSpoke); }
    // PC 카드
    layout = { M, pos };
    for (const p of M.pcs) {
      const b = box(p), g = el('g', { class: 'pc' + (p.hub ? ' hub' : '') + (p.online ? '' : ' off') + (sel.pc === p.key && !sel.sids.length ? ' sel' : ''), transform: `translate(${b.x},${b.y})` }, gCard);
      el('rect', { width: b.w, height: b.h, rx: 14, class: 'card' }, g);
      el('circle', { cx: 18, cy: 20, r: 6, fill: p.online ? '#22c55e' : '#6b7280' }, g);
      const is = issues(p), hasSch = schedsOf(p).some(x => x.on);
      const nm = el('text', { x: 32, y: 25, style: 'font-weight:700;font-size:14px' }, g); nm.textContent = (p.hub ? '⭐ ' : '') + clip(p.name, is.length || hasSch ? 20 - Math.min(8, is.length * 2 + (hasSch ? 2 : 0)) : 20);
      if (is.length || hasSch) {   // ⚠ 살펴볼 것 · ⏰ 예약 — 카드 오른쪽 위 아이콘 (말풍선에 글)
        const bd = el('text', { x: b.w - 12, y: 25, 'text-anchor': 'end', style: 'font-size:14px;font-weight:700' }, g);
        bd.textContent = (hasSch ? '⏰' : '') + is.map(x => x.ic).join('');
        el('title', {}, bd).textContent = is.map(x => x.ic + ' ' + x.tx).concat(schedsOf(p).filter(x => x.on).map(x => '⏰ ' + schedTxt(x))).join('\n');
      }
      const sub = el('text', { x: 32, y: 41, class: 'sub' }, g);
      const ai = ((data.prefs || {}).ai || {})[p.m];
      sub.textContent = (p.self ? t.thisPc + ' · ' : '') + (p.ver ? (behind(p) ? '⬆ ' : '') + 'v' + p.ver + ' · ' : '') + (p.online ? (idleOf(p) ? SCT().uWait : t.on) : ptuGone(p) || t.off) + ' · ' + fmt(t.sessions, { k: p.sess.filter(s => !s.ghost).length }) + (ai ? ' · 🤖 ' + agentLabel(ai.agent) : '');
      const head = el('rect', { width: b.w, height: HEAD_H, fill: 'transparent', style: 'cursor:move' }, g);
      el('title', {}, head).textContent = t.dragPc;
      head.addEventListener('pointerdown', e => startItem(e, 'pc:' + p.key, () => selectPc(p.key)));
      g.dataset.mk = 'pc:' + p.key;
      if (scrOn(p)) {   // 🖥 지금 그 PC 화면 — 그림은 scrTick 이 따로 채운다 (다시 그려도 마지막 그림 그대로)
        el('rect', { x: 6, y: HEAD_H, width: SCR_W, height: SCR_H, rx: 6, class: 'scr-bg' }, g);
        const st = el('text', { x: 6 + SCR_W / 2, y: HEAD_H + SCR_H / 2 + 4, 'text-anchor': 'middle', class: 'scr-t', 'data-scrt': p.key }, g);
        const im = el('image', { x: 6, y: HEAD_H, width: SCR_W, height: SCR_H, preserveAspectRatio: 'xMidYMid meet', class: 'scr', 'data-scr': p.key }, g);
        el('title', {}, im).textContent = SST().bigT;
        im.addEventListener('pointerdown', e => e.stopPropagation());
        im.onclick = e => { e.stopPropagation(); const c = scrCache.get(p.key); if (c && c.img) scrBig(p); else selectPc(p.key); };
        scrApply(p.key, im, st);
      }
      p.sess.slice(0, MAX_ROWS).forEach((s, i) => {
        const r = el('g', { class: 'row' + (sel.sids.includes(s.key) ? ' sel' : '') + (hi && (hi.from === s.key || hi.to === s.key) ? ' hi' : ''), transform: `translate(0,${topH(p) + i * ROW_H})`, style: s.ghost ? 'opacity:.45' : 'cursor:pointer' }, g);
        el('rect', { x: 6, y: 1, width: b.w - 12, height: ROW_H - 2, rx: 6 }, r);
        const c = s.ghost ? '#4b5563' : !s.alive ? '#4b5563' : s.ask ? '#f472b6' : s.busy ? '#fbbf24' : '#22c55e';
        el('circle', { cx: 18, cy: ROW_H / 2, r: 4.5, fill: c, 'data-sid': s.ghost ? '' : s.id }, r);   // 일하는 중 = 색만 (깜빡임 없음 — UI 규칙 5 · 렉)
        const tx = el('text', { x: 30, y: ROW_H / 2 + 4 }, r); tx.textContent = clip(s.title, 22);
        if (!s.ghost) { const ag = el('text', { x: b.w - 12, y: ROW_H / 2 + 4, class: 'sub', 'text-anchor': 'end' }, r); ag.textContent = agentIcon(s.agent); }
        const tip = el('title', { 'data-tip': s.ghost ? '' : s.id }, r); tip.textContent = s.title + (s.ghost ? '' : ' — ' + (s.ask ? t.ask : !s.alive ? t.dead : s.busy ? t.busy : t.idle) + ' · ' + agentLabel(s.agent) + (s.model && s.model !== 'default' ? ' ' + s.model : ''));
        if (!s.ghost) r.onclick = e => { e.stopPropagation(); selectSess(s.key, e.ctrlKey || e.metaKey || e.shiftKey); };
      });
      if (p.sess.length > MAX_ROWS) { const mm = el('text', { x: 30, y: topH(p) + MAX_ROWS * ROW_H + 17, class: 'sub' }, g); mm.textContent = fmt(t.more, { k: p.sess.length - MAX_ROWS }); }
    }
    // 오간 일 — 선
    const anchor = (end, toward) => {
      const p = M.byKey.get(end.m); if (!p) return null;
      const b = box(p), q = pos.get(p.key), tq = toward ? pos.get(toward.key) : null;
      const right = tq ? tq.x >= q.x : true;
      const s = end.sid && p.sess.find(x => x.sid === end.sid);
      const y = b.y + (s ? rowY(p, s) : HEAD_H / 2);
      return { x: right ? b.x + b.w : b.x, y, dir: right ? 1 : -1, p };
    };
    const now = Date.now();
    for (const h of data.events || []) {
      const fp = M.byKey.get(h.from.m), tp = M.byKey.get(h.to.m); if (!fp || !tp) continue;
      const a = anchor(h.from, tp), z = anchor(h.to, fp); if (!a || !z) continue;
      let path;
      if (fp === tp) { const x = a.p && box(a.p).x + CARD_W; path = `M${x},${a.y} C${x + 70},${a.y} ${x + 70},${z.y} ${x + 4},${z.y}`; }
      else { const dx = Math.max(60, Math.abs(z.x - a.x) * 0.4); path = `M${a.x},${a.y} C${a.x + a.dir * dx},${a.y} ${z.x + z.dir * dx},${z.y} ${z.x},${z.y}`; }
      const st = h.st || 'lost', run = st === 'sent' || st === 'queued', old = (st === 'done' || st === 'fail' || st === 'lost') && now - (h.end || h.at) > 10 * 60000;
      const fk = h.from.m + ':' + h.from.sid, tk = h.to.m + ':' + h.to.sid, isHi = hi && hi.id === h.id;
      const e = el('path', { d: path, stroke: COLOR[st] || COLOR.lost, class: 'edge' + (run ? ' run' : st === 'work' ? ' work' : '') + (old ? ' old' : '') + (isHi ? ' hi' : hi ? ' dim' : ''), 'marker-end': `url(#cmA-${COLOR[st] ? st : 'lost'})` }, gEdge);
      e.style.cursor = 'pointer';
      const tip = el('title', {}, e); tip.textContent = whoOf(h.from) + ' → ' + (h.to.title || h.to.sid) + ' · ' + (t.st[st] || st) + '\n' + h.text.slice(0, 160);
      e.onclick = ev => { ev.stopPropagation(); focusEvent(h, fk, tk); };
    }
    vp.appendChild(gCard);   // 카드가 선 위에
    if (!fitted) fit(pos, M);
    applyView();
  }
  function fit(pos, M) {
    const st = root.querySelector('#cmapStage').getBoundingClientRect(); if (!st.width) return;
    const xs = [], ys = [];
    for (const p of M.pcs) { const q = pos.get(p.key); xs.push(q.x - CARD_W / 2 - 40, q.x + CARD_W / 2 + 40); ys.push(q.y - cardH(p) / 2 - 60, q.y + cardH(p) / 2 + 40); }
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    view.k = Math.min(1.15, Math.max(0.25, Math.min(st.width / w, st.height / h)));
    view.x = st.width / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2) * view.k;
    view.y = st.height / 2 - ((Math.max(...ys) + Math.min(...ys)) / 2) * view.k;
    fitted = true;
  }
  const applyView = () => { const vp = root && root.querySelector('#cmapVp'); if (vp) vp.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`); if (fitted) viewSave(); };
  /* 보던 자리 · 크기를 이 브라우저에 적어 두고 다시 열 때 그대로 (2027-01-02 CEO 「설정하는 모습이 다시 열어도 유지」) — ⤢ 전체 보기로 언제든 처음처럼 */
  let viewT = 0;
  function viewSave() { clearTimeout(viewT); viewT = setTimeout(() => { try { localStorage.setItem('pt_cmapView', JSON.stringify({ x: Math.round(view.x), y: Math.round(view.y), k: +view.k.toFixed(3) })); } catch (e) {} }, 300); }
  function viewLoad() { try { const v = JSON.parse(localStorage.getItem('pt_cmapView') || 'null'); return v && isFinite(v.x) && isFinite(v.y) && v.k > 0.1 && v.k < 3 ? v : null; } catch (e) { return null; } }
  const ZMIN = 0.15, ZMAX = 2.5;
  function zoomAt(mx, my, f) {
    const k2 = Math.min(ZMAX, Math.max(ZMIN, view.k * f));
    view.x = mx - (mx - view.x) * (k2 / view.k); view.y = my - (my - view.y) * (k2 / view.k); view.k = k2; applyView();
  }
  function bindPanZoom() {
    const st = root.querySelector('#cmapStage');
    const rel = e => { const r = st.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    // 휠 = 지도 움직이기 (위아래 · Shift 는 옆으로), Ctrl + 휠 · 노트북 두 손가락 벌리기 = 확대 · 축소 (2027-01-02 CEO 「휠로 이동」)
    st.addEventListener('wheel', e => {
      e.preventDefault();
      const u = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? st.clientHeight : 1, q = rel(e);
      if (e.ctrlKey || e.metaKey) return zoomAt(q.x, q.y, Math.min(1.25, Math.max(0.8, Math.exp(-e.deltaY * u * 0.002))));
      let dx = e.deltaX * u, dy = e.deltaY * u; if (e.shiftKey && !dx) { dx = dy; dy = 0; }
      view.x -= dx; view.y -= dy; fitted = true; applyView();
    }, { passive: false });
    st.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' || e.button !== 0 || itemDrag || (e.target.closest && e.target.closest('.pc, .edge, .place-t, .place'))) return;   // 카드 · 선을 누른 건 고르기 (판 끌기 아님)
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
      st.setPointerCapture(e.pointerId);
    });
    st.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; st.classList.add('drag'); }
      if (drag.moved) { view.x = drag.vx + dx; view.y = drag.vy + dy; fitted = true; applyView(); }
    });
    const up = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null; st.classList.remove('drag');
      if (!d.moved && e.type === 'pointerup') deselect();
    };
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
    bindTouch(st);
  }
  function deselect() { sel = { pc: null, sids: [] }; hi = null; draw(); paintBar(); paintInbox(); }
  /* 👆 폰 손가락 — 한 손가락 = 지도 이동, 두 손가락 = 확대 · 축소, 톡 = 고르기, 고른 것을 끌면 그것만 이동.
     손가락 수를 따로 세어 두지 않고 매번 브라우저가 주는 「지금 닿은 손가락」(e.touches) 만 믿는다.
     전에는 누르던 카드가 다시 그려지며 사라지면 뗀 신호를 놓쳐, 다음 한 손가락을 두 손가락으로 세어 이동과 확대가 섞였다 (2027-01-02 CEO).
     그래서 움직임 · 뗌은 지도가 아니라 처음 누른 그 조각에서 듣는다 — 조각이 지도에서 사라져도 브라우저는 거기로 계속 알려 준다. */
  function bindTouch(st) {
    let ids = new Set(), g = null, hit = null, moved = false;
    const heard = new Set();
    const fingers = e => { const l = [...e.touches].filter(t => ids.has(t.identifier)); ids = new Set(l.map(t => t.identifier)); return l; };
    const at = l => { const r = st.getBoundingClientRect(), a = l[0], b = l[1] || a; return { x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top, d: Math.max(30, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) }; };
    const keyOf = t => { const m = t && t.closest && t.closest('[data-mk]'); return m ? m.dataset.mk : ''; };
    const isSel = k => k.startsWith('pc:') ? sel.pc === k.slice(3) && !sel.sids.length : !!k && sel.place === k.slice(6);
    const rebase = l => { g = l.length ? { key: l.slice(0, 2).map(t => t.identifier).join(), two: l.length > 1, c: at(l), cx: l[0].clientX, cy: l[0].clientY, vx: view.x, vy: view.y, k: view.k } : null; };
    const same = l => g && g.key === l.slice(0, 2).map(t => t.identifier).join();
    const move = e => {
      if (e.cancelable) e.preventDefault(); e.stopPropagation();
      const l = fingers(e); if (!l.length) return; touchAt = Date.now();
      if (!same(l)) rebase(l);
      const c = at(l);
      if (g.two) {
        const k2 = Math.min(ZMAX, Math.max(ZMIN, g.k * c.d / g.c.d));
        view.x = c.x - (g.c.x - g.vx) * (k2 / g.k); view.y = c.y - (g.c.y - g.vy) * (k2 / g.k); view.k = k2; fitted = true; return applyView();
      }
      if (!moved) {
        if (Math.hypot(l[0].clientX - g.cx, l[0].clientY - g.cy) < 8) return;
        moved = true; st.classList.add('drag');
        const k = keyOf(hit);
        if (k && isSel(k)) { const b = offOf(k); itemDrag = { k, x: g.cx, y: g.cy, base: { dx: b.dx, dy: b.dy }, moved: false }; }
      }
      if (itemDrag) return itemMove(l[0]);
      view.x = g.vx + c.x - g.c.x; view.y = g.vy + c.y - g.c.y; view.k = g.k; fitted = true; applyView();
    };
    const end = e => {
      if (e.cancelable) e.preventDefault(); e.stopPropagation();
      const l = fingers(e);
      if (l.length) { if (!same(l)) rebase(l); return; }   // 남은 손가락으로 이어서
      for (const t of heard) { t.removeEventListener('touchmove', move); t.removeEventListener('touchend', end); t.removeEventListener('touchcancel', end); } heard.clear();
      const h = hit, tap = h && !moved && e.type === 'touchend'; g = null; hit = null; touchAt = 0; st.classList.remove('drag');
      if (itemDrag) return e.type === 'touchend' ? itemUp() : cancelItem();
      if (tap) doTap(h);
    };
    const doTap = h => {
      const a = document.activeElement; if (a && a !== document.body && root && root.contains(a)) a.blur();
      for (let x = h; x && x !== st; x = x.parentNode) if (x.onclick) return x.onclick(new MouseEvent('click'));   // 세션 줄 · 화면 그림 · 선
      const k = keyOf(h); if (!k) return deselect();
      if (k.startsWith('place:')) return selectPlace(k.slice(6));
      selectPc(k.slice(3));
      // 고르면 아래 판이 열려 지도가 낮아진다 — 고른 카드가 판에 가리면 보이는 만큼만 올린다
      const q = layout && layout.pos.get(k.slice(3)), p = layout && layout.M.byKey.get(k.slice(3)); if (!q || !p) return;
      const H = st.clientHeight, hh = cardH(p) * view.k / 2, cy = view.y + q.y * view.k;
      if (cy + hh > H - 8) { view.y -= Math.min(cy + hh - H + 8, Math.max(0, cy - hh - 8)); applyView(); }
    };
    st.addEventListener('touchstart', e => {
      if (e.target.closest && e.target.closest('.cm-zm')) return;
      if (e.cancelable) e.preventDefault();   // 브라우저의 화면 확대 · 두 번 톡 확대 막기
      for (const t of e.changedTouches) ids.add(t.identifier);
      const l = fingers(e); touchAt = Date.now();
      if (l.length === 1) { cancelItem(); hit = e.target; moved = false; } else { cancelItem(); moved = true; }
      if (!heard.has(e.target)) { heard.add(e.target); e.target.addEventListener('touchmove', move, { passive: false }); e.target.addEventListener('touchend', end); e.target.addEventListener('touchcancel', end); }
      rebase(l);
    }, { passive: false });
    // 아이폰은 touch-action 밖(위 줄 · 아래 판)에서 벌리면 화면 통째로 확대된다 — 관제에서는 지도만 확대 (크게 본 화면 그림은 예외)
    root.addEventListener('gesturestart', e => { if (!(e.target.closest && e.target.closest('#cmapScrBig'))) e.preventDefault(); }, { passive: false });
  }
  function centerOn(key) {
    const st = root && root.querySelector('#cmapStage'), q = layout && layout.pos.get(key); if (!st || !q) return;
    const r = st.getBoundingClientRect(); if (view.k < 0.7) view.k = 0.8;
    view.x = r.width / 2 - q.x * view.k; view.y = r.height / 2 - q.y * view.k; fitted = true; applyView();
  }

  /* ── 📋 PC 목록 (2027-01-02 CEO 「컴퓨터 목록을 볼 수 있는 버튼 — 하나하나 다 찾아봐야 해서 쉽지 않아」)
     장소별로 켜짐 · 꺼짐 · 버전 · 일하는 세션을 한 줄씩. 누르면 창이 닫히고 그 PC 가 지도 가운데에 골라진 채로 온다. */
  const PLT = () => (typeof LANG !== 'undefined' && LANG === 'ko') ? {
    btn: '목록', btnT: '컴퓨터 목록 — 누르면 지도에서 그 PC 로', title: '📋 컴퓨터 목록', q: '이름으로 찾기', all: '전체', on: '켜진 것', off: '꺼진 것', work: '일하는 중', ask: '물어봄',
    nol: '🔑 로그인 안 됨', sum: '{n}대 중 {on}대 켜짐', none: '맞는 컴퓨터가 없어요', me: '이 PC', onT: '켜짐', offT: '꺼짐', sess: '세션 {n}', busyN: '⚙ {n}', askN: '❓ {n}', close: '닫기', zin: '크게', zout: '작게'
  } : {
    btn: 'List', btnT: 'Computer list — pick one to jump to it on the map', title: '📋 Computers', q: 'Find by name', all: 'All', on: 'On', off: 'Off', work: 'Working', ask: 'Asking',
    nol: '🔑 Not logged in', sum: '{on} of {n} on', none: 'No matching computer', me: 'This PC', onT: 'on', offT: 'off', sess: '{n} sessions', busyN: '⚙ {n}', askN: '❓ {n}', close: 'Close', zin: 'Zoom in', zout: 'Zoom out'
  };
  let pl = null;   // { q, f: 'all'|'on'|'off'|'work'|'ask' }
  function plClose() { pl = null; const d = root && root.querySelector('#cmapTpl'); if (d && d.dataset.pl) d.remove(); const b = root && root.querySelector('#cmapPlBtn'); if (b) b.classList.remove('on'); }
  function plOpen() {
    jnClose(); lgClose(); scClose(); if (tpl) tplClose();
    pl = { q: '', f: 'all' }; plPaint();
    const i = root.querySelector('#cmapPlQ'); if (i && matchMedia('(pointer:fine)').matches) i.focus();
  }
  function plPaint() {
    if (!pl || !root) return;
    const t = PLT();
    let d = root.querySelector('#cmapTpl');
    if (d && !d.dataset.pl) d.remove(), d = null;
    if (!d) {
      d = document.createElement('div'); d.id = 'cmapTpl'; d.dataset.pl = '1'; root.appendChild(d);
      d.addEventListener('click', e => { if (e.target === d) plClose(); });
      d.innerHTML = `<div class="dl" style="width:min(640px,100%)"><div class="dh"><b>${E(t.title)}</b><button class="cm-x" id="cmapPlX" title="${E(t.close)}">✕</button></div>
        <div class="db" style="gap:8px"><input class="plq" id="cmapPlQ" type="search" placeholder="${E(t.q)}" autocomplete="off"><div class="plf" id="cmapPlF"></div><div id="cmapPlB" style="display:flex;flex-direction:column;gap:6px"></div></div>
        <div class="df"><span class="cm-hint" id="cmapPlS"></span><button id="cmapPlC">${E(t.close)}</button></div></div>`;
      d.querySelector('#cmapPlX').onclick = plClose; d.querySelector('#cmapPlC').onclick = plClose;
      d.querySelector('#cmapPlQ').oninput = e => { pl.q = e.target.value; plPaint(); };
      root.querySelector('#cmapPlBtn').classList.add('on');
    }
    const pcs = allPcs();
    const nb = p => p.sess.filter(s => !s.ghost && s.busy).length, na = p => p.sess.filter(s => !s.ghost && s.ask).length;
    const noIn = p => p.online && !!p.ai && (p.ai.claude + p.ai.gpt + p.ai.gemini === 0 || !!(p.ai.list && p.ai.list.some(x => !x.in && x.use)));
    const fl = { all: () => true, on: p => p.online, off: p => !p.online, work: p => nb(p) > 0, ask: p => na(p) > 0, nol: noIn };
    const cnt = k => pcs.filter(fl[k]).length;
    d.querySelector('#cmapPlF').innerHTML = ['all', 'on', 'off', 'work', 'ask', 'nol'].map(k => `<button data-plf="${k}" class="${pl.f === k ? 'on' : ''}">${E(t[k])} ${cnt(k)}</button>`).join('');
    d.querySelectorAll('[data-plf]').forEach(b => b.onclick = () => { pl.f = b.dataset.plf; plPaint(); });
    const q = pl.q.trim().toLowerCase();
    const list = pcs.filter(fl[pl.f]).filter(p => !q || String(p.name).toLowerCase().includes(q));
    const groups = new Map(); for (const p of list) { const k = p.place ? p.place.name : ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
    const cmp = (a, b) => (b.self - a.self) || (b.online - a.online) || String(a.name).localeCompare(String(b.name), undefined, { numeric: true });
    const sc0 = d.querySelector('.db').scrollTop;
    d.querySelector('#cmapPlB').innerHTML = list.length ? [...groups].map(([g, ps]) => `<div class="plg"><b>📍 ${E(g)}</b><span class="cm-hint">${ps.filter(p => p.online).length}/${ps.length}</span></div>` + ps.sort(cmp).map(p => {
      const b = nb(p), a = na(p), is = issues(p);
      const sub = [p.self ? t.me : '', p.online ? t.onT : t.offT, p.ver ? (behind(p) ? '⬆ ' : '') + 'v' + p.ver : '', fmt(t.sess, { n: p.sess.filter(s => !s.ghost).length })].filter(Boolean).join(' · ');
      const ac = p.online ? aiAcc(p, 'claude') : null, ag = p.online && p.ai && p.ai.list && p.ai.list.some(x => x.k === 'gpt' && (x.in || x.use)) ? aiAcc(p, 'gpt') : null;
      return `<button class="plr${p.online ? '' : ' off'}${sel.pc === p.key ? ' sel' : ''}" data-plk="${E(p.key)}"><span class="dt" style="background:${p.online ? '#22c55e' : '#6b7280'}"></span>
        <span class="nm"><b>${p.hub ? '⭐ ' : ''}${E(p.name)}</b><small>${E(sub)}</small>${ac ? `<small style="color:${ac.col}">🔑 Claude ${E(ac.tx)}${ag ? ` · <span style="color:${ag.col}">GPT ${E(ag.tx)}</span>` : ''}</small>` : ''}</span>
        <span class="bd">${a ? `<span style="color:#f472b6">${E(fmt(t.askN, { n: a }))}</span> ` : ''}${b ? `<span style="color:#fbbf24">${E(fmt(t.busyN, { n: b }))}</span> ` : ''}${E(is.map(x => x.ic).join(''))}</span></button>`;
    }).join('')).join('') : `<div class="cm-hint" style="padding:20px;text-align:center;font-size:14px">${E(t.none)}</div>`;
    d.querySelector('.db').scrollTop = sc0;
    d.querySelectorAll('[data-plk]').forEach(b => b.onclick = () => { const k = b.dataset.plk; plClose(); selectPc(k); centerOn(k); });
    d.querySelector('#cmapPlS').textContent = fmt(t.sum, { n: pcs.length, on: cnt('on') });
  }

  /* ── 고르기 ─────────────────────────────────────────────── */
  function selectPc(key) { sel = { pc: key, sids: [] }; hi = null; draw(); paintBar(); }
  function selectPlace(lan) { sel = { pc: null, sids: [], place: lan }; hi = null; groupRes = null; draw(); paintBar(); }
  /* ── 📍 장소(그룹) PC 한꺼번에: 모두 끄기 · 다시 시작 · 잠자기 · 꺼진 PC 모두 켜기 · 15초 안 취소 (2026-12-31 CEO 「그룹 컴퓨터들 동시에 끄기, 재부팅도」) */
  let groupRes = null;   // { a, ok:[이름], bad:[이름], ids:[pc], at }
  function placeBar(bar, pl) {
    const t = L(), others = pl.pcs.filter(p => !p.self), on = others.filter(p => p.online), off = others.filter(p => !p.online);
    const can = on.filter(p => p.canPower), cant = on.filter(p => !p.canPower), wk = off.filter(p => p.wake);
    let h = `<div class="hd">📍 ${E(pl.name)} <small>${E(fmt(t.grpSum, { n: others.length, on: on.length, off: off.length }))}${pl.pcs.some(p => p.self) ? ' · ' + E(t.grpSelf) : ''}</small></div>`;
    h += `<div class="cm-row"><span class="lb">${E(t.grpAll)}</span>${['shutdown', 'restart', 'sleep'].map(a => `<button class="warn" data-gpw="${a}"${can.length ? '' : ' disabled'}>${E(fmt(t.grp[a], { n: can.length }))}</button>`).join('')}
      <button class="pri" data-gwake="1"${wk.length ? '' : ' disabled'}>${E(fmt(t.grpWake, { n: wk.length }))}</button><button data-gname="1">${E(t.placeName)}</button></div>`;
    const inn = can.filter(p => p.ai && p.ai.claude + p.ai.gpt + p.ai.gemini > 0);
    h += `<div class="cm-row"><span class="lb">${E(t.aiLogin)}</span><span class="cm-hint">${E(fmt(t.grpAiSum, { n: inn.length, all: can.length }))}</span>
      <button class="pri" data-glogin="1"${can.length ? '' : ' disabled'}>${E(fmt(LGT().grpBtn, { n: can.length }))}</button><button class="warn" data-glogout="1"${inn.length ? '' : ' disabled'}>${E(fmt(t.grpLogout, { n: inn.length }))}</button></div>`;
    const old = on.filter(p => behind(p) && !idleOf(p)), T = SCT(), sIn = jobsData ? jobsData.sched.filter(x => pl.pcs.some(p => x.keys.includes(jkey(p)))) : [];
    const issP = pl.pcs.filter(p => issues(p).length);
    if (issP.length) h += `<div class="cm-row"><span class="lb">${E(T.issRow)}</span><span class="cm-hint" style="color:#fdba74;font-size:13px">${issP.map(p => E(p.name + ' ' + issues(p).map(x => x.ic).join(''))).join(' · ')}</span><button data-giss="1">${E(T.iss)}</button></div>`;
    h += `<div class="cm-row"><span class="lb">${E(T.pcRow)}</span><span class="cm-hint" style="font-size:13px">${E(sIn.length ? sIn.map(x => (x.on ? '' : '(' + T.off + ') ') + schedTxt(x)).join(' · ') : T.pcNone)}</span><button data-gsch="1"${pl.pcs.some(canSched) ? '' : ' disabled'}>${E(T.grpMake)}</button></div>`;
    h += `<div class="cm-row"><span class="lb">${E(UT().ver)}</span><span class="cm-hint">${E(old.length ? fmt(UT().oldN, { n: old.length, v: myVer() }) : fmt(UT().allSame, { v: myVer() }))}</span>${old.length ? `<button class="pri" data-gptu="1">${E(fmt(UT().updAll, { n: old.length }))}</button>` : ''}</div>`;
    if (cant.length) h += `<div class="cm-hint">${E(fmt(t.grpCant, { n: cant.map(p => p.name).join(', ') }))}</div>`;
    if (off.length && wk.length < off.length) h += `<div class="cm-hint">${E(fmt(t.grpNoMac, { n: off.filter(p => !p.wake).map(p => p.name).join(', ') }))}</div>`;
    const g = groupRes && groupRes.lan === pl.lan ? groupRes : null; const left = g ? Math.max(0, 15 - Math.round((Date.now() - g.at) / 1000)) : 0;
    if (g) {
      
      h += `<div class="cm-row"><span class="${g.bad.length ? '' : 'cm-hint'}" style="${g.bad.length ? 'color:#f87171' : 'color:#4ade80'}">${E(fmt(t.grpDone, { a: t.grpVerb[g.a], ok: g.ok.length, bad: g.bad.length }))}${g.bad.length ? ' — ' + E(g.bad.join(', ')) : ''}</span>
        ${(g.a === 'shutdown' || g.a === 'restart') && left > 0 && g.ok.length ? `<button data-gcancel="1">${E(fmt(t.grpCancel, { s: left }))}</button>` : ''}</div>`;
    }
    bar.innerHTML = h + aiRow(null); bindAi(bar, null);
    bar.querySelectorAll('[data-gpw]').forEach(b => b.onclick = () => groupPower(pl, can, b.dataset.gpw, b));
    const gw = bar.querySelector('[data-gwake]'); if (gw) gw.onclick = () => groupWake(pl, wk, gw);
    const gl = bar.querySelector('[data-glogout]'); if (gl) gl.onclick = () => aiLogout(inn, pl.name, gl, pl);
    const gi = bar.querySelector('[data-glogin]'); if (gi) gi.onclick = () => lgOpen(can.map(p => p.key));
    const gu = bar.querySelector('[data-gptu]'); if (gu) gu.onclick = () => ptUpdate(old, pl.name, gu);
    const gs = bar.querySelector('[data-gsch]'); if (gs) gs.onclick = () => scOpen('edit', { keys: pl.pcs.filter(canSched).map(p => p.key), direct: true });
    const gis = bar.querySelector('[data-giss]'); if (gis) gis.onclick = () => scOpen('iss');
    bar.querySelector('[data-gname]').onclick = () => renamePlace(pl);
    const gc = bar.querySelector('[data-gcancel]'); if (gc) gc.onclick = () => groupPower(pl, g.ids, 'cancel', gc);
    if (g && left > 0 && !groupTick) groupTick = setTimeout(() => { groupTick = null; barSig = ''; paintBar(); }, 1000);
  }
  let groupTick = null;
  /* 🔑 몇 번 계정이 로그인돼 있고 어느 것을 세션이 쓰는지 (2027-01-02 CEO 「어떤 컴퓨터가 몇 번째 AI 계정을 쓰는지, 로그인이 안 된 건지」) */
  const AIT = () => (typeof LANG !== 'undefined' && LANG === 'ko') ? { n: '{n}번', use: '세션 {s}개가 씀', out: '로그인 안 됨', need: '{n}번 로그인 안 됨 — 세션 {s}개가 기다림', old: '옛 PT — 업데이트하면 보여요', cnt: '{n}개 로그인됨', un: '?' }
    : { n: '#{n}', use: 'used by {s} session(s)', out: 'Not logged in', need: '#{n} not logged in — {s} session(s) waiting', old: 'Old PT — update to see', cnt: '{n} logged in', un: '?' };
  function aiAcc(p, kind) {   // → { tx, col, lines: [{ tx, sub }] }
    const a = p.ai, t = AIT();
    if (!a) return { tx: t.old, col: '#9ca3af', lines: [] };
    if (!a.list) { const c = a[kind] || 0; return c ? { tx: fmt(t.cnt, { n: c }), col: '#e5e7eb', lines: [] } : { tx: '⛔ ' + t.out, col: '#f87171', lines: [] }; }
    const l = a.list.filter(x => x.k === kind), ins = l.filter(x => x.in), need = l.filter(x => !x.in && x.use);
    const lines = ins.map(x => ({ tx: '✅ ' + fmt(t.n, { n: x.n }) + (x.use ? ' · ' + fmt(t.use, { s: x.use }) : ''), sub: x.email || '', use: x.use })).concat(need.map(x => ({ tx: '⚠ ' + fmt(t.need, { n: x.n, s: x.use }), warn: true })));
    const dim = l.filter(x => !x.in && !x.use).map(x => ({ tx: '⛔ ' + fmt(t.n, { n: x.n }) + ' ' + t.out, dim: true }));   // 등록만 돼 있고 로그인 안 된 계정 (아래 판에만)
    if (!lines.length && dim.length > 1) return { tx: '⛔ ' + t.out, col: '#f87171', lines: dim };
    if (lines.length) lines.push(...dim);
    if (!lines.length) return { tx: '⛔ ' + t.out, col: '#f87171', lines: [] };
    const sh = ins.map(x => fmt(t.n, { n: x.n }) + (x.use ? '●' : '')).join(' ');
    return { tx: (ins.length ? '✅ ' + sh : '') + (need.length ? (ins.length ? ' · ' : '') + '⚠ ' + need.map(x => fmt(t.n, { n: x.n })).join(' ') + ' ' + t.out : ''), col: need.length ? '#fbbf24' : '#4ade80', lines };
  }
  const aiTxt = a => ['Claude ' + a.claude, 'GPT ' + a.gpt, 'Gemini ' + a.gemini].filter((x, i) => [a.claude, a.gpt, a.gemini][i]).join(' · ');
  // 🔒 AI 로그아웃 — PC 하나 또는 장소 PC 모두. 돌고 있는 AI 세션이 닫히고 로그인 파일이 지워진다
  async function aiLogout(list, label, btn, pl) {
    const t = L();
    if (!confirm(fmt(list.length > 1 ? t.logoutQs : t.logoutQ, { n: label, c: list.length, names: list.map(p => p.name).join(', ') }))) return;
    bar_disable(true);
    const rs = await Promise.all(list.map(p => api('POST', p.self ? '/api/ai-logout' : '/peer/' + p.id + '/api/ai-logout', { kinds: ['claude', 'gpt', 'gemini'] }, 20000)
      .then(r => [p, r && r.ok, r]).catch(() => [p, false, null])));
    await api('POST', '/api/map/ai-forget', { ids: list.map(p => p.id).filter(Boolean) });
    const ok = rs.filter(x => x[1]), bad = rs.filter(x => !x[1]), closed = ok.reduce((s, x) => s + ((x[2] && x[2].closed) || []).length, 0);
    if (pl) groupRes = { lan: pl.lan, a: 'logout', ok: ok.map(x => x[0].name), bad: bad.map(x => x[0].name), ids: [], at: 0 };
    flashToast(fmt(t.logoutDone, { ok: ok.length, bad: bad.length, s: closed }) + (bad.length ? ' — ' + bad.map(x => x[0].name).join(', ') : ''));
    const m = await api('GET', '/api/map', null, 8000); if (m && m.me) data = m;
    barSig = ''; draw(); paintBar();
  }
  async function groupPower(pl, list, a, btn) {
    const t = L();
    if (a !== 'cancel' && !confirm(fmt(t.grpQ[a], { p: pl.name, n: list.length, names: list.map(p => p.name).join(', ') }))) return;
    bar_disable(true);
    const rs = await Promise.all(list.map(p => api('POST', '/peer/' + p.id + '/api/power', { action: a }, 15000).then(r => [p, r && r.ok]).catch(() => [p, false])));
    groupRes = { lan: pl.lan, a, ok: rs.filter(x => x[1]).map(x => x[0].name), bad: rs.filter(x => !x[1]).map(x => x[0].name), ids: rs.filter(x => x[1]).map(x => x[0]), at: a === 'cancel' ? 0 : Date.now() };
    flashToast(fmt(t.grpDone, { a: t.grpVerb[a], ok: groupRes.ok.length, bad: groupRes.bad.length }));
    bar_disable(false); barSig = ''; paintBar();
  }
  async function groupWake(pl, list, btn) {
    const t = L(); bar_disable(true);
    const rs = await Promise.all(list.map(p => api('POST', '/api/peers/' + p.id + '/wake', {}, 15000).then(r => [p, r && r.ok]).catch(() => [p, false])));
    groupRes = { lan: pl.lan, a: 'wake', ok: rs.filter(x => x[1]).map(x => x[0].name), bad: rs.filter(x => !x[1]).map(x => x[0].name), ids: [], at: 0 };
    flashToast(fmt(t.grpDone, { a: t.grpVerb.wake, ok: groupRes.ok.length, bad: groupRes.bad.length }));
    bar_disable(false); barSig = ''; paintBar();
  }
  function bar_disable(on) { const bar = root && root.querySelector('#cmapBar'); if (bar && on) bar.querySelectorAll('button').forEach(b => { b.disabled = true; }); }
  function selectSess(key, multi) {
    const pcKey = key.split(':')[0];
    if (multi) { sel.sids = sel.sids.includes(key) ? sel.sids.filter(x => x !== key) : sel.sids.concat(key); sel.pc = sel.sids.length ? pcKey : null; }
    else sel = { pc: pcKey, sids: [key] };
    hi = null; draw(); paintBar();
    const ta = root.querySelector('#cmapReq'); if (ta) ta.focus();
  }
  function focusEvent(h, fk, tk) {
    hi = { id: h.id, from: fk, to: tk }; openEv = h.id;
    if (h.to.sid) sel = { pc: h.to.m, sids: [tk] };
    draw(); paintBar(); paintInbox();
    const it = root.querySelector('.cm-ev[data-id="' + h.id + '"]'); if (it) it.scrollIntoView({ block: 'nearest' });
  }
  const sessByKey = k => { if (!layout) return null; for (const p of layout.M.pcs) { const s = p.sess.find(x => x.key === k); if (s) return s; } return null; };

  /* ── 아래 「고른 것」 판 — 버튼은 여기 한 곳에만 ─────────────────────── */
  let barSig = '';
  function paintBar(soft) {
    paintSide(); paintUpdAll();
    const bar = root && root.querySelector('#cmapBar'); if (!bar) return;
    const t = L(), M = layout && layout.M;
    const pc = M && sel.pc ? M.byKey.get(sel.pc) : null;
    const ss = sel.sids.map(sessByKey).filter(Boolean);
    const sig = JSON.stringify([sel, pc && [pc.online, pc.canPower, pc.wake, pc.hub, pc.sess.length, pc.ai, pc.ver, issues(pc).map(x => x.tx)], ptuRes && ptuRes.at, jobsData && [jobsData.sched, (jobsData.idle || []).map(e => [e.k, e.st, e.note])], ss.map(s => [s.busy, s.alive]), (data && data.prefs) || {}, aiScope,
      sel.place && M ? (M.places.find(x => x.lan === sel.place) || { pcs: [] }).pcs.map(p => [p.m, p.online, p.canPower, p.wake, p.ai, p.ver, issues(p).length]) : 0]);
    if (soft && sig === barSig) return;
    // 쓰던 요청 글은 다시 그려도 남긴다
    const keep = (bar.querySelector('#cmapReq') || {}).value || '';
    barSig = sig;
    if (!pc && sel.place && M) { const pl = M.places.find(x => x.lan === sel.place); if (pl) return placeBar(bar, pl); }
    if (!pc) { bar.innerHTML = `<div class="cm-hint">${E(t.pick)}</div>` + aiRow(null); bindAi(bar, null); return; }
    let h = `<div class="hd">${pc.online ? '🟢' : '⚫'} ${E(pc.name)} <small>${E(pc.place ? pc.place.name : '')}${ss.length ? ' · ' + ss.map(s => E(s.title)).join(', ') : ''}</small></div>`;
    if (ss.length) {
      h += `<div class="cm-row"><textarea id="cmapReq" placeholder="${E(t.sendPh)}"></textarea>
        <div style="display:flex;flex-direction:column;gap:6px"><button class="pri" id="cmapSend">${E(fmt(t.sendTo, { n: ss.length > 1 ? ss.length : clip(ss[0].title, 14) }))}</button>
        ${ss.length === 1 ? `<button id="cmapOpen">${E(t.open)}</button>` : ''}</div></div>`;
    }
    // PC 전원
    const pw = pc.online
      ? (pc.canPower ? ['shutdown', 'restart', 'sleep'].map(a => `<button class="warn" data-pw="${a}">${E(t[a])}</button>`).join('') : `<span class="cm-hint">${E(t.noPower)}</span>`)
      : (pc.wake ? `<button class="pri" data-wake="1">${E(t.wake)}</button>` : `<span class="cm-hint">${E(t.noMac)}</span>`);
    h += `<div class="cm-row"><span class="lb">PC</span>${pw}
      ${pc.self ? '' : `<button data-star="1">${E(pc.hub ? t.unstar : t.star)}</button>`}
      <button data-place="1">${E(t.placeName)}</button>${pc.online ? `<button data-new="1">${E(t.newSess)}</button>` : ''}</div>`;
    if (pc.online) {
      const a = pc.ai, n = a ? a.claude + a.gpt + a.gemini : 0;
      const acc = k => { const r = aiAcc(pc, k); return `<span style="display:inline-flex;flex-direction:column;gap:2px;font-size:13px;padding:4px 8px;border:1px solid #1f2937;border-radius:8px"><b style="font-size:12px;color:#9ca3af">${k === 'claude' ? 'Claude' : 'GPT'}</b>${r.lines.length ? r.lines.map(x => `<span style="color:${x.warn ? '#fbbf24' : x.dim ? '#9ca3af' : '#4ade80'}">${E(x.tx)}${x.sub ? ` <small style="color:#9ca3af">${E(x.sub)}</small>` : ''}</span>`).join('') : `<span style="color:${r.col}">${E(r.tx)}</span>`}</span>`; };
      h += `<div class="cm-row"><span class="lb">${E(t.aiLogin)}</span>${a ? acc('claude') + acc('gpt') : `<span class="cm-hint" style="color:#9ca3af">${E(t.aiOld)}</span>`}
        ${pc.self || pc.canPower ? `<button class="pri" data-login="1">${E(LGT().pcBtn)}</button>` : ''}${a && n && (pc.self || pc.canPower) ? `<button class="warn" data-logout="1">${E(t.logout)}</button>` : ''}${a && n && !pc.self && !pc.canPower ? `<span class="cm-hint">${E(t.noPower)}</span>` : ''}</div>`;
    }
    {   // ⚠ 상태 · ⏰ 예약 · 🕊 업데이트 대기
      const T = SCT(), is = issues(pc), sc0 = schedsOf(pc), iw = idleOf(pc);
      if (pc.online) h += `<div class="cm-row"><span class="lb">${E(T.issRow)}</span><span class="cm-hint" style="color:${is.length ? '#fdba74' : '#4ade80'};font-size:13px">${E(is.length ? is.map(x => x.ic + ' ' + x.tx).join(' · ') : T.issNone)}</span></div>`;
      if (iw) h += `<div class="cm-row"><span class="lb">${E(UT().ver)}</span><span class="cm-hint" style="color:#fbbf24;font-size:13px">${E(T.uWait + ' — ' + (T.uNote[iw.note] || T.uSt[iw.st] || ''))}</span><button data-ican1="1">${E(T.uCancel)}</button></div>`;
      if (canSched(pc)) h += `<div class="cm-row"><span class="lb">${E(T.pcRow)}</span><span class="cm-hint" style="font-size:13px">${E(sc0.length ? sc0.map(x => (x.on ? '' : '(' + T.off + ') ') + schedTxt(x)).join(' · ') : T.pcNone)}</span><button data-sch1="1">${E(T.pcMake)}</button></div>`;
    }
    if (pc.online && !pc.self && !idleOf(pc)) h += `<div class="cm-row"><span class="lb">${E(UT().ver)}</span><span class="cm-hint" style="color:${behind(pc) ? '#fbbf24' : '#4ade80'}">${E(!pc.ver ? UT().unk : behind(pc) ? fmt(UT().old1, { a: pc.ver, v: myVer() }) : fmt(UT().same, { a: pc.ver }))}</span>${behind(pc) ? `<button class="pri" data-ptu="1">${E(UT().upd)}</button>` : ''}</div>`;
    h += aiRow(pc);
    bar.innerHTML = h;
    const pu = bar.querySelector('[data-ptu]'); if (pu) pu.onclick = () => ptUpdate([pc], pc.name, pu);
    const s1 = bar.querySelector('[data-sch1]'); if (s1) s1.onclick = () => scOpen('edit', { keys: [pc.key], direct: true });
    const c1 = bar.querySelector('[data-ican1]'); if (c1) c1.onclick = async () => { c1.disabled = true; const r = await api('POST', '/api/map/idle-update/cancel', { ids: [jkey(pc)] }); if (r && r.idle) jobsData.idle = r.idle; barSig = ''; paintBar(); draw(); };
    const lo = bar.querySelector('[data-logout]'); if (lo) lo.onclick = () => aiLogout([pc], pc.name, lo);
    const li = bar.querySelector('[data-login]'); if (li) li.onclick = () => lgOpen([pc.key]);
    const ta = bar.querySelector('#cmapReq');
    if (ta) {
      ta.value = keep;
      ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendReq(ss); } };
      bar.querySelector('#cmapSend').onclick = () => sendReq(ss);
      const ob = bar.querySelector('#cmapOpen'); if (ob) ob.onclick = () => openSess(ss[0]);
    }
    bar.querySelectorAll('[data-pw]').forEach(b => b.onclick = () => power(pc, b.dataset.pw, b));
    const wb = bar.querySelector('[data-wake]'); if (wb) wb.onclick = () => wake(pc, wb);
    const sb = bar.querySelector('[data-star]'); if (sb) sb.onclick = () => star(pc);
    bar.querySelector('[data-place]').onclick = () => renamePlace(pc.place);
    const nb = bar.querySelector('[data-new]'); if (nb) nb.onclick = () => newSession(pc);
    bindAi(bar, pc);
  }
  // 🤖 사용할 AI — [이 PC | 모든 PC] · AI · 모델 · [지금 세션에 적용]
  function aiRow(pc) {
    const t = L(), scope = pc ? aiScope : 'all';
    const cur = (pc && ((data.prefs || {}).ai || {})[pc.m]) || { agent: 'claude', model: 'default' };
    const ags = [['claude', '🟣 Claude'], ['codex', '🟢 Codex (GPT)'], ['gemini', '🔵 Gemini']];
    return `<div class="cm-row" id="cmapAi"><span class="lb">${E(t.ai)}</span>
      ${pc ? `<button data-sc="one" class="${scope === 'one' ? 'on' : ''}">${E(t.aiScope1)}</button>` : ''}<button data-sc="all" class="${scope === 'all' ? 'on' : ''}">${E(t.aiScopeAll)}</button>
      <select id="cmapAg">${ags.map(([v, n]) => `<option value="${v}"${cur.agent === v ? ' selected' : ''}>${E(n)}</option>`).join('')}</select>
      <select id="cmapMd">${typeof modelOptionsFor === 'function' ? modelOptionsFor(cur.agent, cur.model) : '<option value="default">default</option>'}</select>
      <button id="cmapAiApply">${E(t.aiApply)}</button></div>`;
  }
  function bindAi(bar, pc) {
    const row = bar.querySelector('#cmapAi'); if (!row) return;
    const ag = row.querySelector('#cmapAg'), md = row.querySelector('#cmapMd');
    row.querySelectorAll('[data-sc]').forEach(b => b.onclick = () => { aiScope = b.dataset.sc; paintBar(); });
    const targets = () => (pc && aiScope === 'one') ? [pc] : layout.M.pcs.filter(p => p.online);
    const save = async () => {
      for (const p of targets()) await api('POST', '/api/map/prefs', { ai: { m: p.m, agent: ag.value, model: md.value } });
      const r = await api('GET', '/api/map'); if (r && r.prefs) data.prefs = r.prefs;
      flashToast(fmt(L().aiSaved, { n: targets().map(p => p.name).join(', ') }));
      barSig = ''; draw(); paintBar();
    };
    ag.onchange = () => { md.innerHTML = typeof modelOptionsFor === 'function' ? modelOptionsFor(ag.value, 'default') : ''; save(); };
    md.onchange = save;
    row.querySelector('#cmapAiApply').onclick = async () => {
      const tg = targets(), list = [].concat(...tg.map(p => p.sess.filter(s => !s.ghost && s.alive && /^(claude|codex|gemini)$/.test(s.agent))));
      if (!list.length) { flashToast(L().aiNone); return; }
      if (!confirm(fmt(L().aiApplyQ, { n: tg.map(p => p.name).join(', '), k: list.length, a: ag.options[ag.selectedIndex].text + (md.value !== 'default' ? ' ' + md.value : '') }))) return;
      const btn = row.querySelector('#cmapAiApply'); btn.disabled = true; btn.textContent = '…';
      let k = 0, b = 0;
      for (const s of list) {
        if (s.busy) { b++; continue; }
        let ok = true;
        if (s.agent !== ag.value) ok = typeof paneSetAgent === 'function' && panes.has(s.id) ? await paneSetAgent(s.id, ag.value) : !!((await api('PATCH', '/api/sessions/' + s.id, { agent: ag.value })) || {}).id;
        if (ok && md.value && md.value !== 'default' && md.value !== s.model) ok = typeof paneSetModel === 'function' && panes.has(s.id) ? await paneSetModel(s.id, md.value) : !!((await api('PATCH', '/api/sessions/' + s.id, { model: md.value })) || {}).id;
        if (ok) k++;
      }
      flashToast(fmt(L().aiDone, { k }) + (b ? fmt(L().aiSkip, { b }) : ''));
      btn.disabled = false; btn.textContent = L().aiApply; refresh();
    };
  }

  /* ── 하는 일 ─────────────────────────────────────────────── */
  async function sendReq(ss) {
    const ta = root.querySelector('#cmapReq'), text = (ta.value || '').trim(); if (!text) { ta.focus(); return; }
    const btn = root.querySelector('#cmapSend'); btn.disabled = true;
    let n = 0;
    for (const s of ss) { const r = await api('POST', '/api/voice', { to: s.id, text, ask: false, raw: true, via: 'map' }); if (r && r.ok) n++; else flashToast((r && r.say) || L().pwFail); }
    btn.disabled = false;
    if (n) { ta.value = ''; flashToast(fmt(L().sent, { n })); }
    refresh();
  }
  function openSess(s) {
    close();
    const p = typeof panes !== 'undefined' && panes.get(s.id);
    if (p) { p.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); try { p.term.focus(); } catch (e) {} p.el.classList.add('flash'); setTimeout(() => p.el.classList.remove('flash'), 1200); }
    else if (typeof reconcileSoon === 'function') reconcileSoon();
  }
  async function power(pc, a, btn) {
    if (!confirm(fmt(L().pwQ[a], { n: pc.name }))) return;
    btn.disabled = true;
    const r = await api('POST', pc.self ? '/api/power' : '/peer/' + pc.id + '/api/power', { action: a });
    btn.disabled = false;
    flashToast(r && r.ok ? fmt(L().pwDone, { n: pc.name }) : L().pwFail + (r && r.error ? ' (' + r.error + ')' : ''));
  }
  async function wake(pc, btn) {
    btn.disabled = true; btn.textContent = '…';
    const r = await api('POST', '/api/peers/' + pc.id + '/wake');
    btn.disabled = false; btn.textContent = L().wake;
    flashToast(r && r.ok ? fmt(L().wakeSent, { n: pc.name, v: r.via.map(v => v || L().thisPc).join(', ') }) : L().pwFail);
  }
  async function star(pc) {
    const cur = new Set((data.prefs || {}).stars || []);
    if (cur.has(pc.m)) cur.delete(pc.m); else cur.add(pc.m);
    const r = await api('POST', '/api/map/prefs', { stars: [...cur] }); if (r && r.prefs) data.prefs = r.prefs;
    fitted = false; barSig = ''; draw(); paintBar();
  }
  async function renamePlace(pl) {
    if (!pl || pl.lan.startsWith('?')) return;
    const n = prompt(L().placeQ, pl.name); if (n == null) return;
    const r = await api('POST', '/api/map/prefs', { place: { lan: pl.lan, name: n } }); if (r && r.prefs) data.prefs = r.prefs;
    barSig = ''; draw(); paintBar();
  }
  // ＋ 세션: 늘 쓰던 [＋세션] 창을 그 PC 로 · 그 PC 의 기본 AI 로 맞춰서 연다
  async function newSession(pc) {
    const ai = ((data.prefs || {}).ai || {})[pc.m];
    close();
    if (typeof ADD_PEER !== 'undefined') ADD_PEER = pc.self ? '' : pc.id;
    if (typeof openAdd === 'function') await openAdd();
    if (ai) {
      const ag = document.getElementById('addAgent'), md = document.getElementById('addModel');
      if (ag) { ag.value = ai.agent; if (typeof onAddAgentChange === 'function') onAddAgentChange(); }
      if (md && ai.model) { if (typeof syncAddModelList === 'function') syncAddModelList(); md.value = ai.model; }
    }
  }

  /* ── 오른쪽 「들어온 요청」 ───────────────────────────────────── */
  function whoOf(end) { const t = L(); return end.who === 'me' ? '🙋 ' + t.me : end.who === 'voice' ? '🎙 ' + t.voice : (end.title || end.sid || '?'); }
  function ago(ts) { const s = Math.max(0, (Date.now() - ts) / 1000); return s < 60 ? Math.round(s) + 's' : s < 3600 ? Math.round(s / 60) + 'm' : Math.round(s / 3600) + 'h'; }
  let inboxSig = '';
  /* 💬 고른 PC 의 AI 에게 요청 (2026-12-31 CEO 「관제 지도에서 고른 컴퓨터에게 AI 요청 — 코드 진행은 말고 과정·결과·의견 같은 답만,
     오른쪽 들어온 요청 칸에 요청 적는 곳 · 요청 내역(재발송 · 복사), 빈 곳을 누르면 원래대로, 글씨 2 크게 · 크기 조절」).
     답은 그 세션의 대화 기록(노트 모드와 같은 /book)에서 AI 가 쓴 글만 — 도구 실행 · 코드 블록은 뺀다. */
  const AS = {
    ko: { rsT: '끌어서 폭 바꾸기', fsUp: '글씨 크게', fsDn: '글씨 작게', to: '보낼 세션', back: '들어온 요청 보기', ph: '이 PC 의 AI 에게 요청…  (Enter 보내기 · Shift+Enter 줄바꿈)',
      send: '보내기', resend: '재발송', copy: '복사', copied: '복사했어요', sent: '보냈어요', resendQ: '이 요청을 다시 보낼까요?', run: '⏳ 일하는 중', steps: '단계 {n}', wait: '보냄 · 답 기다리는 중',
      code: '〔코드 {n}줄 — 생략〕', noSess: '이 PC 에 열린 세션이 없어요. 아래 판의 「＋ 이 PC 에 세션」으로 먼저 만드세요.', off: '이 PC 가 꺼져 있어요.', none: '아직 요청이 없어요. 아래에 적어 보내 보세요.',
      share: '그 PC 가 이 PC 에게 이 세션을 안 줬어요 — 그 PC 의 ⚙ 설정에서 「줄 세션」을 고르면 보여요.', unsup: '이 세션(Gemini · Shell)은 답 기록을 못 읽어요 — 보내기는 돼요.', load: '불러오는 중…', fail: '못 불러왔어요 — 다시 시도 중', busy: '일하는 중', more: '이전 요청 더 보기', noAns: '답이 없어요 — 앞 답이 끝나는 순간에 들어가 묻혔을 수 있어요. 「재발송」을 눌러 보세요.' },
    en: { rsT: 'Drag to resize', fsUp: 'Bigger text', fsDn: 'Smaller text', to: 'Session', back: 'Back to incoming', ph: 'Ask this PC\'s AI…  (Enter send · Shift+Enter new line)',
      send: 'Send', resend: 'Resend', copy: 'Copy', copied: 'Copied', sent: 'Sent', resendQ: 'Send this request again?', run: '⏳ Working', steps: 'step {n}', wait: 'Sent · waiting for the answer',
      code: '〔{n} lines of code — hidden〕', noSess: 'No open session on this PC. Make one with "+ Session on this PC" below.', off: 'This PC is off.', none: 'No requests yet. Type one below.',
      share: 'That PC has not given this PC this session — pick it in "sessions to give" in that PC\'s ⚙ settings.', unsup: 'Answers of this session (Gemini · Shell) cannot be read — sending works.', load: 'Loading…', fail: 'Could not load — retrying', busy: 'working', more: 'Show earlier requests', noAns: 'No answer — it may have arrived just as the previous answer finished. Try "Resend".' },
  };
  const AT = () => (L() === KO ? AS.ko : AS.en);
  let ask = { pc: null, sid: '', poll: null, sig: '', last: 15, pend: [], listSig: '' };
  const askPick = {};   // PC 마다 마지막으로 고른 세션
  function askStop() { if (ask.poll) clearInterval(ask.poll); ask.poll = null; }
  function sideInit() {
    const side = root.querySelector('#cmapSide');
    const z = parseFloat(localStorage.getItem('pt_cmap_z')) || 1.15, w = parseInt(localStorage.getItem('pt_cmap_w'), 10) || 400;
    root.style.setProperty('--cmz', z); root.style.setProperty('--cmsw', Math.max(300, Math.min(900, w)) + 'px');
    side.addEventListener('click', e => { const b = e.target.closest('[data-fs]'); if (!b) return;
      const nz = Math.round(Math.max(0.85, Math.min(2, (parseFloat(getComputedStyle(root).getPropertyValue('--cmz')) || 1.15) + (+b.dataset.fs) * 0.1)) * 100) / 100;
      root.style.setProperty('--cmz', nz); localStorage.setItem('pt_cmap_z', nz); });
    const rs = root.querySelector('#cmapRs');
    rs.addEventListener('pointerdown', e => {
      e.preventDefault(); rs.setPointerCapture(e.pointerId); rs.classList.add('on');
      const mv = ev => { const nw = Math.max(300, Math.min(Math.min(900, innerWidth - 300), innerWidth - ev.clientX)); root.style.setProperty('--cmsw', nw + 'px'); };
      const upf = () => { rs.classList.remove('on'); rs.removeEventListener('pointermove', mv); rs.removeEventListener('pointerup', upf); localStorage.setItem('pt_cmap_w', parseInt(getComputedStyle(root).getPropertyValue('--cmsw'), 10)); };
      rs.addEventListener('pointermove', mv); rs.addEventListener('pointerup', upf);
    });
  }
  const cleanReq = s => String(s || '').replace(/^\[PowerTerminal: request from the AI of session "[^"]*"(?: on PC "[^"]*")?\.[^\]]*\]\s*/, '').trim();
  function cleanAns(s) {
    const t = AT();
    return E(String(s || '').replace(/```[^\n]*\n([\s\S]*?)(```|$)/g, (_, body) => '\u0000' + body.split('\n').filter(Boolean).length + '\u0001').trim())
      .replace(/\u0000(\d+)\u0001/g, (_, n) => `<span class="cd">${E(fmt(t.code, { n }))}</span>`);
  }
  function askSessions(pc) { return pc.sess.filter(s => !s.ghost && s.id); }
  function paintSide() {
    if (!root) return;
    const side = root.querySelector('#cmapSide'), ib = root.querySelector('#cmapIb'), box = root.querySelector('#cmapAsk'); if (!side || !box) return;
    const M = layout && layout.M, pc = M && sel.pc ? M.byKey.get(sel.pc) : null;
    if (!pc) { if (!box.hidden) { box.hidden = true; ib.hidden = false; side.classList.remove('asking'); askStop(); ask.pc = null; ask.sig = ''; } return; }
    const t = AT(), ss = askSessions(pc);
    const fromSel = sel.sids.map(sessByKey).find(s => s && s.id);
    if (fromSel) askPick[pc.key] = fromSel.id;
    let sid = askPick[pc.key] && ss.some(s => s.id === askPick[pc.key]) ? askPick[pc.key] : '';
    if (!sid) { const pick = ss.find(s => !s.busy && (s.agent === 'claude' || s.agent === 'codex')) || ss.find(s => s.agent === 'claude' || s.agent === 'codex') || ss[0]; sid = pick ? pick.id : ''; if (sid) askPick[pc.key] = sid; }   // 한 번 정하면 그 세션 그대로 (일하는 중이 돼도 안 바뀐다)
    const sig = JSON.stringify([pc.key, pc.online, sid, ss.map(s => [s.id, s.title])]);   // 일하는 중 · 쉬는 중은 다시 그리지 않는다 (쓰던 글 · 보던 자리 유지)
    box.hidden = false; ib.hidden = true; side.classList.add('asking');
    if (sig === ask.sig) return;
    const keepText = ask.pc === pc.key ? ((box.querySelector('#cmapAskT') || {}).value || '') : '';
    if (ask.pc !== pc.key || ask.sid !== sid) { ask.last = 15; ask.listSig = ''; ask.pend = []; }
    ask.sig = sig; ask.pc = pc.key; ask.sid = sid; ask.listSig = '';
    box.innerHTML = `<div class="ah"><b>💬 ${E(pc.name)}</b><span class="cm-sp"></span><button class="cm-fs" data-fs="-1" title="${E(t.fsDn)}">A−</button><button class="cm-fs" data-fs="1" title="${E(t.fsUp)}">A+</button><button class="cm-x" id="cmapAskX" title="${E(t.back)}" style="width:28px;height:28px;font-size:14px">✕</button></div>
      ${ss.length ? `<div class="ar">${E(t.to)}<select id="cmapAskS">${ss.map(s => `<option value="${E(s.id)}"${s.id === sid ? ' selected' : ''}>${E(s.title)}${s.agent && s.agent !== 'claude' ? ' · ' + E(agentLabel(s.agent)) : ''}${s.busy ? ' · ' + E(t.busy) : ''}</option>`).join('')}</select></div>` : ''}
      <div class="al" id="cmapAskL"><div class="nt">${E(!pc.online ? t.off : !ss.length ? t.noSess : t.load)}</div></div>
      ${ss.length ? `<div class="ai"><textarea id="cmapAskT" placeholder="${E(t.ph)}"></textarea><button class="pri" id="cmapAskGo">${E(t.send)}</button></div>` : ''}`;
    box.querySelector('#cmapAskX').onclick = () => { sel = { pc: null, sids: [] }; hi = null; draw(); paintBar(); paintInbox(); };
    const se = box.querySelector('#cmapAskS'); if (se) se.onchange = () => { askPick[pc.key] = se.value; ask.sig = ''; paintSide(); };
    const ta = box.querySelector('#cmapAskT');
    if (ta) { ta.value = keepText; ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); askSend(ta.value); } }; box.querySelector('#cmapAskGo').onclick = () => askSend(ta.value); }
    askStop();
    if (pc.online && sid) { askLoad(); ask.poll = setInterval(askLoad, 3000); }
  }
  async function askSend(text) {
    text = String(text || '').trim(); const t = AT(), sid = ask.sid; if (!text || !sid) return;
    const go = root.querySelector('#cmapAskGo'); if (go) go.disabled = true;
    const r = await api('POST', '/api/voice', { to: sid, text, ask: false, raw: true, via: 'map' });
    if (go) go.disabled = false;
    if (r && r.ok) { const ta = root.querySelector('#cmapAskT'); if (ta && ta.value.trim() === text) ta.value = ''; ask.pend.push({ text, at: Date.now() }); ask.listSig = ''; flashToast(t.sent); askLoad(); refresh(); }
    else flashToast((r && r.say) || L().pwFail);
  }
  async function askLoad() {
    const sid = ask.sid, box = root && root.querySelector('#cmapAskL'); if (!box || !sid) return;
    const t = AT();
    let r = null; try { r = await api('GET', '/api/sessions/' + encodeURIComponent(sid) + '/book?last=' + ask.last, null, 15000); } catch (e) {}
    if (!root || ask.sid !== sid) return;
    if (!r || r.error) { const msg = r && /not_shared/.test(JSON.stringify(r)) ? t.share : t.fail; if (ask.listSig !== msg) { ask.listSig = msg; box.innerHTML = `<div class="nt">${E(msg)}</div>`; } return; }
    const turns = (r.turns || []);
    ask.pend = ask.pend.filter(p => !turns.some(x => x.ts >= p.at - 15000 && cleanReq(x.req).replace(/\s+/g, '').includes(p.text.replace(/\s+/g, '').slice(0, 30))) && Date.now() - p.at < 600000);
    const sig = JSON.stringify([r.unsupported, r.busy, r.total, turns.map(x => [x.ts, x.ans.length, x.tools]), ask.pend.length]);
    if (sig === ask.listSig) return; ask.listSig = sig;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    const tm = ts => ts ? new Date(ts).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
    let h = r.start > 0 ? `<div style="text-align:center;margin:6px 0"><button id="cmapAskMore">${E(t.more)}</button></div>` : '';
    if (r.unsupported) h += `<div class="nt">${E(t.unsup)}</div>`;
    turns.forEach((x, i) => {
      const lastRun = r.busy && i === turns.length - 1;
      h += `<div class="q">${E(cleanReq(x.req))}</div><div class="qm">${E(tm(x.ts))}<button data-rs="${i}">${E(t.resend)}</button><button data-cp="${i}">${E(t.copy)}</button></div>`;
      if (x.ans) h += `<div class="a${lastRun ? ' run' : ''}">${cleanAns(x.ans)}${lastRun ? '\n\n' + E(t.run) + (x.tools ? ' · ' + E(fmt(t.steps, { n: x.tools })) : '') : ''}</div>`;
      else if (lastRun) h += `<div class="a run">${E(t.run)}${x.tools ? ' · ' + E(fmt(t.steps, { n: x.tools })) : ''}</div>`;
      else if (i === turns.length - 1 && Date.now() - (x.ts || 0) > 20000) h += `<div class="a" style="color:#9ca3af">${E(t.noAns)}</div>`;
    });
    for (const p of ask.pend) h += `<div class="q">${E(p.text)}</div><div class="a run">${E(t.wait)}</div>`;
    if (!turns.length && !ask.pend.length && !r.unsupported) h += `<div class="nt">${E(t.none)}</div>`;
    box.innerHTML = h;
    if (near || !box.dataset.done) { box.scrollTop = box.scrollHeight; box.dataset.done = '1'; }
    box.querySelectorAll('[data-cp]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(cleanReq(turns[+b.dataset.cp].req)); flashToast(t.copied); } catch (e) {} });
    box.querySelectorAll('[data-rs]').forEach(b => b.onclick = () => { const q = cleanReq(turns[+b.dataset.rs].req); if (confirm(t.resendQ + '\n\n' + q.slice(0, 300))) askSend(q); });
    const mo = box.querySelector('#cmapAskMore'); if (mo) mo.onclick = () => { ask.last = Math.min(200, ask.last + 15); ask.listSig = ''; box.dataset.done = ''; askLoad(); };
  }
  /* ⏰ 예약 · 🕊 일 끝나면 업데이트 · ⚠ 살펴볼 PC (2027-01-01 CEO 「ai 로그아웃 및 컴퓨터 종료 예약기능」 · 「로그인 안 된 컴퓨터, 뭐가 없는 컴퓨터, 진행이 막힌 컴퓨터」)
     서버: peers.js /api/map/jobs · /api/map/sched · /api/map/pt-update {whenIdle} — 이 PC(메인) 가 시각을 재고 지금 있는 단추와 같은 요청을 보낸다. */
  const SCS = {
    ko: { btn: '예약', btnT: 'AI 로그아웃 · 끄기 · 다시 시작을 정한 시각에 — 전체 · 장소 · 한 대씩', title: '⏰ 예약', newB: '＋ 새 예약', edit: '고치기', del: '🗑 지우기', delQ: '이 예약을 지울까요?\n\n{s}', runNow: '▶ 지금 실행', runQ: '지금 바로 실행할까요?\n\n{s}',
      none: '아직 예약이 없어요. 「＋ 새 예약」 으로 만드세요.', on: '켬', off: '끔', next: '다음: {t}', noNext: '다음 실행 없음', last: '지난 실행', runs: '최근 실행', save: '저장', back: '← 목록', close: '닫기',
      what: '할 일', when: '시각', rep: '반복', pcs: 'PC', wait: '일하는 중이면 끝날 때까지 기다림 (최대 60분 — 그 뒤엔 그대로 실행)',
      acts: [['lo-off', '🔒 AI 로그아웃 → 끄기'], ['off', '⏻ 끄기만'], ['lo', '🔒 AI 로그아웃만'], ['restart', '↻ 다시 시작'], ['sleep', '🌙 잠자기']],
      reps: [['once', '한 번'], ['all', '매일'], ['wk', '평일'], ['we', '주말']], days: ['일', '월', '화', '수', '목', '금', '토'],
      onceAt: '한 번 · {d}', every: '매일', wkd: '평일', wke: '주말', all: '모두', place: '이 장소 모두', me: '이 PC',
      cant: '「끄기·로그아웃 허용」 을 안 준 PC 는 고를 수 없어요: {n}', mainOn: '이 PC(메인) 가 그 시각에 켜져 있어야 실행돼요. 꺼진 PC 는 건너뛰어요.', selfOff: '이 PC 도 고르면 다른 PC 를 다 보낸 뒤 마지막에 이 PC 를 꺼요.',
      loNote: 'AI 로그아웃을 하면 다음에 켤 때 🔑 AI 로그인을 다시 해야 해요. 학생이 쓰는 PC 에 권해요.',
      err: { time: '시각을 정해 주세요', keys: 'PC 를 하나 이상 골라 주세요', what: '할 일을 골라 주세요' },
      st: { wait: '차례 기다림', busy: '⏳ 일 끝나길 기다리는 중', idle: '⏳ 쉬는 중 확인', logout: '🔒 로그아웃 중', power: '⏻ 보내는 중', ok: '✅', fail: '❌', skip: '⚫ 꺼져 있어 건너뜀', cancel: '취소함' },
      errs: { offline: '꺼져 있어요', share: '그 PC 가 허용을 안 했어요', send: '못 보냈어요', no_pc: '연결 목록에 없어요', restart: '이 PC 가 다시 켜져 끊겼어요', windows_only: '윈도우만 돼요', too_fast: '너무 빨라요' },
      waited: '60분 기다려도 일하는 중이라 그대로 했어요', cancelRun: '남은 것 취소', today: '오늘', tomorrow: '내일', saved: '⏰ 예약을 저장했어요', started: '▶ 실행을 시작했어요',
      pcRow: '예약', pcNone: '이 PC 가 든 예약 없음', pcMake: '⏰ 이 PC 예약', grpMake: '⏰ 이 장소 예약', grpN: '예약 {n}개',
      // 🕊 일 끝나면 업데이트
      uTitle: '⬆ PT 업데이트 — {who}', uHow: '어떻게 올릴까요?', uIdle: '🕊 일 끝나면 업데이트 (추천)', uNow: '⬆ 지금 바로',
      uIdleD: '그 PC 의 AI 가 모두 쉬는 중이 45초 이어지는 순간에 다시 켜요. 일하는 PC 는 기다려요 (12시간 안에 안 쉬면 안 해요).',
      uNowD: '지금 바로 다시 켜요. 일하던 AI 는 1~2분 끊겨요.', uAfter: '다시 켜지면 세션이 다시 열려요 — Claude 는 하던 일을 이어서 하고, GPT 는 다시 시켜야 해요. 그 PC 가 이 PC 에게 「전부」를 줬어야 돼요.',
      uBusy: '일하는 중 {n}', uAsk: '선택 기다림 {n}', uFree: '쉬는 중', uQueued: '🕊 {n}대 — 일이 끝나면 하나씩 업데이트해요', uWait: '🕊 업데이트 대기', uWaitT: '일이 끝나면 업데이트할 PC — 눌러서 보기 · 취소',
      uNote: { busy: '일하는 중이라 기다려요', ask: '선택 기다림이라 기다려요', off: '꺼져 있어요', idle: '쉬는 중 — 곧 업데이트', unk: '확인 중', others: '다른 PC 먼저' },
      uSt: { wait: '기다리는 중', sending: '보내는 중', sent: '✅ 업데이트 보냄', fail: '❌ 못 보냄', expired: '⌛ 12시간 안에 안 쉬어 안 함', cancel: '취소함' },
      uCancel: '취소', uCancelAll: '기다리는 것 모두 취소', uList: '🕊 일 끝나면 업데이트',
      // ⚠ 살펴볼 PC
      iss: '살펴볼 PC', issT: '로그인 안 됨 · AI 프로그램 없음 · 선택 기다림 · 멈춘 듯한 PC', issN: '⚠ {n}', issTitle: '⚠ 살펴볼 PC', issNone: '✅ 문제 없음', issRow: '상태',
      noAi: 'AI 프로그램(Claude · GPT) 없음', noGit: 'git 없음', noLogin: 'AI 로그인 안 됨', ask: '선택 기다림 {n}', stuck: '{m}분째 화면 그대로 {n}', go: '보기' },
    en: { btn: 'Schedule', btnT: 'AI logout · shut down · restart at a set time — all, by place, or one', title: '⏰ Schedules', newB: '＋ New schedule', edit: 'Edit', del: '🗑 Delete', delQ: 'Delete this schedule?\n\n{s}', runNow: '▶ Run now', runQ: 'Run it right now?\n\n{s}',
      none: 'No schedules yet. Make one with "＋ New schedule".', on: 'On', off: 'Off', next: 'Next: {t}', noNext: 'No next run', last: 'Last run', runs: 'Recent runs', save: 'Save', back: '← List', close: 'Close',
      what: 'What', when: 'Time', rep: 'Repeat', pcs: 'PCs', wait: 'If AI is working, wait until it finishes (up to 60 min — then run anyway)',
      acts: [['lo-off', '🔒 AI logout → shut down'], ['off', '⏻ Shut down only'], ['lo', '🔒 AI logout only'], ['restart', '↻ Restart'], ['sleep', '🌙 Sleep']],
      reps: [['once', 'Once'], ['all', 'Every day'], ['wk', 'Weekdays'], ['we', 'Weekends']], days: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'],
      onceAt: 'Once · {d}', every: 'Every day', wkd: 'Weekdays', wke: 'Weekends', all: 'All', place: 'Whole place', me: 'This PC',
      cant: 'PCs that have not allowed "shutdown & logout" cannot be chosen: {n}', mainOn: 'This (main) PC must be on at that time. PCs that are off are skipped.', selfOff: 'If this PC is chosen, it goes last, after all the others.',
      loNote: 'After an AI logout you need 🔑 AI login again next time. Good for PCs students use.',
      err: { time: 'Set a time', keys: 'Choose at least one PC', what: 'Choose what to do' },
      st: { wait: 'queued', busy: '⏳ waiting for work to finish', idle: '⏳ checking it stays idle', logout: '🔒 logging out', power: '⏻ sending', ok: '✅', fail: '❌', skip: '⚫ off — skipped', cancel: 'cancelled' },
      errs: { offline: 'off', share: 'that PC has not allowed it', send: 'could not send', no_pc: 'not linked', restart: 'this PC restarted', windows_only: 'Windows only', too_fast: 'too fast' },
      waited: 'Still working after 60 min — ran anyway', cancelRun: 'Cancel the rest', today: 'today', tomorrow: 'tomorrow', saved: '⏰ Schedule saved', started: '▶ Started',
      pcRow: 'Schedule', pcNone: 'No schedule includes this PC', pcMake: '⏰ Schedule this PC', grpMake: '⏰ Schedule this place', grpN: '{n} schedules',
      uTitle: '⬆ Update PT — {who}', uHow: 'How?', uIdle: '🕊 Update when idle (recommended)', uNow: '⬆ Right now',
      uIdleD: 'Restarts each PC the moment all its AI has been idle for 45 s. Busy PCs wait (skipped if not idle within 12 h).',
      uNowD: 'Restarts now. Working AI pauses for 1–2 min.', uAfter: 'Sessions reopen after the restart — Claude carries on, GPT needs asking again. That PC must give this PC "All".',
      uBusy: 'working {n}', uAsk: 'waiting for a choice {n}', uFree: 'idle', uQueued: '🕊 {n} — each updates when its work is done', uWait: '🕊 Update waiting', uWaitT: 'PCs that update when idle — click to see or cancel',
      uNote: { busy: 'working — waiting', ask: 'waiting for a choice — waiting', off: 'off', idle: 'idle — updating soon', unk: 'checking', others: 'other PCs first' },
      uSt: { wait: 'waiting', sending: 'sending', sent: '✅ update sent', fail: '❌ not sent', expired: '⌛ not idle within 12 h', cancel: 'cancelled' },
      uCancel: 'Cancel', uCancelAll: 'Cancel all waiting', uList: '🕊 Update when idle',
      iss: 'PCs to check', issT: 'Not logged in · no AI program · waiting for a choice · looks stuck', issN: '⚠ {n}', issTitle: '⚠ PCs to check', issNone: '✅ No problems', issRow: 'Status',
      noAi: 'No AI program (Claude · GPT)', noGit: 'No git', noLogin: 'Not logged into AI', ask: 'Waiting for a choice {n}', stuck: 'Screen unchanged {m} min {n}', go: 'Show' },
  };
  const SCT = () => (L() === KO ? SCS.ko : SCS.en);
  const jkey = p => p.self ? 'self' : p.id;
  let jobsData = null, jobsAt = 0;
  async function jobsLoad(force) {
    if (!force && Date.now() - jobsAt < 5000) return false;
    jobsAt = Date.now();
    const j = await api('GET', '/api/map/jobs', null, 8000);
    if (j && Array.isArray(j.sched)) { jobsData = j; return true; }
    return false;
  }
  const idleOf = p => jobsData && (jobsData.idle || []).find(e => e.k === jkey(p) && (e.st === 'wait' || e.st === 'sending'));
  const schedsOf = p => jobsData ? (jobsData.sched || []).filter(s => s.keys.includes(jkey(p))) : [];
  // ⚠ 살펴볼 것 — 켜진 PC 만. 옛 PT 는 모르는 칸(null)을 건너뛴다
  const STUCK_MIN = 20;
  function issues(p) {
    if (!p.online) return [];
    const t = SCT(), out = [], tl = p.tools;
    if (tl && tl.claude === false && tl.codex === false) out.push({ ic: '📦', tx: t.noAi });
    else if (tl && tl.git === false) out.push({ ic: '📦', tx: t.noGit });
    if (p.ai && p.ai.claude + p.ai.gpt + p.ai.gemini === 0) out.push({ ic: '🔑', tx: t.noLogin });
    else if (p.ai && p.ai.list) for (const x of p.ai.list.filter(x => !x.in && x.use)) out.push({ ic: '🔑', tx: (x.k === 'gpt' ? 'GPT ' : x.k === 'gemini' ? 'Gemini ' : 'Claude ') + fmt(AIT().n, { n: x.n }) + ' ' + AIT().out });   // 세션이 쓰는 계정이 로그인 안 됨
    const live = p.sess.filter(s => !s.ghost && s.alive);
    const ask = live.filter(s => s.ask).length; if (ask) out.push({ ic: '✋', tx: fmt(t.ask, { n: ask }) });
    const stuck = live.filter(s => s.busy && (s.quiet || 0) > STUCK_MIN * 60000).length; if (stuck) out.push({ ic: '⏸', tx: fmt(t.stuck, { n: stuck, m: STUCK_MIN }) });
    return out;
  }
  const schedTxt = s => { const t = SCT(), a = t.acts.find(x => x[0] === actOf(s)); return s.time + ' · ' + daysTxt(s) + ' · ' + (a ? a[1] : ''); };
  const actOf = s => s.logout ? (s.power === 'shutdown' ? 'lo-off' : 'lo') : s.power === 'shutdown' ? 'off' : s.power;
  function daysTxt(s) {
    const t = SCT(), d = s.days || [];
    if (!d.length) { const m = /^(\d+)-(\d+)-(\d+)$/.exec(s.date || ''); return fmt(t.onceAt, { d: m ? (L() === KO ? (+m[2]) + '월 ' + (+m[3]) + '일' : m[2] + '/' + m[3]) : '' }); }
    const k = d.join(''); if (k === '0123456') return t.every; if (k === '12345') return t.wkd; if (k === '06') return t.wke;
    return d.map(i => t.days[i]).join('·');
  }
  function whenTxt(ts) {
    if (!ts) return SCT().noNext;
    const d = new Date(ts), n = new Date(), t = SCT(), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const same = (a, b) => a.toDateString() === b.toDateString(), tm = new Date(n); tm.setDate(tm.getDate() + 1);
    const day = same(d, n) ? t.today : same(d, tm) ? t.tomorrow : (L() === KO ? (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + t.days[d.getDay()] + ')' : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + t.days[d.getDay()]);
    return day + ' ' + hm;
  }

  /* ── 창 (#cmapTpl 을 같이 쓴다 · data-sc) — ✕ · Esc 는 한 단계 뒤로 (고치기 → 목록 → 닫힘) */
  let sc = null;   // { view:'list'|'edit'|'upd'|'iss', f: 고치는 값, up: { list, who } }
  function scShell(title, body, foot) {
    let d = root.querySelector('#cmapTpl');
    if (d && !d.dataset.sc) d.remove(), d = null;
    if (!d) { d = document.createElement('div'); d.id = 'cmapTpl'; d.dataset.sc = '1'; root.appendChild(d); d.addEventListener('click', e => { if (e.target === d) scBack(); }); }
    const sc0 = d.querySelector('.db') ? d.querySelector('.db').scrollTop : 0;
    d.innerHTML = `<div class="dl" style="width:min(760px,100%)"><div class="dh"><b>${E(title)}</b><button class="cm-x" id="cmapScX" title="${E(SCT().close)}">✕</button></div>
      <div class="db">${body}</div><div class="df">${foot}</div></div>`;
    d.querySelector('.db').scrollTop = sc0;
    d.querySelector('#cmapScX').onclick = scBack;
    return d;
  }
  function scClose() { if (sc && sc.poll) clearInterval(sc.poll); sc = null; const d = root && root.querySelector('#cmapTpl'); if (d && d.dataset.sc) d.remove(); }
  function scBack() { if (!sc) return; if (sc.view === 'edit' && !sc.direct) { sc.view = 'list'; return scPaint(); } scClose(); }
  async function scOpen(view, opt) {
    plClose(); lgClose(); jnClose(); if (tpl) tplClose();
    if (sc && sc.poll) clearInterval(sc.poll);
    sc = Object.assign({ view: view || 'list' }, opt || {});
    sc.poll = setInterval(async () => { if (sc && (sc.view === 'list' || sc.view === 'iss') && await jobsLoad(true)) scPaint(); }, 3000);
    await jobsLoad(true);
    if (sc && sc.view === 'list' && !(jobsData && jobsData.sched.length) && !(jobsData && jobsData.idle.some(e => e.st === 'wait'))) { sc.view = 'edit'; sc.direct = true; }
    if (sc && sc.view === 'edit' && !sc.f) sc.f = newForm(opt && opt.keys);
    scPaint();
  }
  const canSched = p => p.self || p.canPower;
  function newForm(keys, s) {
    const cand = allPcs().filter(canSched);
    if (s) return { id: s.id, act: actOf(s), time: s.time, days: (s.days || []).slice(), once: !(s.days || []).length, sel: new Set(s.keys.filter(k => cand.some(p => jkey(p) === k))), wait: s.wait !== false, on: s.on };
    return { act: 'lo-off', time: '22:00', days: [0, 1, 2, 3, 4, 5, 6], once: false, sel: new Set((keys || []).map(k => { const p = allPcs().find(x => x.key === k); return p && canSched(p) ? jkey(p) : ''; }).filter(Boolean)), wait: true };
  }
  function scPaint() {
    if (!sc || !root) return;
    if (sc.view === 'edit') return scPaintEdit();
    if (sc.view === 'upd') return upPaint();
    if (sc.view === 'iss') return issPaint();
    const t = SCT(), J = jobsData || { sched: [], runs: [], idle: [] };
    const rows = J.sched.slice().sort((a, b) => (b.on - a.on) || ((a.next || 9e15) - (b.next || 9e15))).map(s => {
      const last = J.runs.filter(r => r.sid === s.id).slice(-1)[0];
      return `<div class="tl" style="flex-wrap:wrap"><div class="nm"><div style="font-size:15px;font-weight:700">${E(schedTxt(s))}</div>
        <div class="cm-hint" style="font-size:13px">${E(s.names.length > 5 ? s.names.slice(0, 5).join(', ') + ' +' + (s.names.length - 5) : s.names.join(', '))} · ${E(s.on ? fmt(t.next, { t: whenTxt(s.next) }) : t.off)}${s.wait ? ' · ⏳' : ''}</div>
        ${last ? `<div class="cm-hint" style="font-size:13px">${E(t.last)}: ${E(whenTxt(last.at))} — ${E(runSum(last))}</div>` : ''}</div>
        <span class="tg"><button data-son="${E(s.id)}" class="${s.on ? 'on' : ''}">${E(t.on)}</button><button data-soff="${E(s.id)}" class="${s.on ? '' : 'on'}" style="${s.on ? '' : 'background:#374151;border-color:#9ca3af'}">${E(t.off)}</button></span>
        <button data-srun="${E(s.id)}">${E(t.runNow)}</button><button data-sed="${E(s.id)}">${E(t.edit)}</button><button class="warn" data-sdel="${E(s.id)}">${E(t.del)}</button></div>`;
    }).join('');
    const runs = J.runs.slice(-6).reverse().map(r => `<div class="tl" style="flex-direction:column;align-items:stretch;gap:4px"><div style="display:flex;gap:8px;align-items:center"><b style="flex:1">${E(whenTxt(r.at))} · ${E(schedTxt(r))}</b>${!r.done ? `<button data-rcan="${E(r.id)}">${E(t.cancelRun)}</button>` : ''}</div>
      <div class="cm-hint" style="font-size:13px;line-height:1.7">${r.steps.map(x => E(x.name) + ' ' + E(stepTxt(x))).join(' · ')}</div></div>`).join('');
    const iw = J.idle.filter(e => e.st === 'wait' || e.st === 'sending'), idone = J.idle.filter(e => !(e.st === 'wait' || e.st === 'sending')).slice(-8).reverse();
    const idle = iw.length || idone.length ? `<div class="cm-row" style="margin-top:6px"><b style="font-size:15px">${E(t.uList)}</b><span class="cm-sp" style="flex:1"></span>${iw.length ? `<button data-icanall="1">${E(t.uCancelAll)}</button>` : ''}</div>
      ${iw.map(e => `<div class="tl"><div class="nm"><b>${E(e.name)}</b> <span class="cm-hint" style="font-size:13px">— ${E(t.uSt[e.st] || e.st)}${e.note ? ' · ' + E(t.uNote[e.note] || e.note) : ''} · ${E(whenTxt(e.at))}</span></div><button data-ican="${E(e.k)}">${E(t.uCancel)}</button></div>`).join('')}
      ${idone.map(e => `<div class="cm-hint" style="font-size:13px">${E(e.name)} — ${E(t.uSt[e.st] || e.st)}${e.err ? ' (' + E(t.errs[e.err] || e.err) + ')' : ''} · ${E(whenTxt(e.end || e.at))}</div>`).join('')}` : '';
    const d = scShell(t.title, (rows || `<div class="cm-hint" style="font-size:14px">${E(t.none)}</div>`) + (runs ? `<b style="font-size:15px;margin-top:6px">${E(t.runs)}</b>` + runs : '') + idle + `<div class="cm-hint">${E(t.mainOn)}</div>`,
      `<button id="cmapScC">${E(t.close)}</button><button class="pri" id="cmapScN">${E(t.newB)}</button>`);
    d.querySelector('#cmapScC').onclick = scClose;
    d.querySelector('#cmapScN').onclick = () => { sc.f = newForm(null); sc.view = 'edit'; sc.direct = false; scPaint(); };
    const S = id => J.sched.find(x => x.id === id);
    d.querySelectorAll('[data-son],[data-soff]').forEach(b => b.onclick = async () => { const id = b.dataset.son || b.dataset.soff; const r = await api('POST', '/api/map/sched/' + id + '/toggle', { on: !!b.dataset.son }); if (r && r.sched) jobsData.sched = r.sched; scPaint(); paintJobs(); });
    d.querySelectorAll('[data-sed]').forEach(b => b.onclick = () => { sc.f = newForm(null, S(b.dataset.sed)); sc.view = 'edit'; sc.direct = false; scPaint(); });
    d.querySelectorAll('[data-sdel]').forEach(b => b.onclick = async () => { const s = S(b.dataset.sdel); if (!s || !confirm(fmt(t.delQ, { s: schedTxt(s) }))) return; const r = await api('DELETE', '/api/map/sched/' + s.id); if (r && r.sched) jobsData.sched = r.sched; scPaint(); paintJobs(); });
    d.querySelectorAll('[data-srun]').forEach(b => b.onclick = async () => { const s = S(b.dataset.srun); if (!s || !confirm(fmt(t.runQ, { s: schedTxt(s) + '\n' + s.names.join(', ') }))) return; b.disabled = true; const r = await api('POST', '/api/map/sched/' + s.id + '/run', {}); flashToast(r && r.ok ? t.started : t.errs.send); await jobsLoad(true); scPaint(); });
    d.querySelectorAll('[data-rcan]').forEach(b => b.onclick = async () => { b.disabled = true; await api('POST', '/api/map/runs/' + b.dataset.rcan + '/cancel', {}); await jobsLoad(true); scPaint(); });
    d.querySelectorAll('[data-ican]').forEach(b => b.onclick = async () => { b.disabled = true; const r = await api('POST', '/api/map/idle-update/cancel', { ids: [b.dataset.ican] }); if (r && r.idle) jobsData.idle = r.idle; scPaint(); paintJobs(); });
    const ia = d.querySelector('[data-icanall]'); if (ia) ia.onclick = async () => { ia.disabled = true; const r = await api('POST', '/api/map/idle-update/cancel', {}); if (r && r.idle) jobsData.idle = r.idle; scPaint(); paintJobs(); };
  }
  const stepTxt = x => { const t = SCT(); return (t.st[x.st] || x.st) + (x.err ? ' ' + (t.errs[x.err] || x.err) : '') + (x.waited ? ' (' + t.waited + ')' : ''); };
  const runSum = r => { const ok = r.steps.filter(x => x.st === 'ok').length, bad = r.steps.filter(x => /^(fail|skip)$/.test(x.st)).length; return '✅ ' + ok + (bad ? ' · ❌ ' + bad : '') + (r.done ? '' : ' · ⏳'); };
  function scPaintEdit() {
    const t = SCT(), f = sc.f, all = allPcs(), cand = all.filter(canSched), cant = all.filter(p => !canSched(p));
    const gm = new Map(); for (const p of cand) { const n = (p.place && p.place.name) || '?'; if (!gm.has(n)) gm.set(n, []); gm.get(n).push(p); }
    const ck = (on, attr, label) => `<label class="jck"><input type="checkbox" ${attr}${on ? ' checked' : ''}> ${E(label)}</label>`;
    const repK = f.once ? 'once' : (k => k === '0123456' ? 'all' : k === '12345' ? 'wk' : k === '06' ? 'we' : '')(f.days.join(''));
    const selfOn = f.sel.has('self') && /off|restart|sleep/.test(f.act) && f.act !== 'lo';
    const body = `<div class="cm-row"><span class="lb">${E(t.what)}</span><span class="tg" style="flex-wrap:wrap">${t.acts.map(([k, n]) => `<button data-act="${k}" class="${f.act === k ? 'on' : ''}">${E(n)}</button>`).join('')}</span></div>
      ${/lo/.test(f.act) ? `<div class="cm-hint" style="padding-left:90px">${E(t.loNote)}</div>` : ''}
      <div class="cm-row"><span class="lb">${E(t.when)}</span><input type="time" id="cmapScTime" value="${E(f.time)}" style="font-size:16px;padding:8px 10px;border-radius:8px;border:1px solid #374151;background:#111827;color:#f3f4f6;width:auto"></div>
      <div class="cm-row"><span class="lb">${E(t.rep)}</span><span class="tg">${t.reps.map(([k, n]) => `<button data-rep="${k}" class="${repK === k ? 'on' : ''}">${E(n)}</button>`).join('')}</span>
        ${f.once ? '' : `<span class="tg">${t.days.map((n, i) => `<button data-day="${i}" class="${f.days.includes(i) ? 'on' : ''}" style="min-width:40px">${E(n)}</button>`).join('')}</span>`}</div>
      <div class="cm-row"><span class="lb">${E(t.pcs)}</span>${ck(cand.length && cand.every(p => f.sel.has(jkey(p))), 'data-sca="1"', t.all)}</div>
      ${[...gm.entries()].map(([n, l]) => `<div class="jgrp"><div class="cm-row">${ck(l.every(p => f.sel.has(jkey(p))), `data-scg="${E(n)}"`, '📍 ' + n + ' — ' + t.place)}</div>
        <div class="cm-row" style="padding-left:18px">${l.map(p => ck(f.sel.has(jkey(p)), `data-scp="${E(jkey(p))}"`, p.name + (p.self ? ' ★ ' + t.me : '') + (p.online ? '' : ' ⚫'))).join('')}</div></div>`).join('')}
      ${cant.length ? `<div class="cm-hint">${E(fmt(t.cant, { n: cant.map(p => p.name).join(', ') }))}</div>` : ''}
      <label class="jck"><input type="checkbox" id="cmapScWait"${f.wait ? ' checked' : ''}> ${E(t.wait)}</label>
      <div class="cm-hint">${E(t.mainOn)}${selfOn ? ' ' + E(t.selfOff) : ''}</div><div class="cm-hint" id="cmapScErr" style="color:#f87171"></div>`;
    const d = scShell(t.title, body, `<button id="cmapScB">${E(sc.direct ? t.close : t.back)}</button><button class="pri" id="cmapScS"${f.sel.size ? '' : ' disabled'}>${E(t.save)} (${f.sel.size})</button>`);
    const tm = d.querySelector('#cmapScTime'); tm.oninput = () => { f.time = tm.value; };
    d.querySelector('#cmapScWait').onchange = e => { f.wait = e.target.checked; };
    d.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { f.act = b.dataset.act; scPaint(); });
    d.querySelectorAll('[data-rep]').forEach(b => b.onclick = () => { const k = b.dataset.rep; f.once = k === 'once'; if (!f.once) f.days = k === 'all' ? [0, 1, 2, 3, 4, 5, 6] : k === 'wk' ? [1, 2, 3, 4, 5] : [0, 6]; scPaint(); });
    d.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { const i = +b.dataset.day; f.days = f.days.includes(i) ? f.days.filter(x => x !== i) : f.days.concat(i).sort(); if (!f.days.length) f.once = true; scPaint(); });
    const a = d.querySelector('[data-sca]'); if (a) a.onchange = () => { cand.forEach(p => a.checked ? f.sel.add(jkey(p)) : f.sel.delete(jkey(p))); scPaint(); };
    d.querySelectorAll('[data-scg]').forEach(i => i.onchange = () => { (gm.get(i.dataset.scg) || []).forEach(p => i.checked ? f.sel.add(jkey(p)) : f.sel.delete(jkey(p))); scPaint(); });
    d.querySelectorAll('[data-scp]').forEach(i => i.onchange = () => { i.checked ? f.sel.add(i.dataset.scp) : f.sel.delete(i.dataset.scp); scPaint(); });
    d.querySelector('#cmapScB').onclick = scBack;
    d.querySelector('#cmapScS').onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true;
      const lo = /lo/.test(f.act), power = { 'lo-off': 'shutdown', off: 'shutdown', lo: '', restart: 'restart', sleep: 'sleep' }[f.act];
      const r = await api('POST', '/api/map/sched', { id: f.id, time: f.time, days: f.once ? [] : f.days, keys: [...f.sel], logout: lo, power, wait: f.wait, on: f.on !== false });
      if (!r || !r.ok) { btn.disabled = false; d.querySelector('#cmapScErr').textContent = (r && t.err[r.error]) || t.errs.send; return; }
      jobsData.sched = r.sched; flashToast(t.saved); paintJobs();
      if (sc.direct) { sc.direct = false; } sc.view = 'list'; sc.f = null; scPaint();
    };
  }

  // ⬆ 업데이트 방법 고르기 (🕊 일 끝나면 · ⬆ 지금 바로)
  function upOpen(list, who) { scOpen('upd', { up: { list, who } }); }
  function upPaint() {
    const t = SCT(), { list, who } = sc.up;
    const rows = list.map(p => { const b = p.sess.filter(s => !s.ghost && s.alive && s.busy).length, a = p.sess.filter(s => !s.ghost && s.alive && s.ask).length;
      return `<div class="cm-hint" style="font-size:14px;color:#e5e7eb">${E(p.name)} <span style="color:#9ca3af">v${E(p.ver || '?')} → ${E(myVer())}</span> · <span style="color:${b || a ? '#fbbf24' : '#4ade80'}">${E(b ? fmt(t.uBusy, { n: b }) : a ? fmt(t.uAsk, { n: a }) : t.uFree)}</span></div>`; }).join('');
    const body = `${rows}<b style="font-size:15px;margin-top:6px">${E(t.uHow)}</b>
      <div class="tl" style="flex-direction:column;align-items:stretch;gap:6px"><b style="font-size:15px">① ${E(t.uIdle)}</b><div class="cm-hint" style="font-size:13px">${E(t.uIdleD)}</div></div>
      <div class="tl" style="flex-direction:column;align-items:stretch;gap:6px"><b style="font-size:15px">② ${E(t.uNow)}</b><div class="cm-hint" style="font-size:13px">${E(t.uNowD)}</div></div>
      <div class="cm-hint">${E(t.uAfter)}</div>`;
    const d = scShell(fmt(t.uTitle, { who }), body, `<button id="cmapUpC">${E(t.close)}</button><button class="warn" id="cmapUpN">${E(t.uNow)}</button><button class="pri" id="cmapUpI">${E(t.uIdle)}</button>`);
    d.querySelector('#cmapUpC').onclick = scClose;
    const go = async (whenIdle, btn) => {
      d.querySelectorAll('.df button').forEach(b => { b.disabled = true; });
      const r = await api('POST', '/api/map/pt-update', { ids: list.map(p => jkey(p)), whenIdle }, 30000);
      const rs = (r && r.results) || [], bad = rs.filter(x => !x.ok);
      if (whenIdle) { flashToast(fmt(t.uQueued, { n: rs.length - bad.length }) + (bad.length ? '\n' + bad.map(x => '❌ ' + (x.name || x.id)).join('\n') : '')); await jobsLoad(true); scClose(); barSig = ''; paintBar(); draw(); return; }
      ptuRes = { at: Date.now(), rs };
      const u = UT(); flashToast(fmt(u.done, { ok: rs.length - bad.length, bad: bad.length }) + (bad.length ? '\n' + bad.map(x => '❌ ' + (x.name || x.id) + ' — ' + (u.err[x.err] || x.err)).join('\n') : ''));
      scClose(); barSig = ''; paintBar(); setTimeout(refresh, 3000);
    };
    d.querySelector('#cmapUpN').onclick = e => go(false, e.currentTarget);
    d.querySelector('#cmapUpI').onclick = e => go(true, e.currentTarget);
  }

  // ⚠ 살펴볼 PC 목록
  function issPaint() {
    const t = SCT(), list = allPcs().map(p => [p, issues(p)]).filter(x => x[1].length);
    const body = list.length ? list.map(([p, is]) => `<div class="tl"><div class="nm"><b>${E(p.name)}</b> <span class="cm-hint">${E((p.place && p.place.name) || '')}</span>
        <div style="font-size:14px;color:#fdba74;margin-top:2px">${is.map(x => E(x.ic + ' ' + x.tx)).join(' · ')}</div></div><button data-isgo="${E(p.key)}">${E(t.go)}</button></div>`).join('')
      : `<div class="cm-hint" style="font-size:14px">${E(t.issNone)}</div>`;
    const d = scShell(t.issTitle, body, `<button id="cmapIsC">${E(t.close)}</button>`);
    d.querySelector('#cmapIsC').onclick = scClose;
    d.querySelectorAll('[data-isgo]').forEach(b => b.onclick = () => { const k = b.dataset.isgo; scClose(); selectPc(k); });
  }
  // 위 줄: ⏰ 예약 n · ⚠ n · 🕊 대기
  function paintJobs() {
    if (!root) return;
    const t = SCT(), b = root.querySelector('#cmapSchBtn'), ib = root.querySelector('#cmapIssBtn');
    if (b) { const n = jobsData ? jobsData.sched.filter(s => s.on).length : 0; b.className = n ? 'on' : ''; b.querySelector('.tx').textContent = t.btn + (n ? ' ' + n : ''); }
    if (ib && layout) { const n = allPcs().filter(p => issues(p).length).length; ib.hidden = !n; if (n) ib.querySelector('.tx').textContent = fmt(t.issN, { n }).replace('⚠ ', ''); }
  }
  /* ⬆ 옛 PT 를 메인과 같은 버전으로 (peers.js /api/map/pt-update → 그 PC 의 /api/reboot → start.bat 이 최신을 받아 다시 켬) */
  const US = {
    ko: { ver: 'PT 버전', same: '{a} — 메인과 같아요', old1: '{a} → 메인 {v}', unk: '확인 중…', upd: '⬆ PT 업데이트', updAll: '⬆ 모두 PT 업데이트 ({n})', oldN: '옛 버전 {n}대 (메인 {v})', allSame: '모두 메인과 같아요 ({v})',
      top: '⬆ 옛 PT {n}대', topT: '연결된 PC 중 메인보다 옛 PT — 눌러서 모두 업데이트', everyone: '옛 PT 인 PC 모두',
      coming: '⏳ 업데이트 — 다시 켜지는 중', gone: '⚠ 업데이트 뒤 안 켜짐 — 그 PC 에서 PT 를 다시 켜 주세요', q: '{who} — PT 를 다시 켜서 메인과 같은 최신 버전({v})으로 올릴까요?\n\n· 대상: {n}\n· 그 PC 에서 일하던 AI 는 잠깐 끊기고, PT 가 다시 켜지면 세션이 다시 열려요 (1~2분).\n· 그 PC 가 이 PC 에게 「전부」를 줬어야 돼요.',
      done: 'PT 업데이트: ✅ {ok}대 시작 · ❌ {bad}대 — 1~2분 뒤 새 버전으로 다시 나타나요', err: { share: '그 PC 가 이 PC 에게 「전부」를 안 줬어요', offline: '꺼져 있어요', send: '못 보냈어요', no_pc: '연결 목록에 없어요' } },
    en: { ver: 'PT version', same: '{a} — same as main', old1: '{a} → main {v}', unk: 'checking…', upd: '⬆ Update PT', updAll: '⬆ Update PT on all ({n})', oldN: '{n} on an older version (main {v})', allSame: 'All same as main ({v})',
      top: '⬆ {n} old PT', topT: 'Linked PCs running an older PT than main — click to update all', everyone: 'all PCs with an old PT',
      coming: '⏳ Updating — restarting', gone: '⚠ Did not come back — start PT on that PC', q: '{who} — restart PT and update to the main PC\'s version ({v})?\n\n· PCs: {n}\n· AI working there pauses briefly; sessions reopen when PT is back (1–2 min).\n· That PC must give this PC "All".',
      done: 'PT update: ✅ {ok} started · ❌ {bad} — they come back on the new version in 1–2 min', err: { share: 'that PC has not given this PC "All"', offline: 'off', send: 'could not send', no_pc: 'not linked' } },
  };
  const UT = () => (L() === KO ? US.ko : US.en);
  const myVer = () => (data && data.me && data.me.ver) || '';
  const vnum = v => String(v || '').split('.').map(n => parseInt(n, 10) || 0);
  const vlt = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
  const behind = p => !p.self && !!p.ver && !!myVer() && vlt(p.ver, myVer());
  let ptuRes = null;
  // 업데이트를 보낸 PC 가 꺼짐으로 보이면: 3분까지는 「다시 켜지는 중」, 그 뒤엔 「안 돌아옴」 (start.bat 으로 안 켠 PT 는 75 로 꺼진 채 남는다)
  const ptuGone = p => { const r = ptuRes && ptuRes.rs.find(x => x.ok && x.id === p.id); if (!r) return ''; const m = (Date.now() - ptuRes.at) / 60000; return m < 3 ? UT().coming : m < 60 ? UT().gone : ''; };
  function paintUpdAll() {
    const b = root && root.querySelector('#cmapUpdAll'); if (!b || !layout) return;
    const n = layout.M.pcs.filter(p => p.online && behind(p) && !idleOf(p)).length, w = jobsData ? (jobsData.idle || []).filter(e => e.st === 'wait' || e.st === 'sending').length : 0;
    b.hidden = !n && !w;
    if (n) { b.className = 'warn'; b.title = UT().topT; b.dataset.w = ''; b.innerHTML = `<span class="ic">⬆</span><span class="tx">${E(fmt(UT().top, { n }).replace('⬆ ', ''))}</span>`; }
    else if (w) { b.className = ''; b.title = SCT().uWaitT; b.dataset.w = '1'; b.innerHTML = `<span class="ic">🕊</span><span class="tx">${E(SCT().uWait.replace('🕊 ', '') + ' ' + w)}</span>`; }
  }
  async function ptUpdate(list, who, btn) {
    const t = UT(); if (!list.length) return;
    return upOpen(list, who);   // 🕊 일 끝나면 · ⬆ 지금 바로 고르기 (아래는 옛 길 — 안 씀)
    if (btn) btn.disabled = true;
    const r = await api('POST', '/api/map/pt-update', { ids: list.map(p => p.id) }, 30000);
    if (btn) btn.disabled = false;
    const rs = (r && r.results) || [], bad = rs.filter(x => !x.ok);
    ptuRes = { at: Date.now(), rs };
    flashToast(fmt(t.done, { ok: rs.length - bad.length, bad: bad.length }) + (bad.length ? '\n' + bad.map(x => '❌ ' + (x.name || x.id) + ' — ' + (t.err[x.err] || x.err)).join('\n') : ''));
    barSig = ''; paintBar(); setTimeout(refresh, 3000);
  }
  function paintInbox() {
    const box = root && root.querySelector('#cmapList'); if (!box || !data) return;
    const t = L(), evs = (data.events || []).slice().reverse();
    const act = evs.filter(h => h.st === 'sent' || h.st === 'work' || h.st === 'queued');
    root.querySelectorAll('[data-ib]').forEach(b => b.classList.toggle('on', b.dataset.ib === inboxMode));
    root.querySelector('#cmapCnt').textContent = act.length ? '· ' + act.length + ' ' + t.active : '';
    const list = inboxMode === 'active' ? (act.length ? act : evs.slice(0, 8)) : evs;
    const sig = JSON.stringify([inboxMode, openEv, hi && hi.id, list.map(h => [h.id, h.st, h.ans ? 1 : 0]), Math.floor(Date.now() / 30000)]);
    if (sig === inboxSig) return; inboxSig = sig;
    if (!list.length) { box.innerHTML = `<div class="cm-empty">${E(t.empty)}</div>`; return; }
    box.innerHTML = list.map(h => {
      const st = h.st || 'lost', isOpen = openEv === h.id;
      return `<div class="cm-ev${isOpen ? ' open' : ''}${hi && hi.id === h.id ? ' hi' : ''}" data-id="${E(h.id)}">
        <div class="r1"><span class="chip" style="background:${COLOR[st] || COLOR.lost}">${E(t.st[st] || st)}</span>
        <span class="who">${E(whoOf(h.from))}${h.from.pc ? ' <small style="color:#9ca3af;font-weight:400">' + E(h.from.pc) + '</small>' : ''} → ${E(h.to.title || h.to.sid)} <small style="color:#9ca3af;font-weight:400">${E(h.to.pc || '')}</small></span>
        <span class="tm">${E(fmt(t.ago, { t: ago(h.at) }))}</span></div>
        <div class="tx">${E(h.text)}</div>${isOpen && h.ans ? `<div class="an"><b>${E(t.ans)}</b>\n${E(h.ans)}</div>` : ''}</div>`;
    }).join('');
    box.querySelectorAll('.cm-ev').forEach(it => it.onclick = () => {
      const h = (data.events || []).find(x => x.id === it.dataset.id); if (!h) return;
      if (openEv === h.id && hi && hi.id === h.id) { openEv = null; hi = null; draw(); paintInbox(); return; }
      focusEvent(h, h.from.m + ':' + h.from.sid, h.to.m + ':' + h.to.sid);
    });
  }

  const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const agentIcon = a => ({ claude: '🟣', codex: '🟢', gemini: '🔵', shell: '🔷', custom: '⚙' }[a] || '•');
  const agentLabel = a => ({ claude: 'Claude', codex: 'GPT', gemini: 'Gemini', shell: 'Shell', custom: 'Custom' }[a] || a);

  window.ptControlMap = { open, close, isOpen: () => !!root };
  css();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureBtn); else ensureBtn();
  setTimeout(ensureBtn, 1500);
})();
