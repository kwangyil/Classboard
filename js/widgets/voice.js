  // === 8. 음성 녹음 & 교사 쪽 전사 & 학생 음성 자동 수합 ===
  let mediaRec = null, recChunks = [];
  let voiceAutoSyncBusy = false;

  function getLocalDateYmd(d) {
    const dt = d instanceof Date ? d : new Date();
    try {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(dt);
      const y = (parts.find(p => p.type === 'year') || {}).value;
      const m = (parts.find(p => p.type === 'month') || {}).value;
      const day = (parts.find(p => p.type === 'day') || {}).value;
      if (y && m && day) return `${y}-${m}-${day}`;
    } catch (_) {}
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function normalizeVoiceDate(val) {
    const s = String(val == null ? '' : val).trim();
    if (!s) return '';
    const m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) return getLocalDateYmd(dt);
    return s;
  }

  function normalizeVoiceClass(val) {
    const s = String(val == null ? '' : val).trim();
    if (!s) return '';
    // Google Sheets가 '2-5'를 날짜(2월 5일) 객체로 자동 변환해 저장한 경우 복원
    const koMd = s.match(/^(\d{1,2})\s*월\s*(\d{1,2})\s*일$/);
    if (koMd) return `${Number(koMd[1])}-${Number(koMd[2])}`;
    if (/(GMT|UTC|T\d{2}:\d{2}:\d{2})/i.test(s) || /^[A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d{1,2}\s+\d{4}/.test(s)) {
      const dt = new Date(s);
      if (!isNaN(dt.getTime())) {
        const ymd = getLocalDateYmd(dt).split('-');
        return `${Number(ymd[1])}-${Number(ymd[2])}`;
      }
    }
    return s.replace(/\s+/g, '').replace(/반$/, '');
  }

  async function transcribeAudioOnTeacher(audioB64, audioMime) {
    if (!audioB64) return { text: '', error: '오디오 데이터가 없습니다.' };
    const provider = ['gemini', 'groq'].includes(state.sttProvider) ? state.sttProvider : 'gemini';
    if (!state.sttApiKey || state.sttProvider === 'none') {
      return { text: '', error: '설정에서 음성 전사 API 키를 입력해 주세요.' };
    }
    if (provider === 'gemini') {
      try {
        const gr = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(state.sttApiKey), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: '이 음성을 한국어로 정확히 전사해 주세요. 전사문만 출력하세요.' }, { inlineData: { mimeType: audioMime || 'audio/webm', data: audioB64 } }] }] })
        });
        const gj = await gr.json();
        const t = gj && gj.candidates && gj.candidates[0] && gj.candidates[0].content && gj.candidates[0].content.parts && gj.candidates[0].content.parts.map(x => x.text || '').join('');
        if (t && t.trim()) return { text: t.trim(), provider, error: '' };
        return { text: '', provider, error: String((gj && gj.error && gj.error.message) || ('HTTP ' + gr.status)) };
      } catch (e) {
        return { text: '', provider, error: e.message || '전사 요청 실패' };
      }
    }
    if (provider === 'groq') {
      try {
        const bin = atob(audioB64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const fd = new FormData();
        fd.append('file', new Blob([bytes], { type: audioMime || 'audio/webm' }), 'voice.webm');
        fd.append('model', 'whisper-large-v3-turbo');
        fd.append('language', 'ko');
        const gr = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + state.sttApiKey },
          body: fd
        });
        const gj = await gr.json();
        if (gj && gj.text && gj.text.trim()) return { text: gj.text.trim(), provider, error: '' };
        return { text: '', provider, error: String((gj && gj.error && gj.error.message) || ('HTTP ' + gr.status)) };
      } catch (e) {
        return { text: '', provider, error: e.message || '전사 요청 실패' };
      }
    }
    return { text: '', error: '지원하지 않는 전사 설정입니다.' };
  }

  async function playRemoteVoiceItem(note, fileId) {
    const statusEl = document.getElementById('voice-status-text');
    const player = document.getElementById('voice-audio-player');
    if (!player || !fileId) return;
    if (statusEl) statusEl.textContent = '⏳ 학생 음성 파일 불러오는 중...';
    try {
      const rr = await apiGet('snapshot_img', { fileId });
      if (rr && rr.dataUrl) {
        player.src = rr.dataUrl;
        player.style.display = 'block';
        try { await player.play(); } catch (_) {}
        if (statusEl) statusEl.textContent = `▶ 재생 중: ${(note && note.targetName) || '학생 음성'}`;
      } else {
        if (statusEl) statusEl.textContent = '⚠️ 음성 파일을 불러오지 못했습니다.';
      }
    } catch (e) {
      if (statusEl) statusEl.textContent = '⚠️ 음성 불러오기 실패: ' + e.message;
    }
  }

  const VOICE_STT_CONCURRENCY = 2;
  const voiceSttQueue = [];
  let voiceSttActiveCount = 0;

  function enqueueAutoTranscribe(items) {
    if (!Array.isArray(items) || !items.length) return;
    let queuedAny = false;
    items.forEach(item => {
      if (!item || item.transcribing || item.transcribeQueued || item.transcribed) return;
      item.transcribeQueued = true;
      item.transcribeErr = '';
      voiceSttQueue.push(item);
      queuedAny = true;
    });
    if (queuedAny) {
      renderVoiceNotes();
      pumpVoiceSttQueue();
    }
  }

  function pumpVoiceSttQueue() {
    while (voiceSttActiveCount < VOICE_STT_CONCURRENCY && voiceSttQueue.length > 0) {
      const nextItem = voiceSttQueue.shift();
      if (!nextItem) continue;
      nextItem.transcribeQueued = false;
      if (!Array.isArray(state.voiceNotes) || !state.voiceNotes.includes(nextItem)) {
        renderVoiceNotes();
        continue;
      }
      if (nextItem.transcribing || nextItem.transcribed) continue;
      voiceSttActiveCount++;
      Promise.resolve(transcribeStudentVoiceItem(nextItem, false))
        .catch(() => {})
        .finally(() => {
          voiceSttActiveCount = Math.max(0, voiceSttActiveCount - 1);
          const statusEl = document.getElementById('voice-status-text');
          if (statusEl && (voiceSttActiveCount > 0 || voiceSttQueue.length > 0)) {
            statusEl.textContent = `🤖 학생 음성 차례 전사 중... (진행 ${voiceSttActiveCount}건 · 전사 대기 ${voiceSttQueue.length}건)`;
          }
          pumpVoiceSttQueue();
        });
    }
    const statusEl = document.getElementById('voice-status-text');
    if (statusEl && voiceSttQueue.length > 0) {
      statusEl.textContent = `🤖 학생 음성 차례 전사 중... (진행 ${voiceSttActiveCount}건 · 전사 대기 ${voiceSttQueue.length}건)`;
    }
  }

  async function transcribeStudentVoiceItem(note, isManual) {
    if (!note || note.transcribing) return;
    const qIdx = voiceSttQueue.indexOf(note);
    if (qIdx >= 0) voiceSttQueue.splice(qIdx, 1);
    note.transcribeQueued = false;
    const fid = note.fileId || extractDriveFileId(note.driveUrl);
    if (!fid) {
      if (isManual) showToast('전사할 드라이브 음성 파일 ID를 찾지 못했습니다.');
      return;
    }
    if (!state.sttApiKey || state.sttProvider === 'none') {
      if (isManual) showToast('⚙️ 설정에서 음성 전사 API 키를 먼저 입력해 주세요.');
      return;
    }
    note.transcribing = true;
    note.transcribeErr = '';
    renderVoiceNotes();
    const statusEl = document.getElementById('voice-status-text');
    if (statusEl) statusEl.textContent = `🤖 교사 기기에서 전사 중... (${note.targetName || '학생 음성'})`;
    try {
      const rr = await apiGet('snapshot_img', { fileId: fid });
      const dataUrl = (rr && rr.dataUrl) || '';
      const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!m) throw new Error('드라이브에서 오디오 데이터를 가져오지 못했습니다.');
      const res = await transcribeAudioOnTeacher(m[2], m[1]);
      if (res.text) {
        const prefix = note.category ? `(${note.category}) ` : '';
        note.text = `${prefix}${res.text}`.trim();
        note.ai = res.provider || state.sttProvider || 'gemini';
        note.transcribed = true;
        note.transcribeErr = '';
        persistLocal();
        if (statusEl) statusEl.textContent = `✅ 전사 완료: ${note.targetName || '학생 음성'}`;
        if (isManual) showToast('🤖 학생 음성 전사 완료');
      } else {
        note.transcribeErr = res.error || '전사 결과가 비어 있습니다.';
        if (statusEl) statusEl.textContent = '⚠️ 전사 실패: ' + note.transcribeErr;
        if (isManual) showToast('⚠️ 전사 실패: ' + note.transcribeErr);
      }
    } catch (e) {
      note.transcribeErr = e.message || '전사 실패';
      if (statusEl) statusEl.textContent = '⚠️ 전사 실패: ' + note.transcribeErr;
      if (isManual) showToast('⚠️ 전사 실패: ' + note.transcribeErr);
    } finally {
      note.transcribing = false;
      renderVoiceNotes();
    }
  }

  function syncRemoteVoices(silent) {
    if (voiceAutoSyncBusy) return;
    if (document.getElementById('student-mode-root').classList.contains('open')) return;
    if (!hasGasServer() && !state.gasUrl) return;
    voiceAutoSyncBusy = true;
    const reqClass = state.selectedClass;
    const reqClassNorm = normalizeVoiceClass(reqClass);
    const todayYmd = getLocalDateYmd();
    // 서버(Code.gs)의 엄격 문자열 비교(Date 객체 vs 'YYYY-MM-DD', 반 이름 형식 차이)로 인한 누락을 막기 위해
    // 최근 목록을 받아 클라이언트에서 날짜(로컬/KST)·반 이름을 정규화하여 정확히 매칭한다.
    apiGet('voice_list', {})
      .then(r => {
        if (state.selectedClass !== reqClass) return;
        const allItems = (r && r.items) || [];
        const matched = allItems.filter(it => {
          const itemDate = normalizeVoiceDate(it.date);
          const itemClass = normalizeVoiceClass(it.className);
          const dateOk = !itemDate || itemDate === todayYmd;
          const classOk = !reqClassNorm || !itemClass || itemClass === reqClassNorm;
          return dateOk && classOk;
        });
        const deleted = new Set(state.deletedVoiceKeys || []);
        let added = 0;
        const toAutoTranscribe = [];
        matched.forEach(it => {
          const tName = `${it.studentNo || ''} ${it.studentName || ''}`.trim();
          const rawTr = String(it.transcript || '').trim();
          const txt = `${it.category ? '(' + it.category + ') ' : ''}${rawTr || '[음성녹음됨 - 전사 대기]'}`.trim();
          const fid = it.fileId || extractDriveFileId(it.driveUrl);
          const cand = {
            remoteId: it.id || '',
            fileId: fid,
            category: it.category || '',
            groupName: it.groupName || '',
            scope: 'public',
            ai: 'student',
            targetName: tName,
            text: txt,
            driveUrl: it.driveUrl || ''
          };
          const sig = makeVoiceSig(cand);
          if (deleted.has(sig)) return;
          if (!state.voiceNotes.some(v => makeVoiceSig(v) === sig)) {
            state.voiceNotes.push(cand);
            added++;
            const needsStt = !rawTr || rawTr.includes('확인필요') || rawTr === '(음성)';
            if (needsStt && fid) {
              if (state.sttApiKey && state.sttProvider !== 'none') {
                toAutoTranscribe.push(cand);
              } else {
                const statusEl = document.getElementById('voice-status-text');
                if (statusEl) statusEl.textContent = '⚠️ 전사 키 없음 — 설정에서 음성 전사 API 키를 입력해 주세요.';
              }
            }
          }
        });
        const badge = document.getElementById('voice-autosync-badge');
        if (badge) badge.textContent = `☁️ 자동수합 (${matched.length}건)`;
        if (added > 0 && state.selectedClass === reqClass) {
          persistLocal();
          renderVoiceNotes();
          if (!silent) showToast(`🎙️ 학생 음성 ${added}건 자동 수합됨`);
          enqueueAutoTranscribe(toAutoTranscribe);
        }
      })
      .catch(() => {})
      .finally(() => { voiceAutoSyncBusy = false; });
  }

  function bindVoice() {
    const toggleBtn = document.getElementById('btn-voice-toggle');
    const statusEl = document.getElementById('voice-status-text');

    async function saveVoiceRecord(txt, audioB64, audioMime) {
      const scope = (document.getElementById('voice-scope-select') && document.getElementById('voice-scope-select').value) || 'public';
      const stuSel = document.getElementById('voice-student-select');
      const stuVal = (stuSel && stuSel.value) || '';
      const targetType = stuVal ? 'student' : 'class';
      const targetName = stuVal || (state.selectedClass + '반');
      const provider = ['gemini','groq'].includes(state.sttProvider) ? state.sttProvider : 'gemini';
      statusEl.textContent = audioB64 ? '🤖 전사 및 저장 중...' : '☁️ 메모 저장 중...';
      if (audioB64 && !txt && provider === 'gemini' && state.sttApiKey) {
        try {
          const gr = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(state.sttApiKey), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: '이 음성을 한국어로 정확히 전사해 주세요. 전사문만 출력하세요.' }, { inlineData: { mimeType: audioMime || 'audio/webm', data: audioB64 } }] }] }) });
          const gj = await gr.json();
          const t = gj && gj.candidates && gj.candidates[0] && gj.candidates[0].content && gj.candidates[0].content.parts && gj.candidates[0].content.parts.map(x => x.text || '').join('');
          if (t) txt = t.trim(); else statusEl.textContent = '⚠️ 전사 실패: ' + ((gj && gj.error && gj.error.message) || gr.status);
        } catch (e) { statusEl.textContent = '⚠️ 전사 실패: ' + e.message; }
      }
      if (audioB64 && !txt && provider === 'groq' && state.sttApiKey) {
        try {
          const bin = atob(audioB64); const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const fd = new FormData();
          fd.append('file', new Blob([bytes], { type: audioMime || 'audio/webm' }), 'voice.webm');
          fd.append('model', 'whisper-large-v3-turbo');
          fd.append('language', 'ko');
          const gr = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + state.sttApiKey }, body: fd });
          const gj = await gr.json();
          if (gj && gj.text) txt = gj.text.trim();
          else statusEl.textContent = '⚠️ 전사 실패: ' + ((gj && gj.error && gj.error.message) || gr.status);
        } catch (e) { statusEl.textContent = '⚠️ 전사 실패: ' + e.message; }
      }
      try {
        const r = await apiPost('teacher_feedback', {
          className: state.selectedClass,
          lessonId: state.lessonId,
          targetType,
          targetName,
          type: 'voice_memo',
          visibility: scope,
          text: txt || '',
          audioBase64: audioB64 || '',
          audioMime: audioMime || 'audio/webm',
          sttProvider: provider,
          sttApiKey: state.sttApiKey || ''
        });
        const finalText = txt || ((r && r.text && !r.text.includes('확인필요')) ? r.text : '') || '[음성녹음됨 - 전사 실패' + (window._cbRecogErr ? ': ' + window._cbRecogErr : '') + ']';
        state.voiceNotes.push({ scope, ai: provider, targetName: stuVal, text: finalText, driveUrl: (r && r.audioUrl) || '' });
        if (scope === 'private') {
          state.feedbacks.push({ id: 'fb_v_' + Date.now(), className: state.selectedClass, targetType, targetName, visibility: 'private', text: finalText });
        }
        persistLocal();
        renderVoiceNotes();
        statusEl.textContent = '✅ 저장 완료! 목록 맨 위에 바로 표시되었습니다.';
        showToast(scope === 'private' ? '🔒 비공개 음성 메모 저장 완료' : '🎙️ 음성 전사·저장 완료');
      } catch (e) {
        const fallbackText = txt || '[녹음 완료 · 서버 전사 실패: ' + e.message + ']';
        state.voiceNotes.push({ scope, ai: provider, targetName: stuVal, text: fallbackText, driveUrl: '' });
        persistLocal();
        renderVoiceNotes();
        statusEl.textContent = '⚠️ 로컬 목록에 저장됨 (' + e.message + ')';
        showToast('로컬 목록에 저장됨');
      }
    }

    toggleBtn.addEventListener('click', async () => {
      if (mediaRec && mediaRec.state === 'recording') {
        mediaRec.stop();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recChunks = [];
        mediaRec = new MediaRecorder(stream);
        mediaRec.ondataavailable = (ev) => { if (ev.data.size) recChunks.push(ev.data); };
        mediaRec.onstop = () => {
          toggleBtn.classList.remove('recording');
          toggleBtn.textContent = '● 녹음 시작';
          const mime = mediaRec.mimeType || 'audio/webm';
          const blob = new Blob(recChunks, { type: mime });
          stream.getTracks().forEach(tr => tr.stop());
          const url = URL.createObjectURL(blob);
          const player = document.getElementById('voice-audio-player');
          player.src = url;
          player.style.display = 'block';
          const fr = new FileReader();
          fr.onloadend = async () => {
            const b64 = String(fr.result || '').split(',')[1] || '';
            try { if (window._cbRecog) window._cbRecog.stop(); } catch (_) {}
            await new Promise(r => setTimeout(r, 900));
            const memoTxt = (document.getElementById('voice-memo-input') && document.getElementById('voice-memo-input').value.trim()) || (window._cbRecogText || '').trim();
            if (document.getElementById('voice-memo-input')) document.getElementById('voice-memo-input').value = '';
            saveVoiceRecord(memoTxt, b64, mime);
          };
          fr.readAsDataURL(blob);
        };
        mediaRec.start();
        window._cbRecogText = '';
        try {
          const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
          if (SR) {
            const rec = new SR(); rec.lang = 'ko-KR'; rec.continuous = false; rec.interimResults = true;
            rec.onresult = (ev) => { for (let i = ev.resultIndex; i < ev.results.length; i++) window._cbRecogText = Array.from(ev.results).map(r => r[0].transcript).join(' '); };
            rec.onerror = (e) => { window._cbRecogErr = e.error || ''; };
            rec.start(); window._cbRecog = rec;
          }
        } catch (_) {}
        toggleBtn.classList.add('recording');
        toggleBtn.textContent = '■ 녹음 중지';
        statusEl.textContent = '🔴 녹음 중... 끝나면 다시 누르면 자동 전사됩니다.';
      } catch (_) {
        showToast('마이크 권한을 허용해 주세요.');
      }
    });

    document.getElementById('btn-voice-save-memo').addEventListener('click', () => {
      const inp = document.getElementById('voice-memo-input');
      const txt = inp.value.trim();
      if (!txt) { showToast('메모를 입력하거나 녹음 버튼을 눌러 주세요.'); return; }
      inp.value = '';
      saveVoiceRecord(txt, '', '');
    });

    // 학생 음성 자동 수합 (배지 클릭 시 즉시 새로고침)
    const syncBadgeBtn = document.getElementById('voice-autosync-badge');
    if (syncBadgeBtn) syncBadgeBtn.addEventListener('click', () => { syncRemoteVoices(false); showToast('🔄 학생 음성 목록을 확인합니다.'); });
    setTimeout(() => syncRemoteVoices(true), 3500);
    setInterval(() => {
      if (document.visibilityState === 'visible') syncRemoteVoices(false);
    }, 15000);
  }
