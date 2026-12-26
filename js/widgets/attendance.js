  // === 4. 출결 현황 (사유 프리셋 + 자리비움 + 현황 요약 + 결석·조퇴·자리비움 연동) ===
  const ATT_REASON_PRESETS = ['병결', '무단결', '인정결', '공결', '알 수 없음'];
  const ATT_AWAY_PRESETS = ['보건실', '상담', '도움반', '동아리·행사', '대회·연습', '행정실·교무실', '기타'];
  let attOpenStu = '';
  function closeAttPan() {
    attOpenStu = '';
    document.getElementById('att-quick-modal').classList.remove('open');
    renderAttendance();
  }
  function ensureAttQuickModal() {
    const m = document.getElementById('att-quick-modal');
    if (!m.firstChild) {
      m.innerHTML =
        '<b id="att-qm-title"></b>' +
        '<div id="att-qm-statuses" class="seg"></div>' +
        '<div id="att-qm-reason-wrap" class="p-row"><b>사유</b><div class="p-g"><span id="att-qm-reasons" class="p-g"></span>' +
        '<input id="att-qm-memo" type="text" class="tool-btn grow" autocomplete="off" placeholder="직접 쓰기" /></div></div>';
      m.querySelector('#att-qm-memo').addEventListener('keydown', (e) => { if (e.key === 'Enter') closeAttPan(); });
    }
    return m;
  }

  function openAttQuickModal(stu) {
    if (attOpenStu === stu) { closeAttPan(); return; }
    attOpenStu = stu;
    const m = ensureAttQuickModal();
    const key = state.selectedClass + '_' + stu;
    if (!state.attendanceMemo) state.attendanceMemo = {};
    m.querySelector('#att-qm-title').textContent = stu;

    const renderModalBody = () => {
      const cur = state.attendanceMap[key] || '출석';
      const memoVal = state.attendanceMemo[key] || '';
      const stWrap = m.querySelector('#att-qm-statuses');
      stWrap.innerHTML = '';
      ['출석', '지각', '조퇴', '결석', '자리비움'].forEach(st => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tool-btn' + (cur === st ? ' active' : '');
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
            closeAttPan();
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
        rWrap.style.display = '';
        rList.innerHTML = '';
        const presets = cur === '자리비움' ? ATT_AWAY_PRESETS : ATT_REASON_PRESETS;
        presets.forEach(reason => {
          const cb = document.createElement('button');
          cb.type = 'button';
          cb.className = 'tool-btn' + (memoVal === reason ? ' active' : '');
          cb.textContent = reason;
          cb.addEventListener('click', () => {
            state.attendanceMemo[key] = (state.attendanceMemo[key] === reason) ? '' : reason;
            persistLocal();
            renderAttendance();
            if (state.attendanceMemo[key]) closeAttPan();
            else renderModalBody();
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
    renderAttendance();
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
      card.className = 'att-card' + (cur !== '출석' ? ' st-' + cur : '') + (stu === attOpenStu ? ' sel' : '');
      const subText = cur !== '출석' ? (memoVal ? (cur + ' · ' + memoVal) : cur) : '';
      card.innerHTML =
        `<div class="att-name">${stuHtml(stu)}</div>` +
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
      sumBar.innerHTML = ['출석', '지각', '조퇴', '결석', '자리비움'].filter(st => st === '출석' || counts[st])
        .map(st => `<b class="c-${st}">${st} ${counts[st]}</b>`).join('');
    }
  }

