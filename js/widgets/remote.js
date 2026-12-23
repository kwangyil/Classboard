  // === 14. 교사 폰 원격 제어 (1단계: 독립 PeerJS 호스트 · 1회 연결 · 화이트리스트 · 잠금 보호) ===
  const REMOTE_CMD_WHITELIST = new Set([
    'scene_prev', 'scene_next', 'page_prev', 'page_next',
    'timer_toggle', 'timer_add', 'timer_set', 'timer_full', 'timer_reset', 'state_req',
    'board_stroke_live', 'board_stroke_commit', 'board_clear', 'board_undo',
    'open_cam', 'open_voice', 'remote_voice_send'
  ]);
  function isMobileAppMode() {
    const m = String(GAS_PARAMS.mode || '').toLowerCase();
    return ['student', 'poll', 'voice', 'cam', 'media', 'teacher', 'remote'].includes(m);
  }
  function safeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || !a.length || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
    return diff === 0;
  }

  let remotePeerHost = null;
  let activeRemoteConn = null;
  let activeRemoteDeviceId = '';
  let remoteHostStatus = { kind: 'init', text: '원격 제어 준비 중...' };
  let remoteCodeVisible = false;
  let remoteLastCmdSig = '';
  let remoteLastCmdAt = 0;
  const remoteSeenReqIds = new Set();

  function buildRemoteState() {
    const bInfo = (window.__cbRemoteBoard && window.__cbRemoteBoard.getInfo)
      ? window.__cbRemoteBoard.getInfo()
      : { sceneIdx: state.sceneIdx || 0, sceneCount: (state.scenes || []).length || 1, pageIdx: 0, pageCount: 1 };
    const tCfg = state.widgets && state.widgets['w-timer'];
    return {
      boardName: (remoteHostCfg && remoteHostCfg.name) || '교실 칠판 1',
      className: state.selectedClass || '',
      sceneIdx: bInfo.sceneIdx,
      sceneCount: bInfo.sceneCount,
      pageIdx: bInfo.pageIdx,
      pageCount: bInfo.pageCount,
      timerMode,
      timerSec,
      swSec,
      timerRunning: !!timerRunning,
      timerFull: !!(tCfg && tCfg.visible && tCfg.maximized),
      locked: !!state.isLocked
    };
  }
  function pushRemoteState() {
    if (activeRemoteConn && activeRemoteConn.open) {
      try { activeRemoteConn.send({ type: 'state', state: buildRemoteState() }); } catch (_) {}
    }
  }
  window.__cbRemoteNotify = pushRemoteState;

  function updateRemoteTopbarBadge() {
    const badge = document.getElementById('remote-conn-badge');
    if (badge) badge.style.display = (activeRemoteConn && activeRemoteConn.open) ? 'inline-flex' : 'none';
  }
  function buildRemotePairUrl(cfg) {
    return buildTeacherUnifiedQrUrl('remote', cfg);
  }
  function refreshRemoteSettingsUI() {
    if (!remoteHostCfg) remoteHostCfg = getOrCreateRemoteHostConfig();
    const nameInp = document.getElementById('setting-remote-name');
    if (nameInp) nameInp.value = remoteHostCfg.name || '교실 칠판 1';

    const stBox = document.getElementById('remote-host-status-box');
    if (stBox) {
      const connected = !!(activeRemoteConn && activeRemoteConn.open);
      const clsName = connected ? 'ok' : (remoteHostStatus.kind === 'ready' ? 'wait' : (remoteHostStatus.kind.startsWith('error') ? 'err' : 'wait'));
      const txt = connected
        ? `🟢 교사 폰 연결됨 (${remoteHostCfg.name})`
        : remoteHostStatus.text;
      stBox.className = 'remote-status-card ' + clsName;
      stBox.textContent = txt;
    }

    const hintEl = document.getElementById('remote-unconfig-hint');
    if (hintEl) {
      const missing = [];
      if (!state.apiToken) missing.push('백엔드 API 토큰');
      const isDefaultOnly = Object.keys(state.rosters || {}).every(k => Object.prototype.hasOwnProperty.call(DEFAULT_ROSTERS, k)) &&
        Object.keys(state.rosters || {}).length === Object.keys(DEFAULT_ROSTERS).length;
      if (isDefaultOnly) missing.push('시트 명렬');
      if (!state.teacherPin) missing.push('교사 잠금 PIN');
      if (missing.length) {
        hintEl.innerHTML = `💡 <b>처음 켠 칠판 안내:</b> 폰 원격 제어(화면·판서·타이머)는 <b>토큰·명렬·PIN 설정 전에도 바로 작동</b>합니다.<br>아직 설정되지 않은 항목: <b>${escHtml(missing.join(', '))}</b> (수업 저장·명렬·화면 잠금 사용 시 각 탭에서 설정하세요.)`;
      } else {
        hintEl.innerHTML = '✅ 칠판 기본 설정(토큰·명렬·PIN)이 모두 준비되어 있습니다.';
      }
    }

    const codeEl = document.getElementById('remote-pair-code-text');
    const toggleBtn = document.getElementById('btn-remote-toggle-code');
    const rawCode = `${remoteHostCfg.id}:${remoteHostCfg.key}`;
    if (codeEl) {
      codeEl.dataset.rawCode = rawCode;
      codeEl.textContent = remoteCodeVisible
        ? rawCode
        : `🔒 연결 코드 숨김 (${remoteHostCfg.id.slice(0, 10)}… · 키 32자 숨김 — QR 촬영 또는 [코드 복사] 사용)`;
    }
    if (toggleBtn) toggleBtn.textContent = remoteCodeVisible ? '🙈 숨기기' : '👁️ 코드 보기';

    const qrImg = document.getElementById('remote-pair-qr');
    if (qrImg) {
      renderQrLocal('remote-pair-qr', buildRemotePairUrl(remoteHostCfg), 160);
    }
  }

  function executeRemoteCommand(msg) {
    const reqId = String(msg.reqId || '');
    const cmd = String(msg.cmd || '');
    const sec = Number(msg.sec || 0);

    if (!REMOTE_CMD_WHITELIST.has(cmd)) {
      return { ok: false, cmd, reqId, error: '허용되지 않은 명령입니다.', state: buildRemoteState() };
    }
    if (cmd === 'state_req') {
      return { ok: true, cmd, reqId, message: '상태 동기화됨', state: buildRemoteState() };
    }
    if (state.isLocked) {
      return { ok: false, cmd, reqId, locked: true, error: '칠판이 잠겨 있어 원격 명령을 실행하지 않았습니다.', state: buildRemoteState() };
    }

    const now = Date.now();
    const sig = cmd + ':' + sec;
    const isStreamCmd = (cmd === 'board_stroke_live' || cmd === 'board_stroke_commit');
    if ((reqId && remoteSeenReqIds.has(reqId)) || (!isStreamCmd && sig === remoteLastCmdSig && (now - remoteLastCmdAt) < 500)) {
      return { ok: false, cmd, reqId, duplicate: true, message: '중복 신호 무시됨', state: buildRemoteState() };
    }
    remoteLastCmdSig = sig;
    remoteLastCmdAt = now;
    if (reqId) {
      remoteSeenReqIds.add(reqId);
      if (remoteSeenReqIds.size > 100) {
        const first = remoteSeenReqIds.values().next().value;
        remoteSeenReqIds.delete(first);
      }
    }

    const ensureTimerVisible = () => {
      const cfg = state.widgets['w-timer'];
      if (cfg && !cfg.visible) {
        cfg.visible = true;
        cfg.minimized = false;
        bringToFront('w-timer');
        persistLocal();
        applyWidgets();
      }
    };

    if (cmd === 'scene_prev') {
      const r = window.__cbRemoteBoard ? window.__cbRemoteBoard.scenePrev() : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'scene_next') {
      const r = window.__cbRemoteBoard ? window.__cbRemoteBoard.sceneNextNoCreate() : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'page_prev') {
      const r = window.__cbRemoteBoard ? window.__cbRemoteBoard.pagePrev() : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'page_next') {
      const r = window.__cbRemoteBoard ? window.__cbRemoteBoard.pageNext() : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'timer_toggle') {
      ensureTimerVisible();
      document.getElementById('btn-timer-toggle').click();
      return { ok: true, cmd, reqId, message: timerRunning ? '타이머 시작' : '타이머 일시정지', state: buildRemoteState() };
    }
    if (cmd === 'timer_add') {
      if (sec !== 30 && sec !== 60) {
        return { ok: false, cmd, reqId, error: '허용되지 않은 시간 추가 값입니다.', state: buildRemoteState() };
      }
      ensureTimerVisible();
      const btn = document.querySelector(`[data-add-sec="${sec}"]`);
      if (btn) btn.click();
      else { timerSec = Math.max(0, timerSec + sec); renderTimer(); }
      return { ok: true, cmd, reqId, message: sec === 60 ? '+1분 추가' : '+30초 추가', state: buildRemoteState() };
    }
    if (cmd === 'timer_set') {
      if (![60, 180, 300].includes(sec)) {
        return { ok: false, cmd, reqId, error: '허용되지 않은 빠른 설정 값입니다.', state: buildRemoteState() };
      }
      ensureTimerVisible();
      const btn = document.querySelector(`[data-set-sec="${sec}"]`);
      if (btn) btn.click();
      else { timerMode = 'timer'; timerRunning = false; clearInterval(timerInterval); timerSec = sec; renderTimer(); }
      return { ok: true, cmd, reqId, message: `${Math.round(sec / 60)}분 설정`, state: buildRemoteState() };
    }
    if (cmd === 'timer_full') {
      ensureTimerVisible();
      document.getElementById('btn-timer-full').click();
      return { ok: true, cmd, reqId, message: '타이머 전체화면 전환', state: buildRemoteState() };
    }
    if (cmd === 'timer_reset') {
      ensureTimerVisible();
      document.getElementById('btn-timer-reset').click();
      return { ok: true, cmd, reqId, message: '타이머 초기화', state: buildRemoteState() };
    }

    if (cmd === 'board_stroke_live') {
      const r = (window.__cbRemoteBoard && window.__cbRemoteBoard.liveStroke)
        ? window.__cbRemoteBoard.liveStroke(msg.payload)
        : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'board_stroke_commit') {
      const r = (window.__cbRemoteBoard && window.__cbRemoteBoard.commitStroke)
        ? window.__cbRemoteBoard.commitStroke(msg.payload)
        : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'board_clear') {
      const r = (window.__cbRemoteBoard && window.__cbRemoteBoard.clearBoard)
        ? window.__cbRemoteBoard.clearBoard()
        : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'board_undo') {
      const r = (window.__cbRemoteBoard && window.__cbRemoteBoard.undoBoard)
        ? window.__cbRemoteBoard.undoBoard()
        : { ok: false, message: '판서 준비 전' };
      return { ok: r.ok, cmd, reqId, message: r.message, state: buildRemoteState() };
    }
    if (cmd === 'open_cam') {
      const cCfg = state.widgets['w-cam'];
      if (cCfg) {
        cCfg.visible = true;
        cCfg.minimized = false;
        bringToFront('w-cam');
        persistLocal();
        applyWidgets();
      }
      const peerBtn = document.getElementById('btn-cam-peer');
      if (peerBtn) peerBtn.click();
      const readyId = (peerHost && !peerHost.destroyed && peerHost.id) ? peerHost.id : '';
      showToast('📡 리모컨 요청으로 실물화상기 위젯이 열렸습니다.');
      return { ok: true, cmd, reqId, camPeerId: readyId, message: '칠판 화상기 실행됨', state: buildRemoteState() };
    }
    if (cmd === 'open_voice') {
      const vCfg = state.widgets['w-voice'];
      if (vCfg) {
        vCfg.visible = true;
        vCfg.minimized = false;
        bringToFront('w-voice');
        persistLocal();
        applyWidgets();
      }
      if (typeof syncRemoteVoices === 'function') syncRemoteVoices(false);
      showToast('🎙️ 리모컨 요청으로 음성 위젯이 열렸습니다.');
      return { ok: true, cmd, reqId, message: '칠판 음성 위젯 열림', state: buildRemoteState() };
    }
    if (cmd === 'remote_voice_send') {
      const vCfg = state.widgets['w-voice'];
      if (vCfg) {
        vCfg.visible = true;
        vCfg.minimized = false;
        bringToFront('w-voice');
        persistLocal();
        applyWidgets();
      }
      const p = msg.payload || {};
      const b64 = String(p.audioBase64 || '');
      const mime = String(p.audioMime || 'audio/webm');
      const rawTxt = String(p.text || '').trim();
      const note = {
        scope: 'public',
        ai: 'remote',
        targetName: '교사 리모컨',
        text: rawTxt || (b64 ? '🤖 교사 리모컨 음성 전사 중...' : '(빈 음성)'),
        driveUrl: ''
      };
      state.voiceNotes.push(note);
      persistLocal();
      renderVoiceNotes();
      showToast('🎙️ 리모컨 음성이 칠판에 도착했습니다.');
      if (b64) {
        const player = document.getElementById('voice-audio-player');
        if (player) {
          player.src = 'data:' + mime + ';base64,' + b64;
          player.style.display = 'block';
        }
        if (state.sttApiKey && state.sttProvider !== 'none' && typeof transcribeAudioOnTeacher === 'function') {
          transcribeAudioOnTeacher(b64, mime).then(res => {
            if (res && res.text) {
              note.text = res.text;
              note.ai = res.provider || state.sttProvider || 'gemini';
              note.transcribed = true;
            } else {
              note.text = rawTxt || '[리모컨 음성 녹음됨]';
              note.transcribeErr = (res && res.error) || '';
            }
            persistLocal();
            renderVoiceNotes();
          }).catch(() => {});
        } else {
          note.text = rawTxt || '[리모컨 음성 녹음됨]';
          persistLocal();
          renderVoiceNotes();
        }
      }
      return { ok: true, cmd, reqId, message: '칠판 음성 위젯에 반영됨', state: buildRemoteState() };
    }

    return { ok: false, cmd, reqId, error: '허용되지 않은 명령입니다.', state: buildRemoteState() };
  }

  function disconnectActiveRemote(reasonMsg) {
    if (activeRemoteConn) {
      const oldConn = activeRemoteConn;
      activeRemoteConn = null;
      activeRemoteDeviceId = '';
      try {
        if (oldConn.open && reasonMsg) oldConn.send({ type: 'kicked', message: reasonMsg });
      } catch (_) {}
      setTimeout(() => { try { oldConn.close(); } catch (_) {} }, 120);
    }
    updateRemoteTopbarBadge();
    refreshRemoteSettingsUI();
  }

  let remoteHostLibTimer = null;
  function startRemoteHost(forceRestart) {
    if (isMobileAppMode()) return;
    if (!remoteHostCfg) remoteHostCfg = getOrCreateRemoteHostConfig();
    if (forceRestart && remotePeerHost) {
      disconnectActiveRemote('칠판 원격 연결이 초기화되었습니다.');
      try { remotePeerHost.destroy(); } catch (_) {}
      remotePeerHost = null;
    }
    if (remotePeerHost && !remotePeerHost.destroyed) return;

    if (typeof window.Peer !== 'function') {
      remoteHostStatus = { kind: 'waiting_lib', text: '⏳ PeerJS 연결 라이브러리 불러오는 중...' };
      refreshRemoteSettingsUI();
      clearTimeout(remoteHostLibTimer);
      let tries = 0;
      const waitLib = () => {
        tries++;
        if (typeof window.Peer === 'function') { startRemoteHost(false); return; }
        if (tries >= 35) {
          remoteHostStatus = { kind: 'error_network', text: '⚠️ 네트워크 차단 의심: PeerJS 라이브러리를 불러오지 못했습니다. (학교 방화벽 또는 인터넷 확인)' };
          refreshRemoteSettingsUI();
          return;
        }
        remoteHostLibTimer = setTimeout(waitLib, 300);
      };
      remoteHostLibTimer = setTimeout(waitLib, 300);
      return;
    }

    remoteHostStatus = { kind: 'connecting', text: '⏳ 원격 제어 대기 서버 연결 중...' };
    refreshRemoteSettingsUI();

    try {
      const peer = new window.Peer(remoteHostCfg.id);
      remotePeerHost = peer;

      peer.on('open', () => {
        if (remotePeerHost !== peer) return;
        remoteHostStatus = { kind: 'ready', text: `🟡 대기 중 — 폰에서 제어 화면을 열면 자동 연결됩니다 (${remoteHostCfg.name})` };
        refreshRemoteSettingsUI();
      });

      peer.on('connection', (conn) => {
        if (remotePeerHost !== peer) { try { conn.close(); } catch (_) {} return; }
        let authed = false;
        const authTimer = setTimeout(() => {
          if (!authed) {
            try { conn.send({ type: 'auth_err', reason: 'timeout', message: '인증 시간이 초과되었습니다.' }); } catch (_) {}
            setTimeout(() => { try { conn.close(); } catch (_) {} }, 120);
          }
        }, 6000);

        const rejectAndClose = (reason, message) => {
          clearTimeout(authTimer);
          const sendAndClose = () => {
            try { conn.send({ type: 'auth_err', reason, message }); } catch (_) {}
            setTimeout(() => { try { conn.close(); } catch (_) {} }, 180);
          };
          if (conn.open) sendAndClose();
          else conn.on('open', sendAndClose);
        };

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          if (!authed) {
            if (msg.type !== 'auth') {
              rejectAndClose('invalid_key', '인증이 필요합니다.');
              return;
            }
            if (!safeEqual(String(msg.key || ''), remoteHostCfg.key)) {
              rejectAndClose('invalid_key', '연결 키가 다릅니다. 칠판 설정에서 다시 연결해 주세요.');
              return;
            }
            const incomingDevId = String(msg.deviceId || '').trim();
            if (activeRemoteConn && activeRemoteConn.open && activeRemoteConn !== conn) {
              if (incomingDevId && activeRemoteDeviceId && incomingDevId === activeRemoteDeviceId) {
                const oldConn = activeRemoteConn;
                activeRemoteConn = null;
                try { oldConn.close(); } catch (_) {}
              } else {
                rejectAndClose('already_connected', '이미 다른 교사 폰이 연결되어 있습니다. (동시 1대 제한)');
                return;
              }
            }
            authed = true;
            clearTimeout(authTimer);
            activeRemoteConn = conn;
            activeRemoteDeviceId = incomingDevId;
            updateRemoteTopbarBadge();
            refreshRemoteSettingsUI();
            try { conn.send({ type: 'auth_ok', boardName: remoteHostCfg.name, state: buildRemoteState() }); } catch (_) {}
            showToast('📱 교사 리모컨 연결됨');
            return;
          }
          if (conn !== activeRemoteConn) return;
          if (msg.type === 'cmd') {
            const res = executeRemoteCommand(msg);
            try { conn.send(Object.assign({ type: 'ack' }, res)); } catch (_) {}
          }
        });

        conn.on('close', () => {
          clearTimeout(authTimer);
          if (activeRemoteConn === conn) {
            activeRemoteConn = null;
            activeRemoteDeviceId = '';
            updateRemoteTopbarBadge();
            refreshRemoteSettingsUI();
            showToast('📱 교사 리모컨 연결 해제됨');
          }
        });
        conn.on('error', () => {
          clearTimeout(authTimer);
          if (activeRemoteConn === conn) {
            activeRemoteConn = null;
            activeRemoteDeviceId = '';
            updateRemoteTopbarBadge();
            refreshRemoteSettingsUI();
          }
        });
      });

      peer.on('disconnected', () => {
        if (remotePeerHost !== peer || peer.destroyed) return;
        remoteHostStatus = { kind: 'connecting', text: '⏳ 대기 서버 연결이 잠시 끊겨 재연결 시도 중...' };
        refreshRemoteSettingsUI();
        setTimeout(() => {
          if (remotePeerHost === peer && !peer.destroyed && peer.disconnected) {
            try { peer.reconnect(); } catch (_) {}
          }
        }, 1500);
      });

      peer.on('error', (err) => {
        if (remotePeerHost !== peer) return;
        const et = (err && err.type) || '';
        if (et === 'unavailable-id') {
          remoteHostStatus = { kind: 'error_id_taken', text: '⚠️ 같은 칠판 탭이 이미 열려 있거나 직전 연결이 남아 있습니다. 다른 ClassBoard 탭을 닫고 [대기 다시 시작]을 누르세요.' };
        } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'webrtc'].includes(et)) {
          remoteHostStatus = { kind: 'error_network', text: `⚠️ 네트워크 차단 의심 (${et}): 학교 방화벽에서 PeerJS 연결을 막고 있을 수 있습니다.` };
        } else {
          remoteHostStatus = { kind: 'error_other', text: `⚠️ 원격 대기 오류 (${et || '알 수 없음'})` };
        }
        refreshRemoteSettingsUI();
      });
    } catch (e) {
      remoteHostStatus = { kind: 'error_network', text: '⚠️ 원격 호스트 시작 실패: ' + ((e && e.message) || e) };
      refreshRemoteSettingsUI();
    }
  }

  const btnRemoteKick = document.getElementById('btn-remote-kick');
  if (btnRemoteKick) {
    btnRemoteKick.addEventListener('click', () => {
      disconnectActiveRemote('칠판에서 리모컨 연결을 끊었습니다.');
      showToast('📱 리모컨 연결을 끊었습니다.');
    });
  }
  const btnRemoteSaveName = document.getElementById('btn-remote-save-name');
  if (btnRemoteSaveName) {
    btnRemoteSaveName.addEventListener('click', () => {
      if (!remoteHostCfg) remoteHostCfg = getOrCreateRemoteHostConfig();
      const v = (document.getElementById('setting-remote-name').value || '').trim() || '교실 칠판 1';
      remoteHostCfg.name = v;
      saveRemoteHostConfig(remoteHostCfg);
      refreshRemoteSettingsUI();
      pushRemoteState();
      showToast(`📱 칠판 이름 '${v}' 저장됨`);
    });
  }
  const btnRemoteToggleCode = document.getElementById('btn-remote-toggle-code');
  if (btnRemoteToggleCode) {
    btnRemoteToggleCode.addEventListener('click', () => {
      remoteCodeVisible = !remoteCodeVisible;
      refreshRemoteSettingsUI();
    });
  }
  const btnRemoteCopyCode = document.getElementById('btn-remote-copy-code');
  if (btnRemoteCopyCode) {
    btnRemoteCopyCode.addEventListener('click', () => {
      const codeEl = document.getElementById('remote-pair-code-text');
      const raw = codeEl && codeEl.dataset.rawCode;
      if (raw && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(raw).catch(() => {});
      }
      showToast('📋 연결 코드 복사됨 (교사 폰에만 붙여넣으세요)');
    });
  }
  const btnRemoteRestartHost = document.getElementById('btn-remote-restart-host');
  if (btnRemoteRestartHost) {
    btnRemoteRestartHost.addEventListener('click', () => {
      startRemoteHost(true);
      showToast('🔄 원격 대기 다시 시작');
    });
  }
  const btnRemoteResetPair = document.getElementById('btn-remote-reset-pair');
  if (btnRemoteResetPair) {
    btnRemoteResetPair.addEventListener('click', () => {
      const prevName = (remoteHostCfg && remoteHostCfg.name) || '교실 칠판 1';
      remoteHostCfg = {
        id: 'cbrem_' + generateSecureHex(10).slice(0, 20),
        key: generateSecureHex(16),
        name: prevName
      };
      saveRemoteHostConfig(remoteHostCfg);
      remoteCodeVisible = false;
      startRemoteHost(true);
      refreshRemoteSettingsUI();
      refreshQr();
      showToast('🔐 연결 초기화 완료 — 이전 폰 권한이 끊어졌습니다.');
    });
  }


  // === [4묶음] 자동 저장 배지 클릭 재시도 · 지난차시 자동 목록 조회 · 교사 코드 연결 ===
  const autoSaveBadgeEl = document.getElementById('autosave-badge');
  if (autoSaveBadgeEl) {
    autoSaveBadgeEl.addEventListener('click', () => {
      runServerAutoSave(true);
    });
  }

  async function saveTeacherProfileWithCode(codeVal, linkPin) {
    const code = String(codeVal || '').trim();
    if (code.length < 4) {
      throw new Error('교사 코드는 4자 이상 입력해 주세요.');
    }
    if (linkPin) {
      state.teacherPin = code;
      const pinIn = document.getElementById('setting-pin-input');
      if (pinIn) pinIn.value = code;
    }
    const profile = {
      rosters: state.rosters,
      schedule: state.schedule,
      commPresets: state.commPresets,
      feedbackPresets: state.feedbackPresets,
      customNoticeTemplates: state.customNoticeTemplates,
      savedLayouts: state.savedLayouts,
      savedPollQuestions: state.savedPollQuestions,
      savedQrUrls: state.savedQrUrls,
      sttProvider: state.sttProvider || 'gemini',
      sttApiKey: state.sttApiKey || '',
      pinLinked: !!linkPin
    };
    const r = await apiPost('save_teacher_profile', {
      teacherCode: code,
      pinLinked: !!linkPin,
      profile
    });
    persistLocal();
    return r;
  }

  async function loadTeacherProfileWithCode(codeVal, linkPin) {
    const code = String(codeVal || '').trim();
    if (code.length < 4) {
      throw new Error('교사 코드는 4자 이상 입력해 주세요.');
    }
    if (!hasGasServer() && !state.gasUrl) {
      throw new Error('Apps Script 웹앱 주소가 없습니다.');
    }
    // 새 컴퓨터에는 apiToken이 없으므로, 교사 코드를 POST 본문으로 보내 서버에서 검증 후 설정·명렬과 숨김 토큰을 내려받는다.
    let res = null;
    if (hasGasServer()) {
      res = await new Promise((resolve, reject) => {
        google.script.run
          .withSuccessHandler(d => (d && d.ok === false) ? reject(new Error(d.error || '인증 실패')) : resolve(d))
          .withFailureHandler(e => reject(new Error((e && e.message) || '서버 오류')))
          .apiBridgePost({ action: 'load_teacher_profile', teacherCode: code });
      });
    } else {
      const r = await fetch(state.gasUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'load_teacher_profile', teacherCode: code })
      });
      const txt = await r.text();
      if (!r.ok) throw new Error('HTTP ' + r.status + ' 오류');
      res = parseGasJsonText(txt, r.status);
    }
    if (!res || !res.ok) throw new Error((res && res.error) || '교사 코드가 일치하지 않습니다.');
    if (res.token) {
      state.apiToken = String(res.token).trim();
      localStorage.setItem('cb_v4_api_token', state.apiToken);
      const tokEl = document.getElementById('setting-api-token');
      if (tokEl) tokEl.value = state.apiToken;
    }
    const prof = res.profile || {};
    if (prof.rosters && typeof prof.rosters === 'object' && Object.keys(prof.rosters).length) {
      state.rosters = prof.rosters;
      if (!state.rosters[state.selectedClass]) state.selectedClass = Object.keys(state.rosters)[0];
      rebuildClassSelect();
    }
    if (Array.isArray(prof.schedule) && prof.schedule.length) state.schedule = prof.schedule;
    if (Array.isArray(prof.commPresets) && prof.commPresets.length) state.commPresets = prof.commPresets;
    if (Array.isArray(prof.feedbackPresets) && prof.feedbackPresets.length) state.feedbackPresets = prof.feedbackPresets;
    if (Array.isArray(prof.customNoticeTemplates)) state.customNoticeTemplates = prof.customNoticeTemplates;
    if (Array.isArray(prof.savedLayouts)) state.savedLayouts = prof.savedLayouts;
    if (Array.isArray(prof.savedPollQuestions)) state.savedPollQuestions = prof.savedPollQuestions;
    if (Array.isArray(prof.savedQrUrls)) state.savedQrUrls = prof.savedQrUrls;
    if (typeof prof.sttApiKey === 'string' && prof.sttApiKey.trim()) {
      state.sttApiKey = prof.sttApiKey.trim();
      state.sttProvider = ['gemini', 'groq', 'none'].includes(prof.sttProvider) ? prof.sttProvider : 'gemini';
      localStorage.setItem('cb_v4_stt_key', state.sttApiKey);
      localStorage.setItem('cb_v4_stt_provider', state.sttProvider);
      const sttKeyEl = document.getElementById('setting-stt-key');
      if (sttKeyEl) { sttKeyEl.value = state.sttApiKey; sttKeyEl.type = 'password'; }
      const sttProvEl = document.getElementById('setting-stt-provider');
      if (sttProvEl) sttProvEl.value = state.sttProvider;
    }
    if (linkPin || prof.pinLinked) {
      state.teacherPin = code;
      const pinIn = document.getElementById('setting-pin-input');
      if (pinIn) pinIn.value = code;
    }
    persistLocal();
    renderRoster(); renderAttendance(); renderComm(); renderPickerExcludePanel();
    refreshVoiceStudentSelect(); refreshQr();
    if (typeof refreshRemoteSettingsUI === 'function') refreshRemoteSettingsUI();
    return res;
  }

  // 전사 키가 교사 코드 프로필에 없던 시절 저장된 경우, 키가 있는 교사 기기에서 한 번만 자동 재저장
  (function autoSyncSttKeyToProfile(){
    try{
      const stuRoot=document.getElementById('student-mode-root');
      if(stuRoot && stuRoot.classList.contains('open')) return;
      if(!state.sttApiKey || !state.teacherPin || String(state.teacherPin).length<4) return;
      if(!state.apiToken || !state.gasUrl) return;
      let h=0; const k=String(state.sttApiKey);
      for(let i=0;i<k.length;i++) h=((h<<5)-h+k.charCodeAt(i))|0;
      const marker=(state.sttProvider||'gemini')+':'+k.length+':'+h;
      if(localStorage.getItem('cb_v4_stt_profile_synced')===marker) return;
      setTimeout(()=>{
        saveTeacherProfileWithCode(state.teacherPin,true)
          .then(()=>localStorage.setItem('cb_v4_stt_profile_synced',marker))
          .catch(()=>{});
      },2500);
    }catch(_){}
  })();

  const btnOpenTcode = document.getElementById('btn-teacher-code-open');
  if (btnOpenTcode) {
    btnOpenTcode.addEventListener('click', () => {
      const inp = document.getElementById('tcode-quick-input');
      const msg = document.getElementById('tcode-quick-msg');
      if (inp) inp.value = '';
      if (msg) msg.textContent = '';
      const modal = document.getElementById('modal-teacher-code');
      if (modal) modal.classList.add('open');
      if (inp) inp.focus();
    });
  }
  const btnQuickTcodeLoad = document.getElementById('btn-tcode-quick-load');
  if (btnQuickTcodeLoad) {
    btnQuickTcodeLoad.addEventListener('click', async () => {
      const inp = document.getElementById('tcode-quick-input');
      const chk = document.getElementById('tcode-quick-link-pin');
      const msg = document.getElementById('tcode-quick-msg');
      if (msg) { msg.style.color = '#0369a1'; msg.textContent = '⏳ 서버에서 설정·명렬 불러오는 중...'; }
      try {
        await loadTeacherProfileWithCode(inp ? inp.value : '', !!(chk && chk.checked));
        if (inp) inp.value = '';
        const modal = document.getElementById('modal-teacher-code');
        if (modal) modal.classList.remove('open');
        showToast('🔑 교사 코드 연결 완료! 설정·명렬이 반영되었습니다.');
      } catch (e) {
        if (msg) { msg.style.color = '#dc2626'; msg.textContent = '⚠️ ' + ((e && e.message) || e); }
      }
    });
  }
  const btnTcodeSaveSrv = document.getElementById('btn-tcode-save-server');
  if (btnTcodeSaveSrv) {
    btnTcodeSaveSrv.addEventListener('click', async () => {
      const inp = document.getElementById('setting-teacher-code');
      const chk = document.getElementById('chk-tcode-same-pin');
      const msg = document.getElementById('tcode-settings-msg');
      const code = (inp && inp.value.trim()) || ((chk && chk.checked) ? (document.getElementById('setting-pin-input').value.trim() || state.teacherPin) : '');
      if (msg) { msg.style.color = '#0369a1'; msg.textContent = '⏳ 서버에 저장 중...'; }
      try {
        await saveTeacherProfileWithCode(code, !!(chk && chk.checked));
        if (inp) inp.value = '';
        if (msg) { msg.style.color = '#16a34a'; msg.textContent = '✅ 교사 코드로 설정·명렬이 서버에 저장되었습니다.'; }
        showToast('☁️ 교사 코드 설정·명렬 저장 완료');
      } catch (e) {
        if (msg) { msg.style.color = '#dc2626'; msg.textContent = '⚠️ ' + ((e && e.message) || e); }
      }
    });
  }
  const btnTcodeLoadSrv = document.getElementById('btn-tcode-load-server');
  if (btnTcodeLoadSrv) {
    btnTcodeLoadSrv.addEventListener('click', async () => {
      const inp = document.getElementById('setting-teacher-code');
      const chk = document.getElementById('chk-tcode-same-pin');
      const msg = document.getElementById('tcode-settings-msg');
      if (msg) { msg.style.color = '#0369a1'; msg.textContent = '⏳ 서버에서 불러오는 중...'; }
      try {
        await loadTeacherProfileWithCode(inp ? inp.value : '', !!(chk && chk.checked));
        if (inp) inp.value = '';
        const rosEl = document.getElementById('setting-rosters-text');
        if (rosEl) rosEl.value = Object.entries(state.rosters).map(([k, arr]) => `${k}: ${arr.join(', ')}`).join('\n');
        if (msg) { msg.style.color = '#16a34a'; msg.textContent = '✅ 설정·명렬을 불러왔습니다.'; }
        showToast('🔑 교사 코드로 설정·명렬 불러오기 완료');
      } catch (e) {
        if (msg) { msg.style.color = '#dc2626'; msg.textContent = '⚠️ ' + ((e && e.message) || e); }
      }
    });
  }


  // === [5묶음] 교사 쪽: 학생 개설 상태 동기화 · 활동지 배포 · 학생 소통/질문 자동 수합 ===
  let lastStudentGateSig = '';
  let sharedWorksheetMeta = null;
  let teacherCodeMismatchNotified = false;

  function notifyTeacherCodeMismatchOnce(err) {
    const msg = String((err && err.message) || err || '');
    if (/교사\s*코드/.test(msg) && !teacherCodeMismatchNotified) {
      teacherCodeMismatchNotified = true;
      showToast('교사 코드와 PIN이 달라 학생 화면을 열지 못함 — 설정에서 다시 저장');
    }
  }

  function syncStudentGateToServer(force) {
    const stuRoot = document.getElementById('student-mode-root');
    if (stuRoot && stuRoot.classList.contains('open')) return;
    if (!hasGasServer() && (!state.gasUrl || !state.apiToken)) return;
    const w = state.widgets || {};
    const gate = {
      submit: !!(w['w-submit'] && w['w-submit'].visible && !w['w-submit'].minimized),
      poll: !!(w['w-poll'] && w['w-poll'].visible && !w['w-poll'].minimized && state.remotePollId),
      pollId: (w['w-poll'] && w['w-poll'].visible && state.remotePollId) ? state.remotePollId : '',
      voice: !!(w['w-voice'] && w['w-voice'].visible && !w['w-voice'].minimized),
      comm: !!(w['w-comm'] && w['w-comm'].visible && !w['w-comm'].minimized),
      worksheet: sharedWorksheetMeta || null
    };
    const sig = state.selectedClass + '|' + JSON.stringify(gate);
    if (!force && sig === lastStudentGateSig) return;
    apiPost('student_gate_set', { className: state.selectedClass, gate, teacherCode: state.teacherPin || '' }).then(r => {
      if (r && r.ok === false) {
        notifyTeacherCodeMismatchOnce(r.error);
        return;
      }
      lastStudentGateSig = sig;
      teacherCodeMismatchNotified = false;
    }).catch(err => {
      notifyTeacherCodeMismatchOnce(err);
    });
  }
  window.__cbSyncStudentGate = syncStudentGateToServer;

  const btnSheetPublishStu = document.getElementById('sheetPublishStu');
  if (btnSheetPublishStu) {
    btnSheetPublishStu.addEventListener('click', () => {
      const sc = state.scenes && state.scenes[state.sceneIdx];
      const pg = sc && Array.isArray(sc.pages) ? sc.pages[sc.pageIdx || 0] : sc;
      const sh = pg && pg.sheet;
      if (!sh) { showToast('먼저 판서에 활동지(이미지 또는 PDF)를 열어 주세요.'); return; }
      let dataUrl = '';
      let fileName = `${state.selectedClass}_활동지`;
      if (sh.kind === 'img' && sh.dataUrl) {
        dataUrl = sh.dataUrl;
        fileName += '.png';
      } else if (sh.kind === 'pdf' && sh.pdfData) {
        let bin = '';
        const bytes = sh.pdfData;
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        dataUrl = 'data:application/pdf;base64,' + btoa(bin);
        fileName += '.pdf';
      } else {
        showToast('배포할 활동지 데이터를 찾지 못했습니다.');
        return;
      }
      showToast('📤 학생 화면에 활동지를 배포하는 중...');
      apiPost('worksheet_publish', {
        className: state.selectedClass,
        fileName,
        dataUrl,
        teacherCode: state.teacherPin || ''
      }).then(r => {
        sharedWorksheetMeta = {
          fileId: (r && r.fileId) || '',
          fileName: (r && r.fileName) || fileName,
          downloadUrl: (r && r.downloadUrl) || '',
          updatedAt: (r && r.updatedAt) || formatNowKstHm()
        };
        syncStudentGateToServer(true);
        showToast('✅ 활동지가 학생 모바일에 배포되었습니다! (다운로드 가능)');
      }).catch(e => showToast('활동지 배포 실패: ' + e.message));
    });
  }

  let stuCommSyncBusy = false;
  function syncStudentCommAndQuestions() {
    if (stuCommSyncBusy) return;
    const stuRoot = document.getElementById('student-mode-root');
    if (stuRoot && stuRoot.classList.contains('open')) return;
    if (!hasGasServer() && (!state.gasUrl || !state.apiToken)) return;
    stuCommSyncBusy = true;
    const reqClass = state.selectedClass;
    apiPost('student_comm_list', { className: reqClass, teacherCode: state.teacherPin || '' }).then(r => {
      if (state.selectedClass !== reqClass) return;
      if (r && r.ok === false) {
        notifyTeacherCodeMismatchOnce(r.error);
        return;
      }
      const items = (r && r.items) || [];
      let added = 0;
      items.forEach(it => {
        const sid = 'sc_' + String(it.id || '');
        if (state.commMessages.some(m => m && typeof m === 'object' && m.id === sid)) return;
        const isQ = it.kind === 'question';
        const txt = isQ
          ? `🙋 [질문 · ${it.fromName || '익명'}] ${it.text || ''}`
          : (it.anonymous
            ? `💖 익명 → ${it.toName || '전체'}: "${it.text || ''}"`
            : `💖 ${it.fromName || '친구'} → ${it.toName || '전체'}: "${it.text || ''}"`);
        state.commMessages.push({
          id: sid,
          kind: it.kind || 'comm',
          text: txt,
          rawMsg: it.text || '',
          anonymous: !!it.anonymous,
          time: it.time || new Date().toISOString()
        });
        added++;
      });
      teacherCodeMismatchNotified = false;
      if (added > 0) {
        persistLocal();
        renderComm();
        showToast(`💬 학생 소통·질문 ${added}건 도착!`);
      }
    }).catch(err => {
      notifyTeacherCodeMismatchOnce(err);
    }).finally(() => { stuCommSyncBusy = false; });
  }
  setTimeout(() => { syncStudentGateToServer(true); syncStudentCommAndQuestions(); }, 3000);
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      syncStudentGateToServer(false);
      syncStudentCommAndQuestions();
    }
  }, 10000);

  bindWidgetInteractions();
  initBoardCanvas();
  bindVoice();
  bindCamera();
  renderRoster();
  renderAttendance();
  renderPoll();
  renderVoiceNotes();
  renderComm();
  renderTimer();
  refreshQr();
  applyWidgets();
  applyPinLock();
  startRemoteHost(false);

