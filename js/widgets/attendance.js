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

