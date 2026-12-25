  // === 활동지 수업 (활동지·문제 풀이 두 가지를 한 틀로) ===
  // 흐름: 혼자 → 모둠 토의 → 쪽지·모둠 완성 → 친구 만나기 → 마무리·고마워
  // 지금은 시험판 전용: 저장소(LessonStore)가 이 브라우저 안에만 있다. 서버를 붙일 때는 LessonStore만 바꾼다.
  // 서버판에서는 아직 열지 않은 쪽지(note)를 학생 기기로 보내지 말 것.
  const LESSON_STEPS = ['혼자 쓰기', '모둠 토의', '모둠 완성', '친구 만나기', '마무리·고마워'];
  const LESSON_MINS = [15, 8, 8, 12, 5]; // 단계마다 걸리는 분. 활동지에 '시간: 15, 8, 8, 12, 5'로 바꿀 수 있다.
  const lessonClock = (l) => {
    const ms = l.hold ? l.left : l.endAt ? l.endAt - Date.now() : null;
    if (ms == null) return '';
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const LessonStore = {
    key: (cls) => `cb_lesson_${cls}_next`,
    workPrefix: (cls, id) => `cb_lessonwork_${cls}_${id}_`,
    read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } },
    write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } },
    lesson(cls) { return this.read(this.key(cls)); },
    saveLesson(cls, v) { return this.write(this.key(cls), v); },
    work(cls, id, no) { return this.read(this.workPrefix(cls, id) + no + '_next') || { v: {}, meets: {} }; },
    saveWork(cls, id, no, w) { return this.write(this.workPrefix(cls, id) + no + '_next', w); },
    // 한 활동지를 여러 시간에 나눠 쓰거나 다른 활동지로 바꿨다 돌아와도 단계와 답이 남게 따로 보관한다.
    pastKey: (cls, id) => `cb_lessonpast_${cls}_${id}_next`,
    library() {
      let l = this.read('cb_lessonlib_next');
      if (!Array.isArray(l)) {
        l = [{ id: 's1', src: LESSON_SAMPLES.activity }, { id: 's2', src: LESSON_SAMPLES.choice }];
        this.write('cb_lessonlib_next', l);
      }
      return l;
    },
    saveLibrary(l) { return this.write('cb_lessonlib_next', l); }
  };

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

  // 줄 맨 앞의 말(제목·지문·활동·질문·보기·쪽지)로 나눈다. 다음 말이 나올 때까지는 이어지는 내용이다.
  function parseLessonText(src) {
    const out = { title: '', passage: '', parts: [], mins: LESSON_MINS.slice() };
    let put = null;
    const add = (obj, k, txt) => { obj[k] = txt; put = (more) => { obj[k] += '\n' + more; }; };
    String(src || '').split(/\r?\n/).forEach(line => {
      const m = line.match(/^\s*(제목|시간|지문|활동|문제|질문|보기|쪽지)\s*[:：]\s*(.*)$/);
      if (!m) { if (put && (line.trim() || out.parts.length || out.passage)) put(line); return; }
      const [, tag, txt] = m;
      const part = out.parts[out.parts.length - 1], q = part && part.qs[part.qs.length - 1];
      if (tag === '제목') add(out, 'title', txt);
      else if (tag === '시간') { out.mins = LESSON_MINS.map((d, i) => { const n = parseFloat(txt.split(/[,\s]+/)[i]); return n > 0 ? n : d; }); put = null; }
      else if (tag === '활동' || tag === '문제') { const p = { title: '', passage: '', qs: [], note: '' }; out.parts.push(p); add(p, 'title', txt); }
      else if (tag === '지문') add(part || out, 'passage', txt);
      else if (!part) put = null;
      else if (tag === '질문') { const nq = { text: '', opts: [] }; part.qs.push(nq); add(nq, 'text', txt); }
      else if (tag === '보기') { if (!q) { put = null; return; } const i = q.opts.push(txt) - 1; put = (more) => { q.opts[i] += '\n' + more; }; }
      else add(part, 'note', txt);
    });
    const tr = (o, ...ks) => ks.forEach(k => { o[k] = o[k].trim(); });
    tr(out, 'title', 'passage');
    out.parts.forEach(p => { tr(p, 'title', 'passage', 'note'); p.qs.forEach(q => { tr(q, 'text'); q.opts = q.opts.map(x => x.trim()).filter(Boolean); }); });
    return out;
  }
  const lessonType = (p) => p.parts.length && p.parts.every(x => x.qs.length && x.qs.every(q => q.opts.length)) ? 'choice' : 'activity';
  function lessonProblem(p) {
    return !p.title ? '제목이 없습니다.' : !p.parts.length ? '활동이 없습니다.' : p.parts.some(x => !x.qs.length) ? '질문이 없는 활동이 있습니다.'
      : p.parts.some(x => x.qs.some(q => q.opts.length === 1 || q.opts.length > CIRCLED.length)) ? '보기는 2개에서 8개까지 넣어 주세요.' : '';
  }
  const lessonCount = (p) => `${lessonType(p) === 'choice' ? '문제' : '활동'} ${p.parts.length}개 · 질문 ${p.parts.reduce((a, x) => a + x.qs.length, 0)}개 · 쪽지 ${p.parts.filter(x => x.note).length}개`;
  // 모둠이 더 많으면 같은 활동을 두 모둠이, 활동이 더 많으면 한 모둠이 여러 개를 맡는다.
  function lessonPartsOf(lesson, g) {
    const custom = lesson.assign && lesson.assign[g];
    if (Array.isArray(custom)) return custom.filter(i => i < lesson.parts.length);
    const gs = lesson.groupNos || [], at = gs.indexOf(Number(g)), n = lesson.parts.length;
    if (at < 0) return [];
    return gs.length >= n ? [at % n] : lesson.parts.map((_, i) => i).filter(i => i % gs.length === at);
  }
  const lessonStuNo = (s) => String(s || '').trim().split(/\s+/)[0];
  // 학생이 채울 곳이 다 찼는지: 학생 화면의 안내와 칠판의 자동 진행이 같은 기준을 쓴다.
  const lessonHas = (w, k) => !!(w.v[k] || '').trim();
  const lessonMine = (l, w, i) => l.parts[i].qs.every((_, q) => lessonHas(w, `${i}.${q}.mine`));
  const lessonFinal = (l, w, i) => l.parts[i].qs.every((_, q) => lessonHas(w, `${i}.${q}.final`));
  const lessonTalk = (l, w, i) => l.parts[i].qs.every((_, q) => (w.v[`${i}.${q}.talk`] || '').trim().length >= 5);
  const lessonMet = (w, i) => (w.meets[i] || []).some(m => m.who && (m.memo || '').trim());
  const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧'];
  const lessonNl = (s) => escHtml(s).replace(/\n/g, '<br>');

  // ---------- 학생 화면 ----------
  function demoLesson(type) {
    const l = Object.assign(parseLessonText(LESSON_SAMPLES[type]), { id: 'demo-' + type, type, step: 0, demo: true, noteOpen: {}, checks: {}, assign: {} });
    l.groupNos = [1, 2, 3, 4, 5, 6];
    l.groups = {};
    ['2801 고은우', '2802 김예원', '2803 김태윤', '2804 류하람', '2805 박지안', '2806 송민서', '2807 신채은', '2808 오준혁'].forEach((s, i) => { l.groups[s] = (i % 6) + 1; });
    return l;
  }
  const LessonStudent = {
    root: null, cls: '', lesson: null, part: 0, me: null, work: null, sig: '', composing: false, stale: false, demo: null, lastStep: -1,
    // 선생님이 보낸 활동지가 있으면 그것, 없으면 견본
    current(cls) {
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
        root.addEventListener('change', (e) => this.onInput(e));
        root.addEventListener('click', (e) => this.onClick(e));
        root.addEventListener('compositionstart', () => { this.composing = true; });
        root.addEventListener('compositionend', () => { this.composing = false; if (this.stale) setTimeout(() => this.refresh(), 0); });
        root.addEventListener('focusout', (e) => this.lockLate(e.target));
        window.addEventListener('storage', (e) => { if (e.key === LessonStore.key(this.cls)) this.refresh(); });
        setInterval(() => { const c = root.querySelector('.ls-clock'); if (c && this.lesson) c.textContent = lessonClock(this.lesson); }, 1000);
      }
      this.refresh();
    },
    readMe() {
      const no = document.getElementById('stu-no').value.trim(), name = document.getElementById('stu-name').value.trim();
      return no && name ? { no, name } : null;
    },
    myGroup() {
      const l = this.lesson;
      if (!this.me) return l.demo ? 2 : 0;
      const hit = Object.keys(l.groups || {}).find(s => lessonStuNo(s) === this.me.no);
      return hit ? l.groups[hit] : (l.demo ? 2 : 0);
    },
    refresh() {
      if (!this.root) return;
      if (this.composing) { this.stale = true; return; } // 한글을 조합하는 중에 다시 그리면 글자가 깨진다
      this.stale = false;
      const lesson = this.current(this.cls), me = this.readMe();
      const changedMe = JSON.stringify(me) !== JSON.stringify(this.me) || !this.lesson || lesson.id !== this.lesson.id;
      this.lesson = lesson; this.me = me;
      if (changedMe) {
        this.work = me ? LessonStore.work(this.cls, lesson.id, me.no) : { v: {}, meets: {} };
        this.lastStep = -1;
      }
      const g = this.myGroup(), mine = lessonPartsOf(lesson, g);
      const step = this.step(g);
      if (step !== this.lastStep) {
        // 토의로 넘어갈 때 이미 쓴 답은 잠가 처음 생각이 남게 한다. 비어 있던 칸은 계속 쓸 수 있다.
        if (step === 0) delete this.work.locked;
        else if (!this.work.locked) {
          this.work.locked = {};
          // 시간이 다 되어 넘어갈 때 마침 쓰고 있던 칸은 손을 뗄 때 잠근다.
          const now = document.activeElement;
          this.typing = now && this.root.contains(now) && /\.mine$/.test(now.dataset.k || '') ? now.dataset.k : '';
          Object.keys(this.work.v).forEach(k => { if (/\.mine$/.test(k) && k !== this.typing && this.work.v[k].trim()) this.work.locked[k] = 1; });
          this.save();
        }
        if ((step === 1 || step === 2) && mine.length && !mine.includes(this.part)) { if (this.typing) this.jump = mine[0]; else this.part = mine[0]; }
        if (step === 3) this.part = Math.max(0, lesson.parts.findIndex((_, i) => !mine.includes(i)));
        if (step === 4) this.part = lesson.parts.length;
        this.lastStep = step;
      }
      if (this.part > lesson.parts.length || (this.part === lesson.parts.length && step < 4)) this.part = 0;
      const tell = me && lesson.tell && lesson.tell[me.no];
      const sig = JSON.stringify([Object.assign({}, lesson, { endAt: 0, left: 0, hold: 0, tell: tell || 0 }), me, this.part, step]);
      if (sig === this.sig) return;
      this.sig = sig;
      this.draw(g, mine, step);
    },
    lockLate(el) {
      if (!this.typing || !el || el.dataset.k !== this.typing || this.drawing) return;
      if (this.work.locked && (this.work.v[this.typing] || '').trim()) this.work.locked[this.typing] = 1;
      this.typing = '';
      if (this.jump != null) { this.part = this.jump; this.jump = null; }
      this.save();
      setTimeout(() => this.redraw(), 150); // 누르려던 단추의 클릭이 먼저 처리되게 한다
    },
    step(g) { return this.lesson.step === 1 && this.lesson.noteOpen[g] ? 2 : this.lesson.step; },
    save() {
      if (!this.me) return;
      this.work.who = `${this.me.no} ${this.me.name}`;
      if (!LessonStore.saveWork(this.cls, this.lesson.id, this.me.no, this.work)) showToast('저장하지 못했습니다');
    },
    field(k, ph, rows) {
      return `<textarea class="stu-field" data-k="${k}" rows="${rows || 3}" placeholder="${escHtml(ph)}" ${this.me ? '' : 'readonly'}>${escHtml(this.work.v[k] || '')}</textarea>`;
    },
    choice(k, q, lock) {
      const v = this.work.v[k] || '';
      return `<div class="ls-opts">${q.opts.map((o, i) => `<button type="button" class="stu-btn opt ${v === String(i + 1) ? 'on' : ''}" data-pick="${k}" data-v="${i + 1}" aria-pressed="${v === String(i + 1)}" ${lock || !this.me ? 'disabled' : ''}>${CIRCLED[i]} ${lessonNl(o)}</button>`).join('')}</div>`;
    },
    pickRow(k, q) {
      const v = this.work.v[k] || '';
      return `<div class="ls-pick">${q.opts.map((o, i) => `<button type="button" class="stu-btn secondary ${v === String(i + 1) ? 'on' : ''}" data-pick="${k}" data-v="${i + 1}" aria-pressed="${v === String(i + 1)}" ${this.me ? '' : 'disabled'}>${CIRCLED[i]}</button>`).join('')}</div>`;
    },
    drawPart(pi, g, ours, step) {
      const l = this.lesson, p = l.parts[pi], W = this.work;
      let h = '';
      if (ours && step >= 2) {
        h += l.noteOpen[g]
          ? `<div class="ls-note"><b>선생님 쪽지</b><p>${lessonNl(p.note || '이 활동에는 쪽지가 없습니다.')}</p></div>`
          : '<div class="ls-note wait">선생님이 쪽지를 열어 주시면 여기에 나옵니다.</div>';
      }
      p.qs.forEach((q, qi) => {
        const k = `${pi}.${qi}`, lock = !!(W.locked && W.locked[k + '.mine']), isC = q.opts.length > 0;
        h += `<section class="ls-q"><h4>${p.qs.length > 1 ? `${qi + 1}. ` : ''}${lessonNl(q.text)}</h4>`;
        if (isC) {
          h += this.choice(k + '.mine', q, lock);
          if (ours) {
            h += `<details class="ls-why" ${step >= 1 || Object.keys(W.v).some(x => x.startsWith(k + '.r')) ? 'open' : ''}><summary>담당 문제 분석${step === 0 ? ' (문제를 다 풀었으면 하세요)' : ''}</summary>` +
              q.opts.map((o, i) => `<label>${CIRCLED[i]} ${this.field(`${k}.r${i + 1}`, '맞거나 틀린 까닭', 1)}</label>`).join('') +
              `<label>근거 ${this.field(k + '.ev', '지문에서 찾은 근거 (문단, 문장)', 1)}</label></details>`;
          }
          if (ours && step >= 1) h += `<div class="ls-lv"><b>모둠 토의</b>${this.pickRow(k + '.talkpick', q)}${this.field(k + '.talk', '우리 모둠이 고른 답의 까닭', 3)}</div>`;
        } else {
          h += lock ? `<div class="ls-lv"><b>처음 쓴 내 답</b><p>${lessonNl(W.v[k + '.mine'])}</p></div>` : this.field(k + '.mine', '내 답', 4);
          if (ours && step >= 1) h += `<div class="ls-lv"><b>모둠 토의</b>${this.field(k + '.talk', '친구들 답에서 모은 생각', 3)}</div>`;
        }
        if (ours && step >= 2) h += `<div class="ls-lv fin"><b>우리 모둠 완성</b>${this.field(k + '.final', isC ? '쪽지와 견주어 고친 정답과 까닭' : '토의한 내용과 쪽지를 합쳐 완성', 4)}</div>`;
        h += '</section>';
      });
      if (!ours && step >= 3) {
        const list = this.meets(pi);
        const friends = Object.keys(l.groups || {}).filter(s => lessonPartsOf(l, l.groups[s]).includes(pi) && (!this.me || lessonStuNo(s) !== this.me.no));
        h = `<section class="ls-meet"><h4>친구에게 배운 것</h4>${list.map((m, i) => `<div><select class="stu-field" data-meet="${pi}.${i}.who" ${this.me ? '' : 'disabled'}><option value="">누구에게 들었나요?</option>${friends.map(f => `<option ${f === m.who ? 'selected' : ''}>${escHtml(f)}</option>`).join('')}</select><textarea class="stu-field" rows="3" data-meet="${pi}.${i}.memo" placeholder="설명을 듣고 메모" ${this.me ? '' : 'readonly'}>${escHtml(m.memo || '')}</textarea></div>`).join('')}<button type="button" class="stu-btn secondary" data-act="more" ${this.me ? '' : 'disabled'}>한 명 더</button></section>` + h;
      }
      return h;
    },
    meets(pi) { const l = this.work.meets[pi]; return l && l.length ? l : [{ who: '', memo: '' }]; },
    has(pi) { return lessonMine(this.lesson, this.work, pi); },
    drawCheck(mine) {
      const l = this.lesson, W = this.work;
      const label = (i) => escHtml(l.parts[i].title || `활동 ${i + 1}`);
      const left = [];
      l.parts.forEach((p, i) => {
        const no = [];
        if (!this.has(i)) no.push('내 답');
        if (mine.includes(i)) { if (!lessonFinal(l, W, i)) no.push('모둠 완성'); }
        else if (!lessonMet(W, i)) no.push('친구에게 배운 것');
        if (no.length) left.push(`${label(i)}: ${no.join(', ')}`);
      });
      const met = [...new Set(Object.values(W.meets).flat().map(m => m.who).filter(Boolean))];
      return `<section class="ls-q"><h4>마무리 확인</h4>${left.length ? `<div class="ls-left"><b>아직 빈 곳이 있는 ${l.type === 'choice' ? '문제' : '활동'} ${left.length}개</b><ul>${left.map(x => `<li>${x}</li>`).join('')}</ul></div>` : '<div class="ls-state ok">모두 채웠습니다. 쓴 내용은 저절로 저장되었습니다.</div>'}</section>` +
        `<section class="ls-q"><h4>누구의 설명이 가장 도움이 됐나요?</h4>${W.thanks ? `<div class="ls-state ok">${escHtml(W.thanks.to)}에게 보냈습니다: ${escHtml(W.thanks.text)}</div>` : met.length
          ? `<div class="ls-pick">${met.map(m => `<button type="button" class="stu-btn secondary ${W.v.thx === m ? 'on' : ''}" data-pick="thx" data-v="${escHtml(m)}">${escHtml(m)}</button>`).join('')}</div>${this.field('thxmsg', '고마워! 어떤 설명이 도움이 됐는지 쓰기', 2)}<button type="button" class="stu-btn" data-act="thanks">칠판에 고마워 보내기</button>`
          : '<p>친구 만나기에서 들은 친구를 고르면 여기에 나옵니다.</p>'}</section>`;
    },
    draw(g, mine, step) {
      const l = this.lesson, act = document.activeElement;
      const keep = act && this.root.contains(act) ? { k: act.dataset.k, m: act.dataset.meet, s: act.selectionStart, e: act.selectionEnd } : null;
      const oldQ = this.root.querySelector('.ls-work'), oldP = this.root.querySelector('.ls-text');
      const samePart = this.drawn === this.part, top = [oldQ ? oldQ.scrollTop : 0, oldP ? oldP.scrollTop : 0];
      this.drawn = this.part;
      const isCheck = this.part === l.parts.length, p = l.parts[this.part];
      const passage = isCheck ? '' : (p.passage || l.passage);
      const ours = mine.includes(this.part);
      const steps = LESSON_STEPS.map((s, i) => `<${l.demo ? `button type="button" data-demo="${i}"` : 'span'} class="${i === step ? 'on' : i < step ? 'done' : ''}" ${i === step ? 'aria-current="step"' : ''}>${i === 0 && l.type === 'choice' ? '혼자 풀기' : s}</${l.demo ? 'button' : 'span'}>`).join('');
      const guide = !this.me ? '학번과 이름을 넣고 [확인]을 누르면 쓸 수 있습니다.' : [
        l.type === 'choice' ? '모든 문제를 혼자 풀어 보세요. 다 풀었으면 우리 모둠 문제를 분석하세요.' : '모든 활동을 혼자 써 보세요.',
        g ? '우리 모둠이 맡은 활동을 두고 서로의 답을 모아 토의하세요.' : '아직 모둠이 없습니다. 선생님이 모둠을 정하면 맡은 활동이 표시됩니다.',
        '토의한 내용과 선생님 쪽지를 견주어 우리 모둠 답을 완성하세요.',
        '다른 모둠 친구를 만나 서로 설명하고, 들은 내용을 메모하세요.',
        '빈 곳을 마저 채우고, 도움이 된 친구에게 고마워를 보내세요.'][step];
      const tell = this.me && l.tell && l.tell[this.me.no];
      this.drawing = true;
      this.root.innerHTML = `<div class="ls-top"><b class="ls-title">${escHtml(l.title || '활동지')}</b><span class="ls-clock" aria-label="남은 시간">${lessonClock(l)}</span><div class="ls-steps">${steps}</div></div>
        <div class="ls-guide">${g ? `<b>${g}모둠</b> ` : ''}${guide}${l.demo ? ' <small>견본입니다. 위의 단계를 눌러 넘겨 보세요.</small>' : ''}</div>
        ${tell ? `<div class="ls-state wait">선생님: ${escHtml(tell)}</div>` : ''}<div class="ls-tabs">${l.parts.map((x, i) => `<button type="button" data-part="${i}" class="${i === this.part ? 'on' : ''} ${mine.includes(i) ? 'ours' : ''}" aria-pressed="${i === this.part}"><span>${escHtml(l.type === 'choice' ? (x.title || `${i + 1}번`) : `활동 ${i + 1}`)}</span>${mine.includes(i) ? '<small>우리 모둠</small>' : ''}<i class="${this.has(i) ? 'full' : ''}"></i></button>`).join('')}${step === 4 ? `<button type="button" data-part="${l.parts.length}" class="${isCheck ? 'on' : ''}"><span>마무리·고마워</span></button>` : ''}</div>
        <div class="ls-body ${passage ? '' : 'solo'}">${passage ? `<div class="ls-text">${lessonNl(passage)}</div>` : ''}<div class="ls-work">${isCheck ? this.drawCheck(mine) : `${l.type === 'choice' ? '' : `<h3>${escHtml(p.title)}</h3>`}${this.drawPart(this.part, g, ours, step)}`}</div></div>`;
      this.drawing = false;
      const stp = this.root.querySelector('.ls-steps'), on = stp.querySelector('.on');
      if (on) stp.scrollLeft = on.offsetLeft - stp.offsetLeft - 40;
      const nq = this.root.querySelector('.ls-work'), np = this.root.querySelector('.ls-text');
      if (samePart) { nq.scrollTop = top[0]; if (np) np.scrollTop = top[1]; }
      if (keep && (keep.k || keep.m)) {
        const el = Array.from(this.root.querySelectorAll('[data-k],[data-meet]')).find(x => (keep.k && x.dataset.k === keep.k) || (keep.m && x.dataset.meet === keep.m));
        if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.s, keep.e); } catch (_) {} }
      }
    },
    redraw() { this.sig = ''; this.refresh(); },
    onInput(e) {
      if (!this.me) return;
      const t = e.target;
      if (t.dataset.k) this.work.v[t.dataset.k] = t.value;
      else if (t.dataset.meet) {
        const [pi, i, f] = t.dataset.meet.split('.');
        const list = this.meets(pi).slice();
        list[i] = Object.assign({}, list[i], { [f]: t.value });
        this.work.meets[pi] = list;
      } else return;
      this.save();
      const dot = this.root.querySelector(`.ls-tabs [data-part="${this.part}"] i`);
      if (dot && this.part < this.lesson.parts.length) dot.classList.toggle('full', this.has(this.part));
    },
    onClick(e) {
      const b = e.target.closest('button');
      if (!b) { if (!this.me && e.target.matches('textarea,select')) document.getElementById('stu-me-no').focus(); return; }
      if (b.dataset.demo) { this.demo.step = Number(b.dataset.demo); this.demo.noteOpen = this.demo.step >= 2 ? { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 } : {}; this.refresh(); }
      else if (b.dataset.part) { this.part = Number(b.dataset.part); this.refresh(); }
      else if (b.dataset.pick) { this.work.v[b.dataset.pick] = b.dataset.v; this.save(); this.redraw(); }
      else if (b.dataset.act === 'more') { this.work.meets[this.part] = this.meets(this.part).concat({ who: '', memo: '' }); this.save(); this.redraw(); }
      else if (b.dataset.act === 'thanks') {
        const to = this.work.v.thx, text = (this.work.v.thxmsg || '').trim();
        if (!to || !text) { showToast('친구를 고르고 한마디를 써 주세요'); return; }
        this.work.thanks = { to, text, at: Date.now() };
        this.save(); this.redraw();
      }
    }
  };

  // ---------- 선생님 창 ----------
  const LessonBoard = {
    cls: '', sig: '', viewing: null,
    init() {
      const body = document.getElementById('lesson-body');
      if (!body) return;
      if (!TRIAL) { document.querySelectorAll('#btn-open-prep,#w-lesson,[data-toggle-widget="w-lesson"]').forEach(x => x.remove()); return; }
      this.body = body;
      document.getElementById('w-lesson').addEventListener('click', (e) => this.onClick(e));
      document.getElementById('lesson-view-modal').addEventListener('click', (e) => this.onClick(e));
      window.addEventListener('storage', (e) => { if (/^cb_lesson/.test(e.key || '')) this.tick(); });
      setInterval(() => this.tick(), 1000);
      document.getElementById('btn-open-prep').addEventListener('click', () => window.open(`${location.pathname}?mode=prep`, '_blank', 'noopener'));
      this.tick();
    },
    roster() { return getActiveRosterList(); },
    tick() {
      const box = document.getElementById('student-mode-root');
      if ((box && box.classList.contains('open')) || !document.getElementById('prep-root').hidden) return;
      this.cls = state.selectedClass;
      const l = LessonStore.lesson(this.cls);
      if (l) {
        const groups = {}, all = this.roster();
        all.forEach(s => { const g = Number(state.groupAssignments[this.cls + '_' + s] || 0); if (g) groups[s] = g; });
        const nos = getClassGroupNumbers(all);
        if (JSON.stringify([groups, nos]) !== JSON.stringify([l.groups, l.groupNos])) { l.groups = groups; l.groupNos = nos; LessonStore.saveLesson(this.cls, l); }
        this.pullThanks(l);
        this.auto(l);
        this.clock(l);
      }
      const cfg = state.widgets['w-lesson'];
      if (cfg && cfg.visible) this.draw(l);
    },
    works(l) { const o = {}; this.roster().forEach(s => { o[s] = LessonStore.work(this.cls, l.id, lessonStuNo(s)); }); return o; },
    setStep(l, i) {
      l.step = Math.max(0, Math.min(4, i));
      l.endAt = l.step < 4 ? Date.now() + l.mins[l.step] * 60000 : 0;
      l.hold = false; l.left = null;
      // 토의에 들어가는데 모둠이 없으면 저절로 짠다. 문제 풀이는 처음부터 맡을 문제가 있어야 한다.
      if ((l.step >= 1 || l.type === 'choice') && !(getClassGroupNumbers(this.roster()) || []).length) {
        const x = document.getElementById('btn-auto-groups'); if (x) x.click();
      }
    },
    // 수업 중에 선생님이 누르지 않아도 넘어간다: 모두 끝냈거나 시간이 다 되면 다음 단계, 토의를 마친 모둠에는 쪽지.
    auto(l) {
      if (l.hold || l.step >= 4 || !l.endAt) return;
      const over = Date.now() - l.endAt;
      // 칠판이 꺼져 있던 사이 시간이 지났으면 넘기지 않고 멈춰 둔다.
      if (over > 60000) { l.hold = true; l.left = 0; LessonStore.saveLesson(this.cls, l); return; }
      const works = this.works(l), all = this.roster(), on = all.filter(s => works[s].who);
      let changed = false;
      if (l.step === 1 || l.step === 2) l.groupNos.forEach(g => {
        if (l.noteOpen[g]) return;
        const mine = lessonPartsOf(l, g), mem = on.filter(s => l.groups[s] === g);
        const done = mem.length && mine.length && mem.every(s => mine.every(i => lessonTalk(l, works[s], i)));
        if (done || l.step === 2) { l.noteOpen[g] = 1; changed = true; }
      });
      const idx = l.parts.map((_, i) => i);
      const enough = on.length >= Math.ceil(all.length * 0.7); // 결석이 있어도 넘어가되, 몇 명만 들어왔을 때 앞서가지 않게
      const did = (s) => {
        const mine = lessonPartsOf(l, l.groups[s]);
        return l.step === 0 ? idx.every(i => lessonMine(l, works[s], i))
          : l.step === 1 ? l.noteOpen[l.groups[s]]
          : l.step === 2 ? mine.every(i => lessonFinal(l, works[s], i))
          : idx.every(i => mine.includes(i) || lessonMet(works[s], i));
      };
      if (over >= 0 || (enough && on.every(did))) { this.setStep(l, l.step + 1); changed = true; showToast(`${LESSON_STEPS[l.step]} 시작`); }
      if (changed) LessonStore.saveLesson(this.cls, l);
    },
    clock(l) {
      const c = document.getElementById('lesson-clock');
      if (c) c.textContent = l.step < 4 ? lessonClock(l) : '';
      const h = document.getElementById('btn-lesson-hold');
      if (h) { h.textContent = l.hold ? '이어서' : '멈춤'; h.disabled = l.step >= 4; }
    },
    pullThanks(l) {
      let n = 0;
      Object.entries(this.works(l)).forEach(([s, w]) => {
        if (!w.thanks) return;
        const id = `ls_${l.id}_${lessonStuNo(s)}`;
        if (state.commMessages.some(m => m && m.id === id)) return;
        state.commMessages.push({ id, kind: 'comm', text: `💖 ${s} → ${w.thanks.to}: "${w.thanks.text}"`, rawMsg: w.thanks.text, anonymous: false, time: new Date(w.thanks.at).toISOString() });
        n++;
      });
      if (n) { persistLocal(); renderComm(); showToast(`고마워 ${n}건 도착!`); }
    },
    draw(l) {
      const works = l ? this.works(l) : null;
      const lib = LessonStore.library(), ls = JSON.stringify([lib, l && l.id, this.cls]);
      if (ls !== this.libSig) {
        this.libSig = ls;
        document.getElementById('lesson-pick').innerHTML = lib.map(it => {
          const p = parseLessonText(it.src), bad = lessonProblem(p), on = !!l && l.id === it.id, past = !on && LessonStore.read(LessonStore.pastKey(this.cls, it.id));
          return `<button type="button" class="tool-btn ${on ? 'active' : ''}" data-lb="start" data-id="${it.id}" ${bad ? 'disabled' : ''}><b>${escHtml(p.title || '제목 없음')}</b><small>${on ? '지금 하는 중' : bad || (past ? `이어서: ${LESSON_STEPS[past.step]}` : lessonCount(p))}</small></button>`;
        }).join('') || '<span class="note">준비한 활동지가 없습니다.</span>';
      }
      const sig = JSON.stringify([this.cls, l && Object.assign({}, l, { endAt: 0, left: 0, hold: 0 }), works]);
      if (sig === this.sig) return;
      this.sig = sig;
      document.getElementById('lesson-sub').textContent = l ? l.title : '';
      document.getElementById('btn-lesson-next').disabled = !l || l.step >= 4;
      document.getElementById('btn-lesson-next').textContent = l && l.step < 4 ? `다음: ${LESSON_STEPS[l.step + 1]}` : l ? '마지막 단계' : '다음 단계';
      if (!l) { this.body.innerHTML = '<div class="note">[활동지 고르기]에서 오늘 쓸 활동지를 고르면 학생 화면에 바로 열립니다.</div>'; return; }
      const all = this.roster();
      const filled = (s) => l.parts.filter((p, i) => p.qs.every((_, q) => (works[s].v[`${i}.${q}.mine`] || '').trim())).length;
      const full = all.filter(s => l.parts.every((_, i) => lessonMine(l, works[s], i) && (lessonPartsOf(l, l.groups[s]).includes(i) ? lessonFinal(l, works[s], i) : lessonMet(works[s], i)))).length;
      const row = (g) => {
        const mem = all.filter(s => l.groups[s] === g), mine = lessonPartsOf(l, g);
        const fin = mem.filter(s => mine.length && mine.every(i => l.parts[i].qs.every((_, q) => (works[s].v[`${i}.${q}.final`] || '').trim()))).length;
        return `<div class="lb-row"><b>${g}모둠</b><div class="lb-parts" title="맡은 활동을 눌러 바꾸기">${l.parts.map((_, i) => `<button type="button" class="${mine.includes(i) ? 'on' : ''}" aria-pressed="${mine.includes(i)}" data-lb="assign" data-g="${g}" data-i="${i}">${i + 1}</button>`).join('')}</div><button type="button" class="tool-btn ${l.noteOpen[g] ? 'active' : ''}" data-lb="note" data-g="${g}">${l.noteOpen[g] ? '쪽지 열림' : '쪽지 열기'}</button><div class="lb-mem">${mem.map(s => this.chip(s, filled(s), l)).join('')}${l.step >= 2 ? `<small>모둠 완성 ${fin}/${mem.length}</small>` : ''}</div></div>`;
      };
      const loose = all.filter(s => !l.groups[s]);
      this.body.innerHTML = `<div class="seg lb-steps">${LESSON_STEPS.map((s, i) => `<button type="button" class="tool-btn ${i === l.step ? 'active' : ''}" data-lb="step" data-i="${i}">${s}</button>`).join('')}</div>
        ${l.groupNos.map(row).join('')}
        ${loose.length ? `<div class="lb-row"><b>${l.groupNos.length ? '모둠 없음' : '전체'}</b><div class="lb-mem">${loose.map(s => this.chip(s, filled(s), l)).join('')}</div>${l.groupNos.length ? '' : '<button type="button" class="tool-btn" data-lb="group">모둠 자동 편성</button>'}</div>` : ''}
        <div class="note">이름을 누르면 답을 봅니다. 숫자는 다 쓴 활동 수입니다. 끝까지 채운 학생 ${full}/${all.length}</div>`;
    },
    chip(s, n, l) { return `<button type="button" class="lb-stu ${n >= l.parts.length ? 'full' : ''}" data-lb="view" data-s="${escHtml(s)}">${stuHtml(s)}<em>${n}/${l.parts.length}</em></button>`; },
    start(id) {
      const it = LessonStore.library().find(x => x.id === id); if (!it) return;
      const p = parseLessonText(it.src), now = LessonStore.lesson(this.cls);
      if (now && now.id !== id) LessonStore.write(LessonStore.pastKey(this.cls, now.id), now);
      const base = now && now.id === id ? now : LessonStore.read(LessonStore.pastKey(this.cls, id));
      const l = Object.assign(base || { id, step: 0, noteOpen: {}, tell: {}, assign: {}, groups: {}, groupNos: [] }, p, { type: lessonType(p) });
      if (!(now && now.id === id)) this.setStep(l, l.step); // 다른 시간에 이어서 하면 그 단계의 시간을 새로 준다
      LessonStore.saveLesson(this.cls, l);
      setWidgetPan(document.getElementById('w-lesson'), null);
      showToast(`${this.cls}반: ${p.title}${base ? ' 이어서' : ''} 시작`);
      this.tick();
    },
    view(s) {
      const l = LessonStore.lesson(this.cls); if (!l) return;
      this.viewing = s;
      const w = LessonStore.work(this.cls, l.id, lessonStuNo(s)), mine = lessonPartsOf(l, l.groups[s]);
      const v = (k) => (w.v[k] || '').trim();
      const line = (n, t) => `<div class="lv-line"><small>${n}</small><span class="${t ? '' : 'none'}">${t ? lessonNl(t) : '비어 있음'}</span></div>`;
      document.getElementById('lesson-view-title').textContent = s;
      document.getElementById('lesson-view-body').innerHTML = l.parts.map((p, i) => {
        const o = mine.includes(i);
        return `<section class="${o ? 'ours' : ''}"><h4>${escHtml(l.type === 'choice' ? p.title : `활동 ${i + 1}. ${p.title}`)}${o ? ' <small>맡은 활동</small>' : ''}</h4>${p.qs.map((q, j) => {
          const k = `${i}.${j}`, num = (x) => x ? CIRCLED[x - 1] : '';
          return line(q.opts.length ? '고른 답' : '내 답', q.opts.length ? num(v(k + '.mine')) : v(k + '.mine')) + (o ? (q.opts.length ? line('분석', q.opts.map((_, n) => v(`${k}.r${n + 1}`) && `${CIRCLED[n]} ${v(`${k}.r${n + 1}`)}`).concat(v(k + '.ev') && `근거 ${v(k + '.ev')}`).filter(Boolean).join('\n')) : '') + line('토의', [num(v(k + '.talkpick')), v(k + '.talk')].filter(Boolean).join(' ')) + line('완성', v(k + '.final')) : '');
        }).join('')}${o ? '' : (w.meets[i] || []).filter(m => m.who || m.memo).map(m => line(m.who || '친구', m.memo)).join('')}</section>`;
      }).join('');
      document.getElementById('lesson-view-msg').value = (l.tell && l.tell[lessonStuNo(s)]) || '';
      document.getElementById('lesson-view-modal').classList.add('open');
    },
    onClick(e) {
      const b = e.target.closest('[data-lb]');
      if (!b) return;
      const act = b.dataset.lb, l = LessonStore.lesson(this.cls), g = b.dataset.g, i = Number(b.dataset.i);
      if (act === 'close') { document.getElementById('lesson-view-modal').classList.remove('open'); return; }
      if (act === 'start') { this.start(b.dataset.id); return; }
      if (act === 'open') { window.open(`${location.pathname}?mode=student&cls=${encodeURIComponent(this.cls)}`, '_blank', 'noopener'); return; }
      if (!l) { showToast('먼저 활동지를 골라 주세요'); return; }
      if (act === 'group') { const x = document.getElementById('btn-auto-groups'); if (x) x.click(); this.tick(); return; }
      if (act === 'view') { this.view(b.dataset.s); return; }
      if (act === 'step') this.setStep(l, i);
      else if (act === 'next') this.setStep(l, l.step + 1);
      else if (act === 'more') { if (l.hold) l.left += 180000; else if (l.endAt) l.endAt = Math.max(l.endAt, Date.now()) + 180000; }
      else if (act === 'hold') {
        if (l.hold) { l.endAt = Date.now() + Math.max(l.left, 60000); l.hold = false; l.left = null; }
        else if (l.endAt) { l.left = Math.max(0, l.endAt - Date.now()); l.hold = true; }
      }
      else if (act === 'note') { if (l.noteOpen[g]) delete l.noteOpen[g]; else l.noteOpen[g] = 1; }
      else if (act === 'assign') { const cur = lessonPartsOf(l, Number(g)); l.assign[g] = cur.includes(i) ? cur.filter(x => x !== i) : cur.concat(i).sort((x, y) => x - y); }
      else if (act === 'tell') {
        l.tell = l.tell || {};
        const msg = document.getElementById('lesson-view-msg').value.trim(), no = lessonStuNo(this.viewing);
        if (msg) l.tell[no] = msg; else delete l.tell[no];
        document.getElementById('lesson-view-modal').classList.remove('open');
      } else if (act === 'fill') { this.fill(l); }
      LessonStore.saveLesson(this.cls, l);
      this.sig = ''; this.tick();
    },
    // 시험판에서 창을 채워 보기 위한 가짜 답. 이미 쓴 답은 건드리지 않는다.
    fill(l) {
      const all = this.roster();
      all.forEach((s, n) => {
        const no = lessonStuNo(s), w = LessonStore.work(this.cls, l.id, no);
        if (Object.keys(w.v).length) return;
        const mine = lessonPartsOf(l, l.groups[s]);
        l.parts.forEach((p, i) => {
          if (n % 4 === 3 && i > 3) return;
          p.qs.forEach((q, j) => {
            const k = `${i}.${j}`;
            w.v[k + '.mine'] = q.opts.length ? String(((n + i) % q.opts.length) + 1) : '(보기용) 내가 쓴 답';
            if (mine.includes(i) && l.step >= 1) w.v[k + '.talk'] = '(보기용) 토의한 내용';
            if (mine.includes(i) && l.step >= 2) w.v[k + '.final'] = '(보기용) 모둠이 완성한 답';
          });
          const f = all.find(x => x !== s && lessonPartsOf(l, l.groups[x]).includes(i));
          if (!mine.includes(i) && l.step >= 3 && f) w.meets[i] = [{ who: f, memo: '(보기용) 들은 내용' }];
        });
        w.who = s;
        LessonStore.saveWork(this.cls, l.id, no, w);
      });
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
      window.addEventListener('beforeunload', (e) => { if (this.dirty()) e.preventDefault(); });
      const l = LessonStore.library();
      this.load(l.length ? l[0].id : '');
    },
    dirty() { return this.src.value !== this.saved; },
    load(id) {
      const it = LessonStore.library().find(x => x.id === id);
      this.id = it ? id : '';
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
      document.getElementById('pr-view').innerHTML = `<h3>${escHtml(p.title || '제목')}</h3>${p.passage ? `<div class="ls-text">${lessonNl(p.passage)}</div>` : ''}${p.parts.map((x, i) => `<section><h4>${lessonType(p) === 'choice' ? '' : `활동 ${i + 1}. `}${escHtml(x.title)}</h4>${x.passage ? `<div class="ls-text">${lessonNl(x.passage)}</div>` : ''}${x.qs.map((q, j) => `<p>${x.qs.length > 1 ? `${j + 1}. ` : ''}${lessonNl(q.text)}</p>${q.opts.length ? `<ul>${q.opts.map((o, n) => `<li>${CIRCLED[n] || ''} ${lessonNl(o)}</li>`).join('')}</ul>` : ''}`).join('')}<div class="ls-note ${x.note ? '' : 'wait'}"><b>쪽지</b><p>${x.note ? lessonNl(x.note) : '없음'}</p></div></section>`).join('')}`;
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
      if (act === 'pick') { if (this.leave()) this.load(b.dataset.id); }
      else if (act === 'new') {
        if (!this.leave()) return;
        const c = b.dataset.type === 'choice';
        this.id = ''; this.saved = '';
        this.src.value = '제목: \n지문: \n' + Array.from({ length: 6 }, (_, i) => c ? `활동: ${i + 1}번\n질문: \n보기: \n보기: \n보기: \n보기: \n보기: \n쪽지: ` : '활동: \n질문: \n쪽지: ').join('\n');
        this.list(); this.show(); this.src.focus(); this.src.setSelectionRange(4, 4);
      }
      else if (act === 'save') { const id = this.put(this.src.value, this.id); if (id) { this.load(id); showToast('저장했습니다'); } }
      else if (act === 'copy') { if (this.id && this.leave()) { const id = this.put(LessonStore.library().find(x => x.id === this.id).src.replace(/^(\s*제목\s*[:：].*)$/m, '$1 (복사본)')); if (id) this.load(id); } }
      else if (act === 'del') {
        if (!this.id || !confirm('이 활동지를 지울까요? 되돌릴 수 없습니다.')) return;
        const l = LessonStore.library().filter(x => x.id !== this.id);
        LessonStore.saveLibrary(l); this.load(l.length ? l[0].id : '');
      }
    }
  };
