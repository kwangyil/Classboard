  // === 다중 안내 위젯 (양식 4종 + 내 양식 저장/삭제 + 글자 크기 + 중요 문장 강조) ===
  const NOTICE_PRESET_TPLS = {
    goal:  { label: '학습목표', html: '<b>오늘의 학습목표</b><br>• 핵심 개념을 이해하고 설명할 수 있다.<br>• 모둠 활동에 적극적으로 참여한다.' },
    order: { label: '활동 순서', html: '<b>활동 순서</b><br>1. 활동지 핵심 내용 정리 (10분)<br>2. 모둠 토의 및 의견 나누기 (15분)<br>3. 결과 공유 및 피드백 (10분)' },
    prep:  { label: '준비물', html: '<b>오늘의 준비물</b><br>• 교과서, 활동지, 필기도구<br>• 태블릿(또는 스마트폰)' },
    hw:    { label: '과제', html: '<b>과제 안내</b><br>• 제출 기한: 다음 수업 전까지<br>• 내용: 오늘 배운 내용 한 줄 정리 및 활동지 완성' }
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
    let opts = '<option value="">양식 선택...</option>';
    Object.entries(NOTICE_PRESET_TPLS).forEach(([k, v]) => {
      opts += `<option value="preset:${k}">${escHtml(v.label)}</option>`;
    });
    if (Array.isArray(state.customNoticeTemplates) && state.customNoticeTemplates.length) {
      opts += '<option disabled>── 내 양식 ──</option>';
      state.customNoticeTemplates.forEach(ct => {
        opts += `<option value="custom:${escHtml(ct.id)}">${escHtml(ct.name)}</option>`;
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
    if (titleLbl) titleLbl.textContent = item.title || '안내';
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
    win.querySelectorAll('[data-notice-fs]').forEach(b => b.addEventListener('click', () => {
      fontRange.value = String(Number(fontRange.value) + Number(b.dataset.noticeFs));
      fontRange.dispatchEvent(new Event('input'));
    }));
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
        showToast('내 양식으로 저장되었습니다.');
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
          showToast(`내 양식 '${removed.name}' 삭제됨`);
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
    sec.innerHTML = `<div class="widget-body flush"><div class="notice-editor" contenteditable="true" data-placeholder="수업 안내를 입력하세요..."></div></div>
    <div class="w-pan" data-pan-id="form"><div class="p-row"><b>넣기</b><div class="p-g"><select class="tool-btn notice-tpl-select" title="양식 고르기"></select></div></div><div class="p-row"><b>내 양식</b><div class="p-g"><button type="button" class="tool-btn notice-tpl-save">지금 내용 저장</button><button type="button" class="tool-btn notice-tpl-del">고른 양식 지우기</button></div></div><div class="p-del"><button type="button" class="tool-btn del notice-clear-btn">안내 비우기</button></div></div>
    <div class="w-bar"><button type="button" class="tool-btn go notice-hl-btn" title="고른 문장 강조하기">강조</button><button type="button" class="tool-btn" data-notice-fs="-2" aria-label="글자 작게">가−</button><button type="button" class="tool-btn" data-notice-fs="2" aria-label="글자 크게">가+</button><input type="range" class="notice-font-range" min="12" max="60" value="16" hidden /><span class="notice-font-val" hidden></span><button type="button" class="tool-btn push" data-pan="form">양식</button></div>
    <div class="w-frame">
      <span class="w-title" title="누르면 창 설정, 끌면 옮기기"><span class="notice-title-lbl">${escHtml(item.title || '안내')}</span></span>
      <button type="button" class="w-f w-max-btn" title="크게" aria-label="크게"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H4v5M15 20h5v-5M4 4l6 6M20 20l-6-6"/></svg></button>
      <button type="button" class="w-f w-min-btn" title="접기" aria-label="접기"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/></svg></button>
      <button type="button" class="w-f w-close-btn" title="닫기" aria-label="닫기"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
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
          if (lbl) lbl.textContent = '' + (item.title || ('안내 ' + (idx + 1)));
          populateNoticeTemplateSelect(el.querySelector('.notice-tpl-select'));
        }
      }
      if (!state.widgets[item.id]) {
        state.widgets[item.id] = { visible: true, z: 12 + idx };
      }
    });
    syncPrimaryNoticeText();
    if (typeof renderLiveTicker === 'function') renderLiveTicker();
  }
  function addNewNoticeWidget() {
    if (!Array.isArray(state.noticeItems)) state.noticeItems = [];
    const nextNum = state.noticeItems.length + 1;
    const newId = 'w-notice-' + Date.now().toString(36) + '_' + nextNum;
    const item = { id: newId, title: '안내 ' + nextNum, html: '', fontSize: 20 };
    state.noticeItems.push(item);
    state.widgets[newId] = {
      visible: true,
      z: 20
    };
    createDynamicNoticeSection(item);
    bringToFront(newId);
    applyWidgets();
    persistLocal();
    showToast(`새 안내(${item.title}) 추가됨`);
  }
  function restoreNoticeWidget(noticeId) {
    const item = (state.noticeItems || []).find(it => it.id === noticeId);
    if (!item) return;
    if (!document.getElementById(item.id)) createDynamicNoticeSection(item);
    if (!state.widgets[item.id]) {
      state.widgets[item.id] = { visible: true, z: 20 };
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
    showToast(`${item.title || '안내'}를 다시 띄웠습니다.`);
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
        btn.innerHTML = `<span class="notice-restore-title">${escHtml(item.title || ('안내 ' + (idx + 1)))}${statusTag}</span><span class="notice-restore-prev">${escHtml(plain ? plain.slice(0, 60) : '(내용 없음)')}</span>`;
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
    showToast(`${sz}인 1조 자동 편성 완료 (결석·조퇴·자리비움 제외)`);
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
    showToast(`${nextNo}조 추가됨 (학생을 끌어다 놓으세요)`);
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
    showToast(`${last}조 삭제됨 (학생은 미배정으로 이동)`);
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
    showToast(`${type === 'warn' ? '' : ''} ${targetName}: ${txt}`);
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
    if (titleEl) titleEl.textContent = `${groupNo}조`;
    if (subEl) {
      const mList = Array.isArray(members) && members.length ? members.join(', ') : '배정된 학생 없음';
      subEl.textContent = `구성원(${Array.isArray(members) ? members.length : 0}명): ${mList}`;
    }
    gridEl.innerHTML = '';
    DEFAULT_GROUP_FEEDBACK_PRESETS.forEach(p => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'big-preset-btn ' + (p.type === 'warn' ? 'warn' : 'praise');
      btn.textContent = `${p.type === 'warn' ? '' : ''} ${p.text}`;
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
    showToast(`일괄 피드백 ${removed.length}건 되돌림`);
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
    showToast(`${type === 'warn' ? '' : ''} ${label} (${students.length}명): ${txt}`);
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
    if (titleEl) titleEl.textContent = `${label} 일괄 피드백`;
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
      btn.textContent = `${p.type === 'warn' ? '' : ''} ${p.text}`;
      btn.addEventListener('click', () => {
        if (!stus.length) return;
        recordBatchFeedback(label, stus, p.type, p.text);
        modal.classList.remove('open');
      });
      gridEl.appendChild(btn);
    });
    modal.classList.add('open');
  }

  let fbPresetEditing = false, fbPresetDragging = false;
  function renderFeedbackPresets() {
    const bar = document.getElementById('fb-preset-bar');
    if (!bar || fbPresetDragging) return; // 끄는 중에 다시 그리면 손에서 놓친다
    if (!Array.isArray(state.feedbackPresets)) state.feedbackPresets = [];
    const scrollX = bar.scrollLeft;
    bar.innerHTML = '';
    bar.classList.toggle('editing', fbPresetEditing);
    state.feedbackPresets.forEach((p) => {
      const chip = document.createElement('span');
      chip.className = 'fb-preset-chip ' + (p.type === 'warn' ? 'warn' : 'praise');
      chip.__preset = p;
      chip.innerHTML = `<span>${escHtml(p.text)}</span>` + (fbPresetEditing ? '<button type="button" class="fb-preset-del" title="자주 쓰는 말에서 지우기" aria-label="지우기">×</button>' : '');
      if (fbPresetEditing) {
        chip.querySelector('.fb-preset-del').addEventListener('click', () => {
          const at = state.feedbackPresets.indexOf(p);
          if (at > -1) state.feedbackPresets.splice(at, 1);
          persistLocal(); renderFeedbackPresets();
          showToast('프리셋 삭제됨');
        });
        chip.addEventListener('pointerdown', (e) => startFbPresetDrag(e, chip, bar));
      } else {
        chip.addEventListener('click', () => recordFeedbackItem(p.type, p.text, null, false));
      }
      bar.appendChild(chip);
    });
    const ed = document.createElement('button');
    ed.type = 'button';
    ed.className = 'tool-btn fb-preset-edit' + (fbPresetEditing ? ' active' : '');
    ed.textContent = fbPresetEditing ? '완료' : '편집';
    ed.title = '끌어서 순서 바꾸기 · 지우기';
    ed.addEventListener('click', () => { fbPresetEditing = !fbPresetEditing; renderFeedbackPresets(); });
    bar.appendChild(ed);
    bar.scrollLeft = scrollX;
  }
  function startFbPresetDrag(e, chip, bar) {
    if (fbPresetDragging || e.button > 0 || e.target.closest('.fb-preset-del')) return;
    e.preventDefault();
    const pid = e.pointerId;
    fbPresetDragging = true;
    chip.classList.add('moving');
    const onMove = (ev) => {
      if (ev.pointerId !== pid) return;
      const hit = document.elementFromPoint(ev.clientX, ev.clientY);
      const over = hit && hit.closest('#fb-preset-bar .fb-preset-chip');
      if (!over || over === chip) return;
      const r = over.getBoundingClientRect();
      const after = ev.clientX > r.left + r.width / 2;
      const ref = after ? over.nextSibling : over;
      if (ref !== chip && ref !== chip.nextSibling) bar.insertBefore(chip, ref);
    };
    const onUp = (ev) => {
      if (ev.pointerId !== pid) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      fbPresetDragging = false;
      const next = Array.from(bar.querySelectorAll('.fb-preset-chip')).map(c => c.__preset);
      if (next.some((p, i) => p !== state.feedbackPresets[i])) {
        state.feedbackPresets = next;
        persistLocal();
      }
      renderFeedbackPresets();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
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
      if (badge) badge.textContent = '자동동기화됨';
      if (added > 0 && state.selectedClass === reqClass) {
        persistLocal();
        renderRoster();
        if (!silent) showToast(`교사 폰 피드백 ${added}건 자동 반영됨`);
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
    showToast(`타이머 ${m}분 ${s}초 설정`);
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
      showToast('타이머 종료!');
      return;
    }
    renderTimer();
  }));
  document.getElementById('btn-submit-missing').addEventListener('click', (e) => {
    const on = document.getElementById('w-submit').classList.toggle('only-missing');
    e.target.textContent = on ? '낸 것 보기' : '안 낸 학생';
  });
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
              showToast('타이머 종료!');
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
    document.getElementById('btn-picker-roll').textContent = isGrp ? '모둠 뽑기' : ((state.pickerCount || 1) > 1 ? `${state.pickerCount}명 뽑기` : '한 명 뽑기');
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
      document.getElementById('picker-name').textContent = picks.length === 1 ? ('' + picks[0]) : `${picks.length}개 모둠`;
      picks.forEach(gn => {
        const c = document.createElement('button');
        c.className = 'picker-res-chip';
        c.dataset.fbtarget = 'group:' + gn;
        c.textContent = '' + gn;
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
    showToast('설문 빠른 양식 적용됨');
  }));

  document.getElementById('btn-poll-blank-apply').addEventListener('click', () => {
    const n = Math.max(2, Math.min(10, Number(document.getElementById('poll-blank-count').value) || 4));
    state.pollOptions = Array.from({ length: n }, () => '');
    state.pollCorrectIdx = -1;
    document.getElementById('poll-opts-input').value = '';
    pollMultiSelected.clear();
    persistLocal(); renderPoll();
    showToast(`빈 선택지 ${n}개 생성됨`);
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
    showToast('자주 쓰는 설문 질문 저장됨');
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
    showToast('저장된 질문 불러옴');
  });
  document.getElementById('btn-poll-del-q').addEventListener('click', () => {
    const sel = document.getElementById('poll-saved-q-select');
    const id = sel && sel.value;
    if (!id) { showToast('삭제할 저장 질문을 먼저 선택해 주세요.'); return; }
    const idx = (state.savedPollQuestions || []).findIndex(x => x.id === id);
    if (idx > -1) {
      state.savedPollQuestions.splice(idx, 1);
      persistLocal(); refreshSavedPollSelect();
      showToast('저장된 질문 삭제됨');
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
      badge.textContent = `${formatTimerKorean(pollTimerRemain)}`;
    };
    paint();
    pollTimerInt = setInterval(() => {
      pollTimerRemain--;
      paint();
      if (pollTimerRemain <= 0) {
        clearInterval(pollTimerInt); pollTimerInt = null;
        btn.textContent = '▶';
        badge.textContent = '마감';
        playTimerBeep();
        state.pollRevealed = true;
        persistLocal(); renderPoll();
        showToast('설문 시간 종료! 결과를 공개합니다.');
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
      .then(() => { window.__pollRemoteActive = true; state.remotePollId = pid; persistLocal(); renderPoll(); refreshQr(); showToast(`원격 설문(${pid}) 생성됨`); })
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
        ? `원격 설문 총 ${state.pollVotes.length}표 집계 반영됨`
        : `원격 설문 총 ${state.pollVotes.length}표 집계 완료 ([결과 공개]로 그래프 확인)`);
    }).catch(e => showToast('원격 집계 실패: ' + e.message));
  });
  function openPollQrBigModal() {
    const pImg = document.getElementById('poll-qr-img');
    const url = (pImg && pImg.dataset.rawUrl) || '';
    if (!url) return;
    document.getElementById('qr-big-title').textContent = `실시간 원격 설문 QR (${state.remotePollId || ''})`;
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
    showToast('서버에서 1회 허용권을 발급하는 중...');
    apiPost('poll_allow_once', { pollId: state.remotePollId, className: state.selectedClass })
      .then(r => {
        const allowCode = String((r && r.allowCode) || '').trim();
        if (!allowCode) throw new Error('1회 허용권 코드를 받지 못했습니다.');
        const base = getAppBaseUrl(); const sep = base.includes('?') ? '&' : '?';
        const gasParam = (state.gasUrl && state.gasUrl !== DEFAULT_GAS_URL) ? '&gas=' + encodeURIComponent(state.gasUrl) : '';
        const tokenParam = state.apiToken ? '&token=' + encodeURIComponent(state.apiToken) : '';
        const allowUrl = `${base}${sep}cls=${encodeURIComponent(state.selectedClass)}&period=${encodeURIComponent(state.selectedPeriod)}&mode=poll&pollId=${encodeURIComponent(state.remotePollId)}&allowOnce=${encodeURIComponent(allowCode)}${gasParam}${tokenParam}`;
        document.getElementById('qr-big-title').textContent = `한 번 더 허용 QR (서버 발급 1회권 · ${state.remotePollId})`;
        document.getElementById('qr-big-url').textContent = formatQrDisplayUrl(allowUrl, false);
        renderQrLocal('qr-big-img', allowUrl, 340);
        document.getElementById('qr-big-modal').classList.add('open');
        showToast('서버 1회 허용권 QR을 열었습니다. 해당 학생 기기로 스캔해 주세요.');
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
          missBar.innerHTML = `<span>미제출(${missing.length}명):</span>` +
            missing.map(s => `<span class="missing-stu-chip">${escHtml(s)}</span>`).join('');
        } else {
          missBar.style.display = 'flex';
          missBar.innerHTML = '<span style="color:#166534;">활성 학생 전원 제출 완료!</span>';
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
            ${fid ? `<button class="tool-btn active" data-sub-big="${escHtml(fid)}" data-sub-title="${escHtml(stuLabel)}">크게 보기</button>` : ''}
            ${fid ? `<button class="tool-btn" data-sub-board="${escHtml(fid)}">판서</button>` : ''}
            <button class="tool-btn success-tool" data-sub-fb-toggle="${idx}">피드백</button>
            ${it.driveUrl ? `<a class="tool-btn" href="${escHtml(it.driveUrl)}" target="_blank" style="text-decoration:none;display:inline-flex;align-items:center;">드라이브</a>` : ''}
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
        showToast('제출물 불러오는 중...');
        apiGet('snapshot_img', { fileId: b.dataset.subBig }).then(rr => {
          if (rr && rr.dataUrl) {
            submitBigDataUrl = rr.dataUrl;
            document.getElementById('submit-big-title').textContent = '' + (b.dataset.subTitle || '제출물');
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
    document.getElementById('qr-big-title').textContent = `학생 음성 제출 QR (${state.selectedClass}반)`;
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
    if (/[?&#](token|sttkey|rkey|rpair|tauth)=/i.test(u)) { showToast('토큰·키가 포함된 주소는 보안상 즐겨찾기에 저장하지 않습니다.'); return; }
    const name = prompt('자주 쓰는 주소 이름을 입력하세요 (예: 패들렛, 교과서 자료):', '');
    if (!name || !name.trim()) return;
    if (!Array.isArray(state.savedQrUrls)) state.savedQrUrls = [];
    const id = 'qr_' + Date.now();
    state.savedQrUrls.push({ id, name: name.trim(), url: u });
    persistLocal();
    refreshSavedQrSelect();
    document.getElementById('qr-saved-select').value = id;
    showToast('자주 쓰는 QR 주소 저장됨');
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
      showToast('저장된 QR 주소 삭제됨');
    }
  });
  function formatQrDisplayUrl(url, forceMask) {
    if (forceMask || /[?&#](sttkey|rkey|rpair|tauth)=/i.test(url || '')) {
      return '교사 전용 주소 (리모컨 키·토큰·전사키 숨김 — QR 촬영 또는 [주소 복사] 사용)';
    }
    if (/[?&#]token=/i.test(url || '')) {
      return '접속 주소 (인증 토큰 숨김 — QR 촬영 또는 [주소 복사] 사용)';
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
      text: anon ? `익명: "${txt}"` : `선생님 → ${state.selectedClass}: "${txt}"`,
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
    showToast('응원 프리셋 추가됨');
  });
  function renderMediaBlob(blob, label) {
    const box = document.getElementById('media-preview-box');
    if (window.__cbMediaUrl) URL.revokeObjectURL(window.__cbMediaUrl);
    const url = URL.createObjectURL(blob); window.__cbMediaUrl = url;
    const mime = blob.type || '';
    if (mime.startsWith('video/')) {
      box.innerHTML = `<div style="font-size:11px;font-weight:800;margin-bottom:4px;">${escHtml(label || '동영상')}</div><video src="${url}" controls style="width:100%;max-height:260px;border-radius:8px;background:#000;"></video>`;
    } else {
      box.innerHTML = `<div style="font-size:11px;font-weight:800;margin-bottom:4px;">${escHtml(label || '이미지')}</div><img src="${url}" style="width:100%;border-radius:8px;" />`;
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
      box.innerHTML = `<a href="${escHtml(u)}" target="_blank" rel="noopener noreferrer" style="color:#2563eb;font-weight:700;word-break:break-all;">${escHtml(u)} 열기</a>`;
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
    showToast(`'${file.name}' 불러오기 완료`);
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
    stEl.textContent = '폰 매체 수신 준비 중...';
    mediaPeerHost = new window.Peer(roomId);
    mediaPeerHost.on('open', (id) => {
      const base = getAppBaseUrl();
      const sep = base.includes('?') ? '&' : '?';
      const url = `${base}${sep}mode=media&peer=${encodeURIComponent(id)}&cls=${encodeURIComponent(state.selectedClass)}`;
      stEl.textContent = `폰 파일 수신 대기 중 (ID: ${id})`;
      document.getElementById('media-phone-url').textContent = url;
      renderQrLocal('media-phone-qr', url, 120);
    });
    mediaPeerHost.on('connection', (conn) => {
      conn.on('data', (data) => {
        if (data && data.kind === 'media_file' && data.buffer) {
          const blob = new Blob([data.buffer], { type: data.mime || 'image/jpeg' });
          renderMediaBlob(blob, data.name || '폰 전송 파일');
          stEl.textContent = `'${data.name || '파일'}' 수신 완료!`;
          showToast('폰에서 보낸 매체가 화면에 떴습니다!');
        }
      });
    });
    mediaPeerHost.on('error', () => { stEl.textContent = '무선 수신 오류가 발생했습니다.'; });
  });
