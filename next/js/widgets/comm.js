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
      d.innerHTML = `<span>${escHtml(text)}</span><button class="comm-msg-del" title="메시지 삭제">×</button>`;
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
  function formatTickerCommText(m) {
    if (!m) return '';
    const isAnon = !!(typeof m === 'object' && m.anonymous) || /익명/.test(typeof m === 'string' ? m : (m.text || ''));
    if (isAnon) {
      if (typeof m === 'object' && m.rawMsg) return '💬 ' + String(m.rawMsg).trim();
      const raw = String(typeof m === 'string' ? m : (m.text || '')).trim();
      const quoted = raw.match(/"([^"]+)"/);
      if (quoted) return '💬 ' + quoted[1].trim();
      const cleaned = raw.replace(/^[^:]*:\s*/, '').replace(/익명\s*[:·-]?\s*/g, '').trim();
      return '💬 ' + (cleaned || raw);
    }
    return '💬 ' + String(typeof m === 'string' ? m : (m.text || '')).trim();
  }
  function buildLiveTickerItems() {
    const noticeList = [];
    (state.noticeItems || []).forEach((n, nIdx) => {
      const cfg = state.widgets && state.widgets[n.id];
      if (cfg && (cfg.visible === false || cfg.minimized)) return;
      const domEd = document.querySelector(`#${(typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(n.id) : n.id} .notice-editor`);
      const rawHtml = (domEd && domEd.innerHTML !== undefined) ? domEd.innerHTML : String(n.html || '');
      const tmp = document.createElement('div');
      tmp.innerHTML = String(rawHtml || '').replace(/<br\s*\/?>/gi, ' ').replace(/<\/(div|p|li)>/gi, ' ');
      const text = (tmp.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      noticeList.push({ source: 'notice', widgetId: n.id, ts: nIdx, text: '📋 안내: ' + text });
    });
    const feedItems = [];
    const seenBatch = new Set();
    (state.feedbacks || []).forEach((f, idx) => {
      if (!f || f.className !== state.selectedClass || f.visibility === 'private') return;
      if (f.batchId) {
        if (seenBatch.has(f.batchId)) return;
        seenBatch.add(f.batchId);
        const ts = f.time ? Date.parse(f.time) : (1000000 + idx);
        feedItems.push({
          source: 'feedback',
          widgetId: 'w-groups',
          ts: isNaN(ts) ? (1000000 + idx) : ts,
          text: `👏 ${f.batchLabel || '일괄'} (${f.batchCount || 1}명): ${f.text || ''}`
        });
      } else {
        const ts = f.time ? Date.parse(f.time) : (1000000 + idx);
        feedItems.push({
          source: 'feedback',
          widgetId: 'w-groups',
          ts: isNaN(ts) ? (1000000 + idx) : ts,
          text: `👏 ${f.targetName || ''}: ${f.text || ''}`
        });
      }
    });
    (state.commMessages || []).forEach((m, idx) => {
      const text = formatTickerCommText(m);
      if (!text) return;
      const ts = (m && typeof m === 'object' && m.time) ? Date.parse(m.time) : (2000000 + idx);
      feedItems.push({
        source: 'comm',
        widgetId: 'w-comm',
        ts: isNaN(ts) ? (2000000 + idx) : ts,
        text
      });
    });
    feedItems.sort((a, b) => a.ts - b.ts);
    return noticeList.concat(feedItems.slice(-20));
  }
  function updateTickerClock() {
    const el = document.getElementById('live-ticker-clock');
    if (!el) return;
    const parts = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const get = t => (parts.find(x => x.type === t) || {}).value || '';
    el.textContent = get('month') + '월 ' + get('day') + '일 ' + get('weekday') + ' ' + get('hour') + ':' + get('minute');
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
  function renderLiveTicker() {
    const bar = document.getElementById('live-ticker-bar');
    const track = document.getElementById('live-ticker-track');
    const dockBtn = document.getElementById('btn-dock-ticker');
    if (!bar || !track) return;
    const on = state.tickerEnabled !== false;
    bar.classList.toggle('off', !on);
    if (dockBtn) dockBtn.classList.toggle('active', on);
    const items = buildLiveTickerItems();
    track.innerHTML = '';
    if (!items.length) {
      track.classList.add('static-mode');
      const empty = document.createElement('span');
      empty.style.cssText = 'font-size:16px;color:#94a3b8;font-weight:700;';
      empty.textContent = '안내·피드백·소통이 이곳에 흘러갑니다.';
      track.appendChild(empty);
      return;
    }
    const appendPass = () => {
      items.forEach(it => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'live-ticker-item ' + (it.source === 'comm' ? 'src-comm' : (it.source === 'notice' ? 'src-notice' : 'src-fb'));
        b.textContent = it.text;
        b.addEventListener('click', () => {
          const cfg = state.widgets[it.widgetId];
          if (cfg) {
            cfg.visible = true;
            cfg.minimized = false;
            bringToFront(it.widgetId);
            applyWidgets();
            persistLocal();
          }
        });
        track.appendChild(b);
      });
    };
    appendPass();
    if (items.length > 1 || (items[0] && items[0].text.length > 40)) { appendPass(); track.classList.remove('static-mode'); }
    else { track.classList.add('static-mode'); track.style.animationDuration = ''; }
    const dur = Math.max(16, Math.min(60, Math.max(3, items.length) * 6));
    track.style.animationDuration = dur + 's';
  }
