  // === 10. QR 연결 ===
  function getAppBaseUrl() {
    const loc = (window.location.href || '').split('?')[0];
    if (!hasGasServer() && /^https?:\/\//i.test(loc)) return loc;
    if (GAS_PARAMS.webAppUrl && GAS_PARAMS.webAppUrl.startsWith('http')) return GAS_PARAMS.webAppUrl;
    if (state.gasUrl && state.gasUrl.startsWith('http')) return state.gasUrl;
    return loc;
  }
  // QR은 토큰이 실린 주소가 외부로 나가지 않도록 브라우저 안에서 직접 생성한다.
  const __qrPending = {};
  function renderQrLocal(imgId, url, size) {
    const img = document.getElementById(imgId);
    if (!img) return;
    const draw = () => {
      if (typeof window.qrcode !== 'function') return false;
      try {
        let qr = null;
        for (let t = 4; t <= 24; t++) {
          try { qr = window.qrcode(t, 'M'); qr.addData(url); qr.make(); break; }
          catch (_) { qr = null; }
        }
        if (!qr) return false;
        const count = qr.getModuleCount();
        const scale = Math.max(2, Math.ceil(size / count));
        const quiet = 4 * scale;
        const cv = document.createElement('canvas');
        cv.width = count * scale + quiet * 2;
        cv.height = count * scale + quiet * 2;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.fillStyle = '#000000';
        for (let r = 0; r < count; r++) {
          for (let c = 0; c < count; c++) {
            if (qr.isDark(r, c)) ctx.fillRect(quiet + c * scale, quiet + r * scale, scale, scale);
          }
        }
        img.src = cv.toDataURL('image/png');
        return true;
      } catch (_) { return false; }
    };
    if (draw()) { delete __qrPending[imgId]; return; }
    // defer 라이브러리가 아직 안 왔으면 잠시 기다렸다 다시 그린다. 주소 텍스트는 이미 표시돼 있다.
    __qrPending[imgId] = url;
    img.removeAttribute('src');
    img.alt = 'QR 생성 중 — 아래 주소를 사용하세요';
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      if (__qrPending[imgId] !== url) { clearInterval(timer); return; }
      if (draw()) { delete __qrPending[imgId]; clearInterval(timer); }
      else if (tries >= 25) { clearInterval(timer); img.alt = 'QR을 만들 수 없습니다 — 아래 주소를 사용하세요'; }
    }, 200);
  }
  function refreshSavedQrSelect() {
    const sel = document.getElementById('qr-saved-select');
    if (!sel) return;
    const prev = sel.value;
    let opts = '<option value="">⭐ 자주 쓰는 주소...</option>';
    (state.savedQrUrls || []).forEach(it => {
      opts += `<option value="${escHtml(it.id)}">${escHtml(it.name || it.url)}</option>`;
    });
    sel.innerHTML = opts;
    if (prev && Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  }
  function buildVoiceQrUrl() {
    const base = getAppBaseUrl();
    const sep = base.includes('?') ? '&' : '?';
    const gasParam = (state.gasUrl && state.gasUrl !== DEFAULT_GAS_URL) ? '&gas=' + encodeURIComponent(state.gasUrl) : '';
    const tokenParam = state.apiToken ? '&token=' + encodeURIComponent(state.apiToken) : '';
    // 학생용 음성 QR에는 전사 키(sttApiKey)나 리모컨 키(rpair/tauth)를 절대 포함하지 않는다.
    return `${base}${sep}cls=${encodeURIComponent(state.selectedClass)}&period=${encodeURIComponent(state.selectedPeriod)}&mode=voice${gasParam}${tokenParam}`;
  }
  function renderVoiceQr() {
    const box = document.getElementById('voice-qr-box');
    const img = document.getElementById('voice-qr-img');
    if (!box || !img) return;
    const url = buildVoiceQrUrl();
    img.dataset.rawUrl = url;
    if (box.classList.contains('open')) {
      renderQrLocal('voice-qr-img', url, 170);
    }
  }
  function refreshQr() {
    refreshSavedQrSelect();
    if (!['normal', 'teacher', 'custom'].includes(state.qrMode)) {
      state.qrMode = 'normal';
    }
    let title = '📱 모바일 수업 접속 QR';
    let url = '';
    if (state.qrMode === 'custom') {
      const inp = document.getElementById('qr-custom-url-input');
      const raw = (state.qrCustomUrl || (inp && inp.value) || '').trim();
      title = '🌐 웹 주소 QR';
      url = raw || 'https://';
    } else if (state.qrMode === 'teacher') {
      title = '📱 교사 리모컨 연결 QR (리모컨·피드백·전사)';
      url = buildTeacherUnifiedQrUrl('remote', typeof remoteHostCfg !== 'undefined' ? remoteHostCfg : null);
    } else {
      const base = getAppBaseUrl();
      const sep = base.includes('?') ? '&' : '?';
      const gasParam = (state.gasUrl && state.gasUrl !== DEFAULT_GAS_URL) ? '&gas=' + encodeURIComponent(state.gasUrl) : '';
      const tokenParam = state.apiToken ? '&token=' + encodeURIComponent(state.apiToken) : '';
      url = `${base}${sep}cls=${encodeURIComponent(state.selectedClass)}&period=${encodeURIComponent(state.selectedPeriod)}&mode=student${gasParam}${tokenParam}`;
    }
    document.getElementById('qr-title-label').textContent = title;
    const qrUrlEl = document.getElementById('qr-url-text');
    qrUrlEl.dataset.rawUrl = url;
    qrUrlEl.textContent = (state.qrMode === 'teacher' || /[?&#](sttkey|rkey|rpair|tauth)=/i.test(url))
      ? '🔒 교사 전용 주소 (리모컨 키·토큰·전사키 숨김 — QR 촬영 또는 [주소 복사] 사용)'
      : (/[?&#]token=/i.test(url)
        ? '🔒 접속 주소 (인증 토큰 숨김 — QR 촬영 또는 [주소 복사] 사용)'
        : url);
    renderQrLocal('qr-img', url, 176);
    renderVoiceQr();
  }
