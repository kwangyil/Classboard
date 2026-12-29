  'use strict';
  const TRIAL = /\/next\//.test(window.location.pathname);
  const SFX = TRIAL ? '_next' : ''; // 시험판(next)과 수업용은 같은 코드이고, 저장하는 이름만 다르다
  const STORAGE_KEY = 'classboard_v4_complete_state_v1' + SFX;
  // 시험판에서 맞춰 두신 배치와 활동지를 수업용으로 한 번 옮긴다. 전에 쓰던 것은 _before_move로 남긴다.
  if (!TRIAL) {
    try {
      if (!localStorage.getItem('cb_moved_20261226')) {
        localStorage.setItem('cb_moved_20261226', new Date().toISOString());
        const old = localStorage.getItem(STORAGE_KEY), neu = localStorage.getItem(STORAGE_KEY + '_next');
        if (neu) { if (old) localStorage.setItem(STORAGE_KEY + '_before_move', old); localStorage.setItem(STORAGE_KEY, neu); }
        ['cb_v4_api_token', 'cb_lessonlib'].forEach(k => { const v = localStorage.getItem(k + '_next'); if (v && !localStorage.getItem(k)) localStorage.setItem(k, v); });
      }
    } catch (_) {}
  }
  if (TRIAL) {
    try {
      const put = Storage.prototype.setItem;
      const live = localStorage.getItem('classboard_v4_complete_state_v1');
      if (live && !localStorage.getItem(STORAGE_KEY)) put.call(localStorage, STORAGE_KEY, live);
      Storage.prototype.setItem = function (k, v) { if (k === 'cb_v4_api_token') k += '_next'; if (/_next$/.test(k)) put.call(this, k, v); }; // 토큰은 따로 기억해 새로고침해도 이어진다
    } catch (_) {}
  }
  const DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbxW0HiNbOKC2ovs_esMDEkcMJ4i0kS299mwvOsgWYqCdJY4mk74g3aqPkRfb9-FyB9_Ig/exec';
  const showToast = (msg) => {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => t.classList.remove('show'), 2300);
  };
  const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
  // 같은 반에 이름이 같은 학생이 있을 때만 학번이 꼭 필요하다
  const sameName = (n) => ((state.rosters && state.rosters[state.selectedClass]) || []).filter(x => String(x).replace(/^\d+\s+/, '') === n).length > 1;
  const stuHtml = (s) => { const m = String(s).match(/^(\d+)\s+(.+)$/); return m ? `<span class="s-name">${escHtml(m[2])}</span><small class="s-no${sameName(m[2]) ? ' need' : ''}">${m[1]}</small>` : `<span class="s-name">${escHtml(s)}</span>`; };
  // === Api.gs google.script.run 브릿지 + fetch 폴백 ===
  let GAS_PARAMS = Object.assign({}, window.__GAS_PARAMS__ || {});
  try {
    const usp = new URLSearchParams(window.location.search || '');
    usp.forEach((v, k) => { if (!GAS_PARAMS[k]) GAS_PARAMS[k] = v; });
  } catch (_) {}
  function hasGasServer() {
    return !!(window.google && google.script && google.script.run);
  }
  function jsonpGet(url) {
    return new Promise((resolve, reject) => {
      const cbName = '__cbJsonp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      const sep = url.includes('?') ? '&' : '?';
      const sc = document.createElement('script');
      const timer = setTimeout(() => { cleanup(); reject(new Error('JSONP 시간 초과')); }, 15000);
      function cleanup() {
        clearTimeout(timer);
        delete window[cbName];
        if (sc.parentNode) sc.parentNode.removeChild(sc);
      }
      window[cbName] = (data) => { cleanup(); resolve(data); };
      sc.onerror = () => { cleanup(); reject(new Error('네트워크 또는 인증 오류(웹앱 접근 권한을 모든 사용자로 설정했는지 확인하세요)')); };
      sc.src = url + sep + 'callback=' + encodeURIComponent(cbName);
      document.head.appendChild(sc);
    });
  }
  // 여럿이 한꺼번에 보내면 서버가 차례를 기다리다 포기할 때가 있다. 오류를 띄우지 않고 조금 뒤에 다시 보낸다.
  const BUSY_RE = /잠금 상태|잠금 시간|서버가 잠깐 바쁩니다|lock timeout|holding the lock/i;
  async function whenFree(send, tries) {
    for (let i = 0; ; i++) {
      try { return await send(); } catch (e) {
        if (!(e && (e.busy || BUSY_RE.test(e.message || ''))) || i >= (tries == null ? 4 : tries)) throw e;
        await new Promise(r => setTimeout(r, 1000 * (i + 1) + Math.random() * 1500));
      }
    }
  }
  function parseGasJsonText(txt, status) {
    let data = null;
    try { data = JSON.parse(txt); } catch (_) {
      if (String(txt || '').includes('accounts.google.com') || String(txt || '').includes('<html')) {
        throw new Error('구글 로그인 화면이 반환되었습니다. 웹앱 배포 접근 권한을 "모든 사용자"로 변경하세요.');
      }
      throw new Error('서버 응답이 올바른 JSON이 아닙니다 (HTTP ' + status + ')');
    }
    if (data && data.ok === false) {
      const err = new Error(data.error || '서버 요청 실패');
      // 붐빈 것은 서버가 거절한 것이 아니다. 끊겼을 때처럼 다시 보낸다.
      if (data.busy || BUSY_RE.test(err.message)) { err.busy = true; err.message = '서버가 잠깐 바쁩니다. 저절로 다시 보냅니다'; } else
      err._fromServer = true;
      throw err;
    }
    return data || { ok: true };
  }
  function apiGet(action, extra) { return whenFree(() => apiGetOnce(action, extra)); }
  function apiGetOnce(action, extra) {
    return new Promise((resolve, reject) => {
      const token = (state.apiToken || GAS_PARAMS.token || '').trim();
      const params = Object.assign({ action }, extra || {});
      if (token) params.token = token;
      if (hasGasServer()) {
        Object.keys(params).forEach(k => { if (params[k] != null) params[k] = String(params[k]); });
        google.script.run
          .withSuccessHandler(d => {
            if (d && d.ok === false) reject(new Error(d.error || '서버 오류'));
            else resolve(d || { ok: false, error: '빈 응답' });
          })
          .withFailureHandler(e => reject(new Error((e && e.message) || '서버 오류')))
          .apiBridgeGet(params);
        return;
      }
      const srv = ClassJoin.key ? LESSON_SRV : state.gasUrl; // 수업 번호로 들어온 학생은 번호를 준 서버에 묻는다
      if (!srv) return reject(new Error('Apps Script URL이 설정되지 않았습니다.'));
      if (!token) return reject(new Error('API 토큰이 설정되지 않았습니다. 설정에서 토큰을 입력해 주세요.'));
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, String(v)); });
      const sep = srv.includes('?') ? '&' : '?';
      const fullUrl = srv + sep + qs.toString();
      fetch(fullUrl, { method: 'GET', redirect: 'follow' })
        .then(async r => {
          const txt = await r.text();
          if (!r.ok) throw new Error('HTTP ' + r.status + ' 오류');
          return parseGasJsonText(txt, r.status);
        })
        .then(resolve)
        .catch(err => {
          if (err && (err._fromServer || err.busy)) return reject(err);
          // CORS 차단 시 JSONP 자동 폴백
          jsonpGet(fullUrl)
            .then(d => {
              if (d && d.ok === false) reject(new Error(d.error || '서버 오류'));
              else resolve(d);
            })
            .catch(reject);
        });
    });
  }
  // 준비 화면과 선생님 확인 화면은 칠판이 아니다. 칠판의 자동 저장이나 활동 열기를 여기서 보내면 칠판 것을 덮어쓴다.
  const SIDE_PAGE = /^(prep|check)$/i.test(String(GAS_PARAMS.mode || ''));
  function apiPost(action, payload) {
    if (SIDE_PAGE) return Promise.resolve({ ok: true });
    const spoken = action === 'teacher_feedback' && !!payload && (payload.audioBase64 || payload.names); // 말로 남긴 것은 서버가 이름을 찾아 학생기록에 적는다
    if (!TRIAL && action === 'teacher_feedback' && !spoken) LessonNet.route(action, payload || {}); // 피드백 시트와 함께 학생기록에도 남긴다
    if (TRIAL) {
      if (spoken) return Promise.reject(new Error('시험판이라 서버에 보내지 않습니다'));
      const viaTrial = LessonNet.route(action, payload || {});
      if (viaTrial) return viaTrial;
      if (['autosave_session', 'save_lesson', 'save_past_session', 'teacher_feedback', 'snapshot'].includes(action)) return Promise.resolve({ ok: true });
      return Promise.reject(new Error('시험판이라 서버에 보내지 않습니다'));
    }
    return whenFree(() => apiPostOnce(action, payload));
  }
  function apiPostOnce(action, payload) {
    return new Promise((resolve, reject) => {
      const token = (state.apiToken || GAS_PARAMS.token || '').trim();
      const body = Object.assign({ action }, payload || {});
      if (token) body.token = token;
      if (hasGasServer()) {
        google.script.run
          .withSuccessHandler(d => {
            if (d && d.ok === false) reject(new Error(d.error || '서버 오류'));
            else resolve(d || { ok: true });
          })
          .withFailureHandler(e => reject(new Error((e && e.message) || '서버 오류')))
          .apiBridgePost(body);
        return;
      }
      if (!state.gasUrl) return reject(new Error('Apps Script URL이 설정되지 않았습니다.'));
      if (!token) return reject(new Error('API 토큰이 설정되지 않았습니다. 설정에서 토큰을 입력해 주세요.'));
      // text/plain 단순 요청으로 프리플라이트(OPTIONS) 없이 실제 JSON 응답 수신
      fetch(state.gasUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body)
      })
        .then(async r => {
          const txt = await r.text();
          if (!r.ok) throw new Error('전송 거부됨 (HTTP ' + r.status + ') — 웹앱 접근 권한 또는 토큰을 확인하세요.');
          return parseGasJsonText(txt, r.status);
        })
        .then(resolve)
        .catch(err => reject(new Error((err && err.message) || 'POST 전송 실패 (네트워크/CORS 오류)')));
    });
  }
  function loadAppInfo() {
    if (!hasGasServer()) return;
    try {
      google.script.run
        .withSuccessHandler(d => {
          if (d && d.webAppUrl) {
            GAS_PARAMS.webAppUrl = d.webAppUrl;
            if (!state.gasUrl) { state.gasUrl = d.webAppUrl; persistLocal(); refreshQr(); }
          }
        })
        .withFailureHandler(() => {})
        .appInfo();
    } catch (_) {}
  }
  const DEFAULT_ROSTERS = {
    '1-1': ['1101 강민준','1102 김서연','1103 김도윤','1104 박하윤','1105 박시우','1106 서지호','1107 송지아','1108 신유준'],
    '1-2': ['1201 권지후','1202 김나연','1203 김주원','1204 문서현','1205 박건우','1206 배지민','1207 신도윤','1208 양하은'],
    '2-8': ['2801 고은우','2802 김예원','2803 김태윤','2804 류하람','2805 박지안','2806 송민서','2807 신채은','2808 오준혁']
  };
  // 창 자리: 큰 창은 왼쪽 main, 작은 창은 오른쪽 s1·s2. 끌어서 옮긴 창(free)만 제멋대로 놓인다.
  const BIG_WIDGETS = ['w-board', 'w-groups', 'w-lesson', 'w-attendance', 'w-poll', 'w-submit', 'w-cam', 'w-media'];
  const SMALL_WIDGETS = ['w-notice', 'w-timer', 'w-picker', 'w-qr', 'w-comm'];
  const defaultWidgets = () => {
    const out = {};
    BIG_WIDGETS.concat(SMALL_WIDGETS).forEach((id, i) => {
      out[id] = { visible: false, x: 10, y: 10, w: 560, h: 420, z: 10 + i, maximized: false, minimized: false, pinned: false };
    });
    out['w-groups'].z = 30;
    [['w-groups', 'main'], ['w-timer', 's1'], ['w-comm', 's2']].forEach(([id, slot]) => { out[id].visible = true; out[id].slot = slot; });
    return out;
  };
  // 없앤 창이 예전 배치에 남아 있으면 뺀다
  const dropOldWidgets = (w) => { if (w) { delete w['w-mask']; delete w['w-voice']; } };
  const isNarrowBoard = () => (document.getElementById('workspace').clientWidth || window.innerWidth) < 900;
  // 노트북처럼 낮은 화면은 오른쪽에 작은 창을 하나만 둔다
  const isShortBoard = () => (document.getElementById('workspace').clientHeight || window.innerHeight) < 640;
  // 새로 열린 창에 자리를 주고, 그 자리에 있던 창은 접어 아래 줄로 보낸다. 돌아가는 알람은 밀어내지 않는다.
  function assignWidgetSlots() {
    const all = Object.entries(state.widgets);
    all.forEach(([, c]) => { if (!c.visible) delete c.slot; });
    const slotted = () => all.filter(([, c]) => c.visible && c.slot && !c.free);
    all.filter(([, c]) => c.visible && !c.free && !c.slot).sort((a, b) => (a[1].z || 0) - (b[1].z || 0)).forEach(([id, c]) => {
      const cur = slotted();
      if (isNarrowBoard()) cur.forEach(([, o]) => { o.visible = false; delete o.slot; });
      if (BIG_WIDGETS.includes(id)) c.slot = 'main';
      else {
        const used = cur.filter(([, o]) => o.visible).map(([, o]) => o.slot);
        c.slot = isShortBoard() || !used.includes('s1') ? 's1' : !used.includes('s2') ? 's2'
          : cur.filter(([k, o]) => o.slot !== 'main' && !(k === 'w-timer' && document.getElementById(k).classList.contains('timer-running'))).sort((a, b) => (a[1].z || 0) - (b[1].z || 0))[0][1].slot;
      }
      cur.forEach(([, o]) => { if (o.slot === c.slot) { o.visible = false; delete o.slot; } });
    });
    if (isShortBoard()) slotted().filter(([, c]) => c.slot !== 'main').sort((a, b) => (b[1].z || 0) - (a[1].z || 0)).slice(1).forEach(([, c]) => { c.visible = false; delete c.slot; });
    // 좁은 화면은 맨 위 창 하나만 보인다
    if (isNarrowBoard()) slotted().sort((a, b) => (b[1].z || 0) - (a[1].z || 0)).slice(1).forEach(([, c]) => { c.visible = false; delete c.slot; });
  }
  function layoutWidgetSlots() {
    assignWidgetSlots();
    const ws = document.getElementById('workspace');
    const W = ws.clientWidth || window.innerWidth, H = ws.clientHeight || 600, g = 12, bar = 54;
    const at = {}, narrow = isNarrowBoard();
    let hasFree = false;
    Object.values(state.widgets).forEach(c => { if (!c.visible) return; if (c.free) hasFree = true; else if (c.slot) at[c.slot] = c; });
    const put = (c, x, y, w, h) => { if (c) { c.x = Math.round(x); c.y = Math.round(y); c.w = Math.round(w); c.h = Math.round(h); } };
    const iw = W - g * 2, ih = H - g * 2;
    if (narrow) { Object.values(at).forEach(c => put(c, 8, 8, W - 16, H - 16)); return; }
    const side = [at.s1, at.s2].filter(Boolean);
    const mw = !side.length ? iw : (at.main || hasFree) ? Math.round((iw - g) * 0.655) : 0;
    put(at.main, g, g, mw, ih);
    if (!mw) { side.forEach((c, i) => { const w = (iw - g * (side.length - 1)) / side.length; put(c, g + i * (w + g), g, w, ih); }); return; }
    const x = g + mw + g, w = iw - mw - g;
    if (side.length === 1) return put(side[0], x, g, w, ih);
    const mini = side.map(c => !!c.minimized);
    const h1 = mini[0] ? bar : mini[1] ? ih - g - bar : (ih - g) / 2;
    put(side[0], x, g, w, h1); put(side[1], x, g + h1 + g, w, ih - g - h1);
  }
  const makeScene = (name) => ({ id: 'sc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5), name: name || '화면', bg: 0, sheet: null, strokes: [], textBoxes: [] });
  const state = {
    selectedClass: '1-1',
    selectedPeriod: '1교시',
    todayProgress: '',
    noticeText: '1. 활동지 핵심 내용을 정리하세요.\n2. 완료하면 내 이름 카드를 눌러 단계를 표시하세요.',
    noticeItems: [
      { id: 'w-notice', title: '안내 1', html: '1. 활동지 핵심 내용을 정리하세요.<br>2. 완료하면 내 이름 카드를 눌러 단계를 표시하세요.', fontSize: 20 }
    ],
    tickerEnabled: true,
    customNoticeTemplates: [],
    stageCount: 3,
    studentStageCount: 3,
    groupStageCount: 3,
    groupSize: 4,
    groupAssignments: {},
    groupStage: {},
    feedbacks: [],
    studentStage: {},
    attendanceMap: {},
    attendanceMemo: {},
    pickedList: [],
    pickerExAbsent: true,
    pickerNoDup: true,
    pollQuestion: '오늘 수업 활동은 어땠나요?',
    pollOptions: ['아주 좋음', '보통', '어려웠음'],
    pollVotes: [],
    pollRevealed: false,
    remotePollId: '',
    voiceNotes: [],
    commMessages: [],
    commStats: {},
    commPresets: ['고마워! 💖', '잘했어! ', '응원해! 💪', '최고야! ', '사랑해! ❤️', '같이 해서 좋았어 😊'],
    commPresetsUpgradedV2: true,
    feedbackPresets: [
      { type: 'praise', text: '발표 적극적' },
      { type: 'praise', text: '모둠 협동 우수' },
      { type: 'praise', text: '과제 성실' },
      { type: 'warn', text: '집중 필요' },
      { type: 'warn', text: '활동 참여 독려' },
      { type: 'praise', text: '질문 좋음' },
      { type: 'praise', text: '설명 명확' },
      { type: 'praise', text: '시간 준수' },
      { type: 'praise', text: '준비물 챙김' },
      { type: 'praise', text: '경청 태도' }
    ],
    feedbackPresetsUpgradedV2: true,
    deletedFeedbackKeys: [],
    extraGroups: {},
    pickerMode: 'student',
    pickerCount: 1,
    pickerExcluded: {},
    pollMulti: false,
    pollRequireName: false,
    pollCorrectIdx: -1,
    savedPollQuestions: [],
    pastSessions: [],
    gasUrl: (/^(127\.0\.0\.1|localhost)$/.test(location.hostname) && GAS_PARAMS.lsrv) || GAS_PARAMS.gas || localStorage.getItem('cb_v4_gas_url') || DEFAULT_GAS_URL,
    apiToken: GAS_PARAMS.token || (TRIAL && localStorage.getItem('cb_v4_api_token_next')) || localStorage.getItem('cb_v4_api_token') || '',
    submitKind: 'photo',
    savedQrUrls: [],
    qrCustomUrl: '',
    savedLayouts: [],
    rosters: JSON.parse(JSON.stringify(DEFAULT_ROSTERS)),
    classLayouts: {},
    classStates: {},
    teacherPin: '',
    isLocked: false,
    lessonId: 'LSN_' + Date.now(),
    editingPast: null,
    qrMode: 'normal',
    scenes: [makeScene('화면 1'), makeScene('화면 2'), makeScene('화면 3')],
    sceneIdx: 0,
    schedule: [
      { period: '1교시', start: '08:40', end: '09:30' },
      { period: '2교시', start: '09:40', end: '10:30' },
      { period: '3교시', start: '10:40', end: '11:30' },
      { period: '4교시', start: '11:40', end: '12:30' },
      { period: '5교시', start: '13:30', end: '14:20' },
      { period: '6교시', start: '14:30', end: '15:20' },
      { period: '7교시', start: '15:30', end: '16:20' }
    ],
    widgets: defaultWidgets()
  };
  let saveTimer = null;
  let serverAutoSaveTimer = null;
  let serverAutoSaveBusy = false;
  let serverAutoSaveQueued = false;
  let lastAutoSaveSig = '';

  function formatNowKstHm() {
    try {
      const parts = new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false
      }).formatToParts(new Date());
      const h = (parts.find(p => p.type === 'hour') || {}).value || '00';
      const m = (parts.find(p => p.type === 'minute') || {}).value || '00';
      return `${h}:${m}`;
    } catch (_) {
      const d = new Date();
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
  }

  function setAutoSaveBadge(status, detail) {
    const b = document.getElementById('autosave-badge');
    if (!b) return;
    if (TRIAL) { document.getElementById('autosave-badge').textContent = '시험판 · 기록은 시험용 시트에 남음'; return; }
    b.classList.remove('saving', 'err', 'off');
    if (status === 'saving') {
      b.classList.add('saving');
      b.textContent = '저장 중...';
      b.title = '기기와 서버에 자동 저장하는 중입니다.';
    } else if (status === 'ok') {
      b.textContent = `저장됨 ${detail || formatNowKstHm()}`;
      b.title = '기기 및 서버 자동 저장 완료 (눌러서 지금 다시 저장)';
    } else if (status === 'off') {
      b.classList.add('off');
      b.textContent = '이 기기에만 저장 중';
      b.title = '눌러서 서버에 연결하기';
    } else if (status === 'err') {
      b.classList.add('err');
      b.textContent = '저장 안 됨';
      b.title = detail ? (`자동 저장 실패: ${detail} (눌러서 다시 시도)`) : '서버 자동 저장 실패 (눌러서 다시 시도)';
    }
  }

  function buildAutoSavePayload() {
    const dateStr = (typeof getLocalDateYmd === 'function') ? getLocalDateYmd() : new Date().toISOString().slice(0, 10);
    const periodStr = state.selectedPeriod || '1교시';
    const clsStr = state.selectedClass || '1-1';
    const sessionKey = `${clsStr}|${dateStr}|${periodStr}`;
    const snap = {
      sessionKey,
      lessonId: `AUTO_${clsStr}_${dateStr}_${periodStr}`,
      date: dateStr,
      className: clsStr,
      period: periodStr,
      progress: state.todayProgress || '',
      noticeText: state.noticeText || '',
      noticeItems: JSON.parse(JSON.stringify(state.noticeItems || [])),
      studentStage: JSON.parse(JSON.stringify(state.studentStage || {})),
      groupAssignments: JSON.parse(JSON.stringify(state.groupAssignments || {})),
      groupStage: JSON.parse(JSON.stringify(state.groupStage || {})),
      attendanceMap: JSON.parse(JSON.stringify(state.attendanceMap || {})),
      attendanceMemo: JSON.parse(JSON.stringify(state.attendanceMemo || {})),
      widgets: JSON.parse(JSON.stringify(state.widgets || {})),
      allScenesSnapshot: JSON.parse(JSON.stringify(state.scenes || [])),
      updatedAt: new Date().toISOString()
    };
    return snap;
  }

  function upsertLocalPastSession(snap) {
    if (!Array.isArray(state.pastSessions)) state.pastSessions = [];
    // 반+날짜+교시마다 기록 하나만 두고 덮어쓰기 (기록 누적 방지)
    state.pastSessions = state.pastSessions.filter(p => !(p.date === snap.date && p.className === snap.className && p.period === snap.period));
    state.pastSessions.push({
      lessonId: snap.lessonId,
      date: snap.date,
      className: snap.className,
      period: snap.period,
      progress: snap.progress,
      noticeText: snap.noticeText,
      studentStage: snap.studentStage,
      groupAssignments: snap.groupAssignments,
      allScenesSnapshot: snap.allScenesSnapshot,
      updatedAt: snap.updatedAt
    });
  }

  function runServerAutoSave(force) {
    const stuRoot = document.getElementById('student-mode-root');
    if (stuRoot && stuRoot.classList.contains('open')) return;
    if (serverAutoSaveBusy) {
      serverAutoSaveQueued = true;
      return;
    }
    const snap = buildAutoSavePayload();
    upsertLocalPastSession(snap);
    const sig = JSON.stringify({
      k: snap.sessionKey, p: snap.progress, n: snap.noticeText,
      st: snap.studentStage, ga: snap.groupAssignments, gs: snap.groupStage,
      am: snap.attendanceMap, sc: snap.allScenesSnapshot
    });
    if (!force && sig === lastAutoSaveSig) return;
    if (!hasGasServer() && (!state.gasUrl || !state.apiToken)) {
      setAutoSaveBadge('off');
      return;
    }
    serverAutoSaveBusy = true;
    serverAutoSaveQueued = false;
    setAutoSaveBadge('saving');
    apiPost('autosave_session', {
      className: snap.className,
      date: snap.date,
      period: snap.period,
      overwrite: true,
      session: snap
    }).then(r => {
      lastAutoSaveSig = sig;
      if (r && r.fileId) {
        const hit = (state.pastSessions || []).find(p => p.date === snap.date && p.className === snap.className && p.period === snap.period);
        if (hit) hit.fileId = r.fileId;
      }
      setAutoSaveBadge('ok', formatNowKstHm());
    }).catch(e => {
      if (e && BUSY_RE.test(e.message || '')) scheduleServerAutoSave(10000); // 저장 중으로 두고 다시 보낸다
      else setAutoSaveBadge('err', (e && e.message) || '네트워크 오류');
    }).finally(() => {
      serverAutoSaveBusy = false;
      if (serverAutoSaveQueued) {
        serverAutoSaveQueued = false;
        scheduleServerAutoSave(1500);
      }
    });
  }

  // 바뀔 때마다 보내면 서버가 쉴 틈이 없다. 이 컴퓨터에는 바로 남고, 서버에는 15초에 한 번까지만 보낸다.
  let serverAutoSaveAt = 0;
  function scheduleServerAutoSave(delayMs) {
    clearTimeout(serverAutoSaveTimer);
    serverAutoSaveTimer = setTimeout(() => { serverAutoSaveAt = Date.now(); runServerAutoSave(false); }, Math.max(typeof delayMs === 'number' ? delayMs : 3500, serverAutoSaveAt + 15000 - Date.now()));
  }

  function persistLocal() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        state.classLayouts[state.selectedClass] = JSON.parse(JSON.stringify(state.widgets));
        snapshotCurrentClass();
        const toSave = Object.assign({}, state);
        delete toSave.apiToken;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
      } catch (_) {}
      scheduleServerAutoSave(3500);
    }, 150);
  }
  const REMOTE_HOST_STORAGE_KEY = 'cb_v4_remote_host' + (TRIAL ? '_next' : '');
  const REMOTE_CLIENT_STORAGE_KEY = 'cb_v4_remote_client';
  let remoteHostCfg = null;
  let pendingRemotePairFromHash = null;
  function generateSecureHex(byteLen) {
    const arr = new Uint8Array(Math.max(16, byteLen || 16));
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
  }
  function encodeBase64UrlJson(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeBase64UrlJson(str) {
    const b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function encodeRemotePairHash(cfg) {
    return encodeBase64UrlJson({ id: cfg.id, key: cfg.key, name: cfg.name || '교실 칠판 1' });
  }
  function decodeRemotePairHash(str) {
    try {
      const s = String(str || '').trim();
      if (!s) return null;
      // 수동 입력 형식 "cbrem_...:32자리키" 또는 "cbrem_...:32자리키:칠판이름" 지원
      if (s.includes(':')) {
        const parts = s.split(':');
        const id = (parts[0] || '').trim();
        const key = (parts[1] || '').trim();
        const name = parts.slice(2).join(':').trim() || '교실 칠판 1';
        if (id && key && key.length >= 32) return { id, key, name };
        return null;
      }
      const obj = decodeBase64UrlJson(s);
      if (obj && typeof obj.id === 'string' && typeof obj.key === 'string' && obj.id.trim() && obj.key.length >= 32) {
        return { id: obj.id.trim(), key: obj.key.trim(), name: String(obj.name || '교실 칠판 1').trim() };
      }
    } catch (_) {}
    return null;
  }
  function encodeTeacherAuthHash() {
    const payload = {};
    if (state.gasUrl && state.gasUrl !== DEFAULT_GAS_URL) payload.gas = state.gasUrl;
    if (state.apiToken) payload.token = state.apiToken;
    return Object.keys(payload).length ? encodeBase64UrlJson(payload) : '';
  }
  function decodeTeacherAuthHash(str) {
    try {
      const obj = decodeBase64UrlJson(str);
      if (!obj || typeof obj !== 'object') return null;
      return {
        gas: typeof obj.gas === 'string' ? obj.gas.trim() : '',
        token: typeof obj.token === 'string' ? obj.token.trim() : ''
      };
    } catch (_) { return null; }
  }
  function getOrCreateRemoteHostConfig() {
    try {
      const raw = localStorage.getItem(REMOTE_HOST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.id === 'string' && parsed.id.startsWith('cbrem_') && typeof parsed.key === 'string' && parsed.key.length >= 32) {
          if (!parsed.name) parsed.name = '교실 칠판 1';
          return parsed;
        }
      }
    } catch (_) {}
    const fresh = {
      id: 'cbrem_' + generateSecureHex(10).slice(0, 20),
      key: generateSecureHex(16),
      name: '교실 칠판 1'
    };
    try { localStorage.setItem(REMOTE_HOST_STORAGE_KEY, JSON.stringify(fresh)); } catch (_) {}
    return fresh;
  }
  function saveRemoteHostConfig(cfg) {
    try { localStorage.setItem(REMOTE_HOST_STORAGE_KEY, JSON.stringify(cfg)); } catch (_) {}
  }
  function buildTeacherUnifiedQrUrl(targetMode, cfg) {
    const hostCfg = cfg || getOrCreateRemoteHostConfig();
    const base = getAppBaseUrl();
    const sep = base.includes('?') ? '&' : '?';
    const hashParts = ['rpair=' + encodeRemotePairHash(hostCfg)];
    const tauth = encodeTeacherAuthHash();
    if (tauth) hashParts.push('tauth=' + tauth);
    return `${base}${sep}cls=${encodeURIComponent(state.selectedClass)}&period=${encodeURIComponent(state.selectedPeriod)}&mode=${encodeURIComponent(targetMode || 'remote')}#${hashParts.join('&')}`;
  }
  function restoreLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && 'sttApiKey' in saved) delete saved.sttApiKey;
        if (saved && 'sttProvider' in saved) delete saved.sttProvider;
        if (saved && 'apiToken' in saved) delete saved.apiToken;
        const savedRosters = (saved && saved.rosters && typeof saved.rosters === 'object' && Object.keys(saved.rosters).length)
          ? saved.rosters
          : JSON.parse(JSON.stringify(DEFAULT_ROSTERS));
        Object.assign(state, saved, {
          widgets: Object.assign(defaultWidgets(), (saved && saved.widgets) || {}),
          rosters: savedRosters
        });
        if (!state.rosters[state.selectedClass]) state.selectedClass = Object.keys(state.rosters)[0] || '1-1';
        dropOldWidgets(state.widgets);
        if (!state.attendanceMemo) state.attendanceMemo = {};
        const legacyStage = Math.max(1, Math.min(6, Number(saved.stageCount || state.stageCount) || 3));
        state.studentStageCount = Math.max(1, Math.min(6, Number(saved.studentStageCount) || legacyStage));
        state.groupStageCount = Math.max(1, Math.min(6, Number(saved.groupStageCount) || legacyStage));
        state.stageCount = state.studentStageCount;
        if (!Array.isArray(state.customNoticeTemplates)) state.customNoticeTemplates = [];
        if (!Array.isArray(state.noticeItems) || !state.noticeItems.length) {
          state.noticeItems = [{ id: 'w-notice', title: '안내 1', html: escHtml(state.noticeText || '').replace(/\n/g, '<br>'), fontSize: 16 }];
        }
        // 2차 신규 필드 옛 저장본 방어
        if (!Array.isArray(state.feedbackPresets)) state.feedbackPresets = [];
        if (!saved.feedbackPresetsUpgradedV2) {
          const extraDefaults = [
            { type: 'praise', text: '질문 좋음' },
            { type: 'praise', text: '설명 명확' },
            { type: 'praise', text: '시간 준수' },
            { type: 'praise', text: '준비물 챙김' },
            { type: 'praise', text: '경청 태도' }
          ];
          extraDefaults.forEach(p => {
            if (!state.feedbackPresets.some(x => x.type === p.type && x.text === p.text)) {
              state.feedbackPresets.push(p);
            }
          });
          state.feedbackPresetsUpgradedV2 = true;
        }
        if (!Array.isArray(state.deletedFeedbackKeys)) state.deletedFeedbackKeys = [];
        if (typeof state.tickerEnabled !== 'boolean') state.tickerEnabled = true;
        if (!state.extraGroups || typeof state.extraGroups !== 'object') state.extraGroups = {};
        if (!state.pickerMode) state.pickerMode = 'student';
        if (!Number(state.pickerCount) || Number(state.pickerCount) < 1) state.pickerCount = 1;
        if (!state.pickerExcluded || typeof state.pickerExcluded !== 'object') state.pickerExcluded = {};
        if (typeof state.pollCorrectIdx !== 'number') state.pollCorrectIdx = -1;
        if (!Array.isArray(state.savedPollQuestions)) state.savedPollQuestions = [];
        if (!Array.isArray(state.commPresets) || !state.commPresets.length) {
          state.commPresets = ['고마워! 💖', '잘했어! ', '응원해! 💪', '최고야! ', '사랑해! ❤️', '같이 해서 좋았어 😊'];
        } else if (!saved.commPresetsUpgradedV2) {
          if (!state.commPresets.some(t => String(t).includes('사랑해'))) {
            state.commPresets.push('사랑해! ❤️');
          }
          state.commPresetsUpgradedV2 = true;
        }
        if (Array.isArray(state.feedbacks)) {
          state.feedbacks.forEach((f, idx) => { if (f && !f.id) f.id = 'fb_old_' + idx; });
        }
        // 3차 신규 필드 옛 저장본 방어
        if (!Array.isArray(state.savedQrUrls)) state.savedQrUrls = [];
        if (typeof state.qrCustomUrl !== 'string') state.qrCustomUrl = '';
        if (!Array.isArray(state.savedLayouts)) state.savedLayouts = [];
      }
      const urlMode = String(GAS_PARAMS.mode || '').toLowerCase();
      const isTeacherUrlMode = (urlMode === 'teacher' || urlMode === 'remote');
      // 교사 전용 해시(#rpair=...&tauth=...)에서 리모컨 연결 정보 + 토큰을 한 번에 복원 (학생 모드에서는 절대 저장 금지)
      let hashStripped = false;
      let cleanHash = window.location.hash || '';
      try {
        if (cleanHash && /(?:rpair|tauth)=/i.test(cleanHash)) {
          const rawHash = cleanHash.replace(/^#/, '');
          const hParams = new URLSearchParams(rawHash);
          if (isTeacherUrlMode) {
            const tauthVal = hParams.get('tauth');
            if (tauthVal) {
              const auth = decodeTeacherAuthHash(tauthVal);
              if (auth) {
                if (auth.gas) { state.gasUrl = auth.gas; localStorage.setItem('cb_v4_gas_url', state.gasUrl); }
                if (auth.token) { state.apiToken = auth.token; localStorage.setItem('cb_v4_api_token', state.apiToken); }
              }
            }
            const rpairVal = hParams.get('rpair');
            if (rpairVal) {
              const decodedPair = decodeRemotePairHash(rpairVal);
              if (decodedPair) pendingRemotePairFromHash = decodedPair;
            }
          }
          hParams.delete('rpair');
          hParams.delete('tauth');
          const remainHash = hParams.toString();
          cleanHash = remainHash ? ('#' + remainHash) : '';
          hashStripped = true;
        }
      } catch (_) {}
      if (GAS_PARAMS.gas) { state.gasUrl = GAS_PARAMS.gas; localStorage.setItem('cb_v4_gas_url', state.gasUrl); }
      if (GAS_PARAMS.token) { state.apiToken = GAS_PARAMS.token; localStorage.setItem('cb_v4_api_token', state.apiToken); }
      try {
        if (window.history && window.history.replaceState && (window.location.search || hashStripped)) {
          const cleanSp = new URLSearchParams(window.location.search || '');
          let stripped = hashStripped;
          ['token', 'sttkey', 'stt', 'rkey'].forEach(k => { if (cleanSp.has(k)) { cleanSp.delete(k); stripped = true; } });
          if (stripped) {
            const q = cleanSp.toString();
            const nextUrl = window.location.pathname + (q ? '?' + q : '') + cleanHash;
            window.history.replaceState(null, '', nextUrl);
          }
        }
      } catch (_) {}
      if (!state.gasUrl) state.gasUrl = localStorage.getItem('cb_v4_gas_url') || DEFAULT_GAS_URL;
      if (!Array.isArray(state.scenes) || !state.scenes.length) {
        state.scenes = [makeScene('화면 1'), makeScene('화면 2'), makeScene('화면 3')];
      }
      state.sceneIdx = Math.max(0, Math.min(state.sceneIdx || 0, state.scenes.length - 1));
    } catch (_) {}
  }
  // === [1단계] 반별 완전 분리 (위젯·판서·안내·진도·활동·출결·뽑기·설문·소통·음성·지난차시) ===
  let pickedGroupHistory = [];
  let pollMultiSelected = new Set();
  function deleteClassKeys(mapObj, cls) {
    if (!mapObj || typeof mapObj !== 'object' || !cls) return;
    const prefix = cls + '_';
    Object.keys(mapObj).forEach(k => { if (k.startsWith(prefix)) delete mapObj[k]; });
  }
  function snapshotCurrentClass() {
    const cls = state.selectedClass;
    if (!state.classStates) state.classStates = {};
    state.classStates[cls] = {
      widgets: JSON.parse(JSON.stringify(state.widgets)),
      scenes: JSON.parse(JSON.stringify(state.scenes)),
      sceneIdx: state.sceneIdx || 0,
      noticeText: state.noticeText || '',
      noticeItems: JSON.parse(JSON.stringify(state.noticeItems || [])),
      todayProgress: state.todayProgress || '',
      lessonId: state.lessonId,
      pickedList: (state.pickedList || []).slice(),
      pickedGroupList: (pickedGroupHistory || []).slice(),
      pollQuestion: state.pollQuestion,
      pollOptions: (state.pollOptions || []).slice(),
      pollVotes: (state.pollVotes || []).slice(),
      pollRevealed: !!state.pollRevealed,
      pollCorrectIdx: typeof state.pollCorrectIdx === 'number' ? state.pollCorrectIdx : -1,
      remotePollId: state.remotePollId || '',
      pollOpen: { shape: state.pollOpenShape || '', far: (state.pollFar || []).slice(), hand: (state.pollHand || []).slice(), people: state.pollPeople || 0 },
      commMessages: (state.commMessages || []).slice(),
      voiceNotes: JSON.parse(JSON.stringify(state.voiceNotes || []))
    };
  }

  function applyClassState(cls) {
    const saved = state.classStates && state.classStates[cls];
    if (saved) {
      state.widgets = Object.assign(defaultWidgets(), saved.widgets ? JSON.parse(JSON.stringify(saved.widgets)) : {});
      dropOldWidgets(state.widgets);
      state.scenes = (Array.isArray(saved.scenes) && saved.scenes.length) ? JSON.parse(JSON.stringify(saved.scenes)) : [makeScene('화면 1'), makeScene('화면 2'), makeScene('화면 3')];
      state.sceneIdx = Math.max(0, Math.min(saved.sceneIdx || 0, state.scenes.length - 1));
      state.noticeText = saved.noticeText || '';
      state.noticeItems = (Array.isArray(saved.noticeItems) && saved.noticeItems.length)
        ? JSON.parse(JSON.stringify(saved.noticeItems))
        : [{ id: 'w-notice', title: '안내 1', html: escHtml(state.noticeText).replace(/\n/g, '<br>'), fontSize: 16 }];
      state.todayProgress = saved.todayProgress || '';
      state.lessonId = saved.lessonId || ('LSN_' + Date.now());
      state.pickedList = Array.isArray(saved.pickedList) ? saved.pickedList.slice() : [];
      pickedGroupHistory = Array.isArray(saved.pickedGroupList) ? saved.pickedGroupList.slice() : [];
      state.pollQuestion = saved.pollQuestion || '오늘 수업 활동은 어땠나요?';
      state.pollOptions = (Array.isArray(saved.pollOptions) && saved.pollOptions.length) ? saved.pollOptions.slice() : ['아주 좋음', '보통', '어려웠음'];
      state.pollVotes = Array.isArray(saved.pollVotes) ? saved.pollVotes.slice() : [];
      state.pollRevealed = !!saved.pollRevealed;
      state.pollCorrectIdx = typeof saved.pollCorrectIdx === 'number' ? saved.pollCorrectIdx : -1;
      state.remotePollId = saved.remotePollId || '';
      { const o = saved.pollOpen || {}; state.pollOpenShape = o.shape || ''; state.pollFar = o.far || []; state.pollHand = o.hand || []; state.pollPeople = o.people || 0; }
      state.commStop = false;
      state.commMessages = Array.isArray(saved.commMessages) ? saved.commMessages.slice() : [];
      state.voiceNotes = Array.isArray(saved.voiceNotes) ? JSON.parse(JSON.stringify(saved.voiceNotes)) : [];
    } else {
      state.widgets = state.classLayouts[cls] ? Object.assign(defaultWidgets(), JSON.parse(JSON.stringify(state.classLayouts[cls]))) : defaultWidgets();
      dropOldWidgets(state.widgets);
      state.scenes = [makeScene('화면 1'), makeScene('화면 2'), makeScene('화면 3')];
      state.sceneIdx = 0;
      state.noticeText = '';
      state.noticeItems = [{ id: 'w-notice', title: '안내 1', html: '', fontSize: 16 }];
      state.todayProgress = '';
      state.lessonId = 'LSN_' + Date.now();
      state.pickedList = [];
      pickedGroupHistory = [];
      state.pollQuestion = '오늘 수업 활동은 어땠나요?';
      state.pollOptions = ['아주 좋음', '보통', '어려웠음'];
      state.pollVotes = [];
      state.pollRevealed = false;
      state.pollCorrectIdx = -1;
      state.remotePollId = '';
      state.pollOpenShape = ''; state.pollFar = []; state.pollHand = []; state.pollPeople = 0;
      state.commStop = false;
      state.commMessages = [];
      state.voiceNotes = [];
    }
    pollMultiSelected.clear();
    state.editingPast = null;
    const pastBanner = document.getElementById('past-edit-banner');
    if (pastBanner) pastBanner.classList.remove('open');
    if (typeof syncNoticeWidgetsFromState === 'function') syncNoticeWidgetsFromState();
    document.getElementById('today-progress-input').value = state.todayProgress;
    document.getElementById('poll-q-input').value = state.pollQuestion;
    document.getElementById('poll-opts-input').value = state.pollOptions.filter(Boolean).join(', ');
    document.getElementById('picker-name').textContent = state.pickedList.length ? state.pickedList[state.pickedList.length - 1] : '?';
    document.getElementById('picker-history').textContent = state.pickedList.length ? ('뽑힘: ' + state.pickedList.join(', ')) : '';
    const pickerChips = document.getElementById('picker-result-chips');
    if (pickerChips) pickerChips.innerHTML = '';
    if (typeof setPickerFbTarget === 'function') setPickerFbTarget('', '');
  }
  function normalizeRosterClassName(raw) {
    const s = String(raw == null ? '' : raw).trim();
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const dm = s.match(/^(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+\d{4}/);
    if (dm) return (months.indexOf(dm[1]) + 1) + '-' + parseInt(dm[2], 10);
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      const dt = new Date(s);
      if (!isNaN(dt.getTime())) return (dt.getMonth() + 1) + '-' + dt.getDate();
    }
    const isoDate = s.match(/^\d{4}-(\d{1,2})-(\d{1,2})$/);
    if (isoDate) return parseInt(isoDate[1], 10) + '-' + parseInt(isoDate[2], 10);
    return s;
  }
  function getRosterList() {
    return state.rosters[state.selectedClass] || Object.values(state.rosters)[0] || DEFAULT_ROSTERS['1-1'];
  }
  function isStudentExcluded(stu, opts) {
    const st = state.attendanceMap[state.selectedClass + '_' + stu] || '출석';
    if (st === '자리비움') return true;
    if (opts && opts.includeAbsent) return false;
    return st === '결석' || st === '조퇴';
  }
  function getActiveRosterList() {
    return getRosterList().filter(stu => !isStudentExcluded(stu));
  }
  function detectPeriod() {
    const now = new Date();
    const cur = now.getHours() * 60 + now.getMinutes();
    for (const r of state.schedule) {
      const [sh, sm] = (r.start || '').split(':').map(Number);
      const [eh, em] = (r.end || '').split(':').map(Number);
      if (!isNaN(sh) && !isNaN(eh) && cur >= sh * 60 + (sm || 0) - 5 && cur <= eh * 60 + (em || 0)) {
        return r.period;
      }
    }
    return state.selectedPeriod;
  }
  // === 단일 위젯 rAF 갱신 (v4.1 성능 구조 유지) ===
  function applyWidgetGeom(id) {
    const cfg = state.widgets[id];
    const el = document.getElementById(id);
    if (!cfg || !el) return;
    const ws = document.getElementById('workspace');
    const W = Math.max(300, ws.clientWidth || window.innerWidth);
    const H = Math.max(240, ws.clientHeight || (window.innerHeight - 100));
    ['maximized', 'minimized', 'pinned', 'free'].forEach(k => el.classList.toggle(k, !!cfg[k]));
    el.classList.toggle('hidden', !cfg.visible);
    if (!cfg.maximized) {
      cfg.w = Math.min(Math.max(280, cfg.w || 420), W - 8);
      cfg.h = Math.min(Math.max(200, cfg.h || 320), H - 8);
      cfg.x = Math.max(4, Math.min(cfg.x || 10, Math.max(4, W - cfg.w - 4)));
      cfg.y = Math.max(4, Math.min(cfg.y || 10, Math.max(4, H - cfg.h - 4)));
      el.style.left = cfg.x + 'px';
      el.style.top = cfg.y + 'px';
      el.style.width = cfg.w + 'px';
      el.style.height = cfg.minimized ? '' : cfg.h + 'px';
    }
    el.style.zIndex = (cfg.maximized ? 7000 : cfg.alwaysOnTop ? 5000 : cfg.free ? 1000 : 0) + (cfg.z || 10);
    el.style.setProperty('--fs', String(Math.max(0.7, Math.min(2, Number(cfg.fontScale) || 1))));
  }
  let rafId = 0, rafWidgetId = null;
  function queueGeom(id) {
    rafWidgetId = id;
    if (!rafId) {
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (rafWidgetId) {
          applyWidgetGeom(rafWidgetId);
          if (rafWidgetId === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
          rafWidgetId = null;
        }
      });
    }
  }
  function applyWidgets() {
    const bd = state.widgets['w-board'];
    document.body.classList.toggle('board-max', !!(bd && bd.visible && bd.maximized));
    layoutWidgetSlots();
    Object.keys(state.widgets).forEach(applyWidgetGeom);
    document.querySelectorAll('[data-toggle-widget]').forEach(btn => {
      const cfg = state.widgets[btn.dataset.toggleWidget];
      btn.classList.toggle('active', !!(cfg && cfg.visible));
    });
    const lid = document.getElementById('lesson-id-badge');
    if (window.__cbSyncStudentGate) window.__cbSyncStudentGate(false);
    if (lid) lid.textContent = state.lessonId.slice(-6);
    if (window.__cbResizeBoard) window.__cbResizeBoard();
    if (window.__cbWidgetsShown) window.__cbWidgetsShown();
  }
