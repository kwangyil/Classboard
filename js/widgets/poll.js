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
