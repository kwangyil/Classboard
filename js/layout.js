/* 클래스로그(ClassLog) 정식 레이아웃 및 UI 제어 (v20261224-5) */
(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }

  // 1. 판서: 1줄 플로팅 캡슐 바 + 확장 팝오버(도형·굵기·나머지색·배경·활동지·비우기·쪽삭제)
  //    글씨 크기 슬라이더는 텍스트(T) 도구 선택 시에만 노출
  const bTools = el('board-bottom-tools');
  const bStage = el('board-stage');
  if (bTools && bStage) {
    bTools.querySelectorAll('.board-tools-break').forEach(n => n.remove());

    let pop = el('board-more-popover');
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'board-more-popover';
      pop.className = 'board-more-popover';
      bStage.appendChild(pop);
    }

    const rowShapes = document.createElement('div');
    rowShapes.className = 'bmp-row';
    const rowWidths = document.createElement('div');
    rowWidths.className = 'bmp-row';
    const rowColors = document.createElement('div');
    rowColors.className = 'bmp-row';
    const rowActions = document.createElement('div');
    rowActions.className = 'bmp-row bmp-actions';

    // 자주 쓰는 4색만 1줄 바에 유지 (검정, 빨강, 하늘, 노랑), 나머지는 팝오버로 이동
    const MAIN_COLORS = new Set(['#000000', '#ef4444', '#38bdf8', '#facc15']);
    bTools.querySelectorAll('.color-dot').forEach(dot => {
      const c = String(dot.dataset.color || '').toLowerCase().trim();
      if (!MAIN_COLORS.has(c)) rowColors.appendChild(dot);
    });
    const curColorBadge = bTools.querySelector('.cur-color-badge');
    if (curColorBadge) rowColors.insertBefore(curColorBadge, rowColors.firstChild);

    // 굵기 버튼은 팝오버로 이동
    bTools.querySelectorAll('[data-bwidth]').forEach(btn => rowWidths.appendChild(btn));

    // 도형(직선·사각형·원)·이동·획지우개 등 보조 도구는 팝오버로 이동
    // 1줄 바에는 pen, highlighter, eraser, text 4개만 남김
    const CORE_TOOLS = new Set(['pen', 'highlighter', 'eraser', 'text']);
    bTools.querySelectorAll('[data-btool]').forEach(btn => {
      const t = String(btn.dataset.btool || '').toLowerCase();
      if (!CORE_TOOLS.has(t)) rowShapes.appendChild(btn);
    });

    // 서랍에 있던 배경·활동지·비우기·쪽삭제 버튼을 팝오버로 통합
    ['btn-board-bg', 'btn-board-sheet', 'btn-board-clear', 'btn-board-page-del'].forEach(id => {
      const b = el(id);
      if (b) rowActions.appendChild(b);
    });

    [rowShapes, rowWidths, rowColors, rowActions].forEach(r => {
      if (r.childNodes.length) pop.appendChild(r);
    });

    // 글씨 크기 슬라이더: 텍스트(T) 선택 시에만 표시
    const tbSizeInput = el('board-tb-size');
    const tbSizeWrap = tbSizeInput && tbSizeInput.closest('.w-opacity-wrap');
    const syncTextSliderVis = () => {
      if (!tbSizeWrap) return;
      const textBtn = bTools.querySelector('[data-btool="text"]');
      const isText = !!(textBtn && textBtn.classList.contains('active'));
      tbSizeWrap.classList.toggle('tb-size-visible', isText);
    };
    bTools.addEventListener('click', () => setTimeout(syncTextSliderVis, 0));
    pop.addEventListener('click', () => setTimeout(syncTextSliderVis, 0));
    syncTextSliderVis();

    // 확장 팝오버 토글 버튼
    let moreBtn = el('btn-board-more');
    if (!moreBtn) {
      moreBtn = document.createElement('button');
      moreBtn.id = 'btn-board-more';
      moreBtn.type = 'button';
      moreBtn.className = 'tool-btn board-more-btn';
      moreBtn.title = '도형·굵기·색상·배경·활동지 더보기';
      moreBtn.textContent = '⋯ 더보기';
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = pop.classList.toggle('open');
        moreBtn.classList.toggle('active', open);
      });
      bTools.appendChild(moreBtn);
    }

    // 쪽 이동 버튼(< + >)을 1줄 바 오른쪽 끝에 컴팩트하게 배치
    let pageWrap = bTools.querySelector('.board-inline-pages');
    if (!pageWrap) {
      pageWrap = document.createElement('span');
      pageWrap.className = 'board-inline-pages';
      bTools.appendChild(pageWrap);
    }
    ['btn-board-page-prev', 'btn-board-scene-add', 'btn-board-page-next'].forEach(id => {
      const b = el(id);
      if (b) pageWrap.appendChild(b);
    });

    document.addEventListener('pointerdown', (e) => {
      if (pop.classList.contains('open') && !pop.contains(e.target) && e.target !== moreBtn) {
        pop.classList.remove('open');
        moreBtn.classList.remove('active');
      }
    });
  }

  // 2. 활동(#w-groups): A안 피드백 접기 토글을 미니바 옆으로 꺼내고, '(준비)' 문구 생략
  const grpWin = el('w-groups');
  if (grpWin) {
    const grpPills = grpWin.querySelector('.w-pill-group');
    if (grpPills && !el('btn-groups-fb-toggle')) {
      const fbBtn = document.createElement('button');
      fbBtn.id = 'btn-groups-fb-toggle';
      fbBtn.type = 'button';
      fbBtn.className = 'w-pill';
      fbBtn.textContent = '피드백';
      fbBtn.title = '피드백 입력·기록 펼치기/접기';
      fbBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = grpWin.classList.toggle('fb-open');
        fbBtn.classList.toggle('active', open);
      });
      grpPills.insertBefore(fbBtn, grpPills.firstChild);
    }

    // '(준비)' 텍스트 생략 (렌더링 갱신 시에도 자동 적용)
    const rosterGrid = el('roster-grid');
    const stripReadyLabel = () => {
      if (!rosterGrid) return;
      rosterGrid.querySelectorAll('.stu-chip, .group-box-head, .stage-badge').forEach(node => {
        node.childNodes.forEach(ch => {
          if (ch.nodeType === 3 && ch.nodeValue && ch.nodeValue.includes('(준비)')) {
            ch.nodeValue = ch.nodeValue.replace(/\s*\(준비\)/g, '');
          }
        });
      });
    };
    if (rosterGrid && typeof MutationObserver === 'function') {
      const mo = new MutationObserver(stripReadyLabel);
      mo.observe(rosterGrid, { childList: true, subtree: true, characterData: true });
      stripReadyLabel();
    }
  }

  // 3. 설문(#w-poll): 투표 화면 / 편집 화면 분리 + 빈 '칠판직접' 껍데기 정리
  const pollWin = el('w-poll');
  const pollBody = pollWin && pollWin.querySelector('.widget-body');
  const pollDrawer = pollWin && pollWin.querySelector('.w-drawer');
  if (pollWin && pollBody && pollDrawer) {
    // 상단 컴팩트 바 (투표/편집 전환 + 결과 공개 + 초기화)
    if (!el('poll-mode-bar')) {
      const modeBar = document.createElement('div');
      modeBar.id = 'poll-mode-bar';
      modeBar.className = 'poll-mode-bar';

      const tabVote = document.createElement('button');
      tabVote.id = 'btn-poll-tab-vote';
      tabVote.type = 'button';
      tabVote.className = 'tool-btn active';
      tabVote.textContent = '투표';

      const tabEdit = document.createElement('button');
      tabEdit.id = 'btn-poll-tab-edit';
      tabEdit.type = 'button';
      tabEdit.className = 'tool-btn';
      tabEdit.textContent = '편집';

      const editPanel = document.createElement('div');
      editPanel.id = 'poll-edit-panel';
      editPanel.className = 'poll-edit-panel';

      // 빈 '칠판직접' 껍데기 정리: 직전취소 버튼만 꺼내거나 숨기고 껍데기 제거
      const localGrp = pollDrawer.querySelector('.local-grp');
      if (localGrp) {
        const undoBtn = el('btn-poll-touch-undo');
        if (undoBtn) editPanel.appendChild(undoBtn);
        localGrp.remove();
      }

      // 서랍의 편집 컨트롤을 편집 패널로 이관 (결과 공개·초기화는 상단 바 오른쪽으로)
      const revealBtn = el('btn-poll-reveal');
      const resetBtn = el('btn-poll-reset');
      Array.from(pollDrawer.children).forEach(ch => {
        if (ch === revealBtn || ch === resetBtn) return;
        if (ch.classList && (ch.classList.contains('w-opacity-wrap') || ch.classList.contains('w-font-ctrl-group'))) return;
        editPanel.appendChild(ch);
      });

      // remote.js가 본문 상단으로 옮겨 둔 질문 입력·템플릿·설정 묶음도 편집 패널로 이관
      const pollQ = el('poll-q-input');
      const pollTop = pollQ && pollQ.parentNode && pollQ.parentNode.parentNode;
      if (pollTop && pollTop.parentNode === pollBody) editPanel.appendChild(pollTop);

      const rightWrap = document.createElement('span');
      rightWrap.className = 'poll-mode-right';
      if (revealBtn) rightWrap.appendChild(revealBtn);
      if (resetBtn) rightWrap.appendChild(resetBtn);

      modeBar.appendChild(tabVote);
      modeBar.appendChild(tabEdit);
      modeBar.appendChild(rightWrap);

      const setPollMode = (mode) => {
        const isEdit = mode === 'edit';
        pollWin.classList.toggle('poll-editing', isEdit);
        tabVote.classList.toggle('active', !isEdit);
        tabEdit.classList.toggle('active', isEdit);
      };
      tabVote.addEventListener('click', () => setPollMode('vote'));
      tabEdit.addEventListener('click', () => setPollMode('edit'));

      pollBody.insertBefore(editPanel, pollBody.firstChild);
      pollBody.insertBefore(modeBar, pollBody.firstChild);
    }
  }

  // 4. 알람: 타이머/스톱워치 탭 본문 상단 이동 + 효과음 접기/펼치기 토글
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
    sfxBtn.textContent = '효과음';
    sfxBtn.addEventListener('click', () => {
      const open = sfxRow.classList.toggle('sfx-open');
      sfxBtn.classList.toggle('active', open);
    });
    timerToggleBtn.parentNode.appendChild(sfxBtn);
  }

  // 5. 뽑기: 학생/모둠 + 뽑기수 본문 상단 이동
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

  // 6. 음성: 공개/비공개 선택을 녹음줄로 + 자동수합 새로고침을 미니바로
  const voiceTop = document.querySelector('#w-voice .voice-top-bar');
  const voiceScope = el('voice-scope-select');
  if (voiceTop && voiceScope) {
    voiceTop.insertBefore(voiceScope, voiceTop.firstChild);
  }
  const voiceSync = el('voice-autosync-badge');
  const voicePills = document.querySelector('#w-voice .w-pill-group');
  if (voiceSync && voicePills) {
    voiceSync.textContent = '↻';
    voiceSync.className = 'w-act-pill';
    voiceSync.title = '학생 음성 지금 새로고침';
    voicePills.insertBefore(voiceSync, voicePills.firstChild);
  }

  // 7. 제출함: 자동 새로고침 항상 ON + 미니바에 새로고침 아이콘만 유지
  const subAuto = el('chk-submit-auto');
  if (subAuto) subAuto.checked = true;
  const subRef = el('btn-submit-refresh');
  const subPills = document.querySelector('#w-submit .w-pill-group');
  if (subRef && subPills) {
    subRef.textContent = '↻';
    subRef.className = 'w-act-pill';
    subRef.title = '제출함 지금 새로고침';
    subPills.insertBefore(subRef, subPills.firstChild);
  }

  // 8. QR: 모드 탭(수업/교사/웹주소) + 웹주소 입력줄 본문 상단 이동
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

  // 9. 매체: 이 기기 파일·폰에서 보내기 버튼을 링크 입력줄 옆으로 이동
  const mediaInput = el('media-url-input');
  if (mediaInput && mediaInput.parentNode) {
    ['btn-media-local-file', 'btn-media-phone-send'].forEach(id => {
      const b = el(id);
      if (b) mediaInput.parentNode.appendChild(b);
    });
  }

  // 10. 화상기: 빈 흰 박스 기본 노출 제거 + 상단 바에 '설정' 토글 패널 (cam-more-row 즉시 펼침, 중복 ⚙️ 제거)
  const camWin = el('w-cam');
  const camPane = document.querySelector('#w-cam .pane-scroll');
  const camDrawer = document.querySelector('#w-cam .w-drawer');
  if (camWin && camPane) {
    const camBar = document.createElement('div');
    camBar.className = 'cam-top-bar';
    ['btn-cam-start', 'btn-cam-peer', 'btn-cam-snap', 'btn-cam-stop'].forEach(id => {
      const b = el(id);
      if (b) camBar.appendChild(b);
    });

    const camOptPanel = document.createElement('div');
    camOptPanel.id = 'cam-opt-panel';
    camOptPanel.className = 'cam-opt-panel';
    if (camDrawer) {
      const dupFit = el('btn-cam-fit-drawer');
      if (dupFit) dupFit.remove();
      const dupMore = el('btn-cam-more');
      if (dupMore) dupMore.remove();
      const moreRow = el('cam-more-row');
      if (moreRow) {
        moreRow.style.display = 'flex';
        Array.from(moreRow.children).forEach(ch => camOptPanel.appendChild(ch));
        moreRow.remove();
      }
      Array.from(camDrawer.children).forEach(child => {
        if (child.classList && child.classList.contains('w-font-ctrl-group')) return;
        if (child.classList && child.classList.contains('w-opacity-wrap') && !child.querySelector('#cam-zoom-range')) return;
        camOptPanel.appendChild(child);
      });
    }

    if (camOptPanel.childNodes.length) {
      const optBtn = document.createElement('button');
      optBtn.id = 'btn-cam-opt-toggle';
      optBtn.type = 'button';
      optBtn.className = 'tool-btn';
      optBtn.textContent = '설정';
      optBtn.style.marginLeft = 'auto';
      optBtn.addEventListener('click', () => {
        const open = camOptPanel.classList.toggle('open');
        optBtn.classList.toggle('active', open);
      });
      camBar.appendChild(optBtn);
      camPane.insertBefore(camOptPanel, camPane.firstChild);
    }
    if (camBar.childNodes.length) camPane.insertBefore(camBar, camPane.firstChild);
  }

  // 11. 안내: 강조 버튼을 미니바 옆으로 꺼내기
  document.querySelectorAll('.notice-widget').forEach(nw => {
    const hl = nw.querySelector('.notice-hl-btn');
    const pg = nw.querySelector('.w-pill-group');
    if (hl && pg) {
      hl.classList.remove('tool-btn');
      hl.classList.add('w-pill');
      pg.insertBefore(hl, pg.firstChild);
    }
  });

  // 12. 위젯 ⋮ 메뉴 2개 겹침 방지 & 서랍 불필요 위젯에서 도구 항목 숨김
  const NO_DRAWER_WIDGETS = new Set(['w-board', 'w-cam', 'w-poll', 'w-attendance', 'w-media', 'w-submit', 'w-voice', 'w-qr']);
  document.addEventListener('click', (e) => {
    const menuBtn = e.target.closest('.w-menu-btn');
    if (!menuBtn) return;
    const w = menuBtn.closest('.widget');
    if (!w) return;
    const toolsBtn = el('wctx-tools-btn');
    if (toolsBtn) {
      toolsBtn.style.display = NO_DRAWER_WIDGETS.has(w.id) ? 'none' : '';
    }
  }, true);

  document.addEventListener('pointerdown', (e) => {
    document.querySelectorAll('.widget.tools-open').forEach(w => {
      const dr = w.querySelector('.w-drawer');
      if (dr && !dr.contains(e.target) && !e.target.closest('.w-menu-btn') && !e.target.closest('#widget-ctx-menu')) {
        w.classList.remove('tools-open');
        if (window.state && window.state.widgets && window.state.widgets[w.id]) {
          window.state.widgets[w.id].toolsOpen = false;
        }
      }
    });
  });
})();
