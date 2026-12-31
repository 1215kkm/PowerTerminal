#!/usr/bin/env node
// PowerTerminal 🧭 도우미 — 모든 AI 세션에 꽂히는 MCP 도구 (stdio, 의존성 없음).
// AI 가 "사용자가 할 일" 순서를 넘기면 PT 가 받아서, 도우미 앱(바탕화면 위 포인터·말풍선)과
// PT 브라우저 창 안 표시로 한 단계씩 짚어 주고, 사용자가 그대로 하면 체크한다.
'use strict';
const PORT = Number(process.env.PT_PORT) || 7777;
const SID = process.env.PT_SID || '';

const STEP = {
  type: 'object',
  properties: {
    text: { type: 'string', description: 'What the user should do, one short sentence in the user\'s language (e.g. "로그인 버튼을 누르세요")' },
    url: { type: 'string', description: 'Web step: full URL of the page this step happens on. PowerTerminal opens it once (in the user\'s own browser, or in its browser window) when the step starts.' },
    label: { type: 'string', description: 'Web step: visible text of the element to point at (button / link text, or the field\'s label / placeholder). ALWAYS give it for web steps — ' +
                                           'in the user\'s own browser the element is found by this text only.' },
    selector: { type: 'string', description: 'Web step: CSS selector of the element (optional extra; only used in the PowerTerminal browser window)' },
    browser: { type: 'string', enum: ['user', 'pt'], description: 'Web step: where the user does it. Default: the user\'s own browser, unless the page is already open in the PowerTerminal browser window. ' +
                                                                  'Use pt only when the step needs the PowerTerminal browser window (e.g. an account logged in only there).' },
    window: { type: 'string', description: 'Desktop step: part of the title of the program window (e.g. "메모장", "Visual Studio Code")' },
    control: { type: 'string', description: 'Desktop step: name of the button / menu / field inside that window as screen readers see it (usually its visible text)' },
    done: { type: 'string', enum: ['click', 'type', 'url', 'window', 'manual'],
            description: 'How PowerTerminal knows the step is finished: click = the user clicks the pointed element (default when there is a target); ' +
                         'type = the user types into the pointed web field; url = a browser tab reaches a URL containing `until`; ' +
                         'window = a window whose title contains `until` appears; manual = the user presses "Done" (default when there is no target)' },
    until: { type: 'string', description: 'For done=url (part of the URL) or done=window (part of the window title)' }
  },
  required: ['text'],
  additionalProperties: false
};

const TOOLS = [
  {
    name: 'show_guide',
    description: 'Show the user an on-screen, step-by-step guide (PowerTerminal "도우미"). Use it when the user asks what to do / how to use ' +
      'something you built or set up, asks for a walkthrough, or says 도우미·안내·사용 순서·뭐 해야 돼. A pointer and a speech bubble move to each ' +
      'step\'s target on the desktop or inside the user\'s browser, and each step is checked off when the user does it, then the next one is shown. ' +
      'Give concrete targets: for web steps url + label (the visible text; selector optional), for desktop programs window + control. ' +
      'The pointer appears ONLY if that exact text is visible on the user\'s screen at the moment the step starts, so: copy the text exactly as the screen shows it (do not paraphrase or translate); ' +
      'if something must be clicked or chosen first to reveal the target (a menu, a tab, a radio option, a dialog), make that its own earlier step; ' +
      'do not assume a page, dialog or login you opened yourself is open on the user\'s screen — start from a url and what is visible right after it loads. ' +
      'If the user says nothing is pointed at, call guide_status: it marks the steps whose target was not on the screen. ' +
      'Steps the user does elsewhere (phone, paper) get no target and are checked with "Done". Keep 3–12 steps, one action each, in order. ' +
      'Do not perform the steps yourself — the user does them, unless the user ticks a step in the PowerTerminal guide card: that sends you a request ' +
      'to do that step on the real screen, and you call guide_step_done when it is done. Calling it again replaces this session\'s guide.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'What the guide is for, short (e.g. "새 결제 화면 써 보기")' },
        steps: { type: 'array', items: STEP, minItems: 1, maxItems: 40 }
      },
      required: ['title', 'steps'],
      additionalProperties: false
    }
  },
  {
    name: 'guide_status',
    description: 'See how far the user got in this session\'s guide (which steps are checked, which one is current).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'guide_step_done',
    description: 'Check off one step of this session\'s guide (1-based number) after YOU did it on the real screen — used when the user ticked the step ' +
      'in the PowerTerminal guide card and asked you to apply it. Only call it once you have confirmed the step really took effect on screen.',
    inputSchema: { type: 'object', properties: { step: { type: 'integer', minimum: 1, description: 'Step number, 1 = first step' } }, required: ['step'], additionalProperties: false }
  },
  {
    name: 'list_sessions',
    description: 'List the other PowerTerminal AI sessions you can hand work to: the ones on this PC and the ones other PCs connected to this PowerTerminal have shared. ' +
      'Each line shows the id to pass to ask_session, the title, which PC it is on, its AI and whether it is working now. ' +
      'Use it when the user asks you to have another session / another computer do something, or to split work across PCs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'ask_session',
    description: 'Send a request to another PowerTerminal AI session (on this PC or on a connected PC) and get its answer back. ' +
      'The other AI receives it as a normal user request, marked as coming from you, does the work in its own folder and computer, and its final answer is returned to you in full. ' +
      'Write the request so it stands on its own: that AI does not see this conversation. ' +
      'If it is still working when the wait runs out you get pending + a job id: call session_result to keep waiting (or do other work and check later). ' +
      'If that session is busy, the request waits until its current work is done. Do not send to your own session.',
    inputSchema: {
      type: 'object',
      properties: {
        session: { type: 'string', description: 'Session id from list_sessions (e.g. "ab12cd" or, for another PC, "x1y2pc~ab12cd"); an exact or partial title also works if it is unique' },
        text: { type: 'string', description: 'The request, in the language that AI is used in (up to ~8000 characters)' },
        wait: { type: 'boolean', description: 'Wait for the answer (default true). false = just send it and return at once.' }
      },
      required: ['session', 'text'],
      additionalProperties: false
    }
  },
  {
    name: 'session_result',
    description: 'Keep waiting for the answer to a request sent with ask_session that came back pending.',
    inputSchema: {
      type: 'object',
      properties: { job: { type: 'string', description: 'The job id ask_session returned' }, session: { type: 'string', description: 'The same session id you passed to ask_session' } },
      required: ['job', 'session'],
      additionalProperties: false
    }
  },
  {
    name: 'clear_guide',
    description: 'Remove this session\'s guide from the screen.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  }
];

