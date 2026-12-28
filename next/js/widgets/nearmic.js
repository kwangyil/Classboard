  // === 가까운 목소리만 담기 ===
  // 기기가 소리를 저절로 키우면 조용할 때 멀리 있는 선생님 목소리까지 담긴다. 저절로 키우기를 끄고,
  // 이 녹음에서 가장 컸던 목소리보다 훨씬 작은 소리는 줄인다. 다른 학생이 바로 옆에서 크게 말하는 것은 막지 못한다.
  function NearMic(st, onLevel) {
    let ac, t = 0;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      const src = ac.createMediaStreamSource(st), an = ac.createAnalyser(), dl = ac.createDelay(1), g = ac.createGain(), out = ac.createMediaStreamDestination(), buf = new Float32Array(1024);
      an.fftSize = 1024; dl.delayTime.value = 0.12; src.connect(an); src.connect(dl); dl.connect(g); g.connect(out); g.gain.value = 1; ac.resume();
      let top = 0.02, open = 0, n = 0;
      t = setInterval(() => {
        an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; const r = Math.sqrt(s / buf.length);
        top = Math.max(r, top * 0.9995, 0.02); // 가장 컸던 소리를 천천히 잊는다
        if (r > top * 0.2) open = 14; else if (open) open--; // 말끝이 잘리지 않게 0.5초쯤 열어 둔다
        const lift = Math.min(4, Math.max(1, 0.18 / top)); // 작게 말한 학생은 그만큼 키운다
        g.gain.setTargetAtTime(open ? lift : lift * 0.08, ac.currentTime, open ? 0.02 : 0.12);
        if (onLevel && ++n % 2 === 0) onLevel(r);
      }, 35);
      return { stream: out.stream, close() { clearInterval(t); ac.close().catch(() => {}); } };
    } catch (_) { clearInterval(t); return { stream: st, close() {} }; }
  }
