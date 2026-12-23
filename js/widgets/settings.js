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

