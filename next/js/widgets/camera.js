  // === 11. 실물화상기 (실시간 크게 + 줌 + 방향 고정 + 글씨 진하게/회전/이름 가리기/2장 비교) ===
  let camStream = null, lastSnapDataUrl = '', peerHost = null;
  let camZoom = 1, camOrientDeg = 0; // 기본 가로(0°) 고정
  let snapBaseImg = null, snapSharp = false, snapRot = 0, snapMaskMode = false, snapMasks = [];
  let compareSnaps = [];

  function applyCamVideoTransform() {
    const vid = document.getElementById('cam-video');
    if (!vid) return;
    vid.style.transform = `scale(${camZoom}) rotate(${camOrientDeg}deg)`;
    const lbls = { 0: '가로 고정', 90: '세로(90°)', 180: '가로(180°)', 270: '세로(270°)' };
    const ob = document.getElementById('btn-cam-orient');
    if (ob) ob.textContent = lbls[camOrientDeg] || '가로 고정';
    const zv = document.getElementById('cam-zoom-val');
    if (zv) zv.textContent = camZoom.toFixed(1) + 'x';
  }

  function renderProcessedSnap() {
    if (!snapBaseImg) return;
    const rad = (snapRot % 360) * Math.PI / 180;
    const swap = (snapRot % 180) !== 0;
    const w = swap ? snapBaseImg.height : snapBaseImg.width;
    const h = swap ? snapBaseImg.width : snapBaseImg.height;
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const ctx = off.getContext('2d');
    ctx.save();
    if (snapSharp) ctx.filter = 'contrast(1.75) brightness(1.06) grayscale(0.25)';
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rad);
    ctx.drawImage(snapBaseImg, -snapBaseImg.width / 2, -snapBaseImg.height / 2);
    ctx.restore();
    // 이름 가리기 박스 합성
    ctx.fillStyle = '#0f172a';
    snapMasks.forEach(m => {
      ctx.fillRect(m.x * w, m.y * h, m.w * w, m.h * h);
    });
    lastSnapDataUrl = off.toDataURL('image/jpeg', 0.88);

    const preview = document.getElementById('cam-snap-preview');
    preview.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'cam-snap-wrap';
    const cv = document.createElement('canvas');
    cv.className = 'cam-snap-canvas';
    cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(off, 0, 0);
    wrap.appendChild(cv);
    preview.appendChild(wrap);

    // 이름 가리기 드래그
    cv.addEventListener('pointerdown', (e) => {
      if (!snapMaskMode) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      const sx = (e.clientX - r.left) / r.width;
      const sy = (e.clientY - r.top) / r.height;
      let curMask = { x: sx, y: sy, w: 0, h: 0 };
      cv.setPointerCapture(e.pointerId);
      const onM = (ev) => {
        const cx = (ev.clientX - r.left) / r.width;
        const cy = (ev.clientY - r.top) / r.height;
        curMask = {
          x: Math.min(sx, cx), y: Math.min(sy, cy),
          w: Math.abs(cx - sx), h: Math.abs(cy - sy)
        };
        const g = cv.getContext('2d');
        g.drawImage(off, 0, 0);
        g.fillStyle = 'rgba(15,23,42,0.85)';
        g.fillRect(curMask.x * w, curMask.y * h, curMask.w * w, curMask.h * h);
      };
      const onU = () => {
        cv.removeEventListener('pointermove', onM);
        cv.removeEventListener('pointerup', onU);
        if (curMask.w > 0.01 && curMask.h > 0.01) {
          snapMasks.push(curMask);
          renderProcessedSnap();
        }
      };
      cv.addEventListener('pointermove', onM);
      cv.addEventListener('pointerup', onU);
    });

    // 비교 슬롯 최신화
    if (compareSnaps.length === 0) compareSnaps.push(lastSnapDataUrl);
    else compareSnaps[compareSnaps.length - 1] = lastSnapDataUrl;
    renderCompareBox();
  }

  function renderCompareBox() {
    const box = document.getElementById('cam-compare-box');
    if (!box || box.style.display === 'none') return;
    if (compareSnaps.length < 2) {
      box.innerHTML = '<div class="info-card">2장 비교를 위해 사진을 한 장 더 찍어 주세요. (현재 ' + compareSnaps.length + '/2장)</div>';
      return;
    }
    const a = compareSnaps[compareSnaps.length - 2];
    const b = compareSnaps[compareSnaps.length - 1];
    box.innerHTML = `<div class="cam-compare-grid"><div><div style="font-size:11px;font-weight:800;margin-bottom:2px;">사진 A</div><img src="${a}" /></div><div><div style="font-size:11px;font-weight:800;margin-bottom:2px;">사진 B</div><img src="${b}" /></div></div>`;
  }

  function loadSnapIntoEditor(dataUrl) {
    const im = new Image();
    im.onload = () => {
      snapBaseImg = im;
      snapSharp = false;
      snapRot = 0;
      snapMasks = [];
      snapMaskMode = false;
      document.getElementById('btn-cam-sharp').classList.remove('active');
      document.getElementById('btn-cam-mask-mode').classList.remove('active');
      document.getElementById('cam-snap-tools').style.display = '';
      document.getElementById('w-cam').classList.add('has-snap');
      setWidgetPan(document.getElementById('w-cam'), 'fix');
      compareSnaps.push(dataUrl);
      if (compareSnaps.length > 2) compareSnaps = compareSnaps.slice(-2);
      renderProcessedSnap();
    };
    im.src = dataUrl;
  }

  function bindCamera() {
    document.getElementById('btn-cam-start').addEventListener('click', async () => {
      state.camSource = 'pc'; persistLocal();
      try {
        camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        document.getElementById('cam-video').srcObject = camStream;
        document.getElementById('w-cam').classList.add('cam-on');
        applyCamVideoTransform();
        showToast('카메라 연결됨 (가로 고정)');
      } catch (_) {
        showToast('카메라 권한을 확인해 주세요.');
      }
    });
    document.getElementById('btn-cam-orient').addEventListener('click', () => {
      camOrientDeg = (camOrientDeg + 90) % 360;
      applyCamVideoTransform();
    });
    document.getElementById('cam-zoom-range').addEventListener('input', (e) => {
      camZoom = Number(e.target.value) / 100;
      applyCamVideoTransform();
    });
    let camPeerUrl = '', camActiveCall = null, camBlackTimer = null, camBlackPoll = null, camFillCover = false;
    function syncCamFitUI() {
      const wCam = document.getElementById('w-cam');
      const dBtn = document.getElementById('btn-cam-fit-drawer');
      const fBtn = document.getElementById('btn-cam-fit-float');
      if (wCam) wCam.classList.toggle('cam-fill-cover', !!camFillCover);
      if (dBtn) {
        dBtn.textContent = camFillCover ? '꽉 채우기' : '비율 유지';
        dBtn.classList.toggle('active', !!camFillCover);
      }
      if (fBtn) fBtn.textContent = camFillCover ? '비율 유지' : '넓히기';
    }
    const toggleCamFit = () => { camFillCover = !camFillCover; syncCamFitUI(); };
    const camFitD = document.getElementById('btn-cam-fit-drawer');
    const camFitF = document.getElementById('btn-cam-fit-float');
    if (camFitD) camFitD.addEventListener('click', toggleCamFit);
    if (camFitF) camFitF.addEventListener('click', toggleCamFit);
    syncCamFitUI();
    function checkVideoFrameRendered(videoEl) {
      if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return false;
      try {
        const cv = document.createElement('canvas');
        cv.width = 16; cv.height = 16;
        const g = cv.getContext('2d');
        g.drawImage(videoEl, 0, 0, 16, 16);
        const data = g.getImageData(0, 0, 16, 16).data;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] > 10 || data[i + 1] > 10 || data[i + 2] > 10) return true;
        }
        return false;
      } catch (_) {
        return videoEl.videoWidth > 0 && videoEl.videoHeight > 0;
      }
    }
    function setCamConnectedUI(connected) {
      const wCam = document.getElementById('w-cam');
      const panel = document.getElementById('cam-peer-panel');
      const qrEl = document.getElementById('cam-peer-qr');
      const hintEl = document.getElementById('cam-black-hint');
      if (wCam) wCam.classList.toggle('cam-connected', !!connected);
      if (connected) {
        if (hintEl) hintEl.classList.remove('show');
        if (panel) panel.style.display = 'none';
        if (qrEl) qrEl.removeAttribute('src');
        if (state.widgets['w-cam']) {
          applyWidgetGeom('w-cam');
        }
      } else {
        if (panel) panel.style.display = 'block';
        if (camPeerUrl && qrEl) renderQrLocal('cam-peer-qr', camPeerUrl, 120);
      }
    }
    function camTellPhone(id) { if (activeRemoteConn && activeRemoteConn.open && !camActiveCall) { try { activeRemoteConn.send({ type: 'cam_ready', camPeerId: id }); } catch (_) {} } }
    // 폰이 리모컨으로 이어져 있으면 화상기 창을 여는 것만으로 폰이 비추기 시작한다. 닫으면 폰은 리모컨으로 돌아간다.
    // 교탁 PC의 카메라를 쓰는 분은 마지막에 고른 쪽을 따른다.
    let camWasShown = false;
    window.__cbCamShown = (joined) => {
      const c = state.widgets['w-cam'], shown = !!(c && c.visible && !c.minimized), was = camWasShown; camWasShown = shown;
      if (!(activeRemoteConn && activeRemoteConn.open)) return;
      if (shown && (!was || joined) && state.camSource !== 'pc' && !camStream) document.getElementById('btn-cam-peer').click();
      if (!shown && was) { try { activeRemoteConn.send({ type: 'cam_close' }); } catch (_) {} }
    };
    document.getElementById('btn-cam-peer').addEventListener('click', (e) => {
      if (e.isTrusted) { state.camSource = 'phone'; persistLocal(); }
      const panel = document.getElementById('cam-peer-panel');
      const statusEl = document.getElementById('cam-peer-status');
      const hintEl = document.getElementById('cam-black-hint');
      panel.style.display = 'block';
      if (hintEl) hintEl.classList.remove('show');
      if (typeof window.Peer !== 'function') {
        statusEl.textContent = 'PeerJS 라이브러리가 아직 로드되지 않았습니다.';
        return;
      }
      if (peerHost && !peerHost.destroyed && !camPeerUrl) return; // 준비하는 중
      if (peerHost && !peerHost.destroyed && camPeerUrl) {
        camTellPhone(peerHost.id);
        if (peerHost.disconnected) { try { peerHost.reconnect(); } catch (_) {} }
        statusEl.textContent = '무선 대기 중 — 같은 QR로 다시 연결할 수 있습니다.';
        renderQrLocal('cam-peer-qr', camPeerUrl, 120);
        return;
      }
      if (peerHost) { try { peerHost.destroy(); } catch (_) {} }
      camPeerUrl = '';
      const roomId = 'cbcam_' + Math.random().toString(36).slice(2, 8);
      statusEl.textContent = '무선 연결 준비 중...';
      peerHost = new window.Peer(roomId);
      peerHost.on('open', (id) => {
        camPeerUrl = studentQrUrl('cam', { peer: id });
        statusEl.textContent = '무선 대기 중 — 휴대폰으로 아래 QR을 찍어 연결하세요.';
        renderQrLocal('cam-peer-qr', camPeerUrl, 120);
        camTellPhone(id);
      });
      peerHost.on('disconnected', () => {
        if (peerHost && !peerHost.destroyed) { try { peerHost.reconnect(); } catch (_) {} }
      });
      peerHost.on('call', (call) => {
        if (camActiveCall && camActiveCall !== call) { try { camActiveCall.close(); } catch (_) {} }
        camActiveCall = call;
        call.answer();
        const handleDisconnect = () => {
          if (camActiveCall !== call) return;
          clearTimeout(camBlackTimer);
          clearInterval(camBlackPoll); camBlackPoll = null;
          camActiveCall = null;
          const v = document.getElementById('cam-video');
          if (v) v.srcObject = null;
          if (hintEl) hintEl.classList.remove('show');
          setCamConnectedUI(false);
          statusEl.textContent = '연결이 끊겼습니다. 같은 QR로 다시 연결 대기 중...';
        };
        call.on('close', handleDisconnect);
        call.on('error', handleDisconnect);
        if (call.peerConnection) {
          call.peerConnection.addEventListener('iceconnectionstatechange', () => {
            const st = call.peerConnection.iceConnectionState;
            if (st === 'disconnected' || st === 'failed' || st === 'closed') handleDisconnect();
          });
        }
        call.on('stream', (remoteStream) => {
          const vid = document.getElementById('cam-video');
          vid.srcObject = remoteStream;
          try { vid.play().catch(() => {}); } catch (_) {}
          applyCamVideoTransform();
          statusEl.textContent = '영상 수신 확인 중...';
          remoteStream.getVideoTracks().forEach(t => t.addEventListener('ended', handleDisconnect));
          clearTimeout(camBlackTimer);
          clearInterval(camBlackPoll); camBlackPoll = null;
          let confirmed = false;
          const verifyRendered = () => {
            if (confirmed || camActiveCall !== call) return;
            if (checkVideoFrameRendered(vid)) {
              confirmed = true;
              clearTimeout(camBlackTimer);
              clearInterval(camBlackPoll); camBlackPoll = null;
              if (hintEl) hintEl.classList.remove('show');
              statusEl.textContent = '무선 실물화상기 송출 중!';
if (state.widgets['w-cam'] && (!state.widgets['w-cam'].visible || state.widgets['w-cam'].minimized)) { state.widgets['w-cam'].visible = true; state.widgets['w-cam'].minimized = false; bringToFront('w-cam'); applyWidgets(); }
                            setCamConnectedUI(true);
              showToast('무선 실물화상기 송출 중');
            }
          };
          vid.addEventListener('loadeddata', verifyRendered, { once: true });
          vid.addEventListener('playing', verifyRendered, { once: true });
          setTimeout(verifyRendered, 600);
          camBlackTimer = setTimeout(() => {
            if (!confirmed && camActiveCall === call) {
              if (checkVideoFrameRendered(vid)) {
                verifyRendered();
              } else {
                if (hintEl) hintEl.classList.add('show');
                statusEl.textContent = '검은 화면입니다. 카메라가 다른 탭에서 사용 중일 수 있어요.';
                camBlackPoll = setInterval(() => {
                  if (confirmed || camActiveCall !== call) { clearInterval(camBlackPoll); camBlackPoll = null; return; }
                  if (checkVideoFrameRendered(vid)) verifyRendered();
                }, 1000);
              }
            }
          }, 2600);
        });
      });
      peerHost.on('error', (err) => {
        statusEl.textContent = '무선 연결 오류: ' + (err && err.type ? err.type : err);
      });
    });
    document.getElementById('btn-cam-snap').addEventListener('click', () => {
      const vid = document.getElementById('cam-video');
      if (!vid.videoWidth) { showToast('먼저 카메라 또는 무선 화상기를 켜 주세요.'); return; }
      const cv = document.createElement('canvas');
      const swap = (camOrientDeg % 180) !== 0;
      cv.width = swap ? vid.videoHeight : vid.videoWidth;
      cv.height = swap ? vid.videoWidth : vid.videoHeight;
      const g = cv.getContext('2d');
      g.translate(cv.width / 2, cv.height / 2);
      g.rotate((camOrientDeg % 360) * Math.PI / 180);
      g.drawImage(vid, -vid.videoWidth / 2, -vid.videoHeight / 2);
      loadSnapIntoEditor(cv.toDataURL('image/jpeg', 0.88));
      showToast('사진 촬영 완료 (글씨 진하게·회전·이름 가리기 가능)');
    });
    document.getElementById('btn-cam-sharp').addEventListener('click', (e) => {
      snapSharp = !snapSharp;
      e.currentTarget.classList.toggle('active', snapSharp);
      renderProcessedSnap();
    });
    document.getElementById('btn-cam-rot').addEventListener('click', () => {
      snapRot = (snapRot + 90) % 360;
      renderProcessedSnap();
    });
    document.getElementById('btn-cam-mask-mode').addEventListener('click', (e) => {
      snapMaskMode = !snapMaskMode;
      e.currentTarget.classList.toggle('active', snapMaskMode);
      showToast(snapMaskMode ? '사진 위 이름 부분을 드래그해 가리세요' : '이름 가리기 모드 종료');
    });
    document.getElementById('btn-cam-mask-clear').addEventListener('click', () => {
      snapMasks = [];
      renderProcessedSnap();
    });
    document.getElementById('btn-cam-compare').addEventListener('click', (e) => {
      const box = document.getElementById('cam-compare-box');
      const next = box.style.display === 'none';
      box.style.display = next ? 'block' : 'none';
      e.currentTarget.classList.toggle('active', next);
      renderCompareBox();
    });
    document.getElementById('btn-cam-to-board').addEventListener('click', () => {
      if (!lastSnapDataUrl) { showToast('먼저 사진을 찍어 주세요.'); return; }
      window.__cbSetBoardImage(lastSnapDataUrl);
    });
    document.getElementById('btn-cam-snap-save').addEventListener('click', () => {
      if (!lastSnapDataUrl) { showToast('먼저 사진을 찍어 주세요.'); return; }
      showToast('스냅샷 서버 저장 중...');
      apiPost('snapshot', {
        label: `${state.selectedClass}_${state.selectedPeriod}`,
        imageDataUrl: lastSnapDataUrl
      }).then(() => {
        showToast('스냅샷 드라이브 저장 완료!');
        document.getElementById('btn-cam-snapshots').click();
      }).catch(e => showToast('스냅샷 저장 실패: ' + e.message));
    });
    document.getElementById('btn-cam-snapshots').addEventListener('click', () => {
      const box = document.getElementById('cam-snapshots-box');
      box.innerHTML = '<div class="info-card">최근 스냅샷 목록을 불러오는 중...</div>';
      apiGet('snapshots', {}).then(r => {
        const items = (r && r.items) || [];
        if (!items.length) {
          box.innerHTML = '<div class="info-card">저장된 최근 스냅샷이 없습니다.</div>';
          return;
        }
        box.innerHTML = items.slice(0, 12).map(it => `
          <div class="info-card" style="margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <div style="font-size:12px;">
              <b>${escHtml(it.label || it.fileName || '스냅샷')}</b>
              <div style="color:#64748b;font-size:11px;">${escHtml(it.studentNo || '')} ${escHtml(it.studentName || '')} ${escHtml(it.createdAt || '')}</div>
            </div>
            <button class="tool-btn active" data-cam-snap-id="${escHtml(it.fileId || '')}">판서</button>
          </div>`).join('');
        box.querySelectorAll('[data-cam-snap-id]').forEach(btn => btn.addEventListener('click', () => {
          const fid = btn.dataset.camSnapId;
          if (!fid) return;
          apiGet('snapshot_img', { fileId: fid }).then(rr => {
            if (rr && rr.dataUrl) {
              loadSnapIntoEditor(rr.dataUrl);
              window.__cbSetBoardImage(rr.dataUrl);
            } else {
              showToast('스냅샷 이미지를 불러오지 못했습니다.');
            }
          }).catch(e => showToast('스냅샷 불러오기 실패: ' + e.message));
        }));
      }).catch(e => { box.innerHTML = `<div class="info-card">스냅샷 조회 실패: ${escHtml(e.message)}</div>`; });
    });
    document.getElementById('btn-cam-stop').addEventListener('click', () => {
      if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
      if (peerHost) { try { peerHost.destroy(); } catch (_) {} peerHost = null; }
      document.getElementById('cam-video').srcObject = null;
      document.getElementById('cam-peer-panel').style.display = 'none';
      document.getElementById('w-cam').classList.remove('cam-on', 'cam-connected');
      setWidgetPan(document.getElementById('w-cam'), null);
    });
  }
