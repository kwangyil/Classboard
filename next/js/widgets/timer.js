  // === 5. 타이머 (타이머/스톱워치 전환, 알림음, 임박 색 변화, 실행 중 시간 추가, 전체화면) ===
  let timerMode = 'timer', timerSec = 180, swSec = 0, timerRunning = false, timerInterval = null;
  function playTimerBeep() {
    const chk = document.getElementById('chk-timer-sound');
    if (chk && !chk.checked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 6;
      const master = ctx.createGain();
      master.gain.value = 0.92;
      comp.connect(master);
      master.connect(ctx.destination);
      const pattern = [
        { t: 0.00, f: 880, d: 0.22 }, { t: 0.24, f: 1108.7, d: 0.22 }, { t: 0.48, f: 1318.5, d: 0.35 },
        { t: 0.90, f: 880, d: 0.22 }, { t: 1.14, f: 1108.7, d: 0.22 }, { t: 1.38, f: 1760, d: 0.50 }
      ];
      pattern.forEach(n => {
        ['triangle', 'sine'].forEach((wave, wi) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = wave;
          osc.frequency.value = wi === 0 ? n.f : n.f * 2;
          g.gain.setValueAtTime(0.001, ctx.currentTime + n.t);
          g.gain.exponentialRampToValueAtTime(wi === 0 ? 0.85 : 0.32, ctx.currentTime + n.t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + n.t + n.d);
          osc.connect(g);
          g.connect(comp);
          osc.start(ctx.currentTime + n.t);
          osc.stop(ctx.currentTime + n.t + n.d + 0.03);
        });
      });
      setTimeout(() => { try { ctx.close(); } catch (_) {} }, 2200);
    } catch (_) {}
  }
  function playClassroomSfx(kind) {
    const chk = document.getElementById('chk-timer-sound');
    if (chk && !chk.checked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      const master = ctx.createGain();
      master.gain.value = 0.88;
      comp.connect(master);
      master.connect(ctx.destination);
      const playNote = (t, freq, dur, wave, vol) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = wave || 'triangle';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0.001, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(vol || 0.7, ctx.currentTime + t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + dur);
        osc.connect(g);
        g.connect(comp);
        osc.start(ctx.currentTime + t);
        osc.stop(ctx.currentTime + t + dur + 0.02);
      };
      if (kind === 'fanfare') {
        [[0,523.25,0.14],[0.14,659.25,0.14],[0.28,783.99,0.14],[0.42,1046.5,0.45],[0.42,659.25,0.45],[0.42,783.99,0.45]]
          .forEach(([t,f,d]) => playNote(t, f, d, 'sawtooth', 0.45));
      } else if (kind === 'dingdong') {
        [[0,523.25,0.22],[0.22,659.25,0.22],[0.44,783.99,0.22],[0.66,1046.5,0.42]]
          .forEach(([t,f,d]) => playNote(t, f, d, 'sine', 0.75));
      } else if (kind === 'buzzer') {
        [[0,150,0.45],[0,158,0.45]].forEach(([t,f,d]) => playNote(t, f, d, 'sawtooth', 0.55));
      } else if (kind === 'bell') {
        [[0,1567.98,0.9],[0,3135.96,0.55],[0.02,2349.3,0.45]].forEach(([t,f,d]) => playNote(t, f, d, 'sine', 0.65));
      } else if (kind === 'drumroll') {
        for (let i = 0; i < 12; i++) {
          playNote(i * 0.075, 130 + (i % 2) * 25, 0.06, 'triangle', 0.65);
        }
        playNote(0.95, 523.25, 0.35, 'sawtooth', 0.5);
        playNote(0.95, 783.99, 0.35, 'triangle', 0.5);
      } else if (kind === 'picker') {
        [0, 0.07, 0.14, 0.21].forEach((t, i) => playNote(t, 660 + i * 110, 0.07, 'triangle', 0.55));
        playNote(0.30, 1046.5, 0.28, 'sine', 0.8);
        playNote(0.30, 1318.5, 0.28, 'sine', 0.45);
      } else if (kind === 'praise') {
        [[0,659.25,0.13],[0.11,783.99,0.13],[0.22,1046.5,0.30]].forEach(([t,f,d]) => playNote(t, f, d, 'sine', 0.75));
      } else if (kind === 'warn') {
        [[0,392,0.18],[0.20,311.1,0.30]].forEach(([t,f,d]) => playNote(t, f, d, 'triangle', 0.7));
      } else if (kind === 'clap') {
        const bufSize = Math.floor(ctx.sampleRate * 0.08);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.25));
        [0, 0.13, 0.26, 0.39, 0.52, 0.68].forEach(t => {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const flt = ctx.createBiquadFilter();
          flt.type = 'bandpass';
          flt.frequency.value = 1400;
          const g = ctx.createGain();
          g.gain.value = 0.85;
          src.connect(flt); flt.connect(g); g.connect(comp);
          src.start(ctx.currentTime + t);
        });
      }
      setTimeout(() => { try { ctx.close(); } catch (_) {} }, 1800);
    } catch (_) {}
  }
  function formatTimerKorean(sec) {
    const v = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(v / 60);
    const s = String(v % 60).padStart(2, '0');
    return `${m}분 ${s}초`;
  }
  // 학생 화면의 남은 시간. 시작·멈춤·늘리기 때만 서버에 알린다
  let stuTimerT = 0;
  function tellTimer() {
    const end = timerRunning && timerMode === 'timer' && timerSec > 0 ? Date.now() + timerSec * 1000 : 0, last = window.__cbTimerEnd || 0;
    if (!!end === !!last && Math.abs(end - last) < 3000) return;
    window.__cbTimerEnd = end; clearTimeout(stuTimerT);
    stuTimerT = setTimeout(() => { if (window.__cbSyncStudentGate) window.__cbSyncStudentGate(false); }, 700);
  }
  // 칠판을 새로고침하거나 닫았다 열어도 알람이 이어지게 남겨 둔다
  const TIMER_KEY = 'cb_timer' + SFX;
  let timerWas = null;
  try { timerWas = GAS_PARAMS.mode ? null : JSON.parse(localStorage.getItem(TIMER_KEY)); } catch (_) {}
  function keepTimer() {
    if (GAS_PARAMS.mode || timerWas) return;
    try { localStorage.setItem(TIMER_KEY, JSON.stringify({ m: timerMode, run: timerRunning, t: Date.now(), v: timerMode === 'stopwatch' ? swSec : timerSec })); } catch (_) {}
  }
  function restoreTimer() {
    const w = timerWas; timerWas = null;
    if (!w || !(w.v >= 0) || Date.now() - w.t > 3 * 3600000) return;
    const gone = w.run ? Math.floor((Date.now() - w.t) / 1000) : 0;
    if (w.m === 'stopwatch') { timerMode = 'stopwatch'; swSec = w.v + gone; }
    else { if (w.v - gone <= 0) return; timerSec = w.v - gone; }
    if (w.run) document.getElementById('btn-timer-toggle').click(); else renderTimer();
  }
  function renderTimer() {
    tellTimer(); keepTimer();
    const val = Math.max(0, Math.floor(Number(timerMode === 'stopwatch' ? swSec : timerSec) || 0));
    const m = Math.floor(val / 60);
    const s = val % 60;
    const dig = document.getElementById('timer-digits');
    const elM10 = document.getElementById('td-m10');
    const elM1 = document.getElementById('td-m1');
    const elS10 = document.getElementById('td-s10');
    const elS1 = document.getElementById('td-s1');
    if (elM10 && elM1 && elS10 && elS1) {
      elM10.textContent = String(Math.floor(m / 10));
      elM1.textContent = String(m % 10);
      elS10.textContent = String(Math.floor(s / 10));
      elS1.textContent = String(s % 10);
    } else if (dig) {
      dig.textContent = formatTimerKorean(val);
    }
    dig.classList.remove('warn-30', 'warn-10');
    if (timerMode === 'timer') {
      if (timerSec <= 10) dig.classList.add('warn-10');
      else if (timerSec <= 30) dig.classList.add('warn-30');
    }
    const titleLbl = document.getElementById('timer-title-lbl');
    if (titleLbl) titleLbl.textContent = timerMode === 'stopwatch' ? '스톱워치' : '알람';
    document.querySelectorAll('[data-set-sec]').forEach(b => b.classList.toggle('active', timerMode === 'timer' && Number(b.dataset.setSec) === timerSec));
    document.getElementById('w-timer').classList.toggle('is-stopwatch', timerMode === 'stopwatch');
    document.getElementById('w-timer').classList.toggle('timer-running', timerRunning);
    const bT = document.getElementById('btn-tmode-timer');
    const bS = document.getElementById('btn-tmode-sw');
    if (bT) bT.classList.toggle('active', timerMode === 'timer');
    if (bS) bS.classList.toggle('active', timerMode === 'stopwatch');
    const pRow = document.getElementById('timer-preset-row');
    const aRow = document.getElementById('timer-add-row');
    const sRow = document.getElementById('timer-sub-row');
    const dWrap = document.getElementById('timer-direct-wrap');
    if (pRow) pRow.style.display = timerMode === 'timer' ? 'flex' : 'none';
    if (aRow) aRow.style.display = timerMode === 'timer' ? 'flex' : 'none';
    if (sRow) sRow.style.display = timerMode === 'timer' ? 'flex' : 'none';
    if (dWrap) dWrap.style.display = timerMode === 'timer' ? 'inline-flex' : 'none';
    document.getElementById('btn-timer-toggle').textContent = timerRunning ? '멈춤' : '시작';
    // 창이 닫혀 있어도 아래 줄의 [알람]에서 남은 시간이 보인다
    const dock = document.querySelector('.icon-btn[data-toggle-widget="w-timer"]');
    if (dock) {
      dock.querySelector('.dock-lbl').textContent = timerRunning ? `${m}:${String(s).padStart(2, '0')}` : '알람';
      dock.classList.toggle('ticking', timerRunning);
      dock.classList.toggle('soon', timerRunning && timerMode === 'timer' && timerSec <= 30);
    }
    if (window.__cbRemoteNotify) window.__cbRemoteNotify();
  }
