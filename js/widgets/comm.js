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
      toKey,
      rec: LessonNet.rec(state.selectedClass, { kind: 'comm', from: anon ? '익명' : fromStu, to: toStu === '선생님' ? [] : [toStu], text: msg })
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
    setWidgetPan(document.getElementById('w-comm'), 'send');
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

  // 학생이 보내는 횟수와 멈추기. 서버가 막으므로 학생 화면을 새로고침하지 않아도 바로 통한다.
  function paintCommLimit() {
    const max = typeof state.commMax === 'number' ? state.commMax : 3, b = document.getElementById('btn-comm-stop');
    b.textContent = state.commStop ? '다시 받기' : '멈추기'; b.classList.toggle('active', !!state.commStop);
    document.getElementById('comm-max-select').value = String(max);
  }
  document.getElementById('btn-comm-stop').addEventListener('click', () => { state.commStop = !state.commStop; paintCommLimit(); persistLocal(); window.__cbSyncStudentGate(false); showToast(state.commStop ? '학생이 보내는 것을 멈췄습니다' : '학생이 다시 보낼 수 있습니다'); });
  document.getElementById('comm-max-select').addEventListener('change', (e) => { state.commMax = Number(e.target.value); persistLocal(); window.__cbSyncStudentGate(false); showToast(state.commMax ? `한 사람이 한 시간에 ${state.commMax}번까지` : '횟수 제한을 풀었습니다'); });
  // 답한 질문은 띠와 폰에서 내린다. 기록은 그대로 둔다
  function askDone(id) {
    const m = (state.commMessages || []).find(x => x && x.id === id); if (!m) return false;
    m.done = true; persistLocal(); renderComm(); if (window.__cbRemoteNotify) window.__cbRemoteNotify(); return true;
  }
  function renderComm() {
    paintCommLimit();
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
          `<span>${stuHtml(stu)}</span>` +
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
      const raw = tkPlain(text), q = raw.match(/^\[질문 · ([^\]]*)\]\s*(.*)$/);
      d.classList.add(q ? 'is-q' : 'is-comm');
      d.innerHTML = `<span class="m-raw">${escHtml(q ? `🙋 질문: ${q[2]}` : text)}</span><span class="m-neat">${escHtml(q ? `질문: ${q[2]}` : tkName(raw).replace(/: "(.*)"$/, ': $1'))}</span>${q && !m.done ? '<button type="button" class="tool-btn comm-done">답함</button>' : ''}<button class="comm-msg-del" title="메시지 삭제">×</button>`;
      d.classList.toggle('done', !!(m && m.done));
      const dn = d.querySelector('.comm-done'); if (dn) dn.addEventListener('click', () => askDone(m.id));
      d.querySelector('.comm-msg-del').addEventListener('click', () => {
        const removed = state.commMessages.splice(i, 1)[0];
        if (removed && /^sc_/.test(removed.id || '')) state.commGone = (state.commGone || []).concat(removed.id).slice(-400); // 서버 목록에서 다시 들어오지 않게
        if (removed && removed.rec) LessonNet.unrec(removed.cls || String(removed.toKey).split('_')[0], removed.rec);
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
  // 칠판에서 이 반의 피드백과 소통을 비운다. 시트의 기록은 그대로다. 서버에 있는 것이 다시 들어오지 않게 무엇을 비웠는지 적어 둔다.
  function clearTalk(cls) {
    const fb = (state.feedbacks || []).filter(f => f.className === cls), cm = (state.commMessages || []).filter(m => m && typeof m === 'object');
    state.fbGone = Array.from(new Set((state.fbGone || []).concat(fb.flatMap(f => [f.srvKey, f.id && 'id:' + f.id, f.batchId && 'id:' + f.batchId].filter(Boolean))))).slice(-400);
    state.commGone = Array.from(new Set((state.commGone || []).concat(cm.map(m => m.id).filter(id => /^sc_/.test(id || ''))))).slice(-400);
    state.feedbacks = (state.feedbacks || []).filter(f => f.className !== cls);
    state.commMessages = []; deleteClassKeys(state.commStats, cls);
    return fb.length + cm.length;
  }
  // === 12. 피드백·소통 한 줄 흘러가기 ===
  // 왼쪽은 안내, 오른쪽은 피드백·소통·질문을 하나씩. 창이 떠 있든 닫혀 있든 늘 흐른다(선생님 12-30).
  const tkPlain = (t) => String(t || '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ').trim();
  const tkName = (t) => String(t || '').replace(/(^|[\s,])\d{4,5}\s+(?=[가-힣])/g, '$1').trim();
  function tickerNotice() {
    return (state.noticeItems || []).map(n => {
      const ed = document.querySelector(`#${CSS.escape(n.id)} .notice-editor`), tmp = document.createElement('div');
      tmp.innerHTML = String((ed ? ed.innerHTML : n.html) || '').replace(/<br\s*\/?>/gi, ' ').replace(/<\/(div|p|li)>/gi, ' ');
      return { id: n.id, text: (tmp.textContent || '').replace(/\s+/g, ' ').trim() };
    }).filter(n => n.text);
  }
  function tickerTalk() {
    const out = [], seen = new Set(), at = (t, i) => { const v = Date.parse(t); return isNaN(v) ? i : v; };
    (state.feedbacks || []).forEach((f, i) => {
      if (!f || f.className !== state.selectedClass || f.visibility === 'private' || (f.batchId && seen.has(f.batchId))) return;
      if (f.batchId) seen.add(f.batchId);
      out.push({ key: f.batchId || f.id, kind: 'fb', tag: '피드백', w: 'w-groups', at: at(f.time, i), text: tkPlain(`${f.batchId ? `${f.batchLabel || '여러 명'} ${f.batchCount || 1}명` : tkName(f.targetName)}: ${String(f.text || '').replace(/^\[(칭찬)\]\s*/, '')}`) });
    });
    (state.commMessages || []).forEach((m, i) => {
      if (m && m.done) return; // 답한 질문
      const o = m && typeof m === 'object' ? m : { text: String(m || '') }, raw = tkPlain(o.text), q = raw.match(/^\[질문 · ([^\]]*)\]\s*(.*)$/), c = raw.match(/^(.*?) → (.*?): "?(.*?)"?$/);
      const text = q ? q[2] : o.anonymous ? tkPlain(o.rawMsg) || raw : c ? `${tkName(c[1])} → ${tkName(c[2])}: ${c[3]}` : raw;
      if (text) out.push({ key: o.id || 'c' + i + text, kind: q ? 'q' : 'comm', tag: q ? '질문' : '소통', w: 'w-comm', at: at(o.time, i), text });
    });
    return out.sort((a, b) => b.at - a.at).slice(0, 8);
  }
  function updateTickerClock() {
    const parts = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const get = t => (parts.find(x => x.type === t) || {}).value || '';
    document.querySelectorAll('.bd-clock').forEach(el => { el.innerHTML = `<b>${get('hour')}:${get('minute')}</b><span>${get('month')}월 ${get('day')}일 ${get('weekday')}</span>`; });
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
  function openFromTicker(id) {
    const cfg = state.widgets[id]; if (!cfg) return;
    cfg.visible = true; cfg.minimized = false; bringToFront(id); applyWidgets(); persistLocal();
  }
  // 자리를 넘는 글만 흐르게 한다. loop면 끝없이, 아니면 끝까지 한 번
  function tickerRun(box, text, loop) {
    const run = box.querySelector('.tk-run'), w = box.querySelector('.tk-view').clientWidth;
    run.style.animation = 'none'; run.textContent = text; run.classList.remove('dup');
    const len = run.scrollWidth, over = len > w + 2;
    if (!over || !w) return 0;
    const sec = Math.max(6, len / 90); // 1초에 90칸쯤이면 뒷자리에서도 따라 읽는다
    if (loop) { run.innerHTML = '<span></span><span aria-hidden="true"></span>'; run.childNodes.forEach(x => { x.textContent = text; }); run.style.animation = `tkLoop ${sec}s linear infinite`; return 0; }
    run.style.setProperty('--tk', `${w - len}px`); run.style.animation = `tkOnce ${sec * (len - w) / len + 3}s linear forwards`;
    return sec * (len - w) / len + 3;
  }
  const Ticker = {
    noteKey: '', talk: [], cur: '', t: 0, known: null,
    next(key) {
      clearTimeout(this.t);
      const box = document.getElementById('tk-talk'); if (box.hidden || !this.talk.length) { this.cur = ''; return; }
      const i = this.talk.findIndex(x => x.key === (key || this.cur)), it = this.talk[key ? Math.max(0, i) : (i + 1) % this.talk.length];
      const same = it.key === this.cur && !key; this.cur = it.key; this.w = it.w;
      if (!same) { const tag = box.querySelector('.tk-tag'); tag.textContent = it.tag; tag.className = 'tk-tag ' + it.kind; box.classList.remove('in'); void box.offsetWidth; box.classList.add('in'); }
      const run = same ? 0 : tickerRun(box, it.text, false);
      this.t = setTimeout(() => this.next(), Math.max(5000, run * 1000 + 1500));
    },
    draw(force) {
      const bar = document.getElementById('live-ticker-bar'), nb = document.getElementById('tk-note'), tb = document.getElementById('tk-talk'), on = state.tickerEnabled !== false;
      bar.classList.toggle('off', !on); document.getElementById('btn-dock-ticker').classList.toggle('active', on);
      const notes = tickerNotice(), text = notes.map(n => n.text).join('   ·   '), talk = tickerTalk();
      const had = nb.hidden + '|' + tb.hidden; nb.hidden = !text; tb.hidden = !talk.length;
      document.getElementById('tk-empty').hidden = !!text || !!talk.length;
      this.note = notes[0] && notes[0].id;
      const wide = had !== nb.hidden + '|' + tb.hidden;
      if (text && (force || wide || text !== this.noteKey)) tickerRun(nb, text, true);
      this.noteKey = text;
      const fresh = this.known && talk.find(x => !this.known.has(x.key)); this.known = new Set(talk.map(x => x.key));
      this.talk = talk;
      if (fresh) this.next(fresh.key); else if (talk.length && (force || wide || !talk.some(x => x.key === this.cur))) this.next(talk.some(x => x.key === this.cur) ? this.cur : talk[0].key);
    }
  };
  document.getElementById('tk-note').addEventListener('click', () => Ticker.note && openFromTicker(Ticker.note));
  document.getElementById('tk-talk').addEventListener('click', () => Ticker.w && openFromTicker(Ticker.w));
  new ResizeObserver(() => { const w = document.getElementById('live-ticker-bar').clientWidth; if (w && w !== Ticker.wide) { Ticker.wide = w; Ticker.draw(true); } }).observe(document.getElementById('live-ticker-bar'));
  let gateT = 0;
  function renderLiveTicker() {
    if (!document.getElementById('live-ticker-bar')) return;
    Ticker.draw();
    // 안내를 고치면 잠깐 뒤에 학생 화면에도 보낸다
    clearTimeout(gateT); gateT = setTimeout(() => { if (window.__cbSyncStudentGate) window.__cbSyncStudentGate(false); }, 1500);
  }
  window.__cbWidgetsShown = () => { renderLiveTicker(); if (window.__cbCamShown) window.__cbCamShown(); };
