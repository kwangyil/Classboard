  // === 수업 번호로 접속하기 ===
  // 칠판은 서버에서 반마다 오늘의 번호를 받아 QR 창에 띄운다. 학생은 짧은 주소에서 번호를 넣고 학생용 열쇠를 받는다.
  // 학생용 열쇠로는 자기 반의 학생 요청만 할 수 있다(classboard-gas의 Join.js). 마스터 토큰은 학생 기기로 보내지 않는다.
  const ClassJoin = {
    codes: null, busy: {}, msg: '',
    // ----- 칠판 -----
    code(cls) {
      if (!this.codes) this.codes = LessonStore.read('cb_joincode_next') || {};
      const c = this.codes[cls];
      if (c && c.day === lessonToday()) return c.code;
      this.fetchCode(cls);
      return '';
    },
    async fetchCode(cls) {
      if (this.busy[cls] || !LessonNet.on()) return;
      this.busy[cls] = true;
      let wait = 0;
      try {
        const r = await LessonNet.asTeacher('lesson_code', cls);
        this.codes[cls] = { day: lessonToday(), code: r.code };
        LessonStore.write('cb_joincode_next', this.codes);
        this.msg = '';
      } catch (e) { this.msg = e._fromServer ? e.message : '번호를 받지 못했습니다. 다시 받는 중입니다.'; wait = 8000; }
      const again = () => { this.busy[cls] = false; if (cls === state.selectedClass) { refreshQr(); if (state.remotePollId) renderPoll(); } };
      if (wait) { this.paintAll(); setTimeout(again, wait); } else again();
    },
    base() { return new URL('s/', location.href.split(/[?#]/)[0]).href; },
    url(mode, extra) {
      const code = this.code(state.selectedClass);
      if (!code) return '';
      const p = new URLSearchParams(Object.assign({ n: code }, mode === 'student' ? {} : { mode }, extra));
      if (GAS_PARAMS.lsrv) p.set('lsrv', GAS_PARAMS.lsrv);
      return this.base() + '?' + p;
    },
    is(url) { return /\/s\/\?n=\d{6}/.test(url || ''); },
    // 주소 자리에 번호를 크게 보여 준다.
    html(url) {
      const n = (url.match(/\?n=(\d{6})/) || [])[1];
      return `<span class="join-no"><small>수업 번호</small><b>${n.slice(0, 3)} ${n.slice(3)}</b></span><span class="join-url">${escHtml(this.base().replace(/^https?:\/\//, '').replace(/\/$/, ''))}</span>`;
    },
    paintAll() { const el = document.getElementById('qr-url-text'); if (el && state.qrMode === 'normal' && !el.dataset.rawUrl) el.textContent = this.msg || '수업 번호를 받는 중입니다.'; },

    // ----- 학생 -----
    KEY: 'cb_join_next', key: '',
    // 반(cls)이 적힌 주소는 선생님이 미리 보는 화면이라 그대로 연다.
    needed(mode) { return !!LESSON_SRV && !GAS_PARAMS.cls && (['student', 'poll', 'voice'].includes(mode) || (mode === 'cam' && !!GAS_PARAMS.n)); },
    apply(j) {
      this.key = j.key; state.apiToken = j.key; // 이 화면에서만 쓴다. 저장된 토큰은 건드리지 않는다.
      GAS_PARAMS.cls = j.cls;
    },
    save(j) { try { sessionStorage.setItem(this.KEY, JSON.stringify(j)); } catch (_) {} },
    async start(mode, go) {
      let old = null;
      try { old = JSON.parse(sessionStorage.getItem(this.KEY) || 'null'); } catch (_) {}
      const n = String(GAS_PARAMS.n || '').replace(/\D/g, '');
      if (old && old.key && (!n || n === old.n)) { this.apply(old); this.clean(); go(); return; }
      this.form(mode, go, n || (old && old.n) || '');
      if (n && mode !== 'student') this.send(n, null, go); // 설문·음성·화상기 QR은 바로 연다. 학번과 이름은 필요한 화면에서 받는다
    },
    // 주소에 남은 번호는 지운다. 즐겨찾기를 해도 다음 날 새 번호를 넣게 된다.
    clean() {
      try { const p = new URLSearchParams(location.search); if (p.has('n')) { p.delete('n'); history.replaceState(null, '', location.pathname + '?' + p); } } catch (_) {}
    },
    form(mode, go, n) {
      const root = document.getElementById('join-root');
      root.hidden = false;
      const no = document.getElementById('join-code'), needMe = mode === 'student';
      document.querySelector('#join-form .join-row').hidden = !needMe;
      no.value = n ? n.slice(0, 3) + ' ' + n.slice(3) : '';
      no.addEventListener('input', () => { const v = no.value.replace(/\D/g, '').slice(0, 6); no.value = v.length > 3 ? v.slice(0, 3) + ' ' + v.slice(3) : v; });
      document.getElementById('join-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const code = no.value.replace(/\D/g, ''), me = { no: document.getElementById('join-no').value.trim(), name: document.getElementById('join-name').value.trim() };
        if (code.length !== 6) { this.say('칠판에 있는 여섯 자리 번호를 넣어 주세요.', no); return; }
        if (!needMe) { this.send(code, null, go); return; }
        if (!/^\d+$/.test(me.no)) { this.say('학번을 숫자로 넣어 주세요.', document.getElementById('join-no')); return; }
        if (!me.name) { this.say('이름을 넣어 주세요.', document.getElementById('join-name')); return; }
        this.send(code, me, go);
      });
      (n && needMe ? document.getElementById('join-no') : no).focus();
    },
    say(m, el) { document.getElementById('join-msg').textContent = m; if (el) el.focus(); },
    async send(n, me, go) {
      if (this.sending) return;
      const btn = document.querySelector('#join-form button');
      this.sending = true; btn.disabled = true; this.say('접속하는 중입니다.');
      try {
        const r = await LessonNet.call('student_join', { code: n, token: '' });
        const j = { key: r.key, cls: r.className, n };
        this.save(j); this.apply(j); this.clean();
        if (me) try { sessionStorage.setItem('cb_v4_stu_me_next', JSON.stringify(me)); } catch (_) {}
        document.getElementById('join-root').hidden = true;
        go();
      } catch (e) { this.say(e._fromServer ? e.message : '인터넷 연결을 확인하고 다시 눌러 주세요.'); }
      this.sending = false; btn.disabled = false;
    },
    // 다른 학생이 쓰거나 열쇠가 지났을 때 처음으로 돌아간다. 번호는 남겨 두어 같은 반이면 다시 안 넣어도 된다.
    out() {
      try { const j = JSON.parse(sessionStorage.getItem(this.KEY) || '{}'); sessionStorage.setItem(this.KEY, JSON.stringify({ n: j.n })); } catch (_) {}
      const p = new URLSearchParams({ mode: 'student' });
      if (GAS_PARAMS.lsrv) p.set('lsrv', GAS_PARAMS.lsrv);
      location.replace(location.pathname + '?' + p);
    }
  };
  // 학생이 찍는 QR의 주소. 서버가 이어져 있으면 수업 번호로, 아니면 예전처럼 만든다.
  function studentQrUrl(mode, extra) {
    if (LessonNet.on()) return ClassJoin.url(mode, extra);
    const base = getAppBaseUrl(), q = Object.assign({ cls: state.selectedClass, period: state.selectedPeriod, mode }, extra);
    if (state.gasUrl && state.gasUrl !== DEFAULT_GAS_URL) q.gas = state.gasUrl;
    if (state.apiToken) q.token = state.apiToken;
    return base + (base.includes('?') ? '&' : '?') + Object.keys(q).map(k => k + '=' + encodeURIComponent(q[k])).join('&');
  }
  if (TRIAL) setInterval(() => { // 칠판을 켜 둔 채 날이 바뀌면 새 번호로
    const c = ClassJoin.codes && ClassJoin.codes[state.selectedClass];
    if (c && c.day !== lessonToday()) refreshQr();
  }, 60000);