;
(function(){
  var body=document.querySelector('#w-poll .widget-body');
  var drawer=document.querySelector('#w-poll .w-drawer');
  if(!body||!drawer) return;
  function el(id){return document.getElementById(id);}
  var top=document.createElement('div');
  top.style.cssText='display:flex;flex-direction:column;gap:5px;padding:7px 10px 2px;';
  var qrow=document.createElement('div'); qrow.style.cssText='display:flex;gap:5px;';
  var q=el('poll-q-input'); q.style.flex='1'; q.style.width='auto';
  qrow.appendChild(q);
  var gear=document.createElement('button'); gear.className='tool-btn'; gear.textContent='⚙️ 설정';
  qrow.appendChild(gear); top.appendChild(qrow);
  var tpl=document.createElement('div'); tpl.style.cssText='display:flex;gap:5px;flex-wrap:wrap;';
  drawer.querySelectorAll('[data-poll-tpl]').forEach(function(b){tpl.appendChild(b);});
  var opts=el('poll-opts-input'); opts.style.flex='1'; opts.style.minWidth='130px'; tpl.appendChild(opts);
  top.appendChild(tpl);
  var set=document.createElement('div');
  set.style.cssText='display:none;flex-wrap:wrap;gap:5px;align-items:center;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:9px;padding:6px;';
  ['btn-poll-save-q','poll-saved-q-select','btn-poll-del-q'].forEach(function(id){set.appendChild(el(id));});
  drawer.querySelectorAll('.poll-opt-group').forEach(function(g){set.appendChild(g);});
  top.appendChild(set);
  gear.addEventListener('click',function(){set.style.display=set.style.display==='none'?'flex':'none';});
  body.insertBefore(top, body.firstChild);
  var bottom=document.createElement('div');
  bottom.style.cssText='display:flex;gap:5px;padding:6px 10px;position:sticky;bottom:0;background:#e8edf3;';
  ['btn-poll-remote-create','btn-poll-remote-fetch','btn-poll-touch-undo','btn-poll-reveal','btn-poll-reset'].forEach(function(id){var e=el(id); if(e){e.style.flex='1';e.style.height='34px';e.style.whiteSpace='nowrap';bottom.appendChild(e);}});
  body.appendChild(bottom);
})();

