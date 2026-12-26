  // === 8. 말을 글로 ===
  // 전사 키는 서버에만 있다(classboard-gas의 Voice.js). 화면은 녹음을 보내고, 밀린 것을 차례로 바꿔 달라고 부르기만 한다.
  function getLocalDateYmd(d) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d instanceof Date ? d : new Date());
  }
  function normalizeVoiceDate(val) {
    const m = String(val == null ? '' : val).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
  }
  const STT_PENDING = (s) => !String(s || '').trim() || /확인필요|^\(음성\)$/.test(s);
  const voicePeriod = () => (typeof LessonDay === 'object' && (LessonDay.lesson() || {}).p) || '';

  // 밀린 녹음 바꾸기. 순서와 한도는 서버가 정한다. 여러 건이면 둘이 나눠 한다.
  const SttLoop = {
    n: 0, t: 0, noKey: false,
    can() { return !SIDE_PAGE && !TRIAL && !document.getElementById('student-mode-root').classList.contains('open') && (hasGasServer() || !!(state.gasUrl && state.apiToken)); },
    kick(sec) { clearTimeout(this.t); this.t = setTimeout(() => { if (this.can() && !this.n) this.work(); }, (sec || 0) * 1000); },
    async work() {
      this.n++;
      try {
        for (;;) {
          const r = await apiPost('voice_text', { id: 'next', rosters: state.rosters });
          const had = this.noKey; this.noKey = !!r.noKey;
          if (had !== this.noKey) renderVoiceNotes();
          if (r.wait || r.pending) { this.kick((r.wait || 60) + 1); break; }
          if (!r.id || r.noKey) break;
          this.got(r);
          if (r.left > 0 && this.n < 2) this.work();
        }
      } catch (_) { this.kick(60); }
      this.n--;
    },
    got(r) {
      if (r.kind === 'tfb') { Say.show(r); return; }
      const v = (state.voiceNotes || []).find(x => x.remoteId === r.id);
      if (v) { v.text = r.text; v.pending = false; persistLocal(); renderVoiceNotes(); }
    }
  };
  setTimeout(() => SttLoop.kick(), 6000);
  setInterval(() => { if (document.visibilityState === 'visible') SttLoop.kick(); }, 180000);

  // 예전에 이 기기에 넣어 둔 전사 키: Groq 키면 서버로 옮기고, 기기에서는 지운다.
  (function moveOldSttKey() {
    const key = (localStorage.getItem('cb_v4_stt_key') || '').trim();
    const drop = () => ['cb_v4_stt_key', 'cb_v4_stt_provider', 'cb_v4_stt_profile_synced'].forEach(k => localStorage.removeItem(k));
    if (!/^gsk_/.test(key)) { drop(); return; }
    setTimeout(() => { if (SttLoop.can()) apiPost('stt_status', {}).then(r => r.has ? r : apiPost('stt_key_set', { key })).then(r => { if (r.has) { drop(); SttLoop.kick(); } }).catch(() => {}); }, 3500);
  })();

  // ----- 선생님이 말로 남기기 (활동 창, 폰 리모컨) -----
  const Say = {
    rec: null, at: 0, clock: 0, hint: '', sr: null,
    visKey: 'cb_say_vis' + SFX,
    vis() { return localStorage.getItem(this.visKey) === 'public' ? 'public' : 'private'; },
    msg(t, bad) { const el = document.getElementById('say-status'); el.textContent = t; el.classList.toggle('bad', !!bad); },
    paint() {
      const on = !!this.rec, b = document.getElementById('btn-say'), v = this.vis();
      b.textContent = on ? '그만하고 저장' : '말로 남기기';
      b.classList.toggle('recording', on);
      document.getElementById('btn-say-cancel').hidden = !on;
      document.querySelectorAll('[data-say-vis]').forEach(x => x.classList.toggle('active', x.dataset.sayVis === v));
    },
    async toggle() {
      if (this.rec) { this.rec.stop(); return; }
      setWidgetPan(document.getElementById('w-groups'), 'say');
      let st;
      try { st = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (_) { this.msg('마이크를 쓸 수 없습니다. 주소창 옆에서 마이크를 허용해 주세요', true); return; }
      const chunks = [], rec = new MediaRecorder(st);
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        st.getTracks().forEach(t => t.stop()); clearInterval(this.clock);
        try { if (this.sr) this.sr.stop(); } catch (_) {}
        const drop = rec.dropped; this.rec = null; this.paint();
        if (drop) { this.msg('버렸습니다'); return; }
        this.msg('저장하는 중');
        await new Promise(r => setTimeout(r, 400));   // 브라우저가 들은 마지막 말을 기다린다
        this.send(await blobToB64(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })), rec.mimeType, this.hint, this.cls);
      };
      this.hint = '';
      try {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SR) { const sr = this.sr = new SR(); sr.lang = 'ko-KR'; sr.continuous = true; sr.interimResults = true; sr.onresult = (e) => { this.hint = Array.from(e.results).map(r => r[0].transcript).join(' ').trim(); }; sr.start(); }
      } catch (_) {}
      rec.start(); this.rec = rec; this.cls = state.selectedClass; this.at = Date.now(); this.paint();
      const tick = () => { const s = Math.floor((Date.now() - this.at) / 1000); this.msg(`듣고 있습니다 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); };
      tick(); clearInterval(this.clock); this.clock = setInterval(tick, 1000);
    },
    cancel() { if (this.rec) { this.rec.dropped = true; this.rec.stop(); } },
    async send(b64, mime, hint, at) {
      const cls = at || state.selectedClass, visibility = this.vis();
      try {
        const r = await apiPost('teacher_feedback', {
          className: cls, lessonId: state.lessonId, targetType: 'class', targetName: cls + '반', type: visibility === 'private' ? 'memo' : 'praise', visibility,
          text: '', hint: hint || '', audioBase64: b64, audioMime: mime || 'audio/webm', names: state.rosters[cls] || [], p: voicePeriod()
        });
        if (r.pending) { SttLoop.noKey = !!r.noKey; this.msg(r.noKey ? '녹음은 남겼습니다. [설정]에 전사 키를 넣으면 글이 됩니다' : '녹음을 남겼습니다. 글은 잠시 뒤에 채워집니다'); if (!r.noKey) SttLoop.kick((r.wait || 5) + 1); }
        else this.show(Object.assign({ className: cls, visibility }, r));
        return r;
      } catch (e) { this.msg('저장하지 못했습니다: ' + e.message, true); showToast('말한 것을 저장하지 못했습니다'); return null; }
    },
    // 비공개는 칠판에 내용도 이름도 띄우지 않는다. 시트에서만 본다.
    show(r) {
      const none = /^\((말소리 없음|글로 바꾸지 못함)\)$/.test(r.text || ''), who = (r.sure || []).map(getShortName), maybe = (r.maybe || []).map(getShortName);
      if (none) { this.msg('말소리를 알아듣지 못했습니다. 녹음은 남아 있습니다', true); return; }
      if (r.visibility === 'private') { this.msg(who.length ? '비공개로 그 학생에게 남겼습니다' : '비공개로 남겼습니다. 이름을 정하지 못해 학생에게는 붙이지 않았습니다'); return; }
      this.msg((who.length ? who.join(', ') : maybe.length ? `학생에게 붙이지 않음(${maybe.join(', ')} 가운데 누구인지 모름)` : '반 전체') + ': ' + r.text);
      if (r.className !== state.selectedClass || state.feedbacks.some(f => f.id === r.id)) return;
      state.feedbacks.push({ id: r.id, srvKey: 'id:' + r.id, className: r.className, targetType: who.length ? 'student' : 'class', targetName: (r.sure || []).join(', ') || r.className + '반', type: 'praise', visibility: 'public', text: r.text, time: new Date().toISOString() });
      persistLocal(); renderRoster();
    }
  };
  function blobToB64(blob) {
    return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result || '').split(',')[1] || ''); f.onerror = () => no(new Error('녹음을 읽지 못했습니다')); f.readAsDataURL(blob); });
  }

  // ----- 제출 창의 [녹음]: 학생이 낸 것 -----
  let voiceLoadBusy = false, voiceLoadErr = '';
  function voiceGroupNo(v) { return Number(state.groupAssignments[state.selectedClass + '_' + v.targetName]) || Number((String(v.groupName).match(/\d+/) || [])[0]) || 0; }
  function loadVoiceSubs(silent) {
    if (voiceLoadBusy || (!hasGasServer() && !state.gasUrl)) return;
    voiceLoadBusy = true;
    const cls = state.selectedClass, today = getLocalDateYmd();
    apiGet('voice_list', {}).then(r => {
      if (state.selectedClass !== cls) return;
      voiceLoadErr = '';
      state.voiceNotes = ((r && r.items) || []).filter(it => normalizeVoiceDate(it.date) === today && normalizeRosterClassName(it.className) === normalizeRosterClassName(cls)).map(it => ({
        remoteId: it.id, fileId: it.fileId, driveUrl: it.driveUrl, time: it.time, groupName: it.groupName || '', category: it.category || '',
        targetName: `${it.studentNo || ''} ${it.studentName || ''}`.trim(), pending: STT_PENDING(it.transcript), text: STT_PENDING(it.transcript) ? '' : it.transcript
      }));
      persistLocal();
      if (state.voiceNotes.some(v => v.pending)) SttLoop.kick();
      renderVoiceNotes(silent);
    }).catch(e => { voiceLoadErr = e.message; if (!silent) renderVoiceNotes(); }).finally(() => { voiceLoadBusy = false; });
  }
  function renderVoiceNotes(keepTyping) {
    state.voiceNotes = (state.voiceNotes || []).filter(v => v.remoteId && 'pending' in v); // 예전 음성 창에 남은 선생님 메모는 칠판에 띄우지 않는다
    if (state.submitKind !== 'voice') return;
    const box = document.getElementById('submit-items-box'), bar = document.getElementById('submit-missing-bar'), notes = state.voiceNotes;
    if (document.querySelector('#submit-items-box .submit-fb-inline.open') && keepTyping !== false) return;   // 피드백을 쓰는 중에는 그대로 둔다
    const list = getActiveRosterList(), groups = getClassGroupNumbers(list), inGroup = (g) => list.filter(s => Number(state.groupAssignments[state.selectedClass + '_' + s]) === g);
    const missG = groups.filter(g => inGroup(g).length && !notes.some(v => voiceGroupNo(v) === g)), missS = list.filter(s => !notes.some(v => v.targetName === s));
    const byG = groups.some(g => inGroup(g).length), miss = byG ? missG.map(g => g + '모둠') : missS;
    document.getElementById('submit-stat-pill').textContent = `${notes.length}건 · 안 낸 ${byG ? '모둠' : '학생'} ${miss.length}`;
    bar.style.display = 'flex';
    bar.innerHTML = miss.length ? `<span>안 낸 ${byG ? '모둠' : '학생'}</span>` + miss.map(s => `<span class="missing-stu-chip">${escHtml(s)}</span>`).join('') : '<span>모두 냈습니다</span>';
    const card = (v, i) => `<div class="info-card sub-voice">
        <div class="sub-voice-h"><b>${escHtml(v.targetName || '이름 없음')}</b> <span>${escHtml((String(v.time || '').match(/(오[전후]\s*)?\d{1,2}:\d{2}/) || [''])[0])}${v.category && v.category !== '발표' ? ' · ' + escHtml(v.category) : ''}</span></div>
        <p${v.pending ? ' class="wait"' : ''}>${escHtml(v.pending ? (SttLoop.noKey ? '전사 키가 없어 글로 바꾸지 못했습니다. 들을 수는 있습니다' : '글로 바꾸는 중') : v.text)}</p>
        <div class="p-g"><button type="button" class="tool-btn" data-voice-play="${i}">듣기</button>${v.pending ? '' : `<button type="button" class="tool-btn" data-voice-redo="${i}">글로 다시</button>`}<button type="button" class="tool-btn" data-sub-fb-toggle="v${i}">피드백</button></div>
        <div class="submit-fb-inline" id="sub-fb-row-v${i}"><input class="tool-btn" id="sub-fb-inp-v${i}" style="flex:1;text-align:left;" placeholder="${escHtml(v.targetName)} 피드백" /><button type="button" class="tool-btn active" data-sub-fb-send="v${i}" data-sub-stu="${escHtml(v.targetName)}">전송</button></div>
      </div>`;
    const by = {}; notes.forEach((v, i) => { (by[voiceGroupNo(v)] = by[voiceGroupNo(v)] || []).push(card(v, i)); });
    const keys = Object.keys(by).map(Number).sort((a, b) => (a || 99) - (b || 99));
    box.innerHTML = notes.length ? keys.map(g => (keys.length > 1 || g ? `<h4 class="sub-group">${g ? g + '모둠' : '모둠 없음'}</h4>` : '') + by[g].join('')).join('') : `<div class="info-card">${voiceLoadErr ? '불러오지 못했습니다: ' + escHtml(voiceLoadErr) : '오늘 낸 녹음이 여기에 모입니다'}</div>`;
    bindSubmitFeedback(box);
    box.querySelectorAll('[data-voice-play]').forEach(b => b.addEventListener('click', () => playVoice(notes[b.dataset.voicePlay], b)));
    box.querySelectorAll('[data-voice-redo]').forEach(b => b.addEventListener('click', () => {
      const v = notes[b.dataset.voiceRedo]; b.disabled = true; b.textContent = '바꾸는 중';
      apiPost('voice_text', { kind: 'voice', id: v.remoteId, redo: true }).then(r => { if (r.text) { v.text = r.text; persistLocal(); } else showToast(r.noKey ? '[설정]에 전사 키를 넣어 주세요' : '지금은 한도가 찼습니다. 잠시 뒤에 다시 눌러 주세요'); }).catch(e => showToast('다시 바꾸지 못했습니다: ' + e.message)).finally(() => renderVoiceNotes());
    }));
    paintVoicePlay();
  }
  const voicePlayer = new Audio(); let voicePlaying = '';
  function paintVoicePlay() {
    document.querySelectorAll('[data-voice-play]').forEach(b => { const v = (state.voiceNotes || [])[b.dataset.voicePlay], on = !!v && v.remoteId === voicePlaying; b.textContent = on ? '멈춤' : '듣기'; b.classList.toggle('active', on); });
  }
  function stopVoice() { voicePlayer.pause(); voicePlaying = ''; paintVoicePlay(); }
  voicePlayer.addEventListener('ended', stopVoice);
  async function playVoice(v, btn) {
    if (!v || voicePlaying === v.remoteId) { stopVoice(); return; }
    stopVoice(); voicePlaying = v.remoteId; btn.textContent = '여는 중';
    try {
      const r = await apiGet('snapshot_img', { fileId: v.fileId });
      if (voicePlaying !== v.remoteId) return;
      if (!r || !r.dataUrl) throw new Error('파일이 없습니다');
      voicePlayer.src = r.dataUrl; await voicePlayer.play(); paintVoicePlay();
    } catch (e) { if (voicePlaying === v.remoteId) { stopVoice(); showToast('녹음을 열지 못했습니다: ' + e.message); } }
  }

  // 제출 창이 지금 받는 것: 사진이나 녹음. 학생 화면의 [제출]도 여기에 맞춰 바뀐다.
  function paintSubmitKind() { document.querySelectorAll('[data-submit-kind]').forEach(b => b.classList.toggle('active', b.dataset.submitKind === (state.submitKind === 'voice' ? 'voice' : 'photo'))); }
  function setSubmitKind(k) {
    if (k === state.submitKind) return;
    state.submitKind = k; stopVoice(); persistLocal(); paintSubmitKind();
    document.getElementById('submit-items-box').innerHTML = '<div class="info-card">불러오는 중</div>';
    if (window.__cbSyncStudentGate) window.__cbSyncStudentGate(false);
    loadSubmissions(false);
  }
  function bindVoice() {
    paintSubmitKind(); Say.paint();
    document.querySelectorAll('[data-submit-kind]').forEach(b => b.addEventListener('click', () => setSubmitKind(b.dataset.submitKind)));
    document.getElementById('btn-say').addEventListener('click', () => Say.toggle());
    document.getElementById('btn-say-cancel').addEventListener('click', () => Say.cancel());
    document.querySelectorAll('[data-say-vis]').forEach(b => b.addEventListener('click', () => { localStorage.setItem(Say.visKey, b.dataset.sayVis); Say.paint(); }));
  }
