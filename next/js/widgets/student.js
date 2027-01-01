  // === 학생·모드 전용 화면 초기화 (?mode=student / poll / voice / cam) ===
  function initStudentMode(mode) {
    const root = document.getElementById('student-mode-root');
    root.classList.add('open');
    const cls = GAS_PARAMS.cls || state.selectedClass || '1-1';
    document.getElementById('stu-class-badge').textContent = cls + '반';

    // 4. 학생용 화면에서는 칠판제어·교사피드백 탭을 숨김 (?mode=teacher 또는 ?mode=remote만 표시)
    const isTeacherMode = mode === 'teacher' || mode === 'remote';
    const remoteTabBtn = document.querySelector('#stu-tabs button[data-smode="remote"]');
    const teacherTabBtn = document.querySelector('#stu-tabs button[data-smode="teacher"]');
    if (remoteTabBtn) remoteTabBtn.style.display = isTeacherMode ? '' : 'none';
    if (teacherTabBtn) teacherTabBtn.style.display = isTeacherMode ? '' : 'none';
    document.querySelector('#stu-tabs button[data-smode="check"]').style.display = isTeacherMode ? '' : 'none';
    // [3묶음] 교사 리모컨 화면에서는 학생용 제출·설문 탭 숨김 (판서·화상기·음성·수업 제어 중심)
    const studentTabBtn = document.querySelector('#stu-tabs button[data-smode="student"]');
    const pollTabBtn = document.querySelector('#stu-tabs button[data-smode="poll"]');
    if (studentTabBtn) studentTabBtn.style.display = isTeacherMode ? 'none' : '';
    if (pollTabBtn) pollTabBtn.style.display = isTeacherMode ? 'none' : '';
    document.querySelector('#stu-tabs button[data-smode="voice"]').style.display = mode === 'voice' ? '' : 'none'; // 선생님이 [녹음]을 받을 때 켜진다
    // [5묶음] 학생 화면에서는 화상기·매체·교사·리모컨 탭 제거 (제출·설문·음성·소통·활동지 중심)
    const camTabBtn = document.querySelector('#stu-tabs button[data-smode="cam"]');
    const mediaTabBtn = document.querySelector('#stu-tabs button[data-smode="media"]');
    const commTabBtn = document.querySelector('#stu-tabs button[data-smode="comm"]');
    const wsTabBtn = document.querySelector('#stu-tabs button[data-smode="worksheet"]');
    const isDirectUtilityMode = (mode === 'cam' || mode === 'media');
    if (!isTeacherMode) {
      if (camTabBtn) camTabBtn.style.display = mode === 'cam' ? '' : 'none';
      if (mediaTabBtn) mediaTabBtn.style.display = mode === 'media' ? '' : 'none';
    }
    if (commTabBtn) commTabBtn.style.display = 'none';
    if (wsTabBtn) wsTabBtn.style.display = 'none';



    root.classList.toggle('is-student', !isTeacherMode && !isDirectUtilityMode);
    root.classList.toggle('is-remote', isTeacherMode);

    function switchTab(m) {
      if ((m === 'teacher' || m === 'remote' || m === 'check') && !isTeacherMode) m = 'student';
      ['wait', 'check', 'remote', 'teacher', 'student', 'poll', 'voice', 'comm', 'worksheet', 'cam', 'media'].forEach(k => {
        const pane = document.getElementById('stu-pane-' + k);
        if (pane) pane.style.display = (k === m) ? 'flex' : 'none';
      });
      document.querySelector('.stu-shell').classList.toggle('ws-main', m === 'worksheet');
      document.querySelector('.stu-shell').classList.toggle('ck-main', m === 'check');
      if (m === 'check') { if (!LessonCheck.root) { LessonCheck.cls = cls; LessonCheck.init(document.getElementById('stu-pane-check')); } else LessonCheck.load(); }
      document.querySelectorAll('#stu-tabs button').forEach(b => b.classList.toggle('active', b.dataset.smode === m));
      if (!isTeacherMode && !isDirectUtilityMode) placeAsk(m === 'wait');
      // 모둠을 이미 알면 다시 적게 하지 않는다
      if (m === 'voice') { const g = LessonStudent.lesson ? LessonStudent.myGroup() : 0, inp = document.getElementById('sv-group'); inp.hidden = !!g; if (g) inp.value = `${g}모둠`; }
    }
    // 질문 칸은 하나다. 열린 활동이 없으면 가운데에, 있으면 위 줄의 [질문하기] 아래에 둔다. 쓰던 글은 그대로 따라간다
    function placeAsk(home) {
      const f = document.getElementById('stu-ask'), inp = document.getElementById('sq-text-input'), pop = document.getElementById('stu-ask-pop'), box = home ? document.getElementById('stu-home-ask') : pop;
      document.querySelector('.stu-shell').classList.toggle('home', home);
      document.getElementById('btn-stu-ask').hidden = home;
      if (f.parentNode === box) { pop.hidden = true; return; }
      setMobMsg('sq-msg', '', false);
      const at = document.activeElement === inp, keep = !home && (at || inp.value.trim());
      box.append(f); pop.hidden = !keep; if (at) inp.focus();
    }
    document.querySelectorAll('#stu-tabs button').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.smode)));
    switchTab(['remote', 'teacher', 'student', 'poll', 'voice', 'cam', 'media'].includes(mode) ? mode : 'student');

    function setMobMsg(id, text, isErr) {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = text;
      el.style.color = isErr ? 'var(--red)' : 'var(--on)';
    }

    // 6. 폰 → 전자칠판 매체 파일 전송 (?mode=media&peer=...)
    if (GAS_PARAMS.peer && document.getElementById('smedia-peer-id')) {
      document.getElementById('smedia-peer-id').value = GAS_PARAMS.peer;
    }
    const btnSmediaSend = document.getElementById('btn-smedia-send');
    if (btnSmediaSend) {
      btnSmediaSend.addEventListener('click', () => {
        const targetPeer = (document.getElementById('smedia-peer-id').value || '').trim();
        const file = document.getElementById('smedia-file').files && document.getElementById('smedia-file').files[0];
        if (!targetPeer) { setMobMsg('smedia-msg', '칠판 매체 ID가 필요합니다. 칠판의 [폰에서 파일 보내기] QR로 접속해 주세요.', true); return; }
        if (!file) { setMobMsg('smedia-msg', '전송할 사진 또는 동영상을 선택해 주세요.', true); return; }
        if (typeof window.Peer !== 'function') { setMobMsg('smedia-msg', '연결 라이브러리 로드 중입니다. 잠시 후 다시 눌러 주세요.', true); return; }
        setMobMsg('smedia-msg', '전자칠판에 연결 중...', false);
        const p = new window.Peer();
        p.on('open', () => {
          const conn = p.connect(targetPeer, { reliable: true });
          conn.on('open', () => {
            setMobMsg('smedia-msg', '파일 전송 중...', false);
            const fr = new FileReader();
            fr.onload = () => {
              conn.send({ kind: 'media_file', name: file.name, mime: file.type || 'application/octet-stream', buffer: fr.result });
              setMobMsg('smedia-msg', `'${file.name}' 전자칠판 전송 완료!`, false);
              setTimeout(() => { try { conn.close(); p.destroy(); } catch (_) {} }, 1500);
            };
            fr.readAsArrayBuffer(file);
          });
          conn.on('error', () => { setMobMsg('smedia-msg', '전송 연결 실패. 칠판 화면이 열려 있는지 확인하세요.', true); });
        });
        p.on('error', () => { setMobMsg('smedia-msg', '무선 연결 오류가 발생했습니다.', true); });
      });
    }

    // 활동지가 열려 있을 때 낸 것에는 그 활동지 이름을 붙인다
    const openSheetTitle = () => (currentSharedWorksheet && currentSharedWorksheet.fileId === 'lesson' && currentSharedWorksheet.fileName) || '';
    const showPicked = () => document.querySelectorAll('.stu-file').forEach(l => {
      const f = l.querySelector('input').files, sp = l.querySelector('span');
      if (!l.dataset.none) l.dataset.none = sp.textContent;
      sp.textContent = !f.length ? l.dataset.none : f.length === 1 ? f[0].name : `${f.length}장 골랐습니다`;
    });
    document.querySelectorAll('.stu-file input').forEach(i => i.addEventListener('change', showPicked));
    document.getElementById('btn-stu-submit').addEventListener('click', async () => {
      const stuNo = document.getElementById('stu-no').value.trim();
      const stuName = document.getElementById('stu-name').value.trim();
      if (!stuNo || !stuName) { setMobMsg('stu-submit-msg', '학번과 이름을 모두 입력해 주세요.', true); return; }
      const activity = document.getElementById('stu-act').value.trim().replace(/^활동지$/, '') || openSheetTitle() || '활동지';
      const memo = document.getElementById('stu-memo').value.trim();
      const files = Array.from(document.getElementById('stu-files').files || []);
      if (!files.length) { setMobMsg('stu-submit-msg', '제출할 사진을 선택해 주세요.', true); return; }
      const images = await Promise.all(files.map(f => new Promise(res => {
        const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(f);
      })));
      setMobMsg('stu-submit-msg', '전송 중...', false);
      apiPost('student_submit', { className: cls, studentNo: stuNo, studentName: stuName, activity, memo, images })
        .then(() => {
          setMobMsg('stu-submit-msg', `${stuNo} ${stuName} 제출 완료!`, false);
          document.getElementById('btn-stu-reset').style.display = 'block';
        })
        .catch(e => { setMobMsg('stu-submit-msg', '제출 실패: ' + e.message, true); });
    });
    document.getElementById('btn-stu-reset').addEventListener('click', () => {
      ['stu-no', 'stu-name', 'stu-memo', 'stu-files'].forEach(id => { document.getElementById(id).value = ''; });
      showPicked();
      setMobMsg('stu-submit-msg', '입력창이 초기화되었습니다. 다음 친구가 입력해 주세요.', false);
      document.getElementById('btn-stu-reset').style.display = 'none';
    });

    // 학번·이름은 한 번만 받아 제출·설문·음성에 함께 쓴다. 돌려 쓰는 크롬북에 남지 않게 탭을 닫으면 지워진다.
    const STU_ME_KEY = 'cb_v4_stu_me' + SFX;
    const meVal = (id) => document.getElementById(id).value.trim();
    // 응원·질문은 익명 없이 위 칸에 넣은 학번·이름으로 보낸다.
    function requireStudentMe(msgId) {
      const no = meVal('stu-no'), name = meVal('stu-name');
      if (no && name) return `${no} ${name}`;
      setMobMsg(msgId, '먼저 학번과 이름을 넣고 [확인]을 눌러 주세요.', true);
      document.getElementById('stu-me-no').focus();
      return '';
    }
    function applyStudentMe(no, name) {
      [['stu-no', no], ['stu-poll-no', no], ['sv-no', no], ['stu-name', name], ['stu-poll-name', name], ['sv-name', name]]
        .forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.value = v; });
      const has = !!(no && name);
      document.getElementById('stu-me').hidden = has;
      document.getElementById('stu-me-done').hidden = true;
      const nb = document.getElementById('btn-stu-name'); nb.hidden = !has; nb.textContent = has ? `${no} ${name}` : '';
      document.querySelector('.stu-shell').classList.toggle('has-me', has);
      LessonStudent.refresh();
    }
    if (!isTeacherMode && !isDirectUtilityMode) {
      let me = {};
      try { me = JSON.parse(sessionStorage.getItem(STU_ME_KEY) || '{}') || {}; } catch (_) {}
      applyStudentMe(me.no || '', me.name || '');
      document.getElementById('stu-me-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const no = meVal('stu-me-no'), name = meVal('stu-me-name');
        const msg = document.getElementById('stu-me-msg');
        if (!/^\d+$/.test(no) || !name) { msg.textContent = '학번(숫자)과 이름을 모두 넣어 주세요.'; return; }
        msg.textContent = '';
        ['scomm-msg', 'sq-msg'].forEach(id => setMobMsg(id, '', false));
        try { sessionStorage.setItem(STU_ME_KEY, JSON.stringify({ no, name })); } catch (_) {}
        applyStudentMe(no, name);
      });
      document.getElementById('btn-stu-me-change').addEventListener('click', () => {
        if (svSending || (svRec && svRec.state === 'recording')) { setMobMsg('sv-msg', '녹음이나 전송이 끝난 뒤에 바꿔 주세요.', true); return; }
        try { sessionStorage.removeItem(STU_ME_KEY); } catch (_) {}
        const left = LessonNet.leave(LessonStudent.cls, LessonStudent.me);
        // 앞 학생이 고른 사진·메모·녹음·글이 다음 학생 이름으로 나가지 않게 모두 비운다.
        document.getElementById('btn-stu-reset').click();
        document.getElementById('btn-sv-reset').click();
        ['stu-me-no', 'stu-me-name', 'scomm-msg-input', 'sq-text-input'].forEach(id => { document.getElementById(id).value = ''; });
        document.querySelectorAll('.stu-preset-chip.active').forEach(b => b.classList.remove('active'));
        ['stu-submit-msg', 'sv-msg', 'scomm-msg', 'sq-msg'].forEach(id => setMobMsg(id, '', false));
        applyStudentMe('', '');
        if (ClassJoin.key) { left.then(() => ClassJoin.out()); return; } // 다음 학생은 다른 반일 수 있어 접속부터 다시 한다
        document.getElementById('stu-me-no').focus();
      });
    }

    const POLL_VOTED_STORAGE_KEY = 'cb_v4_voted_polls_v1';
    const POLL_DEVICE_ID_KEY = 'cb_v4_poll_device_id_v1';
    let pendingAllowOnceCode = String(GAS_PARAMS.allowOnce || '').trim();
    let verifiedAllowOnceCode = '';
    let fallbackPollDeviceId = '';
    function getPollDeviceId() {
      try {
        let id = localStorage.getItem(POLL_DEVICE_ID_KEY);
        if (!id) {
          if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            id = 'dev_' + crypto.randomUUID();
          } else {
            id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
          }
          localStorage.setItem(POLL_DEVICE_ID_KEY, id);
        }
        return id;
      } catch (_) {
        if (!fallbackPollDeviceId) {
          fallbackPollDeviceId = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
        }
        return fallbackPollDeviceId;
      }
    }
    function getVotedPollsMap() {
      try {
        const raw = localStorage.getItem(POLL_VOTED_STORAGE_KEY);
        const obj = raw ? JSON.parse(raw) : {};
        return (obj && typeof obj === 'object') ? obj : {};
      } catch (_) { return {}; }
    }
    function getVotedPollRecord(pollId) {
      if (!pollId) return null;
      const map = getVotedPollsMap();
      return map[String(pollId)] || null;
    }
    function markPollVoted(pollId, choices) {
      if (!pollId) return;
      try {
        const map = getVotedPollsMap();
        map[String(pollId)] = { choices: Array.isArray(choices) ? choices : [], votedAt: Date.now() };
        const keys = Object.keys(map);
        if (keys.length > 100) {
          keys.sort((a, b) => ((map[a] && map[a].votedAt) || 0) - ((map[b] && map[b].votedAt) || 0));
          keys.slice(0, keys.length - 100).forEach(k => { delete map[k]; });
        }
        localStorage.setItem(POLL_VOTED_STORAGE_KEY, JSON.stringify(map));
      } catch (_) {}
    }

    if (GAS_PARAMS.pollId) document.getElementById('stu-poll-id').value = GAS_PARAMS.pollId;
    let activeMobilePoll = null, mobileMultiSet = new Set(), mobilePollBusy = false;
    const loadStuPoll = () => {
      const pid = document.getElementById('stu-poll-id').value.trim();
      if (!pid) { setMobMsg('stu-poll-msg', '설문 ID를 입력하거나 설문 QR로 접속해 주세요.', true); return; }
      mobilePollBusy = false;
      const resetBtn = document.getElementById('btn-stu-poll-reset');
      if (resetBtn) resetBtn.style.display = 'none';
      const infoParams = pendingAllowOnceCode ? { pollId: pid, allowOnce: pendingAllowOnceCode } : { pollId: pid };
      const getPoll = (TRIAL && pid === 'demo')
        ? Promise.resolve({ poll: { question: '오늘 읽은 글에서 가장 설득력 있던 근거는?', options: ['통계 자료', '전문가의 말', '글쓴이의 경험', '반론에 대한 답'], multi: true, requireName: true } })
        : apiGet('poll_info', infoParams);
      getPoll.then(r => {
        const p = (r && r.poll) || r;
        if (!p || !p.options) { setMobMsg('stu-poll-msg', '설문을 찾지 못했습니다.', true); return; }
        activeMobilePoll = p; mobileMultiSet.clear();
        verifiedAllowOnceCode = (pendingAllowOnceCode && r && r.allowValid === true) ? pendingAllowOnceCode : '';
        const activeAllowOnce = verifiedAllowOnceCode;
        const prevVote = activeAllowOnce ? null : getVotedPollRecord(pid);
        document.getElementById('stu-poll-q').textContent = (p.question || '설문') + (p.multi ? ' (복수선택 가능)' : '');
        document.getElementById('stu-poll-id-wrap').style.display = (p.requireName && !prevVote) ? 'flex' : 'none';
        const multiBtn = document.getElementById('btn-stu-poll-multi-send');
        if (multiBtn) multiBtn.style.display = (p.multi && !prevVote) ? 'block' : 'none';
        const box = document.getElementById('stu-poll-opts');
        box.innerHTML = '';

        const setPollButtonsLocked = (locked) => {
          box.querySelectorAll('button').forEach((b) => {
            b.disabled = !!locked;
            b.style.pointerEvents = locked ? 'none' : '';
            if (locked) b.style.opacity = '0.55';
            else b.style.opacity = '1';
          });
          if (multiBtn) {
            multiBtn.disabled = !!locked;
            multiBtn.style.pointerEvents = locked ? 'none' : '';
            multiBtn.style.opacity = locked ? '0.55' : '1';
          }
        };

        const canVoteNow = () => {
          if (mobilePollBusy) return false;
          if (verifiedAllowOnceCode) return true;
          return !getVotedPollRecord(pid);
        };
        const submitVote = (indices, choices) => {
          if (!canVoteNow()) return;
          const sNo = document.getElementById('stu-poll-no').value.trim();
          const sName = document.getElementById('stu-poll-name').value.trim();
          if (p.requireName && (!sNo || !sName)) { setMobMsg('stu-poll-msg', '학번과 이름을 입력해 주세요.', true); return; }
          const usedAllowCode = verifiedAllowOnceCode || '';
          const votePayload = { className: cls, pollId: pid, question: p.question, indices, choices, studentNo: p.requireName ? sNo : '', studentName: p.requireName ? sName : '', deviceId: getPollDeviceId() };
          if (usedAllowCode) votePayload.allowOnce = usedAllowCode;
          // 누르는 즉시 버튼 잠금 (연타 중복 전송 방지)
          mobilePollBusy = true;
          setPollButtonsLocked(true);
          setMobMsg('stu-poll-msg', '투표 전송 중...', false);
          apiPost('poll_vote', votePayload)
            .then(() => {
              if (usedAllowCode) {
                verifiedAllowOnceCode = '';
                pendingAllowOnceCode = '';
                try {
                  const u = new URL(window.location.href);
                  u.searchParams.delete('allowOnce');
                  window.history.replaceState({}, '', u.toString());
                } catch (_) {}
              }
              markPollVoted(pid, choices);
              mobilePollBusy = false; // 풀지 않으면 그 뒤 새 활동지가 와도 화면이 넘어가지 않는다
              setPollButtonsLocked(true);
              if (multiBtn) multiBtn.style.display = 'none';
              document.getElementById('stu-poll-id-wrap').style.display = 'none';
              setMobMsg('stu-poll-msg', `'${choices.join(', ')}' 투표 완료! (이 기기에서 참여 완료)`, false);
            })
            .catch(e => {
              mobilePollBusy = false;
              setPollButtonsLocked(false);
              setMobMsg('stu-poll-msg', '투표 실패: ' + e.message, true);
            });
        };

        p.options.forEach((opt, i) => {
          const btn = document.createElement('button');
          btn.className = 'stu-btn opt';
          btn.textContent = `${i + 1}. ${opt}`;
          btn.addEventListener('click', () => {
            if (!canVoteNow()) return;
            if (p.multi) {
              if (mobileMultiSet.has(i)) { mobileMultiSet.delete(i); btn.classList.remove('on'); }
              else { mobileMultiSet.add(i); btn.classList.add('on'); }
            } else {
              submitVote([i], [opt]);
            }
          });
          box.appendChild(btn);
        });

        if (multiBtn) {
          multiBtn.onclick = () => {
            if (!canVoteNow() || !mobileMultiSet.size) return;
            const idxs = Array.from(mobileMultiSet).sort((a, b) => a - b);
            submitVote(idxs, idxs.map(i => p.options[i]));
          };
        }

        if (prevVote) {
          setPollButtonsLocked(true);
          const prevTxt = (prevVote.choices && prevVote.choices.length) ? ` ('${prevVote.choices.join(', ')}')` : '';
          setMobMsg('stu-poll-msg', `이미 참여한 설문입니다${prevTxt}. 같은 기기에서는 한 번만 참여할 수 있습니다.`, false);
        } else {
          setPollButtonsLocked(false);
          setMobMsg('stu-poll-msg', activeAllowOnce ? '선생님이 이 기기의 1회 추가 투표를 허용했습니다. 선택해 주세요.' : '', false);
        }
      }).catch(e => { setMobMsg('stu-poll-msg', '불러오기 실패: ' + e.message, true); });
    };
    document.getElementById('btn-stu-poll-load').addEventListener('click', loadStuPoll);
    if (mode === 'poll' && GAS_PARAMS.pollId) loadStuPoll();

    let svRec = null, svChunks = [], svBlob = null, svSending = false;
    const svRecBtn = document.getElementById('btn-sv-rec');
    const svStopBtn = document.getElementById('btn-sv-stop');
    const svSendBtn = document.getElementById('btn-sv-send');
    // 소리 막대. 목소리가 작으면 더 가까이 대라고 알려 준다
    let svQuiet = 0;
    function svLevel(v) {
      const box = document.getElementById('sv-level'); box.hidden = v === null; if (v === null) { svQuiet = 0; return; }
      box.firstElementChild.style.setProperty('--v', Math.min(1, v * 6).toFixed(2));
      svQuiet = v > 0.03 ? 0 : svQuiet + 1;
      box.classList.toggle('low', svQuiet > 60); box.lastElementChild.textContent = svQuiet > 60 ? '마이크를 입에 더 가까이 대고 말하세요' : '잘 들립니다';
    }
    svRecBtn.addEventListener('click', async () => {
      if (svRec && svRec.state === 'recording') return;
      try {
        const st = await navigator.mediaDevices.getUserMedia({ audio: { autoGainControl: false, noiseSuppression: true, echoCancellation: true } });
        const near = NearMic(st, svLevel);
        svChunks = []; svBlob = null;
        svRec = new MediaRecorder(near.stream);
        svRec.ondataavailable = ev => { if (ev.data.size) svChunks.push(ev.data); };
        svRec.onstop = () => {
          svBlob = new Blob(svChunks, { type: svRec.mimeType || 'audio/webm' });
          const pl = document.getElementById('sv-player');
          pl.src = URL.createObjectURL(svBlob); pl.style.display = 'block';
          near.close(); st.getTracks().forEach(t => t.stop()); svLevel(null);
          svRecBtn.disabled = false;
          svStopBtn.disabled = true;
          svSendBtn.disabled = false;
          setMobMsg('sv-msg', '녹음했습니다. 들어 보고 [제출하기]를 누르세요.', false);
        };
        svRec.start();
        svRecBtn.disabled = true;
        svStopBtn.disabled = false;
        setMobMsg('sv-msg', '녹음 중입니다. 다 말하면 [그만]을 누르세요.', false);
      } catch (_) { setMobMsg('sv-msg', '마이크 권한이 필요합니다.', true); }
    });
    svStopBtn.addEventListener('click', () => {
      if (svRec && svRec.state === 'recording') svRec.stop();
    });
    svSendBtn.addEventListener('click', () => {
      if (svSending) return;
      const sNo = document.getElementById('sv-no').value.trim();
      const sName = document.getElementById('sv-name').value.trim();
      const grp = document.getElementById('sv-group').value.trim();
      if (!sNo || !sName) { setMobMsg('sv-msg', '학번과 이름은 필수입니다.', true); return; }
      if (!svBlob) { setMobMsg('sv-msg', '먼저 녹음해 주세요.', true); return; }
      svSending = true;
      svSendBtn.disabled = true;
      setMobMsg('sv-msg', '전송 중...', false);
      const fr = new FileReader();
      fr.onload = () => {
        const b64 = String(fr.result || '').split(',')[1] || '';
        const mime = svBlob.type || 'audio/webm';
        apiPost('voice_submit', {
          className: cls, groupName: grp, studentNo: sNo, studentName: sName,
          category: openSheetTitle() || '발표', transcript: '', audioBase64: b64, audioMime: mime
        }).then(() => {
          setMobMsg('sv-msg', '냈습니다. 선생님 칠판에 보입니다.', false);
          if (typeof window.__cbNotifyRemoteOpenVoice === 'function') window.__cbNotifyRemoteOpenVoice();
          document.getElementById('btn-sv-reset').style.display = 'block';
        }).catch(e => {
          setMobMsg('sv-msg', '제출 실패: ' + e.message, true);
          svSendBtn.disabled = false;
        }).finally(() => {
          svSending = false;
        });
      };
      fr.onerror = () => {
        svSending = false;
        svSendBtn.disabled = false;
        setMobMsg('sv-msg', '녹음 파일을 읽지 못했습니다. 다시 녹음해 주세요.', true);
      };
      fr.readAsDataURL(svBlob);
    });
    document.getElementById('btn-sv-reset').addEventListener('click', () => {
      ['sv-group', 'sv-no', 'sv-name'].forEach(id => { document.getElementById(id).value = ''; });
      svBlob = null;
      svSending = false;
      svRecBtn.disabled = false;
      svStopBtn.disabled = true;
      svSendBtn.disabled = false;
      const pl = document.getElementById('sv-player');
      pl.pause();
      pl.removeAttribute('src');
      pl.style.display = 'none';
      setMobMsg('sv-msg', '초기화되었습니다. 다음 친구/모둠이 입력해 주세요.', false);
      document.getElementById('btn-sv-reset').style.display = 'none';
    });

    if (GAS_PARAMS.peer) document.getElementById('scam-peer-id').value = GAS_PARAMS.peer;
    let scamStream = null, scamPeer = null, scamCall = null, scamPollTimer = null;
    function stopPhoneDoccam(showMsg) {
      clearInterval(scamPollTimer); scamPollTimer = null;
      if (scamCall) { try { scamCall.close(); } catch (_) {} scamCall = null; }
      if (scamPeer) { try { scamPeer.destroy(); } catch (_) {} scamPeer = null; }
      if (scamStream) { try { scamStream.getTracks().forEach(t => t.stop()); } catch (_) {} scamStream = null; }
      const sv = document.getElementById('scam-video');
      if (sv) sv.srcObject = null;
      if (showMsg) setMobMsg('scam-msg', '멈췄습니다. 다시 비추려면 [비추기]를 누르세요.', false);
    }
    const scamStopBtn = document.getElementById('btn-scam-stop');
    if (scamStopBtn) scamStopBtn.addEventListener('click', () => stopPhoneDoccam(true));
    function camFromBoard(id) {
      document.getElementById('scam-peer-id').value = id;
      const live = scamStream && scamCamId === id && scamStream.getVideoTracks().some(t => t.readyState === 'live');
      const starting = scamCamId === id && Date.now() - scamAt < 4000; // 같은 부탁이 두 갈래로 온다
      switchTab('cam'); if (!live && !starting) { scamCamId = id; scamAt = Date.now(); document.getElementById('btn-scam-start').click(); }
    }
    let scamCamId = '', scamAt = 0;
    document.getElementById('btn-scam-start').addEventListener('click', async () => {
      const targetPeer = document.getElementById('scam-peer-id').value.trim();
      const sv = document.getElementById('scam-video');
      try {
        stopPhoneDoccam(false);
        setMobMsg('scam-msg', '카메라 연결 중... 영상을 확인하고 있습니다.', false);
        scamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        sv.srcObject = scamStream;
        try { await sv.play(); } catch (_) {}
        const hasVisibleFrame = () => {
          if (!sv.videoWidth || !sv.videoHeight) return false;
          try {
            const c = document.createElement('canvas'); c.width = 16; c.height = 16;
            const g = c.getContext('2d'); g.drawImage(sv, 0, 0, 16, 16);
            const d = g.getImageData(0, 0, 16, 16).data;
            for (let i = 0; i < d.length; i += 4) if (d[i] > 10 || d[i + 1] > 10 || d[i + 2] > 10) return true;
            return false;
          } catch (_) { return sv.videoWidth > 0; }
        };
        let peerOpened = false, confirmed = false;
        const confirmStreaming = () => {
          if (confirmed) return;
          if (hasVisibleFrame()) {
            confirmed = true;
            clearInterval(scamPollTimer); scamPollTimer = null;
            setMobMsg('scam-msg', peerOpened ? (mode === 'remote' ? '칠판에 비추고 있습니다. 칠판에서 화상기를 닫으면 리모컨으로 돌아갑니다' : '칠판에 비추고 있습니다') : '카메라 영상 확인됨', false);
          }
        };
        sv.addEventListener('loadeddata', confirmStreaming, { once: true });
        sv.addEventListener('playing', confirmStreaming, { once: true });
        if (targetPeer && typeof window.Peer === 'function') {
          scamPeer = new window.Peer();
          scamPeer.on('open', () => {
            peerOpened = true;
            scamCall = scamPeer.call(targetPeer, scamStream);
            confirmStreaming();
          });
          scamPeer.on('error', () => {
            setMobMsg('scam-msg', '칠판 연결이 끊겼습니다. 같은 QR로 다시 눌러 연결해 주세요.', true);
          });
        }
        setTimeout(() => {
          if (!confirmed && scamStream) {
            if (hasVisibleFrame()) {
              confirmStreaming();
            } else {
              setMobMsg('scam-msg', '검은 화면입니다. 카메라가 다른 탭에서 사용 중일 수 있어요.', true);
              scamPollTimer = setInterval(() => {
                if (confirmed || !scamStream) { clearInterval(scamPollTimer); scamPollTimer = null; return; }
                if (hasVisibleFrame()) confirmStreaming();
              }, 1000);
            }
          }
        }, 2500);
      } catch (_) { setMobMsg('scam-msg', '카메라 권한을 허용해 주세요. (다른 탭에서 카메라가 사용 중일 수 있어요)', true); }
    });
    document.getElementById('btn-scam-snap').addEventListener('click', () => {
      const v = document.getElementById('scam-video');
      if (!v.videoWidth) return;
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      apiPost('snapshot', { label: cls + ' 무선스냅샷', imageDataUrl: c.toDataURL('image/jpeg', 0.85) })
        .then(() => { setMobMsg('scam-msg', '사진을 남겼습니다', false); })
        .catch(e => { setMobMsg('scam-msg', '전송 실패: ' + e.message, true); });
    });

    let tfbVis = 'public', tfbRec = null, tfbChunks = [], tfbB64 = '', tfbMime = '', tfbNames = [], tfbStt = null;
    const tfbSel = document.getElementById('tfb-target-select');
    const populateTfbTargets = (arr) => {
      const groups = [1, 2, 3, 4, 5, 6].map(n => n + '모둠');
      tfbNames = arr;
      tfbSel.innerHTML = '<option value="auto:">말한 이름으로 붙이기</option>' + groups.map(g => `<option value="group:${g}">${g}</option>`).join('') +
        arr.map(s => `<option value="student:${escHtml(s)}">${escHtml(s)}</option>`).join('');
    };
    // 칠판이 다음 반으로 넘어가면 피드백도 그 반 학생에게 붙어야 한다
    let fbCls = cls, allRosters = null;
    const turnTfb = (c) => {
      fbCls = c;
      const k = allRosters && Object.keys(allRosters).find(x => normalizeRosterClassName(x) === normalizeRosterClassName(c)), list = k ? allRosters[k] : null;
      populateTfbTargets(Array.isArray(list) && list.length ? list.map(s => `${s.id || ''} ${s.name || ''}`.trim()) : state.rosters[c] || (allRosters ? [] : DEFAULT_ROSTERS['1-1']));
    };
    turnTfb(cls);
    apiGet('get_rosters', {}).then(r => { allRosters = (r && r.rosters) || {}; turnTfb(fbCls); }).catch(() => {});

    const setTfbVis = (v) => {
      tfbVis = v; localStorage.setItem(Say.visKey, v); // 다음에도 고른 대로
      document.getElementById('tfb-vis-public').className = 'stu-btn ' + (v === 'public' ? 'on' : 'secondary');
      document.getElementById('tfb-vis-private').className = 'stu-btn ' + (v === 'private' ? 'on' : 'secondary');
    };
    document.getElementById('tfb-vis-public').addEventListener('click', () => setTfbVis('public'));
    document.getElementById('tfb-vis-private').addEventListener('click', () => setTfbVis('private'));

    setTfbVis(Say.vis());
    const sendTeacherFb = (textVal, audioB64) => {
      const [tType, ...rest] = String(tfbSel.value).split(':'), auto = tType === 'auto', priv = tfbVis === 'private';
      setMobMsg('tfb-msg', '보내는 중', false);
      apiPost('teacher_feedback', Object.assign({
        className: fbCls, targetType: auto ? 'class' : tType, targetName: auto ? fbCls + '반' : rest.join(':'),
        type: priv ? 'memo' : 'praise', visibility: tfbVis, text: textVal, audioBase64: audioB64 || '', audioMime: tfbMime || 'audio/webm'
      }, auto ? { names: tfbNames } : {})).then(r => {
        const who = auto ? (r.sure || []).map(getShortName).join(', ') : rest.join(':');
        setMobMsg('tfb-msg', (r.pending ? '녹음을 남겼습니다. 글과 이름은 교탁 PC의 칠판이 채웁니다' : who ? `${who}에게 남겼습니다` : '남겼습니다. 이름을 정하지 못해 학생에게는 붙이지 않았습니다') + (priv ? ' (비공개)' : ''), false);
        document.getElementById('tfb-text').value = ''; tfbB64 = '';
      }).catch(e => { setMobMsg('tfb-msg', '보내지 못했습니다: ' + e.message, true); });
    };

    const qChips = document.getElementById('tfb-quick-chips');
    ['발표 우수 ', '모둠 협동 우수 ', '질문 좋음 ', '집중 독려 ', '과제 성실 '].forEach(c => {
      const b = document.createElement('button');
      b.className = 'tool-btn';
      b.textContent = c;
      b.addEventListener('click', () => { if (/^auto:/.test(tfbSel.value)) { setMobMsg('tfb-msg', '받을 학생이나 모둠을 고른 뒤 눌러 주세요', true); return; } sendTeacherFb(c, ''); });
      qChips.appendChild(b);
    });

    document.getElementById('btn-tfb-mic').addEventListener('click', async () => {
      try {
        const st = await navigator.mediaDevices.getUserMedia({ audio: true });
        tfbChunks = []; tfbB64 = '';
        tfbRec = new MediaRecorder(st);
        tfbRec.ondataavailable = ev => { if (ev.data.size) tfbChunks.push(ev.data); };
        tfbRec.onstop = () => {
          tfbMime = tfbRec.mimeType || 'audio/webm';
          const blob = new Blob(tfbChunks, { type: tfbMime });
          const fr = new FileReader();
          fr.onloadend = async () => { tfbB64 = String(fr.result || '').split(',')[1] || ''; };
          fr.readAsDataURL(blob);
          st.getTracks().forEach(t => t.stop());
          if (tfbStt) { const e = tfbStt; tfbStt = null; e.stop().then(r => { if (r.text) document.getElementById('tfb-text').value = r.text; }); }
          setMobMsg('tfb-msg', '녹음했습니다. [남기기]를 누르세요. 글은 교탁 PC의 칠판이 채웁니다', false);
        };
        tfbRec.start();
        tfbStt = await LocalStt.check() === 'available' ? LocalStt.listen(null, t => { document.getElementById('tfb-text').value = t; }) : null; // 기기 안에서 되는 때만
        setMobMsg('tfb-msg', '말하기 녹음 중...', false);
      } catch (_) { setMobMsg('tfb-msg', '마이크 권한이 필요합니다.', true); }
    });
    document.getElementById('btn-tfb-mic-stop').addEventListener('click', () => {
      if (tfbRec && tfbRec.state === 'recording') tfbRec.stop();
    });
    document.getElementById('btn-tfb-send').addEventListener('click', () => {
      const txt = document.getElementById('tfb-text').value.trim();
      if (!txt && !tfbB64) { setMobMsg('tfb-msg', '내용을 입력하거나 녹음해 주세요.', true); return; }
      sendTeacherFb(txt, tfbB64);
    });


    // === [5묶음] 학생 모바일: 교사 개설 시에만 표시 + 활동지 다운로드 + 소통·질문 ===
    const scommPresets = ['고마워! 💖', '잘했어! ', '응원해! 💪', '최고야! ', '사랑해! ❤️', '같이 해서 좋았어 😊'];
    const scommPresetRow = document.getElementById('scomm-preset-row');
    if (scommPresetRow) {
      scommPresetRow.innerHTML = '';
      scommPresets.forEach(txt => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'stu-preset-chip';
        b.textContent = txt;
        b.addEventListener('click', () => {
          const inp = document.getElementById('scomm-msg-input');
          if (inp) inp.value = txt;
          scommPresetRow.querySelectorAll('.stu-preset-chip').forEach(x => x.classList.toggle('active', x === b));
        });
        scommPresetRow.appendChild(b);
      });
    }

    const scommToSel = document.getElementById('scomm-to-select');
    const fillStudentCommRoster = (arr) => {
      if (!scommToSel) return;
      const was = scommToSel.value;
      scommToSel.innerHTML = '<option value="">받을 친구 고르기</option>' +
        (arr || []).map(s => `<option value="${escHtml(s)}">${escHtml(s)}</option>`).join('') + '<option value="우리 반 전체">우리 반 전체</option>';
      if (was) scommToSel.value = was;
    };
    fillStudentCommRoster(state.rosters[cls] || DEFAULT_ROSTERS['1-1']);
    apiGet('get_rosters', {}).then(r => {
      const ros = (r && r.rosters) || {};
      const matchedKey = Object.keys(ros).find(k => normalizeRosterClassName(k) === normalizeRosterClassName(cls));
      const list = matchedKey ? ros[matchedKey] : null;
      if (Array.isArray(list) && list.length) {
        fillStudentCommRoster(list.map(s => `${s.id || ''} ${s.name || ''}`.trim()));
      }
    }).catch(() => {});

    const btnScommSend = document.getElementById('btn-scomm-send');
    if (btnScommSend) {
      btnScommSend.addEventListener('click', () => {
        const toName = scommToSel ? scommToSel.value : '';
        const fromName = requireStudentMe('scomm-msg');
        if (!fromName) return;
        if (!toName) { setMobMsg('scomm-msg', '받을 친구를 골라 주세요.', true); scommToSel.focus(); return; }
        const txt = (document.getElementById('scomm-msg-input').value || '').trim();
        if (!txt) { setMobMsg('scomm-msg', '응원 메시지를 선택하거나 입력해 주세요.', true); return; }
        setMobMsg('scomm-msg', '전송 중...', false);
        apiPost('student_comm_send', {
          className: cls,
          fromName,
          toName,
          anonymous: false,
          text: txt,
          deviceId: getPollDeviceId()
        }).then(r => {
          document.getElementById('scomm-msg-input').value = '';
          setMobMsg('scomm-msg', `${toName}에게 응원을 보냈어요!` + (r && r.left >= 0 ? (r.left ? ` 이번 시간에 ${r.left}번 더 보낼 수 있어요.` : ' 이번 시간에 보낼 수 있는 만큼 다 보냈어요.') : ''), false);
        }).catch(e => setMobMsg('scomm-msg', '전송 실패: ' + e.message, true));
      });
    }

    {
      let asking = false;
      const ask = (qText, isStuck) => {
        const fromName = requireStudentMe('sq-msg');
        if (!fromName || asking) return;
        if (!qText) { setMobMsg('sq-msg', '궁금한 것을 쓴 뒤에 [보내기]를 눌러 주세요.', true); return; }
        asking = true; setMobMsg('sq-msg', '보내는 중...', false);
        apiPost('student_question_send', {
          className: cls,
          fromName,
          question: qText,
          deviceId: getPollDeviceId()
        }).then(() => {
          if (!isStuck) document.getElementById('sq-text-input').value = '';
          setMobMsg('sq-msg', '선생님께 전달했습니다', false);
        }).catch(e => { const dup = /조금 전/.test(e.message); setMobMsg('sq-msg', dup ? '조금 전에 이미 알렸습니다' : '보내지 못했습니다: ' + e.message, !dup); }).finally(() => { asking = false; });
      };
      document.getElementById('stu-ask').addEventListener('submit', (e) => { e.preventDefault(); ask(document.getElementById('sq-text-input').value.trim(), false); });
      document.getElementById('btn-sq-stuck').addEventListener('click', () => ask('막혔어요', true));
      // 위 줄의 작은 창: [질문하기]와 이름
      const pops = [['btn-stu-ask', 'stu-ask-pop'], ['btn-stu-name', 'stu-me-done']].map(x => x.map(id => document.getElementById(id)));
      pops.forEach(([b, p]) => b.addEventListener('click', () => {
        const open = p.hidden; pops.forEach(x => { x[1].hidden = true; }); p.hidden = !open;
        if (open && p.id === 'stu-ask-pop') { setMobMsg('sq-msg', '', false); document.getElementById('sq-text-input').focus(); }
      }));
      document.addEventListener('pointerdown', (e) => pops.forEach(([b, p]) => { if (!p.hidden && !p.contains(e.target) && !b.contains(e.target)) p.hidden = true; }));
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pops.forEach(x => { x[1].hidden = true; }); });
    }

    // 활동지: 들어오면 학생 화면의 중심이 된다. 파일은 한 번만 받아 화면에 띄우고 내려받기에도 쓴다.
    let currentSharedWorksheet = null, wsKey = '', wsData = null, wsBlobUrl = '', wsLoading = false;
    const demoWorksheet = () => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1130" font-family="sans-serif" fill="#16181f"><rect width="800" height="1130" fill="#fff"/><text x="60" y="90" font-size="32" font-weight="700">보기용 활동지</text><text x="740" y="90" font-size="18" text-anchor="end">학번 ______ 이름 ________</text><path d="M60 115H740" stroke="#16181f" stroke-width="2"/><text x="60" y="170" font-size="21">1. 글쓴이의 주장을 한 문장으로 써 봅시다.</text><path d="M60 230H740M60 280H740" stroke="#bbb"/><text x="60" y="350" font-size="21">2. 주장을 뒷받침하는 근거를 찾아 써 봅시다.</text><path d="M60 380H740V640H60ZM60 430H740M260 380V640" stroke="#777" fill="none"/><text x="160" y="412" font-size="18" text-anchor="middle">근거</text><text x="500" y="412" font-size="18" text-anchor="middle">타당한가? 그렇게 본 까닭</text><text x="60" y="710" font-size="21">3. 내 생각을 써 봅시다.</text><path d="M60 770H740M60 820H740M60 870H740M60 920H740M60 970H740M60 1020H740" stroke="#bbb"/></svg>');
    function loadStudentWorksheet() {
      const ws = currentSharedWorksheet, key = wsKey;
      const prevEl = document.getElementById('sws-preview-wrap');
      if (!ws || wsData || wsLoading || !prevEl) return;
      if (ws.fileId === 'lesson') {
        wsData = 'lesson';
        LessonStudent.mount(document.getElementById('lesson-root'), cls);
        return;
      }
      const say = (txt) => { prevEl.innerHTML = '<p></p>'; prevEl.firstChild.textContent = txt; };
      wsLoading = true;
      say('활동지를 불러오는 중...');
      const get = (TRIAL && ws.fileId === 'demo') ? Promise.resolve({ dataUrl: demoWorksheet() }) : apiGet('snapshot_img', { fileId: ws.fileId });
      get.then(async (rr) => {
        const url = (rr && rr.dataUrl) || '';
        if (!url) throw new Error('파일이 비어 있습니다');
        const isPdf = /^data:application\/pdf/i.test(url) || (/\.pdf$/i.test(ws.fileName || '') && !/^data:image\//i.test(url));
        const blob = isPdf ? new Blob([await (await fetch(url)).arrayBuffer()], { type: 'application/pdf' }) : null;
        if (key !== wsKey) return;
        wsData = url;
        if (isPdf) {
          if (navigator.pdfViewerEnabled === false) { say('이 기기에서는 화면에 바로 띄울 수 없습니다. [내려받기]로 열어 주세요.'); return; }
          wsBlobUrl = URL.createObjectURL(blob);
          const f = document.createElement('iframe');
          f.title = '활동지';
          f.src = wsBlobUrl + '#navpanes=0&view=FitH';
          prevEl.replaceChildren(f);
        } else if (/^data:image\//i.test(url)) {
          const im = document.createElement('img');
          im.alt = ws.fileName || '활동지';
          im.src = url;
          prevEl.replaceChildren(im);
        } else say('화면에 바로 띄울 수 없는 파일입니다. [내려받기]로 열어 주세요.');
      }).catch(() => {
        if (key === wsKey) say('활동지를 불러오지 못했습니다. [활동지]를 다시 눌러 주세요.');
      }).finally(() => {
        wsLoading = false;
        if (key !== wsKey) loadStudentWorksheet();
      });
    }
    // 새 활동지가 들어왔으면 true
    function renderStudentWorksheet(wsInfo) {
      const ws = wsInfo && wsInfo.fileId ? wsInfo : null;
      const key = ws ? ws.fileId + '|' + (ws.updatedAt || '') : '';
      if (key === wsKey) return false;
      wsKey = key;
      currentSharedWorksheet = ws;
      wsData = null;
      if (wsBlobUrl) { URL.revokeObjectURL(wsBlobUrl); wsBlobUrl = ''; }
      document.getElementById('sws-preview-wrap').innerHTML = '';
      document.getElementById('sws-msg').textContent = '';
      document.getElementById('sws-info').textContent = ws ? (ws.fileName || '활동지').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ') : '아직 받은 활동지가 없습니다.';
      document.getElementById('btn-sws-download').style.display = ws ? '' : 'none';
      const isLesson = !!ws && ws.fileId === 'lesson';
      document.getElementById('lesson-root').hidden = !isLesson;
      document.querySelector('.sws-head').hidden = isLesson;
      document.getElementById('sws-preview-wrap').hidden = isLesson;
      const drv = document.getElementById('link-sws-drive');
      const okLink = !!ws && /^https:\/\/drive\.google\.com\//.test(ws.downloadUrl || '');
      drv.href = okLink ? ws.downloadUrl : '#';
      drv.style.display = okLink ? 'inline-flex' : 'none';
      return !!ws;
    }
    document.getElementById('btn-sws-download').addEventListener('click', () => {
      if (!currentSharedWorksheet) return;
      if (!wsData) { setMobMsg('sws-msg', '활동지를 불러온 뒤에 다시 눌러 주세요.', true); loadStudentWorksheet(); return; }
      const a = document.createElement('a');
      a.href = wsBlobUrl || wsData;
      a.download = currentSharedWorksheet.fileName || '활동지';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setMobMsg('sws-msg', '', false);
    });

    // 칠판의 안내. 한 줄을 넘으면 흐르고, 누르면 멈추고 전체가 보인다
    let currentStuTab = mode;
    let lastGatePollId = '', firstGate = true, gateSeen = false, gateFail = false;
    const stuNotice = document.getElementById('stu-notice');
    let stuNoticeText = '', stuNoticeW = 0;
    function showStuNotice(text, force) {
      if (text === stuNoticeText && !force) return;
      stuNoticeText = text;
      const home = currentStuTab === 'wait', big = document.getElementById('stu-home-note'), lines = text.split(/\s{3}·\s{3}/).filter(Boolean);
      big.classList.toggle('none', !text || !gateSeen); big.classList.toggle('long', text.length > 120);
      big.replaceChildren(...(!gateSeen ? [gateFail ? '연결이 안 됩니다. 와이파이를 확인하고 [다시 연결]을 눌러 주세요.' : '연결하는 중입니다'] : lines.length ? lines : ['아직 안내가 없습니다. 활동이 열리면 저절로 바뀝니다.']).map(t => { const p = document.createElement('p'); p.textContent = t; return p; }));
      document.getElementById('btn-stu-gate-refresh').hidden = gateSeen || !gateFail;
      stuNotice.hidden = !text || home; if (stuNotice.hidden) return;
      const open = stuNotice.classList.contains('open'), run = stuNotice.querySelector('.tk-run');
      if (open) { run.style.animation = 'none'; run.textContent = text; } else tickerRun(stuNotice, text, true);
    }
    stuNotice.addEventListener('click', () => { stuNotice.classList.toggle('open'); showStuNotice(stuNoticeText, true); });
    new ResizeObserver(() => { const w = stuNotice.clientWidth; if (w && w !== stuNoticeW) { stuNoticeW = w; showStuNotice(stuNoticeText, true); } }).observe(stuNotice);

    // 알람이 도는 동안만 남은 시간을 보인다. 서버가 남은 초로 주므로 이 기기의 시계와 상관없다
    let stuTimerEnd = 0;
    const paintStuTimer = () => {
      const left = Math.ceil((stuTimerEnd - Date.now()) / 1000), el = document.getElementById('stu-timer');
      el.hidden = left <= 0; if (left > 0) el.textContent = `남은 시간 ${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    };
    function setStuTimer(left) {
      const end = left > 0 ? Date.now() + left * 1000 : 0;
      if (!end || Math.abs(end - stuTimerEnd) > 2500) stuTimerEnd = end; // 받을 때마다 1~2초씩 흔들리지 않게
      paintStuTimer();
    }
    if (!isTeacherMode && !isDirectUtilityMode) setInterval(() => { if (stuTimerEnd) paintStuTimer(); }, 500);
    function applyStudentGateUI(gate) {
      if (isTeacherMode || isDirectUtilityMode) return;
      const notice = String((gate && gate.notice) || ''), wasHome = currentStuTab === 'wait';
      const openMap = {
        student: !!(gate && gate.submit),
        poll: !!(gate && gate.poll) || !!GAS_PARAMS.pollId,
        voice: !!(gate && gate.voice),
        comm: !!(gate && gate.comm),
        worksheet: !!(gate && gate.worksheet && gate.worksheet.fileId)
      };
      document.querySelectorAll('.ls-thx').forEach(b => { b.hidden = !openMap.comm; });
      // 선생님이 새 설문을 열면 학생이 ID를 넣지 않아도 그 설문으로 바뀐다. (QR로 받은 설문은 그대로 둔다)
      let newPoll = false;
      const pollIdEl = document.getElementById('stu-poll-id');
      if (gate && gate.pollId && gate.pollId !== lastGatePollId) {
        const moved = !!lastGatePollId;
        lastGatePollId = gate.pollId;
        if (moved || !pollIdEl.value.trim()) {
          pollIdEl.value = gate.pollId;
          activeMobilePoll = null;
          if (currentStuTab === 'poll') loadStuPoll();
        }
        newPoll = !!gate.poll; // 새 투표가 시작됐다
      }
      pollIdEl.hidden = !!pollIdEl.value.trim();
      setStuTimer(Number(gate && gate.timerLeft) || 0);
      const stop = !!(gate && gate.commStop); document.getElementById('scomm-stop').hidden = !stop;
      ['btn-scomm-send', 'btn-sq-send', 'btn-sq-stuck'].forEach(id => { document.getElementById(id).disabled = stop; });
      const newSheet = renderStudentWorksheet(gate && gate.worksheet);

      const allowed = ['worksheet', 'student', 'poll', 'voice', 'comm'].filter(k => openMap[k]);
      document.querySelectorAll('#stu-tabs button').forEach(b => {
        const k = b.dataset.smode;
        b.style.display = allowed.includes(k) ? '' : 'none';
      });
      const tabsWrap = document.getElementById('stu-tabs');
      if (tabsWrap) tabsWrap.style.display = allowed.length ? 'flex' : 'none';
      document.querySelector('.stu-shell').classList.toggle('solo', allowed.length < 2); // 고를 것이 없으면 왼쪽 칸도 없다

      if (!allowed.length) {
        currentStuTab = 'wait';
        switchTab('wait');
        showStuNotice(notice, true);
        return;
      }
      const wsTab = document.querySelector('#stu-tabs button[data-smode="worksheet"]');
      if (!openMap.worksheet) wsTab.classList.remove('fresh');
      // 새 활동지가 오면 그 화면으로 옮긴다. 쓰던 글은 그대로 남고, 녹음·전송 중이거나 설문·음성 QR로 막 들어온 때는 표시만 한다.
      const busy = svSending || mobilePollBusy || (svRec && svRec.state === 'recording');
      const cameForOther = firstGate && mode !== 'student' && allowed.includes(mode);
      if (gate) firstGate = false;
      if (newSheet && !busy && !cameForOther) {
        currentStuTab = 'worksheet';
        switchTab('worksheet');
      } else if (newSheet && currentStuTab !== 'worksheet') wsTab.classList.add('fresh');
      const pollTab = document.querySelector('#stu-tabs button[data-smode="poll"]');
      if (!openMap.poll) pollTab.classList.remove('fresh');
      // 새 투표가 시작되면 그 화면으로 옮긴다. 활동지를 쓰는 중이면 표시만 한다.
      if (newPoll && !busy && !newSheet && !cameForOther && currentStuTab !== 'worksheet' && currentStuTab !== 'poll') { currentStuTab = 'poll'; switchTab('poll'); loadStuPoll(); }
      else if (newPoll && currentStuTab !== 'poll') pollTab.classList.add('fresh');
      if (currentStuTab === 'worksheet' && openMap.worksheet && !wsData) loadStudentWorksheet();
      if (!allowed.includes(currentStuTab)) {
        currentStuTab = cameForOther ? mode : allowed[0];
        switchTab(currentStuTab);
        if (currentStuTab === 'worksheet') loadStudentWorksheet();
        if (currentStuTab === 'poll' && document.getElementById('stu-poll-id').value.trim()) {
          loadStuPoll();
        }
      }
      showStuNotice(notice, wasHome);
    }

    function pollStudentGate(manual) {
      if (isTeacherMode || isDirectUtilityMode) return;
      // 시험판은 서버로 활동을 열 수 없으므로 화면을 볼 수 있게 모든 활동을 보기용으로 연다. (&wait=1 이면 대기 화면)
      if (TRIAL && LessonNet.on()) {
        LessonNet.poll(cls).then(now => {
          gateSeen = true;
          applyStudentGateUI({ submit: true, poll: true, comm: true, pollId: 'demo', worksheet: now ? { fileId: 'lesson', fileName: now.title, updatedAt: now.id } : null });
          LessonStudent.refresh();
        }).catch(() => { if (!gateSeen && currentStuTab !== 'wait') applyStudentGateUI({}); });
        return;
      }
      if (TRIAL) {
        // &late=1 이면 다른 활동을 하는 중에 활동지가 늦게 들어오는 모습을 볼 수 있다.
        // &file=1 이면 그림·PDF 활동지 화면, &type=choice 이면 문제 풀이 견본을 본다.
        const ls = LessonStudent.current(cls);
        const sheet = (GAS_PARAMS.late && !gateSeen) ? null
          : GAS_PARAMS.file ? { fileId: 'demo', fileName: '보기용 활동지.svg', updatedAt: '시험판' }
          : { fileId: 'lesson', fileName: ls.title, updatedAt: ls.id };
        gateSeen = true;
        applyStudentGateUI(GAS_PARAMS.wait ? {} : { submit: true, poll: true, comm: true, pollId: 'demo', worksheet: sheet });
        return;
      }
      const ask = LessonNet.on() ? LessonNet.poll(cls).then(now => [{ gate: LessonNet.gate }, now]) : apiGet('student_gate_get', { className: cls }).then(r => [r, null]);
      ask.then(([r, now]) => {
        gateSeen = true; gateFail = false;
        const gate = Object.assign({}, r && r.gate), file = gate.worksheet && gate.worksheet.fileId ? gate.worksheet : null;
        // 쓰는 활동지와 파일 활동지가 둘 다 있으면 나중에 내준 것을 보인다.
        if (now && !(file && (file.at || 0) > (now.o || 0))) gate.worksheet = { fileId: 'lesson', fileName: now.title, updatedAt: now.id };
        applyStudentGateUI(gate);
        if (now) LessonStudent.refresh();
      }).catch(() => {
        // 잠깐 끊겼다고 보던 활동지를 닫지 않는다. 한 번이라도 받은 뒤에는 마지막 화면을 그대로 둔다.
        if (!gateSeen && !GAS_PARAMS.pollId) { gateFail = true; applyStudentGateUI({}); }
      });
    }

    if (!isTeacherMode && !isDirectUtilityMode) {
      document.querySelectorAll('#stu-tabs button').forEach(b => {
        b.addEventListener('click', () => {
          currentStuTab = b.dataset.smode;
          if (currentStuTab === 'worksheet') { b.classList.remove('fresh'); loadStudentWorksheet(); }
          if (currentStuTab === 'poll') b.classList.remove('fresh');
          if (currentStuTab === 'poll' && !activeMobilePoll && document.getElementById('stu-poll-id').value.trim()) loadStuPoll();
        });
      });
      const btnGateRefresh = document.getElementById('btn-stu-gate-refresh');
      if (btnGateRefresh) btnGateRefresh.addEventListener('click', () => pollStudentGate(true));
      applyStudentGateUI(null);
      pollStudentGate(false);
      const stuGateJitterBase = 9000 + Math.floor(Math.random() * 3000);
      function scheduleNextStudentGatePoll() {
        const delay = stuGateJitterBase + Math.floor(Math.random() * 1000);
        setTimeout(() => {
          if (document.visibilityState === 'visible') pollStudentGate(false);
          scheduleNextStudentGatePoll();
        }, delay);
      }
      scheduleNextStudentGatePoll();
      if (TRIAL) window.addEventListener('storage', (e) => { if (e.key === LessonStore.key(cls)) pollStudentGate(false); });
    }

    // === 교사 폰 원격 제어 클라이언트 (1단계: 1회 저장 · 자동 재연결 · 오류 구분 · ack 완료 표시) ===
    const CLIENT_PAIR_KEY = REMOTE_CLIENT_STORAGE_KEY;
    // 학생 기기에는 연결 정보 저장·해석 절대 금지 (해시에 붙어 와도 즉시 제거)
    if (!isTeacherMode) {
      pendingRemotePairFromHash = null;
      try {
        if (window.location.hash && /(?:rpair|tauth)=/i.test(window.location.hash) && window.history && window.history.replaceState) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      } catch (_) {}
      return;
    }

    function getOrCreateClientDeviceId() {
      const DEV_KEY = 'cb_v4_remote_dev_id';
      try {
        const ex = localStorage.getItem(DEV_KEY);
        if (ex && ex.startsWith('dev_')) return ex;
        const fresh = 'dev_' + generateSecureHex(8).slice(0, 16);
        localStorage.setItem(DEV_KEY, fresh);
        return fresh;
      } catch (_) { return 'dev_' + Date.now().toString(36); }
    }
    const clientDeviceId = getOrCreateClientDeviceId();
    function loadClientPair() {
      try {
        const raw = localStorage.getItem(CLIENT_PAIR_KEY);
        if (!raw) return null;
        const p = JSON.parse(raw);
        if (p && typeof p.id === 'string' && typeof p.key === 'string' && p.id && p.key.length >= 32) {
          if (!p.deviceId) p.deviceId = clientDeviceId;
          return p;
        }
      } catch (_) {}
      return null;
    }
    function saveClientPair(cfg) {
      try { localStorage.setItem(CLIENT_PAIR_KEY, JSON.stringify({ id: cfg.id, key: cfg.key, name: cfg.name || '교실 칠판 1', deviceId: cfg.deviceId || clientDeviceId })); } catch (_) {}
    }
    function clearClientPair() {
      try { localStorage.removeItem(CLIENT_PAIR_KEY); } catch (_) {}
    }

    // 해시(#rpair=...)에서 1회 연결 정보 추출 후 저장 및 주소창에서 즉시 제거
    let clientPair = loadClientPair();
    try {
      let incomingPair = pendingRemotePairFromHash;
      pendingRemotePairFromHash = null;
      if (!incomingPair) {
        const hm = String(window.location.hash || '').match(/rpair=([^&]+)/);
        if (hm && hm[1]) incomingPair = decodeRemotePairHash(decodeURIComponent(hm[1]));
      }
      if (incomingPair) {
        incomingPair.deviceId = clientDeviceId;
        clientPair = incomingPair;
        saveClientPair(incomingPair);
      }
      if (window.location.hash && /(?:rpair|tauth)=/i.test(window.location.hash) && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch (_) {}

    const remStatusBar = document.getElementById('rem-status-bar');
    const remStatusText = document.getElementById('rem-status-text');
    const remReconnectBtn = document.getElementById('btn-rem-reconnect');
    const remErrBox = document.getElementById('rem-err-box');
    const remPairBox = document.getElementById('rem-pair-box');
    const remControls = document.getElementById('rem-controls');
    const remAckLine = document.getElementById('rem-ack-line');
    // 확인 글은 잠깐만. 다음 글이 오면 다시 센다
    if (remAckLine) { let t = 0; new MutationObserver(() => { clearTimeout(t); if (remAckLine.textContent.startsWith('✓')) t = setTimeout(() => { remAckLine.textContent = ''; }, 4000); }).observe(remAckLine, { childList: true }); }
    const remBoardNameEl = document.getElementById('rem-board-name');
    const remTimerBig = document.getElementById('rem-timer-big');
    const remTimerToggleBtn = document.getElementById('btn-rem-timer-toggle');

    let remPeer = null;
    let remConn = null;
    let remState = null;
    let remConnected = false;
    let remConnecting = false;
    let remAuthFailed = false;
    let remConnectTimer = null;
    let remLastSendSig = '';
    let remLastSendAt = 0;
    const remPendingAcks = new Map();

    function fmtSec(sec) {
      const v = Math.max(0, Math.floor(Number(sec) || 0));
      const m = Math.floor(v / 60);
      const ss = String(v % 60).padStart(2, '0');
      return `${m}분 ${ss}초`;
    }
    function setRemControlsEnabled(enabled) {
      if (!remControls) return;
      remControls.querySelectorAll('[data-rem-cmd]').forEach(b => { b.disabled = !enabled; });
      const rvBtn = document.getElementById('btn-rem-voice-rec'); if (rvBtn) rvBtn.disabled = !enabled;
    }
    function showRemError(msg) {
      if (!remErrBox) return;
      if (msg) {
        remErrBox.textContent = msg;
        remErrBox.classList.add('open');
      } else {
        remErrBox.textContent = '';
        remErrBox.classList.remove('open');
      }
    }
    function renderRemStatus(kind, shortText, showRetry) {
      if (remStatusBar) remStatusBar.className = 'rem-status-bar ' + kind;
      if (remStatusText) remStatusText.textContent = shortText;
      if (remReconnectBtn) remReconnectBtn.style.display = showRetry ? 'inline-flex' : 'none';
      setRemControlsEnabled(remConnected);
      if (remBoardNameEl) {
        remBoardNameEl.textContent = clientPair
          ? `저장된 칠판: ${clientPair.name || '교실 칠판 1'}`
          : '연결된 칠판 없음';
      }
      if (remPairBox) remPairBox.style.display = (!clientPair || remAuthFailed) ? 'flex' : 'none';
    }
    let remCls = '', askKnown = [], askNew = 0, remPicked = '';
    const paintAskDot = () => {
      const on = document.getElementById('stu-pane-remote').style.display !== 'none', b = document.querySelector('#stu-tabs [data-smode="remote"]');
      if (on) askNew = 0;
      b.innerHTML = '칠판' + (askNew ? ` <small class="tab-new">질문 ${askNew}</small>` : '');
    };
    document.getElementById('stu-tabs').addEventListener('click', () => { if (isTeacherMode) paintAskDot(); });
    function applyRemBoardState(st) {
      if (!st || typeof st !== 'object') return;
      remState = st;
      const tVal = st.timerMode === 'stopwatch' ? st.swSec : st.timerSec;
      const tStr = fmtSec(tVal);
      if (st.className) {
        const badge = document.getElementById('stu-class-badge');
        if (badge) badge.textContent = st.className + '반';
        // [활동지] 탭은 칠판이 연 반을 따라간다. 폰에서 다른 반을 골라 보고 있으면 칠판이 반을 바꿀 때만 옮긴다
        if (st.className !== remCls) { remCls = GAS_PARAMS.cls = st.className; turnTfb(remCls); if (LessonCheck.root && LessonCheck.cls !== remCls) LessonCheck.turn(remCls); }
      }
      const asks = Array.isArray(st.asks) ? st.asks : [];
      document.getElementById('rem-asks').hidden = !asks.length;
      // 다른 탭을 보고 있어도 새 질문이 온 것을 알린다
      const askKeys = asks.map(a => a.who + '|' + a.text), fresh = asks.filter((a, i) => !askKnown.includes(askKeys[i]));
      if (fresh.length) { askKnown = askKeys; askNew += fresh.length; if (document.getElementById('stu-pane-remote').style.display === 'none') showToast(`질문 · ${fresh[0].who}: ${fresh[0].text}`); paintAskDot(); }
      document.getElementById('rem-asks-list').replaceChildren(...asks.map(a => { const d = document.createElement('div'), t = document.createElement('span'), b = document.createElement('b'), k = document.createElement('button'); b.textContent = a.who; t.append(b, ' ' + a.text); k.type = 'button'; k.className = 'tool-btn'; k.textContent = '답함'; k.addEventListener('click', () => sendRemCommand('ask_done', 0, a.id)); d.append(t, k); return d; }));
      // 방금 뽑은 학생이 피드백의 받는 사람으로 먼저 잡힌다
      if ((st.picked || '') !== remPicked) { remPicked = st.picked || ''; const v = 'student:' + remPicked; if (remPicked && !document.getElementById('tfb-text').value.trim() && Array.from(tfbSel.options).some(o => o.value === v)) tfbSel.value = v; }
      if (remTimerBig) remTimerBig.textContent = `${tStr}${st.timerRunning ? ' (진행 중)' : ''}`;
      if (remTimerToggleBtn) remTimerToggleBtn.textContent = st.timerRunning ? '⏸ 일시정지' : '▶ 시작';
      const prefix = st.locked ? '잠김' : '연결됨';
      const line = `${prefix} · ${st.className || '-'}반 · 화면 ${(st.sceneIdx || 0) + 1}/${st.sceneCount || 1} · 판서 ${(st.pageIdx || 0) + 1}/${st.pageCount || 1} · ${tStr}`;
      renderRemStatus(st.locked ? 'wait' : 'ok', line, false);
    }

    function cleanupRemPeer() {
      clearTimeout(remConnectTimer);
      remPendingAcks.forEach(t => clearTimeout(t));
      remPendingAcks.clear();
      remConnected = false;
      remConnecting = false;
      if (remConn) { try { remConn.close(); } catch (_) {} remConn = null; }
      if (remPeer) { try { remPeer.destroy(); } catch (_) {} remPeer = null; }
    }

    function connectRemoteClient(manual) {
      if (!clientPair) {
        cleanupRemPeer();
        showRemError('');
        renderRemStatus('wait', '칠판 미연결 — 아래에 1회 연결 코드를 입력하거나 칠판 설정 QR을 찍으세요.', false);
        return;
      }
      if (remConnecting) return;
      if (manual) remAuthFailed = false;
      cleanupRemPeer();
      showRemError('');
      remConnecting = true;
      renderRemStatus('wait', `${clientPair.name || '칠판'} 연결 중...`, false);

      if (typeof window.Peer !== 'function') {
        let tries = 0;
        const waitPeer = () => {
          tries++;
          if (typeof window.Peer === 'function') { remConnecting = false; connectRemoteClient(manual); return; }
          if (tries >= 25) {
            remConnecting = false;
            renderRemStatus('err', '연결 실패', true);
            showRemError('네트워크 차단 의심: PeerJS 라이브러리를 불러오지 못했습니다. (학교 방화벽 또는 인터넷 상태 확인)');
            return;
          }
          setTimeout(waitPeer, 250);
        };
        setTimeout(waitPeer, 250);
        return;
      }

      let settled = false;
      const failConnect = (title, detail, isKeyErr) => {
        if (settled) return;
        settled = true;
        clearTimeout(remConnectTimer);
        if (isKeyErr) remAuthFailed = true;
        cleanupRemPeer();
        renderRemStatus('err', `${title}`, true);
        showRemError(detail);
      };

      remConnectTimer = setTimeout(() => {
        if (!remConnected) {
          failConnect('상대가 응답 없음', '상대가 응답 없음: 8초 안에 칠판 응답이 오지 않았습니다. 교실 칠판이 열려 있는지와 학교 네트워크 차단 여부를 확인하세요.', false);
        }
      }, 8000);

      try {
        const peer = new window.Peer();
        remPeer = peer;

        peer.on('open', () => {
          if (remPeer !== peer) return;
          const conn = peer.connect(clientPair.id, { reliable: true });
          remConn = conn;

          conn.on('open', () => {
            if (remConn !== conn) return;
            try { conn.send({ type: 'auth', key: clientPair.key, deviceId: clientPair.deviceId || '' }); } catch (_) {}
          });

          conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'auth_ok') {
              settled = true;
              clearTimeout(remConnectTimer);
              remConnecting = false;
              remConnected = true;
              remAuthFailed = false;
              if (msg.boardName && clientPair) {
                clientPair.name = msg.boardName;
                saveClientPair(clientPair);
              }
              showRemError('');
              applyRemBoardState(msg.state || {});
              if (remAckLine) remAckLine.textContent = '';
              return;
            }
            if (msg.type === 'auth_err') {
              const reason = msg.reason || '';
              if (reason === 'invalid_key') {
                failConnect('키가 다름', '키가 다름: ' + (msg.message || '연결 키가 일치하지 않습니다. 칠판 [설정 → 리모컨]에서 다시 연결해 주세요.'), true);
              } else if (reason === 'already_connected') {
                failConnect('이미 다른 기기 연결됨', '이미 다른 기기 연결됨: ' + (msg.message || '칠판 상단에서 기존 연결을 끊은 뒤 다시 시도하세요.'), false);
              } else {
                failConnect('인증 실패', msg.message || '칠판 인증에 실패했습니다.', true);
              }
              return;
            }
            if (msg.type === 'kicked') {
              settled = true;
              remAuthFailed = false;
              cleanupRemPeer();
              renderRemStatus('err', '칠판에서 연결 끊음', true);
              showRemError(msg.message || '칠판에서 리모컨 연결을 끊었습니다.');
              return;
            }
            if (msg.type === 'state') {
              applyRemBoardState(msg.state);
              return;
            }

          if (msg.type === 'cam_ready' && msg.camPeerId) {
            const camIn = document.getElementById('scam-peer-id');
            if (camIn) camFromBoard(msg.camPeerId);
            return;
          }
          if (msg.type === 'cam_close') { stopPhoneDoccam(false); scamCamId = ''; setMobMsg('scam-msg', '', false); if (document.getElementById('stu-pane-cam').style.display !== 'none') switchTab('remote'); return; }

            if (msg.type === 'ack') {
              const reqId = String(msg.reqId || '');
              if (remPendingAcks.has(reqId)) {
                clearTimeout(remPendingAcks.get(reqId));
                remPendingAcks.delete(reqId);
              }
              if (msg.state) applyRemBoardState(msg.state);
            if (msg.camPeerId) {
              const camIn = document.getElementById('scam-peer-id');
              if (camIn) camFromBoard(msg.camPeerId);
            }

              if (remAckLine) {
                if (msg.ok) remAckLine.textContent = `✓ ${msg.message || '완료'}`;
                else if (msg.locked) remAckLine.textContent = `${msg.error || '칠판이 잠겨 있습니다.'}`;
                else if (!msg.duplicate) remAckLine.textContent = `${msg.error || msg.message || '실행되지 않았습니다.'}`;
              }
            }
          });

          conn.on('close', () => {
            if (remConn !== conn) return;
            remConnected = false;
            remConnecting = false;
            remConn = null;
            if (!settled) {
              failConnect('상대가 응답 없음', '상대가 응답 없음: 연결이 열리기 전에 닫혔습니다. 칠판이 대기 중인지 확인하세요.', false);
            } else if (!remAuthFailed) {
              renderRemStatus('err', '칠판과 연결 끊김', true);
            }
          });

          conn.on('error', (err) => {
            if (remConn !== conn) return;
            failConnect('네트워크 차단 의심', `네트워크 차단 의심 (${(err && err.type) || 'conn'}): 교실 네트워크에서 WebRTC 데이터 연결이 차단되었을 수 있습니다.`, false);
          });
        });

        peer.on('error', (err) => {
          if (remPeer !== peer) return;
          const et = (err && err.type) || '';
          if (et === 'peer-unavailable') {
            failConnect('칠판이 대기 중이 아님', '칠판이 대기 중이 아님: 교실 컴퓨터에서 ClassBoard가 열려 있지 않거나 연결이 초기화되었습니다.', false);
          } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'webrtc'].includes(et)) {
            failConnect('네트워크 차단 의심', `네트워크 차단 의심 (${et}): 학교 방화벽이나 Wi-Fi에서 PeerJS 연결을 막고 있을 수 있습니다.`, false);
          } else {
            failConnect('연결 실패', `연결 오류 (${et || '알 수 없음'}) — [재연결]을 눌러 다시 시도하세요.`, false);
          }
        });
      } catch (e) {
        failConnect('네트워크 차단 의심', '연결 시작 실패: ' + ((e && e.message) || e), false);
      }
    }

    function sendRemCommand(cmd, sec, id) {
      if (!remConnected || !remConn || !remConn.open) {
        showRemError('칠판과 연결되어 있지 않습니다. [재연결]을 눌러 주세요.');
        return;
      }
      const now = Date.now();
      const sig = cmd + ':' + (sec || '') + (id || '');
      if (sig === remLastSendSig && (now - remLastSendAt) < 500) return;
      remLastSendSig = sig;
      remLastSendAt = now;

      if (navigator.vibrate) { try { navigator.vibrate(25); } catch (_) {} }
      const reqId = 'r_' + now + '_' + Math.random().toString(36).slice(2, 6);
      if (remAckLine) remAckLine.textContent = '칠판에 전달 중...';
      const t = setTimeout(() => {
        if (remPendingAcks.has(reqId)) {
          remPendingAcks.delete(reqId);
          if (remAckLine) remAckLine.textContent = '상대가 응답 없음 — 연결을 확인하세요.';
          renderRemStatus('err', '상대가 응답 없음', true);
          showRemError('상대가 응답 없음: 명령 실행 응답이 4초 안에 오지 않았습니다. [재연결]을 눌러 보세요.');
        }
      }, 4000);
      remPendingAcks.set(reqId, t);

      try {
        remConn.send({ type: 'cmd', reqId, cmd, sec: sec ? Number(sec) : 0, id: id || '' });
      } catch (_) {
        clearTimeout(t);
        remPendingAcks.delete(reqId);
        renderRemStatus('err', '전송 실패', true);
        showRemError('연결이 끊겨 명령을 보내지 못했습니다. [재연결]을 눌러 주세요.');
      }
    }


    // [3묶음] 리모컨 판서 캔버스 + 음성 녹음·전송 + 화상기 자동 연결
    const remCanvas = document.getElementById('rem-draw-canvas');
    const remVoiceRecBtn = document.getElementById('btn-rem-voice-rec');
    const remVoiceStatus = document.getElementById('rem-voice-status');
    let remDrawTool = 'pen', remDrawColor = '#ffffff', remDrawWidth = 4;
    let remDrawing = false, remStrokePts = [], remLastLiveSent = 0;

    function syncRemCanvasSize() {
      if (!remCanvas) return;
      const rect = remCanvas.getBoundingClientRect();
      const nw = Math.max(240, Math.round(rect.width || 320));
      const nh = Math.max(150, Math.round(rect.height || 200));
      if (remCanvas.width !== nw || remCanvas.height !== nh) {
        remCanvas.width = nw;
        remCanvas.height = nh;
      }
    }
    function paintRemLocal(ctx, pts, dTool, dColor, dWidth) {
      if (!ctx || !pts.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (dTool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 20;
      } else if (dTool === 'highlighter') {
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = dColor;
        ctx.lineWidth = dWidth * 2.5;
      } else {
        ctx.strokeStyle = dColor;
        ctx.lineWidth = dWidth;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0].x * remCanvas.width, pts[0].y * remCanvas.height);
      if (pts.length === 1) {
        ctx.lineTo(pts[0].x * remCanvas.width + 0.2, pts[0].y * remCanvas.height + 0.2);
      } else {
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x * remCanvas.width, pts[i].y * remCanvas.height);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
    function sendRemBoardPacket(cmd, payload) {
      if (!remConnected || !remConn || !remConn.open) return;
      try {
        remConn.send({
          type: 'cmd',
          reqId: 'rb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          cmd,
          payload
        });
      } catch (_) {}
    }

    document.querySelectorAll('[data-rem-dtool]').forEach(btn => {
      btn.addEventListener('click', () => {
        remDrawTool = btn.dataset.remDtool || 'pen';
        document.querySelectorAll('[data-rem-dtool]').forEach(b => b.classList.toggle('active', b === btn));
      });
    });
    document.querySelectorAll('[data-rem-dwidth]').forEach(btn => {
      btn.addEventListener('click', () => {
        remDrawWidth = Number(btn.dataset.remDwidth) || 4;
        document.querySelectorAll('[data-rem-dwidth]').forEach(b => b.classList.toggle('active', b === btn));
      });
    });
    document.querySelectorAll('.rem-color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        remDrawColor = dot.dataset.remColor || '#ffffff';
        document.querySelectorAll('.rem-color-dot').forEach(d => d.classList.toggle('active', d === dot));
        if (remDrawTool === 'eraser') {
          remDrawTool = 'pen';
          document.querySelectorAll('[data-rem-dtool]').forEach(b => b.classList.toggle('active', b.dataset.remDtool === 'pen'));
        }
      });
    });
    const btnRemBoardClear = document.getElementById('btn-rem-board-clear');
    if (btnRemBoardClear) {
      btnRemBoardClear.addEventListener('click', () => {
        if (remCanvas) {
          const ctx = remCanvas.getContext('2d');
          ctx.clearRect(0, 0, remCanvas.width, remCanvas.height);
        }
        sendRemCommand('board_clear', 0);
      });
    }
    const btnRemBoardUndo = document.getElementById('btn-rem-board-undo');
    if (btnRemBoardUndo) {
      btnRemBoardUndo.addEventListener('click', () => {
        sendRemCommand('board_undo', 0);
      });
    }

    if (remCanvas) {
      syncRemCanvasSize();
      window.addEventListener('resize', syncRemCanvasSize);
      const getNormPt = (ev) => {
        const r = remCanvas.getBoundingClientRect();
        return {
          x: Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width))),
          y: Math.max(0, Math.min(1, (ev.clientY - r.top) / Math.max(1, r.height)))
        };
      };
      remCanvas.addEventListener('pointerdown', (e) => {
        if (!remConnected || !remConn || !remConn.open) {
          showRemError('칠판에 연결된 뒤 리모컨 판서를 사용할 수 있습니다.');
          return;
        }
        e.preventDefault();
        syncRemCanvasSize();
        remDrawing = true;
        const pt = getNormPt(e);
        remStrokePts = [pt];
        try { remCanvas.setPointerCapture(e.pointerId); } catch (_) {}
        paintRemLocal(remCanvas.getContext('2d'), [pt], remDrawTool, remDrawColor, remDrawWidth);
        remLastLiveSent = Date.now();
        sendRemBoardPacket('board_stroke_live', { tool: remDrawTool, color: remDrawColor, width: remDrawWidth, points: remStrokePts });
      });
      remCanvas.addEventListener('pointermove', (e) => {
        if (!remDrawing) return;
        e.preventDefault();
        const pt = getNormPt(e);
        const prev = remStrokePts[remStrokePts.length - 1];
        if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.003) return;
        remStrokePts.push(pt);
        paintRemLocal(remCanvas.getContext('2d'), [prev || pt, pt], remDrawTool, remDrawColor, remDrawWidth);
        const now = Date.now();
        if (now - remLastLiveSent >= 45) {
          remLastLiveSent = now;
          sendRemBoardPacket('board_stroke_live', { tool: remDrawTool, color: remDrawColor, width: remDrawWidth, points: remStrokePts });
        }
      });
      const finishRemDraw = () => {
        if (!remDrawing) return;
        remDrawing = false;
        if (remStrokePts.length) {
          sendRemBoardPacket('board_stroke_commit', { tool: remDrawTool, color: remDrawColor, width: remDrawWidth, points: remStrokePts });
          if (remAckLine) remAckLine.textContent = '✓ 칠판 판서에 반영됨';
        }
        remStrokePts = [];
      };
      remCanvas.addEventListener('pointerup', finishRemDraw);
      remCanvas.addEventListener('pointercancel', finishRemDraw);
    }

    // 리모컨에서 바로 음성 녹음 후 칠판 음성 위젯으로 전송
    let remVoiceRec = null, remVoiceChunks = [];
    if (remVoiceRecBtn) {
      remVoiceRecBtn.addEventListener('click', async () => {
        if (!remConnected || !remConn || !remConn.open) {
          showRemError('칠판과 연결되어 있지 않습니다. [재연결]을 눌러 주세요.');
          return;
        }
        if (remVoiceRec && remVoiceRec.state === 'recording') {
          remVoiceRec.stop();
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          remVoiceChunks = [];
          remVoiceRec = new MediaRecorder(stream);
          remVoiceRec.ondataavailable = (ev) => { if (ev.data.size) remVoiceChunks.push(ev.data); };
          remVoiceRec.onstop = () => {
            remVoiceRecBtn.textContent = '말로 남기기';
            remVoiceRecBtn.classList.remove('danger');
            remVoiceRecBtn.classList.add('warn');
            const mime = remVoiceRec.mimeType || 'audio/webm';
            const blob = new Blob(remVoiceChunks, { type: mime });
            stream.getTracks().forEach(t => t.stop());
            if (remVoiceStatus) remVoiceStatus.textContent = '보내는 중';
            const fr = new FileReader();
            fr.onloadend = () => {
              const b64 = String(fr.result || '').split(',')[1] || '';
              if (!b64) {
                if (remVoiceStatus) remVoiceStatus.textContent = '녹음 데이터가 비어 있습니다.';
                return;
              }
              sendRemBoardPacket('remote_voice_send', { audioBase64: b64, audioMime: mime, text: '' });
              if (remVoiceStatus) remVoiceStatus.textContent = '보냈습니다. 말한 이름의 학생에게 붙습니다';
              if (remAckLine) remAckLine.textContent = '✓ 말한 것을 보냄';
            };
            fr.readAsDataURL(blob);
          };
          remVoiceRec.start();
          remVoiceRecBtn.textContent = '그만하고 보내기';
          remVoiceRecBtn.classList.remove('warn');
          remVoiceRecBtn.classList.add('danger');
          if (remVoiceStatus) remVoiceStatus.textContent = '녹음 중... 다 말하면 버튼을 다시 누르세요.';
        } catch (_) {
          if (remVoiceStatus) remVoiceStatus.textContent = '마이크 권한을 허용해 주세요.';
        }
      });
    }
    window.__cbNotifyRemoteOpenVoice = () => {
      if (remConnected && remConn && remConn.open) {
        sendRemBoardPacket('open_voice', {});
      }
    };

    if (remControls) {
      remControls.querySelectorAll('[data-rem-cmd]').forEach(btn => {
        btn.addEventListener('click', () => {
          sendRemCommand(btn.dataset.remCmd, btn.dataset.remSec ? Number(btn.dataset.remSec) : 0);
        });
      });
    }
    if (remReconnectBtn) remReconnectBtn.addEventListener('click', () => connectRemoteClient(true));
    const btnRemCodeSave = document.getElementById('btn-rem-code-save');
    if (btnRemCodeSave) {
      btnRemCodeSave.addEventListener('click', () => {
        const inp = document.getElementById('rem-code-input');
        const parsed = decodeRemotePairHash(inp ? inp.value : '');
        if (!parsed) {
          showRemError('올바른 연결 코드가 아닙니다. 칠판 [설정 → 리모컨 → 코드 복사] 값을 그대로 붙여넣어 주세요.');
          return;
        }
        clientPair = parsed;
        saveClientPair(parsed);
        remAuthFailed = false;
        if (inp) inp.value = '';
        connectRemoteClient(true);
      });
    }
    const btnRemUnpair = document.getElementById('btn-rem-unpair');
    if (btnRemUnpair) {
      btnRemUnpair.addEventListener('click', () => {
        cleanupRemPeer();
        clearClientPair();
        clientPair = null;
        remAuthFailed = false;
        showRemError('');
        if (remAckLine) remAckLine.textContent = '연결 정보가 삭제되었습니다.';
        renderRemStatus('wait', '칠판 미연결 — 새 연결 코드를 입력하거나 칠판 설정 QR을 찍으세요.', false);
      });
    }

    // 화면 꺼짐·앱 전환 뒤 복귀 시 자동 재연결
    const tryAutoReconnect = () => {
      if (!clientPair || remConnected || remConnecting || remAuthFailed) return;
      connectRemoteClient(false);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tryAutoReconnect();
    });
    window.addEventListener('focus', tryAutoReconnect);
    window.addEventListener('online', tryAutoReconnect);
    window.addEventListener('pagehide', cleanupRemPeer);

    // 초기 진입 시 저장된 연결 정보로 자동 연결
    connectRemoteClient(false);
  }

  // === 학생 개인정보 안내 모달 (접속 화면·학생 화면 공용) ===
  (function initStudentPrivacyModal() {
    if (window.__cbPrivacyModalInit) return;
    window.__cbPrivacyModalInit = true;
    const modal = document.getElementById('modal-stu-privacy');
    if (!modal) return;
    let lastTrigger = null;
    const close = () => {
      modal.classList.remove('open');
      if (lastTrigger && typeof lastTrigger.focus === 'function') {
        try { lastTrigger.focus(); } catch (_) {}
      }
      lastTrigger = null;
    };
    const open = (trigger) => {
      lastTrigger = trigger || null;
      modal.classList.add('open');
      const body = modal.querySelector('.stu-privacy-body');
      if (body) body.scrollTop = 0;
      const closeBtn = modal.querySelector('[data-close-privacy]');
      if (closeBtn && typeof closeBtn.focus === 'function') {
        try { closeBtn.focus(); } catch (_) {}
      }
    };
    document.querySelectorAll('[data-open-privacy]').forEach(btn => {
      btn.addEventListener('click', () => open(btn));
    });
    modal.querySelectorAll('[data-close-privacy]').forEach(btn => {
      btn.addEventListener('click', close);
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });
  })();

