(() => {
  'use strict';
  const STORAGE_KEY = 'classboard_v4_complete_state_v1';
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
      err._fromServer = true;
      throw err;
    }
    return data || { ok: true };
  }
  function apiGet(action, extra) {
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
      if (!state.gasUrl) return reject(new Error('Apps Script URL이 설정되지 않았습니다.'));
      if (!token) return reject(new Error('API 토큰이 설정되지 않았습니다. 설정에서 토큰을 입력해 주세요.'));
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, String(v)); });
      const sep = state.gasUrl.includes('?') ? '&' : '?';
      const fullUrl = state.gasUrl + sep + qs.toString();
      fetch(fullUrl, { method: 'GET', redirect: 'follow' })
        .then(async r => {
          const txt = await r.text();
          if (!r.ok) throw new Error('HTTP ' + r.status + ' 오류');
          return parseGasJsonText(txt, r.status);
        })
        .then(resolve)
        .catch(err => {
          if (err && err._fromServer) return reject(err);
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
  function apiPost(action, payload) {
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
  const defaultWidgets = () => {
    const ws = document.getElementById('workspace');
    const W = Math.max(320, (ws && ws.clientWidth) || window.innerWidth || 1280);
    const H = Math.max(260, (ws && ws.clientHeight) || ((window.innerHeight || 800) - 100));
    const pad = 10, gap = 10;
    let boardRect, noticeRect, groupsRect;
    if (W >= 780) {
      const usableW = W - pad * 2 - gap;
      const fullH = Math.max(300, H - pad * 2);
      const leftW = Math.max(420, Math.round(usableW * 0.52));
      const rightX = pad + leftW + gap;
      const rightW = Math.max(320, W - rightX - pad);
      const topH = Math.max(260, Math.round((fullH - gap) * 0.46));
      const botY = pad + topH + gap;
      const botH = Math.max(220, fullH - topH - gap);
      boardRect = { x: pad, y: pad, w: leftW, h: fullH };
      noticeRect = { x: pad, y: pad, w: Math.round(W * 0.60), h: Math.round(H * 0.30) };
      groupsRect = { x: pad, y: pad, w: Math.round(W * 0.62), h: Math.round(H * 0.88) };
    } else {
      const fw = Math.max(260, W - pad * 2);
      boardRect = { x: pad, y: pad, w: fw, h: Math.max(220, Math.round(H * 0.45)) };
      noticeRect = { x: pad, y: pad + 18, w: fw, h: Math.max(240, Math.round(H * 0.42)) };
      groupsRect = { x: pad, y: pad + 36, w: fw, h: Math.max(240, Math.round(H * 0.50)) };
    }
    return {
      'w-board':      Object.assign({ visible: false,  z: 10, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 }, boardRect),
      'w-notice':     Object.assign({ visible: false,  z: 11, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 }, noticeRect),
      'w-groups':     Object.assign({ visible: true,  z: 12, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 }, groupsRect),
      'w-attendance': { visible: false, x: Math.round(W*0.04), y: Math.round(H*0.06), w: Math.round(W*0.92), h: Math.round(H*0.82), z: 13, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 },
      'w-timer':      { visible: true, x: Math.round(W*0.65), y: Math.round(H*0.64), w: Math.round(W*0.33), h: Math.round(H*0.30), z: 14, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 },
      'w-picker':     { visible: false, x: Math.round(W*0.65), y: Math.round(H*0.08), w: Math.round(W*0.33), h: Math.round(H*0.42), z: 15, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 },
      'w-poll':       { visible: false, x: Math.round(W*0.18), y: Math.round(H*0.10), w: Math.round(W*0.64), h: Math.round(H*0.72), z: 16, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 },
      'w-voice':      { visible: false, x: 100, y: 65,  w: 370, h: 280, z: 17, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 },
      'w-submit':     { visible: false, x: 115, y: 75,  w: 360, h: 260, z: 18, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 },
      'w-qr':         { visible: false, x: Math.round(W*0.36), y: Math.round(H*0.08), w: 380, h: 520, z: 19, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 },
      'w-cam':        { visible: false, x: 145, y: 40,  w: 370, h: 300, z: 20, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 },
      'w-media':      { visible: false, x: 160, y: 55,  w: 360, h: 255, z: 21, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 },
      'w-comm':       { visible: true, x: Math.round(W*0.65), y: Math.round(H*0.02), w: Math.round(W*0.33), h: Math.round(H*0.60), z: 22, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 }
    };
  };
  const BASE_WIDGET_W = {
    'w-board': 700, 'w-notice': 700, 'w-groups': 950, 'w-attendance': 1250,
    'w-timer': 420, 'w-picker': 440, 'w-poll': 640, 'w-voice': 560,
    'w-submit': 560, 'w-qr': 380, 'w-cam': 640, 'w-media': 640, 'w-comm': 620
  };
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
    commPresets: ['고마워! 💖', '잘했어! 👏', '응원해! 💪', '최고야! ⭐', '사랑해! ❤️', '같이 해서 좋았어 😊'],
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
    gasUrl: GAS_PARAMS.gas || localStorage.getItem('cb_v4_gas_url') || DEFAULT_GAS_URL,
    apiToken: GAS_PARAMS.token || localStorage.getItem('cb_v4_api_token') || '',
    sttProvider: (['student', 'poll', 'voice', 'cam', 'media'].includes(String(GAS_PARAMS.mode || '').toLowerCase())) ? 'none' : (GAS_PARAMS.stt || localStorage.getItem('cb_v4_stt_provider') || 'gemini'),
    deletedVoiceKeys: [],
    savedQrUrls: [],
    qrCustomUrl: '',
    savedLayouts: [],
    sttApiKey: (['student', 'poll', 'voice', 'cam', 'media'].includes(String(GAS_PARAMS.mode || '').toLowerCase())) ? '' : (GAS_PARAMS.sttkey || localStorage.getItem('cb_v4_stt_key') || ''),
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
    b.classList.remove('saving', 'err');
    if (status === 'saving') {
      b.classList.add('saving');
      b.textContent = '저장 중...';
      b.title = '기기와 서버에 자동 저장하는 중입니다.';
    } else if (status === 'ok') {
      b.textContent = `저장됨 ${detail || formatNowKstHm()}`;
      b.title = '기기 및 서버 자동 저장 완료 (눌러서 지금 다시 저장)';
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
      setAutoSaveBadge('err', '서버 연결(교사 코드/토큰) 필요');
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
      setAutoSaveBadge('err', (e && e.message) || '네트워크 오류');
    }).finally(() => {
      serverAutoSaveBusy = false;
      if (serverAutoSaveQueued) {
        serverAutoSaveQueued = false;
        scheduleServerAutoSave(1500);
      }
    });
  }

  function scheduleServerAutoSave(delayMs) {
    clearTimeout(serverAutoSaveTimer);
    serverAutoSaveTimer = setTimeout(() => runServerAutoSave(false), typeof delayMs === 'number' ? delayMs : 3500);
  }

  function persistLocal() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        state.classLayouts[state.selectedClass] = JSON.parse(JSON.stringify(state.widgets));
        snapshotCurrentClass();
        const toSave = Object.assign({}, state);
        delete toSave.sttApiKey;
        delete toSave.sttProvider;
        delete toSave.apiToken;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
      } catch (_) {}
      scheduleServerAutoSave(3500);
    }, 150);
  }
  const REMOTE_HOST_STORAGE_KEY = 'cb_v4_remote_host';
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
    if (state.sttApiKey) {
      payload.stt = state.sttProvider || 'gemini';
      payload.sttkey = state.sttApiKey;
    }
    return Object.keys(payload).length ? encodeBase64UrlJson(payload) : '';
  }
  function decodeTeacherAuthHash(str) {
    try {
      const obj = decodeBase64UrlJson(str);
      if (!obj || typeof obj !== 'object') return null;
      return {
        gas: typeof obj.gas === 'string' ? obj.gas.trim() : '',
        token: typeof obj.token === 'string' ? obj.token.trim() : '',
        stt: typeof obj.stt === 'string' ? obj.stt.trim() : '',
        sttkey: typeof obj.sttkey === 'string' ? obj.sttkey.trim() : ''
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
        if (state.widgets && 'w-mask' in state.widgets) delete state.widgets['w-mask'];
        if (!state.attendanceMemo) state.attendanceMemo = {};
        const legacyStage = Math.max(2, Math.min(6, Number(saved.stageCount || state.stageCount) || 3));
        state.studentStageCount = Math.max(2, Math.min(6, Number(saved.studentStageCount) || legacyStage));
        state.groupStageCount = Math.max(2, Math.min(6, Number(saved.groupStageCount) || legacyStage));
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
          state.commPresets = ['고마워! 💖', '잘했어! 👏', '응원해! 💪', '최고야! ⭐', '사랑해! ❤️', '같이 해서 좋았어 😊'];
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
        if (!Array.isArray(state.deletedVoiceKeys)) state.deletedVoiceKeys = [];
        if (!Array.isArray(state.savedQrUrls)) state.savedQrUrls = [];
        if (typeof state.qrCustomUrl !== 'string') state.qrCustomUrl = '';
        if (!Array.isArray(state.savedLayouts)) state.savedLayouts = [];
      }
      const urlMode = String(GAS_PARAMS.mode || '').toLowerCase();
      const isTeacherUrlMode = (urlMode === 'teacher' || urlMode === 'remote');
      // 교사 전용 해시(#rpair=...&tauth=...)에서 리모컨 연결 정보 + 토큰·전사 키를 한 번에 복원 (학생 모드에서는 절대 저장 금지)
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
                if (auth.sttkey) {
                  state.sttApiKey = auth.sttkey;
                  state.sttProvider = auth.stt || 'gemini';
                  localStorage.setItem('cb_v4_stt_key', state.sttApiKey);
                  localStorage.setItem('cb_v4_stt_provider', state.sttProvider);
                }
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
      const isStudentOnlyUrlMode = ['student', 'poll', 'voice', 'cam', 'media'].includes(urlMode);
      if (GAS_PARAMS.gas) { state.gasUrl = GAS_PARAMS.gas; localStorage.setItem('cb_v4_gas_url', state.gasUrl); }
      if (GAS_PARAMS.token) { state.apiToken = GAS_PARAMS.token; localStorage.setItem('cb_v4_api_token', state.apiToken); }
      if (isStudentOnlyUrlMode) {
        state.sttApiKey = '';
        state.sttProvider = 'none';
      } else if (GAS_PARAMS.sttkey) {
        state.sttApiKey = GAS_PARAMS.sttkey;
        state.sttProvider = GAS_PARAMS.stt || 'gemini';
        localStorage.setItem('cb_v4_stt_key', state.sttApiKey);
        localStorage.setItem('cb_v4_stt_provider', state.sttProvider);
      }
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
      commMessages: (state.commMessages || []).slice(),
      voiceNotes: JSON.parse(JSON.stringify(state.voiceNotes || []))
    };
  }

  function applyClassState(cls) {
    const saved = state.classStates && state.classStates[cls];
    if (saved) {
      state.widgets = Object.assign(defaultWidgets(), saved.widgets ? JSON.parse(JSON.stringify(saved.widgets)) : {});
      if ('w-mask' in state.widgets) delete state.widgets['w-mask'];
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
      state.commMessages = Array.isArray(saved.commMessages) ? saved.commMessages.slice() : [];
      state.voiceNotes = Array.isArray(saved.voiceNotes) ? JSON.parse(JSON.stringify(saved.voiceNotes)) : [];
    } else {
      state.widgets = state.classLayouts[cls] ? Object.assign(defaultWidgets(), JSON.parse(JSON.stringify(state.classLayouts[cls]))) : defaultWidgets();
      if ('w-mask' in state.widgets) delete state.widgets['w-mask'];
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
    el.classList.toggle('hidden', !cfg.visible);
    el.classList.toggle('maximized', !!cfg.maximized);
    el.classList.toggle('tools-open', !!cfg.toolsOpen);
    el.classList.toggle('pinned', !!cfg.pinned);
    el.classList.toggle('minimized', !!cfg.minimized);
    el.style.opacity = String(Math.max(0.3, Math.min(1, (cfg.opacity == null ? 100 : cfg.opacity) / 100)));
    const pinBtn = el.querySelector('.w-pin-btn');
    if (pinBtn) pinBtn.classList.toggle('active-pin', !!cfg.pinned);
    const opRange = el.querySelector('.w-op-range');
    if (opRange) opRange.value = String(cfg.opacity == null ? 100 : cfg.opacity);
    if (!cfg.maximized && !cfg.minimized) {
      cfg.w = Math.min(Math.max(160, cfg.w || 300), Math.max(160, W - 8));
      cfg.h = Math.min(Math.max(120, cfg.h || 200), Math.max(120, H - 8));
      const maxX = Math.max(4, W - cfg.w - 4);
      const maxY = Math.max(4, H - cfg.h - 4);
      cfg.x = Math.max(4, Math.min(cfg.x || 10, maxX));
      cfg.y = Math.max(4, Math.min(cfg.y || 10, maxY));
      el.style.left = cfg.x + 'px';
      el.style.top = cfg.y + 'px';
      el.style.width = cfg.w + 'px';
      el.style.height = cfg.h + 'px';
    } else if (cfg.minimized) {
      el.style.left = (cfg.x || 10) + 'px';
      el.style.top = (cfg.y || 10) + 'px';
      el.style.width = (cfg.w || 300) + 'px';
    }
    el.classList.toggle('always-on-top', !!cfg.alwaysOnTop);
    el.style.zIndex = (cfg.alwaysOnTop ? 5000 : 0) + (cfg.z || 10);
    const baseW = BASE_WIDGET_W[id] || (id.startsWith('w-notice') ? 290 : 320);
    const BASE_WIDGET_H = { 'w-board': 700, 'w-notice': 340, 'w-groups': 720, 'w-attendance': 680, 'w-timer': 320, 'w-picker': 340, 'w-poll': 480, 'w-voice': 460, 'w-submit': 460, 'w-qr': 520, 'w-cam': 480, 'w-media': 420, 'w-comm': 720 };
    const baseH0 = BASE_WIDGET_H[id] || 260;
    const curW = cfg.maximized ? (W - 12) : (cfg.w || baseW);
    const curH0 = cfg.maximized ? (H - 12) : (cfg.h || baseH0);
    // 창 크기와 내용 배율을 하나로 묶음: 너비·높이 중 작은 쪽 비율을 써야
    // 한쪽만 줄여도 내용이 창을 넘치지 않고, 절반으로 줄이면 글씨·카드도 절반이 된다.
    // 글씨 －/＋ 수동 배율(fontScale)은 이 배율에 곱해진다.
    const userScale = Math.max(0.7, Math.min(2.0, Number(cfg.fontScale) || 1));
    const autoScale = Math.min(curW / baseW, curH0 / baseH0);
    const finalScale = Math.max(0.45, Math.min(1.9, autoScale * userScale));
    el.style.setProperty('--w-scale', finalScale.toFixed(3));
    el.style.setProperty('--card-font-scale', finalScale.toFixed(3));
    const fVal = el.querySelector('.w-font-val');
    if (fVal) fVal.textContent = Math.round(userScale * 100) + '%';
    const szBtns = el.querySelectorAll('.w-size-btn');
    if (szBtns.length) {
      szBtns.forEach(b => {
        b.classList.toggle('active', b.dataset.sizePreset === 'full' && !!cfg.maximized);
      });
    }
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
    Object.keys(state.widgets).forEach(applyWidgetGeom);
    document.querySelectorAll('[data-toggle-widget]').forEach(btn => {
      const cfg = state.widgets[btn.dataset.toggleWidget];
      btn.classList.toggle('active', !!(cfg && cfg.visible));
    });
    const lid = document.getElementById('lesson-id-badge');
    if (window.__cbSyncStudentGate) window.__cbSyncStudentGate(false);
    if (lid) lid.textContent = state.lessonId.slice(-6);
    if (window.__cbResizeBoard) window.__cbResizeBoard();
  }
  // === 3. 활동·조 편성 (모둠별 묶음 + 드래그 이동 + 미배정 + 진행률/전원완료 알림 + 피드백 삭제/대상 항상표시) ===
  function getClassGroupNumbers(list) {
    const grpSet = new Set();
    (list || []).forEach(stu => {
      const g = state.groupAssignments[state.selectedClass + '_' + stu];
      if (g) grpSet.add(Number(g));
    });
    const extras = (state.extraGroups && state.extraGroups[state.selectedClass]) || [];
    extras.forEach(g => { if (Number(g) > 0) grpSet.add(Number(g)); });
    return Array.from(grpSet).sort((a, b) => a - b);
  }

  function makeFeedbackSig(f) {
    return `${f.className || ''}|${f.targetType || ''}|${f.targetName || ''}|${f.text || ''}`;
  }
  function makeFeedbackRecordKey(f) {
    if (f && f.id) return 'id:' + f.id;
    return `${f.className || ''}|${f.targetType || ''}|${f.targetName || ''}|${f.text || ''}|${f.time || f.timestamp || ''}`;
  }

  function getStageColorClass(st, maxSt) {
    const s = Number(st) || 0;
    const m = Math.max(1, Number(maxSt) || 3);
    if (s <= 0) return 'stage-0';
    if (s >= m) return 'stage-done';
    if (s === 1) return 'stage-1';
    if (s === 2) return 'stage-2';
    if (s === 3) return 'stage-3';
    if (s === 4) return 'stage-4';
    return 'stage-5';
  }

  function renderRoster() {
    const grid = document.getElementById('roster-grid');
    const gbar = document.getElementById('group-stage-bar');
    const fbSel = document.getElementById('fb-target-select');
    const list = getActiveRosterList();
    const stuMaxStage = Math.max(1, Number(state.studentStageCount || state.stageCount) || 3);
    const grpMaxStage = Math.max(1, Number(state.groupStageCount || state.stageCount) || 3);
    const maxStage = stuMaxStage;
    grid.innerHTML = '';

    let doneCnt = 0;
    const grps = getClassGroupNumbers(list);
    const byGroup = {};
    grps.forEach(g => { byGroup[g] = []; });
    const unassigned = [];

    list.forEach(stu => {
      const key = state.selectedClass + '_' + stu;
      const st = state.studentStage[key] || 0;
      if (st >= stuMaxStage) doneCnt++;
      const g = Number(state.groupAssignments[key] || 0);
      if (g && byGroup[g]) byGroup[g].push(stu);
      else unassigned.push(stu);
    });

    function buildStudentChip(stu, inGroup) {
      const key = state.selectedClass + '_' + stu;
      const st = state.studentStage[key] || 0;
      const chip = document.createElement('div');
      chip.className = 'stu-chip ' + getStageColorClass(st, stuMaxStage);
      chip.dataset.stu = stu;
      const lbl = document.createElement('span');
      lbl.textContent = `${stu} (${st === 0 ? '준비' : st >= stuMaxStage ? '완료' : st + '단계'})`;
      chip.appendChild(lbl);
      if (inGroup) {
        const rmBtn = document.createElement('button');
        rmBtn.className = 'stu-unassign-btn';
        rmBtn.textContent = '×';
        rmBtn.title = '미배정으로 빼기';
        rmBtn.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        rmBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const __before = snapGroupState();
          delete state.groupAssignments[key];
          pushGroupUndo('미배정으로 빼기', __before);
          persistLocal();
          renderRoster();
        });
        chip.appendChild(rmBtn);
      }

      // 클릭(단계 전환) vs 드래그(모둠 이동 / 미배정) 구분
      chip.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.stu-unassign-btn')) return;
        const sx = e.clientX, sy = e.clientY;
        let dragging = false, ghost = null;
        const onMove = (ev) => {
          if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
            dragging = true;
            chip.classList.add('dragging-stu');
            ghost = document.createElement('div');
            ghost.className = 'stu-drag-ghost';
            ghost.textContent = stu;
            document.body.appendChild(ghost);
          }
          if (dragging && ghost) {
            ghost.style.left = ev.clientX + 'px';
            ghost.style.top = ev.clientY + 'px';
            grid.querySelectorAll('.group-box').forEach(b => b.classList.remove('drop-over'));
            const hit = document.elementFromPoint(ev.clientX, ev.clientY);
            const targetBox = hit && hit.closest('.group-box');
            if (targetBox) targetBox.classList.add('drop-over');
          }
        };
        const onUp = (ev) => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          chip.classList.remove('dragging-stu');
          if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
          grid.querySelectorAll('.group-box').forEach(b => b.classList.remove('drop-over'));
          if (dragging) {
            const hit = document.elementFromPoint(ev.clientX, ev.clientY);
            const targetBox = hit && hit.closest('.group-box');
            if (targetBox) {
              const __before = snapGroupState();
              const targetGrp = Number(targetBox.dataset.dropGroup || 0);
              if (targetGrp > 0) {
                state.groupAssignments[key] = targetGrp;
                showToast(`👥 ${stu} → ${targetGrp}조 이동`);
              } else {
                delete state.groupAssignments[key];
                showToast(`👥 ${stu} → 미배정으로 이동`);
              }
              pushGroupUndo('모둠 이동', __before);
              persistLocal();
              renderRoster();
            }
          } else {
            // 일반 클릭: 활동 단계 순환 + 전원 완료 알림 체크
            const prevGrpDone = inGroup && byGroup[inGroup] && byGroup[inGroup].length > 0 &&
              byGroup[inGroup].every(m => (state.studentStage[state.selectedClass + '_' + m] || 0) >= maxStage);
            const prevAllDone = list.length > 0 && doneCnt === list.length;
            const nextSt = (st + 1) % (maxStage + 1);
            const __before = snapGroupState();
            state.studentStage[key] = nextSt;
            pushGroupUndo('활동 단계', __before);
            persistLocal();
            renderRoster();
            if (nextSt >= maxStage) {
              if (inGroup && !prevGrpDone && byGroup[inGroup].every(m => (state.studentStage[state.selectedClass + '_' + m] || 0) >= maxStage)) {
                showToast(`🎉 ${inGroup}조 전원 활동 완료!`);
              }
              if (!prevAllDone && list.length > 0 && list.every(m => (state.studentStage[state.selectedClass + '_' + m] || 0) >= maxStage)) {
                showToast('🏆 전체 학생 활동 완료!');
              }
            }
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });
      return chip;
    }

    if (grps.length) {
      grps.forEach(g => {
        const members = byGroup[g] || [];
        const gDone = members.filter(m => (state.studentStage[state.selectedClass + '_' + m] || 0) >= maxStage).length;
        const pct = members.length ? Math.round((gDone / members.length) * 100) : 0;
        const isAllDone = members.length > 0 && gDone === members.length;
        const gKey = state.selectedClass + '_G' + g;
        const gst = state.groupStage[gKey] || 0;
        const gStageCls = getStageColorClass(gst, grpMaxStage);

        const box = document.createElement('div');
        box.className = 'group-box ' + gStageCls + (isAllDone ? ' all-done' : '');
        box.dataset.dropGroup = String(g);
        box.innerHTML = `
          <div class="group-box-head" title="눌러서 ${g}조 빠른 피드백 열기">
            <span>👥 ${g}조 (${gDone}/${members.length} · ${pct}%)${isAllDone ? ' 🎉' : ''} 💬</span>
            <button class="grp-pill ${gStageCls}" data-gstage="${g}" style="padding:1px 6px;font-size:10.5px;">${gst === 0 ? '준비' : gst >= grpMaxStage ? '완료' : gst + '단계'}</button>
          </div>
          <div class="grp-prog-wrap"><div class="grp-prog-fill" style="width:${pct}%;"></div></div>
          <div class="group-members"></div>`;
        box.querySelector('[data-gstage]').addEventListener('click', (ev) => {
          ev.stopPropagation();
          state.groupStage[gKey] = (gst + 1) % (grpMaxStage + 1);
          persistLocal();
          renderRoster();
        });
        box.addEventListener('click', (ev) => {
          if (ev.target.closest('.stu-chip') || ev.target.closest('[data-gstage]') || ev.target.closest('.stu-unassign-btn')) return;
          if (typeof openGroupFeedbackModal === 'function') openGroupFeedbackModal(g, members);
        });
        const memWrap = box.querySelector('.group-members');
        if (!members.length) {
          memWrap.innerHTML = '<span style="font-size:10.5px;color:#94a3b8;">학생을 여기로 끌어다 놓으세요</span>';
        } else {
          members.forEach(stu => memWrap.appendChild(buildStudentChip(stu, g)));
        }
        grid.appendChild(box);
      });

      // 미배정 영역 (항상 표시해 빼기/다시 넣기 가능)
      const uBox = document.createElement('div');
      uBox.className = 'group-box unassigned-box';
      uBox.dataset.dropGroup = '0';
      uBox.innerHTML = `
        <div class="group-box-head">
          <span>📥 미배정 (${unassigned.length}명)</span>
          <span style="font-size:10px;color:#64748b;">끌어서 모둠에 넣거나 빼기</span>
        </div>
        <div class="group-members"></div>`;
      const uWrap = uBox.querySelector('.group-members');
      if (!unassigned.length) {
        uWrap.innerHTML = '<span style="font-size:10.5px;color:#94a3b8;">여기로 학생을 끌어서 놓으면 모둠에서 빠집니다.</span>';
      } else {
        unassigned.forEach(stu => uWrap.appendChild(buildStudentChip(stu, 0)));
      }
      grid.appendChild(uBox);
    } else {
      // 모둠 편성 전: 미배정 영역에 전원 표시 + 바로 모둠 자동 편성 버튼 노출
      const uBox = document.createElement('div');
      uBox.className = 'group-box unassigned-box';
      uBox.dataset.dropGroup = '0';
      uBox.innerHTML = `<div class="group-box-head"><span>📋 전체 활동 명단 (${list.length}명 · 모둠 편성 전)</span><button type="button" id="btn-auto-groups-inline" class="tool-btn active" style="height:26px;padding:0 9px;font-size:11.5px;">🔀 모둠 자동 편성</button></div><div class="group-members"></div>`;
      const autoInlineBtn = uBox.querySelector('#btn-auto-groups-inline');
      if (autoInlineBtn) {
        autoInlineBtn.addEventListener('click', () => {
          const origBtn = document.getElementById('btn-auto-groups');
          if (origBtn) origBtn.click();
        });
      }
      const uWrap = uBox.querySelector('.group-members');
      list.forEach(stu => uWrap.appendChild(buildStudentChip(stu, 0)));
      grid.appendChild(uBox);
    }

    // 상단 모둠 요약 바 (모둠별 진행률 한눈에 보기)
    if (grps.length) {
      gbar.style.display = 'flex';
      gbar.innerHTML = '';
      grps.forEach(g => {
        const members = byGroup[g] || [];
        const gDone = members.filter(m => (state.studentStage[state.selectedClass + '_' + m] || 0) >= maxStage).length;
        const pct = members.length ? Math.round((gDone / members.length) * 100) : 0;
        const b = document.createElement('button');
        b.className = 'grp-pill' + (members.length && gDone === members.length ? ' done' : '');
        b.textContent = `${g}조 ${pct}%`;
        const gKeyPill = state.selectedClass + '_G' + g;
        const gstPill = state.groupStage[gKeyPill] || 0;
        b.className = 'grp-pill ' + getStageColorClass(gstPill, grpMaxStage);
        b.title = `${g}조 빠른 피드백 열기`;
        b.addEventListener('click', () => {
          if (fbSel) fbSel.value = `group:${g}조`;
          if (typeof openGroupFeedbackModal === 'function') openGroupFeedbackModal(g, members);
        });
        gbar.appendChild(b);
      });
    } else {
      gbar.style.display = 'none';
    }

    // 피드백 대상 셀렉트: 모둠 대상은 편성 전에도 항상 최상단에 눈에 띄게 표시
    if (fbSel) {
      const prev = fbSel.value;
      const grpOpts = grps.length ? grps : [1, 2, 3, 4, 5, 6];
      fbSel.innerHTML =
        `<optgroup label="👥 모둠 대상">` +
        grpOpts.map(g => `<option value="group:${g}조">👥 ${g}조 (모둠)</option>`).join('') +
        `</optgroup>` +
        `<optgroup label="👤 학생 대상">` +
        list.map(s => `<option value="student:${escHtml(s)}">${escHtml(s)}</option>`).join('') +
        `</optgroup>`;
      if (prev && Array.from(fbSel.options).some(o => o.value === prev)) fbSel.value = prev;
    }

    // 8. 완료·미완성·단계별 일괄 피드백 대상 버튼 바 (결석·조퇴·자리비움 자동 제외된 list 기준)
    const batchBar = document.getElementById('stage-batch-fb-bar');
    if (batchBar) {
      batchBar.innerHTML = '';
      const doneStus = list.filter(s => (state.studentStage[state.selectedClass + '_' + s] || 0) >= stuMaxStage);
      const incStus = list.filter(s => (state.studentStage[state.selectedClass + '_' + s] || 0) < stuMaxStage);
      const stageGroups = [
        { label: '완료한 학생', cls: 'stage-done', stus: doneStus, icon: '✅' },
        { label: '아직 미완성', cls: 'stage-incomplete', stus: incStus, icon: '⏳' },
        { label: '준비 중', cls: 'stage-0', stus: list.filter(s => (state.studentStage[state.selectedClass + '_' + s] || 0) === 0), icon: '' }
      ];
      for (let stIdx = 1; stIdx < stuMaxStage; stIdx++) {
        stageGroups.push({
          label: `${stIdx}단계`,
          cls: getStageColorClass(stIdx, stuMaxStage),
          stus: list.filter(s => (state.studentStage[state.selectedClass + '_' + s] || 0) === stIdx),
          icon: ''
        });
      }
      stageGroups.forEach(sg => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'stage-batch-btn ' + sg.cls;
        const isEmpty = sg.stus.length === 0;
        btn.disabled = isEmpty;
        btn.textContent = `${sg.icon ? sg.icon + ' ' : ''}${sg.label} (${sg.stus.length})`;
        btn.addEventListener('click', () => {
          if (isEmpty) return;
          if (typeof openBatchFeedbackModal === 'function') openBatchFeedbackModal(sg.label, sg.stus, sg.cls);
        });
        batchBar.appendChild(btn);
      });
    }

    // 피드백 로그 (일괄 피드백은 1줄로 접고 일괄 되돌리기 제공, 개별 피드백은 항목별 삭제)
    const fbLog = document.getElementById('fb-log-box');
    if (fbLog) {
      const visibleAll = (state.feedbacks || [])
        .filter(f => f.className === state.selectedClass && f.visibility !== 'private');
      const entries = [];
      const seenBatch = new Set();
      for (let i = visibleAll.length - 1; i >= 0; i--) {
        const f = visibleAll[i];
        if (f.batchId) {
          if (seenBatch.has(f.batchId)) continue;
          seenBatch.add(f.batchId);
          const members = visibleAll.filter(x => x.batchId === f.batchId);
          entries.push({ isBatch: true, batchId: f.batchId, label: f.batchLabel || '일괄', text: f.text, members });
        } else {
          entries.push({ isBatch: false, item: f });
        }
        if (entries.length >= 10) break;
      }
      fbLog.innerHTML = '';
      entries.forEach(en => {
        const row = document.createElement('div');
        row.className = 'fb-log-item';
        if (en.isBatch) {
          const namesTitle = en.members.map(m => m.targetName).join(', ');
          row.title = `대상: ${namesTitle}`;
          row.innerHTML =
            `<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">• <b>${escHtml(en.label)} (${en.members.length}명)</b>: ${escHtml(en.text)}</span>` +
            `<button type="button" class="fb-batch-undo-btn" title="이 일괄 피드백 전체 되돌리기">↩️ 되돌리기</button>`;
          row.querySelector('.fb-batch-undo-btn').addEventListener('click', () => {
            if (typeof undoFeedbackBatch === 'function') undoFeedbackBatch(en.batchId);
          });
        } else {
          const f = en.item;
          row.innerHTML = `<span>• <b>${escHtml(f.targetName)}</b>: ${escHtml(f.text)}</span><button class="fb-del-btn" title="피드백 삭제">×</button>`;
          row.querySelector('.fb-del-btn').addEventListener('click', () => {
            const idx = state.feedbacks.indexOf(f);
            if (idx > -1) {
              state.feedbacks.splice(idx, 1);
              if (!Array.isArray(state.deletedFeedbackKeys)) state.deletedFeedbackKeys = [];
              state.deletedFeedbackKeys.push(f.srvKey || makeFeedbackRecordKey(f));
              persistLocal();
              renderRoster();
              showToast('🗑️ 피드백 삭제됨');
            }
          });
        }
        fbLog.appendChild(row);
      });
    }
    const allDoneFlag = list.length > 0 && doneCnt === list.length;
    document.getElementById('groups-mini-stat').textContent = `${doneCnt}/${list.length}` + (allDoneFlag ? ' 🎉' : '');
    renderFeedbackPresets();
    if (typeof renderLiveTicker === 'function') renderLiveTicker();
  }
  // === 4. 출결 현황 (사유 프리셋 + 자리비움 + 현황 요약 + 결석·조퇴·자리비움 연동) ===
  const ATT_REASON_PRESETS = ['병결', '무단결', '인정결', '공결', '알 수 없음'];
  const ATT_AWAY_PRESETS = ['보건실', '상담', '도움반', '동아리·행사', '대회·연습', '행정실·교무실', '기타'];
    function ensureAttQuickModal() {
    let m = document.getElementById('att-quick-modal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'att-quick-modal';
    m.className = 'modal-backdrop';
    m.innerHTML =
      '<div class="modal-box">' +
        '<div class="modal-header">' +
          '<span id="att-qm-title">출결 변경</span>' +
          '<button type="button" class="tool-btn" id="att-qm-close">닫기</button>' +
        '</div>' +
        '<div class="modal-body" style="display:flex;flex-direction:column;gap:8px;">' +
          '<div id="att-qm-statuses" class="att-modal-status-row"></div>' +
          '<div id="att-qm-reason-wrap" style="display:none;">' +
            '<div style="font-size:12.5px;font-weight:800;color:#475569;margin-bottom:6px;">사유 선택</div>' +
            '<div id="att-qm-reasons" class="att-modal-reasons"></div>' +
            '<input id="att-qm-memo" type="text" class="stu-field" autocomplete="off" placeholder="직접 사유 입력 (선택)..." />' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="tool-btn active" id="att-qm-ok">확인</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);
    const closeM = () => m.classList.remove('open');
    m.querySelector('#att-qm-close').addEventListener('click', closeM);
    m.querySelector('#att-qm-ok').addEventListener('click', closeM);
    m.addEventListener('pointerdown', (e) => { if (e.target === m) closeM(); });
    return m;
  }

  function openAttQuickModal(stu) {
    const m = ensureAttQuickModal();
    const key = state.selectedClass + '_' + stu;
    if (!state.attendanceMemo) state.attendanceMemo = {};
    m.querySelector('#att-qm-title').textContent = '📋 ' + stu + ' 출결';

    const renderModalBody = () => {
      const cur = state.attendanceMap[key] || '출석';
      const memoVal = state.attendanceMemo[key] || '';
      const stWrap = m.querySelector('#att-qm-statuses');
      stWrap.innerHTML = '';
      ['출석', '지각', '조퇴', '결석', '자리비움'].forEach(st => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'att-modal-st-btn' + (cur === st ? ' active-' + st : '');
        b.textContent = st;
        b.addEventListener('click', () => {
          const prev = state.attendanceMap[key] || '출석';
          state.attendanceMap[key] = st;
          if (st === '출석' || prev !== st) state.attendanceMemo[key] = '';
          persistLocal();
          renderAttendance();
          renderRoster();
          renderComm();
          if (typeof renderPickerExcludePanel === 'function') renderPickerExcludePanel();
          if (st === '출석') {
            m.classList.remove('open');
          } else {
            renderModalBody();
          }
        });
        stWrap.appendChild(b);
      });

      const rWrap = m.querySelector('#att-qm-reason-wrap');
      const rList = m.querySelector('#att-qm-reasons');
      const memoInp = m.querySelector('#att-qm-memo');
      if (cur === '출석') {
        rWrap.style.display = 'none';
      } else {
        rWrap.style.display = 'block';
        rList.innerHTML = '';
        const presets = cur === '자리비움' ? ATT_AWAY_PRESETS : ATT_REASON_PRESETS;
        presets.forEach(reason => {
          const cb = document.createElement('button');
          cb.type = 'button';
          cb.className = 'att-modal-reason-btn' + (memoVal === reason ? ' active' : '');
          cb.textContent = reason;
          cb.addEventListener('click', () => {
            state.attendanceMemo[key] = (state.attendanceMemo[key] === reason) ? '' : reason;
            persistLocal();
            renderAttendance();
            renderModalBody();
          });
          rList.appendChild(cb);
        });
        memoInp.value = memoVal;
        memoInp.oninput = () => {
          state.attendanceMemo[key] = memoInp.value;
          persistLocal();
          renderAttendance();
        };
      }
    };

    renderModalBody();
    m.classList.add('open');
  }

  function renderAttendance() {
    const grid = document.getElementById('att-grid');
    const sumBar = document.getElementById('att-summary-bar');
    const list = getRosterList();
    if (!state.attendanceMemo) state.attendanceMemo = {};
    grid.innerHTML = '';
    const counts = { '출석': 0, '지각': 0, '조퇴': 0, '결석': 0, '자리비움': 0 };

    list.forEach(stu => {
      const key = state.selectedClass + '_' + stu;
      const cur = state.attendanceMap[key] || '출석';
      if (counts[cur] != null) counts[cur]++;
      const memoVal = (state.attendanceMemo[key] || '').trim();

      const card = document.createElement('div');
      card.className = 'att-card' + (cur !== '출석' ? ' st-' + cur : '');
      const subText = cur !== '출석' ? (memoVal ? (cur + ' · ' + memoVal) : cur) : '';
      card.innerHTML =
        `<div class="att-name">${escHtml(stu)}</div>` +
        (subText ? `<div class="att-sub-line">${escHtml(subText)}</div>` : '');
      card.addEventListener('click', () => openAttQuickModal(stu));
      grid.appendChild(card);
    });

    const absCnt = counts['조퇴'] + counts['결석'];
    const awayCnt = counts['자리비움'];
    const pillExtra = [];
    if (awayCnt) pillExtra.push(`자리비움 ${awayCnt}`);
    if (absCnt) pillExtra.push(`결석·조퇴 ${absCnt}`);
    document.getElementById('att-summary-pill').textContent = `출석 ${counts['출석']}/${list.length}` + (pillExtra.length ? ` (${pillExtra.join(' · ')})` : '');

    if (sumBar) {
      let chipsHtml =
        `<span class="att-sum-chip">전체 ${list.length}</span>` +
        `<span class="att-sum-chip c-출석">출석 ${counts['출석']}</span>`;
      ['지각', '조퇴', '결석', '자리비움'].forEach(st => {
        if (counts[st] > 0) {
          chipsHtml += `<span class="att-sum-chip c-${st}">${st} ${counts[st]}</span>`;
        }
      });
      let wrap = sumBar.querySelector('.att-sum-chips-wrap');
      if (!wrap) {
        sumBar.innerHTML = '';
        wrap = document.createElement('div');
        wrap.className = 'att-sum-chips-wrap';
        sumBar.appendChild(wrap);
      }
      wrap.innerHTML = chipsHtml;
      const allBtn = document.getElementById('btn-att-all-present');
      if (allBtn && allBtn.parentNode !== sumBar) {
        sumBar.appendChild(allBtn);
      }
    }
  }

  // === 7. 실시간 설문 (방식별 옵션, 큰 결과 그래프, 정답 강조, 설문 타이머, 질문 저장) ===
  let pollLock = false;
  function refreshPollAnswerSelect() {
    const sel = document.getElementById('poll-answer-select');
    if (!sel) return;
    let opts = '<option value="-1">정답 없음</option>';
    (state.pollOptions || []).forEach((o, i) => {
      const label = o ? `${i + 1}. ${o}` : `${i + 1}번`;
      opts += `<option value="${i}">정답: ${escHtml(label)}</option>`;
    });
    sel.innerHTML = opts;
    if (state.pollCorrectIdx >= (state.pollOptions || []).length) state.pollCorrectIdx = -1;
    sel.value = String(typeof state.pollCorrectIdx === 'number' ? state.pollCorrectIdx : -1);
  }
  function refreshSavedPollSelect() {
    const sel = document.getElementById('poll-saved-q-select');
    if (!sel) return;
    const prev = sel.value;
    let opts = '<option value="">⭐ 저장 질문...</option>';
    (state.savedPollQuestions || []).forEach(q => {
      opts += `<option value="${escHtml(q.id)}">${escHtml(String(q.question || '').slice(0, 22))}</option>`;
    });
    sel.innerHTML = opts;
    if (prev && Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  }
  function renderPoll() {
    document.getElementById('poll-q-display').textContent = state.pollQuestion;
    document.getElementById('poll-count-pill').textContent = `현재 ${state.pollVotes.length}표`;
    refreshPollAnswerSelect();
    refreshSavedPollSelect();

    const rBadge = document.getElementById('poll-remote-badge');
    if (rBadge) {
      if (state.remotePollId) {
        rBadge.style.display = 'block';
        rBadge.textContent = `📡 원격 설문 ID: ${state.remotePollId}`;
        const qb = document.getElementById('poll-qr-box');
        if (qb && window.__pollRemoteActive) {
          qb.style.display = 'block';
          const base = getAppBaseUrl(); const sep = base.includes('?') ? '&' : '?';
          const gasParam = (state.gasUrl && state.gasUrl !== DEFAULT_GAS_URL) ? '&gas=' + encodeURIComponent(state.gasUrl) : '';
          const tokenParam = state.apiToken ? '&token=' + encodeURIComponent(state.apiToken) : '';
          const pollQrUrl = `${base}${sep}cls=${encodeURIComponent(state.selectedClass)}&period=${encodeURIComponent(state.selectedPeriod)}&mode=poll&pollId=${encodeURIComponent(state.remotePollId)}${gasParam}${tokenParam}`;
          const pImg = document.getElementById('poll-qr-img');
          if (pImg) pImg.dataset.rawUrl = pollQrUrl;
          renderQrLocal('poll-qr-img', pollQrUrl, 170);
        }
      } else {
        rBadge.style.display = 'none';
        const qb = document.getElementById('poll-qr-box'); if (qb) qb.style.display = 'none';
      }
    }
    if (!window.__pollRemoteActive) { const qb2 = document.getElementById('poll-qr-box'); if (qb2) qb2.style.display = 'none'; }
    const grid = document.getElementById('poll-touch-grid');
    const multiBar = document.getElementById('poll-multi-bar');
    const resBox = document.getElementById('poll-result-box');
    const blindBox = document.getElementById('poll-blind-status');
    const revealBtn = document.getElementById('btn-poll-reveal');
    if (revealBtn) revealBtn.textContent = state.pollRevealed ? '📝 투표 화면으로' : '👀 결과 공개';

    const colors = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#4f46e5', '#0d9488', '#ea580c'];

    if (state.pollRevealed) {
      // 결과 공개 시 답지 선택란 숨기고 큰 그래프만 표시
      grid.style.display = 'none';
      if (multiBar) multiBar.style.display = 'none';
      if (blindBox) blindBox.style.display = 'none';
      resBox.style.display = 'flex';
      const total = state.pollVotes.length;
      const cnts = state.pollOptions.map((_, i) => state.pollVotes.filter(v => v === i).length);
      const maxCnt = Math.max(1, ...cnts);
      resBox.innerHTML = state.pollOptions.map((o, i) => {
        const c = cnts[i];
        const pct = total ? Math.round((c / total) * 100) : 0;
        const barW = total ? Math.max(4, Math.round((c / maxCnt) * 100)) : 0;
        const isCorrect = state.pollCorrectIdx === i;
        const label = o ? `${i + 1}. ${escHtml(o)}` : `${i + 1}번`;
        return `
          <div class="poll-bar-row${isCorrect ? ' is-correct' : ''}">
            <div class="poll-bar-head">
              <span>${label}${isCorrect ? '<span class="poll-ans-badge">✅ 정답</span>' : ''}</span>
              <span>${c}표 (${pct}%)</span>
            </div>
            <div class="poll-bar-track">
              <div class="poll-bar-fill" style="width:${barW}%;background:${isCorrect ? '#16a34a' : colors[i % colors.length]};"></div>
            </div>
          </div>`;
      }).join('');
      return;
    }

    // 투표 진행 화면
    grid.style.display = 'grid';
    resBox.style.display = 'none';
    if (blindBox) {
      blindBox.style.display = 'block';
      blindBox.textContent = `현재 ${state.pollVotes.length}표 참여 · 블라인드 중간 집계 (결과 공개 대기)`;
    }
    grid.innerHTML = '';
    state.pollOptions.forEach((opt, i) => {
      const b = document.createElement('button');
      b.className = 'poll-touch-btn' + (state.pollMulti && pollMultiSelected.has(i) ? ' selected' : '');
      b.style.background = colors[i % colors.length];
      b.disabled = pollLock;
      b.textContent = opt ? `${i + 1}. ${opt}` : `${i + 1}번`;
      b.addEventListener('click', () => {
        if (pollLock) return;
        if (state.pollMulti) {
          if (pollMultiSelected.has(i)) pollMultiSelected.delete(i);
          else pollMultiSelected.add(i);
          b.classList.toggle('selected', pollMultiSelected.has(i));
          if (multiBar) multiBar.style.display = pollMultiSelected.size ? 'block' : 'none';
          return;
        }
        pollLock = true;
        state.pollVotes.push(i);
        persistLocal();
        const ov = document.getElementById('poll-voted-overlay');
        ov.classList.add('open');
        renderPoll();
        setTimeout(() => { ov.classList.remove('open'); pollLock = false; renderPoll(); }, 750);
      });
      grid.appendChild(b);
    });
    if (multiBar) multiBar.style.display = (state.pollMulti && pollMultiSelected.size) ? 'block' : 'none';
  }
  // === 8. 음성 기록 (학생 연결 + 즉시 목록 + 교사 쪽 전사 + 삭제) ===
  function extractDriveFileId(url) {
    const m = String(url || '').match(/\/d\/([a-zA-Z0-9_-]+)/) || String(url || '').match(/[?&]id=([a-zA-Z0-9_-]+)/);
    return m ? m[1] : '';
  }
  function makeVoiceSig(v) {
    if (v && v.remoteId) return 'rid:' + String(v.remoteId);
    const fid = (v && v.fileId) || extractDriveFileId(v && v.driveUrl);
    if (fid) return 'fid:' + fid;
    return `${(v && v.targetName) || ''}|${(v && v.text) || ''}|${(v && v.driveUrl) || ''}`;
  }
  function refreshVoiceStudentSelect() {
    const sel = document.getElementById('voice-student-select');
    if (!sel) return;
    const prev = sel.value;
    const list = getRosterList();
    sel.innerHTML = `<option value="">👤 전체(${escHtml(state.selectedClass)}반)</option>` +
      list.map(s => `<option value="${escHtml(s)}">${escHtml(s)}</option>`).join('');
    if (prev && Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  }
  function renderVoiceNotes() {
    refreshVoiceStudentSelect();
    const box = document.getElementById('voice-items-box');
    if (!box) return;
    box.innerHTML = '';
    const notes = state.voiceNotes || [];
    if (!notes.length) {
      box.innerHTML = '<div class="info-card" style="color:#64748b;">저장된 음성 기록이 없습니다. [● 녹음 시작]을 눌러 기록하거나 학생 음성이 자동으로 모입니다.</div>';
      return;
    }
    const startIdx = Math.max(0, notes.length - 25);
    for (let i = notes.length - 1; i >= startIdx; i--) {
      const v = notes[i];
      const d = document.createElement('div');
      d.className = 'info-card voice-item-row';
      const targetTag = v.targetName ? ` · <b>${escHtml(v.targetName)}</b>` : '';
      const groupTag = v.groupName ? ` · ${escHtml(v.groupName)}` : '';
      const fid = v.fileId || extractDriveFileId(v.driveUrl);
      const hasSttKey = !!(state.sttApiKey && state.sttProvider !== 'none');
      const isUntranscribed = !v.text || v.text.includes('확인필요') || v.text.includes('전사 대기') || v.text === '(음성)' || v.text.endsWith('(음성)');
      const trBtnLabel = v.transcribing ? '⏳ 전사 중...' : (v.transcribeQueued ? '🕒 전사 대기' : (isUntranscribed ? '🤖 전사하기' : '🔄 다시 전사'));
      const displayVoiceText = v.transcribing
        ? '🤖 교사 기기에서 전사 중...'
        : (v.transcribeQueued
          ? `${v.category ? '(' + v.category + ') ' : ''}전사 대기`
          : (v.text || '(음성)'));
      const actionLinks =
        `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px;">` +
        (fid ? `<button type="button" class="tool-btn voice-play-btn" style="height:22px;padding:0 7px;font-size:11px;">▶ 듣기</button>` : '') +
        (fid ? `<button type="button" class="tool-btn voice-stt-btn" style="height:22px;padding:0 7px;font-size:11px;"${v.transcribing ? ' disabled' : ''}>${trBtnLabel}</button>` : '') +
        (v.driveUrl ? `<a href="${escHtml(v.driveUrl)}" target="_blank" style="font-size:11.5px;color:#2563eb;">🔗 드라이브</a>` : '') +
        `</div>`;
      d.innerHTML =
        `<div style="flex:1;">` +
        `<div style="font-size:11px;color:#475569;margin-bottom:2px;">[${v.scope === 'private' ? '🔒비공개' : '📢공개'} · ${escHtml(v.ai || 'student')}${groupTag}${targetTag}]</div>` +
        `<div style="font-weight:700;word-break:break-word;">${escHtml(displayVoiceText)}</div>` +
        (!hasSttKey ? `<div class="voice-no-key-badge" style="font-size:11.5px;font-weight:800;color:#b45309;background:#fef3c7;border:1px solid #fcd34d;border-radius:6px;padding:2px 7px;display:inline-block;margin-top:3px;">⚠️ 전사 키 없음</div>` : '') +
        (v.transcribeErr ? `<div style="font-size:11px;color:#dc2626;margin-top:2px;">⚠️ ${escHtml(v.transcribeErr)}</div>` : '') +
        actionLinks +
        `</div>` +
        `<button class="voice-del-btn" title="음성 기록 삭제">×</button>`;
      const playBtn = d.querySelector('.voice-play-btn');
      if (playBtn && fid) {
        playBtn.addEventListener('click', () => {
          if (typeof playRemoteVoiceItem === 'function') playRemoteVoiceItem(v, fid);
        });
      }
      const sttBtn = d.querySelector('.voice-stt-btn');
      if (sttBtn && fid) {
        sttBtn.addEventListener('click', () => {
          if (typeof transcribeStudentVoiceItem === 'function') transcribeStudentVoiceItem(v, true);
        });
      }
      d.querySelector('.voice-del-btn').addEventListener('click', () => {
        const removed = state.voiceNotes.splice(i, 1)[0];
        if (removed) {
          if (!Array.isArray(state.deletedVoiceKeys)) state.deletedVoiceKeys = [];
          state.deletedVoiceKeys.push(makeVoiceSig(removed));
        }
        persistLocal();
        renderVoiceNotes();
        showToast('🗑️ 음성 기록 삭제됨');
      });
      box.appendChild(d);
    }
  }
  // === 13. 긍정 소통 (이름 호칭, 사랑해 프리셋, 적게 받은 학생 강조, 메시지 삭제, 프리셋 편집) ===
  const getShortName = (stu) => {
    const parts = String(stu || '').trim().split(/\s+/);
    return parts.length >= 2 ? parts.slice(1).join(' ') : String(stu || '');
  };
  const COMPOUND_SURNAMES = ['남궁', '선우', '제갈', '황보', '사공', '독고', '서문', '동방'];
  function getGivenName(stu) {
    const full = getShortName(stu).trim();
    if (!full) return '';
    if (full.length >= 4 && COMPOUND_SURNAMES.some(s => full.startsWith(s))) return full.slice(2);
    if (full.length >= 2 && /^[가-힣]+$/.test(full)) return full.slice(1);
    return full;
  }
  function getVocativeName(stu) {
    if (stu === '선생님') return '선생님';
    const given = getGivenName(stu);
    if (!given) return '';
    const lastCode = given.charCodeAt(given.length - 1);
    if (lastCode >= 0xAC00 && lastCode <= 0xD7A3) {
      const hasJong = (lastCode - 0xAC00) % 28 !== 0;
      return given + (hasJong ? '아' : '야');
    }
    return given;
  }
  function getCommPresets() {
    if (!Array.isArray(state.commPresets) || !state.commPresets.length) {
      state.commPresets = ['고마워! 💖', '잘했어! 👏', '응원해! 💪', '최고야! ⭐', '사랑해! ❤️', '같이 해서 좋았어 😊'];
    }
    return state.commPresets;
  }

  let commDragFrom = null, commPendingPair = null;

  function sendCommBetween(fromStu, toStu, msg, isAnon) {
    if (!fromStu || !toStu || !msg) return;
    const fromKey = state.selectedClass + '_' + fromStu;
    const toKey = state.selectedClass + '_' + toStu;
    if (!state.commStats) state.commStats = {};
    if (!state.commStats[fromKey]) state.commStats[fromKey] = { sent: 0, recv: 0 };
    if (!state.commStats[toKey]) state.commStats[toKey] = { sent: 0, recv: 0 };
    state.commStats[fromKey].sent++;
    state.commStats[toKey].recv++;
    const toVoc = getVocativeName(toStu);
    const fromName = getShortName(fromStu);
    const toName = getShortName(toStu);
    const anon = !!isAnon;
    state.commMessages.push({
      id: 'cm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      text: anon ? `💖 익명: "${msg}"` : `💖 ${fromName} → ${toName}: "${toVoc}, ${msg}"`,
      rawMsg: msg,
      anonymous: anon,
      time: new Date().toISOString(),
      fromKey,
      toKey
    });
    persistLocal();
    renderComm();
    showToast(anon ? '💖 익명 응원이 전달됐어요!' : `💖 ${toVoc}, 따뜻한 마음이 전달됐어요!`);
  }

  function openCommPopup(fromStu, toStu) {
    commPendingPair = { fromStu, toStu };
    const toVoc = getVocativeName(toStu);
    const fromName = getShortName(fromStu);
    const toName = getShortName(toStu);
    document.getElementById('comm-popup-title').textContent = `${fromName} → ${toName}에게 전할 말`;
    const chips = document.getElementById('comm-popup-chips');
    chips.innerHTML = '';
    getCommPresets().forEach(txt => {
      const b = document.createElement('button');
      b.className = 'comm-msg-chip';
      b.textContent = `${toVoc}, ${txt}`;
      b.addEventListener('click', () => {
        const anonChk = document.getElementById('comm-popup-anon-chk');
        sendCommBetween(fromStu, toStu, txt, !!(anonChk && anonChk.checked));
        document.getElementById('comm-send-popup').classList.remove('open');
      });
      chips.appendChild(b);
    });
    document.getElementById('comm-popup-custom').value = '';
    document.getElementById('comm-send-popup').classList.add('open');
  }

  document.getElementById('btn-comm-popup-send').addEventListener('click', () => {
    const txt = document.getElementById('comm-popup-custom').value.trim();
    const anonChk = document.getElementById('comm-popup-anon-chk');
    if (commPendingPair && txt) sendCommBetween(commPendingPair.fromStu, commPendingPair.toStu, txt, !!(anonChk && anonChk.checked));
    document.getElementById('comm-send-popup').classList.remove('open');
  });
  document.getElementById('btn-comm-popup-close').addEventListener('click', () => {
    document.getElementById('comm-send-popup').classList.remove('open');
  });

  function renderCommPresetEditor() {
    const box = document.getElementById('comm-preset-edit-list');
    if (!box) return;
    box.innerHTML = '';
    getCommPresets().forEach((txt, idx) => {
      const chip = document.createElement('span');
      chip.className = 'fb-preset-chip praise';
      chip.innerHTML = `<span>${escHtml(txt)}</span><button class="fb-preset-del" title="프리셋 삭제">×</button>`;
      chip.querySelector('.fb-preset-del').addEventListener('click', () => {
        state.commPresets.splice(idx, 1);
        persistLocal();
        renderCommPresetEditor();
        showToast('응원 프리셋 삭제됨');
      });
      box.appendChild(chip);
    });
  }

  function renderComm() {
    renderCommPresetEditor();
    const grid = document.getElementById('comm-card-grid');
    if (grid) {
      grid.innerHTML = '';
      const list = ['선생님'].concat(getActiveRosterList());
      const recvList = list.map(stu => {
        const key = state.selectedClass + '_' + stu;
        return (state.commStats && state.commStats[key] && state.commStats[key].recv) || 0;
      });
      const maxRecv = recvList.length ? Math.max(...recvList) : 0;
      const minRecv = recvList.length ? Math.min(...recvList) : 0;
      const avgRecv = recvList.length ? (recvList.reduce((a, b) => a + b, 0) / recvList.length) : 0;

      list.forEach((stu, idx) => {
        const recv = recvList[idx];
        const isLow = maxRecv > 0 && (recv === minRecv || recv < avgRecv * 0.5);
        const card = document.createElement('div');
        card.className = 'comm-card' + (isLow ? ' low-recv' : '');
        if (stu === '선생님') { card.style.background = '#fef3c7'; card.style.borderColor = '#f59e0b'; }
        card.dataset.stu = stu;
        card.innerHTML =
          `<span>${escHtml(stu)}</span>` +
          (recv > 0 ? `<span class="comm-heart-badge">♥ ${recv}</span>` : '') +
          (isLow ? `<span class="comm-low-badge">💌</span>` : '');
        card.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          commDragFrom = stu;
          card.classList.add('dragging');
          const onMove = (ev) => {
            grid.querySelectorAll('.comm-card').forEach(c => c.classList.remove('drop-hover'));
            const el = document.elementFromPoint(ev.clientX, ev.clientY);
            const target = el && el.closest('.comm-card');
            if (target && target.dataset.stu !== commDragFrom) target.classList.add('drop-hover');
          };
          const onUp = (ev) => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            card.classList.remove('dragging');
            grid.querySelectorAll('.comm-card').forEach(c => c.classList.remove('drop-hover'));
            const el = document.elementFromPoint(ev.clientX, ev.clientY);
            const target = el && el.closest('.comm-card');
            if (target && target.dataset.stu && target.dataset.stu !== commDragFrom) {
              openCommPopup(commDragFrom, target.dataset.stu);
            }
            commDragFrom = null;
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
        grid.appendChild(card);
      });
    }
    const box = document.getElementById('comm-list-box');
    box.innerHTML = '';
    const msgs = state.commMessages || [];
    const startIdx = Math.max(0, msgs.length - 20);
    for (let i = startIdx; i < msgs.length; i++) {
      const m = msgs[i];
      const text = typeof m === 'string' ? m : (m && m.text) || '';
      const d = document.createElement('div');
      d.className = 'info-card comm-msg-row';
      d.innerHTML = `<span>${escHtml(text)}</span><button class="comm-msg-del" title="메시지 삭제">×</button>`;
      d.querySelector('.comm-msg-del').addEventListener('click', () => {
        const removed = state.commMessages.splice(i, 1)[0];
        if (removed && typeof removed === 'object' && state.commStats) {
          if (removed.fromKey && state.commStats[removed.fromKey]) {
            state.commStats[removed.fromKey].sent = Math.max(0, (state.commStats[removed.fromKey].sent || 0) - 1);
          }
          if (removed.toKey && state.commStats[removed.toKey]) {
            state.commStats[removed.toKey].recv = Math.max(0, (state.commStats[removed.toKey].recv || 0) - 1);
          }
        }
        persistLocal();
        renderComm();
        showToast('🗑️ 소통 메시지 삭제됨');
      });
      box.appendChild(d);
    }
    box.scrollTop = box.scrollHeight;
    if (typeof renderLiveTicker === 'function') renderLiveTicker();
  }
  // === 12. 피드백·소통 한 줄 흘러가기 ===
  function formatTickerCommText(m) {
    if (!m) return '';
    const isAnon = !!(typeof m === 'object' && m.anonymous) || /익명/.test(typeof m === 'string' ? m : (m.text || ''));
    if (isAnon) {
      if (typeof m === 'object' && m.rawMsg) return '💬 ' + String(m.rawMsg).trim();
      const raw = String(typeof m === 'string' ? m : (m.text || '')).trim();
      const quoted = raw.match(/"([^"]+)"/);
      if (quoted) return '💬 ' + quoted[1].trim();
      const cleaned = raw.replace(/^[^:]*:\s*/, '').replace(/익명\s*[:·-]?\s*/g, '').trim();
      return '💬 ' + (cleaned || raw);
    }
    return '💬 ' + String(typeof m === 'string' ? m : (m.text || '')).trim();
  }
  function buildLiveTickerItems() {
    const noticeList = [];
    (state.noticeItems || []).forEach((n, nIdx) => {
      const cfg = state.widgets && state.widgets[n.id];
      if (cfg && (cfg.visible === false || cfg.minimized)) return;
      const domEd = document.querySelector(`#${(typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(n.id) : n.id} .notice-editor`);
      const rawHtml = (domEd && domEd.innerHTML !== undefined) ? domEd.innerHTML : String(n.html || '');
      const tmp = document.createElement('div');
      tmp.innerHTML = String(rawHtml || '').replace(/<br\s*\/?>/gi, ' ').replace(/<\/(div|p|li)>/gi, ' ');
      const text = (tmp.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      noticeList.push({ source: 'notice', widgetId: n.id, ts: nIdx, text: '📋 안내: ' + text });
    });
    const feedItems = [];
    const seenBatch = new Set();
    (state.feedbacks || []).forEach((f, idx) => {
      if (!f || f.className !== state.selectedClass || f.visibility === 'private') return;
      if (f.batchId) {
        if (seenBatch.has(f.batchId)) return;
        seenBatch.add(f.batchId);
        const ts = f.time ? Date.parse(f.time) : (1000000 + idx);
        feedItems.push({
          source: 'feedback',
          widgetId: 'w-groups',
          ts: isNaN(ts) ? (1000000 + idx) : ts,
          text: `👏 ${f.batchLabel || '일괄'} (${f.batchCount || 1}명): ${f.text || ''}`
        });
      } else {
        const ts = f.time ? Date.parse(f.time) : (1000000 + idx);
        feedItems.push({
          source: 'feedback',
          widgetId: 'w-groups',
          ts: isNaN(ts) ? (1000000 + idx) : ts,
          text: `👏 ${f.targetName || ''}: ${f.text || ''}`
        });
      }
    });
    (state.commMessages || []).forEach((m, idx) => {
      const text = formatTickerCommText(m);
      if (!text) return;
      const ts = (m && typeof m === 'object' && m.time) ? Date.parse(m.time) : (2000000 + idx);
      feedItems.push({
        source: 'comm',
        widgetId: 'w-comm',
        ts: isNaN(ts) ? (2000000 + idx) : ts,
        text
      });
    });
    feedItems.sort((a, b) => a.ts - b.ts);
    return noticeList.concat(feedItems.slice(-20));
  }
  function updateTickerClock() {
    const el = document.getElementById('live-ticker-clock');
    if (!el) return;
    const parts = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const get = t => (parts.find(x => x.type === t) || {}).value || '';
    el.textContent = get('month') + '월 ' + get('day') + '일 ' + get('weekday') + ' ' + get('hour') + ':' + get('minute');
  }
  updateTickerClock();
  setInterval(updateTickerClock, 10000);
  function setTickerEnabled(enabled) {
    state.tickerEnabled = !!enabled;
    const bar = document.getElementById('live-ticker-bar');
    const dockBtn = document.getElementById('btn-dock-ticker');
    if (bar) bar.classList.toggle('off', !state.tickerEnabled);
    if (dockBtn) dockBtn.classList.toggle('active', state.tickerEnabled);
    persistLocal();
    applyWidgets();
  }
  function renderLiveTicker() {
    const bar = document.getElementById('live-ticker-bar');
    const track = document.getElementById('live-ticker-track');
    const dockBtn = document.getElementById('btn-dock-ticker');
    if (!bar || !track) return;
    const on = state.tickerEnabled !== false;
    bar.classList.toggle('off', !on);
    if (dockBtn) dockBtn.classList.toggle('active', on);
    const items = buildLiveTickerItems();
    track.innerHTML = '';
    if (!items.length) {
      track.classList.add('static-mode');
      const empty = document.createElement('span');
      empty.style.cssText = 'font-size:16px;color:#94a3b8;font-weight:700;';
      empty.textContent = '안내·피드백·소통이 이곳에 흘러갑니다.';
      track.appendChild(empty);
      return;
    }
    const appendPass = () => {
      items.forEach(it => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'live-ticker-item ' + (it.source === 'comm' ? 'src-comm' : (it.source === 'notice' ? 'src-notice' : 'src-fb'));
        b.textContent = it.text;
        b.addEventListener('click', () => {
          const cfg = state.widgets[it.widgetId];
          if (cfg) {
            cfg.visible = true;
            cfg.minimized = false;
            bringToFront(it.widgetId);
            applyWidgets();
            persistLocal();
          }
        });
        track.appendChild(b);
      });
    };
    appendPass();
    if (items.length > 1) { appendPass(); track.classList.remove('static-mode'); }
    else { track.classList.add('static-mode'); track.style.animationDuration = ''; }
    const dur = Math.max(16, Math.min(60, Math.max(3, items.length) * 6));
    track.style.animationDuration = dur + 's';
  }
  // === 10. QR 연결 ===
  function getAppBaseUrl() {
    const loc = (window.location.href || '').split('?')[0];
    if (!hasGasServer() && /^https?:\/\//i.test(loc)) return loc;
    if (GAS_PARAMS.webAppUrl && GAS_PARAMS.webAppUrl.startsWith('http')) return GAS_PARAMS.webAppUrl;
    if (state.gasUrl && state.gasUrl.startsWith('http')) return state.gasUrl;
    return loc;
  }
  // QR은 토큰이 실린 주소가 외부로 나가지 않도록 브라우저 안에서 직접 생성한다.
  const __qrPending = {};
  function renderQrLocal(imgId, url, size) {
    const img = document.getElementById(imgId);
    if (!img) return;
    const draw = () => {
      if (typeof window.qrcode !== 'function') return false;
      try {
        let qr = null;
        for (let t = 4; t <= 24; t++) {
          try { qr = window.qrcode(t, 'M'); qr.addData(url); qr.make(); break; }
          catch (_) { qr = null; }
        }
        if (!qr) return false;
        const count = qr.getModuleCount();
        const scale = Math.max(2, Math.ceil(size / count));
        const quiet = 4 * scale;
        const cv = document.createElement('canvas');
        cv.width = count * scale + quiet * 2;
        cv.height = count * scale + quiet * 2;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.fillStyle = '#000000';
        for (let r = 0; r < count; r++) {
          for (let c = 0; c < count; c++) {
            if (qr.isDark(r, c)) ctx.fillRect(quiet + c * scale, quiet + r * scale, scale, scale);
          }
        }
        img.src = cv.toDataURL('image/png');
        return true;
      } catch (_) { return false; }
    };
    if (draw()) { delete __qrPending[imgId]; return; }
    // defer 라이브러리가 아직 안 왔으면 잠시 기다렸다 다시 그린다. 주소 텍스트는 이미 표시돼 있다.
    __qrPending[imgId] = url;
    img.removeAttribute('src');
    img.alt = 'QR 생성 중 — 아래 주소를 사용하세요';
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      if (__qrPending[imgId] !== url) { clearInterval(timer); return; }
      if (draw()) { delete __qrPending[imgId]; clearInterval(timer); }
      else if (tries >= 25) { clearInterval(timer); img.alt = 'QR을 만들 수 없습니다 — 아래 주소를 사용하세요'; }
    }, 200);
  }
  function refreshSavedQrSelect() {
    const sel = document.getElementById('qr-saved-select');
    if (!sel) return;
    const prev = sel.value;
    let opts = '<option value="">⭐ 자주 쓰는 주소...</option>';
    (state.savedQrUrls || []).forEach(it => {
      opts += `<option value="${escHtml(it.id)}">${escHtml(it.name || it.url)}</option>`;
    });
    sel.innerHTML = opts;
    if (prev && Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  }
  function buildVoiceQrUrl() {
    const base = getAppBaseUrl();
    const sep = base.includes('?') ? '&' : '?';
    const gasParam = (state.gasUrl && state.gasUrl !== DEFAULT_GAS_URL) ? '&gas=' + encodeURIComponent(state.gasUrl) : '';
    const tokenParam = state.apiToken ? '&token=' + encodeURIComponent(state.apiToken) : '';
    // 학생용 음성 QR에는 전사 키(sttApiKey)나 리모컨 키(rpair/tauth)를 절대 포함하지 않는다.
    return `${base}${sep}cls=${encodeURIComponent(state.selectedClass)}&period=${encodeURIComponent(state.selectedPeriod)}&mode=voice${gasParam}${tokenParam}`;
  }
  function renderVoiceQr() {
    const box = document.getElementById('voice-qr-box');
    const img = document.getElementById('voice-qr-img');
    if (!box || !img) return;
    const url = buildVoiceQrUrl();
    img.dataset.rawUrl = url;
    if (box.classList.contains('open')) {
      renderQrLocal('voice-qr-img', url, 170);
    }
  }
  function refreshQr() {
    refreshSavedQrSelect();
    if (!['normal', 'teacher', 'custom'].includes(state.qrMode)) {
      state.qrMode = 'normal';
    }
    let title = '📱 모바일 수업 접속 QR';
    let url = '';
    if (state.qrMode === 'custom') {
      const inp = document.getElementById('qr-custom-url-input');
      const raw = (state.qrCustomUrl || (inp && inp.value) || '').trim();
      title = '🌐 웹 주소 QR';
      url = raw || 'https://';
    } else if (state.qrMode === 'teacher') {
      title = '📱 교사 리모컨 연결 QR (리모컨·피드백·전사)';
      url = buildTeacherUnifiedQrUrl('remote', typeof remoteHostCfg !== 'undefined' ? remoteHostCfg : null);
    } else {
      const base = getAppBaseUrl();
      const sep = base.includes('?') ? '&' : '?';
      const gasParam = (state.gasUrl && state.gasUrl !== DEFAULT_GAS_URL) ? '&gas=' + encodeURIComponent(state.gasUrl) : '';
      const tokenParam = state.apiToken ? '&token=' + encodeURIComponent(state.apiToken) : '';
      url = `${base}${sep}cls=${encodeURIComponent(state.selectedClass)}&period=${encodeURIComponent(state.selectedPeriod)}&mode=student${gasParam}${tokenParam}`;
    }
    document.getElementById('qr-title-label').textContent = title;
    const qrUrlEl = document.getElementById('qr-url-text');
    qrUrlEl.dataset.rawUrl = url;
    qrUrlEl.textContent = (state.qrMode === 'teacher' || /[?&#](sttkey|rkey|rpair|tauth)=/i.test(url))
      ? '🔒 교사 전용 주소 (리모컨 키·토큰·전사키 숨김 — QR 촬영 또는 [주소 복사] 사용)'
      : (/[?&#]token=/i.test(url)
        ? '🔒 접속 주소 (인증 토큰 숨김 — QR 촬영 또는 [주소 복사] 사용)'
        : url);
    renderQrLocal('qr-img', url, 176);
    renderVoiceQr();
  }
  // === 5. 타이머 (타이머/스톱워치 전환, 알림음, 임박 색 변화, 실행 중 시간 추가, 전체화면) ===
  let timerMode = 'timer', timerSec = 180, swSec = 0, timerRunning = false, timerInterval = null;
  function playTimerBeep() {
    const chk = document.getElementById('chk-timer-sound');
    if (chk && !chk.checked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 6;
      const master = ctx.createGain();
      master.gain.value = 0.92;
      comp.connect(master);
      master.connect(ctx.destination);
      const pattern = [
        { t: 0.00, f: 880, d: 0.22 }, { t: 0.24, f: 1108.7, d: 0.22 }, { t: 0.48, f: 1318.5, d: 0.35 },
        { t: 0.90, f: 880, d: 0.22 }, { t: 1.14, f: 1108.7, d: 0.22 }, { t: 1.38, f: 1760, d: 0.50 }
      ];
      pattern.forEach(n => {
        ['triangle', 'sine'].forEach((wave, wi) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = wave;
          osc.frequency.value = wi === 0 ? n.f : n.f * 2;
          g.gain.setValueAtTime(0.001, ctx.currentTime + n.t);
          g.gain.exponentialRampToValueAtTime(wi === 0 ? 0.85 : 0.32, ctx.currentTime + n.t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + n.t + n.d);
          osc.connect(g);
          g.connect(comp);
          osc.start(ctx.currentTime + n.t);
          osc.stop(ctx.currentTime + n.t + n.d + 0.03);
        });
      });
      setTimeout(() => { try { ctx.close(); } catch (_) {} }, 2200);
    } catch (_) {}
  }
  function playClassroomSfx(kind) {
    const chk = document.getElementById('chk-timer-sound');
    if (chk && !chk.checked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      const master = ctx.createGain();
      master.gain.value = 0.88;
      comp.connect(master);
      master.connect(ctx.destination);
      const playNote = (t, freq, dur, wave, vol) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = wave || 'triangle';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0.001, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(vol || 0.7, ctx.currentTime + t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + dur);
        osc.connect(g);
        g.connect(comp);
        osc.start(ctx.currentTime + t);
        osc.stop(ctx.currentTime + t + dur + 0.02);
      };
      if (kind === 'fanfare') {
        [[0,523.25,0.14],[0.14,659.25,0.14],[0.28,783.99,0.14],[0.42,1046.5,0.45],[0.42,659.25,0.45],[0.42,783.99,0.45]]
          .forEach(([t,f,d]) => playNote(t, f, d, 'sawtooth', 0.45));
      } else if (kind === 'dingdong') {
        [[0,523.25,0.22],[0.22,659.25,0.22],[0.44,783.99,0.22],[0.66,1046.5,0.42]]
          .forEach(([t,f,d]) => playNote(t, f, d, 'sine', 0.75));
      } else if (kind === 'buzzer') {
        [[0,150,0.45],[0,158,0.45]].forEach(([t,f,d]) => playNote(t, f, d, 'sawtooth', 0.55));
      } else if (kind === 'bell') {
        [[0,1567.98,0.9],[0,3135.96,0.55],[0.02,2349.3,0.45]].forEach(([t,f,d]) => playNote(t, f, d, 'sine', 0.65));
      } else if (kind === 'drumroll') {
        for (let i = 0; i < 12; i++) {
          playNote(i * 0.075, 130 + (i % 2) * 25, 0.06, 'triangle', 0.65);
        }
        playNote(0.95, 523.25, 0.35, 'sawtooth', 0.5);
        playNote(0.95, 783.99, 0.35, 'triangle', 0.5);
      } else if (kind === 'picker') {
        [0, 0.07, 0.14, 0.21].forEach((t, i) => playNote(t, 660 + i * 110, 0.07, 'triangle', 0.55));
        playNote(0.30, 1046.5, 0.28, 'sine', 0.8);
        playNote(0.30, 1318.5, 0.28, 'sine', 0.45);
      } else if (kind === 'praise') {
        [[0,659.25,0.13],[0.11,783.99,0.13],[0.22,1046.5,0.30]].forEach(([t,f,d]) => playNote(t, f, d, 'sine', 0.75));
      } else if (kind === 'warn') {
        [[0,392,0.18],[0.20,311.1,0.30]].forEach(([t,f,d]) => playNote(t, f, d, 'triangle', 0.7));
      } else if (kind === 'clap') {
        const bufSize = Math.floor(ctx.sampleRate * 0.08);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.25));
        [0, 0.13, 0.26, 0.39, 0.52, 0.68].forEach(t => {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const flt = ctx.createBiquadFilter();
          flt.type = 'bandpass';
          flt.frequency.value = 1400;
          const g = ctx.createGain();
          g.gain.value = 0.85;
          src.connect(flt); flt.connect(g); g.connect(comp);
          src.start(ctx.currentTime + t);
        });
      }
      setTimeout(() => { try { ctx.close(); } catch (_) {} }, 1800);
    } catch (_) {}
  }
  function formatTimerKorean(sec) {
    const v = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(v / 60);
    const s = String(v % 60).padStart(2, '0');
    return `${m}분 ${s}초`;
  }
  function renderTimer() {
    const val = Math.max(0, Math.floor(Number(timerMode === 'stopwatch' ? swSec : timerSec) || 0));
    const m = Math.floor(val / 60);
    const s = val % 60;
    const dig = document.getElementById('timer-digits');
    const elM10 = document.getElementById('td-m10');
    const elM1 = document.getElementById('td-m1');
    const elS10 = document.getElementById('td-s10');
    const elS1 = document.getElementById('td-s1');
    if (elM10 && elM1 && elS10 && elS1) {
      elM10.textContent = String(Math.floor(m / 10));
      elM1.textContent = String(m % 10);
      elS10.textContent = String(Math.floor(s / 10));
      elS1.textContent = String(s % 10);
      dig.querySelectorAll('.timer-arrow-btn').forEach(btn => {
        btn.style.display = timerMode === 'timer' ? 'inline-flex' : 'none';
      });
    } else if (dig) {
      dig.textContent = formatTimerKorean(val);
    }
    dig.classList.remove('warn-30', 'warn-10');
    if (timerMode === 'timer') {
      if (timerSec <= 10) dig.classList.add('warn-10');
      else if (timerSec <= 30) dig.classList.add('warn-30');
    }
    const titleLbl = document.getElementById('timer-title-lbl');
    if (titleLbl) titleLbl.textContent = timerMode === 'stopwatch' ? '⏰ 알람 · 스톱워치' : '⏰ 알람';
    const bT = document.getElementById('btn-tmode-timer');
    const bS = document.getElementById('btn-tmode-sw');
    if (bT) bT.classList.toggle('active', timerMode === 'timer');
    if (bS) bS.classList.toggle('active', timerMode === 'stopwatch');
    const pRow = document.getElementById('timer-preset-row');
    const aRow = document.getElementById('timer-add-row');
    const sRow = document.getElementById('timer-sub-row');
    const dWrap = document.getElementById('timer-direct-wrap');
    if (pRow) pRow.style.display = timerMode === 'timer' ? 'flex' : 'none';
    if (aRow) aRow.style.display = timerMode === 'timer' ? 'flex' : 'none';
    if (sRow) sRow.style.display = timerMode === 'timer' ? 'flex' : 'none';
    if (dWrap) dWrap.style.display = timerMode === 'timer' ? 'inline-flex' : 'none';
    document.getElementById('btn-timer-toggle').textContent = timerRunning ? '⏸ 일시정지' : '▶ 시작';
    if (window.__cbRemoteNotify) window.__cbRemoteNotify();
  }
  // === 위젯 상호작용 (단일 위젯 rAF 드래그/리사이즈 + 제어 메뉴 + 전역 Undo 연동) ===
  function bringToFront(id) {
    const cfg = state.widgets[id];
    if (!cfg) return;
    const sameTier = Object.values(state.widgets).filter(c => !!c.alwaysOnTop === !!cfg.alwaysOnTop);
    cfg.z = Math.max(...sameTier.map(c => c.z || 10), 10) + 1;
    const el = document.getElementById(id);
    if (el) el.style.zIndex = (cfg.alwaysOnTop ? 5000 : 0) + cfg.z;
  }
  function sendToBack(id) {
    const cfg = state.widgets[id];
    if (!cfg) return;
    const sameTier = Object.values(state.widgets).filter(c => !!c.alwaysOnTop === !!cfg.alwaysOnTop);
    const minZ = Math.min(...sameTier.map(c => c.z || 10), 10);
    if (minZ <= 2) {
      sameTier.forEach(c => { c.z = (c.z || 10) + 10; });
      cfg.z = 5;
    } else {
      cfg.z = minZ - 1;
    }
    applyWidgets();
  }
  function stepWidgetZ(id, dir) {
    const cfg = state.widgets[id];
    if (!cfg) return;
    const peers = Object.entries(state.widgets)
      .filter(([, c]) => c && c.visible && !!c.alwaysOnTop === !!cfg.alwaysOnTop)
      .sort((a, b) => (a[1].z || 10) - (b[1].z || 10));
    peers.forEach(([, c], idx) => { c.z = 10 + idx * 2; });
    const idx = peers.findIndex(([k]) => k === id);
    if (idx < 0) return;
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= peers.length) return;
    const tmp = peers[idx][1].z;
    peers[idx][1].z = peers[swapIdx][1].z;
    peers[swapIdx][1].z = tmp;
    applyWidgets();
  }
  function closeWidgetWithUndo(id) {
    const cfg = state.widgets[id];
    if (!cfg || !cfg.visible) return;
    cfg.visible = false;
    if (window.__cbPushUndo) {
      window.__cbPushUndo({
        label: '위젯 닫기',
        undo: () => { if (state.widgets[id]) { state.widgets[id].visible = true; bringToFront(id); applyWidgets(); } },
        redo: () => { if (state.widgets[id]) { state.widgets[id].visible = false; applyWidgets(); } }
      });
    }
    persistLocal();
    applyWidgets();
  }

  let ctxTargetWidgetId = null;
  let suppressNextCtxClick = false;
  function closeWidgetCtxMenu() {
    const menu = document.getElementById('widget-ctx-menu');
    if (menu) menu.classList.remove('open');
    ctxTargetWidgetId = null;
  }
  function openWidgetCtxMenu(id, clientX, clientY) {
    const cfg = state.widgets[id];
    const win = document.getElementById(id);
    const menu = document.getElementById('widget-ctx-menu');
    if (!cfg || !win || !menu) return;
    ctxTargetWidgetId = id;
    document.getElementById('wctx-title').textContent = (win.dataset.wname || '위젯') + ' 제어';
    const aotBtn = document.getElementById('wctx-aot-btn');
    const aotSt = document.getElementById('wctx-aot-state');
    aotBtn.classList.toggle('active-on', !!cfg.alwaysOnTop);
    aotSt.textContent = cfg.alwaysOnTop ? 'ON' : '';
    const pinBtn = document.getElementById('wctx-pin-btn');
    const pinSt = document.getElementById('wctx-pin-state');
    if (pinBtn) pinBtn.classList.toggle('active-on', !!cfg.pinned);
    if (pinSt) pinSt.textContent = cfg.pinned ? 'ON' : '';
    const minBtn = document.getElementById('wctx-min-btn');
    const minSt = document.getElementById('wctx-min-state');
    if (minBtn) {
      minBtn.classList.toggle('active-on', !!cfg.minimized);
      const sp = minBtn.querySelector('span');
      if (sp) sp.textContent = cfg.minimized ? '– 창 펼치기' : '– 창 접기';
    }
    if (minSt) minSt.textContent = cfg.minimized ? '접힘' : '';
    const op = cfg.opacity == null ? 100 : cfg.opacity;
    document.getElementById('wctx-opacity').value = String(op);
    document.getElementById('wctx-opacity-val').textContent = op + '%';
    document.getElementById('wctx-tools-btn').innerHTML = `<span>🎛️ ${cfg.toolsOpen ? '도구 숨기기' : '도구 보이기'}</span>`;
    document.getElementById('wctx-max-btn').innerHTML = `<span>⛶ ${cfg.maximized ? '원래 크기' : '전체화면'}</span>`;
    menu.classList.add('open');
    const mw = menu.offsetWidth || 200;
    const mh = menu.offsetHeight || 280;
    const x = Math.max(8, Math.min(clientX, window.innerWidth - mw - 8));
    const y = Math.max(8, Math.min(clientY, window.innerHeight - mh - 8));
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
  }


  // === [2묶음] 칠판 조작: 아래 잡기 바 · 8방향 크기 조절 · 크기 프리셋 · 활동/소통 글씨 크기 ===
  function applyWidgetSizePreset(id, preset) {
    const cfg = state.widgets[id];
    if (!cfg || cfg.pinned) return;
    const ws = document.getElementById('workspace');
    const W = Math.max(320, (ws && ws.clientWidth) || window.innerWidth || 1280);
    const H = Math.max(260, (ws && ws.clientHeight) || ((window.innerHeight || 800) - 100));
    const prev = { x: cfg.x, y: cfg.y, w: cfg.w, h: cfg.h, maximized: !!cfg.maximized, minimized: !!cfg.minimized };
    cfg.minimized = false;
    if (preset === 'full') {
      cfg.maximized = true;
    } else {
      cfg.maximized = false;
      let nw = cfg.w || 360;
      let nh = cfg.h || 280;
      if (preset === 'sm') {
        nw = Math.max(260, Math.min(380, Math.round(W * 0.28)));
        nh = Math.max(190, Math.min(320, Math.round(H * 0.34)));
      } else if (preset === 'md') {
        nw = Math.max(340, Math.min(640, Math.round(W * 0.44)));
        nh = Math.max(260, Math.min(540, Math.round(H * 0.52)));
      } else if (preset === 'lg') {
        nw = Math.max(480, Math.min(W - 24, Math.round(W * 0.68)));
        nh = Math.max(340, Math.min(H - 24, Math.round(H * 0.76)));
      }
      cfg.w = Math.min(nw, Math.max(240, W - 8));
      cfg.h = Math.min(nh, Math.max(160, H - 8));
      cfg.x = Math.max(4, Math.min(cfg.x || 10, Math.max(4, W - cfg.w - 4)));
      cfg.y = Math.max(4, Math.min(cfg.y || 10, Math.max(4, H - cfg.h - 4)));
    }
    const next = { x: cfg.x, y: cfg.y, w: cfg.w, h: cfg.h, maximized: !!cfg.maximized, minimized: !!cfg.minimized };
    if (window.__cbPushUndo) {
      window.__cbPushUndo({
        label: '위젯 크기 프리셋',
        undo: () => {
          if (!state.widgets[id]) return;
          Object.assign(state.widgets[id], prev);
          applyWidgetGeom(id);
          if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
        },
        redo: () => {
          if (!state.widgets[id]) return;
          Object.assign(state.widgets[id], next);
          applyWidgetGeom(id);
          if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
        }
      });
    }
    bringToFront(id);
    applyWidgetGeom(id);
    if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
    persistLocal();
  }

  function adjustWidgetFontScale(id, delta, reset) {
    const cfg = state.widgets[id];
    if (!cfg) return;
    const cur = Number(cfg.fontScale) || 1;
    const next = reset ? 1 : Math.round(Math.max(0.7, Math.min(2.0, cur + delta)) * 10) / 10;
    cfg.fontScale = next;
    applyWidgetGeom(id);
    persistLocal();
  }

  function setupWidgetBundle2Controls(win, id) {
    if (!win || win.dataset.b2Bound === '1') return;
    win.dataset.b2Bound = '1';

    // 2. 네 변·모서리 전체 크기 조절 (기존 se .resize-handle 유지 + n/s/e/w/nw/ne/sw 7방향 추가)
    const dirs = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw'];
    dirs.forEach((dir) => {
      if (win.querySelector('.w-resize-edge.edge-' + dir)) return;
      const edge = document.createElement('div');
      edge.className = 'w-resize-edge edge-' + dir;
      edge.dataset.rdir = dir;
      edge.addEventListener('pointerdown', (e) => {
        if (e.button === 2) return;
        const cfg = state.widgets[id];
        if (!cfg || cfg.pinned || cfg.minimized) return;
        e.preventDefault();
        e.stopPropagation();
        bringToFront(id);
        const ws = document.getElementById('workspace');
        const W = Math.max(300, (ws && ws.clientWidth) || window.innerWidth);
        const H = Math.max(240, (ws && ws.clientHeight) || (window.innerHeight - 100));
        if (cfg.maximized) {
          cfg.x = 6;
          cfg.y = 6;
          cfg.w = Math.max(240, W - 12);
          cfg.h = Math.max(160, H - 12);
          cfg.maximized = false;
          applyWidgetGeom(id);
        }
        const sx = e.clientX, sy = e.clientY;
        const ox = cfg.x, oy = cfg.y, ow = cfg.w, oh = cfg.h;
        const minW = 160, minH = 120;
        try { edge.setPointerCapture(e.pointerId); } catch (_) {}
        const onM = (ev) => {
          const cur = state.widgets[id];
          if (!cur) return;
          const dx = ev.clientX - sx;
          const dy = ev.clientY - sy;
          if (dir.includes('e')) {
            cur.w = Math.max(minW, Math.min(ow + dx, W - 4 - ox));
          }
          if (dir.includes('s')) {
            cur.h = Math.max(minH, Math.min(oh + dy, H - 4 - oy));
          }
          if (dir.includes('w')) {
            const rightEdge = ox + ow;
            const nextX = Math.max(4, Math.min(ox + dx, rightEdge - minW));
            cur.x = nextX;
            cur.w = rightEdge - nextX;
          }
          if (dir.includes('n')) {
            const bottomEdge = oy + oh;
            const nextY = Math.max(4, Math.min(oy + dy, bottomEdge - minH));
            cur.y = nextY;
            cur.h = bottomEdge - nextY;
          }
          queueGeom(id);
        };
        const onU = () => {
          edge.removeEventListener('pointermove', onM);
          edge.removeEventListener('pointerup', onU);
          edge.removeEventListener('pointercancel', onU);
          const cur = state.widgets[id];
          if (cur && (Math.abs(cur.x - ox) > 2 || Math.abs(cur.y - oy) > 2 || Math.abs(cur.w - ow) > 2 || Math.abs(cur.h - oh) > 2) && window.__cbPushUndo) {
            const nx = cur.x, ny = cur.y, nw = cur.w, nh = cur.h;
            window.__cbPushUndo({
              label: '위젯 크기 조절',
              undo: () => {
                if (state.widgets[id]) {
                  state.widgets[id].x = ox; state.widgets[id].y = oy;
                  state.widgets[id].w = ow; state.widgets[id].h = oh;
                  applyWidgetGeom(id);
                  if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
                }
              },
              redo: () => {
                if (state.widgets[id]) {
                  state.widgets[id].x = nx; state.widgets[id].y = ny;
                  state.widgets[id].w = nw; state.widgets[id].h = nh;
                  applyWidgetGeom(id);
                  if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
                }
              }
            });
          }
          persistLocal();
        };
        edge.addEventListener('pointermove', onM);
        edge.addEventListener('pointerup', onU);
        edge.addEventListener('pointercancel', onU);
      });
      win.appendChild(edge);
    });

    // 3. 크기 프리셋은 모서리 끌기와 중복이라 제거 (2026-12-23)
    const drawer = win.querySelector('.w-drawer');
    if (drawer && id === 'w-groups' && !drawer.querySelector('.w-fb-toggle')) {
      const fbBtn = document.createElement('button');
      fbBtn.type = 'button'; fbBtn.className = 'tool-btn w-fb-toggle'; fbBtn.textContent = '💬 피드백 열기/닫기';
      fbBtn.addEventListener('click', () => win.classList.toggle('fb-open'));
      drawer.appendChild(fbBtn);
    }

    // 4. 활동(#w-groups)·소통(#w-comm) 아래쪽 도구 바에 글씨 －/＋ 수동 조절 추가 (위젯별 저장)
    if (drawer && !drawer.querySelector('.w-font-ctrl-group')) {
      const fGroup = document.createElement('span');
      fGroup.className = 'w-font-ctrl-group';
      fGroup.innerHTML =
        '<span class="w-ctrl-lbl">글씨</span>' +
        '<button type="button" class="tool-btn w-font-btn" data-fdelta="-0.1" title="글씨 작게">－</button>' +
        '<span class="w-font-val" title="눌러서 기본 크기(100%)로 복원">100%</span>' +
        '<button type="button" class="tool-btn w-font-btn" data-fdelta="0.1" title="글씨 크게">＋</button>';
      fGroup.querySelectorAll('.w-font-btn').forEach((btn) => {
        btn.addEventListener('click', () => adjustWidgetFontScale(id, Number(btn.dataset.fdelta), false));
      });
      const fVal = fGroup.querySelector('.w-font-val');
      if (fVal) {
        fVal.addEventListener('click', () => adjustWidgetFontScale(id, 0, true));
      }
      drawer.appendChild(fGroup);
    }
  }

  function bindSingleWidget(win) {
    if (!win || win.dataset.bound === '1') return;
    win.dataset.bound = '1';
    const id = win.id;
    win.addEventListener('pointerdown', () => bringToFront(id));
    setupWidgetBundle2Controls(win, id);
    // 길게 누르면 이동 모드: 어디를 잡아도 끌기, 도구는 아래쪽 버튼 줄
    const __pg = win.querySelector('.w-pill-group');
    if (__pg && !__pg.querySelector('.w-move-done-btn')) {
      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'w-pill w-move-done-btn';
      doneBtn.textContent = '✓ 완료';
      doneBtn.title = '이동 모드 종료';
      doneBtn.addEventListener('click', (ev) => { ev.stopPropagation(); win.classList.remove('move-mode'); });
      __pg.insertBefore(doneBtn, __pg.firstChild);
    }
    document.addEventListener('pointerdown', (ev) => {
      if (win.classList.contains('move-mode') && !win.contains(ev.target)) win.classList.remove('move-mode');
    });
    // 컴퓨터: 마우스 오른쪽 버튼으로 이동 모드·도구 줄 열기 (전자칠판은 길게 누르기 유지)
    win.addEventListener('contextmenu', (e) => {
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
      e.preventDefault();
      e.stopPropagation();
      document.querySelectorAll('.widget.move-mode').forEach(x => { if (x !== win) x.classList.remove('move-mode'); });
      win.classList.add('move-mode');
      bringToFront(id);
      showToast('이동 모드 — 위젯을 끌어서 옮기고 ✓ 완료를 누르세요');
    });
    let __lpTimer = null, __lpSx = 0, __lpSy = 0;
    const __startMoveDrag = (e) => {
      const cfg = state.widgets[id];
      if (!cfg || cfg.maximized || cfg.pinned) { if (cfg && cfg.pinned) showToast('📌 위치 고정 중이라 옮길 수 없어요'); return; }
      e.preventDefault(); e.stopPropagation();
      bringToFront(id);
      const sx = e.clientX, sy = e.clientY, ox = cfg.x, oy = cfg.y;
      try { win.setPointerCapture(e.pointerId); } catch (_) {}
      const onM = (ev) => { const cur = state.widgets[id]; if (!cur) return; cur.x = ox + (ev.clientX - sx); cur.y = oy + (ev.clientY - sy); queueGeom(id); };
      const onU = () => {
        win.removeEventListener('pointermove', onM);
        win.removeEventListener('pointerup', onU);
        win.removeEventListener('pointercancel', onU);
        const cur = state.widgets[id];
        if (cur && (Math.abs(cur.x - ox) > 2 || Math.abs(cur.y - oy) > 2) && window.__cbPushUndo) {
          const nx = cur.x, ny = cur.y;
          window.__cbPushUndo({ label: '위젯 이동',
            undo: () => { if (state.widgets[id]) { state.widgets[id].x = ox; state.widgets[id].y = oy; applyWidgetGeom(id); } },
            redo: () => { if (state.widgets[id]) { state.widgets[id].x = nx; state.widgets[id].y = ny; applyWidgetGeom(id); } } });
        }
        persistLocal();
      };
      win.addEventListener('pointermove', onM);
      win.addEventListener('pointerup', onU);
      win.addEventListener('pointercancel', onU);
    };
    win.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      const interactive = e.target && e.target.closest && e.target.closest('button, input, select, textarea, a, .w-drawer, .w-resize-edge, .resize-handle');
      if (win.classList.contains('move-mode')) {
        if (!interactive) __startMoveDrag(e);
        return;
      }
      if (interactive) return;
      // 빈 곳 끌기: 카드·칩·캔버스 위에서는 기존 동작 우선
      const onCard = e.target && e.target.closest && e.target.closest('.att-card,.comm-card,.stu-chip,.group-box,canvas,.notice-editor');
      __lpSx = e.clientX; __lpSy = e.clientY;
      if (!onCard && id !== 'w-board') {
        const sx0 = e.clientX, sy0 = e.clientY;
        const onMove0 = (ev) => {
          if (Math.hypot(ev.clientX - sx0, ev.clientY - sy0) > 8) {
            win.removeEventListener('pointermove', onMove0);
            clearTimeout(__lpTimer); __lpTimer = null;
            __startMoveDrag(ev);
          }
        };
        win.addEventListener('pointermove', onMove0);
        win.addEventListener('pointerup', () => win.removeEventListener('pointermove', onMove0), { once: true });
      }
      clearTimeout(__lpTimer);
      __lpTimer = setTimeout(() => {
        document.querySelectorAll('.widget.move-mode').forEach(x => x.classList.remove('move-mode'));
        win.classList.add('move-mode');
        bringToFront(id);
        showToast('이동 모드 — 위젯을 끌어서 옮기고 ✓ 완료를 누르세요');
        try { if (navigator.vibrate) navigator.vibrate(30); } catch (_) {}
      }, 500);
    }, true);
    win.addEventListener('pointermove', (e) => {
      if (__lpTimer && Math.hypot(e.clientX - __lpSx, e.clientY - __lpSy) > 10) { clearTimeout(__lpTimer); __lpTimer = null; }
    }, true);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(evName => {
      win.addEventListener(evName, () => { clearTimeout(__lpTimer); __lpTimer = null; }, true);
    });
    const dragEl = win.querySelector('.w-float-bar') || win.querySelector('.w-pill-drag');
    if (dragEl) {
      dragEl.addEventListener('pointerdown', (e) => {
        if (e.button === 2) return;
        if (e.target && e.target.closest('button, input, select, a, .w-pill-group')) return;
        const cfg = state.widgets[id];
        if (!cfg || cfg.maximized || cfg.pinned) return;
        e.preventDefault();
        bringToFront(id);
        const sx = e.clientX, sy = e.clientY, ox = cfg.x, oy = cfg.y;
        try { dragEl.setPointerCapture(e.pointerId); } catch (_) {}
        const onM = (ev) => {
          const cur = state.widgets[id];
          if (!cur) return;
          cur.x = ox + (ev.clientX - sx); cur.y = oy + (ev.clientY - sy); queueGeom(id);
        };
        const onU = () => {
          dragEl.removeEventListener('pointermove', onM);
          dragEl.removeEventListener('pointerup', onU);
          dragEl.removeEventListener('pointercancel', onU);
          const cur = state.widgets[id];
          if (cur && (Math.abs(cur.x - ox) > 2 || Math.abs(cur.y - oy) > 2) && window.__cbPushUndo) {
            const nx = cur.x, ny = cur.y;
            window.__cbPushUndo({
              label: '위젯 이동',
              undo: () => { if (state.widgets[id]) { state.widgets[id].x = ox; state.widgets[id].y = oy; applyWidgetGeom(id); } },
              redo: () => { if (state.widgets[id]) { state.widgets[id].x = nx; state.widgets[id].y = ny; applyWidgetGeom(id); } }
            });
          }
          persistLocal();
        };
        dragEl.addEventListener('pointermove', onM);
        dragEl.addEventListener('pointerup', onU);
        dragEl.addEventListener('pointercancel', onU);
      });
    }
    const rz = win.querySelector('.resize-handle');
    if (rz) {
      rz.addEventListener('pointerdown', (e) => {
        const cfg = state.widgets[id];
        if (!cfg || cfg.pinned) return;
        e.preventDefault();
        e.stopPropagation();
        bringToFront(id);
        if (cfg.maximized) {
          // 최대화 상태에서 모서리를 끌면 전체 크기를 시작점으로 삼아 바로 크기 조절
          const ws = document.getElementById('workspace');
          cfg.x = 6; cfg.y = 6;
          cfg.w = Math.max(220, (ws.clientWidth || window.innerWidth) - 12);
          cfg.h = Math.max(150, (ws.clientHeight || (window.innerHeight - 100)) - 12);
          cfg.maximized = false;
          applyWidgetGeom(id);
        }
        const sx = e.clientX, sy = e.clientY, ow = cfg.w, oh = cfg.h;
        rz.setPointerCapture(e.pointerId);
        const onM = (ev) => {
          const cur = state.widgets[id];
          if (!cur) return;
          cur.w = Math.max(160, ow + (ev.clientX - sx)); cur.h = Math.max(120, oh + (ev.clientY - sy)); queueGeom(id);
        };
        const onU = () => {
          rz.removeEventListener('pointermove', onM);
          rz.removeEventListener('pointerup', onU);
          const cur = state.widgets[id];
          if (cur && (Math.abs(cur.w - ow) > 2 || Math.abs(cur.h - oh) > 2) && window.__cbPushUndo) {
            const nw = cur.w, nh = cur.h;
            window.__cbPushUndo({
              label: '위젯 크기 조절',
              undo: () => { if (state.widgets[id]) { state.widgets[id].w = ow; state.widgets[id].h = oh; applyWidgetGeom(id); if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard(); } },
              redo: () => { if (state.widgets[id]) { state.widgets[id].w = nw; state.widgets[id].h = nh; applyWidgetGeom(id); if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard(); } }
            });
          }
          persistLocal();
        };
        rz.addEventListener('pointermove', onM);
        rz.addEventListener('pointerup', onU);
      });
    }
    const opRange = win.querySelector('.w-op-range');
    if (opRange) {
      opRange.addEventListener('input', () => {
        const cfg = state.widgets[id];
        if (!cfg) return;
        cfg.opacity = Number(opRange.value);
        queueGeom(id);
        persistLocal();
      });
    }
    // 위젯 오른쪽 상단 꾹 누르기 / 오른쪽 클릭 제어 메뉴
    const pillGroup = win.querySelector('.w-pill-group');
    const floatBar = win.querySelector('.w-float-bar');
    if (floatBar) {
      floatBar.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openWidgetCtxMenu(id, e.clientX, e.clientY);
      });
    }
    if (pillGroup) {
      let lpTimer = null, lpSx = 0, lpSy = 0;
      pillGroup.addEventListener('pointerdown', (e) => {
        if (e.button === 2) return;
        lpSx = e.clientX; lpSy = e.clientY;
        clearTimeout(lpTimer);
        lpTimer = setTimeout(() => {
          suppressNextCtxClick = true;
          openWidgetCtxMenu(id, lpSx, lpSy);
          setTimeout(() => { suppressNextCtxClick = false; }, 350);
        }, 450);
      });
      const cancelLp = () => { clearTimeout(lpTimer); };
      pillGroup.addEventListener('pointermove', (e) => {
        if (Math.hypot(e.clientX - lpSx, e.clientY - lpSy) > 10) clearTimeout(lpTimer);
      });
      pillGroup.addEventListener('pointerup', cancelLp);
      pillGroup.addEventListener('pointercancel', cancelLp);
      pillGroup.addEventListener('pointerleave', cancelLp);
    }
  }

  function bindWidgetInteractions() {
    document.querySelectorAll('.widget').forEach(bindSingleWidget);
    // 위젯 제어 메뉴 이벤트
    const ctxMenu = document.getElementById('widget-ctx-menu');
    if (ctxMenu) {
      ctxMenu.addEventListener('click', (e) => {
        const item = e.target.closest('[data-wctx]');
        if (!item || !ctxTargetWidgetId) return;
        const id = ctxTargetWidgetId;
        const cfg = state.widgets[id];
        if (!cfg) return;
        const act = item.dataset.wctx;
        if (act === 'front') { bringToFront(id); persistLocal(); }
        else if (act === 'forward') { stepWidgetZ(id, 1); persistLocal(); }
        else if (act === 'backward') { stepWidgetZ(id, -1); persistLocal(); }
        else if (act === 'back') { sendToBack(id); persistLocal(); }
        else if (act === 'aot') {
          cfg.alwaysOnTop = !cfg.alwaysOnTop;
          bringToFront(id);
          applyWidgetGeom(id);
          persistLocal();
          showToast(cfg.alwaysOnTop ? '📌 항상 위에 고정됨' : '📌 항상 위에 고정 해제');
        } else if (act === 'pin') {
          cfg.pinned = !cfg.pinned;
          applyWidgetGeom(id);
          persistLocal();
          showToast(cfg.pinned ? '🔒 위젯 위치 잠금됨' : '🔓 위젯 위치 잠금 해제');
        } else if (act === 'min') {
          cfg.minimized = !cfg.minimized;
          if (cfg.minimized) cfg.maximized = false;
          applyWidgets();
          persistLocal();
          showToast(cfg.minimized ? '– 위젯 접힘 (제목줄 – 또는 ⋮ 메뉴로 펼치기)' : '위젯 펼쳐짐');
        } else if (act === 'tools') {
          cfg.toolsOpen = !cfg.toolsOpen;
          applyWidgetGeom(id);
          persistLocal();
        } else if (act === 'max') {
          cfg.maximized = !cfg.maximized;
          cfg.minimized = false;
          applyWidgets();
          persistLocal();
        } else if (act === 'close') {
          closeWidgetWithUndo(id);
        }
        closeWidgetCtxMenu();
      });
      const ctxOp = document.getElementById('wctx-opacity');
      if (ctxOp) {
        ctxOp.addEventListener('input', () => {
          if (!ctxTargetWidgetId || !state.widgets[ctxTargetWidgetId]) return;
          const v = Number(ctxOp.value);
          state.widgets[ctxTargetWidgetId].opacity = v;
          document.getElementById('wctx-opacity-val').textContent = v + '%';
          queueGeom(ctxTargetWidgetId);
          persistLocal();
        });
      }
    }
    document.addEventListener('pointerdown', (e) => {
      if (ctxTargetWidgetId && !e.target.closest('#widget-ctx-menu') && !e.target.closest('.w-menu-btn')) closeWidgetCtxMenu();
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeWidgetCtxMenu(); });

    document.addEventListener('click', (e) => {
      if (suppressNextCtxClick) { e.preventDefault(); e.stopPropagation(); return; }
      const tBtn = e.target.closest('[data-toggle-widget]');
      if (tBtn) {
        const id = tBtn.dataset.toggleWidget;
        const cfg = state.widgets[id];
        if (!cfg) return;
        if (cfg.visible) {
          closeWidgetWithUndo(id);
          return;
        }
        cfg.visible = true;
        cfg.maximized = false;
        cfg.minimized = false;
        bringToFront(id);
        if (id === 'w-qr') refreshQr();
        if (id === 'w-attendance') renderAttendance();
        if (id === 'w-submit' && typeof loadSubmissions === 'function') loadSubmissions(true);
        if (id === 'w-voice') { refreshVoiceStudentSelect(); if (typeof syncRemoteVoices === 'function') syncRemoteVoices(true); }
        persistLocal();
        applyWidgets();
        return;
      }
      const cBtn = e.target.closest('.w-close-btn');
      if (cBtn) {
        const w = cBtn.closest('.widget');
        if (w) closeWidgetWithUndo(w.id);
        return;
      }
      const mBtn = e.target.closest('.w-max-btn');
      if (mBtn) {
        const w = mBtn.closest('.widget');
        if (w) { state.widgets[w.id].maximized = !state.widgets[w.id].maximized; state.widgets[w.id].minimized = false; persistLocal(); applyWidgets(); }
        return;
      }
      const minBtn = e.target.closest('.w-min-btn');
      if (minBtn) {
        const w = minBtn.closest('.widget');
        if (w) { state.widgets[w.id].minimized = !state.widgets[w.id].minimized; state.widgets[w.id].maximized = false; persistLocal(); applyWidgets(); }
        return;
      }
      const pinBtn = e.target.closest('.w-pin-btn');
      if (pinBtn) {
        const w = pinBtn.closest('.widget');
        if (w) {
          state.widgets[w.id].pinned = !state.widgets[w.id].pinned;
          persistLocal();
          applyWidgetGeom(w.id);
          showToast(state.widgets[w.id].pinned ? '📌 위젯 위치 고정' : '📌 위젯 고정 해제');
        }
        return;
      }
      const menuBtn = e.target.closest('.w-menu-btn');
      if (menuBtn) {
        e.stopPropagation();
        const w = menuBtn.closest('.widget');
        if (w) {
          const menuEl = document.getElementById('widget-ctx-menu');
          if (ctxTargetWidgetId === w.id && menuEl && menuEl.classList.contains('open')) {
            closeWidgetCtxMenu();
          } else {
            const r = menuBtn.getBoundingClientRect();
            openWidgetCtxMenu(w.id, r.left, r.bottom + 4);
          }
        }
        return;
      }
      const toolBtn = e.target.closest('.w-pill-tools');
      if (toolBtn) {
        const w = toolBtn.closest('.widget');
        if (w) { state.widgets[w.id].toolsOpen = !state.widgets[w.id].toolsOpen; persistLocal(); applyWidgetGeom(w.id); }
      }
    });
  }
  // === 1. 판서 보드: 3-레이어 증분 렌더링 (#lyBg/#lyInk/#lyLive) + 배경 6종(줄노트 포함) + 직선/도형 + 글상자 크기 + 활동지 꽉차게/핀치줌 ===
  const BOARD_BGS = [
    { name: '칠판', fill: '#1e293b', grid: null },
    { name: '화이트보드', fill: '#ffffff', grid: null },
    { name: '줄노트', fill: '#ffffff', grid: 'lined' },
    { name: '모눈', fill: '#ffffff', grid: 'grid' },
    { name: '도트', fill: '#ffffff', grid: 'dot' },
    { name: '한지', fill: '#fdf8ee', grid: null }
  ];
  function initBoardCanvas() {
    const stage = document.getElementById('board-stage');
    const cvBg = document.getElementById('lyBg'), ctxBg = cvBg.getContext('2d');
    const cvInk = document.getElementById('lyInk'), ctxInk = cvInk.getContext('2d');
    const cvLive = document.getElementById('lyLive'), ctxLive = cvLive.getContext('2d');
    let tool = 'pen', color = '#ffffff', penWidth = 4, drawing = false;
    const PEN_COLOR_NAMES = {
      '#ffffff': '흰색', '#000000': '검정', '#facc15': '노랑', '#4ade80': '초록',
      '#38bdf8': '하늘', '#f472b6': '분홍', '#fb923c': '주황', '#ef4444': '빨강'
    };
    function syncPenColorUI() {
      const norm = String(color || '#ffffff').toLowerCase();
      document.querySelectorAll('.color-dot').forEach(x => x.classList.toggle('active', String(x.dataset.color || '').toLowerCase() === norm));
      const sw = document.getElementById('board-cur-color-swatch');
      const nm = document.getElementById('board-cur-color-name');
      if (sw) sw.style.background = color;
      if (nm) nm.textContent = PEN_COLOR_NAMES[norm] || color;
    }
    function setBoardPenColor(nextColor) {
      color = nextColor;
      syncPenColorUI();
    }
    function isLightPenColor(hex) {
      const norm = String(hex || '').toLowerCase().trim();
      return norm === '#ffffff' || norm === '#fff' || norm === '#f8fafc' || norm === '#fdf8ee';
    }
    function isDarkPenColor(hex) {
      const norm = String(hex || '').toLowerCase().trim();
      return norm === '#000000' || norm === '#000' || norm === '#111827' || norm === '#0f172a' || norm === '#1e293b';
    }
    function autoSwitchPenColorForSurface(reason) {
      const sc = curScene();
      const isLightSurface = !!sc.sheet || (((sc.bg || 0) % BOARD_BGS.length) !== 0);
      if (isLightSurface) {
        if (isLightPenColor(color)) {
          setBoardPenColor('#000000');
          return '#000000';
        }
        return null;
      }
      if (isDarkPenColor(color)) {
        setBoardPenColor('#ffffff');
        return '#ffffff';
      }
      return null;
    }
    let tbFontSize = 18, selectedTbId = null;
    let currentStroke = null, lastPt = null, drawPointerId = null;
    const sheetCache = {};
    const pdfCache = {};
    const activePointers = new Map();
    let pinchState = null;

    function ensurePages(sc) {
      if (!Array.isArray(sc.pages) || !sc.pages.length) {
        sc.pages = [{ strokes: sc.strokes || [], textBoxes: sc.textBoxes || [], bg: sc.bg || 0, sheet: sc.sheet || null }];
        sc.pageIdx = 0;
      }
      if (typeof sc.pageIdx !== 'number' || sc.pageIdx < 0 || sc.pageIdx >= sc.pages.length) sc.pageIdx = 0;
      return sc.pages;
    }
    function curScene() {
      if (!state.scenes[state.sceneIdx]) state.sceneIdx = 0;
      const sc = state.scenes[state.sceneIdx];
      return ensurePages(sc)[sc.pageIdx];
    }
    function curStrokes() {
      const sc = curScene();
      if (!Array.isArray(sc.strokes)) sc.strokes = [];
      return sc.strokes;
    }
    function updateSceneBadge() {
      const el = document.getElementById('board-scene-badge');
      const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
      if (el) el.textContent = `${sc.pageIdx + 1}/${sc.pages.length}`;
      const nav = document.getElementById('scene-nav-label'); if (nav) nav.textContent = `${state.sceneIdx + 1}/${state.scenes.length}`;
      if (window.__cbRemoteNotify) window.__cbRemoteNotify();
    }
    function distToSegment(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1, dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return Math.hypot(px - x1, py - y1);
      let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }
    function hitTestStroke(x, y) {
      const list = curStrokes();
      for (let i = list.length - 1; i >= 0; i--) {
        const st = list[i];
        if (!st || st.tool === 'eraser') continue;
        const pts = st.points || [];
        const threshold = Math.max(12, (st.width || 4) * 2.5);
        if (st.tool === 'line' && pts.length >= 2) {
          if (distToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= threshold) return i;
          continue;
        }
        if (st.tool === 'rect' && pts.length >= 2) {
          const x1 = Math.min(pts[0].x, pts[1].x), y1 = Math.min(pts[0].y, pts[1].y);
          const x2 = Math.max(pts[0].x, pts[1].x), y2 = Math.max(pts[0].y, pts[1].y);
          if (
            distToSegment(x, y, x1, y1, x2, y1) <= threshold ||
            distToSegment(x, y, x2, y1, x2, y2) <= threshold ||
            distToSegment(x, y, x2, y2, x1, y2) <= threshold ||
            distToSegment(x, y, x1, y2, x1, y1) <= threshold
          ) return i;
          continue;
        }
        if (st.tool === 'circle' && pts.length >= 2) {
          const cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
          const rx = Math.max(1, Math.abs(pts[1].x - pts[0].x) / 2);
          const ry = Math.max(1, Math.abs(pts[1].y - pts[0].y) / 2);
          const nx = (x - cx) / rx, ny = (y - cy) / ry;
          const normDist = Math.hypot(nx, ny);
          const avgR = (rx + ry) / 2;
          if (Math.abs(normDist - 1) * avgR <= threshold) return i;
          continue;
        }
        for (let j = 0; j < pts.length; j++) {
          if (Math.hypot(x - pts[j].x, y - pts[j].y) <= threshold) return i;
          if (j > 0 && distToSegment(x, y, pts[j - 1].x, pts[j - 1].y, pts[j].x, pts[j].y) <= threshold) return i;
        }
      }
      return -1;
    }
    function drawSheetOn(ctx, sh) {
      if (!sh) return;
      const key = `${sh.kind}|${sh.page || 1}|${sh.rot || 0}|${String(sh.dataUrl || '').slice(-40)}`;
      const cached = sheetCache[key];
      if (!cached) {
        if (sh.kind === 'img') {
          const im = new Image();
          im.onload = () => { sheetCache[key] = { el: im, w: im.naturalWidth, h: im.naturalHeight }; drawBg(); };
          im.src = sh.dataUrl;
        } else if (sh.kind === 'pdf' && window.pdfjsLib) {
          const renderPdf = (doc) => {
            sh.totalPages = doc.numPages;
            const pgNum = Math.max(1, Math.min(sh.page || 1, doc.numPages));
            document.getElementById('sheetPgLbl').textContent = `${pgNum}/${doc.numPages}`;
            doc.getPage(pgNum).then(pg => {
              const vp = pg.getViewport({ scale: 1.5 });
              const off = document.createElement('canvas');
              off.width = vp.width; off.height = vp.height;
              return pg.render({ canvasContext: off.getContext('2d'), viewport: vp }).promise.then(() => {
                sheetCache[key] = { el: off, w: off.width, h: off.height };
                drawBg();
              });
            }).catch(() => showToast('PDF 페이지를 불러오지 못했습니다.'));
          };
          if (pdfCache[sh.pdfKey]) {
            renderPdf(pdfCache[sh.pdfKey]);
          } else if (sh.pdfData) {
            pdfjsLib.getDocument({ data: sh.pdfData }).promise.then(doc => {
              pdfCache[sh.pdfKey] = doc;
              renderPdf(doc);
            }).catch(() => showToast('PDF 파일을 열지 못했습니다.'));
          }
        }
        return;
      }
      const cw = cvBg.width, ch = cvBg.height;
      const rot = ((sh.rot || 0) % 360) * Math.PI / 180;
      const swap = ((sh.rot || 0) % 180) !== 0;
      const iw = swap ? cached.h : cached.w;
      const ih = swap ? cached.w : cached.h;
      const baseScale = Math.min(cw / iw, ch / ih);
      const scale = baseScale * (sh.zoom || 1);
      ctx.save();
      ctx.translate(cw / 2 + (sh.ox || 0), ch / 2 + (sh.oy || 0));
      ctx.rotate(rot);
      ctx.drawImage(cached.el, -(cached.w * scale) / 2, -(cached.h * scale) / 2, cached.w * scale, cached.h * scale);
      ctx.restore();
    }
    function drawBg() {
      const sc = curScene();
      const bgDef = BOARD_BGS[(sc.bg || 0) % BOARD_BGS.length];
      ctxBg.clearRect(0, 0, cvBg.width, cvBg.height);
      ctxBg.fillStyle = bgDef.fill;
      ctxBg.fillRect(0, 0, cvBg.width, cvBg.height);
      if (bgDef.grid === 'lined') {
        ctxBg.strokeStyle = 'rgba(148,163,184,0.42)';
        ctxBg.lineWidth = 1;
        for (let y = 34; y < cvBg.height; y += 30) {
          ctxBg.beginPath(); ctxBg.moveTo(0, y); ctxBg.lineTo(cvBg.width, y); ctxBg.stroke();
        }
        ctxBg.strokeStyle = 'rgba(239,68,68,0.32)';
        ctxBg.beginPath(); ctxBg.moveTo(42, 0); ctxBg.lineTo(42, cvBg.height); ctxBg.stroke();
      } else if (bgDef.grid === 'grid') {
        ctxBg.strokeStyle = 'rgba(148,163,184,0.28)';
        ctxBg.lineWidth = 1;
        for (let x = 24; x < cvBg.width; x += 24) { ctxBg.beginPath(); ctxBg.moveTo(x, 0); ctxBg.lineTo(x, cvBg.height); ctxBg.stroke(); }
        for (let y = 24; y < cvBg.height; y += 24) { ctxBg.beginPath(); ctxBg.moveTo(0, y); ctxBg.lineTo(cvBg.width, y); ctxBg.stroke(); }
      } else if (bgDef.grid === 'dot') {
        ctxBg.fillStyle = 'rgba(148,163,184,0.45)';
        for (let x = 20; x < cvBg.width; x += 24) {
          for (let y = 20; y < cvBg.height; y += 24) { ctxBg.fillRect(x, y, 2, 2); }
        }
      }
      if (sc.sheet) {
        drawSheetOn(ctxBg, sc.sheet);
        document.getElementById('sheetbar').classList.add('show');
        document.getElementById('sheetPgLbl').textContent = `${sc.sheet.page || 1}/${sc.sheet.totalPages || 1}`;
      } else {
        document.getElementById('sheetbar').classList.remove('show');
      }
    }
    function paintStroke(ctx, st) {
      const pts = st.points || [];
      if (!pts.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (st.tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = st.width || 24;
      } else if (st.tool === 'highlighter') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = st.color || '#facc15';
        ctx.lineWidth = (st.width || 4) * 3;
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = st.color || '#ffffff';
        ctx.lineWidth = st.width || 4;
      }
      if (st.tool === 'line' && pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.stroke();
      } else if (st.tool === 'rect' && pts.length >= 2) {
        const x = Math.min(pts[0].x, pts[1].x), y = Math.min(pts[0].y, pts[1].y);
        const w = Math.abs(pts[1].x - pts[0].x), h = Math.abs(pts[1].y - pts[0].y);
        ctx.strokeRect(x, y, w, h);
      } else if (st.tool === 'circle' && pts.length >= 2) {
        const cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
        const rx = Math.max(1, Math.abs(pts[1].x - pts[0].x) / 2);
        const ry = Math.max(1, Math.abs(pts[1].y - pts[0].y) / 2);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        if (pts.length === 1) ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
        else for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }
    function redrawInk() {
      ctxInk.clearRect(0, 0, cvInk.width, cvInk.height);
      ctxLive.clearRect(0, 0, cvLive.width, cvLive.height);
      curStrokes().forEach(st => paintStroke(ctxInk, st));
    }
    function liveDot(p) {
      ctxLive.save();
      ctxLive.lineCap = 'round';
      ctxLive.lineJoin = 'round';
      if (tool === 'highlighter') {
        ctxLive.globalAlpha = 0.35;
        ctxLive.strokeStyle = color;
        ctxLive.lineWidth = penWidth * 3;
      } else {
        ctxLive.strokeStyle = color;
        ctxLive.lineWidth = penWidth;
      }
      ctxLive.beginPath();
      ctxLive.moveTo(p.x, p.y);
      ctxLive.lineTo(p.x + 0.1, p.y + 0.1);
      ctxLive.stroke();
      ctxLive.restore();
    }
    function segTo(from, to) {
      ctxLive.save();
      ctxLive.lineCap = 'round';
      ctxLive.lineJoin = 'round';
      if (tool === 'highlighter') {
        ctxLive.globalAlpha = 0.35;
        ctxLive.strokeStyle = color;
        ctxLive.lineWidth = penWidth * 3;
      } else {
        ctxLive.strokeStyle = color;
        ctxLive.lineWidth = penWidth;
      }
      ctxLive.beginPath();
      ctxLive.moveTo(from.x, from.y);
      ctxLive.lineTo(to.x, to.y);
      ctxLive.stroke();
      ctxLive.restore();
    }
    function eraseTo(from, to) {
      ctxInk.save();
      ctxInk.globalCompositeOperation = 'destination-out';
      ctxInk.lineCap = 'round';
      ctxInk.lineJoin = 'round';
      ctxInk.lineWidth = 24;
      ctxInk.beginPath();
      ctxInk.moveTo(from.x, from.y);
      ctxInk.lineTo(to.x, to.y);
      ctxInk.stroke();
      ctxInk.restore();
    }
    function sizeLayers() {
      const w = Math.max(1, stage.clientWidth);
      const h = Math.max(1, stage.clientHeight);
      if (cvBg.width === w && cvBg.height === h) return;
      [cvBg, cvInk, cvLive].forEach(c => { c.width = w; c.height = h; });
      drawBg();
      redrawInk();
    }
    window.__cbResizeBoard = sizeLayers;

    const tbSizeRange = document.getElementById('board-tb-size');
    const tbSizeVal = document.getElementById('board-tb-size-val');
    function syncTbSizeUI(val) {
      tbFontSize = Math.max(12, Math.min(48, Number(val) || 18));
      if (tbSizeRange) tbSizeRange.value = String(tbFontSize);
      if (tbSizeVal) tbSizeVal.textContent = tbFontSize + 'px';
    }
    if (tbSizeRange) {
      tbSizeRange.addEventListener('input', () => {
        syncTbSizeUI(tbSizeRange.value);
        if (selectedTbId) {
          const sc = curScene();
          const tb = (sc.textBoxes || []).find(t => t.id === selectedTbId);
          if (tb) {
            tb.fontSize = tbFontSize;
            const domBox = document.querySelector(`#board-text-layer .board-textbox[data-tbid="${selectedTbId}"]`);
            if (domBox) domBox.style.fontSize = tbFontSize + 'px';
            persistLocal();
          }
        }
      });
    }
    function selectBoardTextBox(tbId) {
      selectedTbId = tbId;
      document.querySelectorAll('#board-text-layer .board-textbox').forEach(el => {
        el.classList.toggle('selected', el.dataset.tbid === tbId);
      });
      if (tbId) {
        const tb = (curScene().textBoxes || []).find(t => t.id === tbId);
        if (tb && tb.fontSize) syncTbSizeUI(tb.fontSize);
      }
    }

    function renderBoardTextBoxes() {
      const layer = document.getElementById('board-text-layer');
      if (!layer) return;
      const sc = curScene();
      if (!Array.isArray(sc.textBoxes)) sc.textBoxes = [];
      layer.innerHTML = '';
      sc.textBoxes.forEach((tb, idx) => {
        const box = document.createElement('div');
        box.className = 'board-textbox' + (tool === 'move' ? ' move-mode' : '') + (tb.id === selectedTbId ? ' selected' : '');
        box.dataset.tbid = tb.id || ('tb_' + idx);
        box.style.left = (tb.x || 20) + 'px';
        box.style.top = (tb.y || 20) + 'px';
        box.style.fontSize = (tb.fontSize || 18) + 'px';
        box.style.color = (tb.color && tb.color !== '#ffffff') ? tb.color : '#0f172a';
        const ed = document.createElement('div');
        ed.className = 'tb-edit';
        ed.contentEditable = tool === 'move' ? 'false' : 'true';
        ed.textContent = tb.text || '';
        ed.addEventListener('focus', () => selectBoardTextBox(tb.id));
        ed.addEventListener('input', () => { tb.text = ed.textContent; persistLocal(); });
        const del = document.createElement('button');
        del.className = 'tb-del';
        del.textContent = '×';
        del.title = '글상자 삭제';
        del.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
          const removed = sc.textBoxes.splice(idx, 1)[0];
          if (selectedTbId === tb.id) selectedTbId = null;
          if (window.__cbPushUndo && removed) {
            window.__cbPushUndo({
              label: '글상자 삭제',
              undo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) { targetSc.textBoxes.splice(idx, 0, removed); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
              },
              redo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) {
                  const pos = targetSc.textBoxes.findIndex(x => x.id === removed.id);
                  if (pos > -1) targetSc.textBoxes.splice(pos, 1);
                  state.sceneIdx = sIdx; window.__cbRefreshBoard();
                }
              }
            });
          }
          persistLocal();
          renderBoardTextBoxes();
        });
        box.addEventListener('pointerdown', (ev) => {
          if (ev.target === del) return;
          selectBoardTextBox(tb.id);
          if (tool !== 'move' && ev.target === ed) return;
          ev.preventDefault();
          ev.stopPropagation();
          const sx = ev.clientX, sy = ev.clientY, ox = tb.x || 0, oy = tb.y || 0;
          box.setPointerCapture(ev.pointerId);
          const onM = (mv) => {
            tb.x = Math.max(0, ox + (mv.clientX - sx));
            tb.y = Math.max(0, oy + (mv.clientY - sy));
            box.style.left = tb.x + 'px';
            box.style.top = tb.y + 'px';
          };
          const onU = () => {
            box.removeEventListener('pointermove', onM);
            box.removeEventListener('pointerup', onU);
            if ((Math.abs(tb.x - ox) > 2 || Math.abs(tb.y - oy) > 2) && window.__cbPushUndo) {
              const nx = tb.x, ny = tb.y, sIdx = state.sceneIdx, pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
              window.__cbPushUndo({
                label: '글상자 이동',
                undo: () => { tb.x = ox; tb.y = oy; state.sceneIdx = sIdx; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx; window.__cbRefreshBoard(); },
                redo: () => { tb.x = nx; tb.y = ny; state.sceneIdx = sIdx; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx; window.__cbRefreshBoard(); }
              });
            }
            persistLocal();
          };
          box.addEventListener('pointermove', onM);
          box.addEventListener('pointerup', onU);
        });
        box.appendChild(ed);
        box.appendChild(del);
        layer.appendChild(box);
      });
    }
    window.__cbRefreshBoard = () => { updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); };
    window.__cbExportAllScenes = () => {
      const origIdx = state.sceneIdx;
      const out = [];
      const off = document.createElement('canvas');
      off.width = Math.max(640, cvBg.width || 640);
      off.height = Math.max(400, cvBg.height || 400);
      const octx = off.getContext('2d');
      state.scenes.forEach((sc0, idx) => {
        ensurePages(sc0);
        sc0.pages.forEach((sc, pIdx) => {
        const hasContent = (sc.strokes && sc.strokes.length) || (sc.textBoxes && sc.textBoxes.length) || sc.sheet;
        if (!hasContent) return;
        state.sceneIdx = idx; sc0.pageIdx = pIdx;
        drawBg(); redrawInk();
        octx.clearRect(0, 0, off.width, off.height);
        octx.drawImage(cvBg, 0, 0, off.width, off.height);
        octx.drawImage(cvInk, 0, 0, off.width, off.height);
        (sc.textBoxes || []).forEach(tb => {
          const fs = tb.fontSize || 18;
          octx.save();
          octx.fillStyle = 'rgba(255,255,255,0.92)';
          octx.fillRect(tb.x || 20, tb.y || 20, Math.max(180, fs * 10), fs + 14);
          octx.fillStyle = (tb.color && tb.color !== '#ffffff') ? tb.color : '#0f172a';
          octx.font = `bold ${fs}px sans-serif`;
          octx.fillText(String(tb.text || '').slice(0, 40), (tb.x || 20) + 6, (tb.y || 20) + fs + 4);
          octx.restore();
        });
        out.push({ title: '수업화면' + (idx + 1) + '-판서' + (pIdx + 1), imageDataUrl: off.toDataURL('image/png') });
        });
      });
      state.sceneIdx = origIdx;
      drawBg(); redrawInk(); renderBoardTextBoxes();
      return out;
    };
    window.__cbSetBoardImage = (dataUrl) => {
      curScene().sheet = { kind: 'img', dataUrl, zoom: 1, rot: 0, ox: 0, oy: 0, page: 1, totalPages: 1 };
      const autoCol = autoSwitchPenColorForSurface('sheet');
      state.widgets['w-board'].visible = true;
      bringToFront('w-board');
      applyWidgets();
      drawBg();
      persistLocal();
      showToast(autoCol ? '🖼️ 활동지를 띄웠습니다. 흰 펜을 검정으로 자동 전환했습니다.' : '🖼️ 활동지를 띄웠습니다.');
    };
    sizeLayers();
    updateSceneBadge();
    renderBoardTextBoxes();
    syncPenColorUI();
    window.addEventListener('resize', sizeLayers);
    document.querySelectorAll('[data-btool]').forEach(b => b.addEventListener('click', () => {
      tool = b.dataset.btool;
      document.querySelectorAll('[data-btool]').forEach(x => x.classList.toggle('active', x === b));
      const names = {
        pen: '🖊️ 펜', highlighter: '🖍️ 형광펜', line: '📏 직선', rect: '▭ 사각형', circle: '◯ 원',
        text: '🔤 글상자 (칠판을 눌러 추가)', move: '✋ 이동 (글상자·활동지 드래그)', eraser: '🧹 지우개', 'stroke-eraser': '✂️ 획/개체 지우기'
      };
      cvLive.style.cursor = tool === 'move' ? 'grab' : tool === 'text' ? 'text' : 'crosshair';
      renderBoardTextBoxes();
      showToast((names[tool] || tool) + ' 모드');
    }));
    document.querySelectorAll('[data-bwidth]').forEach(b => b.addEventListener('click', () => {
      penWidth = Number(b.dataset.bwidth) || 4;
      document.querySelectorAll('[data-bwidth]').forEach(x => x.classList.toggle('active', x === b));
    }));
    document.querySelectorAll('.color-dot').forEach(d => d.addEventListener('click', () => {
      setBoardPenColor(d.dataset.color);
      if (tool === 'eraser' || tool === 'stroke-eraser') tool = 'pen';
      document.querySelectorAll('[data-btool]').forEach(x => x.classList.toggle('active', x.dataset.btool === tool));
    }));
    document.getElementById('btn-board-bg').addEventListener('click', () => {
      const sc = curScene();
      sc.bg = ((sc.bg || 0) + 1) % BOARD_BGS.length;
      const autoCol = autoSwitchPenColorForSurface('bg');
      drawBg();
      persistLocal();
      const colTxt = autoCol ? ` · 펜 ${PEN_COLOR_NAMES[autoCol] || autoCol}` : '';
      showToast('🎨 배경: ' + BOARD_BGS[sc.bg].name + colTxt);
    });
    document.getElementById('btn-board-sheet').addEventListener('click', () => {
      document.getElementById('file-board-sheet').click();
    });
    document.getElementById('file-board-sheet').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const fr = new FileReader();
        fr.onload = () => {
          const pdfKey = 'pdf_' + Date.now();
          curScene().sheet = { kind: 'pdf', pdfKey, pdfData: new Uint8Array(fr.result), page: 1, totalPages: 1, zoom: 1, rot: 0, ox: 0, oy: 0 };
          const autoCol = autoSwitchPenColorForSurface('sheet');
          drawBg();
          showToast(autoCol ? '📄 PDF 활동지를 열었습니다. 흰 펜을 검정으로 자동 전환했습니다.' : '📄 PDF 활동지를 열었습니다.');
        };
        fr.readAsArrayBuffer(file);
      } else {
        const fr = new FileReader();
        fr.onload = () => window.__cbSetBoardImage(fr.result);
        fr.readAsDataURL(file);
      }
    });
    document.getElementById('sheetFit').addEventListener('click', () => { const sh = curScene().sheet; if (sh) { sh.zoom = 1; sh.ox = 0; sh.oy = 0; drawBg(); } });
    document.getElementById('sheetIn').addEventListener('click', () => { const sh = curScene().sheet; if (sh) { sh.zoom = Math.min(5, (sh.zoom || 1) * 1.15); drawBg(); } });
    document.getElementById('sheetOut').addEventListener('click', () => { const sh = curScene().sheet; if (sh) { sh.zoom = Math.max(0.3, (sh.zoom || 1) / 1.15); drawBg(); } });
    document.getElementById('sheetRot').addEventListener('click', () => { const sh = curScene().sheet; if (sh) { sh.rot = ((sh.rot || 0) + 90) % 360; drawBg(); } });
    document.getElementById('sheetPgPrev').addEventListener('click', () => { const sh = curScene().sheet; if (sh && sh.page > 1) { sh.page--; drawBg(); } });
    document.getElementById('sheetPgNext').addEventListener('click', () => { const sh = curScene().sheet; if (sh && sh.page < (sh.totalPages || 1)) { sh.page++; drawBg(); } });
    document.getElementById('sheetClose').addEventListener('click', () => { curScene().sheet = null; autoSwitchPenColorForSurface('close'); drawBg(); persistLocal(); });
    function saveSceneLayout() {
      const sc = state.scenes[state.sceneIdx]; if (!sc) return;
      sc.widgets = JSON.parse(JSON.stringify(state.widgets));
      sc.noticeItems = JSON.parse(JSON.stringify(state.noticeItems || []));
      sc.noticeText = state.noticeText || '';
    }
    function loadSceneLayout() {
      const sc = state.scenes[state.sceneIdx]; if (!sc) return;
      if (sc.widgets) { state.widgets = Object.assign(defaultWidgets(), JSON.parse(JSON.stringify(sc.widgets))); if ('w-mask' in state.widgets) delete state.widgets['w-mask']; }
      if (sc.noticeItems) { state.noticeItems = JSON.parse(JSON.stringify(sc.noticeItems)); state.noticeText = sc.noticeText || ''; if (typeof syncNoticeWidgetsFromState === 'function') syncNoticeWidgetsFromState(); }
      applyWidgets();
      selectedTbId = null;
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
    }
    function deleteSceneAt(targetIdx) {
      if (state.scenes.length <= 1) { showToast('수업 화면이 하나뿐이라 없앨 수 없습니다.'); return false; }
      saveSceneLayout();
      const removedIdx = Math.max(0, Math.min(targetIdx, state.scenes.length - 1));
      const removedScene = JSON.parse(JSON.stringify(state.scenes[removedIdx]));
      state.scenes.splice(removedIdx, 1);
      if (state.sceneIdx > removedIdx) state.sceneIdx--;
      if (state.sceneIdx >= state.scenes.length) state.sceneIdx = state.scenes.length - 1;
      loadSceneLayout();
      if (window.__cbPushUndo) {
        window.__cbPushUndo({
          label: '수업 화면 삭제',
          undo: () => {
            saveSceneLayout();
            const ins = Math.max(0, Math.min(removedIdx, state.scenes.length));
            state.scenes.splice(ins, 0, JSON.parse(JSON.stringify(removedScene)));
            state.sceneIdx = ins;
            loadSceneLayout();
          },
          redo: () => {
            if (state.scenes.length <= 1) return;
            saveSceneLayout();
            const found = state.scenes.findIndex(s => s && s.id === removedScene.id);
            const delIdx = found > -1 ? found : Math.max(0, Math.min(removedIdx, state.scenes.length - 1));
            state.scenes.splice(delIdx, 1);
            if (state.sceneIdx >= state.scenes.length) state.sceneIdx = state.scenes.length - 1;
            loadSceneLayout();
          }
        });
      }
      showToast('수업 화면 삭제됨 (↩️ 취소로 복구 가능)');
      return true;
    }
    window.__cbSaveSceneLayout = saveSceneLayout;
    window.__cbLoadSceneLayout = loadSceneLayout;
    window.__cbDeleteSceneAt = deleteSceneAt;
    document.getElementById('btn-board-scene-add').addEventListener('click', () => {
      const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
      sc.pages.push({ strokes: [], textBoxes: [], bg: curScene().bg || 0, sheet: null });
      sc.pageIdx = sc.pages.length - 1; selectedTbId = null;
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
      showToast('판서 쪽 추가');
    });
    document.getElementById('btn-board-page-prev').addEventListener('click', () => {
      const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
      if (sc.pageIdx <= 0) { showToast('첫 판서 쪽입니다.'); return; }
      sc.pageIdx--; selectedTbId = null;
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
    });
    document.getElementById('btn-board-page-next').addEventListener('click', () => {
      const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
      if (sc.pageIdx >= sc.pages.length - 1) { showToast('마지막 판서 쪽입니다. ➕ 판서 쪽으로 추가하세요.'); return; }
      sc.pageIdx++; selectedTbId = null;
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
    });
    document.getElementById('btn-board-page-del').addEventListener('click', () => {
      const sIdx = state.sceneIdx;
      const sc = state.scenes[sIdx]; ensurePages(sc);
      if (sc.pages.length <= 1) { showToast('판서 쪽이 하나뿐이라 없앨 수 없습니다.'); return; }
      const pIdx = sc.pageIdx;
      const removedPage = JSON.parse(JSON.stringify(sc.pages[pIdx]));
      sc.pages.splice(pIdx, 1);
      if (sc.pageIdx >= sc.pages.length) sc.pageIdx = sc.pages.length - 1;
      selectedTbId = null;
      if (window.__cbPushUndo) {
        window.__cbPushUndo({
          label: '판서 쪽 삭제',
          undo: () => {
            const target = state.scenes[sIdx];
            if (!target) return;
            ensurePages(target);
            const ins = Math.max(0, Math.min(pIdx, target.pages.length));
            target.pages.splice(ins, 0, JSON.parse(JSON.stringify(removedPage)));
            state.sceneIdx = sIdx;
            target.pageIdx = ins;
            loadSceneLayout();
          },
          redo: () => {
            const target = state.scenes[sIdx];
            if (!target) return;
            ensurePages(target);
            if (target.pages.length <= 1) return;
            const delAt = Math.max(0, Math.min(pIdx, target.pages.length - 1));
            target.pages.splice(delAt, 1);
            if (target.pageIdx >= target.pages.length) target.pageIdx = target.pages.length - 1;
            state.sceneIdx = sIdx;
            loadSceneLayout();
          }
        });
      }
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
      showToast('판서 쪽 삭제됨 (↩️ 취소로 복구 가능)');
    });
    document.getElementById('btn-scene-prev').addEventListener('click', () => {
      if (state.sceneIdx <= 0) { showToast('첫 수업 화면입니다.'); return; }
      saveSceneLayout(); state.sceneIdx--; loadSceneLayout();
    });
    document.getElementById('btn-scene-next').addEventListener('click', () => {
      if (state.sceneIdx >= state.scenes.length - 1) {
        document.getElementById('btn-screen-add').click();
        return;
      }
      saveSceneLayout(); state.sceneIdx++; loadSceneLayout();
    });
    window.__cbRemoteBoard = {
      getInfo: () => {
        const sc = state.scenes[state.sceneIdx];
        const pages = sc ? ensurePages(sc) : [];
        return {
          sceneIdx: state.sceneIdx || 0,
          sceneCount: (state.scenes || []).length || 1,
          pageIdx: sc ? (sc.pageIdx || 0) : 0,
          pageCount: pages.length || 1
        };
      },
      scenePrev: () => {
        if (state.sceneIdx <= 0) { showToast('첫 수업 화면입니다.'); return { ok: false, message: '첫 수업 화면입니다.' }; }
        saveSceneLayout(); state.sceneIdx--; loadSceneLayout();
        return { ok: true, message: `수업 화면 ${state.sceneIdx + 1}/${state.scenes.length}` };
      },
      sceneNextNoCreate: () => {
        if (state.sceneIdx >= state.scenes.length - 1) { showToast('마지막 수업 화면입니다.'); return { ok: false, message: '마지막 수업 화면입니다.' }; }
        saveSceneLayout(); state.sceneIdx++; loadSceneLayout();
        return { ok: true, message: `수업 화면 ${state.sceneIdx + 1}/${state.scenes.length}` };
      },
      pagePrev: () => {
        const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
        if (sc.pageIdx <= 0) { showToast('첫 판서 쪽입니다.'); return { ok: false, message: '첫 판서 쪽입니다.' }; }
        document.getElementById('btn-board-page-prev').click();
        return { ok: true, message: `판서 ${sc.pageIdx + 1}/${sc.pages.length}` };
      },
      pageNext: () => {
        const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
        if (sc.pageIdx >= sc.pages.length - 1) { showToast('마지막 판서 쪽입니다.'); return { ok: false, message: '마지막 판서 쪽입니다.' }; }
        document.getElementById('btn-board-page-next').click();
        return { ok: true, message: `판서 ${sc.pageIdx + 1}/${sc.pages.length}` };
      },
      liveStroke: (payload) => {
        if (!payload || !Array.isArray(payload.points) || !payload.points.length) return { ok: false, message: '좌표 없음' };
        const bCfg = state.widgets && state.widgets['w-board'];
        if (bCfg && (!bCfg.visible || bCfg.minimized)) {
          bCfg.visible = true;
          bCfg.minimized = false;
          bringToFront('w-board');
          applyWidgets();
        }
        sizeLayers();
        const w = Math.max(1, cvLive.width), h = Math.max(1, cvLive.height);
        const pts = payload.points.map(p => ({ x: Math.max(0, Math.min(1, Number(p.x) || 0)) * w, y: Math.max(0, Math.min(1, Number(p.y) || 0)) * h }));
        const st = {
          tool: ['pen', 'highlighter', 'eraser'].includes(payload.tool) ? payload.tool : 'pen',
          color: String(payload.color || '#ffffff'),
          width: Math.max(2, Math.min(36, Number(payload.width) || 4)),
          points: pts
        };
        ctxLive.clearRect(0, 0, w, h);
        if (st.tool === 'eraser') {
          for (let i = 1; i < pts.length; i++) eraseTo(pts[i - 1], pts[i]);
        } else {
          paintStroke(ctxLive, st);
        }
        return { ok: true, message: '판서 중' };
      },
      commitStroke: (payload) => {
        if (!payload || !Array.isArray(payload.points) || !payload.points.length) return { ok: false, message: '좌표 없음' };
        const bCfg = state.widgets && state.widgets['w-board'];
        if (bCfg && (!bCfg.visible || bCfg.minimized)) {
          bCfg.visible = true;
          bCfg.minimized = false;
          bringToFront('w-board');
          applyWidgets();
        }
        sizeLayers();
        const w = Math.max(1, cvLive.width), h = Math.max(1, cvLive.height);
        const pts = payload.points.map(p => ({ x: Math.max(0, Math.min(1, Number(p.x) || 0)) * w, y: Math.max(0, Math.min(1, Number(p.y) || 0)) * h }));
        const stTool = ['pen', 'highlighter', 'eraser'].includes(payload.tool) ? payload.tool : 'pen';
        const added = {
          tool: stTool,
          color: String(payload.color || '#ffffff'),
          width: stTool === 'eraser' ? 24 : Math.max(2, Math.min(36, Number(payload.width) || 4)),
          points: pts
        };
        const sIdx = state.sceneIdx;
        const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
        curStrokes().push(added);
        paintStroke(ctxInk, added);
        ctxLive.clearRect(0, 0, w, h);
        if (window.__cbPushUndo) {
          window.__cbPushUndo({
            label: '리모컨 판서',
            undo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null;
              if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) {
                const pos = targetSc.strokes.lastIndexOf(added);
                if (pos > -1) targetSc.strokes.splice(pos, 1);
                state.sceneIdx = sIdx;
                window.__cbRefreshBoard();
              }
            },
            redo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null;
              if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) {
                targetSc.strokes.push(added);
                state.sceneIdx = sIdx;
                window.__cbRefreshBoard();
              }
            }
          });
        }
        persistLocal();
        return { ok: true, message: '리모컨 판서 반영됨' };
      },
      clearBoard: () => {
        const bCfg = state.widgets && state.widgets['w-board'];
        if (bCfg && (!bCfg.visible || bCfg.minimized)) {
          bCfg.visible = true;
          bCfg.minimized = false;
          bringToFront('w-board');
          applyWidgets();
        }
        const clearBtn = document.getElementById('btn-board-clear');
        if (clearBtn) clearBtn.click();
        return { ok: true, message: '판서 비우기 완료' };
      },
      undoBoard: () => {
        const undoBtn = document.getElementById('btn-global-undo');
        if (undoBtn) undoBtn.click();
        return { ok: true, message: '실행취소 완료' };
      }
    };
    document.getElementById('btn-scene-del').addEventListener('click', () => {
      deleteSceneAt(state.sceneIdx);
    });
    document.getElementById('btn-board-clear').addEventListener('click', () => {
      const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
      const sc = curScene();
      const prevStrokes = (sc.strokes || []).slice();
      const prevTbs = JSON.parse(JSON.stringify(sc.textBoxes || []));
      if (!prevStrokes.length && !prevTbs.length) return;
      sc.strokes = [];
      sc.textBoxes = [];
      selectedTbId = null;
      if (window.__cbPushUndo) {
        window.__cbPushUndo({
          label: '판서 비우기',
          undo: () => {
            const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
            if (targetSc) { targetSc.strokes = prevStrokes.slice(); targetSc.textBoxes = JSON.parse(JSON.stringify(prevTbs)); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
          },
          redo: () => {
            const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
            if (targetSc) { targetSc.strokes = []; targetSc.textBoxes = []; state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
          }
        });
      }
      redrawInk();
      renderBoardTextBoxes();
      persistLocal();
      showToast('🗑️ 판서 비우기 완료');
    });

    let sheetDrag = null;
    const isShapeTool = (t) => t === 'line' || t === 'rect' || t === 'circle';
    cvLive.addEventListener('pointerdown', (e) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType || 'touch' });
      // 2. 판서 이동/확대 분리: 이동 모드에서는 핀치 확대를 끄고, 그리기 중 두 번째 접촉(손바닥)이 닿아도 획을 취소하지 않으며 임계치(42px) 이상 벌어질 때만 핀치 시작
      const PINCH_ZOOM_THRESHOLD = 42;
      if (activePointers.size === 2 && curScene().sheet && tool !== 'move') {
        const pts = Array.from(activePointers.values());
        const sh = curScene().sheet;
        pinchState = {
          initDist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1,
          zoomBaseDist: null,
          zoomActive: false,
          threshold: PINCH_ZOOM_THRESHOLD,
          initMid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
          initZoom: sh.zoom || 1,
          initOx: sh.ox || 0,
          initOy: sh.oy || 0
        };
        return;
      }
      if (pinchState && pinchState.zoomActive) return;
      if (drawing && drawPointerId !== null && e.pointerId !== drawPointerId) return;
      const r = cvLive.getBoundingClientRect();
      const pt = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (tool === 'text') {
        const sc = curScene();
        const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
        if (!Array.isArray(sc.textBoxes)) sc.textBoxes = [];
        const newTb = { id: 'tb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5), x: Math.max(4, pt.x - 10), y: Math.max(4, pt.y - 12), text: '텍스트 입력', color, fontSize: tbFontSize };
        sc.textBoxes.push(newTb);
        selectedTbId = newTb.id;
        if (window.__cbPushUndo) {
          window.__cbPushUndo({
            label: '글상자 추가',
            undo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) {
                const pos = targetSc.textBoxes.findIndex(x => x.id === newTb.id);
                if (pos > -1) targetSc.textBoxes.splice(pos, 1);
                state.sceneIdx = sIdx; window.__cbRefreshBoard();
              }
            },
            redo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) { targetSc.textBoxes.push(newTb); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
            }
          });
        }
        persistLocal();
        renderBoardTextBoxes();
        const eds = document.querySelectorAll('#board-text-layer .tb-edit');
        if (eds.length) eds[eds.length - 1].focus();
        return;
      }
      if (tool === 'move') {
        const sh = curScene().sheet;
        if (sh) {
          sheetDrag = { sx: e.clientX, sy: e.clientY, ox: sh.ox || 0, oy: sh.oy || 0 };
          cvLive.setPointerCapture(e.pointerId);
        }
        return;
      }
      if (tool === 'stroke-eraser') {
        drawing = true;
        drawPointerId = e.pointerId;
        cvLive.setPointerCapture(e.pointerId);
        const hit = hitTestStroke(pt.x, pt.y);
        if (hit > -1) {
          const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
          const removed = curStrokes().splice(hit, 1)[0];
          if (window.__cbPushUndo && removed) {
            window.__cbPushUndo({
              label: '획 지우기',
              undo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) { targetSc.strokes.splice(hit, 0, removed); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
              },
              redo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) {
                  const pos = targetSc.strokes.indexOf(removed);
                  if (pos > -1) targetSc.strokes.splice(pos, 1);
                  state.sceneIdx = sIdx; window.__cbRefreshBoard();
                }
              }
            });
          }
          redrawInk(); persistLocal(); showToast('✂️ 획/개체 삭제됨');
        }
        return;
      }
      drawing = true;
      drawPointerId = e.pointerId;
      lastPt = pt;
      cvLive.setPointerCapture(e.pointerId);
      if (isShapeTool(tool)) {
        currentStroke = { tool, color, width: penWidth, points: [pt, pt] };
        ctxLive.clearRect(0, 0, cvLive.width, cvLive.height);
        paintStroke(ctxLive, currentStroke);
      } else {
        currentStroke = {
          tool, color,
          width: tool === 'eraser' ? 24 : penWidth,
          points: [pt]
        };
        if (tool === 'eraser') eraseTo(pt, { x: pt.x + 0.1, y: pt.y + 0.1 });
        else liveDot(pt);
      }
    });
    cvLive.addEventListener('pointermove', (e) => {
      if (activePointers.has(e.pointerId)) {
        const prevPtr = activePointers.get(e.pointerId);
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: (prevPtr && prevPtr.type) || e.pointerType || 'touch' });
      }
      if (pinchState && activePointers.size >= 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const sh = curScene().sheet;
        if (sh) {
          if (!pinchState.zoomActive && Math.abs(dist - pinchState.initDist) >= (pinchState.threshold || 42)) {
            pinchState.zoomActive = true;
            pinchState.zoomBaseDist = dist;
            if (drawing) {
              drawing = false; currentStroke = null; lastPt = null; drawPointerId = null; sheetDrag = null;
              ctxLive.clearRect(0, 0, cvLive.width, cvLive.height);
            }
          }
          if (pinchState.zoomActive && pinchState.zoomBaseDist) {
            sh.zoom = Math.max(0.3, Math.min(5, pinchState.initZoom * (dist / pinchState.zoomBaseDist)));
            drawBg();
            return;
          }
        }
      }
      if (sheetDrag) {
        const sh = curScene().sheet;
        if (sh) {
          sh.ox = sheetDrag.ox + (e.clientX - sheetDrag.sx);
          sh.oy = sheetDrag.oy + (e.clientY - sheetDrag.sy);
          drawBg();
        }
        return;
      }
      if (!drawing) return;
      if (drawPointerId !== null && e.pointerId !== drawPointerId) return;
      const r = cvLive.getBoundingClientRect();
      const pt = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (tool === 'stroke-eraser') {
        const hit = hitTestStroke(pt.x, pt.y);
        if (hit > -1) {
          const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
          const removed = curStrokes().splice(hit, 1)[0];
          if (window.__cbPushUndo && removed) {
            window.__cbPushUndo({
              label: '획 지우기',
              undo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) { targetSc.strokes.splice(hit, 0, removed); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
              },
              redo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) {
                  const pos = targetSc.strokes.indexOf(removed);
                  if (pos > -1) targetSc.strokes.splice(pos, 1);
                  state.sceneIdx = sIdx; window.__cbRefreshBoard();
                }
              }
            });
          }
          redrawInk();
        }
        return;
      }
      if (currentStroke && isShapeTool(currentStroke.tool)) {
        currentStroke.points[1] = pt;
        ctxLive.clearRect(0, 0, cvLive.width, cvLive.height);
        paintStroke(ctxLive, currentStroke);
        return;
      }
      if (currentStroke && lastPt) {
        currentStroke.points.push(pt);
        if (tool === 'eraser') eraseTo(lastPt, pt);
        else segTo(lastPt, pt);
        lastPt = pt;
      }
    });
    const finishStroke = (e) => {
      if (e && activePointers.has(e.pointerId)) activePointers.delete(e.pointerId);
      if (pinchState) {
        if (pinchState.zoomActive) {
          if (activePointers.size < 2) { pinchState = null; persistLocal(); }
          return;
        }
        if (activePointers.size < 2) pinchState = null;
        if (e && drawPointerId !== null && e.pointerId !== drawPointerId) return;
      }
      if (sheetDrag) { sheetDrag = null; persistLocal(); return; }
      if (!drawing) return;
      if (e && drawPointerId !== null && e.pointerId !== drawPointerId) return;
      drawing = false;
      drawPointerId = null;
      if (currentStroke) {
        const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
        const added = currentStroke;
        curStrokes().push(added);
        if (added.tool !== 'eraser') {
          paintStroke(ctxInk, added);
          ctxLive.clearRect(0, 0, cvLive.width, cvLive.height);
        }
        if (window.__cbPushUndo) {
          window.__cbPushUndo({
            label: '판서 획',
            undo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) {
                const pos = targetSc.strokes.lastIndexOf(added);
                if (pos > -1) targetSc.strokes.splice(pos, 1);
                state.sceneIdx = sIdx; window.__cbRefreshBoard();
              }
            },
            redo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) { targetSc.strokes.push(added); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
            }
          });
        }
        currentStroke = null;
        lastPt = null;
        persistLocal();
      }
    };
    cvLive.addEventListener('pointerup', finishStroke);
    cvLive.addEventListener('pointercancel', finishStroke);
  }
  // === 8. 음성 녹음 & 교사 쪽 전사 & 학생 음성 자동 수합 ===
  let mediaRec = null, recChunks = [];
  let voiceAutoSyncBusy = false;

  function getLocalDateYmd(d) {
    const dt = d instanceof Date ? d : new Date();
    try {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(dt);
      const y = (parts.find(p => p.type === 'year') || {}).value;
      const m = (parts.find(p => p.type === 'month') || {}).value;
      const day = (parts.find(p => p.type === 'day') || {}).value;
      if (y && m && day) return `${y}-${m}-${day}`;
    } catch (_) {}
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function normalizeVoiceDate(val) {
    const s = String(val == null ? '' : val).trim();
    if (!s) return '';
    const m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) return getLocalDateYmd(dt);
    return s;
  }

  function normalizeVoiceClass(val) {
    const s = String(val == null ? '' : val).trim();
    if (!s) return '';
    // Google Sheets가 '2-5'를 날짜(2월 5일) 객체로 자동 변환해 저장한 경우 복원
    const koMd = s.match(/^(\d{1,2})\s*월\s*(\d{1,2})\s*일$/);
    if (koMd) return `${Number(koMd[1])}-${Number(koMd[2])}`;
    if (/(GMT|UTC|T\d{2}:\d{2}:\d{2})/i.test(s) || /^[A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d{1,2}\s+\d{4}/.test(s)) {
      const dt = new Date(s);
      if (!isNaN(dt.getTime())) {
        const ymd = getLocalDateYmd(dt).split('-');
        return `${Number(ymd[1])}-${Number(ymd[2])}`;
      }
    }
    return s.replace(/\s+/g, '').replace(/반$/, '');
  }

  async function transcribeAudioOnTeacher(audioB64, audioMime) {
    if (!audioB64) return { text: '', error: '오디오 데이터가 없습니다.' };
    const provider = ['gemini', 'groq'].includes(state.sttProvider) ? state.sttProvider : 'gemini';
    if (!state.sttApiKey || state.sttProvider === 'none') {
      return { text: '', error: '설정에서 음성 전사 API 키를 입력해 주세요.' };
    }
    if (provider === 'gemini') {
      try {
        const gr = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(state.sttApiKey), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: '이 음성을 한국어로 정확히 전사해 주세요. 전사문만 출력하세요.' }, { inlineData: { mimeType: audioMime || 'audio/webm', data: audioB64 } }] }] })
        });
        const gj = await gr.json();
        const t = gj && gj.candidates && gj.candidates[0] && gj.candidates[0].content && gj.candidates[0].content.parts && gj.candidates[0].content.parts.map(x => x.text || '').join('');
        if (t && t.trim()) return { text: t.trim(), provider, error: '' };
        return { text: '', provider, error: String((gj && gj.error && gj.error.message) || ('HTTP ' + gr.status)) };
      } catch (e) {
        return { text: '', provider, error: e.message || '전사 요청 실패' };
      }
    }
    if (provider === 'groq') {
      try {
        const bin = atob(audioB64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const fd = new FormData();
        fd.append('file', new Blob([bytes], { type: audioMime || 'audio/webm' }), 'voice.webm');
        fd.append('model', 'whisper-large-v3-turbo');
        fd.append('language', 'ko');
        const gr = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + state.sttApiKey },
          body: fd
        });
        const gj = await gr.json();
        if (gj && gj.text && gj.text.trim()) return { text: gj.text.trim(), provider, error: '' };
        return { text: '', provider, error: String((gj && gj.error && gj.error.message) || ('HTTP ' + gr.status)) };
      } catch (e) {
        return { text: '', provider, error: e.message || '전사 요청 실패' };
      }
    }
    return { text: '', error: '지원하지 않는 전사 설정입니다.' };
  }

  async function playRemoteVoiceItem(note, fileId) {
    const statusEl = document.getElementById('voice-status-text');
    const player = document.getElementById('voice-audio-player');
    if (!player || !fileId) return;
    if (statusEl) statusEl.textContent = '⏳ 학생 음성 파일 불러오는 중...';
    try {
      const rr = await apiGet('snapshot_img', { fileId });
      if (rr && rr.dataUrl) {
        player.src = rr.dataUrl;
        player.style.display = 'block';
        try { await player.play(); } catch (_) {}
        if (statusEl) statusEl.textContent = `▶ 재생 중: ${(note && note.targetName) || '학생 음성'}`;
      } else {
        if (statusEl) statusEl.textContent = '⚠️ 음성 파일을 불러오지 못했습니다.';
      }
    } catch (e) {
      if (statusEl) statusEl.textContent = '⚠️ 음성 불러오기 실패: ' + e.message;
    }
  }

  const VOICE_STT_CONCURRENCY = 2;
  const voiceSttQueue = [];
  let voiceSttActiveCount = 0;

  function enqueueAutoTranscribe(items) {
    if (!Array.isArray(items) || !items.length) return;
    let queuedAny = false;
    items.forEach(item => {
      if (!item || item.transcribing || item.transcribeQueued || item.transcribed) return;
      item.transcribeQueued = true;
      item.transcribeErr = '';
      voiceSttQueue.push(item);
      queuedAny = true;
    });
    if (queuedAny) {
      renderVoiceNotes();
      pumpVoiceSttQueue();
    }
  }

  function pumpVoiceSttQueue() {
    while (voiceSttActiveCount < VOICE_STT_CONCURRENCY && voiceSttQueue.length > 0) {
      const nextItem = voiceSttQueue.shift();
      if (!nextItem) continue;
      nextItem.transcribeQueued = false;
      if (!Array.isArray(state.voiceNotes) || !state.voiceNotes.includes(nextItem)) {
        renderVoiceNotes();
        continue;
      }
      if (nextItem.transcribing || nextItem.transcribed) continue;
      voiceSttActiveCount++;
      Promise.resolve(transcribeStudentVoiceItem(nextItem, false))
        .catch(() => {})
        .finally(() => {
          voiceSttActiveCount = Math.max(0, voiceSttActiveCount - 1);
          const statusEl = document.getElementById('voice-status-text');
          if (statusEl && (voiceSttActiveCount > 0 || voiceSttQueue.length > 0)) {
            statusEl.textContent = `🤖 학생 음성 차례 전사 중... (진행 ${voiceSttActiveCount}건 · 전사 대기 ${voiceSttQueue.length}건)`;
          }
          pumpVoiceSttQueue();
        });
    }
    const statusEl = document.getElementById('voice-status-text');
    if (statusEl && voiceSttQueue.length > 0) {
      statusEl.textContent = `🤖 학생 음성 차례 전사 중... (진행 ${voiceSttActiveCount}건 · 전사 대기 ${voiceSttQueue.length}건)`;
    }
  }

  async function transcribeStudentVoiceItem(note, isManual) {
    if (!note || note.transcribing) return;
    const qIdx = voiceSttQueue.indexOf(note);
    if (qIdx >= 0) voiceSttQueue.splice(qIdx, 1);
    note.transcribeQueued = false;
    const fid = note.fileId || extractDriveFileId(note.driveUrl);
    if (!fid) {
      if (isManual) showToast('전사할 드라이브 음성 파일 ID를 찾지 못했습니다.');
      return;
    }
    if (!state.sttApiKey || state.sttProvider === 'none') {
      if (isManual) showToast('⚙️ 설정에서 음성 전사 API 키를 먼저 입력해 주세요.');
      return;
    }
    note.transcribing = true;
    note.transcribeErr = '';
    renderVoiceNotes();
    const statusEl = document.getElementById('voice-status-text');
    if (statusEl) statusEl.textContent = `🤖 교사 기기에서 전사 중... (${note.targetName || '학생 음성'})`;
    try {
      const rr = await apiGet('snapshot_img', { fileId: fid });
      const dataUrl = (rr && rr.dataUrl) || '';
      const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!m) throw new Error('드라이브에서 오디오 데이터를 가져오지 못했습니다.');
      const res = await transcribeAudioOnTeacher(m[2], m[1]);
      if (res.text) {
        const prefix = note.category ? `(${note.category}) ` : '';
        note.text = `${prefix}${res.text}`.trim();
        note.ai = res.provider || state.sttProvider || 'gemini';
        note.transcribed = true;
        note.transcribeErr = '';
        persistLocal();
        if (statusEl) statusEl.textContent = `✅ 전사 완료: ${note.targetName || '학생 음성'}`;
        if (isManual) showToast('🤖 학생 음성 전사 완료');
      } else {
        note.transcribeErr = res.error || '전사 결과가 비어 있습니다.';
        if (statusEl) statusEl.textContent = '⚠️ 전사 실패: ' + note.transcribeErr;
        if (isManual) showToast('⚠️ 전사 실패: ' + note.transcribeErr);
      }
    } catch (e) {
      note.transcribeErr = e.message || '전사 실패';
      if (statusEl) statusEl.textContent = '⚠️ 전사 실패: ' + note.transcribeErr;
      if (isManual) showToast('⚠️ 전사 실패: ' + note.transcribeErr);
    } finally {
      note.transcribing = false;
      renderVoiceNotes();
    }
  }

  function syncRemoteVoices(silent) {
    if (voiceAutoSyncBusy) return;
    if (document.getElementById('student-mode-root').classList.contains('open')) return;
    if (!hasGasServer() && !state.gasUrl) return;
    voiceAutoSyncBusy = true;
    const reqClass = state.selectedClass;
    const reqClassNorm = normalizeVoiceClass(reqClass);
    const todayYmd = getLocalDateYmd();
    // 서버(Code.gs)의 엄격 문자열 비교(Date 객체 vs 'YYYY-MM-DD', 반 이름 형식 차이)로 인한 누락을 막기 위해
    // 최근 목록을 받아 클라이언트에서 날짜(로컬/KST)·반 이름을 정규화하여 정확히 매칭한다.
    apiGet('voice_list', {})
      .then(r => {
        if (state.selectedClass !== reqClass) return;
        const allItems = (r && r.items) || [];
        const matched = allItems.filter(it => {
          const itemDate = normalizeVoiceDate(it.date);
          const itemClass = normalizeVoiceClass(it.className);
          const dateOk = !itemDate || itemDate === todayYmd;
          const classOk = !reqClassNorm || !itemClass || itemClass === reqClassNorm;
          return dateOk && classOk;
        });
        const deleted = new Set(state.deletedVoiceKeys || []);
        let added = 0;
        const toAutoTranscribe = [];
        matched.forEach(it => {
          const tName = `${it.studentNo || ''} ${it.studentName || ''}`.trim();
          const rawTr = String(it.transcript || '').trim();
          const txt = `${it.category ? '(' + it.category + ') ' : ''}${rawTr || '[음성녹음됨 - 전사 대기]'}`.trim();
          const fid = it.fileId || extractDriveFileId(it.driveUrl);
          const cand = {
            remoteId: it.id || '',
            fileId: fid,
            category: it.category || '',
            groupName: it.groupName || '',
            scope: 'public',
            ai: 'student',
            targetName: tName,
            text: txt,
            driveUrl: it.driveUrl || ''
          };
          const sig = makeVoiceSig(cand);
          if (deleted.has(sig)) return;
          if (!state.voiceNotes.some(v => makeVoiceSig(v) === sig)) {
            state.voiceNotes.push(cand);
            added++;
            const needsStt = !rawTr || rawTr.includes('확인필요') || rawTr === '(음성)';
            if (needsStt && fid) {
              if (state.sttApiKey && state.sttProvider !== 'none') {
                toAutoTranscribe.push(cand);
              } else {
                const statusEl = document.getElementById('voice-status-text');
                if (statusEl) statusEl.textContent = '⚠️ 전사 키 없음 — 설정에서 음성 전사 API 키를 입력해 주세요.';
              }
            }
          }
        });
        const badge = document.getElementById('voice-autosync-badge');
        if (badge) badge.textContent = `☁️ 자동수합 (${matched.length}건)`;
        if (added > 0 && state.selectedClass === reqClass) {
          persistLocal();
          renderVoiceNotes();
          if (!silent) showToast(`🎙️ 학생 음성 ${added}건 자동 수합됨`);
          enqueueAutoTranscribe(toAutoTranscribe);
        }
      })
      .catch(() => {})
      .finally(() => { voiceAutoSyncBusy = false; });
  }

  function bindVoice() {
    const toggleBtn = document.getElementById('btn-voice-toggle');
    const statusEl = document.getElementById('voice-status-text');

    async function saveVoiceRecord(txt, audioB64, audioMime) {
      const scope = (document.getElementById('voice-scope-select') && document.getElementById('voice-scope-select').value) || 'public';
      const stuSel = document.getElementById('voice-student-select');
      const stuVal = (stuSel && stuSel.value) || '';
      const targetType = stuVal ? 'student' : 'class';
      const targetName = stuVal || (state.selectedClass + '반');
      const provider = ['gemini','groq'].includes(state.sttProvider) ? state.sttProvider : 'gemini';
      statusEl.textContent = audioB64 ? '🤖 전사 및 저장 중...' : '☁️ 메모 저장 중...';
      if (audioB64 && !txt && provider === 'gemini' && state.sttApiKey) {
        try {
          const gr = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(state.sttApiKey), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: '이 음성을 한국어로 정확히 전사해 주세요. 전사문만 출력하세요.' }, { inlineData: { mimeType: audioMime || 'audio/webm', data: audioB64 } }] }] }) });
          const gj = await gr.json();
          const t = gj && gj.candidates && gj.candidates[0] && gj.candidates[0].content && gj.candidates[0].content.parts && gj.candidates[0].content.parts.map(x => x.text || '').join('');
          if (t) txt = t.trim(); else statusEl.textContent = '⚠️ 전사 실패: ' + ((gj && gj.error && gj.error.message) || gr.status);
        } catch (e) { statusEl.textContent = '⚠️ 전사 실패: ' + e.message; }
      }
      if (audioB64 && !txt && provider === 'groq' && state.sttApiKey) {
        try {
          const bin = atob(audioB64); const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const fd = new FormData();
          fd.append('file', new Blob([bytes], { type: audioMime || 'audio/webm' }), 'voice.webm');
          fd.append('model', 'whisper-large-v3-turbo');
          fd.append('language', 'ko');
          const gr = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + state.sttApiKey }, body: fd });
          const gj = await gr.json();
          if (gj && gj.text) txt = gj.text.trim();
          else statusEl.textContent = '⚠️ 전사 실패: ' + ((gj && gj.error && gj.error.message) || gr.status);
        } catch (e) { statusEl.textContent = '⚠️ 전사 실패: ' + e.message; }
      }
      try {
        const r = await apiPost('teacher_feedback', {
          className: state.selectedClass,
          lessonId: state.lessonId,
          targetType,
          targetName,
          type: 'voice_memo',
          visibility: scope,
          text: txt || '',
          audioBase64: audioB64 || '',
          audioMime: audioMime || 'audio/webm',
          sttProvider: provider,
          sttApiKey: state.sttApiKey || ''
        });
        const finalText = txt || ((r && r.text && !r.text.includes('확인필요')) ? r.text : '') || '[음성녹음됨 - 전사 실패' + (window._cbRecogErr ? ': ' + window._cbRecogErr : '') + ']';
        state.voiceNotes.push({ scope, ai: provider, targetName: stuVal, text: finalText, driveUrl: (r && r.audioUrl) || '' });
        if (scope === 'private') {
          state.feedbacks.push({ id: 'fb_v_' + Date.now(), className: state.selectedClass, targetType, targetName, visibility: 'private', text: finalText });
        }
        persistLocal();
        renderVoiceNotes();
        statusEl.textContent = '✅ 저장 완료! 목록 맨 위에 바로 표시되었습니다.';
        showToast(scope === 'private' ? '🔒 비공개 음성 메모 저장 완료' : '🎙️ 음성 전사·저장 완료');
      } catch (e) {
        const fallbackText = txt || '[녹음 완료 · 서버 전사 실패: ' + e.message + ']';
        state.voiceNotes.push({ scope, ai: provider, targetName: stuVal, text: fallbackText, driveUrl: '' });
        persistLocal();
        renderVoiceNotes();
        statusEl.textContent = '⚠️ 로컬 목록에 저장됨 (' + e.message + ')';
        showToast('로컬 목록에 저장됨');
      }
    }

    toggleBtn.addEventListener('click', async () => {
      if (mediaRec && mediaRec.state === 'recording') {
        mediaRec.stop();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recChunks = [];
        mediaRec = new MediaRecorder(stream);
        mediaRec.ondataavailable = (ev) => { if (ev.data.size) recChunks.push(ev.data); };
        mediaRec.onstop = () => {
          toggleBtn.classList.remove('recording');
          toggleBtn.textContent = '● 녹음 시작';
          const mime = mediaRec.mimeType || 'audio/webm';
          const blob = new Blob(recChunks, { type: mime });
          stream.getTracks().forEach(tr => tr.stop());
          const url = URL.createObjectURL(blob);
          const player = document.getElementById('voice-audio-player');
          player.src = url;
          player.style.display = 'block';
          const fr = new FileReader();
          fr.onloadend = async () => {
            const b64 = String(fr.result || '').split(',')[1] || '';
            try { if (window._cbRecog) window._cbRecog.stop(); } catch (_) {}
            await new Promise(r => setTimeout(r, 900));
            const memoTxt = (document.getElementById('voice-memo-input') && document.getElementById('voice-memo-input').value.trim()) || (window._cbRecogText || '').trim();
            if (document.getElementById('voice-memo-input')) document.getElementById('voice-memo-input').value = '';
            saveVoiceRecord(memoTxt, b64, mime);
          };
          fr.readAsDataURL(blob);
        };
        mediaRec.start();
        window._cbRecogText = '';
        try {
          const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
          if (SR) {
            const rec = new SR(); rec.lang = 'ko-KR'; rec.continuous = false; rec.interimResults = true;
            rec.onresult = (ev) => { for (let i = ev.resultIndex; i < ev.results.length; i++) window._cbRecogText = Array.from(ev.results).map(r => r[0].transcript).join(' '); };
            rec.onerror = (e) => { window._cbRecogErr = e.error || ''; };
            rec.start(); window._cbRecog = rec;
          }
        } catch (_) {}
        toggleBtn.classList.add('recording');
        toggleBtn.textContent = '■ 녹음 중지';
        statusEl.textContent = '🔴 녹음 중... 끝나면 다시 누르면 자동 전사됩니다.';
      } catch (_) {
        showToast('마이크 권한을 허용해 주세요.');
      }
    });

    document.getElementById('btn-voice-save-memo').addEventListener('click', () => {
      const inp = document.getElementById('voice-memo-input');
      const txt = inp.value.trim();
      if (!txt) { showToast('메모를 입력하거나 녹음 버튼을 눌러 주세요.'); return; }
      inp.value = '';
      saveVoiceRecord(txt, '', '');
    });

    // 학생 음성 자동 수합 (배지 클릭 시 즉시 새로고침)
    const syncBadgeBtn = document.getElementById('voice-autosync-badge');
    if (syncBadgeBtn) syncBadgeBtn.addEventListener('click', () => { syncRemoteVoices(false); showToast('🔄 학생 음성 목록을 확인합니다.'); });
    setTimeout(() => syncRemoteVoices(true), 3500);
    setInterval(() => {
      if (document.visibilityState === 'visible') syncRemoteVoices(false);
    }, 15000);
  }
  // === 11. 실물화상기 (실시간 크게 + 줌 + 방향 고정 + 글씨 진하게/회전/이름 가리기/2장 비교) ===
  let camStream = null, lastSnapDataUrl = '', peerHost = null;
  let camZoom = 1, camOrientDeg = 0; // 기본 가로(0°) 고정
  let snapBaseImg = null, snapSharp = false, snapRot = 0, snapMaskMode = false, snapMasks = [];
  let compareSnaps = [];

  function applyCamVideoTransform() {
    const vid = document.getElementById('cam-video');
    if (!vid) return;
    vid.style.transform = `scale(${camZoom}) rotate(${camOrientDeg}deg)`;
    const lbls = { 0: '🔄 가로 고정', 90: '🔄 세로(90°)', 180: '🔄 가로(180°)', 270: '🔄 세로(270°)' };
    const ob = document.getElementById('btn-cam-orient');
    if (ob) ob.textContent = lbls[camOrientDeg] || '🔄 가로 고정';
    const zv = document.getElementById('cam-zoom-val');
    if (zv) zv.textContent = camZoom.toFixed(1) + 'x';
  }

  function renderProcessedSnap() {
    if (!snapBaseImg) return;
    const rad = (snapRot % 360) * Math.PI / 180;
    const swap = (snapRot % 180) !== 0;
    const w = swap ? snapBaseImg.height : snapBaseImg.width;
    const h = swap ? snapBaseImg.width : snapBaseImg.height;
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const ctx = off.getContext('2d');
    ctx.save();
    if (snapSharp) ctx.filter = 'contrast(1.75) brightness(1.06) grayscale(0.25)';
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rad);
    ctx.drawImage(snapBaseImg, -snapBaseImg.width / 2, -snapBaseImg.height / 2);
    ctx.restore();
    // 이름 가리기 박스 합성
    ctx.fillStyle = '#0f172a';
    snapMasks.forEach(m => {
      ctx.fillRect(m.x * w, m.y * h, m.w * w, m.h * h);
    });
    lastSnapDataUrl = off.toDataURL('image/jpeg', 0.88);

    const preview = document.getElementById('cam-snap-preview');
    preview.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'cam-snap-wrap';
    const cv = document.createElement('canvas');
    cv.className = 'cam-snap-canvas';
    cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(off, 0, 0);
    wrap.appendChild(cv);
    preview.appendChild(wrap);

    // 이름 가리기 드래그
    cv.addEventListener('pointerdown', (e) => {
      if (!snapMaskMode) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      const sx = (e.clientX - r.left) / r.width;
      const sy = (e.clientY - r.top) / r.height;
      let curMask = { x: sx, y: sy, w: 0, h: 0 };
      cv.setPointerCapture(e.pointerId);
      const onM = (ev) => {
        const cx = (ev.clientX - r.left) / r.width;
        const cy = (ev.clientY - r.top) / r.height;
        curMask = {
          x: Math.min(sx, cx), y: Math.min(sy, cy),
          w: Math.abs(cx - sx), h: Math.abs(cy - sy)
        };
        const g = cv.getContext('2d');
        g.drawImage(off, 0, 0);
        g.fillStyle = 'rgba(15,23,42,0.85)';
        g.fillRect(curMask.x * w, curMask.y * h, curMask.w * w, curMask.h * h);
      };
      const onU = () => {
        cv.removeEventListener('pointermove', onM);
        cv.removeEventListener('pointerup', onU);
        if (curMask.w > 0.01 && curMask.h > 0.01) {
          snapMasks.push(curMask);
          renderProcessedSnap();
        }
      };
      cv.addEventListener('pointermove', onM);
      cv.addEventListener('pointerup', onU);
    });

    // 비교 슬롯 최신화
    if (compareSnaps.length === 0) compareSnaps.push(lastSnapDataUrl);
    else compareSnaps[compareSnaps.length - 1] = lastSnapDataUrl;
    renderCompareBox();
  }

  function renderCompareBox() {
    const box = document.getElementById('cam-compare-box');
    if (!box || box.style.display === 'none') return;
    if (compareSnaps.length < 2) {
      box.innerHTML = '<div class="info-card">2장 비교를 위해 사진을 한 장 더 찍어 주세요. (현재 ' + compareSnaps.length + '/2장)</div>';
      return;
    }
    const a = compareSnaps[compareSnaps.length - 2];
    const b = compareSnaps[compareSnaps.length - 1];
    box.innerHTML = `<div class="cam-compare-grid"><div><div style="font-size:11px;font-weight:800;margin-bottom:2px;">사진 A</div><img src="${a}" /></div><div><div style="font-size:11px;font-weight:800;margin-bottom:2px;">사진 B</div><img src="${b}" /></div></div>`;
  }

  function loadSnapIntoEditor(dataUrl) {
    const im = new Image();
    im.onload = () => {
      snapBaseImg = im;
      snapSharp = false;
      snapRot = 0;
      snapMasks = [];
      snapMaskMode = false;
      document.getElementById('btn-cam-sharp').classList.remove('active');
      document.getElementById('btn-cam-mask-mode').classList.remove('active');
      document.getElementById('cam-snap-tools').style.display = 'flex';
      compareSnaps.push(dataUrl);
      if (compareSnaps.length > 2) compareSnaps = compareSnaps.slice(-2);
      renderProcessedSnap();
    };
    im.src = dataUrl;
  }

  function bindCamera() {
    document.getElementById('btn-cam-start').addEventListener('click', async () => {
      try {
        camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        document.getElementById('cam-video').srcObject = camStream;
        applyCamVideoTransform();
        showToast('📷 카메라 연결됨 (가로 고정)');
      } catch (_) {
        showToast('카메라 권한을 확인해 주세요.');
      }
    });
    document.getElementById('btn-cam-orient').addEventListener('click', () => {
      camOrientDeg = (camOrientDeg + 90) % 360;
      applyCamVideoTransform();
    });
    document.getElementById('cam-zoom-range').addEventListener('input', (e) => {
      camZoom = Number(e.target.value) / 100;
      applyCamVideoTransform();
    });
    let camPeerUrl = '', camActiveCall = null, camBlackTimer = null, camBlackPoll = null, camFillCover = false;
    function syncCamFitUI() {
      const wCam = document.getElementById('w-cam');
      const dBtn = document.getElementById('btn-cam-fit-drawer');
      const fBtn = document.getElementById('btn-cam-fit-float');
      if (wCam) wCam.classList.toggle('cam-fill-cover', !!camFillCover);
      if (dBtn) {
        dBtn.textContent = camFillCover ? '📐 꽉 채우기' : '📐 비율 유지';
        dBtn.classList.toggle('active', !!camFillCover);
      }
      if (fBtn) fBtn.textContent = camFillCover ? '📐 비율 유지' : '📐 넓히기';
    }
    const toggleCamFit = () => { camFillCover = !camFillCover; syncCamFitUI(); };
    const camFitD = document.getElementById('btn-cam-fit-drawer');
    const camFitF = document.getElementById('btn-cam-fit-float');
    if (camFitD) camFitD.addEventListener('click', toggleCamFit);
    if (camFitF) camFitF.addEventListener('click', toggleCamFit);
    syncCamFitUI();
    function checkVideoFrameRendered(videoEl) {
      if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return false;
      try {
        const cv = document.createElement('canvas');
        cv.width = 16; cv.height = 16;
        const g = cv.getContext('2d');
        g.drawImage(videoEl, 0, 0, 16, 16);
        const data = g.getImageData(0, 0, 16, 16).data;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] > 10 || data[i + 1] > 10 || data[i + 2] > 10) return true;
        }
        return false;
      } catch (_) {
        return videoEl.videoWidth > 0 && videoEl.videoHeight > 0;
      }
    }
    function setCamConnectedUI(connected) {
      const wCam = document.getElementById('w-cam');
      const panel = document.getElementById('cam-peer-panel');
      const qrEl = document.getElementById('cam-peer-qr');
      const hintEl = document.getElementById('cam-black-hint');
      if (wCam) wCam.classList.toggle('cam-connected', !!connected);
      if (connected) {
        if (hintEl) hintEl.classList.remove('show');
        if (panel) panel.style.display = 'none';
        if (qrEl) qrEl.removeAttribute('src');
        if (state.widgets['w-cam']) {
          state.widgets['w-cam'].toolsOpen = false;
          applyWidgetGeom('w-cam');
        }
      } else {
        if (panel) panel.style.display = 'block';
        if (camPeerUrl && qrEl) renderQrLocal('cam-peer-qr', camPeerUrl, 120);
      }
    }
    document.getElementById('btn-cam-peer').addEventListener('click', () => {
      const panel = document.getElementById('cam-peer-panel');
      const statusEl = document.getElementById('cam-peer-status');
      const hintEl = document.getElementById('cam-black-hint');
      panel.style.display = 'block';
      if (hintEl) hintEl.classList.remove('show');
      if (typeof window.Peer !== 'function') {
        statusEl.textContent = 'PeerJS 라이브러리가 아직 로드되지 않았습니다.';
        return;
      }
      if (peerHost && !peerHost.destroyed && camPeerUrl) {
        if (peerHost.disconnected) { try { peerHost.reconnect(); } catch (_) {} }
        statusEl.textContent = '📡 무선 대기 중 — 같은 QR로 다시 연결할 수 있습니다.';
        renderQrLocal('cam-peer-qr', camPeerUrl, 120);
        return;
      }
      if (peerHost) { try { peerHost.destroy(); } catch (_) {} }
      const roomId = 'cbcam_' + Math.random().toString(36).slice(2, 8);
      statusEl.textContent = '📡 무선 연결 준비 중...';
      peerHost = new window.Peer(roomId);
      peerHost.on('open', (id) => {
        const base = getAppBaseUrl();
        const sep = base.includes('?') ? '&' : '?';
        const gasParam = (state.gasUrl && state.gasUrl !== DEFAULT_GAS_URL) ? '&gas=' + encodeURIComponent(state.gasUrl) : '';
        const tokenParam = state.apiToken ? '&token=' + encodeURIComponent(state.apiToken) : '';
        camPeerUrl = `${base}${sep}mode=cam&peer=${encodeURIComponent(id)}&cls=${encodeURIComponent(state.selectedClass)}${gasParam}${tokenParam}`;
        statusEl.textContent = '📡 무선 대기 중 — 휴대폰으로 아래 QR을 찍어 연결하세요.';
        renderQrLocal('cam-peer-qr', camPeerUrl, 120);
          if (activeRemoteConn && activeRemoteConn.open) { try { activeRemoteConn.send({ type: 'cam_ready', camPeerId: id }); } catch (_) {} }
      });
      peerHost.on('disconnected', () => {
        if (peerHost && !peerHost.destroyed) { try { peerHost.reconnect(); } catch (_) {} }
      });
      peerHost.on('call', (call) => {
        if (camActiveCall && camActiveCall !== call) { try { camActiveCall.close(); } catch (_) {} }
        camActiveCall = call;
        call.answer();
        const handleDisconnect = () => {
          if (camActiveCall !== call) return;
          clearTimeout(camBlackTimer);
          clearInterval(camBlackPoll); camBlackPoll = null;
          camActiveCall = null;
          const v = document.getElementById('cam-video');
          if (v) v.srcObject = null;
          if (hintEl) hintEl.classList.remove('show');
          setCamConnectedUI(false);
          statusEl.textContent = '📡 연결이 끊겼습니다. 같은 QR로 다시 연결 대기 중...';
        };
        call.on('close', handleDisconnect);
        call.on('error', handleDisconnect);
        if (call.peerConnection) {
          call.peerConnection.addEventListener('iceconnectionstatechange', () => {
            const st = call.peerConnection.iceConnectionState;
            if (st === 'disconnected' || st === 'failed' || st === 'closed') handleDisconnect();
          });
        }
        call.on('stream', (remoteStream) => {
          const vid = document.getElementById('cam-video');
          vid.srcObject = remoteStream;
          try { vid.play().catch(() => {}); } catch (_) {}
          applyCamVideoTransform();
          statusEl.textContent = '📡 영상 수신 확인 중...';
          remoteStream.getVideoTracks().forEach(t => t.addEventListener('ended', handleDisconnect));
          clearTimeout(camBlackTimer);
          clearInterval(camBlackPoll); camBlackPoll = null;
          let confirmed = false;
          const verifyRendered = () => {
            if (confirmed || camActiveCall !== call) return;
            if (checkVideoFrameRendered(vid)) {
              confirmed = true;
              clearTimeout(camBlackTimer);
              clearInterval(camBlackPoll); camBlackPoll = null;
              if (hintEl) hintEl.classList.remove('show');
              statusEl.textContent = '✅ 무선 실물화상기 송출 중!';
if (state.widgets['w-cam'] && (!state.widgets['w-cam'].visible || state.widgets['w-cam'].minimized)) { state.widgets['w-cam'].visible = true; state.widgets['w-cam'].minimized = false; bringToFront('w-cam'); applyWidgets(); }
                            setCamConnectedUI(true);
              showToast('📡 무선 실물화상기 송출 중');
            }
          };
          vid.addEventListener('loadeddata', verifyRendered, { once: true });
          vid.addEventListener('playing', verifyRendered, { once: true });
          setTimeout(verifyRendered, 600);
          camBlackTimer = setTimeout(() => {
            if (!confirmed && camActiveCall === call) {
              if (checkVideoFrameRendered(vid)) {
                verifyRendered();
              } else {
                if (hintEl) hintEl.classList.add('show');
                statusEl.textContent = '⚠️ 검은 화면입니다. 카메라가 다른 탭에서 사용 중일 수 있어요.';
                camBlackPoll = setInterval(() => {
                  if (confirmed || camActiveCall !== call) { clearInterval(camBlackPoll); camBlackPoll = null; return; }
                  if (checkVideoFrameRendered(vid)) verifyRendered();
                }, 1000);
              }
            }
          }, 2600);
        });
      });
      peerHost.on('error', (err) => {
        statusEl.textContent = '무선 연결 오류: ' + (err && err.type ? err.type : err);
      });
    });
    document.getElementById('btn-cam-snap').addEventListener('click', () => {
      const vid = document.getElementById('cam-video');
      if (!vid.videoWidth) { showToast('먼저 카메라 또는 무선 화상기를 켜 주세요.'); return; }
      const cv = document.createElement('canvas');
      const swap = (camOrientDeg % 180) !== 0;
      cv.width = swap ? vid.videoHeight : vid.videoWidth;
      cv.height = swap ? vid.videoWidth : vid.videoHeight;
      const g = cv.getContext('2d');
      g.translate(cv.width / 2, cv.height / 2);
      g.rotate((camOrientDeg % 360) * Math.PI / 180);
      g.drawImage(vid, -vid.videoWidth / 2, -vid.videoHeight / 2);
      loadSnapIntoEditor(cv.toDataURL('image/jpeg', 0.88));
      showToast('📸 사진 촬영 완료 (글씨 진하게·회전·이름 가리기 가능)');
    });
    document.getElementById('btn-cam-sharp').addEventListener('click', (e) => {
      snapSharp = !snapSharp;
      e.currentTarget.classList.toggle('active', snapSharp);
      renderProcessedSnap();
    });
    document.getElementById('btn-cam-rot').addEventListener('click', () => {
      snapRot = (snapRot + 90) % 360;
      renderProcessedSnap();
    });
    document.getElementById('btn-cam-mask-mode').addEventListener('click', (e) => {
      snapMaskMode = !snapMaskMode;
      e.currentTarget.classList.toggle('active', snapMaskMode);
      showToast(snapMaskMode ? '⬛ 사진 위 이름 부분을 드래그해 가리세요' : '이름 가리기 모드 종료');
    });
    document.getElementById('btn-cam-mask-clear').addEventListener('click', () => {
      snapMasks = [];
      renderProcessedSnap();
    });
    document.getElementById('btn-cam-compare').addEventListener('click', (e) => {
      const box = document.getElementById('cam-compare-box');
      const next = box.style.display === 'none';
      box.style.display = next ? 'block' : 'none';
      e.currentTarget.classList.toggle('active', next);
      renderCompareBox();
    });
    document.getElementById('btn-cam-to-board').addEventListener('click', () => {
      if (!lastSnapDataUrl) { showToast('먼저 사진을 찍어 주세요.'); return; }
      window.__cbSetBoardImage(lastSnapDataUrl);
    });
    document.getElementById('btn-cam-snap-save').addEventListener('click', () => {
      if (!lastSnapDataUrl) { showToast('먼저 사진을 찍어 주세요.'); return; }
      showToast('☁️ 스냅샷 서버 저장 중...');
      apiPost('snapshot', {
        label: `${state.selectedClass}_${state.selectedPeriod}`,
        imageDataUrl: lastSnapDataUrl
      }).then(() => {
        showToast('✅ 스냅샷 드라이브 저장 완료!');
        document.getElementById('btn-cam-snapshots').click();
      }).catch(e => showToast('스냅샷 저장 실패: ' + e.message));
    });
    document.getElementById('btn-cam-snapshots').addEventListener('click', () => {
      const box = document.getElementById('cam-snapshots-box');
      box.innerHTML = '<div class="info-card">최근 스냅샷 목록을 불러오는 중...</div>';
      apiGet('snapshots', {}).then(r => {
        const items = (r && r.items) || [];
        if (!items.length) {
          box.innerHTML = '<div class="info-card">저장된 최근 스냅샷이 없습니다.</div>';
          return;
        }
        box.innerHTML = items.slice(0, 12).map(it => `
          <div class="info-card" style="margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <div style="font-size:12px;">
              <b>${escHtml(it.label || it.fileName || '스냅샷')}</b>
              <div style="color:#64748b;font-size:11px;">${escHtml(it.studentNo || '')} ${escHtml(it.studentName || '')} ${escHtml(it.createdAt || '')}</div>
            </div>
            <button class="tool-btn active" data-cam-snap-id="${escHtml(it.fileId || '')}">🖼️ 판서</button>
          </div>`).join('');
        box.querySelectorAll('[data-cam-snap-id]').forEach(btn => btn.addEventListener('click', () => {
          const fid = btn.dataset.camSnapId;
          if (!fid) return;
          apiGet('snapshot_img', { fileId: fid }).then(rr => {
            if (rr && rr.dataUrl) {
              loadSnapIntoEditor(rr.dataUrl);
              window.__cbSetBoardImage(rr.dataUrl);
            } else {
              showToast('스냅샷 이미지를 불러오지 못했습니다.');
            }
          }).catch(e => showToast('스냅샷 불러오기 실패: ' + e.message));
        }));
      }).catch(e => { box.innerHTML = `<div class="info-card">스냅샷 조회 실패: ${escHtml(e.message)}</div>`; });
    });
    document.getElementById('btn-cam-stop').addEventListener('click', () => {
      if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
      if (peerHost) { try { peerHost.destroy(); } catch (_) {} peerHost = null; }
      document.getElementById('cam-video').srcObject = null;
      document.getElementById('cam-peer-panel').style.display = 'none';
    });
  }
  // === 수업 화면 목록 모달 (추가·복제·이름변경·순서이동) ===
  document.getElementById('btn-screens').addEventListener('click', () => { renderScreenList(); document.getElementById('modal-screens').classList.add('open'); });
  document.getElementById('btn-screen-add').addEventListener('click', () => {
    if (window.__cbSaveSceneLayout) window.__cbSaveSceneLayout();
    const ns = makeScene('화면 ' + (state.scenes.length + 1));
    const baseW = defaultWidgets();
    Object.keys(baseW).forEach(k => { baseW[k].visible = (k === 'w-board'); });
    ns.widgets = baseW;
    ns.noticeItems = [{ id: 'w-notice', title: '안내 1', html: '', fontSize: 16 }];
    ns.noticeText = '';
    state.scenes.push(ns);
    state.sceneIdx = state.scenes.length - 1;
    if (window.__cbLoadSceneLayout) window.__cbLoadSceneLayout();
    else if (window.__cbRefreshBoard) window.__cbRefreshBoard();
    renderScreenList();
    document.getElementById('modal-screens').classList.remove('open');
    showToast(`➕ 새 수업 화면(${ns.name}) 추가됨`);
  });
  function renderScreenList() {
    const box = document.getElementById('screen-list-body');
    box.innerHTML = '';
    state.scenes.forEach((sc, idx) => {
      const row = document.createElement('div');
      row.className = 'screen-item' + (idx === state.sceneIdx ? ' active' : '');
      row.innerHTML = `
        <div style="display:flex;align-items:center;gap:6px;flex:1;">
          <button class="tool-btn" data-sc-go="${idx}">${idx + 1}. ${escHtml(sc.name || ('화면 ' + (idx + 1)))}</button>
        </div>
        <div style="display:flex;gap:4px;">
          <button class="tool-btn" data-sc-ren="${idx}" title="이름 변경">✏️</button>
          <button class="tool-btn" data-sc-dup="${idx}" title="복제">📋</button>
          <button class="tool-btn" data-sc-up="${idx}" title="위로">▲</button>
          <button class="tool-btn" data-sc-dn="${idx}" title="아래로">▼</button>
          <button class="tool-btn" data-sc-del="${idx}" title="삭제">🗑️</button>
        </div>`;
      box.appendChild(row);
    });
    box.querySelectorAll('[data-sc-go]').forEach(b => b.addEventListener('click', () => {
      const targetIdx = Number(b.dataset.scGo);
      if (targetIdx !== state.sceneIdx) {
        if (window.__cbSaveSceneLayout) window.__cbSaveSceneLayout();
        state.sceneIdx = targetIdx;
        if (window.__cbLoadSceneLayout) window.__cbLoadSceneLayout();
        else if (window.__cbRefreshBoard) window.__cbRefreshBoard();
      }
      renderScreenList();
      document.getElementById('modal-screens').classList.remove('open');
    }));
    box.querySelectorAll('[data-sc-ren]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.scRen);
      const next = prompt('화면 이름을 입력하세요:', state.scenes[i].name || '');
      if (next && next.trim()) { state.scenes[i].name = next.trim(); window.__cbRefreshBoard(); persistLocal(); renderScreenList(); }
    }));
    box.querySelectorAll('[data-sc-dup]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.scDup);
      if (window.__cbSaveSceneLayout) window.__cbSaveSceneLayout();
      const copy = JSON.parse(JSON.stringify(state.scenes[i]));
      copy.id = 'sc_' + Date.now();
      copy.name = (copy.name || '화면') + ' (복사)';
      state.scenes.splice(i + 1, 0, copy);
      state.sceneIdx = i + 1;
      if (window.__cbLoadSceneLayout) window.__cbLoadSceneLayout();
      else window.__cbRefreshBoard();
      renderScreenList();
    }));
    box.querySelectorAll('[data-sc-up]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.scUp);
      if (i <= 0) return;
      [state.scenes[i - 1], state.scenes[i]] = [state.scenes[i], state.scenes[i - 1]];
      state.sceneIdx = i - 1;
      window.__cbRefreshBoard(); persistLocal(); renderScreenList();
    }));
    box.querySelectorAll('[data-sc-dn]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.scDn);
      if (i >= state.scenes.length - 1) return;
      [state.scenes[i + 1], state.scenes[i]] = [state.scenes[i], state.scenes[i + 1]];
      state.sceneIdx = i + 1;
      window.__cbRefreshBoard(); persistLocal(); renderScreenList();
    }));
    box.querySelectorAll('[data-sc-del]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.scDel);
      if (window.__cbDeleteSceneAt) {
        if (window.__cbDeleteSceneAt(i)) renderScreenList();
      } else {
        if (state.scenes.length <= 1) { showToast('최소 1개 화면은 남아 있어야 합니다.'); return; }
        state.scenes.splice(i, 1);
        state.sceneIdx = Math.max(0, Math.min(state.sceneIdx, state.scenes.length - 1));
        window.__cbRefreshBoard(); persistLocal(); renderScreenList();
      }
    }));
  }
  // === 학생·모드 전용 화면 초기화 (?mode=student / poll / voice / cam) ===
  function initStudentMode(mode) {
    const root = document.getElementById('student-mode-root');
    root.classList.add('open');
    const cls = GAS_PARAMS.cls || state.selectedClass || '1-1';
    document.getElementById('stu-class-badge').textContent = cls + '반';

    // 4. 학생용 화면에서는 칠판제어·교사피드백 탭을 숨김 (?mode=teacher 또는 ?mode=remote만 표시)
    const isTeacherMode = mode === 'teacher' || mode === 'remote';
    const remoteTabBtn = document.querySelector('#stu-tabs button[data-smode="remote"]');
    const teacherTabBtn = document.querySelector('#stu-tabs button[data-smode="teacher"]');
    if (remoteTabBtn) remoteTabBtn.style.display = isTeacherMode ? '' : 'none';
    if (teacherTabBtn) teacherTabBtn.style.display = isTeacherMode ? '' : 'none';
    // [3묶음] 교사 리모컨 화면에서는 학생용 제출·설문 탭 숨김 (판서·화상기·음성·수업 제어 중심)
    const studentTabBtn = document.querySelector('#stu-tabs button[data-smode="student"]');
    const pollTabBtn = document.querySelector('#stu-tabs button[data-smode="poll"]');
    if (studentTabBtn) studentTabBtn.style.display = isTeacherMode ? 'none' : '';
    if (pollTabBtn) pollTabBtn.style.display = isTeacherMode ? 'none' : '';
    // [5묶음] 학생 화면에서는 화상기·매체·교사·리모컨 탭 제거 (제출·설문·음성·소통·활동지 중심)
    const camTabBtn = document.querySelector('#stu-tabs button[data-smode="cam"]');
    const mediaTabBtn = document.querySelector('#stu-tabs button[data-smode="media"]');
    const commTabBtn = document.querySelector('#stu-tabs button[data-smode="comm"]');
    const wsTabBtn = document.querySelector('#stu-tabs button[data-smode="worksheet"]');
    const isDirectUtilityMode = (mode === 'cam' || mode === 'media');
    if (!isTeacherMode) {
      if (camTabBtn) camTabBtn.style.display = mode === 'cam' ? '' : 'none';
      if (mediaTabBtn) mediaTabBtn.style.display = mode === 'media' ? '' : 'none';
    }
    if (commTabBtn) commTabBtn.style.display = 'none';
    if (wsTabBtn) wsTabBtn.style.display = 'none';



    function switchTab(m) {
      if ((m === 'teacher' || m === 'remote') && !isTeacherMode) m = 'student';
      ['wait', 'remote', 'teacher', 'student', 'poll', 'voice', 'comm', 'worksheet', 'cam', 'media'].forEach(k => {
        const pane = document.getElementById('stu-pane-' + k);
        if (pane) pane.style.display = (k === m) ? 'flex' : 'none';
      });
      document.querySelectorAll('#stu-tabs button').forEach(b => b.classList.toggle('active', b.dataset.smode === m));
    }
    document.querySelectorAll('#stu-tabs button').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.smode)));
    switchTab(['remote', 'teacher', 'student', 'poll', 'voice', 'cam', 'media'].includes(mode) ? mode : 'student');

    function setMobMsg(id, text, isErr) {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = text;
      el.style.color = isErr ? '#dc2626' : '#0f766e';
    }

    // 6. 폰 → 전자칠판 매체 파일 전송 (?mode=media&peer=...)
    if (GAS_PARAMS.peer && document.getElementById('smedia-peer-id')) {
      document.getElementById('smedia-peer-id').value = GAS_PARAMS.peer;
    }
    const btnSmediaSend = document.getElementById('btn-smedia-send');
    if (btnSmediaSend) {
      btnSmediaSend.addEventListener('click', () => {
        const targetPeer = (document.getElementById('smedia-peer-id').value || '').trim();
        const file = document.getElementById('smedia-file').files && document.getElementById('smedia-file').files[0];
        if (!targetPeer) { setMobMsg('smedia-msg', '칠판 매체 ID가 필요합니다. 칠판의 [폰에서 파일 보내기] QR로 접속해 주세요.', true); return; }
        if (!file) { setMobMsg('smedia-msg', '전송할 사진 또는 동영상을 선택해 주세요.', true); return; }
        if (typeof window.Peer !== 'function') { setMobMsg('smedia-msg', '연결 라이브러리 로드 중입니다. 잠시 후 다시 눌러 주세요.', true); return; }
        setMobMsg('smedia-msg', '📤 전자칠판에 연결 중...', false);
        const p = new window.Peer();
        p.on('open', () => {
          const conn = p.connect(targetPeer, { reliable: true });
          conn.on('open', () => {
            setMobMsg('smedia-msg', '📤 파일 전송 중...', false);
            const fr = new FileReader();
            fr.onload = () => {
              conn.send({ kind: 'media_file', name: file.name, mime: file.type || 'application/octet-stream', buffer: fr.result });
              setMobMsg('smedia-msg', `✅ '${file.name}' 전자칠판 전송 완료!`, false);
              setTimeout(() => { try { conn.close(); p.destroy(); } catch (_) {} }, 1500);
            };
            fr.readAsArrayBuffer(file);
          });
          conn.on('error', () => { setMobMsg('smedia-msg', '전송 연결 실패. 칠판 화면이 열려 있는지 확인하세요.', true); });
        });
        p.on('error', () => { setMobMsg('smedia-msg', '무선 연결 오류가 발생했습니다.', true); });
      });
    }

    function startBrowserSTT(onText) {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) return null;
      const sr = new SR();
      sr.lang = 'ko-KR'; sr.continuous = true; sr.interimResults = true;
      sr.onresult = (ev) => {
        let full = '';
        for (let i = 0; i < ev.results.length; i++) full += ev.results[i][0].transcript;
        if (onText) onText(full.trim());
      };
      try { sr.start(); } catch (_) {}
      return sr;
    }

    document.getElementById('btn-stu-submit').addEventListener('click', async () => {
      const stuNo = document.getElementById('stu-no').value.trim();
      const stuName = document.getElementById('stu-name').value.trim();
      if (!stuNo || !stuName) { setMobMsg('stu-submit-msg', '학번과 이름을 모두 입력해 주세요.', true); return; }
      const activity = document.getElementById('stu-act').value.trim() || '활동지';
      const memo = document.getElementById('stu-memo').value.trim();
      const files = Array.from(document.getElementById('stu-files').files || []);
      if (!files.length) { setMobMsg('stu-submit-msg', '제출할 사진을 선택해 주세요.', true); return; }
      const images = await Promise.all(files.map(f => new Promise(res => {
        const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(f);
      })));
      setMobMsg('stu-submit-msg', '전송 중...', false);
      apiPost('student_submit', { className: cls, studentNo: stuNo, studentName: stuName, activity, memo, images })
        .then(() => {
          setMobMsg('stu-submit-msg', `✅ ${stuNo} ${stuName} 제출 완료!`, false);
          document.getElementById('btn-stu-reset').style.display = 'block';
        })
        .catch(e => { setMobMsg('stu-submit-msg', '제출 실패: ' + e.message, true); });
    });
    document.getElementById('btn-stu-reset').addEventListener('click', () => {
      ['stu-no', 'stu-name', 'stu-memo', 'stu-files'].forEach(id => { document.getElementById(id).value = ''; });
      setMobMsg('stu-submit-msg', '입력창이 초기화되었습니다. 다음 친구가 입력해 주세요.', false);
      document.getElementById('btn-stu-reset').style.display = 'none';
    });

    const POLL_VOTED_STORAGE_KEY = 'cb_v4_voted_polls_v1';
    const POLL_DEVICE_ID_KEY = 'cb_v4_poll_device_id_v1';
    let pendingAllowOnceCode = String(GAS_PARAMS.allowOnce || '').trim();
    let verifiedAllowOnceCode = '';
    let fallbackPollDeviceId = '';
    function getPollDeviceId() {
      try {
        let id = localStorage.getItem(POLL_DEVICE_ID_KEY);
        if (!id) {
          if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            id = 'dev_' + crypto.randomUUID();
          } else {
            id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
          }
          localStorage.setItem(POLL_DEVICE_ID_KEY, id);
        }
        return id;
      } catch (_) {
        if (!fallbackPollDeviceId) {
          fallbackPollDeviceId = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
        }
        return fallbackPollDeviceId;
      }
    }
    function getVotedPollsMap() {
      try {
        const raw = localStorage.getItem(POLL_VOTED_STORAGE_KEY);
        const obj = raw ? JSON.parse(raw) : {};
        return (obj && typeof obj === 'object') ? obj : {};
      } catch (_) { return {}; }
    }
    function getVotedPollRecord(pollId) {
      if (!pollId) return null;
      const map = getVotedPollsMap();
      return map[String(pollId)] || null;
    }
    function markPollVoted(pollId, choices) {
      if (!pollId) return;
      try {
        const map = getVotedPollsMap();
        map[String(pollId)] = { choices: Array.isArray(choices) ? choices : [], votedAt: Date.now() };
        const keys = Object.keys(map);
        if (keys.length > 100) {
          keys.sort((a, b) => ((map[a] && map[a].votedAt) || 0) - ((map[b] && map[b].votedAt) || 0));
          keys.slice(0, keys.length - 100).forEach(k => { delete map[k]; });
        }
        localStorage.setItem(POLL_VOTED_STORAGE_KEY, JSON.stringify(map));
      } catch (_) {}
    }

    if (GAS_PARAMS.pollId) document.getElementById('stu-poll-id').value = GAS_PARAMS.pollId;
    let activeMobilePoll = null, mobileMultiSet = new Set(), mobilePollBusy = false;
    const loadStuPoll = () => {
      const pid = document.getElementById('stu-poll-id').value.trim();
      if (!pid) { setMobMsg('stu-poll-msg', '설문 ID를 입력하거나 설문 QR로 접속해 주세요.', true); return; }
      mobilePollBusy = false;
      const resetBtn = document.getElementById('btn-stu-poll-reset');
      if (resetBtn) resetBtn.style.display = 'none';
      const infoParams = pendingAllowOnceCode ? { pollId: pid, allowOnce: pendingAllowOnceCode } : { pollId: pid };
      apiGet('poll_info', infoParams).then(r => {
        const p = (r && r.poll) || r;
        if (!p || !p.options) { setMobMsg('stu-poll-msg', '설문을 찾지 못했습니다.', true); return; }
        activeMobilePoll = p; mobileMultiSet.clear();
        verifiedAllowOnceCode = (pendingAllowOnceCode && r && r.allowValid === true) ? pendingAllowOnceCode : '';
        const activeAllowOnce = verifiedAllowOnceCode;
        const prevVote = activeAllowOnce ? null : getVotedPollRecord(pid);
        document.getElementById('stu-poll-q').textContent = (p.question || '설문') + (p.multi ? ' (복수선택 가능)' : '');
        document.getElementById('stu-poll-id-wrap').style.display = (p.requireName && !prevVote) ? 'flex' : 'none';
        const multiBtn = document.getElementById('btn-stu-poll-multi-send');
        if (multiBtn) multiBtn.style.display = (p.multi && !prevVote) ? 'block' : 'none';
        const box = document.getElementById('stu-poll-opts');
        box.innerHTML = '';

        const setPollButtonsLocked = (locked) => {
          box.querySelectorAll('button').forEach((b, idx) => {
            b.disabled = !!locked;
            b.style.pointerEvents = locked ? 'none' : '';
            if (locked) b.style.opacity = '0.55';
            else b.style.opacity = (p.multi && mobileMultiSet.has(idx)) ? '0.7' : '1';
          });
          if (multiBtn) {
            multiBtn.disabled = !!locked;
            multiBtn.style.pointerEvents = locked ? 'none' : '';
            multiBtn.style.opacity = locked ? '0.55' : '1';
          }
        };

        const canVoteNow = () => {
          if (mobilePollBusy) return false;
          if (verifiedAllowOnceCode) return true;
          return !getVotedPollRecord(pid);
        };
        const submitVote = (indices, choices) => {
          if (!canVoteNow()) return;
          const sNo = document.getElementById('stu-poll-no').value.trim();
          const sName = document.getElementById('stu-poll-name').value.trim();
          if (p.requireName && (!sNo || !sName)) { setMobMsg('stu-poll-msg', '학번과 이름을 입력해 주세요.', true); return; }
          const usedAllowCode = verifiedAllowOnceCode || '';
          const votePayload = { className: cls, pollId: pid, question: p.question, indices, choices, studentNo: sNo, studentName: sName, deviceId: getPollDeviceId() };
          if (usedAllowCode) votePayload.allowOnce = usedAllowCode;
          // 누르는 즉시 버튼 잠금 (연타 중복 전송 방지)
          mobilePollBusy = true;
          setPollButtonsLocked(true);
          setMobMsg('stu-poll-msg', '투표 전송 중...', false);
          apiPost('poll_vote', votePayload)
            .then(() => {
              if (usedAllowCode) {
                verifiedAllowOnceCode = '';
                pendingAllowOnceCode = '';
                try {
                  const u = new URL(window.location.href);
                  u.searchParams.delete('allowOnce');
                  window.history.replaceState({}, '', u.toString());
                } catch (_) {}
              }
              markPollVoted(pid, choices);
              setPollButtonsLocked(true);
              if (multiBtn) multiBtn.style.display = 'none';
              document.getElementById('stu-poll-id-wrap').style.display = 'none';
              setMobMsg('stu-poll-msg', `✅ '${choices.join(', ')}' 투표 완료! (이 기기에서 참여 완료)`, false);
            })
            .catch(e => {
              mobilePollBusy = false;
              setPollButtonsLocked(false);
              setMobMsg('stu-poll-msg', '투표 실패: ' + e.message, true);
            });
        };

        p.options.forEach((opt, i) => {
          const btn = document.createElement('button');
          btn.className = 'stu-btn';
          btn.textContent = `${i + 1}. ${opt}`;
          btn.addEventListener('click', () => {
            if (!canVoteNow()) return;
            if (p.multi) {
              if (mobileMultiSet.has(i)) { mobileMultiSet.delete(i); btn.style.opacity = '1'; btn.style.outline = ''; }
              else { mobileMultiSet.add(i); btn.style.opacity = '0.7'; btn.style.outline = '3px solid #0f172a'; }
            } else {
              submitVote([i], [opt]);
            }
          });
          box.appendChild(btn);
        });

        if (multiBtn) {
          multiBtn.onclick = () => {
            if (!canVoteNow() || !mobileMultiSet.size) return;
            const idxs = Array.from(mobileMultiSet).sort((a, b) => a - b);
            submitVote(idxs, idxs.map(i => p.options[i]));
          };
        }

        if (prevVote) {
          setPollButtonsLocked(true);
          const prevTxt = (prevVote.choices && prevVote.choices.length) ? ` ('${prevVote.choices.join(', ')}')` : '';
          setMobMsg('stu-poll-msg', `✅ 이미 참여한 설문입니다${prevTxt}. 같은 기기에서는 한 번만 참여할 수 있습니다.`, false);
        } else {
          setPollButtonsLocked(false);
          setMobMsg('stu-poll-msg', activeAllowOnce ? '🔓 선생님이 이 기기의 1회 추가 투표를 허용했습니다. 선택해 주세요.' : '', false);
        }
      }).catch(e => { setMobMsg('stu-poll-msg', '불러오기 실패: ' + e.message, true); });
    };
    document.getElementById('btn-stu-poll-load').addEventListener('click', loadStuPoll);
    if (mode === 'poll' && GAS_PARAMS.pollId) loadStuPoll();

    let svRec = null, svChunks = [], svBlob = null, svSending = false;
    const svRecBtn = document.getElementById('btn-sv-rec');
    const svStopBtn = document.getElementById('btn-sv-stop');
    const svSendBtn = document.getElementById('btn-sv-send');
    svRecBtn.addEventListener('click', async () => {
      if (svRec && svRec.state === 'recording') return;
      try {
        const st = await navigator.mediaDevices.getUserMedia({ audio: true });
        svChunks = []; svBlob = null;
        svRec = new MediaRecorder(st);
        svRec.ondataavailable = ev => { if (ev.data.size) svChunks.push(ev.data); };
        svRec.onstop = () => {
          svBlob = new Blob(svChunks, { type: svRec.mimeType || 'audio/webm' });
          const pl = document.getElementById('sv-player');
          pl.src = URL.createObjectURL(svBlob); pl.style.display = 'block';
          st.getTracks().forEach(t => t.stop());
          svRecBtn.disabled = false;
          svStopBtn.disabled = true;
          setMobMsg('sv-msg', '✅ 녹음 완료! 위 재생기로 들어본 뒤 [🎙️ 음성 제출하기]를 누르세요.', false);
        };
        svRec.start();
        svRecBtn.disabled = true;
        svStopBtn.disabled = false;
        setMobMsg('sv-msg', '🔴 녹음 중... 다 말하면 [■ 중지]를 누르세요.', false);
      } catch (_) { setMobMsg('sv-msg', '마이크 권한이 필요합니다.', true); }
    });
    svStopBtn.addEventListener('click', () => {
      if (svRec && svRec.state === 'recording') svRec.stop();
    });
    svSendBtn.addEventListener('click', () => {
      if (svSending) return;
      const sNo = document.getElementById('sv-no').value.trim();
      const sName = document.getElementById('sv-name').value.trim();
      const grp = document.getElementById('sv-group').value.trim();
      if (!sNo || !sName) { setMobMsg('sv-msg', '학번과 이름은 필수입니다.', true); return; }
      if (!svBlob) { setMobMsg('sv-msg', '먼저 음성을 녹음해 주세요.', true); return; }
      svSending = true;
      svSendBtn.disabled = true;
      setMobMsg('sv-msg', '전송 중...', false);
      const fr = new FileReader();
      fr.onload = () => {
        const b64 = String(fr.result || '').split(',')[1] || '';
        const mime = svBlob.type || 'audio/webm';
        // 학생 기기는 녹음 파일만 제출하며, 전사 API 키는 절대 학생 기기에 두거나 전송하지 않음 (전사는 교사 화면에서 처리)
        apiPost('voice_submit', {
          className: cls, groupName: grp, studentNo: sNo, studentName: sName,
          transcript: '', audioBase64: b64, audioMime: mime
        }).then(() => {
          setMobMsg('sv-msg', '✅ 음성 제출 완료! 선생님 칠판으로 전달되었습니다.', false);
          if (typeof window.__cbNotifyRemoteOpenVoice === 'function') window.__cbNotifyRemoteOpenVoice();
          document.getElementById('btn-sv-reset').style.display = 'block';
        }).catch(e => {
          setMobMsg('sv-msg', '제출 실패: ' + e.message, true);
          svSendBtn.disabled = false;
        }).finally(() => {
          svSending = false;
        });
      };
      fr.onerror = () => {
        svSending = false;
        svSendBtn.disabled = false;
        setMobMsg('sv-msg', '녹음 파일을 읽지 못했습니다. 다시 녹음해 주세요.', true);
      };
      fr.readAsDataURL(svBlob);
    });
    document.getElementById('btn-sv-reset').addEventListener('click', () => {
      ['sv-group', 'sv-no', 'sv-name'].forEach(id => { document.getElementById(id).value = ''; });
      svBlob = null;
      svSending = false;
      svRecBtn.disabled = false;
      svStopBtn.disabled = true;
      svSendBtn.disabled = false;
      const pl = document.getElementById('sv-player');
      pl.pause();
      pl.removeAttribute('src');
      pl.style.display = 'none';
      setMobMsg('sv-msg', '초기화되었습니다. 다음 친구/모둠이 입력해 주세요.', false);
      document.getElementById('btn-sv-reset').style.display = 'none';
    });

    if (GAS_PARAMS.peer) document.getElementById('scam-peer-id').value = GAS_PARAMS.peer;
    let scamStream = null, scamPeer = null, scamCall = null, scamPollTimer = null;
    function stopPhoneDoccam(showMsg) {
      clearInterval(scamPollTimer); scamPollTimer = null;
      if (scamCall) { try { scamCall.close(); } catch (_) {} scamCall = null; }
      if (scamPeer) { try { scamPeer.destroy(); } catch (_) {} scamPeer = null; }
      if (scamStream) { try { scamStream.getTracks().forEach(t => t.stop()); } catch (_) {} scamStream = null; }
      const sv = document.getElementById('scam-video');
      if (sv) sv.srcObject = null;
      if (showMsg) setMobMsg('scam-msg', '■ 영상 송출을 종료했습니다. 다시 연결하려면 [실시간 송출 시작]을 누르세요.', false);
    }
    const scamStopBtn = document.getElementById('btn-scam-stop');
    if (scamStopBtn) scamStopBtn.addEventListener('click', () => stopPhoneDoccam(true));
    document.getElementById('btn-scam-start').addEventListener('click', async () => {
      const targetPeer = document.getElementById('scam-peer-id').value.trim();
      const sv = document.getElementById('scam-video');
      try {
        stopPhoneDoccam(false);
        setMobMsg('scam-msg', '📡 카메라 연결 중... 영상을 확인하고 있습니다.', false);
        scamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        sv.srcObject = scamStream;
        try { await sv.play(); } catch (_) {}
        const hasVisibleFrame = () => {
          if (!sv.videoWidth || !sv.videoHeight) return false;
          try {
            const c = document.createElement('canvas'); c.width = 16; c.height = 16;
            const g = c.getContext('2d'); g.drawImage(sv, 0, 0, 16, 16);
            const d = g.getImageData(0, 0, 16, 16).data;
            for (let i = 0; i < d.length; i += 4) if (d[i] > 10 || d[i + 1] > 10 || d[i + 2] > 10) return true;
            return false;
          } catch (_) { return sv.videoWidth > 0; }
        };
        let peerOpened = false, confirmed = false;
        const confirmStreaming = () => {
          if (confirmed) return;
          if (hasVisibleFrame()) {
            confirmed = true;
            clearInterval(scamPollTimer); scamPollTimer = null;
            setMobMsg('scam-msg', peerOpened ? '✅ 칠판으로 실시간 영상 송출 중!' : '✅ 카메라 영상 확인됨', false);
          }
        };
        sv.addEventListener('loadeddata', confirmStreaming, { once: true });
        sv.addEventListener('playing', confirmStreaming, { once: true });
        if (targetPeer && typeof window.Peer === 'function') {
          scamPeer = new window.Peer();
          scamPeer.on('open', () => {
            peerOpened = true;
            scamCall = scamPeer.call(targetPeer, scamStream);
            confirmStreaming();
          });
          scamPeer.on('error', () => {
            setMobMsg('scam-msg', '⚠️ 칠판 연결이 끊겼습니다. 같은 QR로 다시 눌러 연결해 주세요.', true);
          });
        }
        setTimeout(() => {
          if (!confirmed && scamStream) {
            if (hasVisibleFrame()) {
              confirmStreaming();
            } else {
              setMobMsg('scam-msg', '⚠️ 검은 화면입니다. 카메라가 다른 탭에서 사용 중일 수 있어요.', true);
              scamPollTimer = setInterval(() => {
                if (confirmed || !scamStream) { clearInterval(scamPollTimer); scamPollTimer = null; return; }
                if (hasVisibleFrame()) confirmStreaming();
              }, 1000);
            }
          }
        }, 2500);
      } catch (_) { setMobMsg('scam-msg', '카메라 권한을 허용해 주세요. (다른 탭에서 카메라가 사용 중일 수 있어요)', true); }
    });
    document.getElementById('btn-scam-snap').addEventListener('click', () => {
      const v = document.getElementById('scam-video');
      if (!v.videoWidth) return;
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      apiPost('snapshot', { label: cls + ' 무선스냅샷', imageDataUrl: c.toDataURL('image/jpeg', 0.85) })
        .then(() => { setMobMsg('scam-msg', '📸 스냅샷 서버 전송 완료!', false); })
        .catch(e => { setMobMsg('scam-msg', '전송 실패: ' + e.message, true); });
    });

    let tfbVis = 'public', tfbRec = null, tfbChunks = [], tfbB64 = '', tfbStt = null;
    const tfbSel = document.getElementById('tfb-target-select');
    const populateTfbTargets = (arr) => {
      const groups = ['1조', '2조', '3조', '4조', '5조', '6조'];
      tfbSel.innerHTML = groups.map(g => `<option value="group:${g}">[모둠] ${g}</option>`).join('') +
        arr.map(s => `<option value="student:${escHtml(s)}">${escHtml(s)}</option>`).join('');
    };
    populateTfbTargets(state.rosters[cls] || DEFAULT_ROSTERS['1-1']);
    apiGet('get_rosters', {}).then(r => {
      const ros = (r && r.rosters) || {};
      const matchedKey = Object.keys(ros).find(k => normalizeRosterClassName(k) === normalizeRosterClassName(cls));
      const list = matchedKey ? ros[matchedKey] : null;
      if (Array.isArray(list) && list.length) populateTfbTargets(list.map(s => `${s.id || ''} ${s.name || ''}`.trim()));
    }).catch(() => {});

    const setTfbVis = (v) => {
      tfbVis = v;
      document.getElementById('tfb-vis-public').className = 'stu-btn ' + (v === 'public' ? 'success' : 'secondary');
      document.getElementById('tfb-vis-private').className = 'stu-btn ' + (v === 'private' ? 'danger' : 'secondary');
    };
    document.getElementById('tfb-vis-public').addEventListener('click', () => setTfbVis('public'));
    document.getElementById('tfb-vis-private').addEventListener('click', () => setTfbVis('private'));

    const sendTeacherFb = (textVal, audioB64) => {
      const sel = tfbSel.value || 'class:전체';
      const [tType, ...rest] = sel.split(':');
      const tName = rest.join(':');
      setMobMsg('tfb-msg', '전송 중...', false);
      apiPost('teacher_feedback', {
        className: cls, targetType: tType, targetName: tName,
        type: tfbVis === 'private' ? 'memo' : 'praise', visibility: tfbVis,
        text: textVal, audioBase64: audioB64 || '', audioMime: 'audio/webm',
        sttProvider: state.sttProvider || 'none', sttApiKey: state.sttApiKey || ''
      }).then(() => {
        setMobMsg('tfb-msg', `✅ ${tName} (${tfbVis === 'private' ? '🔒비공개 시트전용' : '📢공개'}) 전송 완료!`, false);
        document.getElementById('tfb-text').value = ''; tfbB64 = '';
      }).catch(e => { setMobMsg('tfb-msg', '전송 실패: ' + e.message, true); });
    };

    const qChips = document.getElementById('tfb-quick-chips');
    ['발표 우수 👍', '모둠 협동 우수 👏', '질문 좋음 💡', '집중 독려 ⚠️', '과제 성실 ✅'].forEach(c => {
      const b = document.createElement('button');
      b.className = 'tool-btn';
      b.style.height = '32px';
      b.textContent = c;
      b.addEventListener('click', () => sendTeacherFb(c, ''));
      qChips.appendChild(b);
    });

    document.getElementById('btn-tfb-mic').addEventListener('click', async () => {
      try {
        const st = await navigator.mediaDevices.getUserMedia({ audio: true });
        tfbChunks = []; tfbB64 = '';
        tfbRec = new MediaRecorder(st);
        tfbRec.ondataavailable = ev => { if (ev.data.size) tfbChunks.push(ev.data); };
        tfbRec.onstop = () => {
          const blob = new Blob(tfbChunks, { type: tfbRec.mimeType || 'audio/webm' });
          const fr = new FileReader();
          fr.onloadend = async () => { tfbB64 = String(fr.result || '').split(',')[1] || ''; };
          fr.readAsDataURL(blob);
          st.getTracks().forEach(t => t.stop());
          if (tfbStt) { try { tfbStt.stop(); } catch (_) {} tfbStt = null; }
          setMobMsg('tfb-msg', '녹음 완료! 내용 확인 후 [즉시 시트 전송]을 누르세요.', false);
        };
        tfbRec.start();
        tfbStt = startBrowserSTT(txt => { document.getElementById('tfb-text').value = txt; });
        setMobMsg('tfb-msg', '🔴 말하기 녹음 중...', false);
      } catch (_) { setMobMsg('tfb-msg', '마이크 권한이 필요합니다.', true); }
    });
    document.getElementById('btn-tfb-mic-stop').addEventListener('click', () => {
      if (tfbRec && tfbRec.state === 'recording') tfbRec.stop();
    });
    document.getElementById('btn-tfb-send').addEventListener('click', () => {
      const txt = document.getElementById('tfb-text').value.trim();
      if (!txt && !tfbB64) { setMobMsg('tfb-msg', '내용을 입력하거나 녹음해 주세요.', true); return; }
      sendTeacherFb(txt, tfbB64);
    });


    // === [5묶음] 학생 모바일: 교사 개설 시에만 표시 + 활동지 다운로드 + 소통·질문 ===
    const scommPresets = ['고마워! 💖', '잘했어! 👏', '응원해! 💪', '최고야! ⭐', '사랑해! ❤️', '같이 해서 좋았어 😊'];
    const scommPresetRow = document.getElementById('scomm-preset-row');
    if (scommPresetRow) {
      scommPresetRow.innerHTML = '';
      scommPresets.forEach(txt => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'stu-preset-chip';
        b.textContent = txt;
        b.addEventListener('click', () => {
          const inp = document.getElementById('scomm-msg-input');
          if (inp) inp.value = txt;
          scommPresetRow.querySelectorAll('.stu-preset-chip').forEach(x => x.classList.toggle('active', x === b));
        });
        scommPresetRow.appendChild(b);
      });
    }

    const scommToSel = document.getElementById('scomm-to-select');
    const fillStudentCommRoster = (arr) => {
      if (!scommToSel) return;
      scommToSel.innerHTML = '<option value="우리 반 전체">🌟 우리 반 전체</option>' +
        (arr || []).map(s => `<option value="${escHtml(s)}">${escHtml(s)}</option>`).join('');
    };
    fillStudentCommRoster(state.rosters[cls] || DEFAULT_ROSTERS['1-1']);
    apiGet('get_rosters', {}).then(r => {
      const ros = (r && r.rosters) || {};
      const matchedKey = Object.keys(ros).find(k => normalizeRosterClassName(k) === normalizeRosterClassName(cls));
      const list = matchedKey ? ros[matchedKey] : null;
      if (Array.isArray(list) && list.length) {
        fillStudentCommRoster(list.map(s => `${s.id || ''} ${s.name || ''}`.trim()));
      }
    }).catch(() => {});

    const btnScommSend = document.getElementById('btn-scomm-send');
    if (btnScommSend) {
      btnScommSend.addEventListener('click', () => {
        const toName = (scommToSel && scommToSel.value) || '우리 반 전체';
        const isAnon = !!(document.getElementById('scomm-anon-chk') && document.getElementById('scomm-anon-chk').checked);
        const fromName = isAnon ? '익명' : ((document.getElementById('scomm-from-input').value || '').trim() || '친구');
        const txt = (document.getElementById('scomm-msg-input').value || '').trim();
        if (!txt) { setMobMsg('scomm-msg', '응원 메시지를 선택하거나 입력해 주세요.', true); return; }
        setMobMsg('scomm-msg', '전송 중...', false);
        apiPost('student_comm_send', {
          className: cls,
          fromName,
          toName,
          anonymous: isAnon,
          text: txt
        }).then(() => {
          document.getElementById('scomm-msg-input').value = '';
          setMobMsg('scomm-msg', `✅ ${toName}에게 응원을 보냈어요!`, false);
        }).catch(e => setMobMsg('scomm-msg', '전송 실패: ' + e.message, true));
      });
    }

    const btnSqSend = document.getElementById('btn-sq-send');
    if (btnSqSend) {
      btnSqSend.addEventListener('click', () => {
        const fromName = (document.getElementById('sq-name-input').value || '').trim() || '익명 학생';
        const qText = (document.getElementById('sq-text-input').value || '').trim();
        if (!qText) { setMobMsg('sq-msg', '선생님께 보낼 질문을 입력해 주세요.', true); return; }
        setMobMsg('sq-msg', '질문 전송 중...', false);
        apiPost('student_question_send', {
          className: cls,
          fromName,
          question: qText
        }).then(() => {
          document.getElementById('sq-text-input').value = '';
          setMobMsg('sq-msg', '✅ 선생님께 질문이 전달되었습니다!', false);
        }).catch(e => setMobMsg('sq-msg', '질문 전송 실패: ' + e.message, true));
      });
    }

    let currentSharedWorksheet = null;
    function renderStudentWorksheet(wsInfo) {
      currentSharedWorksheet = wsInfo || null;
      const infoEl = document.getElementById('sws-info');
      const prevEl = document.getElementById('sws-preview-wrap');
      const dlBtn = document.getElementById('btn-sws-download');
      const drvLink = document.getElementById('link-sws-drive');
      if (!infoEl || !dlBtn) return;
      if (!wsInfo || !wsInfo.fileId) {
        infoEl.textContent = '아직 공유된 활동지가 없습니다.';
        if (prevEl) prevEl.innerHTML = '';
        dlBtn.style.display = 'none';
        if (drvLink) drvLink.style.display = 'none';
        return;
      }
      infoEl.innerHTML = `<b>${escHtml(wsInfo.fileName || '활동지')}</b><br/><span style="font-size:11.5px;color:#64748b;">배포 시각: ${escHtml(wsInfo.updatedAt || '')}</span>`;
      dlBtn.style.display = 'block';
      if (drvLink && wsInfo.downloadUrl) {
        drvLink.href = /^https:\/\/drive\.google\.com\//.test(wsInfo.downloadUrl) ? wsInfo.downloadUrl : '#';
        drvLink.style.display = 'flex';
      } else if (drvLink) {
        drvLink.style.display = 'none';
      }
    }

    const btnSwsDownload = document.getElementById('btn-sws-download');
    if (btnSwsDownload) {
      btnSwsDownload.addEventListener('click', () => {
        if (!currentSharedWorksheet || !currentSharedWorksheet.fileId) return;
        setMobMsg('sws-msg', '⏳ 활동지 파일을 준비하는 중...', false);
        apiGet('snapshot_img', { fileId: currentSharedWorksheet.fileId }).then(rr => {
          if (rr && rr.dataUrl) {
            const a = document.createElement('a');
            a.href = rr.dataUrl;
            a.download = currentSharedWorksheet.fileName || 'classboard_worksheet';
            document.body.appendChild(a);
            a.click();
            setTimeout(() => { if (a.parentNode) a.parentNode.removeChild(a); }, 300);
            setMobMsg('sws-msg', '✅ 활동지 다운로드가 시작되었습니다. (사파리 등에서는 아래 [새 창에서 열기]를 이용하세요)', false);
          } else if (currentSharedWorksheet.downloadUrl) {
            window.open(currentSharedWorksheet.downloadUrl, '_blank', 'noopener');
            setMobMsg('sws-msg', '🔗 새 창에서 활동지를 열었습니다.', false);
          } else {
            setMobMsg('sws-msg', '활동지 파일을 불러오지 못했습니다.', true);
          }
        }).catch(e => {
          if (currentSharedWorksheet && currentSharedWorksheet.downloadUrl) {
            window.open(currentSharedWorksheet.downloadUrl, '_blank', 'noopener');
            setMobMsg('sws-msg', '🔗 새 창에서 활동지를 열었습니다.', false);
          } else {
            setMobMsg('sws-msg', '다운로드 실패: ' + e.message, true);
          }
        });
      });
    }

    let currentStuTab = mode;
    function applyStudentGateUI(gate) {
      if (isTeacherMode || isDirectUtilityMode) return;
      const openMap = {
        student: !!(gate && gate.submit),
        poll: !!(gate && gate.poll) || !!GAS_PARAMS.pollId,
        voice: !!(gate && gate.voice),
        comm: !!(gate && gate.comm),
        worksheet: !!(gate && gate.worksheet && gate.worksheet.fileId)
      };
      if (gate && gate.pollId && !document.getElementById('stu-poll-id').value.trim()) {
        document.getElementById('stu-poll-id').value = gate.pollId;
      }
      renderStudentWorksheet(gate && gate.worksheet);

      const allowed = ['student', 'poll', 'voice', 'comm', 'worksheet'].filter(k => openMap[k]);
      document.querySelectorAll('#stu-tabs button').forEach(b => {
        const k = b.dataset.smode;
        b.style.display = allowed.includes(k) ? '' : 'none';
      });
      const tabsWrap = document.getElementById('stu-tabs');
      if (tabsWrap) tabsWrap.style.display = allowed.length ? 'flex' : 'none';

      if (!allowed.length) {
        currentStuTab = 'wait';
        switchTab('wait');
        return;
      }
      if (!allowed.includes(currentStuTab)) {
        currentStuTab = allowed[0];
        switchTab(currentStuTab);
        if (currentStuTab === 'poll' && document.getElementById('stu-poll-id').value.trim()) {
          loadStuPoll();
        }
      }
    }

    function pollStudentGate(manual) {
      if (isTeacherMode || isDirectUtilityMode) return;
      apiGet('student_gate_get', { className: cls }).then(r => {
        applyStudentGateUI((r && r.gate) || {});
        if (manual) {
          const wd = document.getElementById('stu-wait-desc');
          if (wd && currentStuTab === 'wait') {
            wd.textContent = '아직 열린 활동이 없습니다. 선생님이 활동을 열면 자동으로 표시됩니다.';
          }
        }
      }).catch(() => {
        if (!GAS_PARAMS.pollId && currentStuTab !== 'wait') {
          applyStudentGateUI({});
        }
      });
    }

    if (!isTeacherMode && !isDirectUtilityMode) {
      document.querySelectorAll('#stu-tabs button').forEach(b => {
        b.addEventListener('click', () => { currentStuTab = b.dataset.smode; });
      });
      const btnGateRefresh = document.getElementById('btn-stu-gate-refresh');
      if (btnGateRefresh) btnGateRefresh.addEventListener('click', () => pollStudentGate(true));
      applyStudentGateUI({});
      pollStudentGate(false);
      const stuGateJitterBase = 9000 + Math.floor(Math.random() * 3000);
      function scheduleNextStudentGatePoll() {
        const delay = stuGateJitterBase + Math.floor(Math.random() * 1000);
        setTimeout(() => {
          if (document.visibilityState === 'visible') pollStudentGate(false);
          scheduleNextStudentGatePoll();
        }, delay);
      }
      scheduleNextStudentGatePoll();
    }

    // === 교사 폰 원격 제어 클라이언트 (1단계: 1회 저장 · 자동 재연결 · 오류 구분 · ack 완료 표시) ===
    const CLIENT_PAIR_KEY = REMOTE_CLIENT_STORAGE_KEY;
    // 학생 기기에는 연결 정보 저장·해석 절대 금지 (해시에 붙어 와도 즉시 제거)
    if (!isTeacherMode) {
      pendingRemotePairFromHash = null;
      try {
        if (window.location.hash && /(?:rpair|tauth)=/i.test(window.location.hash) && window.history && window.history.replaceState) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      } catch (_) {}
      return;
    }

    function getOrCreateClientDeviceId() {
      const DEV_KEY = 'cb_v4_remote_dev_id';
      try {
        const ex = localStorage.getItem(DEV_KEY);
        if (ex && ex.startsWith('dev_')) return ex;
        const fresh = 'dev_' + generateSecureHex(8).slice(0, 16);
        localStorage.setItem(DEV_KEY, fresh);
        return fresh;
      } catch (_) { return 'dev_' + Date.now().toString(36); }
    }
    const clientDeviceId = getOrCreateClientDeviceId();
    function loadClientPair() {
      try {
        const raw = localStorage.getItem(CLIENT_PAIR_KEY);
        if (!raw) return null;
        const p = JSON.parse(raw);
        if (p && typeof p.id === 'string' && typeof p.key === 'string' && p.id && p.key.length >= 32) {
          if (!p.deviceId) p.deviceId = clientDeviceId;
          return p;
        }
      } catch (_) {}
      return null;
    }
    function saveClientPair(cfg) {
      try { localStorage.setItem(CLIENT_PAIR_KEY, JSON.stringify({ id: cfg.id, key: cfg.key, name: cfg.name || '교실 칠판 1', deviceId: cfg.deviceId || clientDeviceId })); } catch (_) {}
    }
    function clearClientPair() {
      try { localStorage.removeItem(CLIENT_PAIR_KEY); } catch (_) {}
    }

    // 해시(#rpair=...)에서 1회 연결 정보 추출 후 저장 및 주소창에서 즉시 제거
    let clientPair = loadClientPair();
    try {
      let incomingPair = pendingRemotePairFromHash;
      pendingRemotePairFromHash = null;
      if (!incomingPair) {
        const hm = String(window.location.hash || '').match(/rpair=([^&]+)/);
        if (hm && hm[1]) incomingPair = decodeRemotePairHash(decodeURIComponent(hm[1]));
      }
      if (incomingPair) {
        incomingPair.deviceId = clientDeviceId;
        clientPair = incomingPair;
        saveClientPair(incomingPair);
      }
      if (window.location.hash && /(?:rpair|tauth)=/i.test(window.location.hash) && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch (_) {}

    const remStatusBar = document.getElementById('rem-status-bar');
    const remStatusText = document.getElementById('rem-status-text');
    const remReconnectBtn = document.getElementById('btn-rem-reconnect');
    const remErrBox = document.getElementById('rem-err-box');
    const remPairBox = document.getElementById('rem-pair-box');
    const remControls = document.getElementById('rem-controls');
    const remAckLine = document.getElementById('rem-ack-line');
    const remBoardNameEl = document.getElementById('rem-board-name');
    const remTimerBig = document.getElementById('rem-timer-big');
    const remTimerToggleBtn = document.getElementById('btn-rem-timer-toggle');

    let remPeer = null;
    let remConn = null;
    let remState = null;
    let remConnected = false;
    let remConnecting = false;
    let remAuthFailed = false;
    let remConnectTimer = null;
    let remLastSendSig = '';
    let remLastSendAt = 0;
    const remPendingAcks = new Map();

    function fmtSec(sec) {
      const v = Math.max(0, Math.floor(Number(sec) || 0));
      const m = Math.floor(v / 60);
      const ss = String(v % 60).padStart(2, '0');
      return `${m}분 ${ss}초`;
    }
    function setRemControlsEnabled(enabled) {
      if (!remControls) return;
      remControls.querySelectorAll('[data-rem-cmd]').forEach(b => { b.disabled = !enabled; });
      const rvBtn = document.getElementById('btn-rem-voice-rec'); if (rvBtn) rvBtn.disabled = !enabled;
    }
    function showRemError(msg) {
      if (!remErrBox) return;
      if (msg) {
        remErrBox.textContent = msg;
        remErrBox.classList.add('open');
      } else {
        remErrBox.textContent = '';
        remErrBox.classList.remove('open');
      }
    }
    function renderRemStatus(kind, shortText, showRetry) {
      if (remStatusBar) remStatusBar.className = 'rem-status-bar ' + kind;
      if (remStatusText) remStatusText.textContent = shortText;
      if (remReconnectBtn) remReconnectBtn.style.display = showRetry ? 'inline-flex' : 'none';
      setRemControlsEnabled(remConnected);
      if (remBoardNameEl) {
        remBoardNameEl.textContent = clientPair
          ? `🔗 저장된 칠판: ${clientPair.name || '교실 칠판 1'}`
          : '연결된 칠판 없음';
      }
      if (remPairBox) remPairBox.style.display = (!clientPair || remAuthFailed) ? 'flex' : 'none';
    }
    function applyRemBoardState(st) {
      if (!st || typeof st !== 'object') return;
      remState = st;
      const tVal = st.timerMode === 'stopwatch' ? st.swSec : st.timerSec;
      const tStr = fmtSec(tVal);
      if (st.className) {
        const badge = document.getElementById('stu-class-badge');
        if (badge) badge.textContent = st.className + '반';
      }
      if (remTimerBig) remTimerBig.textContent = `⏱ ${tStr}${st.timerRunning ? ' (진행 중)' : ''}`;
      if (remTimerToggleBtn) remTimerToggleBtn.textContent = st.timerRunning ? '⏸ 일시정지' : '▶ 시작';
      const prefix = st.locked ? '🔒 잠김' : '🟢 연결됨';
      const line = `${prefix} · ${st.className || '-'}반 · 화면 ${(st.sceneIdx || 0) + 1}/${st.sceneCount || 1} · 판서 ${(st.pageIdx || 0) + 1}/${st.pageCount || 1} · ⏱ ${tStr}`;
      renderRemStatus(st.locked ? 'wait' : 'ok', line, false);
    }

    function cleanupRemPeer() {
      clearTimeout(remConnectTimer);
      remPendingAcks.forEach(t => clearTimeout(t));
      remPendingAcks.clear();
      remConnected = false;
      remConnecting = false;
      if (remConn) { try { remConn.close(); } catch (_) {} remConn = null; }
      if (remPeer) { try { remPeer.destroy(); } catch (_) {} remPeer = null; }
    }

    function connectRemoteClient(manual) {
      if (!clientPair) {
        cleanupRemPeer();
        showRemError('');
        renderRemStatus('wait', '⚪ 칠판 미연결 — 아래에 1회 연결 코드를 입력하거나 칠판 설정 QR을 찍으세요.', false);
        return;
      }
      if (remConnecting) return;
      if (manual) remAuthFailed = false;
      cleanupRemPeer();
      showRemError('');
      remConnecting = true;
      renderRemStatus('wait', `⏳ ${clientPair.name || '칠판'} 연결 중...`, false);

      if (typeof window.Peer !== 'function') {
        let tries = 0;
        const waitPeer = () => {
          tries++;
          if (typeof window.Peer === 'function') { remConnecting = false; connectRemoteClient(manual); return; }
          if (tries >= 25) {
            remConnecting = false;
            renderRemStatus('err', '🔴 연결 실패', true);
            showRemError('네트워크 차단 의심: PeerJS 라이브러리를 불러오지 못했습니다. (학교 방화벽 또는 인터넷 상태 확인)');
            return;
          }
          setTimeout(waitPeer, 250);
        };
        setTimeout(waitPeer, 250);
        return;
      }

      let settled = false;
      const failConnect = (title, detail, isKeyErr) => {
        if (settled) return;
        settled = true;
        clearTimeout(remConnectTimer);
        if (isKeyErr) remAuthFailed = true;
        cleanupRemPeer();
        renderRemStatus('err', `🔴 ${title}`, true);
        showRemError(detail);
      };

      remConnectTimer = setTimeout(() => {
        if (!remConnected) {
          failConnect('상대가 응답 없음', '상대가 응답 없음: 8초 안에 칠판 응답이 오지 않았습니다. 교실 칠판이 열려 있는지와 학교 네트워크 차단 여부를 확인하세요.', false);
        }
      }, 8000);

      try {
        const peer = new window.Peer();
        remPeer = peer;

        peer.on('open', () => {
          if (remPeer !== peer) return;
          const conn = peer.connect(clientPair.id, { reliable: true });
          remConn = conn;

          conn.on('open', () => {
            if (remConn !== conn) return;
            try { conn.send({ type: 'auth', key: clientPair.key, deviceId: clientPair.deviceId || '' }); } catch (_) {}
          });

          conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'auth_ok') {
              settled = true;
              clearTimeout(remConnectTimer);
              remConnecting = false;
              remConnected = true;
              remAuthFailed = false;
              if (msg.boardName && clientPair) {
                clientPair.name = msg.boardName;
                saveClientPair(clientPair);
              }
              showRemError('');
              applyRemBoardState(msg.state || {});
              if (remAckLine) remAckLine.textContent = '';
              return;
            }
            if (msg.type === 'auth_err') {
              const reason = msg.reason || '';
              if (reason === 'invalid_key') {
                failConnect('키가 다름', '키가 다름: ' + (msg.message || '연결 키가 일치하지 않습니다. 칠판 [설정 → 리모컨]에서 다시 연결해 주세요.'), true);
              } else if (reason === 'already_connected') {
                failConnect('이미 다른 기기 연결됨', '이미 다른 기기 연결됨: ' + (msg.message || '칠판 상단에서 기존 연결을 끊은 뒤 다시 시도하세요.'), false);
              } else {
                failConnect('인증 실패', msg.message || '칠판 인증에 실패했습니다.', true);
              }
              return;
            }
            if (msg.type === 'kicked') {
              settled = true;
              remAuthFailed = false;
              cleanupRemPeer();
              renderRemStatus('err', '🔴 칠판에서 연결 끊음', true);
              showRemError(msg.message || '칠판에서 리모컨 연결을 끊었습니다.');
              return;
            }
            if (msg.type === 'state') {
              applyRemBoardState(msg.state);
              return;
            }

          if (msg.type === 'cam_ready' && msg.camPeerId) {
            const camIn = document.getElementById('scam-peer-id');
            if (camIn) camIn.value = msg.camPeerId;
            switchTab('cam');
            setMobMsg('scam-msg', '📡 칠판 화상기가 열렸습니다! [실시간 송출 시작]을 누르세요.', false);
            return;
          }

            if (msg.type === 'ack') {
              const reqId = String(msg.reqId || '');
              if (remPendingAcks.has(reqId)) {
                clearTimeout(remPendingAcks.get(reqId));
                remPendingAcks.delete(reqId);
              }
              if (msg.state) applyRemBoardState(msg.state);
            if (msg.camPeerId) {
              const camIn = document.getElementById('scam-peer-id');
              if (camIn) camIn.value = msg.camPeerId;
              switchTab('cam');
              setMobMsg('scam-msg', '📡 칠판 화상기가 열렸습니다! [실시간 송출 시작]을 누르세요.', false);
            }

              if (remAckLine) {
                if (msg.ok) remAckLine.textContent = `✓ ${msg.message || '완료'}`;
                else if (msg.locked) remAckLine.textContent = `🔒 ${msg.error || '칠판이 잠겨 있습니다.'}`;
                else if (!msg.duplicate) remAckLine.textContent = `⚠️ ${msg.error || msg.message || '실행되지 않았습니다.'}`;
              }
            }
          });

          conn.on('close', () => {
            if (remConn !== conn) return;
            remConnected = false;
            remConnecting = false;
            remConn = null;
            if (!settled) {
              failConnect('상대가 응답 없음', '상대가 응답 없음: 연결이 열리기 전에 닫혔습니다. 칠판이 대기 중인지 확인하세요.', false);
            } else if (!remAuthFailed) {
              renderRemStatus('err', '🔴 칠판과 연결 끊김', true);
            }
          });

          conn.on('error', (err) => {
            if (remConn !== conn) return;
            failConnect('네트워크 차단 의심', `네트워크 차단 의심 (${(err && err.type) || 'conn'}): 교실 네트워크에서 WebRTC 데이터 연결이 차단되었을 수 있습니다.`, false);
          });
        });

        peer.on('error', (err) => {
          if (remPeer !== peer) return;
          const et = (err && err.type) || '';
          if (et === 'peer-unavailable') {
            failConnect('칠판이 대기 중이 아님', '칠판이 대기 중이 아님: 교실 컴퓨터에서 ClassBoard가 열려 있지 않거나 연결이 초기화되었습니다.', false);
          } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'webrtc'].includes(et)) {
            failConnect('네트워크 차단 의심', `네트워크 차단 의심 (${et}): 학교 방화벽이나 Wi-Fi에서 PeerJS 연결을 막고 있을 수 있습니다.`, false);
          } else {
            failConnect('연결 실패', `연결 오류 (${et || '알 수 없음'}) — [재연결]을 눌러 다시 시도하세요.`, false);
          }
        });
      } catch (e) {
        failConnect('네트워크 차단 의심', '연결 시작 실패: ' + ((e && e.message) || e), false);
      }
    }

    function sendRemCommand(cmd, sec) {
      if (!remConnected || !remConn || !remConn.open) {
        showRemError('칠판과 연결되어 있지 않습니다. [재연결]을 눌러 주세요.');
        return;
      }
      const now = Date.now();
      const sig = cmd + ':' + (sec || '');
      if (sig === remLastSendSig && (now - remLastSendAt) < 500) return;
      remLastSendSig = sig;
      remLastSendAt = now;

      if (navigator.vibrate) { try { navigator.vibrate(25); } catch (_) {} }
      const reqId = 'r_' + now + '_' + Math.random().toString(36).slice(2, 6);
      if (remAckLine) remAckLine.textContent = '⏳ 칠판에 전달 중...';
      const t = setTimeout(() => {
        if (remPendingAcks.has(reqId)) {
          remPendingAcks.delete(reqId);
          if (remAckLine) remAckLine.textContent = '⚠️ 상대가 응답 없음 — 연결을 확인하세요.';
          renderRemStatus('err', '🔴 상대가 응답 없음', true);
          showRemError('상대가 응답 없음: 명령 실행 응답이 4초 안에 오지 않았습니다. [재연결]을 눌러 보세요.');
        }
      }, 4000);
      remPendingAcks.set(reqId, t);

      try {
        remConn.send({ type: 'cmd', reqId, cmd, sec: sec ? Number(sec) : 0 });
      } catch (_) {
        clearTimeout(t);
        remPendingAcks.delete(reqId);
        renderRemStatus('err', '🔴 전송 실패', true);
        showRemError('연결이 끊겨 명령을 보내지 못했습니다. [재연결]을 눌러 주세요.');
      }
    }


    // [3묶음] 리모컨 판서 캔버스 + 음성 녹음·전송 + 화상기 자동 연결
    const remCanvas = document.getElementById('rem-draw-canvas');
    const remVoiceRecBtn = document.getElementById('btn-rem-voice-rec');
    const remVoiceStatus = document.getElementById('rem-voice-status');
    let remDrawTool = 'pen', remDrawColor = '#ffffff', remDrawWidth = 4;
    let remDrawing = false, remStrokePts = [], remLastLiveSent = 0;

    function syncRemCanvasSize() {
      if (!remCanvas) return;
      const rect = remCanvas.getBoundingClientRect();
      const nw = Math.max(240, Math.round(rect.width || 320));
      const nh = Math.max(150, Math.round(rect.height || 200));
      if (remCanvas.width !== nw || remCanvas.height !== nh) {
        remCanvas.width = nw;
        remCanvas.height = nh;
      }
    }
    function paintRemLocal(ctx, pts, dTool, dColor, dWidth) {
      if (!ctx || !pts.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (dTool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 20;
      } else if (dTool === 'highlighter') {
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = dColor;
        ctx.lineWidth = dWidth * 2.5;
      } else {
        ctx.strokeStyle = dColor;
        ctx.lineWidth = dWidth;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0].x * remCanvas.width, pts[0].y * remCanvas.height);
      if (pts.length === 1) {
        ctx.lineTo(pts[0].x * remCanvas.width + 0.2, pts[0].y * remCanvas.height + 0.2);
      } else {
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x * remCanvas.width, pts[i].y * remCanvas.height);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
    function sendRemBoardPacket(cmd, payload) {
      if (!remConnected || !remConn || !remConn.open) return;
      try {
        remConn.send({
          type: 'cmd',
          reqId: 'rb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          cmd,
          payload
        });
      } catch (_) {}
    }

    document.querySelectorAll('[data-rem-dtool]').forEach(btn => {
      btn.addEventListener('click', () => {
        remDrawTool = btn.dataset.remDtool || 'pen';
        document.querySelectorAll('[data-rem-dtool]').forEach(b => b.classList.toggle('active', b === btn));
      });
    });
    document.querySelectorAll('[data-rem-dwidth]').forEach(btn => {
      btn.addEventListener('click', () => {
        remDrawWidth = Number(btn.dataset.remDwidth) || 4;
        document.querySelectorAll('[data-rem-dwidth]').forEach(b => b.classList.toggle('active', b === btn));
      });
    });
    document.querySelectorAll('.rem-color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        remDrawColor = dot.dataset.remColor || '#ffffff';
        document.querySelectorAll('.rem-color-dot').forEach(d => d.classList.toggle('active', d === dot));
        if (remDrawTool === 'eraser') {
          remDrawTool = 'pen';
          document.querySelectorAll('[data-rem-dtool]').forEach(b => b.classList.toggle('active', b.dataset.remDtool === 'pen'));
        }
      });
    });
    const btnRemBoardClear = document.getElementById('btn-rem-board-clear');
    if (btnRemBoardClear) {
      btnRemBoardClear.addEventListener('click', () => {
        if (remCanvas) {
          const ctx = remCanvas.getContext('2d');
          ctx.clearRect(0, 0, remCanvas.width, remCanvas.height);
        }
        sendRemCommand('board_clear', 0);
      });
    }
    const btnRemBoardUndo = document.getElementById('btn-rem-board-undo');
    if (btnRemBoardUndo) {
      btnRemBoardUndo.addEventListener('click', () => {
        sendRemCommand('board_undo', 0);
      });
    }

    if (remCanvas) {
      syncRemCanvasSize();
      window.addEventListener('resize', syncRemCanvasSize);
      const getNormPt = (ev) => {
        const r = remCanvas.getBoundingClientRect();
        return {
          x: Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width))),
          y: Math.max(0, Math.min(1, (ev.clientY - r.top) / Math.max(1, r.height)))
        };
      };
      remCanvas.addEventListener('pointerdown', (e) => {
        if (!remConnected || !remConn || !remConn.open) {
          showRemError('칠판에 연결된 뒤 리모컨 판서를 사용할 수 있습니다.');
          return;
        }
        e.preventDefault();
        syncRemCanvasSize();
        remDrawing = true;
        const pt = getNormPt(e);
        remStrokePts = [pt];
        try { remCanvas.setPointerCapture(e.pointerId); } catch (_) {}
        paintRemLocal(remCanvas.getContext('2d'), [pt], remDrawTool, remDrawColor, remDrawWidth);
        remLastLiveSent = Date.now();
        sendRemBoardPacket('board_stroke_live', { tool: remDrawTool, color: remDrawColor, width: remDrawWidth, points: remStrokePts });
      });
      remCanvas.addEventListener('pointermove', (e) => {
        if (!remDrawing) return;
        e.preventDefault();
        const pt = getNormPt(e);
        const prev = remStrokePts[remStrokePts.length - 1];
        if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.003) return;
        remStrokePts.push(pt);
        paintRemLocal(remCanvas.getContext('2d'), [prev || pt, pt], remDrawTool, remDrawColor, remDrawWidth);
        const now = Date.now();
        if (now - remLastLiveSent >= 45) {
          remLastLiveSent = now;
          sendRemBoardPacket('board_stroke_live', { tool: remDrawTool, color: remDrawColor, width: remDrawWidth, points: remStrokePts });
        }
      });
      const finishRemDraw = () => {
        if (!remDrawing) return;
        remDrawing = false;
        if (remStrokePts.length) {
          sendRemBoardPacket('board_stroke_commit', { tool: remDrawTool, color: remDrawColor, width: remDrawWidth, points: remStrokePts });
          if (remAckLine) remAckLine.textContent = '✓ 칠판 판서에 반영됨';
        }
        remStrokePts = [];
      };
      remCanvas.addEventListener('pointerup', finishRemDraw);
      remCanvas.addEventListener('pointercancel', finishRemDraw);
    }

    // 리모컨에서 바로 음성 녹음 후 칠판 음성 위젯으로 전송
    let remVoiceRec = null, remVoiceChunks = [];
    if (remVoiceRecBtn) {
      remVoiceRecBtn.addEventListener('click', async () => {
        if (!remConnected || !remConn || !remConn.open) {
          showRemError('칠판과 연결되어 있지 않습니다. [재연결]을 눌러 주세요.');
          return;
        }
        if (remVoiceRec && remVoiceRec.state === 'recording') {
          remVoiceRec.stop();
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          remVoiceChunks = [];
          remVoiceRec = new MediaRecorder(stream);
          remVoiceRec.ondataavailable = (ev) => { if (ev.data.size) remVoiceChunks.push(ev.data); };
          remVoiceRec.onstop = () => {
            remVoiceRecBtn.textContent = '🎙️ 음성 녹음·전송';
            remVoiceRecBtn.classList.remove('danger');
            remVoiceRecBtn.classList.add('warn');
            const mime = remVoiceRec.mimeType || 'audio/webm';
            const blob = new Blob(remVoiceChunks, { type: mime });
            stream.getTracks().forEach(t => t.stop());
            if (remVoiceStatus) remVoiceStatus.textContent = '📤 칠판 음성 위젯으로 전송 중...';
            const fr = new FileReader();
            fr.onloadend = () => {
              const b64 = String(fr.result || '').split(',')[1] || '';
              if (!b64) {
                if (remVoiceStatus) remVoiceStatus.textContent = '⚠️ 녹음 데이터가 비어 있습니다.';
                return;
              }
              sendRemBoardPacket('remote_voice_send', { audioBase64: b64, audioMime: mime, text: '' });
              if (remVoiceStatus) remVoiceStatus.textContent = '✅ 칠판 음성 위젯에 전송 완료!';
              if (remAckLine) remAckLine.textContent = '✓ 칠판 음성 위젯 자동 열림 · 전송됨';
            };
            fr.readAsDataURL(blob);
          };
          remVoiceRec.start();
          remVoiceRecBtn.textContent = '■ 중지 후 칠판 전송';
          remVoiceRecBtn.classList.remove('warn');
          remVoiceRecBtn.classList.add('danger');
          if (remVoiceStatus) remVoiceStatus.textContent = '🔴 녹음 중... 다 말하면 버튼을 다시 누르세요.';
        } catch (_) {
          if (remVoiceStatus) remVoiceStatus.textContent = '⚠️ 마이크 권한을 허용해 주세요.';
        }
      });
    }
    window.__cbNotifyRemoteOpenVoice = () => {
      if (remConnected && remConn && remConn.open) {
        sendRemBoardPacket('open_voice', {});
      }
    };

    if (remControls) {
      remControls.querySelectorAll('[data-rem-cmd]').forEach(btn => {
        btn.addEventListener('click', () => {
          sendRemCommand(btn.dataset.remCmd, btn.dataset.remSec ? Number(btn.dataset.remSec) : 0);
        });
      });
    }
    if (remReconnectBtn) remReconnectBtn.addEventListener('click', () => connectRemoteClient(true));
    const btnRemCodeSave = document.getElementById('btn-rem-code-save');
    if (btnRemCodeSave) {
      btnRemCodeSave.addEventListener('click', () => {
        const inp = document.getElementById('rem-code-input');
        const parsed = decodeRemotePairHash(inp ? inp.value : '');
        if (!parsed) {
          showRemError('올바른 연결 코드가 아닙니다. 칠판 [설정 → 리모컨 → 코드 복사] 값을 그대로 붙여넣어 주세요.');
          return;
        }
        clientPair = parsed;
        saveClientPair(parsed);
        remAuthFailed = false;
        if (inp) inp.value = '';
        connectRemoteClient(true);
      });
    }
    const btnRemUnpair = document.getElementById('btn-rem-unpair');
    if (btnRemUnpair) {
      btnRemUnpair.addEventListener('click', () => {
        cleanupRemPeer();
        clearClientPair();
        clientPair = null;
        remAuthFailed = false;
        showRemError('');
        if (remAckLine) remAckLine.textContent = '연결 정보가 삭제되었습니다.';
        renderRemStatus('wait', '⚪ 칠판 미연결 — 새 연결 코드를 입력하거나 칠판 설정 QR을 찍으세요.', false);
      });
    }

    // 화면 꺼짐·앱 전환 뒤 복귀 시 자동 재연결
    const tryAutoReconnect = () => {
      if (!clientPair || remConnected || remConnecting || remAuthFailed) return;
      connectRemoteClient(false);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tryAutoReconnect();
    });
    window.addEventListener('focus', tryAutoReconnect);
    window.addEventListener('online', tryAutoReconnect);
    window.addEventListener('pagehide', cleanupRemPeer);

    // 초기 진입 시 저장된 연결 정보로 자동 연결
    connectRemoteClient(false);
  }
  // === 부팅 및 이벤트 연결 ===
  restoreLocal();
  loadAppInfo();
  const checkModeAndStart = () => {
    const mode = String(GAS_PARAMS.mode || '').toLowerCase();
    if (['student', 'poll', 'voice', 'cam', 'media', 'teacher', 'remote'].includes(mode)) {
      initStudentMode(mode);
    }
  };
  if (window.google && google.script && google.script.url && google.script.url.getLocation) {
    google.script.url.getLocation(loc => {
      if (loc && loc.parameter) Object.assign(GAS_PARAMS, loc.parameter);
      checkModeAndStart();
    });
  } else {
    checkModeAndStart();
  }
  const clsSel = document.getElementById('class-select');
  function rebuildClassSelect() {
    clsSel.innerHTML = '';
    Object.keys(state.rosters).forEach(k => {
      const o = document.createElement('option');
      o.value = k;
      o.textContent = k + '반';
      if (k === state.selectedClass) o.selected = true;
      clsSel.appendChild(o);
    });
  }
  rebuildClassSelect();
  state.selectedPeriod = detectPeriod();
  document.getElementById('period-select').value = state.selectedPeriod;
  document.getElementById('today-progress-input').value = state.todayProgress || '';
  // === 다중 안내 위젯 (양식 4종 + 내 양식 저장/삭제 + 글자 크기 + 중요 문장 강조) ===
  const NOTICE_PRESET_TPLS = {
    goal:  { label: '🎯 학습목표', html: '<b>🎯 오늘의 학습목표</b><br>• 핵심 개념을 이해하고 설명할 수 있다.<br>• 모둠 활동에 적극적으로 참여한다.' },
    order: { label: '📋 활동 순서', html: '<b>📋 활동 순서</b><br>1. 활동지 핵심 내용 정리 (10분)<br>2. 모둠 토의 및 의견 나누기 (15분)<br>3. 결과 공유 및 피드백 (10분)' },
    prep:  { label: '🎒 준비물', html: '<b>🎒 오늘의 준비물</b><br>• 교과서, 활동지, 필기도구<br>• 태블릿(또는 스마트폰)' },
    hw:    { label: '🏠 과제', html: '<b>🏠 과제 안내</b><br>• 제출 기한: 다음 수업 전까지<br>• 내용: 오늘 배운 내용 한 줄 정리 및 활동지 완성' }
  };
  function syncPrimaryNoticeText() {
    const first = (state.noticeItems || [])[0];
    if (!first) { state.noticeText = ''; return; }
    const tmp = document.createElement('div');
    tmp.innerHTML = first.html || '';
    state.noticeText = (tmp.innerText || tmp.textContent || '').trim();
  }
  function getAllNoticesPlainText() {
    return (state.noticeItems || []).map((it, idx) => {
      const cfg = state.widgets[it.id];
      if (cfg && !cfg.visible) return '';
      const tmp = document.createElement('div');
      tmp.innerHTML = it.html || '';
      const t = (tmp.innerText || tmp.textContent || '').trim();
      return t ? `[${it.title || ('안내 ' + (idx + 1))}]\n${t}` : '';
    }).filter(Boolean).join('\n\n');
  }
  function setPrimaryNoticePlainText(text) {
    state.noticeText = text || '';
    if (!Array.isArray(state.noticeItems) || !state.noticeItems.length) {
      state.noticeItems = [{ id: 'w-notice', title: '안내 1', html: '', fontSize: 16 }];
    }
    state.noticeItems[0].html = escHtml(state.noticeText).replace(/\n/g, '<br>');
    const ed = document.querySelector('#w-notice .notice-editor');
    if (ed) ed.innerHTML = state.noticeItems[0].html;
    if (typeof renderLiveTicker === 'function') renderLiveTicker();
  }
  function populateNoticeTemplateSelect(sel) {
    if (!sel) return;
    const prev = sel.value;
    let opts = '<option value="">✨ 양식 선택...</option>';
    Object.entries(NOTICE_PRESET_TPLS).forEach(([k, v]) => {
      opts += `<option value="preset:${k}">${escHtml(v.label)}</option>`;
    });
    if (Array.isArray(state.customNoticeTemplates) && state.customNoticeTemplates.length) {
      opts += '<option disabled>── 내 양식 ──</option>';
      state.customNoticeTemplates.forEach(ct => {
        opts += `<option value="custom:${escHtml(ct.id)}">⭐ ${escHtml(ct.name)}</option>`;
      });
    }
    sel.innerHTML = opts;
    if (prev && Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  }
  function refreshAllNoticeTemplateSelects() {
    document.querySelectorAll('.notice-tpl-select').forEach(populateNoticeTemplateSelect);
  }
  function toggleNoticeHighlight(editorEl) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) { showToast('강조할 문장을 드래그해 선택하세요.'); return; }
    const range = sel.getRangeAt(0);
    if (!editorEl.contains(range.commonAncestorContainer)) {
      showToast('강조할 문장을 드래그해 선택하세요.');
      return;
    }
    if (range.collapsed) { showToast('강조할 문장을 드래그해 선택하세요.'); return; }
    const ancEl = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
    const existMark = ancEl && ancEl.closest('mark.notice-hl');
    if (existMark && editorEl.contains(existMark)) {
      const parent = existMark.parentNode;
      while (existMark.firstChild) parent.insertBefore(existMark.firstChild, existMark);
      parent.removeChild(existMark);
    } else {
      const mark = document.createElement('mark');
      mark.className = 'notice-hl';
      try {
        range.surroundContents(mark);
      } catch (_) {
        const frag = range.extractContents();
        mark.appendChild(frag);
        range.insertNode(mark);
      }
    }
    sel.removeAllRanges();
    editorEl.dispatchEvent(new Event('input'));
  }
  function bindNoticeWidgetControls(win, item) {
    if (!win || !item || win.dataset.noticeBound === '1') return;
    win.dataset.noticeBound = '1';
    const noticeId = win.dataset.noticeId || win.id || item.id;
    const getLiveItem = () => (state.noticeItems || []).find(x => x.id === noticeId) || item;
    const ed = win.querySelector('.notice-editor');
    const tplSel = win.querySelector('.notice-tpl-select');
    const tplSave = win.querySelector('.notice-tpl-save');
    const tplDel = win.querySelector('.notice-tpl-del');
    const fontRange = win.querySelector('.notice-font-range');
    const fontVal = win.querySelector('.notice-font-val');
    const hlBtn = win.querySelector('.notice-hl-btn');
    const clearBtn = win.querySelector('.notice-clear-btn');
    const titleLbl = win.querySelector('.notice-title-lbl');
    if (titleLbl) titleLbl.textContent = '📋 ' + (item.title || '안내');
    populateNoticeTemplateSelect(tplSel);
    const fs = item.fontSize || 16;
    if (ed) {
      ed.innerHTML = item.html || '';
      ed.style.fontSize = fs + 'px';
      const onNoticeChange = () => {
        const cur = getLiveItem();
        if (cur) cur.html = ed.innerHTML;
        syncPrimaryNoticeText();
        persistLocal();
        if (typeof renderLiveTicker === 'function') renderLiveTicker();
      };
      ed.addEventListener('input', onNoticeChange);
      ed.addEventListener('keyup', onNoticeChange);
      ed.addEventListener('blur', onNoticeChange);
    }
    if (fontRange && fontVal) {
      fontRange.value = String(fs);
      fontVal.textContent = fs + 'px';
      fontRange.addEventListener('input', () => {
        const cur = getLiveItem();
        const nextFs = Number(fontRange.value) || 16;
        if (cur) cur.fontSize = nextFs;
        fontVal.textContent = nextFs + 'px';
        if (ed) ed.style.fontSize = nextFs + 'px';
        persistLocal();
      });
    }
    if (tplSel) {
      tplSel.addEventListener('change', () => {
        const v = tplSel.value;
        if (!v) return;
        let nextHtml = '';
        if (v.startsWith('preset:')) {
          const p = NOTICE_PRESET_TPLS[v.slice(7)];
          if (p) nextHtml = p.html;
        } else if (v.startsWith('custom:')) {
          const cid = v.slice(7);
          const ct = (state.customNoticeTemplates || []).find(x => x.id === cid);
          if (ct) nextHtml = ct.html;
        }
        if (nextHtml && ed) {
          ed.innerHTML = nextHtml;
          const cur = getLiveItem();
          if (cur) cur.html = nextHtml;
          syncPrimaryNoticeText();
          persistLocal();
          if (typeof renderLiveTicker === 'function') renderLiveTicker();
        }
      });
    }
    if (tplSave) {
      tplSave.addEventListener('click', () => {
        const curHtml = ed ? ed.innerHTML.trim() : '';
        if (!curHtml) { showToast('저장할 안내 내용을 먼저 입력해 주세요.'); return; }
        const name = prompt('내 양식 이름을 입력하세요 (예: 모둠토론 안내):', '');
        if (!name || !name.trim()) return;
        if (!Array.isArray(state.customNoticeTemplates)) state.customNoticeTemplates = [];
        const id = 'ct_' + Date.now();
        state.customNoticeTemplates.push({ id, name: name.trim(), html: curHtml });
        refreshAllNoticeTemplateSelects();
        if (tplSel) tplSel.value = 'custom:' + id;
        persistLocal();
        showToast('💾 내 양식으로 저장되었습니다.');
      });
    }
    if (tplDel) {
      tplDel.addEventListener('click', () => {
        const v = tplSel ? tplSel.value : '';
        if (!v || !v.startsWith('custom:')) { showToast('삭제할 내 양식을 드롭다운에서 먼저 선택해 주세요.'); return; }
        const cid = v.slice(7);
        const idx = (state.customNoticeTemplates || []).findIndex(x => x.id === cid);
        if (idx > -1) {
          const removed = state.customNoticeTemplates.splice(idx, 1)[0];
          refreshAllNoticeTemplateSelects();
          persistLocal();
          showToast(`🗑️ 내 양식 '${removed.name}' 삭제됨`);
        }
      });
    }
    if (hlBtn && ed) {
      hlBtn.addEventListener('mousedown', (e) => e.preventDefault());
      hlBtn.addEventListener('click', () => toggleNoticeHighlight(ed));
    }
    if (clearBtn && ed) {
      clearBtn.addEventListener('click', () => {
        ed.innerHTML = '';
        const cur = getLiveItem();
        if (cur) cur.html = '';
        syncPrimaryNoticeText();
        persistLocal();
        if (typeof renderLiveTicker === 'function') renderLiveTicker();
      });
    }
  }
  function createDynamicNoticeSection(item) {
    const sec = document.createElement('section');
    sec.id = item.id;
    sec.className = 'widget notice-widget';
    sec.dataset.wname = item.title || '수업 안내';
    sec.dataset.noticeId = item.id;
    sec.innerHTML = `
      <div class="w-float-bar">
        <div class="w-pill w-pill-drag"><span>⋮⋮</span><span class="notice-title-lbl">📋 ${escHtml(item.title || '안내')}</span></div>
        <div class="w-pill-group">
          <button class="w-pill w-pill-tools" title="도구 서랍">🎛️ 도구</button>
        <button class="w-act-pill w-menu-btn" title="위젯 메뉴 (순서·잠금·접기·투명도)">⋮</button>
          <button class="w-act-pill w-pin-btn" title="위치 고정">📌</button>
          <button class="w-act-pill w-min-btn" title="접기">–</button>
          <button class="w-act-pill w-max-btn">⛶</button>
          <button class="w-act-pill w-close-btn">×</button>
        </div>
      </div>
      <div class="w-drawer">
        <select class="tool-btn notice-tpl-select" title="양식 선택"></select>
        <button class="tool-btn notice-tpl-save" title="현재 내용을 내 양식으로 저장">💾 내양식</button>
        <button class="tool-btn notice-tpl-del" title="선택한 내 양식 삭제">🗑️양식삭제</button>
        <span class="w-opacity-wrap" title="글자 크기">글씨<input type="range" class="notice-font-range" min="12" max="36" value="${item.fontSize || 16}" /><span class="notice-font-val" style="min-width:26px;text-align:right;">${item.fontSize || 16}px</span></span>
        <button class="tool-btn warn-tool notice-hl-btn" title="선택한 문장 강조/해제">🖍️ 강조</button>
        <button class="tool-btn notice-clear-btn">🗑️ 비우기</button>
        <span class="w-opacity-wrap">투명도<input type="range" class="w-op-range" min="30" max="100" value="85" /></span>
      </div>
      <div class="widget-body">
        <div class="notice-editor" contenteditable="true" data-placeholder="수업 안내를 입력하세요..."></div>
      </div>
      <div class="resize-handle"></div>`;
    document.getElementById('workspace').appendChild(sec);
    bindSingleWidget(sec);
    bindNoticeWidgetControls(sec, item);
    return sec;
  }
  function syncNoticeWidgetsFromState() {
    if (!Array.isArray(state.noticeItems) || !state.noticeItems.length) {
      state.noticeItems = [{ id: 'w-notice', title: '안내 1', html: escHtml(state.noticeText || '').replace(/\n/g, '<br>'), fontSize: 16 }];
    }
    const validIds = new Set(state.noticeItems.map(it => it.id));
    document.querySelectorAll('.notice-widget').forEach(el => {
      if (el.id !== 'w-notice' && !validIds.has(el.id)) el.remove();
    });
    state.noticeItems.forEach((item, idx) => {
      let el = document.getElementById(item.id);
      if (!el) {
        el = createDynamicNoticeSection(item);
      } else {
        if (el.dataset.noticeBound !== '1') bindNoticeWidgetControls(el, item);
        else {
          const ed = el.querySelector('.notice-editor');
          if (ed) { ed.innerHTML = item.html || ''; ed.style.fontSize = (item.fontSize || 16) + 'px'; }
          const fr = el.querySelector('.notice-font-range');
          const fv = el.querySelector('.notice-font-val');
          if (fr) fr.value = String(item.fontSize || 16);
          if (fv) fv.textContent = (item.fontSize || 16) + 'px';
          const lbl = el.querySelector('.notice-title-lbl');
          if (lbl) lbl.textContent = '📋 ' + (item.title || ('안내 ' + (idx + 1)));
          populateNoticeTemplateSelect(el.querySelector('.notice-tpl-select'));
        }
      }
      if (!state.widgets[item.id]) {
        state.widgets[item.id] = { visible: true, x: 420 + idx * 24, y: 12 + idx * 24, w: 440, h: 280, z: 12 + idx, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 };
      }
    });
    syncPrimaryNoticeText();
    if (typeof renderLiveTicker === 'function') renderLiveTicker();
  }
  function addNewNoticeWidget() {
    if (!Array.isArray(state.noticeItems)) state.noticeItems = [];
    const nextNum = state.noticeItems.length + 1;
    const newId = 'w-notice-' + Date.now().toString(36) + '_' + nextNum;
    const offset = (state.noticeItems.length % 6) * 26;
    const item = { id: newId, title: '안내 ' + nextNum, html: '', fontSize: 20 };
    state.noticeItems.push(item);
    state.widgets[newId] = {
      visible: true,
      x: 420 + offset,
      y: 20 + offset,
      w: 440,
      h: 280,
      z: 20,
      maximized: false,
      toolsOpen: true,
      pinned: false,
      minimized: false,
      opacity: 100
    };
    createDynamicNoticeSection(item);
    bringToFront(newId);
    applyWidgets();
    persistLocal();
    showToast(`📝 새 안내(${item.title}) 추가됨`);
  }
  function restoreNoticeWidget(noticeId) {
    const item = (state.noticeItems || []).find(it => it.id === noticeId);
    if (!item) return;
    if (!document.getElementById(item.id)) createDynamicNoticeSection(item);
    if (!state.widgets[item.id]) {
      state.widgets[item.id] = { visible: true, x: 420, y: 20, w: 440, h: 280, z: 20, maximized: false, toolsOpen: false, pinned: false, minimized: false, opacity: 100 };
    } else {
      state.widgets[item.id].visible = true;
      state.widgets[item.id].minimized = false;
    }
    const el = document.getElementById(item.id);
    const ed = el && el.querySelector('.notice-editor');
    if (ed) {
      ed.innerHTML = item.html || '';
      ed.style.fontSize = (item.fontSize || 20) + 'px';
    }
    bringToFront(item.id);
    applyWidgets();
    persistLocal();
    showToast(`📝 ${item.title || '안내'}를 다시 띄웠습니다.`);
  }
  function openNoticeLauncherModal() {
    const modal = document.getElementById('notice-launcher-modal');
    const listEl = document.getElementById('notice-restore-list');
    if (!modal || !listEl) { addNewNoticeWidget(); return; }
    const closed = (state.noticeItems || []).filter(it => {
      const cfg = state.widgets[it.id];
      return !cfg || !cfg.visible || !!cfg.minimized;
    });
    listEl.innerHTML = '';
    if (!closed.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding:12px;border-radius:10px;background:#f8fafc;color:#64748b;font-size:13.5px;text-align:center;';
      empty.textContent = '꺼 두거나 접어 둔 안내가 없습니다. 아래 버튼으로 새 안내를 만드세요.';
      listEl.appendChild(empty);
    } else {
      closed.forEach((item, idx) => {
        const cfg = state.widgets[item.id];
        const statusTag = (cfg && cfg.visible && cfg.minimized) ? ' (접힘)' : ' (꺼짐)';
        const plain = String(item.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'notice-restore-item';
        btn.innerHTML = `<span class="notice-restore-title">📋 ${escHtml(item.title || ('안내 ' + (idx + 1)))}${statusTag}</span><span class="notice-restore-prev">${escHtml(plain ? plain.slice(0, 60) : '(내용 없음)')}</span>`;
        btn.addEventListener('click', () => {
          restoreNoticeWidget(item.id);
          modal.classList.remove('open');
        });
        listEl.appendChild(btn);
      });
    }
    modal.classList.add('open');
  }
  document.getElementById('btn-dock-add-notice').addEventListener('click', openNoticeLauncherModal);
  const nlClose = document.getElementById('btn-notice-launcher-close');
  const nlModal = document.getElementById('notice-launcher-modal');
  const nlNew = document.getElementById('btn-notice-create-new');
  if (nlClose && nlModal) nlClose.addEventListener('click', () => nlModal.classList.remove('open'));
  if (nlModal) nlModal.addEventListener('click', (e) => { if (e.target === nlModal) nlModal.classList.remove('open'); });
  if (nlNew && nlModal) nlNew.addEventListener('click', () => { nlModal.classList.remove('open'); addNewNoticeWidget(); });
  syncNoticeWidgetsFromState();
  const stuStageSel = document.getElementById('student-stage-count-select');
  const grpStageSel = document.getElementById('group-stage-count-select');
  if (stuStageSel) stuStageSel.value = String(state.studentStageCount || state.stageCount || 3);
  if (grpStageSel) grpStageSel.value = String(state.groupStageCount || state.stageCount || 3);
  document.getElementById('group-size-input').value = String(state.groupSize || 4);
  document.getElementById('chk-picker-ex-absent').checked = state.pickerExAbsent !== false;
  document.getElementById('chk-picker-no-dup').checked = state.pickerNoDup !== false;
  clsSel.addEventListener('change', (e) => {
    snapshotCurrentClass();
    state.selectedClass = e.target.value;
    const hadLocal = !!(state.classStates && state.classStates[state.selectedClass]);
    applyClassState(state.selectedClass);
    if (window.__cbRefreshBoard) window.__cbRefreshBoard();
    persistLocal();
    renderRoster(); renderAttendance(); renderPoll(); renderVoiceNotes(); renderComm(); renderPickerExcludePanel(); refreshQr(); applyWidgets(); syncRemoteFeedbacks(true);
    const subBox = document.getElementById('submit-items-box');
    const subMiss = document.getElementById('submit-missing-bar');
    const subPill = document.getElementById('submit-stat-pill');
    if (subBox) subBox.innerHTML = '<div class="info-card">제출함을 열면 자동으로 오늘 제출 목록을 불러옵니다.</div>';
    if (subMiss) { subMiss.style.display = 'none'; subMiss.innerHTML = ''; }
    if (subPill) subPill.textContent = '0건';
    if (state.widgets['w-submit'] && state.widgets['w-submit'].visible && typeof loadSubmissions === 'function') loadSubmissions(true);
    // [4묶음] 자동 복원 비활성화 — 지난 차시 버튼으로만 과거 수업 복원
  });
  document.getElementById('period-select').addEventListener('change', (e) => {
    state.selectedPeriod = e.target.value; persistLocal(); refreshQr();
  });
  document.getElementById('today-progress-input').addEventListener('input', (e) => {
    state.todayProgress = e.target.value; persistLocal();
  });
  // (안내 위젯 이벤트는 bindNoticeWidgetControls에서 개별 관리)
  // 활동·조 편성 & 피드백 (자동 프리셋 추가, 항목별 삭제, 폰 교사 피드백 자동 동기화)
  if (document.getElementById('student-stage-count-select')) {
    document.getElementById('student-stage-count-select').addEventListener('change', (e) => {
      state.studentStageCount = Number(e.target.value) || 3;
      state.stageCount = state.studentStageCount;
      persistLocal(); renderRoster();
    });
  }
  if (document.getElementById('group-stage-count-select')) {
    document.getElementById('group-stage-count-select').addEventListener('change', (e) => {
      state.groupStageCount = Number(e.target.value) || 3;
      persistLocal(); renderRoster();
    });
  }
  document.getElementById('group-size-input').addEventListener('input', (e) => {
    const v = Math.max(1, Math.min(20, Number(e.target.value) || 4));
    state.groupSize = v;
    persistLocal();
  });
  function snapGroupState() { return JSON.parse(JSON.stringify({ a: state.groupAssignments || {}, e: state.extraGroups || {}, s: state.studentStage || {} })); }
  function pushGroupUndo(label, before) {
    const after = snapGroupState();
    if (JSON.stringify(before) === JSON.stringify(after) || !window.__cbPushUndo) return;
    const apply = (snap) => { state.groupAssignments = JSON.parse(JSON.stringify(snap.a)); state.extraGroups = JSON.parse(JSON.stringify(snap.e)); state.studentStage = JSON.parse(JSON.stringify(snap.s)); renderRoster(); };
    window.__cbPushUndo({ label, undo: () => apply(before), redo: () => apply(after) });
  }
  document.getElementById('btn-auto-groups').addEventListener('click', () => {
    const __before = snapGroupState();
    const list = getActiveRosterList().slice();
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    const sz = Math.max(1, Math.min(20, Number(document.getElementById('group-size-input').value) || Number(state.groupSize) || 4));
    state.groupSize = sz;
    if (!state.extraGroups) state.extraGroups = {};
    state.extraGroups[state.selectedClass] = [];
    // 현재 반 기존 배정 초기화 후 재배정
    getRosterList().forEach(stu => { delete state.groupAssignments[state.selectedClass + '_' + stu]; });
    list.forEach((stu, idx) => { state.groupAssignments[state.selectedClass + '_' + stu] = Math.floor(idx / sz) + 1; });
    persistLocal(); renderRoster();
    pushGroupUndo('모둠 편성', __before);
    showToast(`🔀 ${sz}인 1조 자동 편성 완료 (결석·조퇴·자리비움 제외)`);
  });
  document.getElementById('btn-add-group').addEventListener('click', () => {
    const __before = snapGroupState();
    const cur = getClassGroupNumbers(getActiveRosterList());
    const nextNo = cur.length ? (Math.max(...cur) + 1) : 1;
    if (!state.extraGroups) state.extraGroups = {};
    if (!Array.isArray(state.extraGroups[state.selectedClass])) state.extraGroups[state.selectedClass] = [];
    if (!state.extraGroups[state.selectedClass].includes(nextNo)) state.extraGroups[state.selectedClass].push(nextNo);
    persistLocal(); renderRoster();
    pushGroupUndo('모둠 추가', __before);
    showToast(`👥 ${nextNo}조 추가됨 (학생을 끌어다 놓으세요)`);
  });
  document.getElementById('btn-remove-group').addEventListener('click', () => {
    const __before = snapGroupState();
    const cur = getClassGroupNumbers(getActiveRosterList());
    if (!cur.length) { showToast('삭제할 모둠이 없습니다.'); return; }
    const last = Math.max(...cur);
    getRosterList().forEach(stu => { if (state.groupAssignments[state.selectedClass + '_' + stu] === last) delete state.groupAssignments[state.selectedClass + '_' + stu]; });
    if (state.extraGroups && Array.isArray(state.extraGroups[state.selectedClass])) state.extraGroups[state.selectedClass] = state.extraGroups[state.selectedClass].filter(n => n !== last);
    persistLocal(); renderRoster();
    pushGroupUndo('모둠 삭제', __before);
    showToast(`👥 ${last}조 삭제됨 (학생은 미배정으로 이동)`);
  });
  document.getElementById('btn-reset-progress').addEventListener('click', () => {
    deleteClassKeys(state.studentStage, state.selectedClass);
    deleteClassKeys(state.groupAssignments, state.selectedClass);
    deleteClassKeys(state.groupStage, state.selectedClass);
    if (state.extraGroups) state.extraGroups[state.selectedClass] = [];
    persistLocal(); renderRoster(); showToast('활동 단계 및 모둠 초기화');
  });

  function recordFeedbackItem(type, txt, explicitTarget, autoAddPreset) {
    const sel = explicitTarget || (document.getElementById('fb-target-select') && document.getElementById('fb-target-select').value) || '';
    if (!txt) return;
    const [targetType, ...rest] = sel.split(':');
    const targetName = rest.join(':') || '전체';
    const prefix = type === 'warn' ? '[주의] ' : '[칭찬] ';
    const item = {
      id: 'fb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      className: state.selectedClass,
      targetType: targetType || 'student',
      targetName,
      type: type || 'praise',
      visibility: 'public',
      text: prefix + txt,
      time: new Date().toISOString()
    };
    state.feedbacks.push(item);
    if (autoAddPreset) {
      if (!Array.isArray(state.feedbackPresets)) state.feedbackPresets = [];
      if (!state.feedbackPresets.some(p => p.type === (type || 'praise') && p.text === txt)) {
        state.feedbackPresets.push({ type: type || 'praise', text: txt });
      }
    }
    persistLocal(); renderRoster();
    if (typeof playClassroomSfx === 'function') playClassroomSfx(type === 'warn' ? 'warn' : 'praise');
    apiPost('teacher_feedback', {
      className: state.selectedClass, lessonId: state.lessonId,
      targetType: item.targetType, targetName, type: item.type, visibility: 'public', text: item.text
    }).catch(() => {});
    showToast(`${type === 'warn' ? '⚠️' : '👍'} ${targetName}: ${txt}`);
  }

  const DEFAULT_GROUP_FEEDBACK_PRESETS = [
    { type: 'praise', text: '협동 우수' },
    { type: 'praise', text: '역할 분담 좋음' },
    { type: 'praise', text: '발표 준비 잘함' },
    { type: 'praise', text: '시간 준수' },
    { type: 'praise', text: '다른 모둠 의견 경청' },
    { type: 'warn', text: '참여 독려' },
    { type: 'warn', text: '소음 주의' },
    { type: 'warn', text: '마무리 정리 필요' }
  ];

  function openGroupFeedbackModal(groupNo, members) {
    const modal = document.getElementById('group-fb-modal');
    const titleEl = document.getElementById('gfb-modal-title');
    const subEl = document.getElementById('gfb-modal-sub');
    const gridEl = document.getElementById('gfb-preset-grid');
    if (!modal || !gridEl) return;
    const fbSel = document.getElementById('fb-target-select');
    if (fbSel) fbSel.value = `group:${groupNo}조`;
    if (titleEl) titleEl.textContent = `👥 ${groupNo}조`;
    if (subEl) {
      const mList = Array.isArray(members) && members.length ? members.join(', ') : '배정된 학생 없음';
      subEl.textContent = `구성원(${Array.isArray(members) ? members.length : 0}명): ${mList}`;
    }
    gridEl.innerHTML = '';
    DEFAULT_GROUP_FEEDBACK_PRESETS.forEach(p => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'big-preset-btn ' + (p.type === 'warn' ? 'warn' : 'praise');
      btn.textContent = `${p.type === 'warn' ? '⚠️' : '👍'} ${p.text}`;
      btn.addEventListener('click', () => {
        recordFeedbackItem(p.type, p.text, `group:${groupNo}조`, false);
        modal.classList.remove('open');
      });
      gridEl.appendChild(btn);
    });
    modal.classList.add('open');
  }

  function undoFeedbackBatch(batchId) {
    if (!batchId) return;
    const removed = (state.feedbacks || []).filter(f => f.batchId === batchId);
    if (!removed.length) return;
    state.feedbacks = (state.feedbacks || []).filter(f => f.batchId !== batchId);
    if (!Array.isArray(state.deletedFeedbackKeys)) state.deletedFeedbackKeys = [];
    const batchKey = 'batch:' + batchId;
    if (!state.deletedFeedbackKeys.includes(batchKey)) state.deletedFeedbackKeys.push(batchKey);
    removed.forEach(f => {
      const rk = makeFeedbackRecordKey(f);
      if (!state.deletedFeedbackKeys.includes(rk)) state.deletedFeedbackKeys.push(rk);
    });
    persistLocal();
    renderRoster();
    showToast(`↩️ 일괄 피드백 ${removed.length}건 되돌림`);
  }

  function recordBatchFeedback(label, students, type, txt) {
    if (!Array.isArray(students) || !students.length || !txt) return;
    const batchId = 'batch_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
    const prefix = type === 'warn' ? '[주의] ' : '[칭찬] ';
    const nowIso = new Date().toISOString();
    const createdItems = [];
    students.forEach((stu, idx) => {
      const item = {
        id: 'fb_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
        batchId,
        batchLabel: label,
        batchCount: students.length,
        className: state.selectedClass,
        targetType: 'student',
        targetName: stu,
        type: type || 'praise',
        visibility: 'public',
        text: prefix + txt,
        time: nowIso
      };
      state.feedbacks.push(item);
      createdItems.push(item);
    });
    if (typeof playClassroomSfx === 'function') playClassroomSfx(type === 'warn' ? 'warn' : 'praise');
    apiPost('teacher_feedback', {
      className: state.selectedClass,
      lessonId: state.lessonId,
      targetType: 'batch',
      targetName: `${label} (${students.length}명)`,
      targetStudents: students.slice(),
      batchId,
      type: type || 'praise',
      visibility: 'public',
      text: prefix + txt,
      items: createdItems.map(it => ({
        id: it.id,
        targetType: it.targetType,
        targetName: it.targetName,
        type: it.type,
        visibility: it.visibility,
        text: it.text,
        time: it.time
      }))
    }).catch(() => {});
    if (window.__cbPushUndo) {
      window.__cbPushUndo({
        label: `일괄 피드백 (${label} ${students.length}명)`,
        undo: () => { undoFeedbackBatch(batchId); },
        redo: () => {
          const batchKey = 'batch:' + batchId;
          const removedKeys = new Set([batchKey].concat(createdItems.map(it => makeFeedbackRecordKey(it))));
          if (Array.isArray(state.deletedFeedbackKeys)) {
            state.deletedFeedbackKeys = state.deletedFeedbackKeys.filter(k => !removedKeys.has(k));
          }
          createdItems.forEach(it => {
            if (!state.feedbacks.some(x => x.id === it.id)) state.feedbacks.push(it);
          });
          persistLocal(); renderRoster();
        }
      });
    }
    persistLocal();
    renderRoster();
    showToast(`${type === 'warn' ? '⚠️' : '👍'} ${label} (${students.length}명): ${txt}`);
  }

  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = document.getElementById(btn.dataset.closeModal);
      if (m) m.classList.remove('open');
    });
  });
  function openBatchFeedbackModal(label, students, stageCls) {
    const modal = document.getElementById('batch-fb-modal');
    const titleEl = document.getElementById('bfb-modal-title');
    const cntEl = document.getElementById('bfb-modal-count');
    const listEl = document.getElementById('bfb-student-list');
    const gridEl = document.getElementById('bfb-preset-grid');
    if (!modal || !gridEl) return;
    const stus = Array.isArray(students) ? students.slice() : [];
    if (titleEl) titleEl.textContent = `🎯 ${label} 일괄 피드백`;
    if (cntEl) cntEl.textContent = `대상 학생: 총 ${stus.length}명`;
    if (listEl) {
      listEl.innerHTML = stus.length
        ? stus.map(s => `<span class="batch-stu-chip ${stageCls || ''}">${escHtml(s)}</span>`).join('')
        : '<span style="font-size:12.5px;color:#64748b;">해당하는 학생이 없습니다.</span>';
    }
    gridEl.innerHTML = '';
    const presets = (Array.isArray(state.feedbackPresets) && state.feedbackPresets.length)
      ? state.feedbackPresets
      : DEFAULT_GROUP_FEEDBACK_PRESETS;
    presets.forEach(p => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'big-preset-btn ' + (p.type === 'warn' ? 'warn' : 'praise');
      btn.disabled = !stus.length;
      if (!stus.length) btn.style.opacity = '0.45';
      btn.textContent = `${p.type === 'warn' ? '⚠️' : '👍'} ${p.text}`;
      btn.addEventListener('click', () => {
        if (!stus.length) return;
        recordBatchFeedback(label, stus, p.type, p.text);
        modal.classList.remove('open');
      });
      gridEl.appendChild(btn);
    });
    modal.classList.add('open');
  }

  function renderFeedbackPresets() {
    const bar = document.getElementById('fb-preset-bar');
    if (!bar) return;
    if (!Array.isArray(state.feedbackPresets)) state.feedbackPresets = [];
    bar.innerHTML = '';
    state.feedbackPresets.forEach((p, idx) => {
      const chip = document.createElement('span');
      chip.className = 'fb-preset-chip ' + (p.type === 'warn' ? 'warn' : 'praise');
      chip.innerHTML = `<span>${p.type === 'warn' ? '⚠️' : '👍'} ${escHtml(p.text)}</span><button class="fb-preset-del" title="자주하는 피드백에서 삭제">×</button>`;
      chip.addEventListener('click', (e) => {
        if (e.target.classList.contains('fb-preset-del')) {
          e.stopPropagation();
          state.feedbackPresets.splice(idx, 1);
          persistLocal(); renderFeedbackPresets();
          showToast('프리셋 삭제됨');
          return;
        }
        recordFeedbackItem(p.type, p.text, null, false);
      });
      bar.appendChild(chip);
    });
  }

  function submitDirectFeedback() {
    const inp = document.getElementById('fb-text-input');
    const txt = inp.value.trim();
    if (!txt) return;
    recordFeedbackItem(document.getElementById('fb-type-select').value, txt, null, true);
    inp.value = '';
  }
  document.getElementById('btn-fb-send').addEventListener('click', submitDirectFeedback);
  document.getElementById('fb-text-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitDirectFeedback(); }
  });

  // 폰으로 남긴 교사 피드백 자동 동기화 (조회 버튼 불필요)
  let fbSyncBusy = false;
  function syncRemoteFeedbacks(silent) {
    if (fbSyncBusy) return;
    if (document.getElementById('student-mode-root').classList.contains('open')) return;
    if (!hasGasServer() && !state.gasUrl) return;
    fbSyncBusy = true;
    const reqClass = state.selectedClass;
    apiGet('teacher_feedbacks', { className: reqClass }).then(r => {
      const items = (r && r.items) || [];
      const deleted = new Set(state.deletedFeedbackKeys || []);
      let added = 0;
      items.forEach((it, idx) => {
        if (it.batchId && deleted.has('batch:' + it.batchId)) return;
        const srvTime = it.time || it.timestamp || it.createdAt || '';
        const srvId = it.id ? String(it.id) : '';
        const srvKey = srvId ? ('id:' + srvId) : (`srv:${reqClass}|${it.targetType || 'student'}|${it.targetName || ''}|${it.text || ''}|${srvTime}`);
        if (deleted.has(srvKey)) return;
        const cand = {
          id: srvId || ('fb_srv_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 5)),
          srvKey,
          batchId: it.batchId || undefined,
          className: reqClass,
          targetType: it.targetType || 'student',
          targetName: it.targetName || '',
          visibility: it.visibility || 'public',
          text: it.text || '',
          time: srvTime || undefined
        };
        const exists = state.feedbacks.some(f => (srvId && f.id === srvId) || (f.srvKey && f.srvKey === srvKey) || (!srvId && !srvTime && makeFeedbackSig(f) === makeFeedbackSig(cand)));
        if (!exists) {
          state.feedbacks.push(cand);
          added++;
        }
      });
      const badge = document.getElementById('fb-sync-badge');
      if (badge) badge.textContent = '☁️ 자동동기화됨';
      if (added > 0 && state.selectedClass === reqClass) {
        persistLocal();
        renderRoster();
        if (!silent) showToast(`📱 교사 폰 피드백 ${added}건 자동 반영됨`);
      }
    }).catch(() => {}).finally(() => { fbSyncBusy = false; });
  }
  setTimeout(() => syncRemoteFeedbacks(true), 2500);
  setInterval(() => {
    if (document.visibilityState === 'visible') syncRemoteFeedbacks(false);
  }, 12000);
  // 출결
  document.getElementById('btn-att-all-present').addEventListener('click', () => {
    getRosterList().forEach(stu => {
      const key = state.selectedClass + '_' + stu;
      state.attendanceMap[key] = '출석';
      if (state.attendanceMemo) state.attendanceMemo[key] = '';
    });
    persistLocal(); renderAttendance(); renderRoster(); renderComm();
    if (typeof renderPickerExcludePanel === 'function') renderPickerExcludePanel();
    showToast('전원 출석 처리됨');
  });
  // 타이머 (자주 쓰는 시간, 직접 입력, 스톱워치 전환, 실행 중 시간 추가, 알림음, 전체화면)
  document.getElementById('btn-tmode-timer').addEventListener('click', () => {
    timerMode = 'timer'; timerRunning = false; clearInterval(timerInterval); renderTimer();
  });
  document.getElementById('btn-tmode-sw').addEventListener('click', () => {
    timerMode = 'stopwatch'; timerRunning = false; clearInterval(timerInterval); renderTimer();
  });
  document.querySelectorAll('[data-set-sec]').forEach(b => b.addEventListener('click', () => {
    const sec = Number(b.dataset.setSec || 180);
    timerMode = 'timer';
    timerRunning = false; clearInterval(timerInterval);
    timerSec = sec;
    document.getElementById('timer-in-min').value = String(Math.floor(sec / 60));
    document.getElementById('timer-in-sec').value = String(sec % 60);
    renderTimer();
  }));
  document.getElementById('btn-timer-apply').addEventListener('click', () => {
    const m = Math.max(0, Math.min(180, Number(document.getElementById('timer-in-min').value) || 0));
    const s = Math.max(0, Math.min(59, Number(document.getElementById('timer-in-sec').value) || 0));
    timerMode = 'timer';
    timerRunning = false; clearInterval(timerInterval);
    timerSec = Math.max(1, m * 60 + s);
    renderTimer();
    showToast(`⏱️ 타이머 ${m}분 ${s}초 설정`);
  });
  document.querySelectorAll('[data-add-sec]').forEach(b => b.addEventListener('click', () => {
    if (timerMode !== 'timer') return;
    const add = Number(b.dataset.addSec || 0);
    const prevSec = timerSec;
    timerSec = Math.max(0, timerSec + add);
    if (timerRunning && prevSec > 0 && timerSec === 0) {
      timerRunning = false;
      clearInterval(timerInterval);
      renderTimer();
      playTimerBeep();
      showToast('⏰ 타이머 종료!');
      return;
    }
    renderTimer();
  }));
  document.querySelectorAll('[data-sfx]').forEach(b => b.addEventListener('click', () => {
    playClassroomSfx(b.dataset.sfx);
  }));
  const tglBarBtn = document.getElementById('btn-ticker-toggle');
  const tglDockBtn = document.getElementById('btn-dock-ticker');
  if (tglBarBtn) tglBarBtn.addEventListener('click', () => setTickerEnabled(false));
  if (tglDockBtn) tglDockBtn.addEventListener('click', () => setTickerEnabled(state.tickerEnabled === false));
  window.addEventListener('resize', () => { applyWidgets(); });
  document.getElementById('btn-timer-reset').addEventListener('click', () => {
    timerRunning = false; clearInterval(timerInterval);
    if (timerMode === 'stopwatch') {
      swSec = 0;
    } else {
      const m = Math.max(0, Number(document.getElementById('timer-in-min').value) || 0);
      const s = Math.max(0, Number(document.getElementById('timer-in-sec').value) || 0);
      timerSec = (m * 60 + s) || 180;
    }
    renderTimer();
  });
  document.getElementById('btn-timer-full').addEventListener('click', () => {
    const cfg = state.widgets['w-timer'];
    if (!cfg) return;
    cfg.maximized = !cfg.maximized;
    cfg.minimized = false;
    bringToFront('w-timer');
    persistLocal();
    applyWidgets();
  });
  document.getElementById('btn-timer-toggle').addEventListener('click', () => {
    timerRunning = !timerRunning; clearInterval(timerInterval);
    if (timerRunning) {
      timerInterval = setInterval(() => {
        if (timerMode === 'stopwatch') {
          swSec++;
          renderTimer();
        } else {
          if (timerSec > 0) {
            timerSec--;
            renderTimer();
            if (timerSec === 0) {
              timerRunning = false; clearInterval(timerInterval);
              renderTimer();
              playTimerBeep();
              showToast('⏰ 타이머 종료!');
            }
          } else {
            timerRunning = false; clearInterval(timerInterval); renderTimer();
          }
        }
      }, 1000);
    }
    renderTimer();
  });
  // 랜덤 뽑기 (학생/모둠 뽑기, 여러 명, 특정 제외, 바로 피드백 연동)
  let pickerActiveFbTarget = '';
  function syncPickerModeUI() {
    const isGrp = state.pickerMode === 'group';
    document.getElementById('btn-pmode-student').classList.toggle('active', !isGrp);
    document.getElementById('btn-pmode-group').classList.toggle('active', isGrp);
    document.getElementById('picker-count-input').value = String(state.pickerCount || 1);
    document.getElementById('btn-picker-roll').textContent = isGrp ? '🎲 모둠 뽑기' : ((state.pickerCount || 1) > 1 ? `🎲 ${state.pickerCount}명 뽑기` : '🎲 한 명 뽑기');
  }
  function renderPickerExcludePanel() {
    const panel = document.getElementById('picker-ex-panel');
    if (!panel) return;
    if (!state.pickerExcluded) state.pickerExcluded = {};
    panel.innerHTML = '';
    getRosterList().forEach(stu => {
      const key = state.selectedClass + '_' + stu;
      const isEx = !!state.pickerExcluded[key];
      const chip = document.createElement('button');
      chip.className = 'picker-ex-chip' + (isEx ? ' excluded' : '');
      chip.textContent = stu;
      chip.addEventListener('click', () => {
        if (state.pickerExcluded[key]) delete state.pickerExcluded[key];
        else state.pickerExcluded[key] = true;
        persistLocal();
        renderPickerExcludePanel();
      });
      panel.appendChild(chip);
    });
  }
  function setPickerFbTarget(targetVal, label) {
    pickerActiveFbTarget = targetVal;
    const bar = document.getElementById('picker-fb-bar');
    const lbl = document.getElementById('picker-fb-target-lbl');
    if (bar) bar.classList.toggle('open', !!targetVal);
    if (lbl) lbl.textContent = '대상: ' + (label || '-');
    document.querySelectorAll('#picker-result-chips .picker-res-chip').forEach(c => {
      c.classList.toggle('active-fb-target', c.dataset.fbtarget === targetVal);
    });
  }
  document.getElementById('btn-pmode-student').addEventListener('click', () => {
    state.pickerMode = 'student'; persistLocal(); syncPickerModeUI();
  });
  document.getElementById('btn-pmode-group').addEventListener('click', () => {
    state.pickerMode = 'group'; persistLocal(); syncPickerModeUI();
  });
  document.getElementById('picker-count-input').addEventListener('input', (e) => {
    state.pickerCount = Math.max(1, Math.min(10, Number(e.target.value) || 1));
    persistLocal(); syncPickerModeUI();
  });
  document.getElementById('btn-picker-ex-toggle').addEventListener('click', () => {
    const p = document.getElementById('picker-ex-panel');
    renderPickerExcludePanel();
    p.classList.toggle('open');
  });
  document.getElementById('chk-picker-ex-absent').addEventListener('change', e => { state.pickerExAbsent = e.target.checked; persistLocal(); });
  document.getElementById('chk-picker-no-dup').addEventListener('change', e => { state.pickerNoDup = e.target.checked; persistLocal(); });
  document.getElementById('btn-picker-roll').addEventListener('click', () => {
    const cnt = Math.max(1, Math.min(10, Number(state.pickerCount) || 1));
    const chipsBox = document.getElementById('picker-result-chips');
    chipsBox.innerHTML = '';

    const pickerExcludeOpts = { includeAbsent: !state.pickerExAbsent };
    if (state.pickerMode === 'group') {
      const activeList = getRosterList().filter(stu => !isStudentExcluded(stu, pickerExcludeOpts));
      const grpNums = Array.from(new Set(activeList.map(stu => Number(state.groupAssignments[state.selectedClass + '_' + stu] || 0)).filter(g => g > 0))).sort((a, b) => a - b);
      if (!grpNums.length) { showToast('먼저 [활동] 위젯에서 모둠을 편성해 주세요.'); return; }
      let pool = grpNums.map(g => g + '조');
      if (state.pickerNoDup) pool = pool.filter(gn => !pickedGroupHistory.includes(gn));
      if (!pool.length) { showToast('뽑을 모둠이 남아 있지 않습니다. [초기화]를 눌러 주세요.'); return; }
      const picks = [];
      const take = Math.min(cnt, pool.length);
      for (let i = 0; i < take; i++) {
        const idx = Math.floor(Math.random() * pool.length);
        picks.push(pool.splice(idx, 1)[0]);
      }
      pickedGroupHistory.push(...picks);
      document.getElementById('picker-name').textContent = picks.length === 1 ? ('👥 ' + picks[0]) : `👥 ${picks.length}개 모둠`;
      picks.forEach(gn => {
        const c = document.createElement('button');
        c.className = 'picker-res-chip';
        c.dataset.fbtarget = 'group:' + gn;
        c.textContent = '👥 ' + gn;
        c.addEventListener('click', () => setPickerFbTarget('group:' + gn, gn + ' (모둠)'));
        chipsBox.appendChild(c);
      });
      setPickerFbTarget('group:' + picks[0], picks[0] + ' (모둠)');
      document.getElementById('picker-history').textContent = '뽑힌 모둠: ' + pickedGroupHistory.join(', ');
      if (typeof playClassroomSfx === 'function') playClassroomSfx('picker');
      return;
    }

    let pool = getRosterList().filter(stu => !isStudentExcluded(stu, pickerExcludeOpts));
    if (state.pickerExcluded) pool = pool.filter(stu => !state.pickerExcluded[state.selectedClass + '_' + stu]);
    if (state.pickerNoDup) pool = pool.filter(stu => !state.pickedList.includes(stu));
    if (!pool.length) { showToast('뽑을 대상이 남아 있지 않습니다. [초기화]를 눌러 주세요.'); return; }
    const picks = [];
    const take = Math.min(cnt, pool.length);
    for (let i = 0; i < take; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      picks.push(pool.splice(idx, 1)[0]);
    }
    state.pickedList.push(...picks);
    document.getElementById('picker-name').textContent = picks.length === 1 ? picks[0] : `${picks.length}명 당첨!`;
    picks.forEach(stu => {
      const c = document.createElement('button');
      c.className = 'picker-res-chip';
      c.dataset.fbtarget = 'student:' + stu;
      c.textContent = stu;
      c.addEventListener('click', () => setPickerFbTarget('student:' + stu, stu));
      chipsBox.appendChild(c);
    });
    setPickerFbTarget('student:' + picks[0], picks[0]);
    document.getElementById('picker-history').textContent = '뽑힘: ' + state.pickedList.join(', ');
    if (typeof playClassroomSfx === 'function') playClassroomSfx('picker');
    persistLocal();
  });
  document.getElementById('btn-picker-clear').addEventListener('click', () => {
    state.pickedList = [];
    pickedGroupHistory = [];
    document.getElementById('picker-name').textContent = '?';
    document.getElementById('picker-result-chips').innerHTML = '';
    document.getElementById('picker-history').textContent = '';
    setPickerFbTarget('', '');
    persistLocal();
  });
  document.querySelectorAll('[data-pfb-quick]').forEach(btn => btn.addEventListener('click', () => {
    if (!pickerActiveFbTarget) return;
    const [type, txt] = btn.dataset.pfbQuick.split(':');
    recordFeedbackItem(type, txt, pickerActiveFbTarget, false);
  }));
  document.getElementById('btn-picker-fb-send').addEventListener('click', () => {
    const inp = document.getElementById('picker-fb-input');
    const txt = inp.value.trim();
    if (!txt || !pickerActiveFbTarget) return;
    recordFeedbackItem(document.getElementById('picker-fb-type').value, txt, pickerActiveFbTarget, true);
    inp.value = '';
  });
  syncPickerModeUI();
  renderPickerExcludePanel();
  // 설문 (로컬 터치 + 원격 생성/집계)
  document.getElementById('poll-q-input').value = state.pollQuestion;
  document.getElementById('poll-opts-input').value = state.pollOptions.join(', ');
  document.getElementById('poll-q-input').addEventListener('input', (e) => {
    state.pollQuestion = e.target.value || '오늘 수업 활동은 어땠나요?'; persistLocal(); renderPoll();
  });
  document.getElementById('poll-opts-input').addEventListener('input', (e) => {
    const arr = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
    if (arr.length >= 2) { state.pollOptions = arr; persistLocal(); renderPoll(); }
  });
  const POLL_TEMPLATES = {
    ox: ['O (그렇다)', 'X (아니다)'],
    yn: ['찬성', '반대', '보류'],
    '15': ['①번', '②번', '③번', '④번', '⑤번'],
    '5p': ['5점(매우 그렇다)', '4점', '3점(보통)', '2점', '1점(전혀 아니다)']
  };
  let pollTimerRemain = 0, pollTimerInt = null;

  document.querySelectorAll('[data-poll-tpl]').forEach(btn => btn.addEventListener('click', () => {
    const arr = POLL_TEMPLATES[btn.dataset.pollTpl];
    if (!arr) return;
    state.pollOptions = arr.slice();
    state.pollCorrectIdx = -1;
    document.getElementById('poll-opts-input').value = arr.join(', ');
    pollMultiSelected.clear();
    persistLocal(); renderPoll();
    showToast('📊 설문 빠른 양식 적용됨');
  }));

  document.getElementById('btn-poll-blank-apply').addEventListener('click', () => {
    const n = Math.max(2, Math.min(10, Number(document.getElementById('poll-blank-count').value) || 4));
    state.pollOptions = Array.from({ length: n }, () => '');
    state.pollCorrectIdx = -1;
    document.getElementById('poll-opts-input').value = '';
    pollMultiSelected.clear();
    persistLocal(); renderPoll();
    showToast(`📊 빈 선택지 ${n}개 생성됨`);
  });

  document.getElementById('poll-answer-select').addEventListener('change', (e) => {
    state.pollCorrectIdx = Number(e.target.value);
    persistLocal(); renderPoll();
  });

  document.getElementById('btn-poll-save-q').addEventListener('click', () => {
    const q = (state.pollQuestion || '').trim();
    if (!q) { showToast('저장할 설문 질문을 입력해 주세요.'); return; }
    if (!Array.isArray(state.savedPollQuestions)) state.savedPollQuestions = [];
    const id = 'pq_' + Date.now();
    state.savedPollQuestions.push({ id, question: q, options: (state.pollOptions || []).slice() });
    persistLocal(); refreshSavedPollSelect();
    document.getElementById('poll-saved-q-select').value = id;
    showToast('⭐ 자주 쓰는 설문 질문 저장됨');
  });
  document.getElementById('poll-saved-q-select').addEventListener('change', (e) => {
    const id = e.target.value;
    if (!id) return;
    const found = (state.savedPollQuestions || []).find(x => x.id === id);
    if (!found) return;
    state.pollQuestion = found.question;
    state.pollOptions = (found.options || []).slice();
    state.pollCorrectIdx = -1;
    document.getElementById('poll-q-input').value = state.pollQuestion;
    document.getElementById('poll-opts-input').value = state.pollOptions.filter(Boolean).join(', ');
    pollMultiSelected.clear();
    persistLocal(); renderPoll();
    showToast('⭐ 저장된 질문 불러옴');
  });
  document.getElementById('btn-poll-del-q').addEventListener('click', () => {
    const sel = document.getElementById('poll-saved-q-select');
    const id = sel && sel.value;
    if (!id) { showToast('삭제할 저장 질문을 먼저 선택해 주세요.'); return; }
    const idx = (state.savedPollQuestions || []).findIndex(x => x.id === id);
    if (idx > -1) {
      state.savedPollQuestions.splice(idx, 1);
      persistLocal(); refreshSavedPollSelect();
      showToast('🗑️ 저장된 질문 삭제됨');
    }
  });

  document.getElementById('btn-poll-timer-toggle').addEventListener('click', () => {
    const btn = document.getElementById('btn-poll-timer-toggle');
    const badge = document.getElementById('poll-timer-badge');
    if (pollTimerInt) {
      clearInterval(pollTimerInt); pollTimerInt = null;
      btn.textContent = '▶';
      badge.style.display = 'none';
      return;
    }
    pollTimerRemain = Math.max(10, Math.min(600, Number(document.getElementById('poll-timer-sec').value) || 60));
    btn.textContent = '■';
    badge.style.display = 'inline';
    const paint = () => {
      badge.textContent = `⏱️${formatTimerKorean(pollTimerRemain)}`;
    };
    paint();
    pollTimerInt = setInterval(() => {
      pollTimerRemain--;
      paint();
      if (pollTimerRemain <= 0) {
        clearInterval(pollTimerInt); pollTimerInt = null;
        btn.textContent = '▶';
        badge.textContent = '⏱️마감';
        playTimerBeep();
        state.pollRevealed = true;
        persistLocal(); renderPoll();
        showToast('⏰ 설문 시간 종료! 결과를 공개합니다.');
      }
    }, 1000);
  });

  const chkPollMulti = document.getElementById('chk-poll-multi');
  const chkPollReqName = document.getElementById('chk-poll-req-name');
  chkPollMulti.checked = !!state.pollMulti;
  chkPollReqName.checked = !!state.pollRequireName;
  chkPollMulti.addEventListener('change', e => { state.pollMulti = e.target.checked; pollMultiSelected.clear(); persistLocal(); renderPoll(); });
  chkPollReqName.addEventListener('change', e => { state.pollRequireName = e.target.checked; persistLocal(); });

  document.getElementById('btn-poll-multi-submit').addEventListener('click', () => {
    if (!pollMultiSelected.size || pollLock) return;
    pollLock = true;
    pollMultiSelected.forEach(idx => state.pollVotes.push(idx));
    pollMultiSelected.clear();
    persistLocal();
    const ov = document.getElementById('poll-voted-overlay');
    ov.classList.add('open'); renderPoll();
    setTimeout(() => { ov.classList.remove('open'); pollLock = false; renderPoll(); }, 750);
  });

  document.getElementById('btn-poll-remote-create').addEventListener('click', () => {
    const pid = 'P' + Date.now().toString().slice(-6);
    apiPost('poll_create', { pollId: pid, className: state.selectedClass, question: state.pollQuestion, options: state.pollOptions, multi: !!state.pollMulti, requireName: !!state.pollRequireName })
      .then(() => { window.__pollRemoteActive = true; state.remotePollId = pid; persistLocal(); renderPoll(); refreshQr(); showToast(`📡 원격 설문(${pid}) 생성됨`); })
      .catch(e => showToast('원격 설문 생성 실패: ' + e.message));
  });
  document.getElementById('btn-poll-remote-fetch').addEventListener('click', () => {
    if (!state.remotePollId) { showToast('먼저 [원격 열기]로 설문을 만들어 주세요.'); return; }
    apiGet('poll_results', { pollId: state.remotePollId }).then(r => {
      const counts = (r && r.counts) || [];
      state.pollVotes = [];
      counts.forEach((cnt, idx) => { for (let k = 0; k < Number(cnt || 0); k++) state.pollVotes.push(idx); });
      persistLocal(); renderPoll();
      showToast(state.pollRevealed
        ? `🔄 원격 설문 총 ${state.pollVotes.length}표 집계 반영됨`
        : `🔄 원격 설문 총 ${state.pollVotes.length}표 집계 완료 ([결과 공개]로 그래프 확인)`);
    }).catch(e => showToast('원격 집계 실패: ' + e.message));
  });
  function openPollQrBigModal() {
    const pImg = document.getElementById('poll-qr-img');
    const url = (pImg && pImg.dataset.rawUrl) || '';
    if (!url) return;
    document.getElementById('qr-big-title').textContent = `📊 실시간 원격 설문 QR (${state.remotePollId || ''})`;
    document.getElementById('qr-big-url').textContent = formatQrDisplayUrl(url, false);
    renderQrLocal('qr-big-img', url, 340);
    document.getElementById('qr-big-modal').classList.add('open');
  }
  const pollQrImgEl = document.getElementById('poll-qr-img');
  if (pollQrImgEl) pollQrImgEl.addEventListener('click', openPollQrBigModal);
  const pollQrBigBtn = document.getElementById('btn-poll-qr-big');
  if (pollQrBigBtn) pollQrBigBtn.addEventListener('click', openPollQrBigModal);
  function openPollAllowOnceQrModal() {
    if (!state.remotePollId) { showToast('먼저 [원격 열기]로 설문을 열어 주세요.'); return; }
    showToast('🔓 서버에서 1회 허용권을 발급하는 중...');
    apiPost('poll_allow_once', { pollId: state.remotePollId, className: state.selectedClass })
      .then(r => {
        const allowCode = String((r && r.allowCode) || '').trim();
        if (!allowCode) throw new Error('1회 허용권 코드를 받지 못했습니다.');
        const base = getAppBaseUrl(); const sep = base.includes('?') ? '&' : '?';
        const gasParam = (state.gasUrl && state.gasUrl !== DEFAULT_GAS_URL) ? '&gas=' + encodeURIComponent(state.gasUrl) : '';
        const tokenParam = state.apiToken ? '&token=' + encodeURIComponent(state.apiToken) : '';
        const allowUrl = `${base}${sep}cls=${encodeURIComponent(state.selectedClass)}&period=${encodeURIComponent(state.selectedPeriod)}&mode=poll&pollId=${encodeURIComponent(state.remotePollId)}&allowOnce=${encodeURIComponent(allowCode)}${gasParam}${tokenParam}`;
        document.getElementById('qr-big-title').textContent = `🔓 한 번 더 허용 QR (서버 발급 1회권 · ${state.remotePollId})`;
        document.getElementById('qr-big-url').textContent = formatQrDisplayUrl(allowUrl, false);
        renderQrLocal('qr-big-img', allowUrl, 340);
        document.getElementById('qr-big-modal').classList.add('open');
        showToast('🔓 서버 1회 허용권 QR을 열었습니다. 해당 학생 기기로 스캔해 주세요.');
      })
      .catch(e => showToast('1회 허용권 발급 실패: ' + e.message));
  }
  const pollAllowOnceBtn = document.getElementById('btn-poll-allow-once');
  if (pollAllowOnceBtn) pollAllowOnceBtn.addEventListener('click', openPollAllowOnceQrModal);
  const pollAllowOnceInlineBtn = document.getElementById('btn-poll-allow-once-inline');
  if (pollAllowOnceInlineBtn) pollAllowOnceInlineBtn.addEventListener('click', openPollAllowOnceQrModal);
  document.getElementById('btn-poll-touch-undo').addEventListener('click', () => { state.pollVotes.pop(); persistLocal(); renderPoll(); });
  document.getElementById('btn-poll-reveal').addEventListener('click', () => { state.pollRevealed = !state.pollRevealed; persistLocal(); renderPoll(); });
  document.getElementById('btn-poll-reset').addEventListener('click', () => { state.pollVotes = []; state.pollRevealed = false; pollMultiSelected.clear(); persistLocal(); renderPoll(); showToast('설문 초기화'); });
  // 학생 제출함 (미제출 표시 + 크게 보기 + 피드백 연결 + 자동 새로고침)
  let submitBigDataUrl = '';
  function formatSubmitTime(raw) {
    const str = String(raw == null ? '' : raw).trim();
    if (!str) return '';
    // 시트 시간 셀이 1899년 날짜 객체 문자열로 와도 시:분만 뽑는다
    const m = str.match(/(\d{1,2}):(\d{2})(?::\d{2})?/);
    const d = new Date(str);
    if (!isNaN(d) && d.getFullYear() > 2000) {
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
    if (m) return String(Number(m[1])).padStart(2, '0') + ':' + m[2];
    return '';
  }
  let submitFetchBusy = false;
  function loadSubmissions(silent) {
    if (submitFetchBusy) return;
    if (!hasGasServer() && !state.gasUrl) return;
    submitFetchBusy = true;
    const box = document.getElementById('submit-items-box');
    const missBar = document.getElementById('submit-missing-bar');
    const statPill = document.getElementById('submit-stat-pill');
    if (!silent) box.innerHTML = '<div class="info-card">제출물을 불러오는 중...</div>';
    apiGet('submissions', {}).then(r => {
      const todayStr = new Date().toLocaleDateString('sv-SE');
      const rawItems = ((r && r.items) || []).filter(it => normalizeRosterClassName(it.className) === normalizeRosterClassName(state.selectedClass));
      let items = rawItems.filter(it => {
        const d = String(it.date || '');
        if (d.startsWith(todayStr)) return true;
        const parsed = new Date(d);
        return !isNaN(parsed) && parsed.toLocaleDateString('sv-SE') === todayStr;
      });
      if (!items.length && rawItems.length) items = rawItems;
      const activeList = getActiveRosterList();
      const missing = activeList.filter(stu => {
        const parts = stu.split(/\s+/);
        const sNo = parts[0] || '';
        const sName = parts.slice(1).join(' ') || stu;
        return !items.some(it => (it.studentNo && String(it.studentNo).trim() === sNo) || (it.studentName && String(it.studentName).trim() === sName));
      });
      if (statPill) statPill.textContent = `${items.length}건 · 미제출 ${missing.length}`;
      if (missBar) {
        if (missing.length) {
          missBar.style.display = 'flex';
          missBar.innerHTML = `<span>⏳ 미제출(${missing.length}명):</span>` +
            missing.map(s => `<span class="missing-stu-chip">${escHtml(s)}</span>`).join('');
        } else {
          missBar.style.display = 'flex';
          missBar.innerHTML = '<span style="color:#166534;">✅ 활성 학생 전원 제출 완료!</span>';
        }
      }
      if (!items.length) {
        box.innerHTML = '<div class="info-card">오늘 제출된 학생 활동지가 없습니다.</div>';
        return;
      }
      box.innerHTML = items.map((it, idx) => {
        const fid = it.firstFileId || (Array.isArray(it.fileIds) && it.fileIds[0]) || '';
        const stuLabel = `${it.studentNo || ''} ${it.studentName || '무명'}`.trim();
        return `
        <div class="info-card" style="margin-bottom:6px;">
          <div style="font-weight:800;">${escHtml(stuLabel)} · ${escHtml(formatSubmitTime(it.submittedAt || it.time || ''))} (${it.pageCount || it.count || 1}장)</div>
          ${it.memo ? `<div style="font-size:12px;color:#475569;margin-top:2px;">${escHtml(it.memo)}</div>` : ''}
          <div style="display:flex;gap:5px;margin-top:6px;flex-wrap:wrap;">
            ${fid ? `<button class="tool-btn active" data-sub-big="${escHtml(fid)}" data-sub-title="${escHtml(stuLabel)}">🔍 크게 보기</button>` : ''}
            ${fid ? `<button class="tool-btn" data-sub-board="${escHtml(fid)}">🖼️ 판서</button>` : ''}
            <button class="tool-btn success-tool" data-sub-fb-toggle="${idx}">💬 피드백</button>
            ${it.driveUrl ? `<a class="tool-btn" href="${escHtml(it.driveUrl)}" target="_blank" style="text-decoration:none;display:inline-flex;align-items:center;">🔗 드라이브</a>` : ''}
          </div>
          <div class="submit-fb-inline" id="sub-fb-row-${idx}">
            <input class="tool-btn" id="sub-fb-inp-${idx}" style="flex:1;text-align:left;" placeholder="${escHtml(stuLabel)} 피드백 입력..." />
            <button class="tool-btn active" data-sub-fb-send="${idx}" data-sub-stu="${escHtml(stuLabel)}">전송</button>
          </div>
        </div>`;
      }).join('');
      box.querySelectorAll('[data-sub-board]').forEach(b => b.addEventListener('click', () => {
        apiGet('snapshot_img', { fileId: b.dataset.subBoard }).then(rr => {
          if (rr && rr.dataUrl) window.__cbSetBoardImage(rr.dataUrl);
          else showToast('이미지를 불러오지 못했습니다.');
        }).catch(e => showToast('이미지 불러오기 실패: ' + e.message));
      }));
      box.querySelectorAll('[data-sub-big]').forEach(b => b.addEventListener('click', () => {
        showToast('🔍 제출물 불러오는 중...');
        apiGet('snapshot_img', { fileId: b.dataset.subBig }).then(rr => {
          if (rr && rr.dataUrl) {
            submitBigDataUrl = rr.dataUrl;
            document.getElementById('submit-big-title').textContent = '📥 ' + (b.dataset.subTitle || '제출물');
            document.getElementById('submit-big-img').src = rr.dataUrl;
            document.getElementById('submit-big-modal').classList.add('open');
          } else {
            showToast('이미지를 불러오지 못했습니다.');
          }
        }).catch(e => showToast('이미지 불러오기 실패: ' + e.message));
      }));
      box.querySelectorAll('[data-sub-fb-toggle]').forEach(b => b.addEventListener('click', () => {
        const row = document.getElementById('sub-fb-row-' + b.dataset.subFbToggle);
        if (row) {
          row.classList.toggle('open');
          const inp = document.getElementById('sub-fb-inp-' + b.dataset.subFbToggle);
          if (row.classList.contains('open') && inp) inp.focus();
        }
      }));
      box.querySelectorAll('[data-sub-fb-send]').forEach(b => b.addEventListener('click', () => {
        const idx = b.dataset.subFbSend;
        const inp = document.getElementById('sub-fb-inp-' + idx);
        const txt = inp && inp.value.trim();
        if (!txt) return;
        recordFeedbackItem('praise', txt, 'student:' + b.dataset.subStu, true);
        inp.value = '';
        const row = document.getElementById('sub-fb-row-' + idx);
        if (row) row.classList.remove('open');
      }));
    }).catch(e => {
      if (!silent) box.innerHTML = `<div class="info-card">불러오기 실패: ${escHtml(e.message)}</div>`;
    }).finally(() => { submitFetchBusy = false; });
  }
  document.getElementById('btn-submit-refresh').addEventListener('click', () => loadSubmissions(false));
  document.getElementById('btn-submit-big-board').addEventListener('click', () => {
    if (submitBigDataUrl) {
      window.__cbSetBoardImage(submitBigDataUrl);
      document.getElementById('submit-big-modal').classList.remove('open');
    }
  });
  setInterval(() => {
    const chk = document.getElementById('chk-submit-auto');
    if (document.visibilityState === 'visible' && state.widgets['w-submit'] && state.widgets['w-submit'].visible && (!chk || chk.checked)) {
      loadSubmissions(true);
    }
  }, 15000);
  // QR 모드 전환 (수업/음성/설문/교사 + 임의 웹주소 + 자주 쓰는 주소 저장 + 크게 보기)
  const setQrMode = (m) => {
    state.qrMode = ['normal', 'teacher', 'custom'].includes(m) ? m : 'normal';
    const bNorm = document.getElementById('btn-qr-mode-normal');
    const bTeach = document.getElementById('btn-qr-mode-teacher');
    const bCust = document.getElementById('btn-qr-mode-custom');
    if (bNorm) bNorm.classList.toggle('active', state.qrMode === 'normal');
    if (bTeach) bTeach.classList.toggle('active', state.qrMode === 'teacher');
    if (bCust) bCust.classList.toggle('active', state.qrMode === 'custom');
    refreshQr();
  };
  const qrBtnNorm = document.getElementById('btn-qr-mode-normal');
  const qrBtnTeach = document.getElementById('btn-qr-mode-teacher');
  const qrBtnCust = document.getElementById('btn-qr-mode-custom');
  if (qrBtnNorm) qrBtnNorm.addEventListener('click', () => setQrMode('normal'));
  if (qrBtnTeach) qrBtnTeach.addEventListener('click', () => setQrMode('teacher'));
  if (qrBtnCust) qrBtnCust.addEventListener('click', () => setQrMode('custom'));

  // 음성 위젯 내부 학생 음성 제출 QR 토글 및 크게 보기
  function openVoiceQrBigModal() {
    const img = document.getElementById('voice-qr-img');
    const url = (img && img.dataset.rawUrl) || buildVoiceQrUrl();
    document.getElementById('qr-big-title').textContent = `🎙️ 학생 음성 제출 QR (${state.selectedClass}반)`;
    document.getElementById('qr-big-url').textContent = formatQrDisplayUrl(url, false);
    renderQrLocal('qr-big-img', url, 340);
    document.getElementById('qr-big-modal').classList.add('open');
  }
  const voiceQrToggleBtn = document.getElementById('btn-voice-qr-toggle');
  if (voiceQrToggleBtn) {
    voiceQrToggleBtn.addEventListener('click', () => {
      const box = document.getElementById('voice-qr-box');
      if (!box) return;
      const open = box.classList.toggle('open');
      voiceQrToggleBtn.classList.toggle('active', open);
      if (open) renderVoiceQr();
    });
  }
  const voiceQrImgEl = document.getElementById('voice-qr-img');
  if (voiceQrImgEl) voiceQrImgEl.addEventListener('click', openVoiceQrBigModal);
  const voiceQrBigBtn = document.getElementById('btn-voice-qr-big');
  if (voiceQrBigBtn) voiceQrBigBtn.addEventListener('click', openVoiceQrBigModal);
  const voiceQrCloseBtn = document.getElementById('btn-voice-qr-close');
  if (voiceQrCloseBtn) {
    voiceQrCloseBtn.addEventListener('click', () => {
      const box = document.getElementById('voice-qr-box');
      if (box) box.classList.remove('open');
      if (voiceQrToggleBtn) voiceQrToggleBtn.classList.remove('active');
    });
  }
  document.getElementById('btn-qr-custom-apply').addEventListener('click', () => {
    let u = (document.getElementById('qr-custom-url-input').value || '').trim();
    if (!u) { showToast('웹 주소를 입력해 주세요.'); return; }
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    state.qrCustomUrl = u;
    document.getElementById('qr-custom-url-input').value = u;
    persistLocal();
    setQrMode('custom');
  });
  document.getElementById('btn-qr-save-url').addEventListener('click', () => {
    const qrUrlEl = document.getElementById('qr-url-text');
    let u = (document.getElementById('qr-custom-url-input').value || (qrUrlEl && (qrUrlEl.dataset.rawUrl || qrUrlEl.textContent)) || '').trim();
    if (!u) { showToast('저장할 주소를 먼저 입력해 주세요.'); return; }
    if (/[?&#](token|sttkey|rkey|rpair|tauth)=/i.test(u)) { showToast('🔒 토큰·키가 포함된 주소는 보안상 즐겨찾기에 저장하지 않습니다.'); return; }
    const name = prompt('자주 쓰는 주소 이름을 입력하세요 (예: 패들렛, 교과서 자료):', '');
    if (!name || !name.trim()) return;
    if (!Array.isArray(state.savedQrUrls)) state.savedQrUrls = [];
    const id = 'qr_' + Date.now();
    state.savedQrUrls.push({ id, name: name.trim(), url: u });
    persistLocal();
    refreshSavedQrSelect();
    document.getElementById('qr-saved-select').value = id;
    showToast('⭐ 자주 쓰는 QR 주소 저장됨');
  });
  document.getElementById('qr-saved-select').addEventListener('change', (e) => {
    const id = e.target.value;
    if (!id) return;
    const found = (state.savedQrUrls || []).find(x => x.id === id);
    if (!found) return;
    state.qrCustomUrl = found.url;
    document.getElementById('qr-custom-url-input').value = found.url;
    setQrMode('custom');
  });
  document.getElementById('btn-qr-del-url').addEventListener('click', () => {
    const sel = document.getElementById('qr-saved-select');
    const id = sel && sel.value;
    if (!id) { showToast('삭제할 저장 주소를 먼저 선택해 주세요.'); return; }
    const idx = (state.savedQrUrls || []).findIndex(x => x.id === id);
    if (idx > -1) {
      state.savedQrUrls.splice(idx, 1);
      persistLocal();
      refreshSavedQrSelect();
      showToast('🗑️ 저장된 QR 주소 삭제됨');
    }
  });
  function formatQrDisplayUrl(url, forceMask) {
    if (forceMask || /[?&#](sttkey|rkey|rpair|tauth)=/i.test(url || '')) {
      return '🔒 교사 전용 주소 (리모컨 키·토큰·전사키 숨김 — QR 촬영 또는 [주소 복사] 사용)';
    }
    if (/[?&#]token=/i.test(url || '')) {
      return '🔒 접속 주소 (인증 토큰 숨김 — QR 촬영 또는 [주소 복사] 사용)';
    }
    return url || '';
  }
  function openQrBigModal() {
    const qrUrlEl = document.getElementById('qr-url-text');
    const url = (qrUrlEl && (qrUrlEl.dataset.rawUrl || qrUrlEl.textContent)) || '';
    const title = document.getElementById('qr-title-label').textContent || 'QR';
    document.getElementById('qr-big-title').textContent = title;
    document.getElementById('qr-big-url').textContent = formatQrDisplayUrl(url, state.qrMode === 'teacher');
    renderQrLocal('qr-big-img', url, 340);
    document.getElementById('qr-big-modal').classList.add('open');
  }
  document.getElementById('btn-qr-big').addEventListener('click', openQrBigModal);
  document.getElementById('qr-img').addEventListener('click', openQrBigModal);
  document.getElementById('btn-qr-copy').addEventListener('click', () => {
    const qrUrlEl = document.getElementById('qr-url-text');
    const u = (qrUrlEl && (qrUrlEl.dataset.rawUrl || qrUrlEl.textContent)) || '';
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).catch(() => {});
    showToast('QR 주소 복사됨');
  });
  document.getElementById('btn-comm-send').addEventListener('click', () => {
    const inp = document.getElementById('comm-msg-input');
    const anonChk = document.getElementById('comm-anon-chk');
    const txt = inp.value.trim();
    if (!txt) return;
    const anon = !!(anonChk && anonChk.checked);
    state.commMessages.push({
      id: 'cm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      text: anon ? `💬 익명: "${txt}"` : `선생님 → ${state.selectedClass}: "${txt}"`,
      rawMsg: txt,
      anonymous: anon,
      time: new Date().toISOString()
    });
    inp.value = '';
    persistLocal(); renderComm();
  });
  document.getElementById('btn-comm-preset-add').addEventListener('click', () => {
    const inp = document.getElementById('comm-preset-add-input');
    const txt = inp.value.trim();
    if (!txt) return;
    const list = getCommPresets();
    if (!list.includes(txt)) list.push(txt);
    inp.value = '';
    persistLocal(); renderCommPresetEditor();
    showToast('✨ 응원 프리셋 추가됨');
  });
  function renderMediaBlob(blob, label) {
    const box = document.getElementById('media-preview-box');
    if (window.__cbMediaUrl) URL.revokeObjectURL(window.__cbMediaUrl);
    const url = URL.createObjectURL(blob); window.__cbMediaUrl = url;
    const mime = blob.type || '';
    if (mime.startsWith('video/')) {
      box.innerHTML = `<div style="font-size:11px;font-weight:800;margin-bottom:4px;">🎬 ${escHtml(label || '동영상')}</div><video src="${url}" controls style="width:100%;max-height:260px;border-radius:8px;background:#000;"></video>`;
    } else {
      box.innerHTML = `<div style="font-size:11px;font-weight:800;margin-bottom:4px;">🖼️ ${escHtml(label || '이미지')}</div><img src="${url}" style="width:100%;border-radius:8px;" />`;
    }
  }
  document.getElementById('btn-media-load').addEventListener('click', () => {
    const u = document.getElementById('media-url-input').value.trim();
    if (!u) return;
    const box = document.getElementById('media-preview-box');
    const yt = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([A-Za-z0-9_-]{11})/);
    if (yt) {
      box.innerHTML = `<iframe src="https://www.youtube.com/embed/${yt[1]}" style="width:100%;height:220px;border:0;border-radius:8px;" allowfullscreen></iframe>`;
    } else if (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(u)) {
      box.innerHTML = `<img src="${escHtml(u)}" style="width:100%;border-radius:8px;" />`;
    } else if (/\.(mp4|webm|ogg)(\?|$)/i.test(u)) {
      box.innerHTML = `<video src="${escHtml(u)}" controls style="width:100%;max-height:240px;border-radius:8px;background:#000;"></video>`;
    } else {
      box.innerHTML = `<a href="${escHtml(u)}" target="_blank" rel="noopener noreferrer" style="color:#2563eb;font-weight:700;word-break:break-all;">🔗 ${escHtml(u)} 열기</a>`;
    }
  });
  document.getElementById('btn-media-local-file').addEventListener('click', () => {
    document.getElementById('file-media-local').click();
  });
  document.getElementById('file-media-local').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    renderMediaBlob(file, file.name);
    showToast(`💻 '${file.name}' 불러오기 완료`);
  });
  let mediaPeerHost = null;
  document.getElementById('btn-media-phone-send').addEventListener('click', () => {
    const panel = document.getElementById('media-phone-panel');
    const stEl = document.getElementById('media-phone-status');
    panel.style.display = 'block';
    if (typeof window.Peer !== 'function') {
      stEl.textContent = 'PeerJS 라이브러리가 아직 로드되지 않았습니다.';
      return;
    }
    if (mediaPeerHost) { try { mediaPeerHost.destroy(); } catch (_) {} }
    const roomId = 'cbmed_' + Math.random().toString(36).slice(2, 8);
    stEl.textContent = '📱 폰 매체 수신 준비 중...';
    mediaPeerHost = new window.Peer(roomId);
    mediaPeerHost.on('open', (id) => {
      const base = getAppBaseUrl();
      const sep = base.includes('?') ? '&' : '?';
      const url = `${base}${sep}mode=media&peer=${encodeURIComponent(id)}&cls=${encodeURIComponent(state.selectedClass)}`;
      stEl.textContent = `📱 폰 파일 수신 대기 중 (ID: ${id})`;
      document.getElementById('media-phone-url').textContent = url;
      renderQrLocal('media-phone-qr', url, 120);
    });
    mediaPeerHost.on('connection', (conn) => {
      conn.on('data', (data) => {
        if (data && data.kind === 'media_file' && data.buffer) {
          const blob = new Blob([data.buffer], { type: data.mime || 'image/jpeg' });
          renderMediaBlob(blob, data.name || '폰 전송 파일');
          stEl.textContent = `✅ '${data.name || '파일'}' 수신 완료!`;
          showToast('📱 폰에서 보낸 매체가 화면에 떴습니다!');
        }
      });
    });
    mediaPeerHost.on('error', () => { stEl.textContent = '무선 수신 오류가 발생했습니다.'; });
  });
  // === 교사 PIN 잠금 ===
  const applyPinLock = () => {
    document.getElementById('pin-lock-overlay').classList.toggle('open', !!state.isLocked && !!state.teacherPin);
    if (window.__cbRemoteNotify) window.__cbRemoteNotify();
  };
  document.getElementById('btn-pin-lock').addEventListener('click', () => {
    if (!state.teacherPin) { showToast('⚙️ 설정에서 교사 PIN을 먼저 등록해 주세요.'); return; }
    state.isLocked = true;
    document.getElementById('pin-unlock-input').value = '';
    persistLocal(); applyPinLock();
  });
  document.getElementById('btn-pin-unlock').addEventListener('click', () => {
    const entered = document.getElementById('pin-unlock-input').value.trim();
    if (state.teacherPin && entered === state.teacherPin) {
      state.isLocked = false;
      persistLocal(); applyPinLock();
      showToast('🔓 교사 화면 잠금 해제됨');
    } else {
      showToast('PIN 번호가 일치하지 않습니다.');
    }
  });
  // === 새 수업 / 클라우드 동기화 / 지난 차시 / 배치 ===
  function resetForNewLesson() {
    state.lessonId = 'LSN_' + Date.now();
    state.editingPast = null;
    deleteClassKeys(state.studentStage, state.selectedClass);
    deleteClassKeys(state.groupAssignments, state.selectedClass);
    deleteClassKeys(state.groupStage, state.selectedClass);
    if (state.extraGroups) state.extraGroups[state.selectedClass] = [];
    state.pickedList = []; pickedGroupHistory = [];
    state.pollVotes = []; state.pollRevealed = false; pollMultiSelected.clear();
    state.scenes = [makeScene('화면 1')]; state.sceneIdx = 0;
    state.noticeText = ''; state.noticeItems = [{ id: 'w-notice', title: '안내 1', html: '', fontSize: 16 }];
    state.feedbacks = (state.feedbacks || []).filter(f => f.className !== state.selectedClass);
    state.commMessages = []; deleteClassKeys(state.commStats, state.selectedClass);
    state.voiceNotes = []; state.todayProgress = '';
    const progInp = document.getElementById('today-progress-input'); if (progInp) progInp.value = '';
    document.getElementById('picker-name').textContent = '?';
    document.getElementById('picker-history').textContent = '';
    const pickerChips = document.getElementById('picker-result-chips'); if (pickerChips) pickerChips.innerHTML = '';
    if (typeof setPickerFbTarget === 'function') setPickerFbTarget('', '');
    state.selectedPeriod = detectPeriod();
    document.getElementById('period-select').value = state.selectedPeriod;
    document.getElementById('past-edit-banner').classList.remove('open');
    if (typeof syncNoticeWidgetsFromState === 'function') syncNoticeWidgetsFromState();
    persistLocal();
    renderRoster(); renderAttendance(); renderPoll(); renderVoiceNotes(); renderComm(); applyWidgets();
    if (window.__cbRefreshBoard) window.__cbRefreshBoard();
    showToast('🆕 새 수업 시작 (' + state.selectedPeriod + ')');
  }
  window.__resetForNewLesson = resetForNewLesson;
  document.getElementById('btn-new-lesson').addEventListener('click', () => {
    let m = document.getElementById('modal-new-lesson');
    if (!m) {
      m = document.createElement('div');
      m.id = 'modal-new-lesson'; m.className = 'modal-backdrop';
      m.innerHTML = '<div class="modal-card" style="max-width:420px;"><h3 style="margin:0 0 8px;">새 수업 시작</h3><p style="font-size:13px;color:#475569;">판서·안내·피드백·소통·활동·설문 기록이 비워집니다.</p><div style="display:flex;flex-direction:column;gap:7px;margin-top:12px;"><button id="btn-nl-save" class="tool-btn success-tool" style="height:38px;">저장하고 새 수업</button><button id="btn-nl-plain" class="tool-btn" style="height:38px;">그냥 새 수업 (저장 안 함)</button><button id="btn-nl-cancel" class="tool-btn" style="height:38px;">취소</button></div></div>';
      document.body.appendChild(m);
      m.querySelector('#btn-nl-cancel').addEventListener('click', () => m.classList.remove('open'));
      m.querySelector('#btn-nl-plain').addEventListener('click', () => { m.classList.remove('open'); resetForNewLesson(); });
      m.querySelector('#btn-nl-save').addEventListener('click', () => { m.classList.remove('open'); window.__newLessonAfterSave = true; document.getElementById('btn-save-lesson').click(); });
    }
    m.classList.add('open');
  });
  // [4묶음] 수동 동기화 버튼 제거됨 (persistLocal -> 자동 저장으로 대체)
  function renderPastList(items) {
    const body = document.getElementById('past-list-body');
    if (!items.length) {
      body.innerHTML = `<div class="info-card">${escHtml(state.selectedClass)}반에 저장된 지난 차시가 아직 없습니다. [저장]을 누르면 자동으로 남습니다.</div>`;
      return;
    }
    body.innerHTML = items.slice().reverse().map((p, idx) => `
      <div class="info-card" style="margin-bottom:8px;">
        <div style="font-weight:800;">${escHtml(p.date || '')} · ${escHtml(p.period || '')} · ${escHtml(p.progress || '(진도 미입력)')}</div>
        <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;">
          <button class="tool-btn" onclick="window.__cbLoadPast(${items.length - 1 - idx}, 'ref')">👀 참고</button>
          <button class="tool-btn" onclick="window.__cbLoadPast(${items.length - 1 - idx}, 'cont')">➕ 이어쓰기</button>
          <button class="tool-btn active" onclick="window.__cbLoadPast(${items.length - 1 - idx}, 'edit')">✏️ 기록수정</button>
          <button class="tool-btn danger-tool" onclick="window.__cbDeletePast('${escHtml(p.lessonId || '')}')">🗑️ 삭제</button>
        </div>
      </div>`).join('');
  }
  window.__cbDeletePast = (lid) => {
    state.pastSessions = (state.pastSessions || []).filter(p => p.lessonId !== lid);
    persistLocal();
    renderPastList(state.pastSessions.filter(p => p.className === state.selectedClass));
    showToast('지난 차시 기록 삭제됨');
  };
  document.getElementById('btn-past-sessions').addEventListener('click', () => {
    const seen = new Set();
    state.pastSessions = (state.pastSessions || []).slice().reverse().filter(p => { const k = [p.date, p.className, p.period].join('|'); if (seen.has(k)) return false; seen.add(k); return true; }).reverse();
    persistLocal();
    const items = state.pastSessions.filter(p => p.className === state.selectedClass);
    renderPastList(items);
    document.getElementById('modal-past').classList.add('open');
    if (hasGasServer() || (state.gasUrl && state.apiToken)) { const srvBtn = document.getElementById('btn-past-server-load'); if (srvBtn) srvBtn.click(); }
  });
  document.getElementById('btn-past-server-load').addEventListener('click', () => {
    apiGet('list_past_sessions', { className: state.selectedClass }).then(r => {
      const items = (r && r.items) || [];
      if (!items.length) { showToast('서버에 저장된 지난 차시가 없습니다.'); return; }
      items.forEach(it => {
        const lid = it.lessonId || it.fileId;
        const exist = state.pastSessions.find(p => p.lessonId === lid || (it.fileId && p.fileId === it.fileId));
        if (exist) {
          if (it.fileId) exist.fileId = it.fileId;
        } else {
          state.pastSessions.push({
            fileId: it.fileId || '',
            lessonId: lid,
            date: it.date || '',
            className: state.selectedClass,
            period: it.period || '',
            progress: it.progress || '',
            noticeText: it.noticeText || it.noticePreview || ''
          });
        }
      });
      renderPastList(state.pastSessions.filter(p => p.className === state.selectedClass));
      showToast(`☁️ 서버 차시 ${items.length}건 불러옴`);
    }).catch(e => showToast('서버 차시 조회 실패: ' + e.message));
  });
  window.__cbLoadPast = async (index, mode) => {
    const items = (state.pastSessions || []).filter(p => p.className === state.selectedClass);
    const p = items[index];
    if (!p) return;
    if (p.fileId) {
      try {
        showToast('☁️ 지난 차시 전체 내용을 불러오는 중...');
        const rr = await apiGet('load_past_session', { fileId: p.fileId });
        const sess = (rr && rr.session) || null;
        if (sess) {
          if (sess.noticeText != null) p.noticeText = sess.noticeText;
          if (sess.progress != null) p.progress = sess.progress;
          if (sess.period) p.period = sess.period;
          if (sess.date) p.date = sess.date;
          if (sess.lessonId) p.lessonId = sess.lessonId;
          if (sess.studentStage && mode === 'edit') { deleteClassKeys(state.studentStage, state.selectedClass); Object.assign(state.studentStage, sess.studentStage); }
          if (sess.groupAssignments && mode === 'edit') { deleteClassKeys(state.groupAssignments, state.selectedClass); Object.assign(state.groupAssignments, sess.groupAssignments); }
          if (Array.isArray(sess.allScenesSnapshot) && sess.allScenesSnapshot.length) {
            state.scenes = sess.allScenesSnapshot;
            state.sceneIdx = 0;
            if (window.__cbRefreshBoard) window.__cbRefreshBoard();
          }
        }
      } catch (e) {
        showToast('서버 차시 상세 불러오기 실패: ' + e.message);
      }
    }
    state.todayProgress = p.progress || '';
    document.getElementById('today-progress-input').value = state.todayProgress;
    if (mode === 'ref') {
      setPrimaryNoticePlainText(p.noticeText || '');
      showToast('이전 차시 참고 불러오기 완료');
    } else if (mode === 'cont') {
      setPrimaryNoticePlainText((state.noticeText ? state.noticeText + '\n' : '') + (p.noticeText || ''));
      showToast('이전 차시 이어쓰기 불러오기 완료');
    } else {
      setPrimaryNoticePlainText(p.noticeText || '');
      state.lessonId = p.lessonId || state.lessonId;
      state.editingPast = p;
      document.getElementById('past-edit-banner-text').textContent = `⏪ 이전 차시 기록수정 중 (${p.date} ${p.period} · ${state.lessonId})`;
      document.getElementById('past-edit-banner').classList.add('open');
      showToast('이전 차시 기록수정 모드 활성화');
    }
    document.getElementById('modal-past').classList.remove('open');
    persistLocal(); applyWidgets();
  };
  document.getElementById('btn-exit-past-edit').addEventListener('click', () => {
    state.editingPast = null;
    state.lessonId = 'LSN_' + Date.now();
    document.getElementById('past-edit-banner').classList.remove('open');
    persistLocal(); applyWidgets();
  });
  // 7. 배치 메뉴 (수업 형태별 프리셋 + 현재 배치 저장 + 초기화)
  function renderSavedLayoutsMenu() {
    const box = document.getElementById('layout-saved-list');
    if (!box) return;
    box.innerHTML = '';
    (state.savedLayouts || []).forEach((item, idx) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:2px;';
      const btn = document.createElement('button');
      btn.className = 'wctx-item';
      btn.style.flex = '1';
      btn.innerHTML = `<span>⭐ ${escHtml(item.name)}</span>`;
      btn.addEventListener('click', () => {
        state.widgets = Object.assign(defaultWidgets(), JSON.parse(JSON.stringify(item.widgets || {})));
        persistLocal(); applyWidgets();
        document.getElementById('layout-menu-popup').classList.remove('open');
        showToast(`⊞ '${item.name}' 배치 적용됨`);
      });
      const del = document.createElement('button');
      del.className = 'wctx-item danger';
      del.style.width = 'auto';
      del.style.padding = '5px 7px';
      del.textContent = '×';
      del.title = '저장 배치 삭제';
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        state.savedLayouts.splice(idx, 1);
        persistLocal(); renderSavedLayoutsMenu();
      });
      row.appendChild(btn);
      row.appendChild(del);
      box.appendChild(row);
    });
  }
  function applyPresetLayout(kind) {
    const next = defaultWidgets();
    Object.values(next).forEach(c => { c.visible = false; c.maximized = false; c.minimized = false; });
    const ws = document.getElementById('workspace');
    const W = Math.max(600, ws.clientWidth || window.innerWidth);
    const H = Math.max(360, ws.clientHeight || (window.innerHeight - 100));
    if (kind === 'lecture') {
      next['w-board'] = Object.assign(next['w-board'], { visible: true, x: 10, y: 10, w: Math.round(W * 0.66), h: H - 20 });
      next['w-notice'] = Object.assign(next['w-notice'], { visible: true, x: Math.round(W * 0.66) + 20, y: 10, w: Math.round(W * 0.34) - 30, h: Math.round(H * 0.5) });
    } else if (kind === 'group') {
      next['w-groups'] = Object.assign(next['w-groups'], { visible: true, x: 10, y: 10, w: Math.round(W * 0.6), h: H - 20 });
      next['w-timer'] = Object.assign(next['w-timer'], { visible: true, x: Math.round(W * 0.6) + 20, y: 10, w: Math.round(W * 0.4) - 30, h: Math.round(H * 0.48) });
      next['w-notice'] = Object.assign(next['w-notice'], { visible: true, x: Math.round(W * 0.6) + 20, y: Math.round(H * 0.48) + 20, w: Math.round(W * 0.4) - 30, h: Math.round(H * 0.52) - 30 });
    } else if (kind === 'actcomm') {
      next['w-groups'] = Object.assign(next['w-groups'], { visible: true, x: 10, y: 10, w: Math.round(W * 0.58), h: H - 20 });
      next['w-comm'] = Object.assign(next['w-comm'], { visible: true, x: Math.round(W * 0.58) + 20, y: 10, w: Math.round(W * 0.42) - 30, h: H - 20 });
    } else if (kind === 'eval') {
      next['w-board'] = Object.assign(next['w-board'], { visible: true, x: 10, y: 10, w: Math.round(W * 0.54), h: H - 20 });
      next['w-picker'] = Object.assign(next['w-picker'], { visible: true, x: Math.round(W * 0.54) + 20, y: 10, w: Math.round(W * 0.46) - 30, h: Math.round(H * 0.46) });
      next['w-poll'] = Object.assign(next['w-poll'], { visible: true, x: Math.round(W * 0.54) + 20, y: Math.round(H * 0.46) + 20, w: Math.round(W * 0.46) - 30, h: Math.round(H * 0.54) - 30 });
    }
    state.widgets = next;
    persistLocal(); applyWidgets();
  }
  document.getElementById('btn-reset-layout').addEventListener('click', (e) => {
    e.stopPropagation();
    renderSavedLayoutsMenu();
    document.getElementById('layout-menu-popup').classList.toggle('open');
  });
  document.querySelectorAll('[data-layout-preset]').forEach(btn => btn.addEventListener('click', () => {
    applyPresetLayout(btn.dataset.layoutPreset);
    document.getElementById('layout-menu-popup').classList.remove('open');
    showToast('⊞ 수업 형태 배치 적용됨');
  }));
  document.getElementById('btn-layout-save-cur').addEventListener('click', () => {
    const name = prompt('현재 위젯 배치 이름을 입력하세요 (예: 토론 수업, 국어 독서):', '');
    if (!name || !name.trim()) return;
    if (!Array.isArray(state.savedLayouts)) state.savedLayouts = [];
    state.savedLayouts.push({ id: 'lay_' + Date.now(), name: name.trim(), widgets: JSON.parse(JSON.stringify(state.widgets)) });
    persistLocal(); renderSavedLayoutsMenu();
    showToast(`💾 '${name.trim()}' 배치 저장됨`);
  });
  document.getElementById('btn-layout-reset-do').addEventListener('click', () => {
    state.widgets = defaultWidgets();
    persistLocal(); applyWidgets();
    document.getElementById('layout-menu-popup').classList.remove('open');
    showToast('⊞ 기본 배치로 초기화됨');
  });
  document.addEventListener('pointerdown', (e) => {
    const lm = document.getElementById('layout-menu-popup');
    if (lm && lm.classList.contains('open') && !e.target.closest('#layout-menu-popup') && !e.target.closest('#btn-reset-layout')) {
      lm.classList.remove('open');
    }
  });
  // === 모달 & 설정 & 학반 복사 & 시트 명렬 양방향 연동 ===
  document.querySelectorAll('.close-modal').forEach(b => {
    b.addEventListener('click', () => b.closest('.modal-backdrop').classList.remove('open'));
  });
  document.querySelectorAll('.settings-tab-btn').forEach(btn => btn.addEventListener('click', () => {
    const tab = btn.dataset.stab;
    document.querySelectorAll('.settings-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.settings-pane').forEach(p => p.classList.toggle('active', p.id === 'stab-' + tab));
  }));
  document.getElementById('btn-pin-clear').addEventListener('click', () => {
    state.teacherPin = '';
    document.getElementById('setting-pin-input').value = '';
    persistLocal();
    showToast('🔓 교사 PIN 해제됨');
  });
  const sttKeyToggleBtn = document.getElementById('btn-stt-key-toggle');
  if (sttKeyToggleBtn) {
    sttKeyToggleBtn.addEventListener('click', () => {
      const inp = document.getElementById('setting-stt-key');
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      sttKeyToggleBtn.textContent = show ? '🙈 가리기' : '👁️ 보기';
    });
  }
  const openSettingsModal = () => {
    document.getElementById('setting-gas-url').value = state.gasUrl || '';
    document.getElementById('setting-api-token').value = state.apiToken || '';
    document.getElementById('setting-rosters-text').value = Object.entries(state.rosters).map(([k, arr]) => `${k}: ${arr.join(', ')}`).join('\n');
    document.getElementById('setting-pin-input').value = state.teacherPin || '';
    document.getElementById('setting-stt-provider').value = ['gemini','groq','none'].includes(state.sttProvider) ? state.sttProvider : 'gemini';
    const sttKeyIn = document.getElementById('setting-stt-key');
    if (sttKeyIn) { sttKeyIn.value = state.sttApiKey || ''; sttKeyIn.type = 'password'; }
    const sttToggleBtn = document.getElementById('btn-stt-key-toggle');
    if (sttToggleBtn) sttToggleBtn.textContent = '👁️ 보기';
    const copySrc = document.getElementById('copy-src-class');
    copySrc.innerHTML = Object.keys(state.rosters).map(k => `<option value="${escHtml(k)}">${escHtml(k)}반</option>`).join('');
    copySrc.value = state.selectedClass;
    const sl = document.getElementById('setting-schedule-list');
    sl.innerHTML = '';
    state.schedule.forEach((r, idx) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:6px;font-size:12px;';
      row.innerHTML = `<span style="width:46px;font-weight:800;">${escHtml(r.period)}</span>
        <input class="tool-btn" data-s="${idx}" value="${escHtml(r.start)}" style="width:64px;" /> ~
        <input class="tool-btn" data-e="${idx}" value="${escHtml(r.end)}" style="width:64px;" />`;
      sl.appendChild(row);
    });
    if (typeof refreshRemoteSettingsUI === 'function') refreshRemoteSettingsUI();
    document.getElementById('modal-settings').classList.add('open');
  };
  document.getElementById('btn-settings').addEventListener('click', () => {
    if (!state.teacherPin) { openSettingsModal(); return; }
    const inp = document.getElementById('settings-pin-input');
    if (inp) inp.value = '';
    document.getElementById('modal-settings-pin').classList.add('open');
    setTimeout(() => { if (inp) inp.focus(); }, 50);
  });
  const closeSettingsPin = () => {
    document.getElementById('modal-settings-pin').classList.remove('open');
    const inp = document.getElementById('settings-pin-input');
    if (inp) inp.value = '';
  };
  const submitSettingsPin = () => {
    const inp = document.getElementById('settings-pin-input');
    const entered = inp ? inp.value.trim() : '';
    if (entered !== state.teacherPin) {
      showToast('PIN 번호가 일치하지 않습니다.');
      if (inp) { inp.value = ''; inp.focus(); }
      return;
    }
    closeSettingsPin();
    openSettingsModal();
  };
  document.getElementById('btn-settings-pin-ok').addEventListener('click', submitSettingsPin);
  document.getElementById('btn-settings-pin-cancel').addEventListener('click', closeSettingsPin);
  document.getElementById('settings-pin-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitSettingsPin(); }
    if (e.key === 'Escape') closeSettingsPin();
  });
  document.getElementById('modal-settings-pin').addEventListener('pointerdown', (e) => {
    if (e.target && e.target.id === 'modal-settings-pin') closeSettingsPin();
  });
  document.getElementById('btn-copy-class').addEventListener('click', () => {
    const src = document.getElementById('copy-src-class').value;
    const dst = document.getElementById('copy-dst-class').value.trim();
    if (!src || !dst) { showToast('복사할 새 학반 이름을 입력하세요.'); return; }
    state.rosters[dst] = (state.rosters[src] || []).slice();
    state.classLayouts[dst] = JSON.parse(JSON.stringify(state.classLayouts[src] || state.widgets));
    document.getElementById('setting-rosters-text').value = Object.entries(state.rosters).map(([k, arr]) => `${k}: ${arr.join(', ')}`).join('\n');
    rebuildClassSelect();
    persistLocal();
    showToast(`📋 ${src}반 → ${dst}반 복사 완료`);
  });
  document.getElementById('btn-rosters-pull').addEventListener('click', () => {
    apiGet('get_rosters', {}).then(r => {
      const ros = (r && r.rosters) || {};
      const next = {};
      Object.keys(ros).forEach(cls => {
        const key = normalizeRosterClassName(cls);
        if (!key) return;
        next[key] = (ros[cls] || []).map(s => ((s.id ? s.id + ' ' : '') + (s.name || '')).trim()).filter(Boolean);
      });
      if (!Object.keys(next).length) { showToast('시트에 저장된 명렬이 없습니다.'); return; }
      state.rosters = next;
      if (!state.rosters[state.selectedClass]) state.selectedClass = Object.keys(state.rosters)[0];
      document.getElementById('setting-rosters-text').value = Object.entries(state.rosters).map(([k, arr]) => `${k}: ${arr.join(', ')}`).join('\n');
      const copySrc = document.getElementById('copy-src-class');
      if (copySrc) {
        copySrc.innerHTML = Object.keys(state.rosters).map(k => `<option value="${escHtml(k)}">${escHtml(k)}반</option>`).join('');
        copySrc.value = state.selectedClass;
      }
      rebuildClassSelect(); persistLocal();
      renderRoster(); renderAttendance(); renderComm(); renderPickerExcludePanel(); refreshVoiceStudentSelect(); refreshQr();
      showToast('☁️ 시트 명렬 불러오기 완료');
    }).catch(e => showToast('명렬 불러오기 실패: ' + e.message));
  });
  document.getElementById('btn-rosters-push').addEventListener('click', () => {
    const out = {};
    Object.entries(state.rosters).forEach(([cls, arr]) => {
      out[cls] = arr.map(s => { const p = s.split(' '); return { id: p[0] || '', name: p.slice(1).join(' ') || s }; });
    });
    apiPost('save_rosters', { rosters: out })
      .then(() => showToast('☁️ 시트에 명렬 저장 완료'))
      .catch(e => showToast('명렬 저장 실패: ' + e.message));
  });
  document.getElementById('btn-save-settings').addEventListener('click', () => {
    state.gasUrl = document.getElementById('setting-gas-url').value.trim();
    localStorage.setItem('cb_v4_gas_url', state.gasUrl);
    state.apiToken = document.getElementById('setting-api-token').value.trim();
    localStorage.setItem('cb_v4_api_token', state.apiToken);
    const pinVal = document.getElementById('setting-pin-input').value.trim();
    if (pinVal && !state.teacherPin) {
      alert('🔒 PIN 최초 설정 안내\n\nPIN은 이 기기의 브라우저에만 저장됩니다.\nPIN을 잊어버리면 브라우저의 사이트 저장 데이터를 지워야 잠금이 풀리며, 이때 기기에 저장된 설정도 함께 초기화됩니다.');
    }
    if (pinVal) state.teacherPin = pinVal;
    state.sttProvider = document.getElementById('setting-stt-provider').value || 'none';
    state.sttApiKey = document.getElementById('setting-stt-key').value.trim();
    localStorage.setItem('cb_v4_stt_provider', state.sttProvider);
    localStorage.setItem('cb_v4_stt_key', state.sttApiKey);
    if (typeof renderVoiceNotes === 'function') renderVoiceNotes();
    const lines = document.getElementById('setting-rosters-text').value.split('\n');
    const nextRosters = {};
    lines.forEach(line => {
      const idx = line.indexOf(':');
      if (idx > -1) {
        const cls = normalizeRosterClassName(line.slice(0, idx));
        const names = line.slice(idx + 1).split(',').map(s => s.trim()).filter(Boolean);
        if (cls && names.length) nextRosters[cls] = names;
      }
    });
    if (Object.keys(nextRosters).length) {
      state.rosters = nextRosters;
      if (!state.rosters[state.selectedClass]) state.selectedClass = Object.keys(state.rosters)[0];
      rebuildClassSelect();
    }
    state.schedule.forEach((r, idx) => {
      const s = document.querySelector(`[data-s="${idx}"]`);
      const e = document.querySelector(`[data-e="${idx}"]`);
      if (s) r.start = s.value.trim();
      if (e) r.end = e.value.trim();
    });
    persistLocal();
    renderRoster(); renderAttendance(); renderComm(); renderPickerExcludePanel(); refreshVoiceStudentSelect(); refreshQr();
    if (typeof refreshRemoteSettingsUI === 'function') refreshRemoteSettingsUI();
    document.getElementById('modal-settings').classList.remove('open');
    showToast('⚙️ 설정 저장 완료');
  });
  // === 저장 모달 ===
  document.getElementById('btn-save-lesson').addEventListener('click', () => {
    const list = getRosterList();
    const prog = document.getElementById('today-progress-input').value.trim() || '(미입력)';
    const dateStr = new Date().toISOString().slice(0, 10);
    const sceneNotes = (state.scenes || []).map((sc, i) => {
      const pages = (Array.isArray(sc.pages) && sc.pages.length) ? sc.pages : [sc];
      return pages.map((pg, j) => {
        const tbs = (pg.textBoxes || []).map(t => t.text).filter(Boolean).join(' / ');
        return `  - [수업화면 ${i + 1} · 판서 ${j + 1}] 획 ${(pg.strokes || []).length}개${tbs ? ' · 글상자: ' + tbs : ''}`;
      }).join('\n');
    }).join('\n');
    const md = [
      `# ${state.selectedClass}반 수업 기록 (${dateStr} · ${state.selectedPeriod})`,
      `- 수업ID: ${state.lessonId}`,
      `- 진도: ${prog}`,
      `- 수업 안내:\n${getAllNoticesPlainText() || state.noticeText || ''}`,
      `- 수업 화면(${(state.scenes || []).length}개):\n${sceneNotes}`,
      `- 설문 참여: ${(state.pollVotes || []).length}명`,
      `- 발표 뽑기: ${(state.pickedList || []).join(', ') || '(없음)'}`,
      `- 긍정 소통: ${(state.commMessages || []).length}건`,
      `- 음성/관찰 메모: ${(state.voiceNotes || []).length}건`,
      `- 명렬 수: ${list.length}명`
    ].join('\n');
    document.getElementById('save-meta-line').textContent = `${state.selectedClass}반 · ${state.selectedPeriod} · ${state.lessonId}`;
    document.getElementById('save-md-preview').value = md;
    document.getElementById('modal-save').classList.add('open');
  });
  document.getElementById('btn-download-md').addEventListener('click', () => {
    const text = document.getElementById('save-md-preview').value;
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${new Date().toISOString().slice(0, 10)}_${state.selectedClass}_${state.selectedPeriod}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  });
  document.getElementById('btn-send-gas').addEventListener('click', async (ev) => {
    const __btn = ev.currentTarget; const __orig = __btn.textContent;
    __btn.disabled = true; __btn.textContent = '⏳ 전송 중... (수십 초 걸릴 수 있어요)';
    showToast('☁️ 드라이브·시트로 전송 중...');
    let __ok = false; try { await __sendGasInner(); __ok = true; } catch (e) { showToast('전송 실패: ' + e.message); } finally { __btn.disabled = false; __btn.textContent = __orig; if (__ok && window.__newLessonAfterSave) { window.__newLessonAfterSave = false; document.getElementById('modal-save').classList.remove('open'); if (window.__resetForNewLesson) window.__resetForNewLesson(); } }
  });
  async function __sendGasInner() {
    const modeOpt = document.querySelector('input[name="saveModeOpt"]:checked');
    const overwrite = !(modeOpt && modeOpt.value === 'new');
    if (!overwrite) state.lessonId = 'LSN_' + Date.now();
    const list = getRosterList();
    const prog = document.getElementById('today-progress-input').value.trim();
    const dateStr = new Date().toISOString().slice(0, 10);
    let boardPages = []; try { boardPages = window.__cbExportAllScenes ? window.__cbExportAllScenes() : []; } catch (e) { boardPages = []; }
    if (!Array.isArray(state.pastSessions)) state.pastSessions = [];
    const existingIdx = state.pastSessions.findIndex(p => p.lessonId === state.lessonId);
    const snap = {
      lessonId: state.lessonId, date: dateStr, className: state.selectedClass,
      period: state.selectedPeriod, progress: prog, noticeText: state.noticeText,
      allScenesSnapshot: JSON.parse(JSON.stringify(state.scenes || []))
    };
    state.pastSessions = state.pastSessions.filter(p => !(p.date === snap.date && p.className === snap.className && p.period === snap.period));
    state.pastSessions.push(snap);
    persistLocal();

    const clsFbs = (state.feedbacks || []).filter(f => f.className === state.selectedClass);
    const processRows = list.map(stu => {
      const parts = stu.split(' ');
      const id = parts[0] || '';
      const name = parts.slice(1).join(' ') || stu;
      const key = state.selectedClass + '_' + stu;
      const grpNo = state.groupAssignments[key];
      const groupName = grpNo ? (grpNo + '조') : '';
      const gStage = grpNo ? String(state.groupStage[state.selectedClass + '_G' + grpNo] || 0) : '';
      const stuFbs = clsFbs.filter(f => f.targetType === 'student' && f.targetName === stu && f.visibility !== 'private').map(f => f.text).join(' | ');
      const grpFbs = groupName ? clsFbs.filter(f => f.targetType === 'group' && f.targetName === groupName).map(f => f.text).join(' | ') : '';
      const privMemos = clsFbs.filter(f => f.targetName === stu && f.visibility === 'private').map(f => f.text).join(' | ');
      const voiceMatch = (state.voiceNotes || []).find(v => v.text && (v.text.includes(id) || v.text.includes(name)) && v.driveUrl);
      return {
        id, name,
        attendance: (state.attendanceMap[key] || '출석') + ((state.attendanceMemo && state.attendanceMemo[key]) ? `(${state.attendanceMemo[key]})` : ''),
        groupName,
        groupStage: gStage,
        studentStage: String(state.studentStage[key] || 0),
        studentFeedback: stuFbs,
        groupFeedback: grpFbs,
        privateMemo: privMemos,
        picked: state.pickedList.includes(stu) ? 'O' : '',
        comm: (state.commStats && state.commStats[key]) ? `보냄:${state.commStats[key].sent || 0}/받음:${state.commStats[key].recv || 0}` : '',
        worksheetUrl: (state.worksheetLinks && state.worksheetLinks[key]) || '',
        voiceUrl: voiceMatch ? voiceMatch.driveUrl : ''
      };
    });
    try {
      await apiPost('save_lesson', {
        lessonId: state.lessonId, overwrite, date: dateStr,
        className: state.selectedClass, period: state.selectedPeriod,
        progress: prog, markdown: document.getElementById('save-md-preview').value,
        boardPages, processRows
      });
      await apiPost('save_past_session', { className: state.selectedClass, session: snap }).catch(() => {});
      document.getElementById('modal-save').classList.remove('open');
      showToast('☁️ 구글 드라이브(모든 화면)·누적시트(18컬럼) 전송 완료!');
    } catch (e) {
      document.getElementById('modal-save').classList.remove('open');
      showToast('로컬 아카이브에 저장됨 (' + e.message + ')');
    }
  }
  // === 전역 실행취소·다시실행 통합 (하단 독 버튼 + Ctrl+Z / Ctrl+Y) ===
  const globalUndoStack = [];
  const globalRedoStack = [];
  function updateUndoRedoButtons() {
    const uBtn = document.getElementById('btn-global-undo');
    const rBtn = document.getElementById('btn-global-redo');
    if (uBtn) uBtn.classList.toggle('disabled-dim', globalUndoStack.length === 0);
    if (rBtn) rBtn.classList.toggle('disabled-dim', globalRedoStack.length === 0);
  }
  function pushGlobalUndo(action) {
    globalUndoStack.push(action);
    if (globalUndoStack.length > 50) globalUndoStack.shift();
    globalRedoStack.length = 0;
    updateUndoRedoButtons();
  }
  function performGlobalUndo() {
    const act = globalUndoStack.pop();
    if (!act || !act.undo) { showToast('되돌릴 작업이 없습니다.'); updateUndoRedoButtons(); return; }
    act.undo();
    globalRedoStack.push(act);
    persistLocal();
    updateUndoRedoButtons();
    showToast('↩️ 실행취소: ' + (act.label || ''));
  }
  function performGlobalRedo() {
    const act = globalRedoStack.pop();
    if (!act || !act.redo) { showToast('다시 실행할 작업이 없습니다.'); updateUndoRedoButtons(); return; }
    act.redo();
    globalUndoStack.push(act);
    persistLocal();
    updateUndoRedoButtons();
    showToast('↪️ 다시실행: ' + (act.label || ''));
  }
  window.__cbPushUndo = pushGlobalUndo;
  document.getElementById('btn-global-undo').addEventListener('click', performGlobalUndo);
  document.getElementById('btn-global-redo').addEventListener('click', performGlobalRedo);
  updateUndoRedoButtons();

  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (document.activeElement && document.activeElement.isContentEditable)) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) {
      e.preventDefault();
      performGlobalUndo();
    } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
      e.preventDefault();
      performGlobalRedo();
    }
  });

  // === 14. 교사 폰 원격 제어 (1단계: 독립 PeerJS 호스트 · 1회 연결 · 화이트리스트 · 잠금 보호) ===
  const REMOTE_CMD_WHITELIST = new Set([
    'scene_prev', 'scene_next', 'page_prev', 'page_next',
    'timer_toggle', 'timer_add', 'timer_set', 'timer_full', 'timer_reset', 'state_req',
    'board_stroke_live', 'board_stroke_commit', 'board_clear', 'board_undo',
    'open_cam', 'open_voice', 'remote_voice_send'
  ]);
  function isMobileAppMode() {
    const m = String(GAS_PARAMS.mode || '').toLowerCase();
    return ['student', 'poll', 'voice', 'cam', 'media', 'teacher', 'remote'].includes(m);
  }
  function safeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || !a.length || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
    return diff === 0;
  }

  let remotePeerHost = null;
  let activeRemoteConn = null;
  let activeRemoteDeviceId = '';
  let remoteHostStatus = { kind: 'init', text: '원격 제어 준비 중...' };
  let remoteCodeVisible = false;
  let remoteLastCmdSig = '';
  let remoteLastCmdAt = 0;
  const remoteSeenReqIds = new Set();

  function buildRemoteState() {
    const bInfo = (window.__cbRemoteBoard && window.__cbRemoteBoard.getInfo)
      ? window.__cbRemoteBoard.getInfo()
      : { sceneIdx: state.sceneIdx || 0, sceneCount: (state.scenes || []).length || 1, pageIdx: 0, pageCount: 1 };
    const tCfg = state.widgets && state.widgets['w-timer'];
    return {
      boardName: (remoteHostCfg && remoteHostCfg.name) || '교실 칠판 1',
      className: state.selectedClass || '',
      sceneIdx: bInfo.sceneIdx,
      sceneCount: bInfo.sceneCount,
      pageIdx: bInfo.pageIdx,
      pageCount: bInfo.pageCount,
      timerMode,
      timerSec,
      swSec,
      timerRunning: !!timerRunning,
      timerFull: !!(tCfg && tCfg.visible && tCfg.maximized),
      locked: !!state.isLocked
    };
  }
  function pushRemoteState() {
    if (activeRemoteConn && activeRemoteConn.open) {
      try { activeRemoteConn.send({ type: 'state', state: buildRemoteState() }); } catch (_) {}
    }
  }
  window.__cbRemoteNotify = pushRemoteState;

  function updateRemoteTopbarBadge() {
    const badge = document.getElementById('remote-conn-badge');
    if (badge) badge.style.display = (activeRemoteConn && activeRemoteConn.open) ? 'inline-flex' : 'none';
  }
  function buildRemotePairUrl(cfg) {
    return buildTeacherUnifiedQrUrl('remote', cfg);
  }
  function refreshRemoteSettingsUI() {
    if (!remoteHostCfg) remoteHostCfg = getOrCreateRemoteHostConfig();
    const nameInp = document.getElementById('setting-remote-name');
    if (nameInp) nameInp.value = remoteHostCfg.name || '교실 칠판 1';

    const stBox = document.getElementById('remote-host-status-box');
    if (stBox) {
      const connected = !!(activeRemoteConn && activeRemoteConn.open);
      const clsName = connected ? 'ok' : (remoteHostStatus.kind === 'ready' ? 'wait' : (remoteHostStatus.kind.startsWith('error') ? 'err' : 'wait'));
      const txt = connected
        ? `🟢 교사 폰 연결됨 (${remoteHostCfg.name})`
        : remoteHostStatus.text;
      stBox.className = 'remote-status-card ' + clsName;
      stBox.textContent = txt;
    }

    const hintEl = document.getElementById('remote-unconfig-hint');
    if (hintEl) {
      const missing = [];
      if (!state.apiToken) missing.push('백엔드 API 토큰');
      const isDefaultOnly = Object.keys(state.rosters || {}).every(k => Object.prototype.hasOwnProperty.call(DEFAULT_ROSTERS, k)) &&
        Object.keys(state.rosters || {}).length === Object.keys(DEFAULT_ROSTERS).length;
      if (isDefaultOnly) missing.push('시트 명렬');
      if (!state.teacherPin) missing.push('교사 잠금 PIN');
      if (missing.length) {
        hintEl.innerHTML = `💡 <b>처음 켠 칠판 안내:</b> 폰 원격 제어(화면·판서·타이머)는 <b>토큰·명렬·PIN 설정 전에도 바로 작동</b>합니다.<br>아직 설정되지 않은 항목: <b>${escHtml(missing.join(', '))}</b> (수업 저장·명렬·화면 잠금 사용 시 각 탭에서 설정하세요.)`;
      } else {
        hintEl.innerHTML = '✅ 칠판 기본 설정(토큰·명렬·PIN)이 모두 준비되어 있습니다.';
      }
    }

    const codeEl = document.getElementById('remote-pair-code-text');
    const toggleBtn = document.getElementById('btn-remote-toggle-code');
    const rawCode = `${remoteHostCfg.id}:${remoteHostCfg.key}`;
    if (codeEl) {
      codeEl.dataset.rawCode = rawCode;
      codeEl.textContent = remoteCodeVisible
        ? rawCode
        : `🔒 연결 코드 숨김 (${remoteHostCfg.id.slice(0, 10)}… · 키 32자 숨김 — QR 촬영 또는 [코드 복사] 사용)`;
    }
    if (toggleBtn) toggleBtn.textContent = remoteCodeVisible ? '🙈 숨기기' : '👁️ 코드 보기';

    const qrImg = document.getElementById('remote-pair-qr');
    if (qrImg) {
      renderQrLocal('remote-pair-qr', buildRemotePairUrl(remoteHostCfg), 160);
    }
  }

  function executeRemoteCommand(msg) {
    const reqId = String(msg.reqId || '');
    const cmd = String(msg.cmd || '');
    const sec = Number(msg.sec || 0);

    if (!REMOTE_CMD_WHITELIST.has(cmd)) {
      return { ok: false, cmd, reqId, error: '허용되지 않은 명령입니다.', state: buildRemoteState() };
    }
    if (cmd === 'state_req') {
      return { ok: true, cmd, reqId, message: '상태 동기화됨', state: buildRemoteState() };
    }
    if (state.isLocked) {
      return { ok: false, cmd, reqId, locked: true, error: '칠판이 잠겨 있어 원격 명령을 실행하지 않았습니다.', state: buildRemoteState() };
    }

    const now = Date.now();
    const sig = cmd + ':' + sec;
    const isStreamCmd = (cmd === 'board_stroke_live' || cmd === 'board_stroke_commit');
    if ((reqId && remoteSeenReqIds.has(reqId)) || (!isStreamCmd && sig === remoteLastCmdSig && (now - remoteLastCmdAt) < 500)) {
      return { ok: false, cmd, reqId, duplicate: true, message: '중복 신호 무시됨', state: buildRemoteState() };
    }
    remoteLastCmdSig = sig;
    remoteLastCmdAt = now;
    if (reqId) {
      remoteSeenReqIds.add(reqId);
      if (remoteSeenReqIds.size > 100) {
        const first = remoteSeenReqIds.values().next().value;
        remoteSeenReqIds.delete(first);
      }
    }

    const ensureTimerVisible = () => {
      const cfg = state.widgets['w-timer'];
      if (cfg && !cfg.visible) {
        cfg.visible = true;
        cfg.minimized = false;
        bringToFront('w-timer');
        persistLocal();
        applyWidgets();
      }
    };

    if (cmd === 'scene_prev') {
      const r = window.__cbRemoteBoard ? window.__cbRemoteBoard.scenePrev() : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'scene_next') {
      const r = window.__cbRemoteBoard ? window.__cbRemoteBoard.sceneNextNoCreate() : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'page_prev') {
      const r = window.__cbRemoteBoard ? window.__cbRemoteBoard.pagePrev() : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'page_next') {
      const r = window.__cbRemoteBoard ? window.__cbRemoteBoard.pageNext() : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'timer_toggle') {
      ensureTimerVisible();
      document.getElementById('btn-timer-toggle').click();
      return { ok: true, cmd, reqId, message: timerRunning ? '타이머 시작' : '타이머 일시정지', state: buildRemoteState() };
    }
    if (cmd === 'timer_add') {
      if (sec !== 30 && sec !== 60) {
        return { ok: false, cmd, reqId, error: '허용되지 않은 시간 추가 값입니다.', state: buildRemoteState() };
      }
      ensureTimerVisible();
      const btn = document.querySelector(`[data-add-sec="${sec}"]`);
      if (btn) btn.click();
      else { timerSec = Math.max(0, timerSec + sec); renderTimer(); }
      return { ok: true, cmd, reqId, message: sec === 60 ? '+1분 추가' : '+30초 추가', state: buildRemoteState() };
    }
    if (cmd === 'timer_set') {
      if (![60, 180, 300].includes(sec)) {
        return { ok: false, cmd, reqId, error: '허용되지 않은 빠른 설정 값입니다.', state: buildRemoteState() };
      }
      ensureTimerVisible();
      const btn = document.querySelector(`[data-set-sec="${sec}"]`);
      if (btn) btn.click();
      else { timerMode = 'timer'; timerRunning = false; clearInterval(timerInterval); timerSec = sec; renderTimer(); }
      return { ok: true, cmd, reqId, message: `${Math.round(sec / 60)}분 설정`, state: buildRemoteState() };
    }
    if (cmd === 'timer_full') {
      ensureTimerVisible();
      document.getElementById('btn-timer-full').click();
      return { ok: true, cmd, reqId, message: '타이머 전체화면 전환', state: buildRemoteState() };
    }
    if (cmd === 'timer_reset') {
      ensureTimerVisible();
      document.getElementById('btn-timer-reset').click();
      return { ok: true, cmd, reqId, message: '타이머 초기화', state: buildRemoteState() };
    }

    if (cmd === 'board_stroke_live') {
      const r = (window.__cbRemoteBoard && window.__cbRemoteBoard.liveStroke)
        ? window.__cbRemoteBoard.liveStroke(msg.payload)
        : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'board_stroke_commit') {
      const r = (window.__cbRemoteBoard && window.__cbRemoteBoard.commitStroke)
        ? window.__cbRemoteBoard.commitStroke(msg.payload)
        : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'board_clear') {
      const r = (window.__cbRemoteBoard && window.__cbRemoteBoard.clearBoard)
        ? window.__cbRemoteBoard.clearBoard()
        : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'board_undo') {
      const r = (window.__cbRemoteBoard && window.__cbRemoteBoard.undoBoard)
        ? window.__cbRemoteBoard.undoBoard()
        : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'open_cam') {
      const cCfg = state.widgets['w-cam'];
      if (cCfg) {
        cCfg.visible = true;
        cCfg.minimized = false;
        bringToFront('w-cam');
        persistLocal();
        applyWidgets();
      }
      const peerBtn = document.getElementById('btn-cam-peer');
      if (peerBtn) peerBtn.click();
      const readyId = (peerHost && !peerHost.destroyed && peerHost.id) ? peerHost.id : '';
      showToast('📡 리모컨 요청으로 실물화상기 위젯이 열렸습니다.');
      return { ok: true, cmd, reqId, camPeerId: readyId, message: '칠판 화상기 실행됨', state: buildRemoteState() };
    }
    if (cmd === 'open_voice') {
      const vCfg = state.widgets['w-voice'];
      if (vCfg) {
        vCfg.visible = true;
        vCfg.minimized = false;
        bringToFront('w-voice');
        persistLocal();
        applyWidgets();
      }
      if (typeof syncRemoteVoices === 'function') syncRemoteVoices(false);
      showToast('🎙️ 리모컨 요청으로 음성 위젯이 열렸습니다.');
      return { ok: true, cmd, reqId, message: '칠판 음성 위젯 열림', state: buildRemoteState() };
    }
    if (cmd === 'remote_voice_send') {
      const vCfg = state.widgets['w-voice'];
      if (vCfg) {
        vCfg.visible = true;
        vCfg.minimized = false;
        bringToFront('w-voice');
        persistLocal();
        applyWidgets();
      }
      const p = msg.payload || {};
      const b64 = String(p.audioBase64 || '');
      const mime = String(p.audioMime || 'audio/webm');
      const rawTxt = String(p.text || '').trim();
      const note = {
        scope: 'public',
        ai: 'remote',
        targetName: '교사 리모컨',
        text: rawTxt || (b64 ? '🤖 교사 리모컨 음성 전사 중...' : '(빈 음성)'),
        driveUrl: ''
      };
      state.voiceNotes.push(note);
      persistLocal();
      renderVoiceNotes();
      showToast('🎙️ 리모컨 음성이 칠판에 도착했습니다.');
      if (b64) {
        const player = document.getElementById('voice-audio-player');
        if (player) {
          player.src = 'data:' + mime + ';base64,' + b64;
          player.style.display = 'block';
        }
        if (state.sttApiKey && state.sttProvider !== 'none' && typeof transcribeAudioOnTeacher === 'function') {
          transcribeAudioOnTeacher(b64, mime).then(res => {
            if (res && res.text) {
              note.text = res.text;
              note.ai = res.provider || state.sttProvider || 'gemini';
              note.transcribed = true;
            } else {
              note.text = rawTxt || '[리모컨 음성 녹음됨]';
              note.transcribeErr = (res && res.error) || '';
            }
            persistLocal();
            renderVoiceNotes();
          }).catch(() => {});
        } else {
          note.text = rawTxt || '[리모컨 음성 녹음됨]';
          persistLocal();
          renderVoiceNotes();
        }
      }
      return { ok: true, cmd, reqId, message: '칠판 음성 위젯에 반영됨', state: buildRemoteState() };
    }

    return { ok: false, cmd, reqId, error: '허용되지 않은 명령입니다.', state: buildRemoteState() };
  }

  function disconnectActiveRemote(reasonMsg) {
    if (activeRemoteConn) {
      const oldConn = activeRemoteConn;
      activeRemoteConn = null;
      activeRemoteDeviceId = '';
      try {
        if (oldConn.open && reasonMsg) oldConn.send({ type: 'kicked', message: reasonMsg });
      } catch (_) {}
      setTimeout(() => { try { oldConn.close(); } catch (_) {} }, 120);
    }
    updateRemoteTopbarBadge();
    refreshRemoteSettingsUI();
  }

  let remoteHostLibTimer = null;
  function startRemoteHost(forceRestart) {
    if (isMobileAppMode()) return;
    if (!remoteHostCfg) remoteHostCfg = getOrCreateRemoteHostConfig();
    if (forceRestart && remotePeerHost) {
      disconnectActiveRemote('칠판 원격 연결이 초기화되었습니다.');
      try { remotePeerHost.destroy(); } catch (_) {}
      remotePeerHost = null;
    }
    if (remotePeerHost && !remotePeerHost.destroyed) return;

    if (typeof window.Peer !== 'function') {
      remoteHostStatus = { kind: 'waiting_lib', text: '⏳ PeerJS 연결 라이브러리 불러오는 중...' };
      refreshRemoteSettingsUI();
      clearTimeout(remoteHostLibTimer);
      let tries = 0;
      const waitLib = () => {
        tries++;
        if (typeof window.Peer === 'function') { startRemoteHost(false); return; }
        if (tries >= 35) {
          remoteHostStatus = { kind: 'error_network', text: '⚠️ 네트워크 차단 의심: PeerJS 라이브러리를 불러오지 못했습니다. (학교 방화벽 또는 인터넷 확인)' };
          refreshRemoteSettingsUI();
          return;
        }
        remoteHostLibTimer = setTimeout(waitLib, 300);
      };
      remoteHostLibTimer = setTimeout(waitLib, 300);
      return;
    }

    remoteHostStatus = { kind: 'connecting', text: '⏳ 원격 제어 대기 서버 연결 중...' };
    refreshRemoteSettingsUI();

    try {
      const peer = new window.Peer(remoteHostCfg.id);
      remotePeerHost = peer;

      peer.on('open', () => {
        if (remotePeerHost !== peer) return;
        remoteHostStatus = { kind: 'ready', text: `🟡 대기 중 — 폰에서 제어 화면을 열면 자동 연결됩니다 (${remoteHostCfg.name})` };
        refreshRemoteSettingsUI();
      });

      peer.on('connection', (conn) => {
        if (remotePeerHost !== peer) { try { conn.close(); } catch (_) {} return; }
        let authed = false;
        const authTimer = setTimeout(() => {
          if (!authed) {
            try { conn.send({ type: 'auth_err', reason: 'timeout', message: '인증 시간이 초과되었습니다.' }); } catch (_) {}
            setTimeout(() => { try { conn.close(); } catch (_) {} }, 120);
          }
        }, 6000);

        const rejectAndClose = (reason, message) => {
          clearTimeout(authTimer);
          const sendAndClose = () => {
            try { conn.send({ type: 'auth_err', reason, message }); } catch (_) {}
            setTimeout(() => { try { conn.close(); } catch (_) {} }, 180);
          };
          if (conn.open) sendAndClose();
          else conn.on('open', sendAndClose);
        };

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          if (!authed) {
            if (msg.type !== 'auth') {
              rejectAndClose('invalid_key', '인증이 필요합니다.');
              return;
            }
            if (!safeEqual(String(msg.key || ''), remoteHostCfg.key)) {
              rejectAndClose('invalid_key', '연결 키가 다릅니다. 칠판 설정에서 다시 연결해 주세요.');
              return;
            }
            const incomingDevId = String(msg.deviceId || '').trim();
            if (activeRemoteConn && activeRemoteConn.open && activeRemoteConn !== conn) {
              if (incomingDevId && activeRemoteDeviceId && incomingDevId === activeRemoteDeviceId) {
                const oldConn = activeRemoteConn;
                activeRemoteConn = null;
                try { oldConn.close(); } catch (_) {}
              } else {
                rejectAndClose('already_connected', '이미 다른 교사 폰이 연결되어 있습니다. (동시 1대 제한)');
                return;
              }
            }
            authed = true;
            clearTimeout(authTimer);
            activeRemoteConn = conn;
            activeRemoteDeviceId = incomingDevId;
            updateRemoteTopbarBadge();
            refreshRemoteSettingsUI();
            try { conn.send({ type: 'auth_ok', boardName: remoteHostCfg.name, state: buildRemoteState() }); } catch (_) {}
            showToast('📱 교사 리모컨 연결됨');
            return;
          }
          if (conn !== activeRemoteConn) return;
          if (msg.type === 'cmd') {
            const res = executeRemoteCommand(msg);
            try { conn.send(Object.assign({ type: 'ack' }, res)); } catch (_) {}
          }
        });

        conn.on('close', () => {
          clearTimeout(authTimer);
          if (activeRemoteConn === conn) {
            activeRemoteConn = null;
            activeRemoteDeviceId = '';
            updateRemoteTopbarBadge();
            refreshRemoteSettingsUI();
            showToast('📱 교사 리모컨 연결 해제됨');
          }
        });
        conn.on('error', () => {
          clearTimeout(authTimer);
          if (activeRemoteConn === conn) {
            activeRemoteConn = null;
            activeRemoteDeviceId = '';
            updateRemoteTopbarBadge();
            refreshRemoteSettingsUI();
          }
        });
      });

      peer.on('disconnected', () => {
        if (remotePeerHost !== peer || peer.destroyed) return;
        remoteHostStatus = { kind: 'connecting', text: '⏳ 대기 서버 연결이 잠시 끊겨 재연결 시도 중...' };
        refreshRemoteSettingsUI();
        setTimeout(() => {
          if (remotePeerHost === peer && !peer.destroyed && peer.disconnected) {
            try { peer.reconnect(); } catch (_) {}
          }
        }, 1500);
      });

      peer.on('error', (err) => {
        if (remotePeerHost !== peer) return;
        const et = (err && err.type) || '';
        if (et === 'unavailable-id') {
          remoteHostStatus = { kind: 'error_id_taken', text: '⚠️ 같은 칠판 탭이 이미 열려 있거나 직전 연결이 남아 있습니다. 다른 ClassBoard 탭을 닫고 [대기 다시 시작]을 누르세요.' };
        } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'webrtc'].includes(et)) {
          remoteHostStatus = { kind: 'error_network', text: `⚠️ 네트워크 차단 의심 (${et}): 학교 방화벽에서 PeerJS 연결을 막고 있을 수 있습니다.` };
        } else {
          remoteHostStatus = { kind: 'error_other', text: `⚠️ 원격 대기 오류 (${et || '알 수 없음'})` };
        }
        refreshRemoteSettingsUI();
      });
    } catch (e) {
      remoteHostStatus = { kind: 'error_network', text: '⚠️ 원격 호스트 시작 실패: ' + ((e && e.message) || e) };
      refreshRemoteSettingsUI();
    }
  }

  const btnRemoteKick = document.getElementById('btn-remote-kick');
  if (btnRemoteKick) {
    btnRemoteKick.addEventListener('click', () => {
      disconnectActiveRemote('칠판에서 리모컨 연결을 끊었습니다.');
      showToast('📱 리모컨 연결을 끊었습니다.');
    });
  }
  const btnRemoteSaveName = document.getElementById('btn-remote-save-name');
  if (btnRemoteSaveName) {
    btnRemoteSaveName.addEventListener('click', () => {
      if (!remoteHostCfg) remoteHostCfg = getOrCreateRemoteHostConfig();
      const v = (document.getElementById('setting-remote-name').value || '').trim() || '교실 칠판 1';
      remoteHostCfg.name = v;
      saveRemoteHostConfig(remoteHostCfg);
      refreshRemoteSettingsUI();
      pushRemoteState();
      showToast(`📱 칠판 이름 '${v}' 저장됨`);
    });
  }
  const btnRemoteToggleCode = document.getElementById('btn-remote-toggle-code');
  if (btnRemoteToggleCode) {
    btnRemoteToggleCode.addEventListener('click', () => {
      remoteCodeVisible = !remoteCodeVisible;
      refreshRemoteSettingsUI();
    });
  }
  const btnRemoteCopyCode = document.getElementById('btn-remote-copy-code');
  if (btnRemoteCopyCode) {
    btnRemoteCopyCode.addEventListener('click', () => {
      const codeEl = document.getElementById('remote-pair-code-text');
      const raw = codeEl && codeEl.dataset.rawCode;
      if (raw && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(raw).catch(() => {});
      }
      showToast('📋 연결 코드 복사됨 (교사 폰에만 붙여넣으세요)');
    });
  }
  const btnRemoteRestartHost = document.getElementById('btn-remote-restart-host');
  if (btnRemoteRestartHost) {
    btnRemoteRestartHost.addEventListener('click', () => {
      startRemoteHost(true);
      showToast('🔄 원격 대기 다시 시작');
    });
  }
  const btnRemoteResetPair = document.getElementById('btn-remote-reset-pair');
  if (btnRemoteResetPair) {
    btnRemoteResetPair.addEventListener('click', () => {
      const prevName = (remoteHostCfg && remoteHostCfg.name) || '교실 칠판 1';
      remoteHostCfg = {
        id: 'cbrem_' + generateSecureHex(10).slice(0, 20),
        key: generateSecureHex(16),
        name: prevName
      };
      saveRemoteHostConfig(remoteHostCfg);
      remoteCodeVisible = false;
      startRemoteHost(true);
      refreshRemoteSettingsUI();
      refreshQr();
      showToast('🔐 연결 초기화 완료 — 이전 폰 권한이 끊어졌습니다.');
    });
  }


  // === [4묶음] 자동 저장 배지 클릭 재시도 · 지난차시 자동 목록 조회 · 교사 코드 연결 ===
  const autoSaveBadgeEl = document.getElementById('autosave-badge');
  if (autoSaveBadgeEl) {
    autoSaveBadgeEl.addEventListener('click', () => {
      runServerAutoSave(true);
    });
  }

  async function saveTeacherProfileWithCode(codeVal, linkPin) {
    const code = String(codeVal || '').trim();
    if (code.length < 4) {
      throw new Error('교사 코드는 4자 이상 입력해 주세요.');
    }
    if (linkPin) {
      state.teacherPin = code;
      const pinIn = document.getElementById('setting-pin-input');
      if (pinIn) pinIn.value = code;
    }
    const profile = {
      rosters: state.rosters,
      schedule: state.schedule,
      commPresets: state.commPresets,
      feedbackPresets: state.feedbackPresets,
      customNoticeTemplates: state.customNoticeTemplates,
      savedLayouts: state.savedLayouts,
      savedPollQuestions: state.savedPollQuestions,
      savedQrUrls: state.savedQrUrls,
      sttProvider: state.sttProvider || 'gemini',
      sttApiKey: state.sttApiKey || '',
      pinLinked: !!linkPin
    };
    const r = await apiPost('save_teacher_profile', {
      teacherCode: code,
      pinLinked: !!linkPin,
      profile
    });
    persistLocal();
    return r;
  }

  async function loadTeacherProfileWithCode(codeVal, linkPin) {
    const code = String(codeVal || '').trim();
    if (code.length < 4) {
      throw new Error('교사 코드는 4자 이상 입력해 주세요.');
    }
    if (!hasGasServer() && !state.gasUrl) {
      throw new Error('Apps Script 웹앱 주소가 없습니다.');
    }
    // 새 컴퓨터에는 apiToken이 없으므로, 교사 코드를 POST 본문으로 보내 서버에서 검증 후 설정·명렬과 숨김 토큰을 내려받는다.
    let res = null;
    if (hasGasServer()) {
      res = await new Promise((resolve, reject) => {
        google.script.run
          .withSuccessHandler(d => (d && d.ok === false) ? reject(new Error(d.error || '인증 실패')) : resolve(d))
          .withFailureHandler(e => reject(new Error((e && e.message) || '서버 오류')))
          .apiBridgePost({ action: 'load_teacher_profile', teacherCode: code });
      });
    } else {
      const r = await fetch(state.gasUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'load_teacher_profile', teacherCode: code })
      });
      const txt = await r.text();
      if (!r.ok) throw new Error('HTTP ' + r.status + ' 오류');
      res = parseGasJsonText(txt, r.status);
    }
    if (!res || !res.ok) throw new Error((res && res.error) || '교사 코드가 일치하지 않습니다.');
    if (res.token) {
      state.apiToken = String(res.token).trim();
      localStorage.setItem('cb_v4_api_token', state.apiToken);
      const tokEl = document.getElementById('setting-api-token');
      if (tokEl) tokEl.value = state.apiToken;
    }
    const prof = res.profile || {};
    if (prof.rosters && typeof prof.rosters === 'object' && Object.keys(prof.rosters).length) {
      state.rosters = prof.rosters;
      if (!state.rosters[state.selectedClass]) state.selectedClass = Object.keys(state.rosters)[0];
      rebuildClassSelect();
    }
    if (Array.isArray(prof.schedule) && prof.schedule.length) state.schedule = prof.schedule;
    if (Array.isArray(prof.commPresets) && prof.commPresets.length) state.commPresets = prof.commPresets;
    if (Array.isArray(prof.feedbackPresets) && prof.feedbackPresets.length) state.feedbackPresets = prof.feedbackPresets;
    if (Array.isArray(prof.customNoticeTemplates)) state.customNoticeTemplates = prof.customNoticeTemplates;
    if (Array.isArray(prof.savedLayouts)) state.savedLayouts = prof.savedLayouts;
    if (Array.isArray(prof.savedPollQuestions)) state.savedPollQuestions = prof.savedPollQuestions;
    if (Array.isArray(prof.savedQrUrls)) state.savedQrUrls = prof.savedQrUrls;
    if (typeof prof.sttApiKey === 'string' && prof.sttApiKey.trim()) {
      state.sttApiKey = prof.sttApiKey.trim();
      state.sttProvider = ['gemini', 'groq', 'none'].includes(prof.sttProvider) ? prof.sttProvider : 'gemini';
      localStorage.setItem('cb_v4_stt_key', state.sttApiKey);
      localStorage.setItem('cb_v4_stt_provider', state.sttProvider);
      const sttKeyEl = document.getElementById('setting-stt-key');
      if (sttKeyEl) { sttKeyEl.value = state.sttApiKey; sttKeyEl.type = 'password'; }
      const sttProvEl = document.getElementById('setting-stt-provider');
      if (sttProvEl) sttProvEl.value = state.sttProvider;
    }
    if (linkPin || prof.pinLinked) {
      state.teacherPin = code;
      const pinIn = document.getElementById('setting-pin-input');
      if (pinIn) pinIn.value = code;
    }
    persistLocal();
    renderRoster(); renderAttendance(); renderComm(); renderPickerExcludePanel();
    refreshVoiceStudentSelect(); refreshQr();
    if (typeof refreshRemoteSettingsUI === 'function') refreshRemoteSettingsUI();
    return res;
  }

  // 전사 키가 교사 코드 프로필에 없던 시절 저장된 경우, 키가 있는 교사 기기에서 한 번만 자동 재저장
  (function autoSyncSttKeyToProfile(){
    try{
      const stuRoot=document.getElementById('student-mode-root');
      if(stuRoot && stuRoot.classList.contains('open')) return;
      if(!state.sttApiKey || !state.teacherPin || String(state.teacherPin).length<4) return;
      if(!state.apiToken || !state.gasUrl) return;
      let h=0; const k=String(state.sttApiKey);
      for(let i=0;i<k.length;i++) h=((h<<5)-h+k.charCodeAt(i))|0;
      const marker=(state.sttProvider||'gemini')+':'+k.length+':'+h;
      if(localStorage.getItem('cb_v4_stt_profile_synced')===marker) return;
      setTimeout(()=>{
        saveTeacherProfileWithCode(state.teacherPin,true)
          .then(()=>localStorage.setItem('cb_v4_stt_profile_synced',marker))
          .catch(()=>{});
      },2500);
    }catch(_){}
  })();

  const btnOpenTcode = document.getElementById('btn-teacher-code-open');
  if (btnOpenTcode) {
    btnOpenTcode.addEventListener('click', () => {
      const inp = document.getElementById('tcode-quick-input');
      const msg = document.getElementById('tcode-quick-msg');
      if (inp) inp.value = '';
      if (msg) msg.textContent = '';
      const modal = document.getElementById('modal-teacher-code');
      if (modal) modal.classList.add('open');
      if (inp) inp.focus();
    });
  }
  const btnQuickTcodeLoad = document.getElementById('btn-tcode-quick-load');
  if (btnQuickTcodeLoad) {
    btnQuickTcodeLoad.addEventListener('click', async () => {
      const inp = document.getElementById('tcode-quick-input');
      const chk = document.getElementById('tcode-quick-link-pin');
      const msg = document.getElementById('tcode-quick-msg');
      if (msg) { msg.style.color = '#0369a1'; msg.textContent = '⏳ 서버에서 설정·명렬 불러오는 중...'; }
      try {
        await loadTeacherProfileWithCode(inp ? inp.value : '', !!(chk && chk.checked));
        if (inp) inp.value = '';
        const modal = document.getElementById('modal-teacher-code');
        if (modal) modal.classList.remove('open');
        showToast('🔑 교사 코드 연결 완료! 설정·명렬이 반영되었습니다.');
      } catch (e) {
        if (msg) { msg.style.color = '#dc2626'; msg.textContent = '⚠️ ' + ((e && e.message) || e); }
      }
    });
  }
  const btnTcodeSaveSrv = document.getElementById('btn-tcode-save-server');
  if (btnTcodeSaveSrv) {
    btnTcodeSaveSrv.addEventListener('click', async () => {
      const inp = document.getElementById('setting-teacher-code');
      const chk = document.getElementById('chk-tcode-same-pin');
      const msg = document.getElementById('tcode-settings-msg');
      const code = (inp && inp.value.trim()) || ((chk && chk.checked) ? (document.getElementById('setting-pin-input').value.trim() || state.teacherPin) : '');
      if (msg) { msg.style.color = '#0369a1'; msg.textContent = '⏳ 서버에 저장 중...'; }
      try {
        await saveTeacherProfileWithCode(code, !!(chk && chk.checked));
        if (inp) inp.value = '';
        if (msg) { msg.style.color = '#16a34a'; msg.textContent = '✅ 교사 코드로 설정·명렬이 서버에 저장되었습니다.'; }
        showToast('☁️ 교사 코드 설정·명렬 저장 완료');
      } catch (e) {
        if (msg) { msg.style.color = '#dc2626'; msg.textContent = '⚠️ ' + ((e && e.message) || e); }
      }
    });
  }
  const btnTcodeLoadSrv = document.getElementById('btn-tcode-load-server');
  if (btnTcodeLoadSrv) {
    btnTcodeLoadSrv.addEventListener('click', async () => {
      const inp = document.getElementById('setting-teacher-code');
      const chk = document.getElementById('chk-tcode-same-pin');
      const msg = document.getElementById('tcode-settings-msg');
      if (msg) { msg.style.color = '#0369a1'; msg.textContent = '⏳ 서버에서 불러오는 중...'; }
      try {
        await loadTeacherProfileWithCode(inp ? inp.value : '', !!(chk && chk.checked));
        if (inp) inp.value = '';
        const rosEl = document.getElementById('setting-rosters-text');
        if (rosEl) rosEl.value = Object.entries(state.rosters).map(([k, arr]) => `${k}: ${arr.join(', ')}`).join('\n');
        if (msg) { msg.style.color = '#16a34a'; msg.textContent = '✅ 설정·명렬을 불러왔습니다.'; }
        showToast('🔑 교사 코드로 설정·명렬 불러오기 완료');
      } catch (e) {
        if (msg) { msg.style.color = '#dc2626'; msg.textContent = '⚠️ ' + ((e && e.message) || e); }
      }
    });
  }


  // === [5묶음] 교사 쪽: 학생 개설 상태 동기화 · 활동지 배포 · 학생 소통/질문 자동 수합 ===
  let lastStudentGateSig = '';
  let sharedWorksheetMeta = null;
  let teacherCodeMismatchNotified = false;

  function notifyTeacherCodeMismatchOnce(err) {
    const msg = String((err && err.message) || err || '');
    if (/교사\s*코드/.test(msg) && !teacherCodeMismatchNotified) {
      teacherCodeMismatchNotified = true;
      showToast('교사 코드와 PIN이 달라 학생 화면을 열지 못함 — 설정에서 다시 저장');
    }
  }

  function syncStudentGateToServer(force) {
    const stuRoot = document.getElementById('student-mode-root');
    if (stuRoot && stuRoot.classList.contains('open')) return;
    if (!hasGasServer() && (!state.gasUrl || !state.apiToken)) return;
    const w = state.widgets || {};
    const gate = {
      submit: !!(w['w-submit'] && w['w-submit'].visible && !w['w-submit'].minimized),
      poll: !!(w['w-poll'] && w['w-poll'].visible && !w['w-poll'].minimized && state.remotePollId),
      pollId: (w['w-poll'] && w['w-poll'].visible && state.remotePollId) ? state.remotePollId : '',
      voice: !!(w['w-voice'] && w['w-voice'].visible && !w['w-voice'].minimized),
      comm: !!(w['w-comm'] && w['w-comm'].visible && !w['w-comm'].minimized),
      worksheet: sharedWorksheetMeta || null
    };
    const sig = state.selectedClass + '|' + JSON.stringify(gate);
    if (!force && sig === lastStudentGateSig) return;
    apiPost('student_gate_set', { className: state.selectedClass, gate, teacherCode: state.teacherPin || '' }).then(r => {
      if (r && r.ok === false) {
        notifyTeacherCodeMismatchOnce(r.error);
        return;
      }
      lastStudentGateSig = sig;
      teacherCodeMismatchNotified = false;
    }).catch(err => {
      notifyTeacherCodeMismatchOnce(err);
    });
  }
  window.__cbSyncStudentGate = syncStudentGateToServer;

  const btnSheetPublishStu = document.getElementById('sheetPublishStu');
  if (btnSheetPublishStu) {
    btnSheetPublishStu.addEventListener('click', () => {
      const sc = state.scenes && state.scenes[state.sceneIdx];
      const pg = sc && Array.isArray(sc.pages) ? sc.pages[sc.pageIdx || 0] : sc;
      const sh = pg && pg.sheet;
      if (!sh) { showToast('먼저 판서에 활동지(이미지 또는 PDF)를 열어 주세요.'); return; }
      let dataUrl = '';
      let fileName = `${state.selectedClass}_활동지`;
      if (sh.kind === 'img' && sh.dataUrl) {
        dataUrl = sh.dataUrl;
        fileName += '.png';
      } else if (sh.kind === 'pdf' && sh.pdfData) {
        let bin = '';
        const bytes = sh.pdfData;
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        dataUrl = 'data:application/pdf;base64,' + btoa(bin);
        fileName += '.pdf';
      } else {
        showToast('배포할 활동지 데이터를 찾지 못했습니다.');
        return;
      }
      showToast('📤 학생 화면에 활동지를 배포하는 중...');
      apiPost('worksheet_publish', {
        className: state.selectedClass,
        fileName,
        dataUrl,
        teacherCode: state.teacherPin || ''
      }).then(r => {
        sharedWorksheetMeta = {
          fileId: (r && r.fileId) || '',
          fileName: (r && r.fileName) || fileName,
          downloadUrl: (r && r.downloadUrl) || '',
          updatedAt: (r && r.updatedAt) || formatNowKstHm()
        };
        syncStudentGateToServer(true);
        showToast('✅ 활동지가 학생 모바일에 배포되었습니다! (다운로드 가능)');
      }).catch(e => showToast('활동지 배포 실패: ' + e.message));
    });
  }

  let stuCommSyncBusy = false;
  function syncStudentCommAndQuestions() {
    if (stuCommSyncBusy) return;
    const stuRoot = document.getElementById('student-mode-root');
    if (stuRoot && stuRoot.classList.contains('open')) return;
    if (!hasGasServer() && (!state.gasUrl || !state.apiToken)) return;
    stuCommSyncBusy = true;
    const reqClass = state.selectedClass;
    apiPost('student_comm_list', { className: reqClass, teacherCode: state.teacherPin || '' }).then(r => {
      if (state.selectedClass !== reqClass) return;
      if (r && r.ok === false) {
        notifyTeacherCodeMismatchOnce(r.error);
        return;
      }
      const items = (r && r.items) || [];
      let added = 0;
      items.forEach(it => {
        const sid = 'sc_' + String(it.id || '');
        if (state.commMessages.some(m => m && typeof m === 'object' && m.id === sid)) return;
        const isQ = it.kind === 'question';
        const txt = isQ
          ? `🙋 [질문 · ${it.fromName || '익명'}] ${it.text || ''}`
          : (it.anonymous
            ? `💖 익명 → ${it.toName || '전체'}: "${it.text || ''}"`
            : `💖 ${it.fromName || '친구'} → ${it.toName || '전체'}: "${it.text || ''}"`);
        state.commMessages.push({
          id: sid,
          kind: it.kind || 'comm',
          text: txt,
          rawMsg: it.text || '',
          anonymous: !!it.anonymous,
          time: it.time || new Date().toISOString()
        });
        added++;
      });
      teacherCodeMismatchNotified = false;
      if (added > 0) {
        persistLocal();
        renderComm();
        showToast(`💬 학생 소통·질문 ${added}건 도착!`);
      }
    }).catch(err => {
      notifyTeacherCodeMismatchOnce(err);
    }).finally(() => { stuCommSyncBusy = false; });
  }
  setTimeout(() => { syncStudentGateToServer(true); syncStudentCommAndQuestions(); }, 3000);
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      syncStudentGateToServer(false);
      syncStudentCommAndQuestions();
    }
  }, 10000);

  bindWidgetInteractions();
  initBoardCanvas();
  bindVoice();
  bindCamera();
  renderRoster();
  renderAttendance();
  renderPoll();
  renderVoiceNotes();
  renderComm();
  renderTimer();
  refreshQr();
  applyWidgets();
  applyPinLock();
  startRemoteHost(false);
})();

;
(function(){
  var body=document.querySelector('#w-poll .widget-body');
  var drawer=document.querySelector('#w-poll .w-drawer');
  if(!body||!drawer) return;
  function el(id){return document.getElementById(id);}
  var top=document.createElement('div');
  top.style.cssText='display:flex;flex-direction:column;gap:5px;padding:7px 10px 2px;';
  var qrow=document.createElement('div'); qrow.style.cssText='display:flex;gap:5px;';
  var q=el('poll-q-input'); q.style.flex='1'; q.style.width='auto';
  qrow.appendChild(q);
  var gear=document.createElement('button'); gear.className='tool-btn'; gear.textContent='⚙️ 설정';
  qrow.appendChild(gear); top.appendChild(qrow);
  var tpl=document.createElement('div'); tpl.style.cssText='display:flex;gap:5px;flex-wrap:wrap;';
  drawer.querySelectorAll('[data-poll-tpl]').forEach(function(b){tpl.appendChild(b);});
  var opts=el('poll-opts-input'); opts.style.flex='1'; opts.style.minWidth='130px'; tpl.appendChild(opts);
  top.appendChild(tpl);
  var set=document.createElement('div');
  set.style.cssText='display:none;flex-wrap:wrap;gap:5px;align-items:center;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:9px;padding:6px;';
  ['btn-poll-save-q','poll-saved-q-select','btn-poll-del-q'].forEach(function(id){set.appendChild(el(id));});
  drawer.querySelectorAll('.poll-opt-group').forEach(function(g){set.appendChild(g);});
  top.appendChild(set);
  gear.addEventListener('click',function(){set.style.display=set.style.display==='none'?'flex':'none';});
  body.insertBefore(top, body.firstChild);
  var bottom=document.createElement('div');
  bottom.style.cssText='display:flex;gap:5px;padding:6px 10px;position:sticky;bottom:0;background:#e8edf3;';
  ['btn-poll-remote-create','btn-poll-remote-fetch','btn-poll-touch-undo','btn-poll-reveal','btn-poll-reset'].forEach(function(id){var e=el(id); if(e){e.style.flex='1';e.style.height='34px';e.style.whiteSpace='nowrap';bottom.appendChild(e);}});
  body.appendChild(bottom);
})();

/* === [v2 패치 시작 2026-12-23 UI/UX 통합] === */
(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }

  // 1. 판서 하단 도구바 2단 배치 + 쪽 이동·활동지 버튼 밖으로 이동
  const bTools = el('board-bottom-tools');
  if (bTools) {
    const firstWidthBtn = bTools.querySelector('[data-bwidth]');
    if (firstWidthBtn && !bTools.querySelector('.board-tools-break')) {
      const brk = document.createElement('div');
      brk.className = 'board-tools-break';
      bTools.insertBefore(brk, firstWidthBtn);
    }
    const pageWrap = document.createElement('span');
    pageWrap.className = 'board-inline-pages';
    ['btn-board-page-prev', 'btn-board-scene-add', 'btn-board-page-next', 'btn-board-sheet'].forEach(id => {
      const b = el(id);
      if (b) pageWrap.appendChild(b);
    });
    if (pageWrap.childNodes.length) bTools.appendChild(pageWrap);
  }

  // 2. 알람: 타이머/스톱워치 탭 본문 상단 이동 + 효과음 접기/펼치기 토글
  const timerBox = document.querySelector('#w-timer .timer-box');
  const timerTabs = document.querySelector('#w-timer .timer-mode-tabs');
  if (timerBox && timerTabs) {
    timerTabs.classList.add('timer-top-tabs');
    timerBox.insertBefore(timerTabs, timerBox.firstChild);
  }
  const sfxRow = el('timer-sfx-row');
  const timerToggleBtn = el('btn-timer-toggle');
  if (sfxRow && timerToggleBtn && timerToggleBtn.parentNode && !el('btn-timer-sfx-toggle')) {
    const sfxBtn = document.createElement('button');
    sfxBtn.id = 'btn-timer-sfx-toggle';
    sfxBtn.type = 'button';
    sfxBtn.className = 'tool-btn';
    sfxBtn.textContent = '🔔 효과음';
    sfxBtn.addEventListener('click', () => {
      const open = sfxRow.classList.toggle('sfx-open');
      sfxBtn.classList.toggle('active', open);
    });
    timerToggleBtn.parentNode.appendChild(sfxBtn);
  }

  // 3. 뽑기: 학생/모둠 + 뽑기수 본문 상단 이동
  const pickerBox = document.querySelector('#w-picker .picker-box');
  if (pickerBox) {
    const pRow = document.createElement('div');
    pRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;justify-content:center;align-items:center;';
    const bStu = el('btn-pmode-student');
    const bGrp = el('btn-pmode-group');
    const cntIn = el('picker-count-input');
    const cntLbl = cntIn && cntIn.closest('label');
    [bStu, bGrp, cntLbl].forEach(n => { if (n) pRow.appendChild(n); });
    if (pRow.childNodes.length) pickerBox.insertBefore(pRow, pickerBox.firstChild);
  }

  // 4. 음성: 공개/비공개 선택을 녹음줄로 + 자동수합 새로고침을 미니바로
  const voiceTop = document.querySelector('#w-voice .voice-top-bar');
  const voiceScope = el('voice-scope-select');
  if (voiceTop && voiceScope) {
    voiceTop.insertBefore(voiceScope, voiceTop.firstChild);
  }
  const voiceSync = el('voice-autosync-badge');
  const voicePills = document.querySelector('#w-voice .w-pill-group');
  if (voiceSync && voicePills) {
    voiceSync.textContent = '🔄';
    voiceSync.className = 'w-act-pill';
    voiceSync.title = '학생 음성 지금 새로고침';
    voicePills.insertBefore(voiceSync, voicePills.firstChild);
  }

  // 5. 제출함: 자동 새로고침 항상 ON + 미니바에 🔄 아이콘만 유지
  const subAuto = el('chk-submit-auto');
  if (subAuto) subAuto.checked = true;
  const subRef = el('btn-submit-refresh');
  const subPills = document.querySelector('#w-submit .w-pill-group');
  if (subRef && subPills) {
    subRef.textContent = '🔄';
    subRef.className = 'w-act-pill';
    subRef.title = '제출함 지금 새로고침';
    subPills.insertBefore(subRef, subPills.firstChild);
  }

  // 6. QR: 모드 탭(수업/교사/웹주소) + 웹주소 입력줄(저장·선택·삭제 포함) 본문 상단 이동
  const qrPane = document.querySelector('#w-qr .pane-scroll');
  if (qrPane) {
    const qrTabs = document.createElement('div');
    qrTabs.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;justify-content:center;width:100%;';
    ['btn-qr-mode-normal', 'btn-qr-mode-teacher', 'btn-qr-mode-custom'].forEach(id => {
      const b = el(id);
      if (b) qrTabs.appendChild(b);
    });
    const qrCustomRow = el('qr-custom-row');
    if (qrCustomRow) qrPane.insertBefore(qrCustomRow, qrPane.firstChild);
    if (qrTabs.childNodes.length) qrPane.insertBefore(qrTabs, qrPane.firstChild);
  }

  // 7. 매체: 이 기기 파일·폰에서 보내기 버튼을 링크 입력줄 옆으로 이동
  const mediaInput = el('media-url-input');
  if (mediaInput && mediaInput.parentNode) {
    ['btn-media-local-file', 'btn-media-phone-send'].forEach(id => {
      const b = el(id);
      if (b) mediaInput.parentNode.appendChild(b);
    });
  }

  // 8. 화상기: 핵심 버튼(카메라·무선·사진·끄기) 본문 상단으로 + 중복 비율 버튼 숨김
  const camPane = document.querySelector('#w-cam .pane-scroll');
  if (camPane) {
    const camBar = document.createElement('div');
    camBar.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;align-items:center;';
    ['btn-cam-start', 'btn-cam-peer', 'btn-cam-snap', 'btn-cam-stop'].forEach(id => {
      const b = el(id);
      if (b) camBar.appendChild(b);
    });
    if (camBar.childNodes.length) camPane.insertBefore(camBar, camPane.firstChild);
    const dupFit = el('btn-cam-fit-drawer');
    if (dupFit) dupFit.style.display = 'none';
  }

  // 9. 안내: 강조 버튼을 미니바 옆으로 꺼내기
  document.querySelectorAll('.notice-widget').forEach(nw => {
    const hl = nw.querySelector('.notice-hl-btn');
    const pg = nw.querySelector('.w-pill-group');
    if (hl && pg) {
      hl.classList.remove('tool-btn');
      hl.classList.add('w-pill');
      pg.insertBefore(hl, pg.firstChild);
    }
  });
})();

/* === [v2 패치 끝] === */
