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
