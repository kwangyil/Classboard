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

