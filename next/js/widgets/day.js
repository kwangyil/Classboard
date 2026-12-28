  // === 시간표대로 반·교시 맞추기와 수업 기록 ===
  // LessonDay: 수업 시트의 시간표(보강·교체 반영)를 읽어 위의 반과 교시를 맞춘다.
  //   선생님이 직접 고르면 그대로 두고, 다음 수업 시간이 되면 다시 시간표를 따른다.
  // LessonLog: 수업 중에 생긴 일을 이번 시간의 기록으로 보낸다. 누를 것은 없다.
  //   수업 시간이거나 선생님이 직접 고른 때만 적는다. 미리 준비하는 것은 적지 않는다.
  const LessonDay = {
    tt: null, hand: null, live: null, applied: '', busy: false, tried: 0,
    TKEY: 'cb_timetable' + SFX, HKEY: 'cb_dayhand' + SFX,
    init() {
      this.tt = LessonStore.read(this.TKEY);
      this.hand = LessonStore.read(this.HKEY);
      const box = document.getElementById('period-select');
      box.insertAdjacentHTML('afterend', '<button type="button" id="day-pill" class="info-pill-btn" aria-haspopup="true" aria-expanded="false"></button>');
      document.body.insertAdjacentHTML('beforeend', '<div id="day-pop" hidden></div>');
      [document.getElementById('class-select'), box].forEach(el => {
        el.addEventListener('change', () => { if (!this.busy) LessonLog.look(true); }, true); // 바뀌기 전 모습까지 적는다
        el.addEventListener('change', () => this.touched());
      });
      const pop = document.getElementById('day-pop'), pill = document.getElementById('day-pill');
      const shut = () => { pop.hidden = true; pill.setAttribute('aria-expanded', 'false'); };
      pill.addEventListener('click', () => {
        if (!pop.hidden) { shut(); return; }
        this.pop(); pop.hidden = false; pill.setAttribute('aria-expanded', 'true');
        const r = pill.getBoundingClientRect(); pop.style.top = r.bottom + 6 + 'px'; pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
      });
      document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !e.target.closest('#day-pop,#day-pill')) shut(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(); });
      pop.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        shut();
        if (b.dataset.day === 'auto') { this.setHand(null); this.applied = ''; this.tick(); return; }
        const s = this.day(lessonToday()).find(x => x.p === Number(b.dataset.p)); if (!s) return;
        this.go(s); this.touched();
      });
      this.load(); this.tick();
      setInterval(() => this.tick(), 10000);
    },
    async load() {
      this.tried = Date.now();
      if (!LessonNet.on()) return;
      try { const r = await LessonNet.asTeacher('lesson_timetable', state.selectedClass); this.tt = { base: r.base, changes: r.changes }; LessonStore.write(this.TKEY, this.tt); this.tick(); } catch (_) {}
    },
    // 그날의 수업. 교시마다 '그 교시의 변경 → 종일 변경 → 기본 시간표' 순으로 본다(현황판과 같은 규칙).
    day(date) {
      if (!this.tt) return [];
      const [y, m, d] = date.split('-').map(Number), w = '일월화수목금토'[new Date(y, m - 1, d).getDay()], out = [];
      state.schedule.forEach(t => {
        const p = Number(String(t.period).replace(/\D/g, '')), base = (this.tt.base.find(b => b.d === w && b.p === p) || {}).c || '';
        const hit = this.tt.changes.filter(x => x.date === date), one = hit.filter(x => x.p === p).pop() || (base && hit.filter(x => x.p === 0).pop());
        const c = one ? one.c : base;
        const min = (s) => { const a = String(s).split(':'); return a[0] * 60 + Number(a[1] || 0); };
        if (/^\d+-\d+$/.test(c)) out.push({ p, period: t.period, c, from: min(t.start) - 5, to: min(t.end), why: one ? one.kind + ' ' + one.text : '' });
      });
      return out.sort((a, b) => a.from - b.from);
    },
    // cur: 이미 시작한 마지막 수업, next: 아직 안 시작한 첫 수업
    now() {
      const n = new Date(), t = n.getHours() * 60 + n.getMinutes(), list = this.day(lessonToday());
      return { list, cur: list.filter(s => t >= s.from).pop() || null, next: list.find(s => t < s.from) || null };
    },
    key(s) { return s ? `${lessonToday()}|${s.p}|${s.c}` : ''; },
    setHand(v) { this.hand = v; LessonStore.write(this.HKEY, v); this.pill(); },
    // 반이나 교시를 선생님이 바꿨다
    touched() { if (!this.busy) { this.setHand({ day: lessonToday(), at: this.key(this.now().cur) }); LessonLog.fresh(); LessonLog.look(); } },
    go(s) {
      const cs = document.getElementById('class-select'), ps = document.getElementById('period-select');
      const has = Array.from(cs.options).some(o => o.value === s.c);
      this.busy = true;
      try {
        if (has && state.selectedClass !== s.c) { cs.value = s.c; cs.dispatchEvent(new Event('change')); }
        if (state.selectedPeriod !== s.period) { ps.value = s.period; ps.dispatchEvent(new Event('change')); }
      } finally { this.busy = false; }
      return has;
    },
    tick() {
      if (Date.now() - this.tried > 300000) this.load();
      const { cur, next } = this.now(), want = cur || next;
      if (this.hand && (this.hand.day !== lessonToday() || (cur && this.key(cur) !== this.hand.at))) { this.hand = null; LessonStore.write(this.HKEY, null); }
      if (!this.hand && want && this.applied !== this.key(want)) {
        const first = !this.applied, same = state.selectedClass === want.c && state.selectedPeriod === want.period;
        LessonLog.look(true); // 앞 시간의 마지막 모습까지 적고 넘어간다
        this.missing = this.go(want) ? '' : want.c;
        this.applied = this.key(want);
        if (!first && !same) showToast(`${want.period} ${want.c}반으로 바꿨습니다`);
      }
      this.live = !this.hand && cur && this.applied === this.key(cur) ? { date: lessonToday(), p: cur.p, c: cur.c } : null;
      LessonLog.fresh();
      this.pill();
    },
    // 지금 적을 수업. 없으면 null
    lesson() {
      if (this.hand || !this.tt) { const p = Number(String(state.selectedPeriod).replace(/\D/g, '')); return p ? { date: lessonToday(), p, c: state.selectedClass } : null; }
      return this.live && this.live.c === state.selectedClass ? this.live : null;
    },
    pill() {
      const el = document.getElementById('day-pill'); if (!el) return;
      const { list, cur } = this.now();
      const t = this.hand ? '직접 고름' : !this.tt ? '시간표 없음' : this.missing ? `${this.missing}반 명렬 없음` : !list.length ? '오늘 수업 없음' : cur ? '시간표대로' : '수업 준비';
      if (el.textContent !== t) el.textContent = t;
      el.classList.toggle('hand', !!this.hand || !!this.missing);
    },
    pop() {
      const { list, cur } = this.now(), rec = LessonLog.status();
      document.getElementById('day-pop').innerHTML = `<b>오늘 수업</b>${list.length ? list.map(s => `<button type="button" class="tool-btn${s.c === state.selectedClass && s.period === state.selectedPeriod ? ' active' : ''}" data-p="${s.p}"><span>${escHtml(s.period)}</span><span>${escHtml(s.c)}반</span>${s.why ? `<small>${escHtml(s.why)}</small>` : ''}</button>`).join('') : '<p>시간표에 수업이 없습니다.</p>'}${this.hand && list.length ? '<button type="button" class="tool-btn go" data-day="auto">시간표대로 돌아가기</button>' : ''}<p>${escHtml(rec)}</p>`;
    }
  };

  const LessonLog = {
    QKEY: 'cb_lessonlog' + SFX, BKEY: 'cb_lessonbase' + SFX, DKEY: 'cb_lessonday' + SFX, last: {}, okAt: '', sending: false, T: null,
    init() { setInterval(() => this.look(), 5000); window.addEventListener('pagehide', () => { this.look(); this.flush(true); }); this.T = setTimeout(() => this.flush(), 4000); },
    stage(cls, stu) { return Number(state.studentStage[cls + '_' + stu]) || 0; },
    mine(cls) { return { st: Object.fromEntries(getRosterList().map(s => [s, this.stage(cls, s)]).filter(x => x[1])), pick: (state.pickedList || []).length, poll: (state.pollVotes || []).length, fb: state.feedbacks.filter(f => f.className === cls).length, comm: (state.commMessages || []).length }; },
    // 그날 처음 연 반이면 지난 시간의 출결과 진도를 비운다. 수업 전에 미리 적어 둔 진도는 그대로 둔다.
    fresh() {
      const all = LessonStore.read(this.DKEY) || {}, c = state.selectedClass, v = all[c] || {}, inp = document.getElementById('today-progress-input');
      inp.placeholder = v.old ? '지난 시간: ' + v.old : '오늘 수업 진도...';
      if (v.day === lessonToday()) return;
      deleteClassKeys(state.attendanceMap, c);
      if (v.note) { v.old = v.note; if ((state.todayProgress || '').trim() === v.note) { state.todayProgress = ''; inp.value = ''; } }
      all[c] = { day: lessonToday(), old: v.old || '', note: '' };
      LessonStore.write(this.DKEY, all);
      persistLocal(); renderAttendance(); renderRoster(); this.fresh();
    },
    // 이 시간이 시작될 때의 모습. 지난 시간에 이미 있던 것은 이번 시간 기록에 넣지 않는다.
    base(l) {
      const all = LessonStore.read(this.BKEY) || {}, k = `${l.date}|${l.p}`, b = all[l.c];
      if (b && b.k === k) return b;
      // 새 시간이면 지난 시간의 피드백과 소통을 칠판에서 비운다(시트에는 남아 있다). 바로 이어지는 연강이면 그대로 둔다.
      if (b && !(b.k === `${l.date}|${l.p - 1}`) && l.c === state.selectedClass && clearTalk(l.c)) { persistLocal(); renderRoster(); renderComm(); }
      all[l.c] = Object.assign({ k }, this.mine(l.c));
      LessonStore.write(this.BKEY, all);
      return all[l.c];
    },
    snap(l) {
      const b = this.base(l), cls = l.c, m = this.mine(cls), list = getRosterList(), max = Math.max(1, Number(state.studentStageCount) || 3), rows = [], absent = [], did = [];
      const from = (n, old) => n >= old ? n - old : n; // 중간에 비웠으면 남은 것 모두가 이번 것
      const grp = (s) => { const g = state.groupAssignments[cls + '_' + s]; return g ? g + '모둠' : ''; };
      let marked = 0;
      list.forEach(s => {
        const at = state.attendanceMap[cls + '_' + s];
        if (['결석', '지각', '조퇴'].includes(at)) { rows.push({ s, k: at, t: (state.attendanceMemo && state.attendanceMemo[cls + '_' + s]) || '', g: '' }); if (at === '결석') absent.push(s.replace(/^\d+\s*/, '')); }
        const v = this.stage(cls, s);
        if (v && v !== (b.st[s] || 0)) { marked++; rows.push({ s, k: '활동 표시', t: v >= max ? '마침' : `${max}단계 중 ${v}`, g: grp(s) }); }
      });
      const pick = Array.from(new Set((state.pickedList || []).slice(m.pick - from(m.pick, b.pick)))).filter(s => list.includes(s));
      pick.forEach(s => rows.push({ s, k: '발표', t: '뽑기', g: '' }));
      const poll = from(m.poll, b.poll), fb = from(m.fb, b.fb), comm = from(m.comm, b.comm);
      const pages = (state.scenes || []).reduce((n, sc) => n + ((Array.isArray(sc.pages) && sc.pages.length) ? sc.pages : [sc]).filter(p => (p.strokes || []).length || (p.textBoxes || []).length).length, 0);
      if (marked) did.push(`활동 표시 ${marked}명`);
      if (pick.length) did.push(`발표 ${pick.length}명`);
      if (poll) did.push(`설문 ${poll}표: ${state.pollQuestion}`);
      if (fb) did.push(`피드백 ${fb}건`);
      if (comm) did.push(`소통 ${comm}건`);
      const note = (state.todayProgress || '').trim();
      if (!rows.length && !did.length && !note) return null;
      if (pages) did.push(`판서 ${pages}쪽`);
      const g = new Set(list.map(grp).filter(Boolean)).size; if (g) did.push(`모둠 ${g}개`);
      return { date: l.date, period: String(l.p), note, absent: absent.join(', '), did: did.join(', '), rows };
    },
    // 이번 시간의 모습이 달라졌으면 보낼 것에 넣는다. 처음 것을 보낸 뒤 모두 지웠을 때도 보낸다.
    look(now) {
      if (!LessonNet.on() || state.editingPast) return;
      const l = LessonDay.lesson(); if (!l) return;
      const k = `${l.date}|${l.p}|${l.c}`, v = this.snap(l) || (this.last[k] ? { date: l.date, period: String(l.p), note: '', absent: '', did: '', rows: [] } : null);
      if (!v || JSON.stringify(v) === this.last[k]) return;
      this.last[k] = JSON.stringify(v);
      const days = LessonStore.read(this.DKEY) || {}; if (days[l.c] && days[l.c].note !== v.note) { days[l.c].note = v.note; LessonStore.write(this.DKEY, days); }
      const q = LessonStore.read(this.QKEY) || {}; q[k] = v; LessonStore.write(this.QKEY, q);
      clearTimeout(this.T); this.T = setTimeout(() => this.flush(), now ? 0 : 12000);
    },
    async flush(leaving) {
      if (this.sending && !leaving) return;
      const q = LessonStore.read(this.QKEY) || {}, k = Object.keys(q)[0]; if (!k) return;
      const sent = JSON.stringify(q[k]); let ok = false;
      this.sending = true;
      try { await LessonNet.call('lesson_log', Object.assign({ className: k.split('|')[2], teacherCode: state.teacherPin || '' }, q[k]), leaving); ok = true; this.msg = ''; const d = new Date(); this.okAt = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; }
      catch (e) { this.msg = e._fromServer ? e.message : '인터넷이 끊겨 이 컴퓨터에 모아 두었습니다'; }
      this.sending = false;
      if (ok) { const now = LessonStore.read(this.QKEY) || {}; if (JSON.stringify(now[k]) === sent) { delete now[k]; LessonStore.write(this.QKEY, now); } }
      clearTimeout(this.T);
      if (Object.keys(LessonStore.read(this.QKEY) || {}).length) this.T = setTimeout(() => this.flush(), ok ? 500 : 15000);
    },
    status() {
      if (!LessonNet.on()) return '서버에 이어지지 않아 기록하지 않습니다.';
      if (!LessonDay.lesson()) return '지금은 수업 시간이 아니라 기록하지 않습니다.';
      if (this.msg) return '기록을 보내지 못했습니다. ' + this.msg;
      return Object.keys(LessonStore.read(this.QKEY) || {}).length ? '기록을 곧 저장합니다.' : this.okAt ? `${this.okAt}에 기록을 저장했습니다.` : '이번 시간에 남길 기록이 아직 없습니다.';
    }
  };
