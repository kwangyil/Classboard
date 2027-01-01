  // === 활동지 수업 (활동지·문제 풀이 두 가지를 한 틀로) ===
  // 활동지는 주고, 쓰고, 확인하는 일만 한다. 수업 진행(표시, 모둠, 검사, 도움 준 친구)은 활동·소통 창으로 하므로 여기 넣지 않는다.
  // 학생 칸은 셋: 내 답, 모둠 토의, 친구들을 만난 뒤 내 정리. 늘 다 보인다.
  // LessonStore는 이 브라우저에 바로 저장하고, LessonNet이 서버(classboard-gas의 Lesson.js)와 맞춘다.
  // live = 수업 중에 바뀌는 것: notes(모둠마다 지금 볼 수 있는 쪽지), show(칠판에 띄운 글), hints(학생에게 보낸 힌트). 칠판과 선생님 폰이 함께 쓴다.
  const LessonStore = {
    key: (cls) => `cb_lesson_${cls}${SFX}`,
    workPrefix: (cls, id) => `cb_lessonwork_${cls}_${id}_`,
    read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } },
    write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } },
    lesson(cls) { return this.read(this.key(cls)); },
    saveLesson(cls, v) { if (LessonNet.on()) { v.at = Math.max(Date.now(), (v.at || 0) + 1); LessonNet.pushLesson(cls, v); } return this.write(this.key(cls), v); },
    work(cls, id, no) { return this.read(this.workPrefix(cls, id) + no + SFX) || { v: {} }; },
    saveWork(cls, id, no, w) { return this.write(this.workPrefix(cls, id) + no + SFX, w); },
    live(cls, id) { return this.read(`cb_lessonlive_${cls}_${id}${SFX}`) || { notes: {}, show: null }; },
    saveLive(cls, id, v) { return this.write(`cb_lessonlive_${cls}_${id}${SFX}`, v); },
    // 한 활동지를 여러 시간에 나눠 쓰거나 다른 활동지로 바꿨다 돌아와도 단계와 답이 남게 따로 보관한다.
    pastKey: (cls, id) => `cb_lessonpast_${cls}_${id}${SFX}`,
    library() {
      let l = this.read('cb_lessonlib' + SFX);
      if (!Array.isArray(l)) {
        l = [{ id: 's1', src: LESSON_SAMPLES.activity }, { id: 's2', src: LESSON_SAMPLES.choice }];
        this.write('cb_lessonlib' + SFX, l);
      }
      return l;
    },
    saveLibrary(l) { if (LessonNet.on()) LessonNet.pushLib(l); return this.write('cb_lessonlib' + SFX, l); }
  };

  // ---------- 서버와 맞추기 ----------
  // 화면은 늘 브라우저에 먼저 저장하고 움직인다. 인터넷이 끊겨도 쓰던 글은 남고, 이어지면 저절로 보낸다.
  const LESSON_SRV_URL = 'https://script.google.com/macros/s/AKfycbxGH5mObuv3oIA1vYbDF3-pnSYJtWgZNCXqq6OaQpwQq4JoaFBK9LsUH2IdJFCHewEHGw/exec'; // 시험용 서버 주소. 비어 있으면 서버 없이 돈다.
  const LESSON_SRV = (/^(127\.0\.0\.1|localhost)$/.test(location.hostname) && GAS_PARAMS.lsrv) || (TRIAL ? LESSON_SRV_URL : state.gasUrl);
  const LessonNet = {
    token() { return (state.apiToken || GAS_PARAMS.token || '').trim(); },
    on() { return !!LESSON_SRV && !!this.token(); },
    dev() {
      const k = 'cb_lessondev' + SFX;
      try { let v = localStorage.getItem(k); if (!v) { v = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); localStorage.setItem(k, v); } return v; } catch (_) { return this._dev || (this._dev = 'd' + Math.random().toString(36).slice(2)); }
    },
    call(action, payload, keepalive) { return whenFree(() => this.callOnce(action, payload, keepalive), keepalive ? 0 : 4); },
    async callOnce(action, payload, keepalive) {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 25000);
      try {
        const r = await fetch(LESSON_SRV, { method: 'POST', redirect: 'follow', keepalive: !!keepalive, signal: ac.signal, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, token: this.token(), trial: TRIAL }, payload)) });
        if (!r.ok) throw new Error('서버에 닿지 않습니다');
        return parseGasJsonText(await r.text(), r.status);
      } catch (e) { if (e && e._fromServer) e.message = String(e.message).replace(/^활동지 처리 실패: /, ''); throw e; } finally { clearTimeout(t); }
    },
    // ----- 칠판 -----
    lessonQ: {}, opened: {}, boardMsg: '',
    asTeacher(action, cls, payload) { return this.call(action, Object.assign({ className: cls, teacherCode: state.teacherPin || '' }, payload)); },
    pushLesson(cls, v) { this.lessonQ[cls] = v; clearTimeout(this.lt); this.lt = setTimeout(() => this.flushLesson(), 400); },
    async flushLesson() {
      if (this.sending) return;
      const cls = Object.keys(this.lessonQ)[0]; if (!cls) return;
      const v = this.lessonQ[cls]; delete this.lessonQ[cls]; this.sending = true;
      let wait = 0;
      try { await this.asTeacher('lesson_save', cls, { lesson: v }); this.say(''); }
      catch (e) { if (!this.lessonQ[cls]) this.lessonQ[cls] = v; this.say(e._fromServer ? e.message : '학생 화면에 아직 보내지 못했습니다. 다시 보내는 중입니다.'); wait = 5000; }
      this.sending = false;
      if (Object.keys(this.lessonQ).length) { clearTimeout(this.lt); this.lt = setTimeout(() => this.flushLesson(), wait); }
    },
    pushLib(l) { clearTimeout(this.libT); this.libT = setTimeout(() => this.asTeacher('lesson_lib_save', '', { lib: l }).catch(() => { showToast('활동지를 드라이브에 저장하지 못했습니다. 다시 시도합니다'); setTimeout(() => this.pushLib(LessonStore.library()), 8000); }), 300); },
    say(m) { if (this.boardMsg !== m) { this.boardMsg = m; LessonBoard.sig = ''; } },
    // 반을 처음 열 때 서버에 있는 활동지 목록과 진행을 가져온다. 이 컴퓨터에 더 나중 것이 있으면 그것을 보낸다.
    async open(cls) {
      if (this.opened[cls]) return;
      this.opened[cls] = 1;
      try {
        const r = await this.asTeacher('lesson_open', cls, {}), mine = LessonStore.lesson(cls);
        if (Array.isArray(r.lib)) LessonStore.write('cb_lessonlib' + SFX, r.lib); else this.pushLib(LessonStore.library());
        if (r.lesson && (!mine || (mine.at || 0) < (r.lesson.at || 0))) LessonStore.write(LessonStore.key(cls), r.lesson);
        else if (mine && (!r.lesson || (mine.at || 0) > (r.lesson.at || 0))) this.pushLesson(cls, mine);
        this.opened[cls] = 2;
        this.say('');
        // 지난 시간 끝에 쓴 글을 마저 정리한다.
        const l = LessonStore.lesson(cls);
        if (l && l.day && cls === state.selectedClass) this.tidy(cls, l, getActiveRosterList());
      } catch (e) { this.opened[cls] = 0; this.say(e._fromServer ? e.message : '서버에 닿지 않습니다. 다시 잇는 중입니다.'); }
      LessonBoard.sig = '';
    },
    async pull(cls, l, roster) {
      if (this.pulling) return;
      this.pulling = true;
      const seq = this.liveSeq;
      try {
        const r = await this.asTeacher('lesson_board', cls, { id: l.id, nos: roster.map(lessonStuNo).filter(x => /^\d+$/.test(x)) });
        Object.keys(r.works).forEach(no => { const w = r.works[no], old = LessonStore.work(cls, l.id, no); if (w && !old.dirty && (old.n || 0) < w.n) LessonStore.saveWork(cls, l.id, no, w); });
        if (r.live && seq === this.liveSeq) LessonStore.saveLive(cls, l.id, r.live);
      } catch (_) {}
      this.pulling = false;
    },
    // 쪽지를 주고 걷기, 칠판에 띄우고 내리기. 누르자마자 보이고, 서버 답으로 맞춘다.
    liveSeq: 0,
    async op(cls, id, op, before) {
      const v = lessonLive(before, op);
      this.liveSeq++;
      if (!this.on()) return v;
      const seq = this.liveSeq;
      try { const r = await this.asTeacher('lesson_live', cls, Object.assign({ id }, op)); return seq === this.liveSeq ? r.live : null; }
      catch (e) { showToast(e._fromServer ? e.message : '보내지 못했습니다. 인터넷을 확인하고 다시 눌러 주세요'); this.liveSeq++; return before; }
    },
    // 수업 시트에 정리한다. 날짜와 교시는 선생님이 마지막으로 이 활동지를 다룬 때(l.day)를 쓴다.
    tidy(cls, l, roster, done) {
      if (!this.on() || !l || !l.day) return;
      const today = l.day.date === lessonToday();
      const absent = today ? roster.filter(s => state.attendanceMap[cls + '_' + s] === '결석').map(lessonStuNo) : [];
      return this.asTeacher('lesson_tidy', cls, { id: l.id, lesson: l, date: l.day.date, period: l.day.period, note: today ? (state.todayProgress || '') : '', absent, roster, done: !!done }).catch(() => {});
    },
    // 칠판에서 생긴 기록(피드백, 소통)을 수업 시트의 학생기록으로 보낸다. 이 컴퓨터에 먼저 적어 두어 끊겨도 잃지 않는다.
    recKey: 'cb_lessonrec' + SFX,
    rec(cls, x) {
      if (!this.on() || !x.to.length) return null;
      const item = Object.assign({ id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), date: lessonToday(), p: (LessonDay.lesson() || {}).p || '' }, x);
      LessonStore.write(this.recKey, (LessonStore.read(this.recKey) || []).concat({ cls, item }));
      this.flushRec();
      return item;
    },
    unrec(cls, item) {
      if (!item) return;
      const q = LessonStore.read(this.recKey) || [], left = q.filter(x => x.item.id !== item.id);
      if (left.length !== q.length && !this.recBusy) { LessonStore.write(this.recKey, left); return; } // 아직 안 보낸 것
      LessonStore.write(this.recKey, q.concat({ cls, item: Object.assign({}, item, { del: true }) }));
      this.flushRec();
    },
    async flushRec() {
      if (this.recBusy || !this.on()) return;
      const q = LessonStore.read(this.recKey) || []; if (!q.length) return;
      const cls = q[0].cls, items = q.filter(x => x.cls === cls).slice(0, 50).map(x => x.item);
      this.recBusy = true;
      let ok = false;
      try { await this.asTeacher('lesson_record', cls, { items }); ok = true; } catch (_) {}
      if (ok) { const key = (x) => x.id + (x.del ? '_d' : ''), sent = items.map(key); LessonStore.write(this.recKey, (LessonStore.read(this.recKey) || []).filter(x => !sent.includes(key(x.item)))); }
      this.recBusy = false;
      clearTimeout(this.recT);
      if ((LessonStore.read(this.recKey) || []).length) this.recT = setTimeout(() => this.flushRec(), ok ? 300 : 10000);
    },
    // 피드백은 학생기록에도 남긴다. 친구에게 남긴 말과 질문은 시험판에서만 여기로 온다(수업용은 서버가 적는다).
    route(action, d) {
      if (!this.on()) return null;
      if (action === 'teacher_feedback') {
        const all = getActiveRosterList(), g = Number((String(d.targetName).match(/\d+/) || [])[0]);
        const to = d.targetStudents || (d.targetType === 'group' ? all.filter(s => Number(state.groupAssignments[d.className + '_' + s]) === g) : all.includes(d.targetName) ? [d.targetName] : d.targetType === 'student' ? [] : all);
        this.rec(d.className, { kind: d.visibility === 'private' ? 'memo' : 'fb', from: '선생님', to, text: d.text });
        return Promise.resolve({ ok: true });
      }
      if (action === 'student_comm_send') {
        const m = String(d.fromName).match(/^(\d+)\s+(.+)$/) || [];
        return this.call('lesson_thanks', { className: d.className, no: m[1], name: m[2], dev: this.dev(), to: d.toName, text: d.text });
      }
      if (action === 'student_question_send') {
        const m = String(d.fromName).match(/^(\d+)\s+(.+)$/) || [];
        return this.call('lesson_ask', { className: d.className, no: m[1], name: m[2], dev: this.dev(), text: d.question });
      }
      return null;
    },
    // ----- 학생 -----
    now: undefined, okAt: 0, lesson: null, stuMsg: '', saved: '', busy: false,
    async poll(cls) { const r = await this.call('lesson_rev', { className: cls }); this.now = r.now; if (r.gate) this.gate = r.gate; this.okAt = Date.now(); return r.now; },
    async fetch(cls, me) {
      const want = me && this.now ? [cls, me.no, me.name, this.now.id, this.now.rev, JSON.stringify(((this.now.notes || {})[this.grp]) || []), (this.now.h || {})[me.no] || 0].join('|') : '';
      if (!want) { this.lesson = null; this.got = ''; return; }
      if (this.got === want || this.busy) return;
      this.busy = true;
      try {
        const r = await this.call('lesson_get', { className: cls, no: me.no, name: me.name, dev: this.dev() });
        const same = this.lesson && r.lesson && this.lesson.id === r.lesson.id && this.who === me.no;
        this.lesson = r.lesson; this.got = want; this.who = me.no; this.stuMsg = '';
        const g = r.lesson ? Number(Object.values(r.lesson.groups)[0]) || 0 : 0;
        if (g !== this.grp) { this.grp = g; this.got = ''; } // 모둠이 바뀌면 그 모둠 쪽지로 다시 받는다
        if (r.lesson && !same) {
          const old = LessonStore.work(cls, r.lesson.id, me.no);
          if (old.dirty) this.queue(cls, r.lesson.id, me); // 끊긴 사이 쓴 글이 이 기기에 남아 있다
          else if (r.work) LessonStore.saveWork(cls, r.lesson.id, me.no, r.work);
          else if (old.n) LessonStore.saveWork(cls, r.lesson.id, me.no, { v: {} });
        }
      } catch (e) { if (e._fromServer) { this.lesson = null; this.got = ''; this.stuMsg = e.message; } }
      this.busy = false;
      LessonStudent.refresh();
    },
    left: [], // 못 보낸 채 다른 학생으로 바뀐 글
    queue(cls, id, me) {
      if (this.job && this.job.me.no !== me.no) this.left.push(this.job);
      this.job = { cls, id, me }; this.show('저장 중');
      if (!this.since) this.since = Date.now();
      clearTimeout(this.wt); this.wt = setTimeout(() => this.flush(), Date.now() - this.since > 12000 ? 0 : 2500);
    },
    async flush(leaving) {
      const j = this.job; if (!j) return;
      if (this.putting && !leaving) { clearTimeout(this.wt); this.wt = setTimeout(() => this.flush(), 700); return; }
      clearTimeout(this.wt); this.job = null; this.since = 0; this.putting = true;
      const w = LessonStore.work(j.cls, j.id, j.me.no), sent = JSON.stringify(w.v);
      try {
        const r = await this.call('lesson_put', { className: j.cls, id: j.id, no: j.me.no, name: j.me.name, dev: this.dev(), n: w.n || 0, v: w.v }, leaving);
        const live = LessonStudent.me && LessonStudent.me.no === j.me.no && LessonStudent.lesson && LessonStudent.lesson.id === j.id ? LessonStudent.work : LessonStore.work(j.cls, j.id, j.me.no);
        live.n = r.n;
        if (r.now !== undefined && r.now && r.now.id === j.id) { this.now = r.now; this.okAt = Date.now(); } // 저장한 답에 새 소식이 같이 온다
        if (r.v) Object.keys(r.v).forEach(k => { if (!live.v[k]) live.v[k] = r.v[k]; });
        if (JSON.stringify(live.v) === sent || r.v) delete live.dirty;
        LessonStore.saveWork(j.cls, j.id, j.me.no, live, true);
        if (r.v) LessonStudent.redraw();
        if (!this.job) this.show('저장됨');
        if (!LessonStudent.me || LessonStudent.me.no !== j.me.no) try { localStorage.removeItem(LessonStore.workPrefix(j.cls, j.id) + j.me.no + SFX); } catch (_) {}
        if (!this.job && this.left.length) this.job = this.left.pop();
        if (this.job) { clearTimeout(this.wt); this.wt = setTimeout(() => this.flush(), 800); }
      } catch (e) {
        if (!this.job) this.job = j; else if (this.job.me.no !== j.me.no) this.left.push(j);
        this.show(e._fromServer ? e.message : '인터넷이 끊겼습니다. 쓴 글은 이 기기에 남아 있고, 이어지면 저절로 보냅니다.', true);
        clearTimeout(this.wt); this.wt = setTimeout(() => this.flush(), 6000);
      }
      this.putting = false;
    },
    show(m, bad) { this.saved = m; this.bad = !!bad; const el = document.getElementById('ls-saved'); if (el) { el.textContent = m; el.classList.toggle('bad', !!bad); } },
    // 돌려 쓰는 크롬북에 앞 학생 글이 남지 않게, 서버에 다 보낸 글은 지운다.
    async leave(cls, me) {
      if (!this.on() || !me) return;
      const l = this.lesson; await this.flush();
      this.lesson = null; this.got = ''; this.stuMsg = ''; this.saved = '';
      if (l && !LessonStore.work(cls, l.id, me.no).dirty) try { localStorage.removeItem(LessonStore.workPrefix(cls, l.id) + me.no + SFX); } catch (_) {}
    }
  };
  // 서버 Lesson.js의 lsnLiveOp_와 같은 규칙
  function lessonLive(v, op) {
    const o = { notes: Object.assign({}, v.notes), show: v.show, hints: v.hints || [] };
    if (op.op === 'show') o.show = op.show || null;
    else if (op.op === 'hint') o.hints = o.hints.concat({ h: op.h, i: op.i, to: op.to, text: op.text, t: Date.now() });
    else if (op.op === 'unhint') o.hints = o.hints.filter(x => x.h !== op.h);
    else { const a = (o.notes[op.g] || []).filter(x => x !== op.i); if (op.give) a.push(op.i); if (a.length) o.notes[op.g] = a.sort((x, y) => x - y); else delete o.notes[op.g]; }
    return o;
  }
  const lessonToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  const LESSON_PASSAGE = `(가) 우리는 잊지 않으려고 기록한다고 말한다. 그러나 수첩을 펼쳐 보면 정작 다시 읽는 쪽은 많지 않다. 그렇다면 기록은 쓸모없는 일일까? 나는 기록의 가치가 다시 읽는 데보다 쓰는 순간에 있다고 생각한다.
(나) 쓰려면 골라야 한다. 하루에 본 것을 모두 적을 수는 없으니, 우리는 무엇을 남길지 정한다. 이 고르는 일은 체로 모래를 거르는 것과 비슷하다. 손에 남은 몇 알을 보고서야 내가 무엇을 찾고 있었는지 알게 된다.
(다) 물론 사진 한 장이면 충분하다는 의견도 있다. 사진은 빠르고 정확하다. 하지만 사진은 눈앞에 있던 것을 그대로 담을 뿐, 그것이 나에게 왜 중요했는지는 말해 주지 않는다. 까닭을 적는 일은 여전히 사람의 몫이다.
(라) 그러니 하루에 한 줄이라도 써 보자. 잘 쓸 필요는 없다. 한 줄을 고르는 동안 우리는 지나간 하루를 한 번 더 살고, 그 하루의 주인이 된다.`;
  const LESSON_SAMPLES = {
    activity: `제목: 기록하는 까닭
지문: ${LESSON_PASSAGE}
활동: 주장과 근거 찾기
질문: 글쓴이의 주장을 한 문장으로 쓰세요.
질문: 주장을 뒷받침하는 근거를 두 가지 찾아 쓰세요.
쪽지: 주장은 글쓴이가 읽는 이에게 받아들이게 하려는 생각이고, 근거는 그 까닭입니다. (가)의 마지막 문장과 (라)의 첫 문장을 견주어 보세요.
힌트: 글쓴이가 우리에게 하라고 하는 게 뭐야?
힌트: '왜?'라고 물었을 때 답이 되는 문장을 찾아봐.
활동: 비유의 효과 살피기
질문: (나)에서 '체로 모래를 거르는 것'은 무엇을 빗댄 말인가요?
질문: 이 비유를 쓰지 않았다면 글이 어떻게 달라졌을지 쓰세요.
쪽지: 비유는 낯선 생각을 익숙한 것에 기대어 설명합니다. '거르고 남은 몇 알'이 무엇에 해당하는지 짝을 지어 보세요.
활동: 반론 다루는 방식
질문: (다)에서 글쓴이가 예상한 반론은 무엇이고, 어떻게 답했나요?
질문: 글쓴이의 답이 충분한지 까닭을 들어 평가하세요.
쪽지: 반론을 먼저 꺼내어 인정한 뒤 한계를 짚으면 글이 더 믿음직해집니다. '물론 ~ 하지만 ~' 짜임을 찾아보세요.
활동: 짜임 정리하기
질문: (가)~(라)의 역할을 한마디씩 정리하세요.
질문: (다)를 빼면 글의 설득력이 어떻게 달라질까요?
쪽지: 문제 제기, 근거, 반론과 답, 제안. 네 역할 가운데 어디에 해당하는지 문단마다 짝지어 보세요.
활동: 다른 글과 견주기
지문: 기록은 기억을 대신하는 순간 기억을 약하게 만든다. 적어 두었다는 안심이 생각을 멈추게 하기 때문이다. 정말 중요한 것은 적지 않아도 남는다.
질문: 두 글이 기록을 보는 눈이 어떻게 다른지 쓰세요.
질문: 어느 쪽 생각에 더 가까운지 내 경험을 들어 쓰세요.
쪽지: 같은 대상을 두고 '쓰는 순간'을 보는 글과 '쓴 다음'을 보는 글입니다. 보는 시점이 다르다는 데서 출발해 보세요.
활동: 내 글로 잇기
질문: 오늘 하루에서 한 줄만 남긴다면 무엇을 남기고 싶나요?
질문: 그 한 줄을 고른 까닭을 글쓴이의 생각과 이어 쓰세요.
쪽지: 정답이 없는 활동입니다. 고른 까닭에 '나'가 드러나는지만 서로 확인해 주세요.`,
    choice: `제목: 기록하는 까닭 문제 풀이
지문: ${LESSON_PASSAGE}
활동: 1번
질문: 글쓴이의 중심 생각으로 가장 알맞은 것은?
보기: 기록은 다시 읽을 때에만 가치가 있다.
보기: 기록의 가치는 쓰는 순간에 있다.
보기: 기록은 사진으로 대신하는 것이 좋다.
보기: 기록은 하루의 일을 모두 담아야 한다.
보기: 기록은 잘 쓰는 사람에게 어울린다.
쪽지: 정답 ②. (가)의 마지막 문장에 중심 생각이 그대로 드러납니다. ①은 (가)와 반대, ③은 (다), ④는 (나), ⑤는 (라)와 어긋납니다.
활동: 2번
질문: (나)의 '체로 모래를 거르는 것'이 빗댄 것은?
보기: 기록을 다시 읽는 일
보기: 남길 것을 고르는 일
보기: 사진을 찍는 일
보기: 기록을 지우는 일
보기: 남의 기록을 베끼는 일
쪽지: 정답 ②. 바로 앞의 '이 고르는 일은'이 근거입니다.
활동: 3번
질문: (다)의 서술 방식으로 가장 알맞은 것은?
보기: 전문가의 말을 끌어와 주장을 뒷받침한다.
보기: 시간 순서에 따라 사건을 늘어놓는다.
보기: 예상되는 반론을 인정한 뒤 한계를 짚는다.
보기: 통계를 들어 문제의 심각성을 드러낸다.
보기: 낱말의 뜻을 풀이하며 논의를 시작한다.
쪽지: 정답 ③. '물론 ~ 하지만 ~'의 짜임입니다. 전문가의 말, 통계, 시간 순서, 낱말 풀이는 (다)에 없습니다.
활동: 4번
질문: 윗글의 내용과 일치하지 않는 것은?
보기: 수첩을 다시 읽는 일은 많지 않다.
보기: 본 것을 모두 적을 수는 없다.
보기: 사진은 빠르고 정확하다.
보기: 사진은 그것이 중요했던 까닭까지 알려 준다.
보기: 기록을 잘 쓸 필요는 없다.
쪽지: 정답 ④. (다)에서 사진은 까닭을 말해 주지 않는다고 했습니다.
활동: 5번
질문: (라)의 역할로 가장 알맞은 것은?
보기: 새로운 문제를 제기한다.
보기: 앞의 주장을 뒤집는다.
보기: 읽는 이에게 실천을 권하며 마무리한다.
보기: 반론을 자세히 소개한다.
보기: 낱말의 뜻을 정의한다.
쪽지: 정답 ③. '하루에 한 줄이라도 써 보자'가 실천을 권하는 말입니다.
활동: 6번
질문: 글쓴이의 생각을 실천한 사례로 가장 알맞은 것은?
보기: 여행 사진을 날짜별로 모두 저장했다.
보기: 수업 내용을 빠짐없이 받아 적었다.
보기: 친구의 일기를 읽고 감상을 말했다.
보기: 하루 중 한 장면을 골라 마음에 남은 까닭을 한 줄로 적었다.
보기: 지난 수첩을 꺼내 처음부터 다시 읽었다.
쪽지: 정답 ④. '고르는 일'(나)과 '까닭을 적는 일'(다)이 모두 들어 있습니다.`
  };

  // 줄 맨 앞의 말(제목·지문·활동·질문·보기·쪽지·힌트)로 나눈다. 힌트는 선생님만 보며 학생 기기로 보내지 않는다. 다음 말이 나올 때까지는 이어지는 내용이다.
  function parseLessonText(src) {
    const out = { title: '', passage: '', parts: [] };
    let put = null;
    const add = (obj, k, txt) => { obj[k] = txt; put = (more) => { obj[k] += '\n' + more; }; };
    String(src || '').split(/\r?\n/).forEach(line => {
      const m = line.match(/^\s*(제목|지문|활동|문제|질문|보기|쪽지|힌트)\s*[:：]\s*(.*)$/);
      if (!m) { if (put && (line.trim() || out.parts.length || out.passage)) put(line); return; }
      const [, tag, txt] = m;
      const part = out.parts[out.parts.length - 1], q = part && part.qs[part.qs.length - 1];
      if (tag === '제목') add(out, 'title', txt);
      else if (tag === '활동' || tag === '문제') { const p = { title: '', passage: '', qs: [], note: '', hints: [] }; out.parts.push(p); add(p, 'title', txt); }
      else if (tag === '지문') add(part || out, 'passage', txt);
      else if (!part) put = null;
      else if (tag === '질문') { const nq = { text: '', opts: [] }; part.qs.push(nq); add(nq, 'text', txt); }
      else if (tag === '보기') { if (!q) { put = null; return; } const i = q.opts.push(txt) - 1; put = (more) => { q.opts[i] += '\n' + more; }; }
      else if (tag === '힌트') { const i = part.hints.push(txt) - 1; put = (more) => { part.hints[i] += '\n' + more; }; }
      else add(part, 'note', txt);
    });
    const tr = (o, ...ks) => ks.forEach(k => { o[k] = o[k].trim(); });
    tr(out, 'title', 'passage');
    out.parts.forEach(p => { tr(p, 'title', 'passage', 'note'); p.hints = p.hints.map(x => x.trim()).filter(Boolean); p.qs.forEach(q => { tr(q, 'text'); q.opts = q.opts.map(x => x.trim()).filter(Boolean); }); });
    return out;
  }
  const lessonType = (p) => p.parts.length && p.parts.every(x => x.qs.length && x.qs.every(q => q.opts.length)) ? 'choice' : 'activity';
  function lessonProblem(p) {
    return !p.title ? '제목이 없습니다.' : !p.parts.length ? '활동이 없습니다.' : p.parts.some(x => !x.qs.length) ? '질문이 없는 활동이 있습니다.'
      : p.parts.some(x => x.qs.some(q => q.opts.length === 1 || q.opts.length > CIRCLED.length)) ? '보기는 2개에서 8개까지 넣어 주세요.' : '';
  }
  const lessonCount = (p) => `${lessonType(p) === 'choice' ? '문제' : '활동'} ${p.parts.length}개 · 질문 ${p.parts.reduce((a, x) => a + x.qs.length, 0)}개 · 쪽지 ${p.parts.filter(x => x.note).length}개`;
  const lessonStuNo = (s) => String(s || '').trim().split(/\s+/)[0];
  const lessonHas = (w, k) => !!(w.v[k] || '').trim();
  const lessonMine = (l, w, i) => l.parts[i].qs.every((_, q) => lessonHas(w, `${i}.${q}.mine`));
  const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧'];
  const lessonNl = (s) => escHtml(s).replace(/\n/g, '<br>');
  const lessonPart = (l, i) => i < 0 || i >= l.parts.length ? '내 정리' : l.type === 'choice' ? (l.parts[i].title || `${i + 1}번`) : `활동 ${i + 1}. ${l.parts[i].title}`;
  const lessonDone = (l, w) => l.parts.filter((_, i) => lessonMine(l, w, i)).length;
  function lessonAgo(t) {
    if (!t) return '';
    const m = Math.floor((Date.now() - t) / 60000), d = new Date(t);
    return m < 1 ? '방금' : m < 60 ? `${m}분 전` : lessonToday() === `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : `${d.getMonth() + 1}/${d.getDate()}`;
  }

  // ---------- 학생이 쓴 글 보기: 칠판과 선생님 폰이 같이 쓴다 ----------
  const lvLine = (name, text, k) => `<div class="lv-line"><small>${name}</small><div class="${text ? '' : 'none'}">${text ? lessonNl(text) : '비어 있음'}${k && text ? ` <button type="button" class="lv-hist" data-hist="${k}">과정</button>` : ''}</div></div>`;
  const lvBtn = (label, attrs) => `<button type="button" class="tool-btn lv-show" ${attrs}>${label}</button>`;
  function lessonPick(q, v) { return q.opts.length && v ? `${CIRCLED[v - 1] || v} ${q.opts[v - 1] || ''}` : v; }
  // o.tools: 폰에서만 [과정]과 [칠판에 띄우기]를 붙인다. o.only: 칠판에 띄운 활동 하나만
  // 선생님만 보는 힌트. 폰 확인 화면과 준비 화면에만 쓰고, 칠판과 학생 화면에는 넣지 않는다.
  const lessonHints = (p) => (p.hints || []).length ? `<div class="lv-hints"><b>건넬 힌트</b><ul>${p.hints.map(x => `<li>${lessonNl(x)}</li>`).join('')}</ul></div>` : '';
  // 보낸 힌트와 [거두기]
  const lessonSent = (a) => a.map(x => `<div class="lv-sent"><span><b>보낸 힌트</b> ${lessonNl(x.text)}${x.to.length > 1 ? ` <small>${x.to.length}명에게</small>` : ''}</span><button type="button" class="tool-btn" data-unhint="${escHtml(x.h)}">거두기</button></div>`).join('');
  function lessonStuHtml(l, w, no, o) {
    const v = (k) => (w.v[k] || '').trim(), t = o && o.tools, big = o && o.only != null, line = (n, x, k) => big && !x ? '' : lvLine(n, x, k), h = (k) => t ? k : '';
    const show = (i) => t ? lvBtn('힌트 쓰기', `data-hint="${no}" data-i="${i < 0 ? l.parts.length : i}"`) + lvBtn('칠판에 띄우기', `data-show="stu" data-no="${no}" data-i="${i}"`) : '';
    const sent = (i) => o && o.sent ? lessonSent(o.sent.filter(x => x.i === i && x.to.includes(no))) : '';
    const part = (p, i) => `<section><header><h4>${escHtml(lessonPart(l, i))}</h4>${show(i)}</header>${p.qs.map((q, j) => {
      const k = `${i}.${j}`, n = p.qs.length > 1 ? `${j + 1}. ` : '';
      const why = q.opts.map((_, x) => [`${k}.r${x + 1}`, CIRCLED[x]]).concat([[k + '.ev', '근거']]).filter(x => v(x[0]));
      return `<p class="lv-q">${n}${lessonNl(q.text)}</p>${line('내 답', lessonPick(q, v(k + '.mine')), h(k + '.mine'))}${why.map(x => lvLine(`까닭 ${x[1]}`, v(x[0]), h(x[0]))).join('')}${line('모둠 토의', v(k + '.talk'), h(k + '.talk'))}`;
    }).join('')}${sent(i)}${o && o.hints ? lessonHints(p) : ''}</section>`;
    const sum = `<section><header><h4>친구들을 만난 뒤 내 정리</h4>${show(-1)}</header>${lvLine('내 정리', v('sum'), h('sum'))}${sent(l.parts.length)}</section>`;
    if (o && o.only != null) return o.only < 0 ? sum : part(l.parts[o.only], o.only);
    return l.parts.map(part).join('') + sum;
  }
  // mem: [[학번 이름, 답]]. 쪽지를 받은 활동을 먼저, 그다음 누가 토의를 쓴 활동을 보인다.
  function lessonGrpHtml(l, mem, given, g, o) {
    const has = (i) => mem.some(m => l.parts[i].qs.some((_, j) => (m[1].v[`${i}.${j}.talk`] || '').trim()));
    const all = l.parts.map((_, i) => i), list = o && o.only != null ? [o.only] : all.filter(i => given.includes(i)).concat(all.filter(i => !given.includes(i) && has(i)));
    if (!list.length) return '<p class="lv-none">아직 쓴 토의 내용이 없습니다.</p>';
    return list.map(i => `<section><header><h4>${escHtml(lessonPart(l, i))}</h4>${o && o.tools ? lvBtn('힌트 쓰기', `data-hint="${mem.map(m => lessonStuNo(m[0])).join(' ')}" data-i="${i}"`) + lvBtn('칠판에 띄우기', `data-show="grp" data-g="${g}" data-i="${i}"`) : ''}</header>${l.parts[i].qs.map((q, j) => `<p class="lv-q">${l.parts[i].qs.length > 1 ? `${j + 1}. ` : ''}${lessonNl(q.text)}</p>${(() => {
      const row = mem.map(m => [escHtml(String(m[0]).replace(/^\d+\s*/, '')), (m[1].v[`${i}.${j}.talk`] || '').trim()]), wrote = row.filter(x => x[1]), none = row.filter(x => !x[1]).map(x => x[0]);
      return wrote.map((x, n) => lvLine(o && o.hide ? `학생 ${n + 1}` : x[0], x[1])).join('') + (o && o.only != null ? (wrote.length ? '' : '<p class="lv-none">아직 쓴 글이 없습니다.</p>') : none.length ? `<p class="lv-q">아직 안 씀: ${none.join(', ')}</p>` : '');
    })()}`).join('')}${o && o.hints ? lessonHints(l.parts[i]) : ''}</section>`).join('');
  }
  // 칠판에 띄운 글. 이름은 [이름 보이기]를 눌러야 나온다.
  function lessonShowHtml(l, show, workOf, all, hide) {
    if (show.kind === 'stu') return lessonStuHtml(l, workOf(show.no), show.no, { only: show.i });
    return lessonGrpHtml(l, all.filter(s => Number(l.groups[s]) === Number(show.g)).map(s => [s, workOf(lessonStuNo(s))]), [], show.g, { only: show.i, hide });
  }

  // ---------- 학생 화면 ----------
  function demoLesson(type) {
    const l = Object.assign(parseLessonText(LESSON_SAMPLES[type]), { id: 'demo-' + type, type, demo: true });
    l.groupNos = [1, 2, 3, 4, 5, 6];
    l.groups = {};
    ['2801 고은우', '2802 김예원', '2803 김태윤', '2804 류하람', '2805 박지안', '2806 송민서', '2807 신채은', '2808 오준혁'].forEach((s, i) => { l.groups[s] = (i % 6) + 1; });
    return l;
  }
  const LessonStudent = {
    root: null, cls: '', lesson: null, part: 0, side: {}, tops: {}, me: null, work: null, sig: '', composing: false, stale: false, demo: null, seen: null,
    // 선생님이 보낸 활동지가 있으면 그것, 없으면 견본
    current(cls) {
      if (LessonNet.on()) return LessonNet.lesson;
      const real = LessonStore.lesson(cls);
      if (real) return real;
      const type = GAS_PARAMS.type === 'choice' ? 'choice' : 'activity';
      if (!this.demo || this.demo.type !== type) this.demo = demoLesson(type);
      return this.demo;
    },
    mount(root, cls) {
      this.root = root; this.cls = cls; this.sig = '';
      if (!this.bound) {
        this.bound = true;
        root.addEventListener('input', (e) => this.onInput(e));
        root.addEventListener('click', (e) => this.onClick(e));
        root.addEventListener('contextmenu', (e) => { if (e.target.closest('.ls-note')) e.preventDefault(); });
        root.addEventListener('compositionstart', () => { this.composing = true; });
        root.addEventListener('compositionend', () => { this.composing = false; if (this.stale) setTimeout(() => this.refresh(), 0); });
        window.addEventListener('storage', (e) => { if (e.key === LessonStore.key(this.cls) || /^cb_lessonlive_/.test(e.key || '')) this.refresh(); });
        window.addEventListener('resize', () => this.paintNote());
        if (document.fonts) document.fonts.ready.then(() => this.paintNote());
        // 뚜껑을 닫거나 탭을 옮길 때 남은 글을 바로 보낸다.
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') LessonNet.flush(true); });
        window.addEventListener('pagehide', () => LessonNet.flush(true));
        // 쪽지가 보이는 동안은 자주 확인해 걷자마자 사라지게 하고, 인터넷이 끊기면 가린다.
        setInterval(() => {
          if (!LessonNet.on() || !this.lesson || !((LessonNet.now && LessonNet.now.notes) || {})[this.myGroup()]) return;
          if (Date.now() - LessonNet.okAt > 5000 && !this.asking) { this.asking = true; LessonNet.poll(this.cls).catch(() => {}).then(() => { this.asking = false; this.refresh(); }); }
          this.refresh();
        }, 3000);
      }
      this.refresh();
    },
    readMe() {
      const no = document.getElementById('stu-no').value.trim(), name = document.getElementById('stu-name').value.trim();
      return no && name ? { no, name } : null;
    },
    myGroup() {
      const l = this.lesson;
      if (l.demo) return 2;
      const hit = this.me && Object.keys(l.groups || {}).find(s => lessonStuNo(s) === this.me.no);
      return hit ? Number(l.groups[hit]) : 0;
    },
    // 지금 볼 수 있는 쪽지. 서버가 준 것 가운데 아직 걷지 않은 것만.
    notes(g) {
      const l = this.lesson;
      if (l.demo) return [1];
      if (!g || !this.me) return [];
      if (!LessonNet.on()) return LessonStore.live(this.cls, l.id).notes[g] || [];
      const now = LessonNet.now;
      return now && now.id === l.id ? (l.notes || []).filter(i => ((now.notes || {})[g] || []).includes(i)) : [];
    },
    hints() {
      const l = this.lesson;
      if (l.demo || !this.me) return [];
      return LessonNet.on() ? l.hints || [] : (LessonStore.live(this.cls, l.id).hints || []).filter(x => x.to.includes(this.me.no));
    },
    refresh() {
      if (!this.root) return;
      if (this.composing) { this.stale = true; return; } // 한글을 조합하는 중에 다시 그리면 글자가 깨진다
      this.stale = false;
      const lesson = this.current(this.cls), me = this.readMe();
      if (LessonNet.on()) LessonNet.fetch(this.cls, me);
      if (!lesson) {
        this.lesson = null; this.sig = ''; this.me = me;
        const msg = LessonNet.stuMsg || (!me ? '학번과 이름을 넣고 [확인]을 누르면 활동지가 열립니다.' : '활동지를 여는 중입니다.');
        this.root.innerHTML = `<section class="ls-q ls-go"><h3>${escHtml((LessonNet.now && LessonNet.now.title) || '활동지')}</h3><p>${escHtml(msg)}</p></section>`;
        return;
      }
      const changedMe = JSON.stringify(me) !== JSON.stringify(this.me) || !this.lesson || lesson.id !== this.lesson.id;
      this.lesson = lesson; this.me = me;
      if (changedMe) { this.work = me ? LessonStore.work(this.cls, lesson.id, me.no) : { v: {} }; this.seen = this.seenH = null; this.side = {}; this.tops = {}; }
      const g = this.myGroup(), notes = this.notes(g), hints = this.hints();
      this.cut = notes.length > 0 && LessonNet.on() && Date.now() - LessonNet.okAt > 20000;
      // 보던 곳을 옮기지 않고 쪽지가 온 것만 알린다.
      if (this.seen) { const news = notes.filter(i => !this.seen.includes(i)); if (news.length) showToast(`선생님 쪽지가 왔습니다: ${news.map(i => this.tab(i)).join(', ')}`); }
      this.seen = notes;
      if (this.seenH) { const news = hints.filter(x => !this.seenH.includes(x.h)); if (news.length) showToast(`선생님 힌트가 왔습니다: ${Array.from(new Set(news.map(x => this.tab(x.i)))).join(', ')}`); }
      this.seenH = hints.map(x => x.h);
      if (this.part > lesson.parts.length || (this.onId && this.onId !== lesson.id)) this.part = 0; // 활동지가 바뀌면 처음 활동부터
      this.onId = lesson.id;
      const sig = JSON.stringify([lesson.id, lesson.rev, lesson.title, lesson.passage, lesson.parts, me, g, notes, hints, this.cut, this.part, this.side[this.part]]);
      if (sig === this.sig) return;
      this.sig = sig;
      this.draw(g, notes);
    },
    tab(i) { const l = this.lesson; return i === l.parts.length ? '내 정리' : l.type === 'choice' ? (l.parts[i].title || `${i + 1}번`) : `활동 ${i + 1}`; },
    save() {
      if (!this.me) return;
      this.work.who = `${this.me.no} ${this.me.name}`;
      this.work.at = Date.now();
      if (LessonNet.on()) this.work.dirty = 1;
      if (!LessonStore.saveWork(this.cls, this.lesson.id, this.me.no, this.work)) showToast('저장하지 못했습니다');
      if (LessonNet.on()) LessonNet.queue(this.cls, this.lesson.id, this.me);
    },
    field(k, ph, rows) {
      return `<textarea class="stu-field" data-k="${k}" rows="${rows || 3}" placeholder="${escHtml(ph)}" ${this.me ? '' : 'readonly'}>${escHtml(this.work.v[k] || '')}</textarea>`;
    },
    // 나에게 온 힌트. 답 칸 바로 위에 둔다.
    hintBox(i) {
      const a = this.hints().filter(x => x.i === i);
      return a.length ? `<div class="ls-note ls-hint"><b>선생님 힌트</b>${a.map(x => `<p>${lessonNl(x.text)}</p>`).join('')}</div>` : '';
    },
    drawPart(pi, notes) {
      const p = this.lesson.parts[pi], W = this.work;
      let h = this.hintBox(pi);
      if (notes.includes(pi)) h += this.cut ? '<div class="ls-note wait">인터넷이 끊겨 쪽지를 가렸습니다. 이어지면 다시 나옵니다.</div>' : `<div class="ls-note"><b>선생님 쪽지</b><canvas data-note="${pi}" role="img" aria-label="선생님 쪽지"></canvas></div>`;
      p.qs.forEach((q, qi) => {
        const k = `${pi}.${qi}`, mine = W.v[k + '.mine'] || '';
        h += `<section class="ls-q"><h4>${p.qs.length > 1 ? `${qi + 1}. ` : ''}${lessonNl(q.text)}</h4>`;
        if (q.opts.length) {
          h += `<div class="ls-opts">${q.opts.map((o, i) => `<button type="button" class="stu-btn opt ${mine === String(i + 1) ? 'on' : ''}" data-pick="${k}.mine" data-v="${i + 1}" aria-pressed="${mine === String(i + 1)}" ${this.me ? '' : 'disabled'}>${CIRCLED[i]} ${lessonNl(o)}</button>`).join('')}</div>
            <div class="ls-why"><b>보기마다 맞거나 틀린 까닭</b>${q.opts.map((o, i) => `<label>${CIRCLED[i]} ${this.field(`${k}.r${i + 1}`, '까닭', 1)}</label>`).join('')}<label>근거 ${this.field(k + '.ev', '지문에서 찾은 근거', 1)}</label></div>`;
        } else h += `<div class="ls-lv"><b>내 답</b>${this.field(k + '.mine', '혼자 생각한 답', 4)}</div>`;
        h += `<div class="ls-lv"><b>모둠 토의</b>${this.field(k + '.talk', '모둠에서 토의한 내용', 3)}</div></section>`;
      });
      return h;
    },
    // 내 정리 옆에 두는 내 글. 활동 이름을 누르면 그 활동으로 간다.
    mineAll() {
      const l = this.lesson, v = (k) => (this.work.v[k] || '').trim(), row = (n, t) => t ? `<small>${n}</small><p>${lessonNl(t)}</p>` : '';
      const a = l.parts.map((p, i) => [i, p.qs.map((q, j) => { const t = row('내 답', lessonPick(q, v(`${i}.${j}.mine`))) + row('모둠 토의', v(`${i}.${j}.talk`)); return t && p.qs.length > 1 ? `<p class="q">${j + 1}. ${lessonNl(q.text)}</p>${t}` : t; }).join('')]).filter(x => x[1]);
      return `<div class="ls-text ls-mine"><b>내가 쓴 글</b>${a.length ? a.map(x => `<section><button type="button" data-part="${x[0]}">${escHtml(lessonPart(l, x[0]))}</button>${x[1]}</section>`).join('') : '<p>아직 쓴 글이 없습니다.</p>'}</div>`;
    },
    // 쪽지는 글자가 아니라 그림으로 그려 선택하거나 복사할 수 없게 하고, 바탕에 이름을 옅게 깐다.
    paintNote() {
      if (!this.root || !this.lesson) return;
      this.root.querySelectorAll('canvas[data-note]').forEach(c => {
        const w = Math.floor(c.parentNode.clientWidth - 32); if (w < 60) return;
        const text = this.lesson.parts[Number(c.dataset.note)].note || '이 활동에는 쪽지가 없습니다.';
        const css = getComputedStyle(c.parentNode), font = `17px ${css.fontFamily}`, lh = 28, x = c.getContext('2d'), lines = [];
        x.font = font;
        text.split('\n').forEach(par => {
          let line = '';
          par.split(/(\s+)/).forEach(word => {
            if (x.measureText(line + word).width <= w) { line += word; return; }
            if (line.trim()) { lines.push(line); line = ''; }
            for (const ch of word.trimStart()) { if (x.measureText(line + ch).width > w) { lines.push(line); line = ''; } line += ch; }
          });
          lines.push(line);
        });
        const h = lines.length * lh + 6, r = window.devicePixelRatio || 1;
        c.width = w * r; c.height = h * r; c.style.width = w + 'px'; c.style.height = h + 'px';
        x.scale(r, r); x.font = font; x.fillStyle = css.color; x.textBaseline = 'middle';
        x.save(); x.globalAlpha = 0.055; x.font = `600 15px ${css.fontFamily}`;
        const mark = this.me ? `${this.me.no} ${this.me.name}` : '견본';
        for (let yy = 14, n = 0; yy < h; yy += 34, n++) for (let xx = n % 2 ? 60 : 0; xx < w; xx += 150) x.fillText(mark, xx, yy);
        x.restore();
        lines.forEach((t, i) => x.fillText(t, 0, i * lh + lh / 2 + 2));
      });
    },
    draw(g, notes) {
      const l = this.lesson, act = document.activeElement;
      const keep = act && this.root.contains(act) ? { k: act.dataset.k, s: act.selectionStart, e: act.selectionEnd } : null;
      const oldQ = this.root.querySelector('.ls-work'), oldP = this.root.querySelector('.ls-text');
      const samePart = this.drawn === this.part, top = oldQ ? oldQ.scrollTop : 0;
      if (oldP && this.drawnSide) this.tops[this.drawnSide] = oldP.scrollTop;
      this.drawn = this.part;
      // 활동에 따로 읽을 글이 있어도 본문은 언제나 볼 수 있다. 내 정리에서는 앞에 쓴 내 글을 옆에 둔다.
      const isSum = this.part === l.parts.length, p = l.parts[this.part], two = !isSum && !!p.passage && !!l.passage, side = two && this.side[this.part] !== 'main' ? 'part' : 'main';
      const passage = isSum ? '' : side === 'part' || !l.passage ? p.passage : l.passage;
      this.drawnSide = isSum ? 'sum' : side === 'main' && l.passage ? 'main' : 'p' + this.part;
      const read = isSum ? this.mineAll() : !passage ? '' : two ? `<div class="ls-read"><div class="ls-sw" role="group" aria-label="읽을 글">${[['part', '활동 글'], ['main', `본문 · ${l.title}`]].map(x => `<button type="button" data-side="${x[0]}" class="${x[0] === side ? 'on' : ''}" aria-pressed="${x[0] === side}">${escHtml(x[1])}</button>`).join('')}</div><div class="ls-text">${lessonNl(passage)}</div></div>` : `<div class="ls-text">${lessonNl(passage)}</div>`;
      const guide = !this.me ? '학번과 이름을 넣고 [확인]을 누르면 쓸 수 있습니다.' : '';
      this.root.innerHTML = `<div class="ls-top"><b class="ls-title">${escHtml(l.title || '활동지')}</b>${g ? `<b class="ls-grp">${g}모둠</b>` : ''}${LessonNet.on() && this.me ? `<small id="ls-saved" class="${LessonNet.bad ? 'bad' : ''}" role="status">${escHtml(LessonNet.saved)}</small>` : ''}</div>
        ${guide || l.demo ? `<div class="ls-guide">${guide}${l.demo ? ' <small>견본입니다.</small>' : ''}</div>` : ''}
        <div class="ls-tabs">${l.parts.concat(0).map((x, i) => `<button type="button" data-part="${i}" class="${i === this.part ? 'on' : ''}" aria-pressed="${i === this.part}"><span>${escHtml(this.tab(i))}</span>${notes.includes(i) ? '<small class="nt">쪽지</small>' : ''}${this.hints().some(x => x.i === i) ? '<small>힌트</small>' : ''}<i class="${this.mark(i)}"></i></button>`).join('')}</div>
        <div class="ls-body ${read ? '' : 'solo'} ${isSum ? 'sum' : ''}">${read}<div class="ls-work">${isSum
          ? `${this.hintBox(l.parts.length)}<section class="ls-q"><h3>친구들을 만난 뒤 내 정리</h3>${this.field('sum', '친구들과 설명을 주고받고 나서 알게 된 것을 내 말로 정리하세요', 12)}</section><button type="button" class="tool-btn ls-thx" ${document.querySelector('#stu-tabs [data-smode=comm]').style.display === 'none' ? 'hidden' : ''}>도움이 된 친구에게 한마디</button>`
          : `${l.type === 'choice' ? '' : `<h3>${escHtml(p.title)}</h3>`}${this.drawPart(this.part, notes)}`}</div></div>`;
      const nq = this.root.querySelector('.ls-work'), np = this.root.querySelector('.ls-text');
      this.paintNote();
      if (samePart) nq.scrollTop = top;
      if (np) np.scrollTop = this.tops[this.drawnSide] || 0;
      if (keep && keep.k) {
        const el = Array.from(this.root.querySelectorAll('[data-k]')).find(x => x.dataset.k === keep.k);
        if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.s, keep.e); } catch (_) {} }
      }
    },
    // 활동 이름 옆 표시: 다 썼으면 full, 쓰는 중이면 half
    mark(i) { return this.has(i) ? 'full' : Object.keys(this.work.v).some(k => k.indexOf(i + '.') === 0 && lessonHas(this.work, k)) ? 'half' : ''; },
    has(i) { return i === this.lesson.parts.length ? lessonHas(this.work, 'sum') : lessonMine(this.lesson, this.work, i); },
    redraw() { this.sig = ''; this.refresh(); },
    onInput(e) {
      const k = e.target.dataset.k;
      if (!this.me || !this.lesson || !k) return;
      this.work.v[k] = e.target.value;
      this.save();
      const dot = this.root.querySelector(`.ls-tabs [data-part="${this.part}"] i`);
      if (dot) dot.className = this.mark(this.part);
    },
    onClick(e) {
      const b = e.target.closest('button');
      if (!b) { if (!this.me && e.target.matches('textarea')) document.getElementById('stu-me-no').focus(); return; }
      if (b.classList.contains('ls-thx')) document.querySelector('#stu-tabs [data-smode=comm]').click();
      else if (b.dataset.part) { this.part = Number(b.dataset.part); this.refresh(); }
      else if (b.dataset.side) { this.side[this.part] = b.dataset.side; this.refresh(); }
      else if (b.dataset.pick) { this.work.v[b.dataset.pick] = b.dataset.v; this.save(); this.redraw(); }
    }
  };

  // 모둠마다 쪽지를 주고 걷는 단추. 칠판과 폰이 같이 쓴다.
  // look: 폰에서는 누르면 내용이 먼저 보이고(data-sel), 거기서 준다. 칠판은 반 전체가 보므로 번호만 있고 바로 준다.
  const lessonNoteBtns = (l, live, g, look) => `<div class="lb-parts"><small>쪽지</small>${l.parts.map((p, i) => { const on = (live.notes[g] || []).includes(i); return `<button type="button" class="${on ? 'on' : ''} ${look === `n${g}.${i}` ? 'look' : ''}" ${look == null ? `aria-pressed="${on}" aria-label="${g}모둠 ${escHtml(lessonPart(l, i))} 쪽지 ${on ? '걷기' : '주기'}" data-note-g="${g}" data-i="${i}"` : `aria-label="${g}모둠 ${escHtml(lessonPart(l, i))} 쪽지 보기${on ? ' (준 쪽지)' : ''}" data-sel="n${g}.${i}"`} ${p.note ? '' : 'disabled title="적어 둔 쪽지가 없습니다"'}>${i + 1}</button>`; }).join('')}</div>`;

  // ---------- 칠판 창: 고르기, 쪽지, 얼마나 썼는지 ----------
  // 반 전체가 보는 화면이라 학생이 쓴 글은 여기서 열리지 않는다. 글은 선생님 화면(LessonCheck)에서 보고, 거기서 띄운 것만 나온다.
  const LessonBoard = {
    cls: '', sig: '', shown: '', names: false,
    init() {
      const body = document.getElementById('lesson-body');
      if (!body) return;
      this.body = body;
      if (!TRIAL) document.querySelectorAll('[data-lb=fill]').forEach(x => x.remove()); // 시험용
      this.modal = document.getElementById('lesson-view-modal');
      document.getElementById('w-lesson').addEventListener('click', (e) => this.onClick(e));
      this.modal.addEventListener('click', (e) => this.onClick(e));
      window.addEventListener('storage', (e) => { if (/^cb_lesson/.test(e.key || '')) this.tick(); });
      setInterval(() => this.tick(), 1000);
      setTimeout(() => LessonNet.flushRec(), 3000); // 지난번에 못 보낸 기록
      document.getElementById('btn-open-prep').addEventListener('click', () => window.open(`${location.pathname}?mode=prep`, '_blank', 'noopener'));
      this.tick();
    },
    roster() { return getActiveRosterList(); },
    tick() {
      const box = document.getElementById('student-mode-root');
      if ((box && box.classList.contains('open')) || !document.getElementById('prep-root').hidden || document.getElementById('check-root')) return;
      this.cls = state.selectedClass;
      const net = LessonNet.on();
      if (net && !LessonNet.opened[this.cls]) { LessonNet.opened[this.cls] = 0; if (Date.now() - (this.openAt || 0) > 8000 || this.openCls !== this.cls) { this.openAt = Date.now(); this.openCls = this.cls; LessonNet.open(this.cls); } }
      // 선생님 화면이 칠판과 같은 모니터에 놓였는지 알 수 있게 이 창의 자리를 적어 둔다.
      if (document.visibilityState === 'visible') LessonStore.write('cb_boardscreen' + SFX, { at: Date.now(), s: lessonScreen() });
      const l = LessonStore.lesson(this.cls), cfg = state.widgets['w-lesson'], vis = cfg && cfg.visible;
      if (net && l && LessonNet.opened[this.cls]) {
        const live = l.day && l.day.date === lessonToday(); // 창을 닫아 두어도 폰에서 띄운 글은 받는다
        if ((vis || live) && Date.now() - (this.pullAt || 0) > 4000) { this.pullAt = Date.now(); LessonNet.pull(this.cls, l, this.roster()); }
        if (l.day && l.day.date === lessonToday() && Date.now() - (this.tidyAt || 0) > 600000) { this.tidyAt = Date.now(); LessonNet.tidy(this.cls, l, this.roster()); }
      }
      const groups = {}, all = this.roster();
      all.forEach(s => { const g = Number(state.groupAssignments[this.cls + '_' + s] || 0); if (g) groups[s] = g; });
      const at = this.groupAt(groups, l), ready = !net || LessonNet.opened[this.cls] === 2;
      if (l && all.length) {
        const nos = getClassGroupNumbers(all), same = JSON.stringify([groups, nos, all]) === JSON.stringify([l.groups, l.groupNos, l.roster]);
        if ((!same || (this.owe === this.cls && ready)) && !this.takeGroups(l, all, groups, at)) {
          l.groups = groups; l.groupNos = nos; l.roster = all; l.gAt = at;
          // 서버 것을 받기 전에는 이 컴퓨터에만 적어 두었다가, 받은 뒤에 견주어 보낸다
          if (ready) { this.owe = ''; LessonStore.saveLesson(this.cls, l); } else { this.owe = this.cls; LessonStore.write(LessonStore.key(this.cls), l); }
        }
      }
      if (vis) this.draw(l);
      this.showUp(l);
    },
    // 이 컴퓨터에서 모둠을 마지막으로 바꾼 때. 0은 한 번도 짜지 않음, 1은 언제인지 모름
    // 컴퓨터마다 시계가 조금씩 달라도 나중에 한 일이 이기게, 지금 아는 때보다는 늘 뒤로 적는다.
    groupAt(groups, l) {
      const k = `cb_groupmark_${this.cls}${SFX}`, sig = JSON.stringify(Object.keys(groups).sort().map(s => [s, groups[s]])), m = LessonStore.read(k);
      if (m && m.sig === sig) return m.at;
      const at = m ? Math.max(Date.now(), ((l && l.gAt) || 0) + 1) : sig === '[]' ? 0 : 1;
      LessonStore.write(k, { sig, at });
      return at;
    },
    // 교실마다 컴퓨터가 다르다. 다른 컴퓨터에서 나중에 짠 모둠이 있으면 빈 모둠으로 덮지 않고 그것을 가져온다.
    takeGroups(l, all, groups, at) {
      const has = all.filter(s => l.groups && l.groups[s]);
      if (!has.length || ((l.gAt || 0) <= at && at !== 0)) return false;
      all.forEach(s => { const k = `${this.cls}_${s}`; if (l.groups[s]) state.groupAssignments[k] = l.groups[s]; else delete state.groupAssignments[k]; });
      const used = has.map(s => l.groups[s]);
      if (!state.extraGroups) state.extraGroups = {};
      state.extraGroups[this.cls] = (l.groupNos || []).filter(n => !used.includes(n));
      const now = {}; has.forEach(s => { now[s] = l.groups[s]; });
      LessonStore.write(`cb_groupmark_${this.cls}${SFX}`, { sig: JSON.stringify(Object.keys(now).sort().map(s => [s, now[s]])), at: l.gAt || 1 });
      persistLocal(); renderRoster();
      return true;
    },
    draw(l) {
      const works = {}, live = l ? LessonStore.live(this.cls, l.id) : null, all = this.roster();
      if (l) all.forEach(s => { works[s] = LessonStore.work(this.cls, l.id, lessonStuNo(s)); });
      const lib = LessonStore.library(), ls = JSON.stringify([lib, l && l.id, this.cls]);
      if (ls !== this.libSig) {
        this.libSig = ls;
        document.getElementById('lesson-pick').innerHTML = lib.map(it => {
          const p = parseLessonText(it.src), bad = lessonProblem(p), on = !!l && l.id === it.id, past = !on && LessonStore.read(LessonStore.pastKey(this.cls, it.id));
          return `<button type="button" class="tool-btn ${on ? 'active' : ''}" data-lb="start" data-id="${it.id}" ${bad ? 'disabled' : ''}><b>${escHtml(p.title || '제목 없음')}</b><small>${on ? '지금 하는 중' : bad || (past ? '이어서 하기' : lessonCount(p))}</small></button>`;
        }).join('') || '<span class="note">준비한 활동지가 없습니다.</span>';
      }
      const sig = JSON.stringify([this.cls, l, live && live.notes, works, LessonNet.boardMsg, all.map(s => state.studentStage[`${this.cls}_${s}`] || 0), state.studentStageCount, l && l.groupNos.map(g => state.groupStage[`${this.cls}_G${g}`] || 0), state.groupStageCount]);
      if (sig === this.sig) return;
      this.sig = sig;
      const fb = document.querySelector('#w-lesson [data-lb=fill]'); if (fb) fb.hidden = LessonNet.on();
      document.getElementById('lesson-sub').textContent = l ? l.title : '';
      if (!l) { this.body.innerHTML = '<div class="note">[활동지 고르기]에서 오늘 쓸 활동지를 고르면 학생 화면에 바로 열립니다.</div>'; return; }
      const maxSt = Math.max(1, Number(state.studentStageCount || state.stageCount) || 3), st = (s) => state.studentStage[`${this.cls}_${s}`] || 0;
      const gMax = Math.max(1, Number(state.groupStageCount || state.stageCount) || 3), gst = (g) => state.groupStage[`${this.cls}_G${g}`] || 0;
      const chips = (a) => `<div class="lb-mem">${a.map(s => { const n = lessonDone(l, works[s]); return `<button type="button" class="lb-stu ${n >= l.parts.length ? 'full' : ''}" data-lb="stage" data-s="${escHtml(s)}" aria-label="${escHtml(s)} ${st(s) || '아직'} 단계">${stuHtml(s)}${st(s) ? `<i class="lb-st">${st(s) >= maxSt ? '완료' : `${st(s)}단계`}</i>` : ''}<em>${n}/${l.parts.length}</em></button>`; }).join('')}</div>`;
      const loose = all.filter(s => !l.groups[s]);
      this.body.innerHTML = `${LessonNet.boardMsg ? `<div class="note lb-bad" role="status">${escHtml(LessonNet.boardMsg)}</div>` : ''}
        <div class="lb-prog">${l.parts.map((p, i) => `<span>${l.type === 'choice' ? escHtml(p.title || `${i + 1}번`) : `활동 ${i + 1}`} <b>${all.filter(s => lessonMine(l, works[s], i)).length}</b>/${all.length}명${l.type === 'choice' || !p.title ? '' : `<small>${escHtml(p.title)}</small>`}</span>`.replace('<span>', `<span style="--p:${all.length ? Math.round(all.filter(s => lessonMine(l, works[s], i)).length / all.length * 100) : 0}%">`)).join('')}</div>
        ${l.groupNos.map(g => `<div class="lb-row"><b><button type="button" class="lb-grp" data-lb="gstage" data-g="${g}">${g}모둠${gst(g) ? `<i class="lb-st">${gst(g) >= gMax ? '완료' : `${gst(g)}단계`}</i>` : ''}</button></b>${lessonNoteBtns(l, live, g)}${chips(all.filter(s => l.groups[s] === g))}</div>`).join('')}
        ${loose.length ? `<div class="lb-row"><b>${l.groupNos.length ? '모둠 없음' : '전체'}</b>${chips(loose)}</div>` : ''}
        <div class="note">${l.groupNos.length ? '모둠이나 이름을 누르면 단계가 오릅니다. 쪽지 번호를 누르면 그 모둠에 주고, 다시 누르면 걷습니다.' : '이름을 누르면 단계가 오릅니다. 모둠은 [활동] 창에서 짜면 여기에 바로 나옵니다.'}</div>`;
    },
    start(id) {
      const it = LessonStore.library().find(x => x.id === id); if (!it) return;
      if (LessonNet.on() && LessonNet.opened[this.cls] === 1) { showToast('지난 기록을 받는 중입니다. 잠시 뒤 다시 눌러 주세요'); return; }
      const p = parseLessonText(it.src), now = LessonStore.lesson(this.cls);
      if (now && now.id !== id) { LessonStore.write(LessonStore.pastKey(this.cls, now.id), now); LessonNet.tidy(this.cls, now, this.roster(), true); }
      const base = now && now.id === id ? now : LessonStore.read(LessonStore.pastKey(this.cls, id));
      const l = Object.assign({ id, groups: {}, groupNos: [], roster: this.roster() }, p, { type: lessonType(p), openAt: Date.now(), at: (now && now.at) || 0 });
      this.touch(l);
      LessonStore.saveLesson(this.cls, l);
      setWidgetPan(document.getElementById('w-lesson'), null);
      showToast(`${this.cls}반: ${p.title}${base ? ' 이어서' : ''} 시작`);
      this.tick();
    },
    // 오늘 몇 교시에 이 활동지를 다뤘는지. 수업기록의 날짜와 교시가 된다.
    touch(l) { l.day = { date: lessonToday(), period: state.selectedPeriod || '' }; clearTimeout(this.tt); const cls = this.cls; if (LessonNet.on()) this.tt = setTimeout(() => { this.tidyAt = Date.now(); LessonNet.tidy(cls, l, this.roster()); }, 4000); },
    async live(l, op) {
      const cls = this.cls, before = LessonStore.live(cls, l.id);
      LessonStore.saveLive(cls, l.id, lessonLive(before, op)); this.tick();
      const v = await LessonNet.op(cls, l.id, op, before);
      if (v) { LessonStore.saveLive(cls, l.id, v); this.tick(); }
    },
    open(title, html, mode) {
      this.mode = mode;
      this.modal.classList.toggle('lv-big', mode === 'show');
      document.getElementById('lesson-view-title').textContent = title;
      document.getElementById('lesson-view-body').innerHTML = html;
      this.modal.classList.add('open');
    },
    // 폰에서 띄운 글. 쓰는 중이면 따라 바뀐다.
    showUp(l) {
      const show = l && LessonStore.live(this.cls, l.id).show;
      if (!show || (show.kind === 'stu' ? !show.no : !show.g)) { if (this.mode === 'show') { this.modal.classList.remove('open'); this.mode = ''; } this.shown = ''; this.names = false; return; }
      const who = show.kind === 'grp' ? `${show.g}모둠` : this.roster().find(s => lessonStuNo(s) === String(show.no)) || show.no;
      const html = lessonShowHtml(l, show, (no) => LessonStore.work(this.cls, l.id, no), this.roster(), !this.names);
      const at = JSON.stringify([show, html, this.names]);
      if (at === this.shown && this.mode === 'show') return;
      if (this.shown && JSON.parse(this.shown)[0] && JSON.stringify(JSON.parse(this.shown)[0]) !== JSON.stringify(show)) { this.names = false; this.shown = ''; this.showUp(l); return; }
      this.shown = at;
      this.open(this.names ? who : show.kind === 'grp' ? '모둠 토의' : '친구의 글', `${html}<div class="p-g"><button type="button" class="tool-btn" data-lb="names">${this.names ? '이름 가리기' : '이름 보이기'}</button></div>`, 'show');
    },
    onClick(e) {
      const l = LessonStore.lesson(this.cls), nb = e.target.closest('[data-note-g]');
      if (nb) { this.touch(l); LessonStore.saveLesson(this.cls, l); this.live(l, { op: 'note', g: Number(nb.dataset.noteG), i: Number(nb.dataset.i), give: nb.getAttribute('aria-pressed') !== 'true' }); return; }
      const b = e.target.closest('[data-lb]');
      if (!b) return;
      const act = b.dataset.lb;
      if (act === 'close') { this.modal.classList.remove('open'); if (this.mode === 'show' && l) this.live(l, { op: 'show', show: null }); this.mode = ''; return; }
      if (act === 'start') { this.start(b.dataset.id); return; }
      if (act === 'check') { window.open(`${location.pathname}?mode=check&cls=${encodeURIComponent(this.cls)}`, 'cl-check', 'popup,width=1180,height=800'); return; }
      if (act === 'open') { window.open(`${location.pathname}?mode=student&cls=${encodeURIComponent(this.cls)}`, '_blank', 'noopener'); return; }
      if (!l) { showToast('먼저 활동지를 골라 주세요'); return; }
      if (act === 'names') { this.names = !this.names; this.tick(); }
      else if (act === 'gstage') { stepGroupStage(Number(b.dataset.g)); this.tick(); }
      else if (act === 'stage') { stepStage(b.dataset.s); this.tick(); }
      else if (act === 'fill') { this.fill(l); this.sig = ''; this.tick(); }
    },
    // 시험판에서 창을 채워 보기 위한 가짜 답. 이미 쓴 답은 건드리지 않는다.
    fill(l) {
      const said = ['글에서 까닭을 찾아 한 문장으로 적었다.', '비슷한 말이 되풀이되어 뜻이 더 강해진다고 생각한다.', '잘 모르겠다', '앞 문단과 이어 보니 글쓴이가 하고 싶은 말이 보였다. 그래서 이 부분이 중요하다고 생각한다.', '고른 까닭을 내 경험과 이어 보았다.'];
      this.roster().forEach((s, n) => {
        const no = lessonStuNo(s), w = LessonStore.work(this.cls, l.id, no);
        if (Object.keys(w.v).length) return;
        l.parts.forEach((p, i) => {
          if (n % 4 === 3 && i > 3) return;
          p.qs.forEach((q, j) => { const k = `${i}.${j}`; w.v[k + '.mine'] = q.opts.length ? String(((n + i) % q.opts.length) + 1) : said[(n + i * 2 + j) % said.length]; if (i === l.groups[s] - 1) w.v[k + '.talk'] = '모둠에서 이야기한 것: 서로 다르게 읽은 곳을 견주어 하나로 정리했다.'; });
        });
        if (n % 4 !== 3) w.v.sum = ['친구 설명을 듣고 처음 생각을 바꾸었다.', '내가 놓친 부분을 알게 되었다.', '까닭까지 말하니 더 잘 이해되었다.'][n % 3];
        w.who = s; w.at = Date.now();
        LessonStore.saveWork(this.cls, l.id, no, w);
      });
    }
  };

  // ---------- 선생님 화면 (?mode=check): 폰과 교탁 PC가 같이 쓴다 ----------
  // 칠판과 같은 토큰이 이 브라우저에 있어야 열린다. 글은 이 기기에 저장하지 않는다.
  // 활동 하나를 고르면 반 전체의 답을 훑고, 여러 명을 골라 힌트를 보낸다.
  const lessonScreen = () => [screen.availLeft || 0, screen.availTop || 0, screen.width, screen.height].join(',');
  const LessonCheck = {
    cls: '', d: null, tab: 0, sel: null, picks: [], hi: 0, hist: {}, msg: '', order: [],
    // host: 폰 리모컨의 [활동지] 탭 안에서 연다. 그때는 칠판이 연 반을 따라간다.
    init(host) {
      this.root = document.createElement('div');
      this.root.id = 'check-root';
      this.root.classList.toggle('in-remote', !!host);
      (host || document.body).appendChild(this.root);
      if (!host) document.title = '선생님 화면 - 클래스로그';
      this.root.innerHTML = `<div class="ck-top"><select id="ck-cls" class="tool-btn" aria-label="반"></select><b id="ck-title"></b><small id="ck-at" role="status"></small><button type="button" class="tool-btn" data-ck="reload">새로고침</button></div>
        <div id="ck-lock" hidden></div><div id="ck-tabs"></div><div class="ck-cols"><div id="ck-list"></div><div id="ck-view"></div></div>
        <form id="ck-send" hidden><div class="ck-to"><b id="ck-who"></b><button type="button" class="tool-btn" data-ck="none">고르기 취소</button></div><div id="ck-ready"></div><div class="ck-write"><textarea id="ck-text" class="stu-field" rows="2" maxlength="300" aria-label="힌트" placeholder="힌트 한 줄"></textarea><button class="tool-btn go">보내기</button></div></form>`;
      const $ = this.$ = (x) => this.root.querySelector(x);
      this.list = $('#ck-list'); this.view = $('#ck-view'); this.text = $('#ck-text');
      try { this.cls = GAS_PARAMS.cls || localStorage.getItem('cb_lessoncheck' + SFX) || ''; } catch (_) {}
      this.root.addEventListener('click', (e) => this.onClick(e));
      ['pointerdown', 'wheel', 'touchmove', 'keydown'].forEach(n => this.root.addEventListener(n, () => { this.handAt = Date.now(); }, { passive: true }));
      $('#ck-send').addEventListener('submit', (e) => { e.preventDefault(); this.send(); });
      this.text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && this.pc) { e.preventDefault(); this.send(); } });
      $('#ck-cls').addEventListener('change', (e) => this.turn(e.target.value));
      window.addEventListener('popstate', () => { this.sel = null; this.draw(); });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.load(); });
      setInterval(() => { if (document.visibilityState === 'visible' && (!host || host.offsetParent)) this.load(); }, 6000);
      // 교탁 PC(윈도우)는 화면이 칠판에 그대로 나올 수 있다. 바뀌면 바로 가린다.
      this.pc = /Windows/.test(navigator.userAgent);
      if (this.pc) { const look = () => { const w = this.why(); if (w !== this.lock) { this.lock = w; this.draw(); } }; if (screen.addEventListener) screen.addEventListener('change', look); setInterval(look, 400); this.lock = this.why(); }
      this.draw(); this.load();
    },
    // 글을 가려야 하는 까닭. 복제: 모니터가 하나로 잡힌다. 같은 자리: 확장이지만 이 창이 칠판 창과 같은 모니터에 있다.
    why() {
      if (!screen.isExtended) return this.seeAnyway ? '' : 'one';
      this.seeAnyway = false;
      const b = LessonStore.read('cb_boardscreen' + SFX);
      return b && Date.now() - b.at < 15000 && b.s === lessonScreen() ? 'same' : '';
    },
    async load() {
      if (TRIAL && !LessonNet.on()) return this.loadHere();
      if (!LessonNet.on()) { this.msg = '이 브라우저에 접속 토큰이 없습니다. 이 기기에서 칠판 화면을 열어 [설정]에 토큰을 넣은 뒤 다시 여세요.'; this.draw(); return; }
      if (this.busy) { this.again = true; return; }
      this.busy = true;
      const cls = this.cls, seq = LessonNet.liveSeq;
      try {
        const r = await LessonNet.asTeacher('lesson_check', cls, {});
        if (cls === this.cls) {
          this.classes = r.classes || [];
          if (!this.cls && this.classes.length) { this.cls = this.classes[0]; this.again = true; }
          if (seq !== LessonNet.liveSeq && this.d) { r.live = this.d.live; r.bank = this.d.bank; }
          if (!this.d || !this.d.lesson || !r.lesson || this.d.lesson.id !== r.lesson.id) { this.tab = 0; this.picks = []; this.order = []; }
          this.d = r; this.at = Date.now(); this.msg = ''; this.ask = false;
          if (this.typed) { this.typed = false; persistLocal(); }
        }
      } catch (e) { this.msg = e._fromServer ? e.message : '서버에 닿지 않습니다. 다시 잇는 중입니다.'; this.ask = /교사 코드가 일치/.test(this.msg); if (this.ask) this.d = null; }
      this.busy = false;
      this.draw();
      if (this.again) { this.again = false; this.load(); }
    },
    // 시험판은 서버 없이 같은 브라우저의 칠판·학생 탭과 이어진다
    loadHere() {
      const c = Object.keys(state.rosters || {}), cls = this.cls = this.cls || c[0], l = LessonStore.lesson(cls), works = {};
      if (l) (l.roster || []).forEach(s => { const no = lessonStuNo(s); works[no] = LessonStore.work(cls, l.id, no); });
      this.classes = c; if (!this.d || !this.d.lesson || !l || this.d.lesson.id !== l.id) { this.tab = 0; this.picks = []; this.order = []; }
      this.d = { lesson: l, works, live: l ? LessonStore.live(cls, l.id) : { notes: {}, show: null }, bank: (this.d && this.d.bank) || [] };
      this.at = Date.now(); this.msg = ''; this.draw();
    },
    turn(cls) { this.cls = cls; try { localStorage.setItem('cb_lessoncheck' + SFX, cls); } catch (_) {} this.d = null; this.tab = 0; this.picks = []; this.text.value = ''; this.order = []; this.pick(null); this.load(); },
    work(no) { return (this.d.works || {})[no] || { v: {} }; },
    all() { const l = this.d && this.d.lesson; return l ? l.roster || Object.keys(l.groups) : []; },
    hints() { return (this.d && this.d.live.hints) || []; },
    label(i) { const l = this.d.lesson; return i >= l.parts.length ? '내 정리' : l.type === 'choice' ? l.parts[i].title || `${i + 1}번` : `활동 ${i + 1}`; },
    put(el, key, html) { if (this[key] === html) return false; this[key] = html; el.innerHTML = html; return true; },
    // 활동 하나에 쓴 답을 짧게
    brief(w, i) {
      const l = this.d.lesson, v = (k) => (w.v[k] || '').trim();
      if (i >= l.parts.length) return lessonNl(v('sum'));
      const p = l.parts[i];
      return p.qs.map((q, j) => {
        const k = `${i}.${j}`, a = lessonPick(q, v(k + '.mine')), why = q.opts.map((_, x) => [CIRCLED[x], v(`${k}.r${x + 1}`)]).concat([['근거', v(k + '.ev')]]).filter(x => x[1]);
        const one = [a && lessonNl(a)].concat(why.map(x => `<small>${x[0]} ${lessonNl(x[1])}</small>`)).filter(Boolean).join('<br>');
        return p.qs.length > 1 ? `<span class="ck-n">${j + 1}</span>${one || '<small>비어 있음</small>'}` : one;
      }).map(x => `<div>${x}</div>`).join('');
    },
    wrote(w, i) { const l = this.d.lesson; return i >= l.parts.length ? lessonHas(w, 'sum') : lessonMine(l, w, i); },
    // 3분 넘게 글이 그대로인 학생. 다 쓴 학생과 지난 시간에 쓴 것은 뺀다.
    still(w) { const l = this.d.lesson, m = w.at ? Math.floor((Date.now() - w.at) / 60000) : 0; return m >= 3 && m < 50 && lessonDone(l, w) < l.parts.length ? m : 0; },
    begun(w, i) { return i >= this.d.lesson.parts.length ? lessonHas(w, 'sum') : Object.keys(w.v).some(k => k.startsWith(i + '.') && !k.endsWith('.talk') && w.v[k].trim()); },
    rank(s) { const w = this.work(lessonStuNo(s)); return !this.begun(w, this.tab) ? 0 : this.still(w) ? 1 : 2; },
    // 안 쓴 학생, 멈춘 학생, 나머지 순서. 고르거나 넘기는 중에는 자리를 바꾸지 않는다.
    sort() {
      const all = this.all(), sig = this.tab + '|' + all.join();
      if (this.orderSig === sig && this.order.length && (this.picks.length || this.sel || Date.now() - (this.handAt || 0) < 10000)) return;
      this.orderSig = sig;
      this.order = all.map((s, n) => [this.rank(s), n, s]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
    },
    scan() {
      const l = this.d.lesson, i = this.tab, all = this.all();
      this.sort();
      const n = all.filter(s => this.wrote(this.work(lessonStuNo(s)), i)).length, q = i < l.parts.length ? l.parts[i].qs.map(x => x.text).join(' / ') : '친구들을 만난 뒤 내 정리';
      const gs = l.groupNos.map(g => `<button type="button" class="tool-btn" data-ckall="${g}">${g}모둠</button>`).join('');
      return `<div class="ck-head2"><div><b>${escHtml(lessonPart(l, i < l.parts.length ? i : -1))}</b> <small>${n}명 씀 · ${all.length - n}명 아직</small></div><p>${escHtml(q)}</p><div class="ck-gs"><small>고르기</small><button type="button" class="tool-btn" data-ckall="0">모두</button>${gs}</div>${lessonSent(this.hints().filter(x => x.i === i).slice(-2).reverse())}</div>
        <div class="ck-grid">${this.order.map(s => {
          const no = lessonStuNo(s), w = this.work(no), body = this.begun(w, i) ? this.brief(w, i) : '', on = this.picks.includes(no), st = this.still(w), got = this.hints().filter(x => x.i === i && x.to.includes(no));
          return `<div class="ck-cell ${on ? 'on' : ''} ${body || got.length ? 'has' : ''}"><button type="button" class="ck-hit" data-ckpick="${no}" aria-pressed="${on}"><span class="ck-name">${escHtml(s.replace(/^\d+\s*/, ''))}${body ? '' : '<em>아직 안 씀</em>'}${st ? `<em>${st}분째 그대로</em>` : ''}</span>${body ? `<span class="ck-txt">${body}</span>` : ''}${got.map(x => `<span class="ck-got">힌트 보냄: ${escHtml(x.text)}</span>`).join('')}</button><button type="button" class="ck-more" data-sel="s${no}" aria-label="${escHtml(s)} 글 모두 보기">모두 보기</button></div>`;
        }).join('')}</div>`;
    },
    groups() {
      const d = this.d, l = d.lesson, all = this.all();
      const chip = (s) => { const no = lessonStuNo(s), w = this.work(no), n = lessonDone(l, w); return `<button type="button" class="lb-stu ${n >= l.parts.length ? 'full' : ''} ${this.sel === 's' + no ? 'on' : ''}" data-sel="s${no}">${escHtml(s.replace(/^\d+\s*/, ''))}<em>${n}/${l.parts.length}${w.at ? ` · ${lessonAgo(w.at)}` : ''}</em></button>`; };
      const loose = all.filter(s => !l.groups[s]);
      return `${l.groupNos.map(g => `<section class="ck-g"><header><button type="button" class="tool-btn ${this.sel === 'g' + g ? 'active' : ''}" data-sel="g${g}">${g}모둠 토의 보기</button>${lessonNoteBtns(l, d.live, g, this.sel || '')}</header><div class="lb-mem">${all.filter(s => Number(l.groups[s]) === g).map(chip).join('')}</div></section>`).join('')}
        ${loose.length ? `<section class="ck-g"><header><b>${l.groupNos.length ? '모둠 없음' : '전체'}</b></header><div class="lb-mem">${loose.map(chip).join('')}</div></section>` : ''}
        <p class="note">${l.groupNos.length ? '쪽지 번호를 누르면 내용을 보고 줄 수 있습니다. 파란 번호는 이미 준 쪽지입니다.' : '모둠은 칠판의 [활동] 창에서 짭니다.'}</p>`;
    },
    // 쪽지 내용과 주기 단추. 준 모둠은 파랗게 보이고 다시 누르면 걷는다.
    noteView(back) {
      const d = this.d, l = d.lesson, [g, i] = this.sel.slice(1).split('.').map(Number), p = l.parts[i], has = (n) => (d.live.notes[n] || []).includes(i);
      const btn = (n, big) => `<button type="button" class="tool-btn ${big ? 'go' : ''} ${has(n) ? 'active' : ''}" aria-pressed="${has(n)}" data-note-g="${n}" data-i="${i}">${n}모둠${big ? (has(n) ? '에서 걷기' : '에 주기') : ''}</button>`;
      return `<div class="ck-head">${back}<h3>${escHtml(lessonPart(l, i))}</h3></div><div class="ck-note">${lessonNl(p.note)}</div><div class="ck-give">${btn(g, true)}<small>다른 모둠</small>${l.groupNos.filter(n => n !== g).map(n => btn(n)).join('')}</div><p class="note">파란 모둠은 이미 준 모둠입니다. 다시 누르면 걷습니다.</p>`;
    },
    draw() {
      const d = this.d, l = d && d.lesson, $ = this.$, lock = this.lock;
      const opts = (this.classes || (this.cls ? [this.cls] : [])).map(c => `<option value="${escHtml(c)}" ${c === this.cls ? 'selected' : ''}>${escHtml(c)}반</option>`).join('');
      if (opts !== this.optSig) { this.optSig = opts; $('#ck-cls').innerHTML = opts; }
      $('#ck-title').textContent = l ? l.title : '';
      $('#ck-at').textContent = this.msg && d ? this.msg : this.at ? `${lessonAgo(this.at)} 확인` : '';
      $('#ck-at').classList.toggle('bad', !!this.msg && !!d);
      $('#ck-lock').hidden = !lock;
      this.root.classList.toggle('ck-locked', !!lock);
      this.root.classList.toggle('ck-scan', this.tab !== 'g');
      this.root.classList.toggle('ck-open', !!this.sel);
      if (lock) {
        this.put($('#ck-lock'), 'lockSig', lock === 'same' ? '<h3>이 창을 교탁 모니터로 옮기세요</h3><p>지금은 칠판과 같은 화면에 있어서 학생 글을 가렸습니다. 창을 끌어 옮기면 글이 나옵니다.</p>'
          : '<h3>학생 글을 가렸습니다</h3><p>PC 화면이 칠판에 그대로 나오고 있을 수 있습니다. 윈도우 키와 P를 함께 누르고 [확장]을 고른 뒤, 이 창을 교탁 모니터에 두세요.</p><p>칠판이 이어져 있지 않은 컴퓨터라면 바로 볼 수 있습니다.</p><button type="button" class="tool-btn" data-ck="anyway">칠판 없음, 글 보기</button>');
        this.put(this.list, 'listSig', ''); this.put(this.view, 'viewHtml', ''); this.viewSig = ''; this.put($('#ck-tabs'), 'tabSig', ''); $('#ck-send').hidden = true;
        return;
      }
      let h;
      if (!d) h = `<p class="lv-none">${escHtml(this.msg || '불러오는 중입니다.')}</p>${this.ask ? '<form id="ck-pin"><input class="stu-field" type="password" inputmode="numeric" autocomplete="off" aria-label="교사 코드" placeholder="교사 코드"><button class="tool-btn go">확인</button></form>' : ''}`;
      else if (!l) h = '<p class="lv-none">이 반에 연 활동지가 없습니다. 칠판의 [활동지] 창에서 고르면 여기에 나옵니다.</p>';
      else h = (d.live.show ? '<div class="ck-now"><span>칠판에 글을 띄웠습니다</span><button type="button" class="tool-btn" data-ck="hide">칠판에서 내리기</button></div>' : '') + (this.tab === 'g' ? this.groups() : this.scan());
      this.put($('#ck-tabs'), 'tabSig', l ? l.parts.concat(0).map((_, i) => [i, this.label(i)]).concat([['g', '모둠과 쪽지']]).map(x => `<button type="button" class="${this.tab === x[0] ? 'on' : ''}" aria-pressed="${this.tab === x[0]}" data-cktab="${x[0]}">${escHtml(x[1])}</button>`).join('') : '');
      if (this.put(this.list, 'listSig', h)) { const f = $('#ck-pin'); if (f) f.addEventListener('submit', (e) => { e.preventDefault(); state.teacherPin = f.querySelector('input').value.trim(); this.typed = true; this.msg = '확인하는 중입니다.'; this.load(); }); }
      let v = '<p class="lv-none">모둠이나 학생을 누르면 쓴 글이 여기에 나옵니다.</p>';
      if (l && this.sel) {
        const key = this.sel.slice(1), all = this.all(), back = '<button type="button" class="tool-btn ck-back" data-ck="back">목록</button>', o = { tools: true, hints: true, sent: this.hints() };
        if (this.sel[0] === 'n') v = this.noteView(back);
        else if (this.sel[0] === 'g') v = `<div class="ck-head">${back}<h3>${key}모둠 토의</h3></div>${lessonGrpHtml(l, all.filter(s => String(l.groups[s]) === key).map(s => [s, this.work(lessonStuNo(s))]), d.live.notes[key] || [], key, o)}`;
        else { const w = this.work(key); v = `<div class="ck-head">${back}<h3>${escHtml(all.find(s => lessonStuNo(s) === key) || key)}</h3><small>${w.at ? `${lessonAgo(w.at)} 씀` : ''}</small></div>${lessonStuHtml(l, w, key, o)}${LessonNet.on() ? '<div class="ck-rel"><button type="button" class="tool-btn" data-ck="release">다른 크롬북에서 쓰게 하기</button><p class="note">학생 화면에 "다른 기기에서 쓰고 있는 학번"이라고 나올 때 누르세요. 쓴 글은 그대로 이어집니다.</p></div>' : ''}`; }
      }
      const vs = JSON.stringify([v, this.hist]);
      if (vs !== this.viewSig) {
        const same = this.drawnSel === this.sel, y = this.view.scrollTop;
        this.viewSig = vs; this.drawnSel = this.sel; this.viewHtml = null; this.view.innerHTML = v; this.view.scrollTop = same ? y : 0;
        this.view.querySelectorAll('[data-hist]').forEach(b => { const t = this.hist[b.dataset.hist]; if (t) { b.setAttribute('aria-expanded', 'true'); b.parentNode.insertAdjacentHTML('beforeend', t); } });
      }
      this.drawSend();
    },
    // 힌트 쓰는 칸. 글을 쓰는 동안 목록이 새로 그려져도 이 칸은 그대로 둔다.
    drawSend() {
      const l = this.d && this.d.lesson, $ = this.$, n = this.picks.length;
      $('#ck-send').hidden = !l || !n;
      if (!l || !n) return;
      const names = this.all().filter(s => this.picks.includes(lessonStuNo(s))).map(s => s.replace(/^\d+\s*/, ''));
      $('#ck-who').textContent = `${this.label(this.hi)} · ${n === this.all().length ? `모두(${n}명)` : n > 3 ? `${names.slice(0, 2).join(', ')} 외 ${n - 2}명` : names.join(', ')}에게`;
      const mine = ((l.parts[this.hi] || {}).hints || []), bank = (this.d.bank || []).filter(b => b.i === this.hi && !mine.includes(b.text));
      this.ready = mine.map(t => ['준비', t]).concat(bank.slice(0, 12).map(b => ['전에 보냄', b.text]));
      this.put($('#ck-ready'), 'readySig', this.ready.map((x, k) => `<button type="button" data-ckready="${k}"><small>${x[0]}</small> ${escHtml(x[1])}</button>`).join(''));
    },
    aim(nos, i) { this.picks = nos; this.hi = i; this.draw(); },
    async send() {
      const text = this.text.value.trim(), to = this.picks.slice(), i = this.hi;
      if (!text) { showToast('힌트를 적어 주세요'); this.text.focus(); return; }
      if (!to.length || !this.d) return;
      this.text.value = ''; this.text.blur(); this.picks = [];
      const same = (this.d.bank || []).some(b => b.i === i && b.text === text);
      if (!same) this.d.bank = [{ i, text, n: 1 }].concat(this.d.bank || []);
      const ok = await this.live({ op: 'hint', h: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), i, to, text });
      if (ok) { showToast(`${to.length}명에게 보냈습니다`); return; }
      if (!same) this.d.bank = (this.d.bank || []).filter(b => !(b.i === i && b.text === text));
      if (!this.text.value && !this.picks.length) { this.text.value = text; this.aim(to, i); } // 못 보낸 글은 그대로 돌려 둔다
    },
    pick(sel) {
      const had = this.sel;
      this.sel = sel; this.hist = {}; this.got = null;
      if (sel && !had) history.pushState({ ck: 1 }, ''); // 폰의 뒤로 단추로 목록에 돌아온다
      else if (!sel && had) { history.back(); return; }
      this.draw();
    },
    // 처음 쓴 글이 어떻게 바뀌었는지. 이어 쓴 것은 하나로 묶여 있다.
    async history(k) {
      if (this.hist[k]) { delete this.hist[k]; this.draw(); return; }
      const sel = this.sel, l = this.d.lesson, no = sel.slice(1);
      this.hist[k] = '<div class="lv-steps">불러오는 중입니다.</div>'; this.draw();
      let t;
      try {
        const r = await LessonNet.asTeacher('lesson_hist', this.cls, { id: l.id, no }), a = r.hist[k] || [], [i, j] = k.split('.'), q = k === 'sum' ? null : l.parts[i].qs[j];
        const clock = (x) => { const d = new Date(x); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
        // 힌트를 받은 때도 끼워 넣어, 그 뒤에 어떻게 고쳤는지 보이게 한다.
        const got = this.hints().filter(x => x.i === (q ? Number(i) : l.parts.length) && x.to.includes(no)).map(x => [x.t, `<li class="hint"><small>${clock(x.t)} 힌트</small>${lessonNl(x.text)}</li>`]);
        const step = a.map(x => [x[1], `<li><small>${clock(x[1])}</small>${x[2] ? lessonNl(/\.mine$/.test(k) && q ? lessonPick(q, x[2]) : x[2]) : '지움'}</li>`]);
        t = `<ol class="lv-steps">${step.length ? step.concat(got).sort((x, y) => x[0] - y[0]).map(x => x[1]).join('') : '<li>남은 과정이 없습니다.</li>'}</ol>`;
      } catch (e) { t = `<div class="lv-steps">${TRIAL && !LessonNet.on() ? '시험판에서는 고친 과정이 남지 않습니다.' : '불러오지 못했습니다. 다시 눌러 주세요.'}</div>`; }
      if (this.sel === sel) { this.hist[k] = t; this.draw(); }
    },
    async live(op) {
      const d = this.d, cls = this.cls, before = d.live;
      d.live = lessonLive(before, op); this.draw();
      if (TRIAL && !LessonNet.on()) { LessonStore.saveLive(cls, d.lesson.id, d.live); return true; }
      const v = await LessonNet.op(cls, d.lesson.id, op, before);
      if (v && this.d && this.cls === cls) { this.d.live = v; this.draw(); }
      return v !== before;
    },
    onClick(e) {
      const b = e.target.closest('button'); if (!b) return;
      const x = b.dataset;
      if (x.noteG) this.live({ op: 'note', g: Number(x.noteG), i: Number(x.i), give: b.getAttribute('aria-pressed') !== 'true' });
      else if (x.cktab) { this.tab = x.cktab === 'g' ? 'g' : Number(x.cktab); this.picks = []; this.hi = this.tab === 'g' ? 0 : this.tab; this.orderSig = ''; this.list.scrollTop = 0; if (this.sel) this.pick(null); else this.draw(); }
      else if (x.ckpick) this.aim(this.picks.includes(x.ckpick) ? this.picks.filter(n => n !== x.ckpick) : this.picks.concat(x.ckpick), this.tab);
      else if (x.ckall) {
        const l = this.d.lesson, nos = this.all().filter(s => x.ckall === '0' || Number(l.groups[s]) === Number(x.ckall)).map(lessonStuNo), on = nos.every(n => this.picks.includes(n));
        this.aim(on ? this.picks.filter(n => !nos.includes(n)) : Array.from(new Set(this.picks.concat(nos))), this.tab);
      }
      else if (x.ckready) { const t = this.ready[Number(x.ckready)][1], was = this.text.value.trim(); this.text.value = !was || this.ready.some(r => r[1] === was) ? t : `${was} ${t}`; if (this.pc) this.text.focus(); }
      else if (x.hint) { this.aim(x.hint.split(' '), Number(x.i)); this.text.focus(); }
      else if (x.unhint) { this.live({ op: 'unhint', h: x.unhint }).then(ok => { if (ok) showToast('힌트를 거뒀습니다'); }); }
      else if (x.sel) this.pick(x.sel);
      else if (x.hist) this.history(x.hist);
      else if (x.show) { if (!confirm('이 글을 칠판에 띄울까요? 반 전체가 보게 됩니다.')) return; this.live({ op: 'show', show: x.show === 'stu' ? { kind: 'stu', no: x.no, i: Number(x.i) } : { kind: 'grp', g: Number(x.g), i: Number(x.i) } }).then(ok => { if (ok) showToast('칠판에 띄웠습니다'); }); }
      else if (x.ck === 'hide') this.live({ op: 'show', show: null });
      else if (x.ck === 'none') { this.picks = []; this.draw(); }
      else if (x.ck === 'back') this.pick(null);
      else if (x.ck === 'anyway') { this.seeAnyway = true; this.lock = this.why(); this.draw(); }
      else if (x.ck === 'release') LessonNet.asTeacher('lesson_release', this.cls, { no: this.sel.slice(1) }).then(() => showToast('이제 다른 크롬북에서 쓸 수 있습니다')).catch(e => showToast(e.message));
      else if (x.ck === 'reload') { this.handAt = 0; this.load(); }
    }
  };

  // ---------- 활동지 준비 화면 (수업 전, 교사 PC) ----------
  const LessonPrep = {
    id: '', saved: '',
    init() {
      this.root = document.getElementById('prep-root');
      this.root.hidden = false;
      document.title = '활동지 준비 - 클래스로그';
      this.src = document.getElementById('pr-src');
      this.src.addEventListener('input', () => this.show());
      this.root.addEventListener('click', (e) => this.onClick(e));
      // 폰은 .hwp를 몰라 고르지 못하게 막기도 해서 종류를 묻지 않는다
      const f = document.getElementById('pr-hwp-file'); if (/Android|iPhone|iPad/.test(navigator.userAgent)) f.removeAttribute('accept');
      f.addEventListener('change', () => { if (f.files[0]) this.hwp(f.files[0]); f.value = ''; });
      ['dragover', 'dragleave', 'drop'].forEach(t => this.root.addEventListener(t, (e) => { if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return; e.preventDefault(); this.root.classList.toggle('drop', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files[0]) this.hwp(e.dataTransfer.files[0]); }));
      window.addEventListener('beforeunload', (e) => { if (this.dirty()) e.preventDefault(); });
      const first = () => { const l = LessonStore.library(); this.load(l.length ? l[0].id : ''); };
      first();
      if (LessonNet.on()) LessonNet.asTeacher('lesson_open', '', {}).then(r => { if (Array.isArray(r.lib) && !this.dirty()) { LessonStore.write('cb_lessonlib' + SFX, r.lib); first(); } }).catch(() => showToast('드라이브의 활동지 목록을 불러오지 못했습니다'));
    },
    dirty() { return this.src.value !== this.saved; },
    note(t) { const n = document.getElementById('pr-note'); n.textContent = t || ''; n.hidden = !t; },
    // 한글 활동지를 편집 칸에 채운다. 저장은 선생님이 보고 누른다.
    async hwp(file) {
      if (!this.leave()) return;
      try {
        const r = hwpToLesson(await Hwp.read(new Uint8Array(await file.arrayBuffer())), file.name);
        this.id = ''; this.saved = ''; this.src.value = r.src; this.src.scrollTop = 0; this.list(); this.show();
        this.note('저장하기 전에 살펴봐 주세요. 답이 적혀 있으면 학생에게도 보이니 지워 주세요.' + (r.notes.length ? ' ' + r.notes.join('. ') + '.' : ''));
      } catch (e) { this.note('이 파일을 읽지 못했습니다. ' + (/[가-힣]/.test(e.message) ? e.message : '한글에서 다시 저장한 뒤 넣어 주세요') + '.'); }
    },
    load(id) {
      const it = LessonStore.library().find(x => x.id === id);
      this.id = it ? id : ''; this.note('');
      this.src.value = this.saved = it ? it.src : '';
      this.src.scrollTop = 0;
      this.list(); this.show();
    },
    list() {
      document.getElementById('pr-items').innerHTML = LessonStore.library().map(it => {
        const p = parseLessonText(it.src);
        return `<button type="button" class="${it.id === this.id ? 'on' : ''}" data-pr="pick" data-id="${it.id}"><b>${escHtml(p.title || '제목 없음')}</b><small>${lessonProblem(p) || lessonCount(p)}</small></button>`;
      }).join('');
    },
    show() {
      const p = parseLessonText(this.src.value), bad = lessonProblem(p);
      document.getElementById('pr-count').textContent = (bad || lessonCount(p)) + (this.dirty() ? ' · 저장 안 함' : '');
      document.getElementById('btn-pr-save').disabled = !this.dirty() || !p.title;
      document.getElementById('pr-view').innerHTML = `<h3>${escHtml(p.title || '제목')}</h3>${p.passage ? `<div class="ls-text">${lessonNl(p.passage)}</div>` : ''}${p.parts.map((x, i) => `<section><h4>${lessonType(p) === 'choice' ? '' : `활동 ${i + 1}. `}${escHtml(x.title)}</h4>${x.passage ? `<div class="ls-text">${lessonNl(x.passage)}</div>` : ''}${x.qs.map((q, j) => `<p>${x.qs.length > 1 ? `${j + 1}. ` : ''}${lessonNl(q.text)}</p>${q.opts.length ? `<ul>${q.opts.map((o, n) => `<li>${CIRCLED[n] || ''} ${lessonNl(o)}</li>`).join('')}</ul>` : ''}`).join('')}<div class="ls-note ${x.note ? '' : 'wait'}"><b>쪽지</b><p>${x.note ? lessonNl(x.note) : '없음'}</p></div>${lessonHints(x)}</section>`).join('')}`;
    },
    // 친구 만나기용 종이: 답이나 쪽지는 넣지 않는다. 모둠마다 맡은 활동이 달라서 모든 활동 칸을 둔다.
    print() {
      const p = parseLessonText(this.src.value), c = lessonType(p) === 'choice';
      document.getElementById('lesson-print').innerHTML = `<header><h1>${escHtml(p.title)}</h1><span>학번 ________ 이름 ____________</span></header><p>다른 모둠 친구를 만나 서로 설명하고, 들은 내용을 적으세요.</p>${p.parts.map((x, i) => `<section><h2>${c ? '' : `활동 ${i + 1}. `}${escHtml(x.title)}<span>설명해 준 친구 ____________</span></h2>${x.qs.map(q => `<p>${lessonNl(q.text)}</p>`).join('')}<div></div></section>`).join('')}`;
      window.print();
    },
    leave() { return !this.dirty() || confirm('저장하지 않은 내용이 있습니다. 버리고 옮길까요?'); },
    put(src, id) {
      const l = LessonStore.library(), at = l.findIndex(x => x.id === id);
      const it = { id: id || Date.now().toString(36), src };
      if (at > -1) l[at] = it; else l.unshift(it);
      if (!LessonStore.saveLibrary(l)) { showToast('저장하지 못했습니다'); return ''; }
      return it.id;
    },
    onClick(e) {
      const b = e.target.closest('[data-pr]'); if (!b) return;
      const act = b.dataset.pr;
      if (act === 'hwp') document.getElementById('pr-hwp-file').click();
      else if (act === 'pick') { if (this.leave()) this.load(b.dataset.id); }
      else if (act === 'new') {
        if (!this.leave()) return;
        const c = b.dataset.type === 'choice';
        this.id = ''; this.saved = ''; this.note('');
        this.src.value = '제목: \n지문: \n' + Array.from({ length: 6 }, (_, i) => c ? `활동: ${i + 1}번\n질문: \n보기: \n보기: \n보기: \n보기: \n보기: \n쪽지: \n힌트: ` : '활동: \n질문: \n쪽지: \n힌트: ').join('\n');
        this.list(); this.show(); this.src.focus(); this.src.setSelectionRange(4, 4);
      }
      else if (act === 'print') this.print();
      else if (act === 'save') { const id = this.put(this.src.value, this.id); if (id) { this.load(id); showToast('저장했습니다'); } }
      else if (act === 'copy') { if (this.id && this.leave()) { const id = this.put(LessonStore.library().find(x => x.id === this.id).src.replace(/^(\s*제목\s*[:：].*)$/m, '$1 (복사본)')); if (id) this.load(id); } }
      else if (act === 'del') {
        if (!this.id || !confirm('이 활동지를 지울까요? 되돌릴 수 없습니다.')) return;
        const l = LessonStore.library().filter(x => x.id !== this.id);
        LessonStore.saveLibrary(l); this.load(l.length ? l[0].id : '');
      }
    }
  };
