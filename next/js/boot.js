  // === 부팅 및 이벤트 연결 ===
  restoreLocal();
  if (TRIAL) setAutoSaveBadge('ok');
  loadAppInfo();
  const checkModeAndStart = () => {
    const mode = String(GAS_PARAMS.mode || '').toLowerCase();
    if (['student', 'poll', 'voice', 'cam', 'media', 'teacher', 'remote'].includes(mode)) {
      if (ClassJoin.needed(mode)) ClassJoin.start(mode, () => initStudentMode(mode)); else initStudentMode(mode);
    }
    if (mode === 'prep' && TRIAL) LessonPrep.init();
    if (mode === 'check' && TRIAL) LessonCheck.init();
  };
  if (window.google && google.script && google.script.url && google.script.url.getLocation) {
    google.script.url.getLocation(loc => {
      if (loc && loc.parameter) Object.assign(GAS_PARAMS, loc.parameter);
      checkModeAndStart();
    });
  } else {
    checkModeAndStart();
  }
  const clsSel = document.getElementById('class-select');
  function rebuildClassSelect() {
    clsSel.innerHTML = '';
    Object.keys(state.rosters).forEach(k => {
      const o = document.createElement('option');
      o.value = k;
      o.textContent = k + '반';
      if (k === state.selectedClass) o.selected = true;
      clsSel.appendChild(o);
    });
  }
  rebuildClassSelect();
  state.selectedPeriod = detectPeriod();
  document.getElementById('period-select').value = state.selectedPeriod;
  document.getElementById('today-progress-input').value = state.todayProgress || '';
