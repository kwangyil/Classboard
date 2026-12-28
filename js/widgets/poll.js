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
    let opts = '<option value="">저장 질문...</option>';
    (state.savedPollQuestions || []).forEach(q => {
      opts += `<option value="${escHtml(q.id)}">${escHtml(String(q.question || '').slice(0, 22))}</option>`;
    });
    sel.innerHTML = opts;
    if (prev && Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  }
  // ----- 학생 기기로 하는 투표. 시작하면 표가 저절로 모이고, 질문을 바꾸면 새 투표로 다시 시작한다 -----
  const pollShape = () => JSON.stringify([state.pollQuestion, state.pollOptions, !!state.pollMulti, !!state.pollRequireName]);
  const pollChanged = () => !!state.remotePollId && !!state.pollOpenShape && state.pollOpenShape !== pollShape();
  let pollOpening = false, pollPulling = false;
  function pollMerge() { state.pollVotes = (state.pollFar || []).concat(state.pollHand || []); }
  async function startPoll() {
    if (pollOpening) return;
    if ((state.pollOptions || []).length < 2) { showToast('답을 두 개 이상 넣어 주세요'); return; }
    const cls = state.selectedClass, pid = 'P' + Date.now().toString().slice(-6), shape = pollShape();
    pollOpening = true; renderPoll();
    try {
      await apiPost('poll_create', { pollId: pid, className: cls, question: state.pollQuestion, options: state.pollOptions, multi: !!state.pollMulti, requireName: !!state.pollRequireName });
      if (state.selectedClass === cls) {
        Object.assign(state, { remotePollId: pid, pollOpenShape: shape, pollFar: [], pollHand: [], pollVotes: [], pollPeople: 0, pollRevealed: false });
        pollMultiSelected.clear(); setWidgetPan(document.getElementById('w-poll'), null); persistLocal(); refreshQr(); window.__cbSyncStudentGate(true);
        showToast('투표를 시작했습니다. 10초쯤 뒤 학생 화면에 나옵니다');
      }
    } catch (e) { showToast('투표를 시작하지 못했습니다: ' + e.message); }
    pollOpening = false; renderPoll();
  }
  async function endPoll() {
    if (!state.remotePollId) return;
    await pullPoll(); // 마지막 표까지 모으고 닫는다
    state.remotePollId = ''; state.pollOpenShape = ''; persistLocal(); renderPoll(); window.__cbSyncStudentGate(true); showToast('투표를 끝냈습니다');
  }
  async function pullPoll() {
    const id = state.remotePollId; if (!id || pollPulling || pollChanged()) return;
    pollPulling = true;
    try {
      const r = await apiGet('poll_results', { pollId: id });
      if (state.remotePollId === id && !pollChanged()) {
        const far = []; ((r && r.counts) || []).forEach((c, i) => { for (let k = 0; k < Number(c || 0); k++) far.push(i); });
        if (JSON.stringify(far) !== JSON.stringify(state.pollFar || []) || state.pollPeople !== r.totalVotes) { state.pollFar = far; state.pollPeople = Number(r.totalVotes) || 0; pollMerge(); persistLocal(); renderPoll(); }
      }
    } catch (_) {}
    pollPulling = false;
  }
  setInterval(() => { const w = state.widgets && state.widgets['w-poll']; if (document.visibilityState === 'visible' && w && w.visible && !SIDE_PAGE && !document.getElementById('student-mode-root').classList.contains('open')) pullPoll(); }, 4000);
  function renderPoll() {
    const open = !!state.remotePollId, go = document.getElementById('btn-poll-remote-create'), changed = pollChanged();
    go.hidden = open && !changed; go.disabled = pollOpening;
    go.textContent = pollOpening ? '시작하는 중' : changed ? '바꾼 질문으로 다시 투표' : '투표 시작';
    document.getElementById('btn-poll-end').hidden = !open;
    document.getElementById('btn-poll-reveal').classList.toggle('go', open && !changed);
    document.getElementById('poll-q-display').textContent = state.pollQuestion;
    document.getElementById('poll-count-pill').textContent = open ? `투표 중 · ${(state.pollPeople || 0) + (state.pollHand || []).length}명` : `${state.pollVotes.length}표`;
    refreshPollAnswerSelect();
    refreshSavedPollSelect();

    const rBadge = document.getElementById('poll-remote-badge');
    if (rBadge) {
      if (state.remotePollId) {
        rBadge.style.display = changed ? 'block' : 'none';
        rBadge.textContent = '질문이나 답을 바꿨습니다. 학생 화면에는 아직 앞의 질문이 있습니다';
        const qb = document.getElementById('poll-qr-box');
        if (qb && !changed) {
          qb.style.display = 'block';
          const pollQrUrl = studentQrUrl('poll', { pollId: state.remotePollId });
          const pImg = document.getElementById('poll-qr-img');
          if (pImg) pImg.dataset.rawUrl = pollQrUrl;
          renderQrLocal('poll-qr-img', pollQrUrl, 170);
        }
      } else {
        rBadge.style.display = 'none';
        const qb = document.getElementById('poll-qr-box'); if (qb) qb.style.display = 'none';
      }
    }
    if (!open || changed) { const qb2 = document.getElementById('poll-qr-box'); if (qb2) qb2.style.display = 'none'; }
    const grid = document.getElementById('poll-touch-grid');
    const multiBar = document.getElementById('poll-multi-bar');
    const resBox = document.getElementById('poll-result-box');
    const blindBox = document.getElementById('poll-blind-status');
    const revealBtn = document.getElementById('btn-poll-reveal');
    if (revealBtn) revealBtn.textContent = state.pollRevealed ? '결과 가리기' : '결과 보기';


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
        const barW = (total && c > 0) ? Math.max(4, Math.round((c / maxCnt) * 100)) : 0;
        const isCorrect = state.pollCorrectIdx === i;
        const label = o ? `${i + 1}. ${escHtml(o)}` : `${i + 1}번`;
        return `
          <div class="poll-bar-row${isCorrect ? ' is-correct' : ''}" style="--c:var(--c${i % 6})">
            <div class="poll-bar-head">
              <span>${label}${isCorrect ? '<span class="poll-ans-badge">정답</span>' : ''}</span>
              <span>${c}표 (${pct}%)</span>
            </div>
            <div class="poll-bar-track">
              <div class="poll-bar-fill" style="width:${barW}%;"></div>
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
      blindBox.textContent = open ? '표는 저절로 모입니다. [결과 보기]를 누르면 그래프가 나옵니다' : '[투표 시작]을 누르면 학생 화면에 나옵니다. 칠판을 눌러 투표해도 됩니다';
    }
    grid.innerHTML = '';
    state.pollOptions.forEach((opt, i) => {
      const b = document.createElement('button');
      b.className = 'poll-touch-btn' + (state.pollMulti && pollMultiSelected.has(i) ? ' selected' : '');
      b.disabled = pollLock; b.style.setProperty('--c', `var(--c${i % 6})`);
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
        if (state.remotePollId) { state.pollHand = (state.pollHand || []).concat(i); pollMerge(); } else state.pollVotes.push(i);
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
