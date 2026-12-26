  // === 8. 말을 글로 ===
  // 전사는 이 컴퓨터의 크롬 안에서만 한다(processLocally). 소리를 바깥 전사 서비스로 보내지 않는다.
  function getLocalDateYmd(d) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d instanceof Date ? d : new Date());
  }
  function normalizeVoiceDate(val) {
    const m = String(val == null ? '' : val).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
  }
  const STT_PENDING = (s) => !String(s || '').trim() || /확인필요|^\(음성\)$/.test(s);
  const voicePeriod = () => (typeof LessonDay === 'object' && (LessonDay.lesson() || {}).p) || '';

  // 크롬에 들어 있는 한국어 받아쓰기. 기기 안에서 되지 않으면 아예 켜지 않는다(그냥 켜면 소리가 바깥으로 나간다).
  const LocalStt = {
    SR: window.SpeechRecognition || window.webkitSpeechRecognition, opt: { langs: ['ko-KR'], processLocally: true }, state: 'unknown',
    get ready() { return this.state === 'available'; },
    // 묻는 것만으로 화면이 죽는 브라우저가 있다(12-26 시험). 학생 화면과 폰에서는 묻지 않고, 물었다가 죽은 적이 있으면 하루 동안 묻지 않는다.
    async check() {
      const S = this.SR, key = 'cb_stt_probe', phone = (navigator.userAgentData || {}).mobile || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent), teacher = !/^(student|poll|voice|cam|media)$/i.test(String(GAS_PARAMS.mode || '')) && !/\/s\/?$/.test(location.pathname);
      if (phone || !teacher || Date.now() - (Number(localStorage.getItem(key)) || 0) < 864e5) return this.state = 'unavailable';
      localStorage.setItem(key, String(Date.now()));
      try { this.state = S && typeof S.available === 'function' && 'processLocally' in S.prototype ? await S.available(this.opt) : 'unavailable'; } catch (_) { this.state = 'unavailable'; }
      localStorage.removeItem(key);
      return this.state;
    },
    async install() { this.state = 'downloading'; let ok = false; try { ok = await this.SR.install(this.opt); } catch (_) {} await this.check(); return ok && this.ready; },
    // 듣기 시작. track을 주면 마이크 대신 그 소리를 듣는다. 말이 끊겨 멈추면 이어서 다시 듣는다.
    listen(track, onText) {
      const done = []; let last = '', over = false, bad = '', sr = null, tries = 0, finish;
      const ended = new Promise(r => { finish = r; }), text = () => done.concat(last).join(' ').replace(/\s+/g, ' ').trim();
      const go = () => {
        sr = new this.SR(); sr.lang = 'ko-KR'; sr.processLocally = true; sr.continuous = true; sr.interimResults = true;
        sr.onresult = (e) => { last = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript.trim(); if (e.results[i].isFinal) done.push(t); else last += ' ' + t; } tries = 0; if (onText) onText(text()); };
        sr.onerror = (e) => { if (!['no-speech', 'aborted'].includes(e.error)) bad = e.error || 'error'; };
        sr.onend = () => { if (last) { done.push(last.trim()); last = ''; } if (over || bad || ++tries > 200) finish(); else setTimeout(() => { if (over) finish(); else go(); }, 60); };
        try { if (track) sr.start(track); else sr.start(); } catch (e) { bad = e.name || 'start'; finish(); }
      };
      go();
      return { stop: async () => { over = true; try { sr.stop(); } catch (_) {} await Promise.race([ended, new Promise(r => setTimeout(r, 4000))]); return { text: text(), bad }; }, abort: () => { over = true; try { sr.abort(); } catch (_) {} return Promise.race([ended, new Promise(r => setTimeout(r, 1000))]); } };
    },
    // 녹음 파일을 소리 내지 않고 처음부터 들려주며 받아쓴다. 녹음 길이만큼 걸린다.
    async file(dataUrl, job) {
      const cx = new (window.AudioContext || window.webkitAudioContext)();
      try {
        const buf = await cx.decodeAudioData(await (await fetch(dataUrl)).arrayBuffer());
        if (cx.state === 'suspended') await Promise.race([cx.resume(), new Promise(r => setTimeout(r, 1500))]);
        if (cx.state !== 'running') return { later: true };   // 화면을 한 번 눌러야 소리를 다룰 수 있다
        if (job.off) return { later: true };
        const out = cx.createMediaStreamDestination(), src = cx.createBufferSource(); src.buffer = buf; src.connect(out);
        const ear = this.listen(out.stream.getAudioTracks()[0]); job.abort = () => { job.off = true; try { src.stop(); } catch (_) {} return ear.abort(); };
        const ended = new Promise(r => { src.onended = r; }); src.start(cx.currentTime + 0.3); await ended;
        if (job.off) return { later: true };
        await new Promise(r => setTimeout(r, 900));
        const r = await ear.stop();
        return r.bad && !r.text ? { bad: r.bad } : { text: r.text };
      } finally { cx.close().catch(() => {}); }
    }
  };

  // 글이 안 된 녹음을 서버에서 하나씩 받아 이 컴퓨터가 바꾼다. 선생님이 말하는 동안에는 비켜 준다.
  const SttLoop = {
    busy: false, now: '', job: null, t: 0, stuck: '',
    can() { return !SIDE_PAGE && !TRIAL && !document.getElementById('student-mode-root').classList.contains('open') && (hasGasServer() || !!(state.gasUrl && state.apiToken)); },
    kick(sec) { clearTimeout(this.t); this.t = setTimeout(() => this.run(), (sec || 0) * 1000); },
    async hold() { clearTimeout(this.t); if (this.job) { this.job.off = true; if (this.job.abort) await this.job.abort(); } },
    async run() {
      if (this.busy || Say.rec || !this.can()) return;
      if (!LocalStt.ready && await LocalStt.check() !== 'available') { renderVoiceNotes(); return; }
      this.busy = true;
      try { while (!Say.rec) { const x = await apiPost('voice_next', {}); if (!x.id || !await this.one(x)) break; } } catch (_) { this.kick(60); }
      this.busy = false; this.now = '';
      if (this.did) { this.did = false; AiTidy.sync(); }
    },
    // 하나 바꾸기. 못 바꾸면 돌려놓고 false
    async one(x, redo) {
      const job = this.job = {}; this.now = x.id; renderVoiceNotes();
      let r = {}, fail = false;
      try { const f = await apiGet('snapshot_img', { fileId: x.fileId }); if (!f || !f.dataUrl) fail = true; else r = await LocalStt.file(f.dataUrl, job); } catch (e) { if (e && e.name === 'EncodingError') fail = true; else r = { bad: String((e && e.message) || e) }; }
      this.job = null; this.now = '';
      if (r.later || r.bad) {
        this.stuck = r.bad || ''; if (!redo) await apiPost('voice_next', { free: x.id }).catch(() => {});
        if (r.bad) this.kick(300); else if (!Say.rec) document.addEventListener('pointerdown', () => this.kick(1), { once: true });
        renderVoiceNotes(); return false;
      }
      this.stuck = '';
      this.got(await apiPost('voice_put', { id: x.id, kind: x.kind, text: r.text || '', fail, redo: !!redo, rosters: state.rosters, groups: state.groupAssignments }));
      this.did = true;
      return true;
    },
    got(r) {
      if (r.kind === 'tfb') { Say.show(r); return; }
      const v = (state.voiceNotes || []).find(x => x.remoteId === r.id);
      if (v) { v.text = r.text; v.pending = false; persistLocal(); }
      renderVoiceNotes();
    }
  };
  // AI에게 맡기는 정리: 서버가 이름과 학번을 떼어 'AI에게 맡길 글' 파일에 비춰 두고, 돌아온 글은 이름을 붙여 수업 시트의 'AI 정리' 탭에 옮긴다.
  const AiTidy = {
    async sync() { return SttLoop.can() ? apiPost('ai_sync', {}).catch(e => ({ error: e.message })) : { error: '서버에 이어져 있지 않습니다' }; }
  };
  setTimeout(() => AiTidy.sync(), 25000);
  setInterval(() => { if (document.visibilityState === 'visible') AiTidy.sync(); }, 1200000);
  setTimeout(() => { if (SttLoop.can()) LocalStt.check().then(() => SttLoop.kick()); }, 6000);
  setInterval(() => { if (document.visibilityState === 'visible') SttLoop.kick(); }, 180000);
  ['cb_v4_stt_key', 'cb_v4_stt_provider', 'cb_v4_stt_profile_synced'].forEach(k => localStorage.removeItem(k)); // 전사 키는 이제 쓰지 않는다

  // ----- 선생님이 말로 남기기 (활동 창, 폰 리모컨) -----
  const Say = {
    rec: null, at: 0, clock: 0, ear: null,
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
      const tick = () => { if (!this.rec) return; const s = Math.floor((Date.now() - this.at) / 1000); this.msg(`듣고 있습니다 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` + (this.heard && this.vis() === 'public' ? '  ' + this.heard : '')); }; // 비공개는 받아 적는 글도 띄우지 않는다
      await SttLoop.hold(); // 녹음 파일을 바꾸던 중이면 잠시 비켜 준다
      const chunks = [], rec = new MediaRecorder(st);
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        st.getTracks().forEach(t => t.stop()); clearInterval(this.clock);
        const drop = rec.dropped, ear = this.ear; this.rec = null; this.ear = null; this.paint();
        if (drop) { if (ear) ear.abort(); this.msg('버렸습니다'); SttLoop.kick(2); return; }
        this.msg('저장하는 중');
        const heard = ear ? await ear.stop() : { text: '' };
        await this.send(await blobToB64(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })), rec.mimeType, heard.text, this.cls);
        SttLoop.kick(1);
      };
      if (LocalStt.state === 'unknown') await LocalStt.check();
      this.heard = '';
      if (LocalStt.ready) this.ear = LocalStt.listen(null, (t) => { this.heard = t; tick(); });
      rec.start(); this.rec = rec; this.cls = state.selectedClass; this.at = Date.now(); this.paint();
      tick(); clearInterval(this.clock); this.clock = setInterval(tick, 1000);
    },
    cancel() { if (this.rec) { this.rec.dropped = true; this.rec.stop(); } },
    async send(b64, mime, text, at) {
      const cls = at || state.selectedClass, visibility = this.vis();
      try {
        const r = await apiPost('teacher_feedback', {
          className: cls, lessonId: state.lessonId, targetType: 'class', targetName: cls + '반', type: visibility === 'private' ? 'memo' : 'praise', visibility,
          text: text || '', audioBase64: b64, audioMime: mime || 'audio/webm', names: state.rosters[cls] || [], p: voicePeriod()
        });
        if (r.pending) this.msg(LocalStt.ready ? '녹음을 남겼습니다. 글은 잠시 뒤에 채워집니다' : '녹음만 남겼습니다. [설정]에서 한국어 받아쓰기를 준비하면 글이 됩니다');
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
      if (state.voiceNotes.some(v => v.pending) && !SttLoop.busy) SttLoop.kick();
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
        <p${v.pending ? ' class="wait"' : ''}>${escHtml(!v.pending ? v.text : v.remoteId === SttLoop.now ? '글로 바꾸는 중' : !LocalStt.ready ? '글로 바꾸려면 [설정]에서 한국어 받아쓰기를 준비해 주세요. 들을 수는 있습니다' : SttLoop.stuck ? '지금은 글로 바꾸지 못합니다. 들을 수는 있습니다' : '차례를 기다리는 중')}</p>
        <div class="p-g"><button type="button" class="tool-btn" data-voice-play="${i}">듣기</button>${v.pending || !LocalStt.ready ? '' : `<button type="button" class="tool-btn" data-voice-redo="${i}">글로 다시</button>`}<button type="button" class="tool-btn" data-sub-fb-toggle="v${i}">피드백</button></div>
        <div class="submit-fb-inline" id="sub-fb-row-v${i}"><input class="tool-btn" id="sub-fb-inp-v${i}" style="flex:1;text-align:left;" placeholder="${escHtml(v.targetName)} 피드백" /><button type="button" class="tool-btn active" data-sub-fb-send="v${i}" data-sub-stu="${escHtml(v.targetName)}">전송</button></div>
      </div>`;
    const by = {}; notes.forEach((v, i) => { (by[voiceGroupNo(v)] = by[voiceGroupNo(v)] || []).push(card(v, i)); });
    const keys = Object.keys(by).map(Number).sort((a, b) => (a || 99) - (b || 99));
    box.innerHTML = notes.length ? keys.map(g => (keys.length > 1 || g ? `<h4 class="sub-group">${g ? g + '모둠' : '모둠 없음'}</h4>` : '') + by[g].join('')).join('') : `<div class="info-card">${voiceLoadErr ? '불러오지 못했습니다: ' + escHtml(voiceLoadErr) : '오늘 낸 녹음이 여기에 모입니다'}</div>`;
    bindSubmitFeedback(box);
    box.querySelectorAll('[data-voice-play]').forEach(b => b.addEventListener('click', () => playVoice(notes[b.dataset.voicePlay], b)));
    box.querySelectorAll('[data-voice-redo]').forEach(b => b.addEventListener('click', () => {
      const v = notes[b.dataset.voiceRedo];
      if (SttLoop.busy) { showToast('다른 녹음을 바꾸고 있습니다. 끝나면 다시 눌러 주세요'); return; }
      SttLoop.busy = true; b.disabled = true; b.textContent = '바꾸는 중';
      SttLoop.one({ id: v.remoteId, kind: 'voice', fileId: v.fileId }, true).then(ok => { if (!ok) showToast('다시 바꾸지 못했습니다'); }).catch(e => showToast('다시 바꾸지 못했습니다: ' + e.message)).finally(() => { SttLoop.busy = false; renderVoiceNotes(); SttLoop.kick(1); });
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