async function call(pathname, body) {
  const r = await fetch('http://127.0.0.1:' + PORT + pathname, {
    method: body ? 'POST' : 'GET',
    // 사용자 지정 헤더 — PT 브라우저 속 웹페이지가 이 주소를 몰래 부르지 못하게(CORS 사전 확인에 걸린다)
    headers: { 'Content-Type': 'application/json', 'X-PT-Guide': '1' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000)
  });
  return r.json();
}

/* 🤝 다른 세션·다른 PC 의 AI 에게 일 시키기 (CEO 2026-12-29 "컴퓨터 여러 대를 연결해서 일시키려고"). PT 의 말로 시키기 입구(/api/voice)에
   to·wait·raw 를 넣어 쓴다 — 다른 PC 세션 id("<PC>~<세션>")는 PT 의 PC 연결이 그 PC 로 넘겨 준다(그 PC 가 이 PC 에 준 세션만). */
let CLIENT = '';   // 이 도구를 부른 AI 프로그램 — codex 는 도구 한 번 부를 때 60초를 넘기면 끊는다
const longWait = () => !/codex/i.test(CLIENT);
async function sessList() {
  const r = await fetch('http://127.0.0.1:' + PORT + '/api/sessions', { headers: { 'X-PT-Guide': '1' }, signal: AbortSignal.timeout(15000) });
  const all = await r.json();
  return (Array.isArray(all) ? all : []).filter(s => s && s.id && !s.autoClose && !s.routineRun);
}
const nrm = t => String(t || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
function pick(list, q) {
  const k = String(q || '').trim();
  let hit = list.filter(s => s.id === k);
  if (!hit.length) hit = list.filter(s => nrm(s.title) === nrm(k));
  if (!hit.length && nrm(k)) hit = list.filter(s => nrm(s.title).includes(nrm(k)));
  return hit;
}
async function voice(pathname, body) {
  const r = await fetch('http://127.0.0.1:' + PORT + pathname, {
    method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-PT-Guide': '1' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(75000) });
  const t = await r.text();
  try { return JSON.parse(t); } catch (e) { return { ok: false, done: true, say: r.status === 403 ? 'That PC has not shared this session with this PC (ask its owner to share it in ⚙ Settings → PCs).' : r.status === 502 ? 'That PC is offline or PowerTerminal is not running there.' : 'HTTP ' + r.status + ': ' + t.slice(0, 200) }; }
}
async function waitJob(job, sid, first) {
  let j = first;
  const until = Date.now() + (longWait() ? 30 * 60000 : 0);   // 클로드는 한 번 부르는 동안 30분까지, codex 는 50초 한 번
  do { if (j && j.pending) j = await voice('/api/voice/result?id=' + encodeURIComponent(job) + '&wait=' + (longWait() ? 45 : 40) + '&sid=' + encodeURIComponent(sid)); } while (j && j.pending && Date.now() < until);
  return j;
}
const outOf = (j, sess, sid) => j && j.pending
  ? { text: 'Still working (' + (j.say || '') + '). Call session_result with job "' + j.id + '" and session "' + sid + '" to keep waiting.', isError: false }
  : j && j.done && j.ok ? { text: 'Answer from "' + (sess || sid) + '":\n\n' + (j.say || ''), isError: false }
  : { text: (j && j.say) || 'failed', isError: true };

async function runTool(name, args) {
  if (name === 'list_sessions') {
    const list = (await sessList()).filter(s => s.id !== SID);
    if (!list.length) return { text: 'No other sessions. (Other PCs show up here once connected in ⚙ Settings → PCs and they share sessions with this PC.)', isError: false };
    return { text: list.map(s => '- ' + s.id + ' | ' + (s.title || '') + ' | ' + (s.peer ? 'PC: ' + (s.peerName || s.peer) : 'this PC') + ' | ' + (s.agent || 'claude') +
      ' | ' + (!s.alive ? 'off' : s.busy ? 'working' : 'idle')).join('\n'), isError: false };
  }
  if (name === 'ask_session' || name === 'session_result') {
    const list = await sessList();
    const hit = pick(list, args.session);
    if (hit.length !== 1) return { text: hit.length ? 'Several sessions match "' + args.session + '": ' + hit.map(s => s.id + ' (' + s.title + ')').join(', ') + ' — pass the id.' : 'No session "' + args.session + '". Call list_sessions.', isError: true };
    const s = hit[0];
    if (s.id === SID) return { text: 'That is your own session.', isError: true };
    if (name === 'session_result') return outOf(await waitJob(String(args.job || ''), s.id, { pending: true, id: String(args.job || '') }), s.title, s.id);
    if (!s.alive) return { text: '"' + s.title + '" is not running. Ask the user to open it in PowerTerminal first.', isError: true };
    const me = list.find(x => x.id === SID);
    let pc = ''; try { pc = (await (await fetch('http://127.0.0.1:' + PORT + '/api/info', { signal: AbortSignal.timeout(5000) })).json()).pcName || ''; } catch (e) {}
    const from = '[PowerTerminal: request from the AI of session "' + ((me && me.title) || SID) + '"' + (pc ? ' on PC "' + pc + '"' : '') + '. Do it, then end with a clear final answer — it is sent back to that AI.] ';
    const wait = args.wait !== false;
    const j = await voice('/api/voice', { to: s.id, text: from + String(args.text || ''), raw: true, ask: false, from_sid: SID, from_title: (me && me.title) || '', wait: wait ? (longWait() ? 45 : 40) : 0 });
    if (!wait) return { text: j && j.ok ? 'Sent to "' + s.title + '".' : (j && j.say) || 'failed', isError: !(j && j.ok) };
    return outOf(j.pending ? await waitJob(j.id, s.id, j) : j, s.title, s.id);
  }
  if (!SID) return { text: 'This AI was not started by PowerTerminal (no session id), so the guide cannot be shown.', isError: true };
  if (name === 'show_guide') {
    const j = await call('/api/guide/ai', { sid: SID, title: String(args.title || ''), steps: Array.isArray(args.steps) ? args.steps : [] });
    return { text: (j && j.msg) || 'failed', isError: !(j && j.ok) };
  }
  if (name === 'guide_status') {
    const j = await call('/api/guide/ai?sid=' + encodeURIComponent(SID));
    return { text: (j && j.msg) || 'failed', isError: !(j && j.ok) };
  }
  if (name === 'guide_step_done') {
    const j = await call('/api/guide/ai', { sid: SID, stepDone: Number(args.step) });
    return { text: (j && j.msg) || 'failed', isError: !(j && j.ok) };
  }
  if (name === 'clear_guide') {
    const j = await call('/api/guide/ai', { sid: SID, clear: true });
    return { text: (j && j.msg) || 'failed', isError: !(j && j.ok) };
  }
  return { text: 'Unknown tool: ' + name, isError: true };
}

const send = m => process.stdout.write(JSON.stringify(m) + '\n');

async function handle(line) {
  let m;
  try { m = JSON.parse(line); } catch (e) { return; }
  if (m.id === undefined || m.id === null) return;
  const reply = result => send({ jsonrpc: '2.0', id: m.id, result });
  if (m.method === 'initialize') {
    CLIENT = String((m.params && m.params.clientInfo && m.params.clientInfo.name) || '');
    return reply({ protocolVersion: (m.params && m.params.protocolVersion) || '2025-06-18',
                   capabilities: { tools: {} }, serverInfo: { name: 'pt_guide', version: '1.0.0' } });
  }
  if (m.method === 'ping') return reply({});
  if (m.method === 'tools/list') return reply({ tools: TOOLS });
  if (m.method === 'tools/call') {
    let out;
    try { out = await runTool(m.params && m.params.name, (m.params && m.params.arguments) || {}); }
    catch (e) { out = { text: 'PowerTerminal is not reachable on port ' + PORT + ': ' + (e && e.message), isError: true }; }
    return reply({ content: [{ type: 'text', text: out.text }], isError: out.isError });
  }
  send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found: ' + m.method } });
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (line) handle(line);
  }
});
process.stdin.on('end', () => process.exit(0));
