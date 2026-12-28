  // === 위젯 상호작용 (단일 위젯 rAF 드래그/리사이즈 + 제어 메뉴 + 전역 Undo 연동) ===
  function bringToFront(id) {
    const cfg = state.widgets[id];
    if (!cfg) return;
    const sameTier = Object.values(state.widgets).filter(c => !!c.alwaysOnTop === !!cfg.alwaysOnTop);
    cfg.z = Math.max(...sameTier.map(c => c.z || 10), 10) + 1;
    const el = document.getElementById(id);
    if (el) el.style.zIndex = (cfg.alwaysOnTop ? 5000 : 0) + cfg.z;
  }
  function closeWidgetWithUndo(id) {
    const cfg = state.widgets[id];
    if (!cfg || !cfg.visible) return;
    cfg.visible = false;
    if (window.__cbPushUndo) {
      window.__cbPushUndo({
        label: '위젯 닫기',
        undo: () => { if (state.widgets[id]) { state.widgets[id].visible = true; bringToFront(id); applyWidgets(); } },
        redo: () => { if (state.widgets[id]) { state.widgets[id].visible = false; applyWidgets(); } }
      });
    }
    persistLocal();
    applyWidgets();
  }

  let ctxTargetWidgetId = null;
  function closeWidgetCtxMenu() {
    document.getElementById('widget-ctx-menu').classList.remove('open');
    ctxTargetWidgetId = null;
  }
  function syncWidgetCtxMenu() {
    const cfg = state.widgets[ctxTargetWidgetId];
    if (!cfg) return;
    document.getElementById('wctx-pin-btn').classList.toggle('active-on', !!cfg.pinned);
    document.getElementById('wctx-aot-btn').classList.toggle('active-on', !!cfg.alwaysOnTop);
    document.getElementById('wctx-fs-val').textContent = Math.round((Number(cfg.fontScale) || 1) * 100) + '%';
  }
  function openWidgetCtxMenu(id) {
    const win = document.getElementById(id), menu = document.getElementById('widget-ctx-menu');
    if (!state.widgets[id] || !win) return;
    ctxTargetWidgetId = id;
    document.getElementById('wctx-title').textContent = (win.dataset.wname || '창') + ' 창 설정';
    syncWidgetCtxMenu();
    menu.classList.add('open');
    const r = win.querySelector('.w-title').getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, r.top - menu.offsetHeight - 6) + 'px';
  }

  // 끌어서 옮기기와 크기 조절을 한 함수로. dir가 없으면 옮기기, 있으면 그 방향으로 크기 조절
  function trackWidget(win, e, dir) {
    const id = win.id, cfg = state.widgets[id];
    if (!cfg || e.button === 2) return;
    e.preventDefault(); e.stopPropagation();
    bringToFront(id);
    if (cfg.pinned) { if (!dir) openWidgetCtxMenu(id); return; }
    const ws = document.getElementById('workspace'), W = ws.clientWidth, H = ws.clientHeight;
    const before = JSON.parse(JSON.stringify(state.widgets));
    const el = e.currentTarget, sx = e.clientX, sy = e.clientY, o = { x: cfg.x, y: cfg.y, w: cfg.w, h: cfg.h };
    let moved = false;
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    const over = (ev) => {
      if (dir || cfg.free) return null;
      const r = ws.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
      return Object.entries(state.widgets).find(([k, c]) => k !== id && c.visible && c.slot && px > c.x && px < c.x + c.w && py > c.y && py < c.y + c.h);
    };
    const mark = (hit) => document.querySelectorAll('.widget').forEach(w => w.classList.toggle('swap-target', !!hit && w.id === hit[0]));
    const onM = (ev) => {
      const cur = state.widgets[id], dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!cur || (!moved && Math.hypot(dx, dy) < 8)) return;
      if (cur.maximized) { if (!dir) return; cur.maximized = false; }
      moved = true;
      win.classList.add('dragging');
      if (!dir) { cur.x = o.x + dx; cur.y = o.y + dy; mark(over(ev)); }
      else {
        if (dir.includes('e')) cur.w = Math.max(280, Math.min(o.w + dx, W - 4 - o.x));
        if (dir.includes('s')) cur.h = Math.max(200, Math.min(o.h + dy, H - 4 - o.y));
        if (dir.includes('w')) { cur.x = Math.max(4, Math.min(o.x + dx, o.x + o.w - 280)); cur.w = o.x + o.w - cur.x; }
        if (dir.includes('n')) { cur.y = Math.max(4, Math.min(o.y + dy, o.y + o.h - 200)); cur.h = o.y + o.h - cur.y; }
      }
      queueGeom(id);
    };
    const onU = (ev) => {
      ['pointermove', 'pointerup', 'pointercancel'].forEach((n, i) => el.removeEventListener(n, i ? onU : onM));
      win.classList.remove('dragging'); mark(null);
      const cur = state.widgets[id];
      if (!cur) return;
      if (!moved) { if (!dir) openWidgetCtxMenu(id); return; }
      const hit = ev.type === 'pointerup' && over(ev);
      if (hit) { const t = cur.slot; cur.slot = hit[1].slot; hit[1].slot = t; }
      else { cur.free = true; delete cur.slot; }
      const after = JSON.parse(JSON.stringify(state.widgets));
      const put = (snap) => { Object.keys(snap).forEach(k => { if (state.widgets[k]) state.widgets[k] = JSON.parse(JSON.stringify(snap[k])); }); applyWidgets(); persistLocal(); };
      if (window.__cbPushUndo) window.__cbPushUndo({ label: dir ? '창 크기 조절' : '창 옮기기', undo: () => put(before), redo: () => put(after) });
      persistLocal();
      applyWidgets();
    };
    el.addEventListener('pointermove', onM);
    el.addEventListener('pointerup', onU);
    el.addEventListener('pointercancel', onU);
  }
  function bindSingleWidget(win) {
    if (!win || win.dataset.bound === '1') return;
    win.dataset.bound = '1';
    win.addEventListener('pointerdown', () => bringToFront(win.id));
    ['n', 's', 'e', 'w', 'nw', 'ne', 'sw'].forEach(dir => {
      const edge = document.createElement('div');
      edge.className = 'w-resize-edge edge-' + dir;
      edge.addEventListener('pointerdown', (e) => trackWidget(win, e, dir));
      win.appendChild(edge);
    });
    win.querySelector('.resize-handle').addEventListener('pointerdown', (e) => trackWidget(win, e, 'se'));
    win.querySelector('.w-frame').addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) trackWidget(win, e, ''); });
  }

  // 펼치는 칸: 한 창에 하나만. 버튼을 다시 누르면 닫힌다.
  function setWidgetPan(win, key) {
    win.querySelectorAll('.w-pan').forEach(p => p.classList.toggle('open', p.dataset.panId === key));
    syncWidgetPanButtons(win);
  }
  function syncWidgetPanButtons(win) {
    win.querySelectorAll('[data-pan]').forEach(b => {
      const p = win.querySelector(`.w-pan[data-pan-id="${b.dataset.pan}"]`);
      b.setAttribute('aria-expanded', String(!!p && p.classList.contains('open')));
    });
    if (win.id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
  }

  function bindWidgetInteractions() {
    document.querySelectorAll('.widget').forEach(bindSingleWidget);
    document.getElementById('widget-ctx-menu').addEventListener('click', (e) => {
      const id = ctxTargetWidgetId, cfg = state.widgets[id];
      if (!cfg) return;
      const fs = e.target.closest('[data-wctx-fs]'), item = e.target.closest('[data-wctx]');
      if (fs) cfg.fontScale = Math.round(Math.max(0.7, Math.min(2, (Number(cfg.fontScale) || 1) + Number(fs.dataset.wctxFs))) * 10) / 10;
      else if (!item) return;
      else if (item.dataset.wctx === 'pin') cfg.pinned = !cfg.pinned;
      else if (item.dataset.wctx === 'aot') { cfg.alwaysOnTop = !cfg.alwaysOnTop; bringToFront(id); }
      else { delete cfg.free; delete cfg.slot; cfg.maximized = false; cfg.minimized = false; }
      applyWidgets();
      persistLocal();
      if (item) closeWidgetCtxMenu(); else syncWidgetCtxMenu();
    });
    document.addEventListener('pointerdown', (e) => {
      if (ctxTargetWidgetId && !e.target.closest('#widget-ctx-menu')) closeWidgetCtxMenu();
    }, true);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeWidgetCtxMenu(); });
    const layLook = (dark) => {
      document.documentElement.dataset.look = dark ? 'dark' : 'light';
      document.getElementById('btn-look').textContent = dark ? '밝은 화면으로' : '어두운 화면으로';
    };
    try { layLook(localStorage.getItem('cb_look') === 'dark'); } catch (_) { layLook(false); }
    document.getElementById('btn-look').addEventListener('click', () => {
      const dark = document.documentElement.dataset.look !== 'dark';
      layLook(dark);
      try { localStorage.setItem('cb_look', dark ? 'dark' : 'light'); } catch (_) {}
      document.getElementById('layout-menu-popup').classList.remove('open');
    });

    // 또렷한 칠판: 학생이 볼 것은 크고 색 있게. 12초 동안 아무것도 안 만지면 선생님용 단추가 흐려지고, 건드리면 바로 돌아온다
    const layClear = (on) => { document.documentElement.toggleAttribute('data-clear', on); document.getElementById('btn-clear').textContent = on ? '또렷한 칠판 끄기' : '또렷한 칠판 켜기'; };
    try { layClear(localStorage.getItem('cb_clear') === '1'); } catch (_) {}
    document.getElementById('btn-clear').addEventListener('click', () => {
      const on = !document.documentElement.hasAttribute('data-clear'); layClear(on);
      try { localStorage.setItem('cb_clear', on ? '1' : '0'); } catch (_) {}
      document.getElementById('layout-menu-popup').classList.remove('open'); window.__cbRefreshBoard && window.__cbResizeBoard();
    });
    let idleT = 0;
    const wake = () => {
      document.body.classList.remove('idle'); clearTimeout(idleT);
      idleT = setTimeout(() => {
        const el = document.activeElement;
        if (document.querySelector('.w-pan.open,.modal-backdrop.open') || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== 'checkbox') || (el && el.isContentEditable)) wake();
        else document.body.classList.add('idle');
      }, 12000);
    };
    ['pointerdown', 'pointermove', 'keydown', 'wheel'].forEach(t => window.addEventListener(t, wake, { capture: true, passive: true })); wake();

    document.addEventListener('click', (e) => {
      const pBtn = e.target.closest('.widget [data-pan]');
      if (pBtn) {
        const w = pBtn.closest('.widget'), p = w.querySelector(`.w-pan[data-pan-id="${pBtn.dataset.pan}"]`);
        setWidgetPan(w, p && !p.classList.contains('open') ? pBtn.dataset.pan : null);
        return;
      }
      const stepBtn = e.target.closest('[data-step]');
      if (stepBtn) {
        const [inId, d] = stepBtn.dataset.step.split(':'), inp = document.getElementById(inId);
        inp.value = String(Math.max(Number(inp.min), Math.min(Number(inp.max), (Number(inp.value) || 1) + Number(d))));
        ['input', 'change'].forEach(n => inp.dispatchEvent(new Event(n, { bubbles: true })));
        return;
      }
      const tBtn = e.target.closest('[data-toggle-widget]');
      if (tBtn) {
        const id = tBtn.dataset.toggleWidget;
        const cfg = state.widgets[id];
        if (!cfg) return;
        if (cfg.visible) {
          closeWidgetWithUndo(id);
          return;
        }
        cfg.visible = true;
        cfg.maximized = false;
        cfg.minimized = false;
        bringToFront(id);
        if (id === 'w-qr') refreshQr();
        if (id === 'w-attendance') renderAttendance();
        if (id === 'w-submit' && typeof loadSubmissions === 'function') loadSubmissions(true);
        persistLocal();
        applyWidgets();
        return;
      }
      const cBtn = e.target.closest('.w-close-btn');
      if (cBtn) {
        const w = cBtn.closest('.widget');
        if (w) closeWidgetWithUndo(w.id);
        return;
      }
      const mBtn = e.target.closest('.w-max-btn');
      if (mBtn) {
        const w = mBtn.closest('.widget');
        if (w) { state.widgets[w.id].maximized = !state.widgets[w.id].maximized; state.widgets[w.id].minimized = false; persistLocal(); applyWidgets(); }
        return;
      }
      const minBtn = e.target.closest('.w-min-btn');
      if (minBtn) {
        const w = minBtn.closest('.widget');
        if (w) { state.widgets[w.id].minimized = !state.widgets[w.id].minimized; state.widgets[w.id].maximized = false; persistLocal(); applyWidgets(); }
        return;
      }
    });
  }
