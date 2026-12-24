  // === 위젯 상호작용 (단일 위젯 rAF 드래그/리사이즈 + 제어 메뉴 + 전역 Undo 연동) ===
  function bringToFront(id) {
    const cfg = state.widgets[id];
    if (!cfg) return;
    const sameTier = Object.values(state.widgets).filter(c => !!c.alwaysOnTop === !!cfg.alwaysOnTop);
    cfg.z = Math.max(...sameTier.map(c => c.z || 10), 10) + 1;
    const el = document.getElementById(id);
    if (el) el.style.zIndex = (cfg.alwaysOnTop ? 5000 : 0) + cfg.z;
  }
  function sendToBack(id) {
    const cfg = state.widgets[id];
    if (!cfg) return;
    const sameTier = Object.values(state.widgets).filter(c => !!c.alwaysOnTop === !!cfg.alwaysOnTop);
    const minZ = Math.min(...sameTier.map(c => c.z || 10), 10);
    if (minZ <= 2) {
      sameTier.forEach(c => { c.z = (c.z || 10) + 10; });
      cfg.z = 5;
    } else {
      cfg.z = minZ - 1;
    }
    applyWidgets();
  }
  function stepWidgetZ(id, dir) {
    const cfg = state.widgets[id];
    if (!cfg) return;
    const peers = Object.entries(state.widgets)
      .filter(([, c]) => c && c.visible && !!c.alwaysOnTop === !!cfg.alwaysOnTop)
      .sort((a, b) => (a[1].z || 10) - (b[1].z || 10));
    peers.forEach(([, c], idx) => { c.z = 10 + idx * 2; });
    const idx = peers.findIndex(([k]) => k === id);
    if (idx < 0) return;
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= peers.length) return;
    const tmp = peers[idx][1].z;
    peers[idx][1].z = peers[swapIdx][1].z;
    peers[swapIdx][1].z = tmp;
    applyWidgets();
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
  let suppressNextCtxClick = false;
  function closeWidgetCtxMenu() {
    const menu = document.getElementById('widget-ctx-menu');
    if (menu) menu.classList.remove('open');
    ctxTargetWidgetId = null;
  }
  function openWidgetCtxMenu(id, clientX, clientY) {
    const cfg = state.widgets[id];
    const win = document.getElementById(id);
    const menu = document.getElementById('widget-ctx-menu');
    if (!cfg || !win || !menu) return;
    ctxTargetWidgetId = id;
    document.getElementById('wctx-title').textContent = (win.dataset.wname || '위젯') + ' 제어';
    const aotBtn = document.getElementById('wctx-aot-btn');
    const aotSt = document.getElementById('wctx-aot-state');
    aotBtn.classList.toggle('active-on', !!cfg.alwaysOnTop);
    aotSt.textContent = cfg.alwaysOnTop ? 'ON' : '';
    const pinBtn = document.getElementById('wctx-pin-btn');
    const pinSt = document.getElementById('wctx-pin-state');
    if (pinBtn) pinBtn.classList.toggle('active-on', !!cfg.pinned);
    if (pinSt) pinSt.textContent = cfg.pinned ? 'ON' : '';
    const minBtn = document.getElementById('wctx-min-btn');
    const minSt = document.getElementById('wctx-min-state');
    if (minBtn) {
      minBtn.classList.toggle('active-on', !!cfg.minimized);
      const sp = minBtn.querySelector('span');
      if (sp) sp.textContent = cfg.minimized ? '– 창 펼치기' : '– 창 접기';
    }
    if (minSt) minSt.textContent = cfg.minimized ? '접힘' : '';
    const op = cfg.opacity == null ? 100 : cfg.opacity;
    document.getElementById('wctx-opacity').value = String(op);
    document.getElementById('wctx-opacity-val').textContent = op + '%';
    document.getElementById('wctx-tools-btn').innerHTML = `<span>${cfg.toolsOpen ? '위젯 도구 닫기' : '위젯 도구 열기'}</span>`;
    document.getElementById('wctx-max-btn').innerHTML = `<span>⛶ ${cfg.maximized ? '원래 크기' : '전체화면'}</span>`;
    menu.classList.add('open');
    const mw = menu.offsetWidth || 200;
    const mh = menu.offsetHeight || 280;
    const x = Math.max(8, Math.min(clientX, window.innerWidth - mw - 8));
    const dockSafe = 66;
  const maxY = Math.max(8, window.innerHeight - mh - dockSafe);
  const prefY = (clientY + mh > window.innerHeight - dockSafe) ? (clientY - mh - 36) : clientY;
  const y = Math.max(8, Math.min(prefY, maxY));
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
  }


  // === [2묶음] 칠판 조작: 아래 잡기 바 · 8방향 크기 조절 · 크기 프리셋 · 활동/소통 글씨 크기 ===
  function applyWidgetSizePreset(id, preset) {
    const cfg = state.widgets[id];
    if (!cfg || cfg.pinned) return;
    const ws = document.getElementById('workspace');
    const W = Math.max(320, (ws && ws.clientWidth) || window.innerWidth || 1280);
    const H = Math.max(260, (ws && ws.clientHeight) || ((window.innerHeight || 800) - 100));
    const prev = { x: cfg.x, y: cfg.y, w: cfg.w, h: cfg.h, maximized: !!cfg.maximized, minimized: !!cfg.minimized };
    cfg.minimized = false;
    if (preset === 'full') {
      cfg.maximized = true;
    } else {
      cfg.maximized = false;
      let nw = cfg.w || 360;
      let nh = cfg.h || 280;
      if (preset === 'sm') {
        nw = Math.max(260, Math.min(380, Math.round(W * 0.28)));
        nh = Math.max(190, Math.min(320, Math.round(H * 0.34)));
      } else if (preset === 'md') {
        nw = Math.max(340, Math.min(640, Math.round(W * 0.44)));
        nh = Math.max(260, Math.min(540, Math.round(H * 0.52)));
      } else if (preset === 'lg') {
        nw = Math.max(480, Math.min(W - 24, Math.round(W * 0.68)));
        nh = Math.max(340, Math.min(H - 24, Math.round(H * 0.76)));
      }
      cfg.w = Math.min(nw, Math.max(240, W - 8));
      cfg.h = Math.min(nh, Math.max(160, H - 8));
      cfg.x = Math.max(4, Math.min(cfg.x || 10, Math.max(4, W - cfg.w - 4)));
      cfg.y = Math.max(4, Math.min(cfg.y || 10, Math.max(4, H - cfg.h - 4)));
    }
    const next = { x: cfg.x, y: cfg.y, w: cfg.w, h: cfg.h, maximized: !!cfg.maximized, minimized: !!cfg.minimized };
    if (window.__cbPushUndo) {
      window.__cbPushUndo({
        label: '위젯 크기 프리셋',
        undo: () => {
          if (!state.widgets[id]) return;
          Object.assign(state.widgets[id], prev);
          applyWidgetGeom(id);
          if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
        },
        redo: () => {
          if (!state.widgets[id]) return;
          Object.assign(state.widgets[id], next);
          applyWidgetGeom(id);
          if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
        }
      });
    }
    bringToFront(id);
    applyWidgetGeom(id);
    if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
    persistLocal();
  }

  function adjustWidgetFontScale(id, delta, reset) {
    const cfg = state.widgets[id];
    if (!cfg) return;
    const cur = Number(cfg.fontScale) || 1;
    const next = reset ? 1 : Math.round(Math.max(0.7, Math.min(2.0, cur + delta)) * 10) / 10;
    cfg.fontScale = next;
    applyWidgetGeom(id);
    persistLocal();
  }

  function setupWidgetBundle2Controls(win, id) {
    if (!win || win.dataset.b2Bound === '1') return;
    win.dataset.b2Bound = '1';

    // 2. 네 변·모서리 전체 크기 조절 (기존 se .resize-handle 유지 + n/s/e/w/nw/ne/sw 7방향 추가)
    const dirs = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw'];
    dirs.forEach((dir) => {
      if (win.querySelector('.w-resize-edge.edge-' + dir)) return;
      const edge = document.createElement('div');
      edge.className = 'w-resize-edge edge-' + dir;
      edge.dataset.rdir = dir;
      edge.addEventListener('pointerdown', (e) => {
        if (e.button === 2) return;
        const cfg = state.widgets[id];
        if (!cfg || cfg.pinned || cfg.minimized) return;
        e.preventDefault();
        e.stopPropagation();
        bringToFront(id);
        const ws = document.getElementById('workspace');
        const W = Math.max(300, (ws && ws.clientWidth) || window.innerWidth);
        const H = Math.max(240, (ws && ws.clientHeight) || (window.innerHeight - 100));
        if (cfg.maximized) {
          cfg.x = 6;
          cfg.y = 6;
          cfg.w = Math.max(240, W - 12);
          cfg.h = Math.max(160, H - 12);
          cfg.maximized = false;
          applyWidgetGeom(id);
        }
        const sx = e.clientX, sy = e.clientY;
        const ox = cfg.x, oy = cfg.y, ow = cfg.w, oh = cfg.h;
        const minW = 160, minH = 120;
        try { edge.setPointerCapture(e.pointerId); } catch (_) {}
        const onM = (ev) => {
          const cur = state.widgets[id];
          if (!cur) return;
          const dx = ev.clientX - sx;
          const dy = ev.clientY - sy;
          if (dir.includes('e')) {
            cur.w = Math.max(minW, Math.min(ow + dx, W - 4 - ox));
          }
          if (dir.includes('s')) {
            cur.h = Math.max(minH, Math.min(oh + dy, H - 4 - oy));
          }
          if (dir.includes('w')) {
            const rightEdge = ox + ow;
            const nextX = Math.max(4, Math.min(ox + dx, rightEdge - minW));
            cur.x = nextX;
            cur.w = rightEdge - nextX;
          }
          if (dir.includes('n')) {
            const bottomEdge = oy + oh;
            const nextY = Math.max(4, Math.min(oy + dy, bottomEdge - minH));
            cur.y = nextY;
            cur.h = bottomEdge - nextY;
          }
          queueGeom(id);
        };
        const onU = () => {
          edge.removeEventListener('pointermove', onM);
          edge.removeEventListener('pointerup', onU);
          edge.removeEventListener('pointercancel', onU);
          const cur = state.widgets[id];
          if (cur && (Math.abs(cur.x - ox) > 2 || Math.abs(cur.y - oy) > 2 || Math.abs(cur.w - ow) > 2 || Math.abs(cur.h - oh) > 2) && window.__cbPushUndo) {
            const nx = cur.x, ny = cur.y, nw = cur.w, nh = cur.h;
            window.__cbPushUndo({
              label: '위젯 크기 조절',
              undo: () => {
                if (state.widgets[id]) {
                  state.widgets[id].x = ox; state.widgets[id].y = oy;
                  state.widgets[id].w = ow; state.widgets[id].h = oh;
                  applyWidgetGeom(id);
                  if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
                }
              },
              redo: () => {
                if (state.widgets[id]) {
                  state.widgets[id].x = nx; state.widgets[id].y = ny;
                  state.widgets[id].w = nw; state.widgets[id].h = nh;
                  applyWidgetGeom(id);
                  if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard();
                }
              }
            });
          }
          persistLocal();
        };
        edge.addEventListener('pointermove', onM);
        edge.addEventListener('pointerup', onU);
        edge.addEventListener('pointercancel', onU);
      });
      win.appendChild(edge);
    });

    // 3. 크기 프리셋은 모서리 끌기와 중복이라 제거 (2026-12-23)
    const drawer = win.querySelector('.w-drawer');
    if (drawer && id === 'w-groups' && !drawer.querySelector('.w-fb-toggle')) {
      const fbBtn = document.createElement('button');
      fbBtn.type = 'button'; fbBtn.className = 'tool-btn w-fb-toggle'; fbBtn.textContent = '피드백 열기/닫기';
      fbBtn.addEventListener('click', () => win.classList.toggle('fb-open'));
      drawer.appendChild(fbBtn);
    }

    // 4. 활동(#w-groups)·소통(#w-comm) 아래쪽 도구 바에 글씨 －/＋ 수동 조절 추가 (위젯별 저장)
    if (drawer && !drawer.querySelector('.w-font-ctrl-group')) {
      const fGroup = document.createElement('span');
      fGroup.className = 'w-font-ctrl-group';
      fGroup.innerHTML =
        '<span class="w-ctrl-lbl">글씨</span>' +
        '<button type="button" class="tool-btn w-font-btn" data-fdelta="-0.1" title="글씨 작게">－</button>' +
        '<span class="w-font-val" title="눌러서 기본 크기(100%)로 복원">100%</span>' +
        '<button type="button" class="tool-btn w-font-btn" data-fdelta="0.1" title="글씨 크게">＋</button>';
      fGroup.querySelectorAll('.w-font-btn').forEach((btn) => {
        btn.addEventListener('click', () => adjustWidgetFontScale(id, Number(btn.dataset.fdelta), false));
      });
      const fVal = fGroup.querySelector('.w-font-val');
      if (fVal) {
        fVal.addEventListener('click', () => adjustWidgetFontScale(id, 0, true));
      }
      drawer.appendChild(fGroup);
    }
  }

  function bindSingleWidget(win) {
    if (!win || win.dataset.bound === '1') return;
    win.dataset.bound = '1';
    const id = win.id;
    win.addEventListener('pointerdown', () => bringToFront(id));
    setupWidgetBundle2Controls(win, id);
    // 길게 누르면 이동 모드: 어디를 잡아도 끌기, 도구는 아래쪽 버튼 줄
    const __pg = win.querySelector('.w-pill-group');
    if (__pg && !__pg.querySelector('.w-move-done-btn')) {
      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'w-pill w-move-done-btn';
      doneBtn.textContent = '✓ 완료';
      doneBtn.title = '이동 모드 종료';
      doneBtn.addEventListener('click', (ev) => { ev.stopPropagation(); win.classList.remove('move-mode'); });
      __pg.insertBefore(doneBtn, __pg.firstChild);
    }
    document.addEventListener('pointerdown', (ev) => {
      if (win.classList.contains('move-mode') && !win.contains(ev.target)) win.classList.remove('move-mode');
    });
    // 컴퓨터: 마우스 오른쪽 버튼으로 이동 모드·도구 줄 열기 (전자칠판은 길게 누르기 유지)
    win.addEventListener('contextmenu', (e) => {
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
      e.preventDefault();
      e.stopPropagation();
      document.querySelectorAll('.widget.move-mode').forEach(x => { if (x !== win) x.classList.remove('move-mode'); });
      win.classList.add('move-mode');
      bringToFront(id);
      showToast('이동 모드 — 위젯을 끌어서 옮기고 ✓ 완료를 누르세요');
    });
    let __lpTimer = null, __lpSx = 0, __lpSy = 0;
    const __startMoveDrag = (e) => {
      const cfg = state.widgets[id];
      if (!cfg || cfg.maximized || cfg.pinned) { if (cfg && cfg.pinned) showToast('위치 고정 중이라 옮길 수 없어요'); return; }
      e.preventDefault(); e.stopPropagation();
      bringToFront(id);
      const sx = e.clientX, sy = e.clientY, ox = cfg.x, oy = cfg.y;
      try { win.setPointerCapture(e.pointerId); } catch (_) {}
      const onM = (ev) => { const cur = state.widgets[id]; if (!cur) return; cur.x = ox + (ev.clientX - sx); cur.y = oy + (ev.clientY - sy); queueGeom(id); };
      const onU = () => {
        win.removeEventListener('pointermove', onM);
        win.removeEventListener('pointerup', onU);
        win.removeEventListener('pointercancel', onU);
        const cur = state.widgets[id];
        if (cur && (Math.abs(cur.x - ox) > 2 || Math.abs(cur.y - oy) > 2) && window.__cbPushUndo) {
          const nx = cur.x, ny = cur.y;
          window.__cbPushUndo({ label: '위젯 이동',
            undo: () => { if (state.widgets[id]) { state.widgets[id].x = ox; state.widgets[id].y = oy; applyWidgetGeom(id); } },
            redo: () => { if (state.widgets[id]) { state.widgets[id].x = nx; state.widgets[id].y = ny; applyWidgetGeom(id); } } });
        }
        persistLocal();
      };
      win.addEventListener('pointermove', onM);
      win.addEventListener('pointerup', onU);
      win.addEventListener('pointercancel', onU);
    };
    win.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      const interactive = e.target && e.target.closest && e.target.closest('button, input, select, textarea, a, .w-drawer, .w-resize-edge, .resize-handle');
      if (win.classList.contains('move-mode')) {
        if (!interactive) __startMoveDrag(e);
        return;
      }
      if (interactive) return;
      // 빈 곳 끌기: 카드·칩·캔버스 위에서는 기존 동작 우선
      const onCard = e.target && e.target.closest && e.target.closest('.att-card,.comm-card,.stu-chip,.group-box,canvas,.notice-editor');
      __lpSx = e.clientX; __lpSy = e.clientY;
      if (!onCard && id !== 'w-board') {
        const sx0 = e.clientX, sy0 = e.clientY;
        const onMove0 = (ev) => {
          if (Math.hypot(ev.clientX - sx0, ev.clientY - sy0) > 8) {
            win.removeEventListener('pointermove', onMove0);
            clearTimeout(__lpTimer); __lpTimer = null;
            __startMoveDrag(ev);
          }
        };
        win.addEventListener('pointermove', onMove0);
        win.addEventListener('pointerup', () => win.removeEventListener('pointermove', onMove0), { once: true });
      }
      clearTimeout(__lpTimer);
      __lpTimer = setTimeout(() => {
        document.querySelectorAll('.widget.move-mode').forEach(x => x.classList.remove('move-mode'));
        win.classList.add('move-mode');
        bringToFront(id);
        showToast('이동 모드 — 위젯을 끌어서 옮기고 ✓ 완료를 누르세요');
        try { if (navigator.vibrate) navigator.vibrate(30); } catch (_) {}
      }, 500);
    }, true);
    win.addEventListener('pointermove', (e) => {
      if (__lpTimer && Math.hypot(e.clientX - __lpSx, e.clientY - __lpSy) > 10) { clearTimeout(__lpTimer); __lpTimer = null; }
    }, true);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(evName => {
      win.addEventListener(evName, () => { clearTimeout(__lpTimer); __lpTimer = null; }, true);
    });
    const dragEl = win.querySelector('.w-float-bar') || win.querySelector('.w-pill-drag');
    if (dragEl) {
      dragEl.addEventListener('pointerdown', (e) => {
        if (e.button === 2) return;
        if (e.target && e.target.closest('button, input, select, a, .w-pill-group')) return;
        const cfg = state.widgets[id];
        if (!cfg || cfg.maximized || cfg.pinned) return;
        e.preventDefault();
        bringToFront(id);
        const sx = e.clientX, sy = e.clientY, ox = cfg.x, oy = cfg.y;
        try { dragEl.setPointerCapture(e.pointerId); } catch (_) {}
        const onM = (ev) => {
          const cur = state.widgets[id];
          if (!cur) return;
          cur.x = ox + (ev.clientX - sx); cur.y = oy + (ev.clientY - sy); queueGeom(id);
        };
        const onU = () => {
          dragEl.removeEventListener('pointermove', onM);
          dragEl.removeEventListener('pointerup', onU);
          dragEl.removeEventListener('pointercancel', onU);
          const cur = state.widgets[id];
          if (cur && (Math.abs(cur.x - ox) > 2 || Math.abs(cur.y - oy) > 2) && window.__cbPushUndo) {
            const nx = cur.x, ny = cur.y;
            window.__cbPushUndo({
              label: '위젯 이동',
              undo: () => { if (state.widgets[id]) { state.widgets[id].x = ox; state.widgets[id].y = oy; applyWidgetGeom(id); } },
              redo: () => { if (state.widgets[id]) { state.widgets[id].x = nx; state.widgets[id].y = ny; applyWidgetGeom(id); } }
            });
          }
          persistLocal();
        };
        dragEl.addEventListener('pointermove', onM);
        dragEl.addEventListener('pointerup', onU);
        dragEl.addEventListener('pointercancel', onU);
      });
    }
    const rz = win.querySelector('.resize-handle');
    if (rz) {
      rz.addEventListener('pointerdown', (e) => {
        const cfg = state.widgets[id];
        if (!cfg || cfg.pinned) return;
        e.preventDefault();
        e.stopPropagation();
        bringToFront(id);
        if (cfg.maximized) {
          // 최대화 상태에서 모서리를 끌면 전체 크기를 시작점으로 삼아 바로 크기 조절
          const ws = document.getElementById('workspace');
          cfg.x = 6; cfg.y = 6;
          cfg.w = Math.max(220, (ws.clientWidth || window.innerWidth) - 12);
          cfg.h = Math.max(150, (ws.clientHeight || (window.innerHeight - 100)) - 12);
          cfg.maximized = false;
          applyWidgetGeom(id);
        }
        const sx = e.clientX, sy = e.clientY, ow = cfg.w, oh = cfg.h;
        rz.setPointerCapture(e.pointerId);
        const onM = (ev) => {
          const cur = state.widgets[id];
          if (!cur) return;
          cur.w = Math.max(160, ow + (ev.clientX - sx)); cur.h = Math.max(120, oh + (ev.clientY - sy)); queueGeom(id);
        };
        const onU = () => {
          rz.removeEventListener('pointermove', onM);
          rz.removeEventListener('pointerup', onU);
          const cur = state.widgets[id];
          if (cur && (Math.abs(cur.w - ow) > 2 || Math.abs(cur.h - oh) > 2) && window.__cbPushUndo) {
            const nw = cur.w, nh = cur.h;
            window.__cbPushUndo({
              label: '위젯 크기 조절',
              undo: () => { if (state.widgets[id]) { state.widgets[id].w = ow; state.widgets[id].h = oh; applyWidgetGeom(id); if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard(); } },
              redo: () => { if (state.widgets[id]) { state.widgets[id].w = nw; state.widgets[id].h = nh; applyWidgetGeom(id); if (id === 'w-board' && window.__cbResizeBoard) window.__cbResizeBoard(); } }
            });
          }
          persistLocal();
        };
        rz.addEventListener('pointermove', onM);
        rz.addEventListener('pointerup', onU);
      });
    }
    const opRange = win.querySelector('.w-op-range');
    if (opRange) {
      opRange.addEventListener('input', () => {
        const cfg = state.widgets[id];
        if (!cfg) return;
        cfg.opacity = Number(opRange.value);
        queueGeom(id);
        persistLocal();
      });
    }
    // 위젯 오른쪽 상단 꾹 누르기 / 오른쪽 클릭 제어 메뉴
    const pillGroup = win.querySelector('.w-pill-group');
    const floatBar = win.querySelector('.w-float-bar');
    if (floatBar) {
      floatBar.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openWidgetCtxMenu(id, e.clientX, e.clientY);
      });
    }
    if (pillGroup) {
      let lpTimer = null, lpSx = 0, lpSy = 0;
      pillGroup.addEventListener('pointerdown', (e) => {
        if (e.button === 2) return;
        lpSx = e.clientX; lpSy = e.clientY;
        clearTimeout(lpTimer);
        lpTimer = setTimeout(() => {
          suppressNextCtxClick = true;
          openWidgetCtxMenu(id, lpSx, lpSy);
          setTimeout(() => { suppressNextCtxClick = false; }, 350);
        }, 450);
      });
      const cancelLp = () => { clearTimeout(lpTimer); };
      pillGroup.addEventListener('pointermove', (e) => {
        if (Math.hypot(e.clientX - lpSx, e.clientY - lpSy) > 10) clearTimeout(lpTimer);
      });
      pillGroup.addEventListener('pointerup', cancelLp);
      pillGroup.addEventListener('pointercancel', cancelLp);
      pillGroup.addEventListener('pointerleave', cancelLp);
    }
  }

  function bindWidgetInteractions() {
    document.querySelectorAll('.widget').forEach(bindSingleWidget);
    // 위젯 제어 메뉴 이벤트
    const ctxMenu = document.getElementById('widget-ctx-menu');
    if (ctxMenu) {
      ctxMenu.addEventListener('click', (e) => {
        const item = e.target.closest('[data-wctx]');
        if (!item || !ctxTargetWidgetId) return;
        const id = ctxTargetWidgetId;
        const cfg = state.widgets[id];
        if (!cfg) return;
        const act = item.dataset.wctx;
        if (act === 'front') { bringToFront(id); persistLocal(); }
        else if (act === 'forward') { stepWidgetZ(id, 1); persistLocal(); }
        else if (act === 'backward') { stepWidgetZ(id, -1); persistLocal(); }
        else if (act === 'back') { sendToBack(id); persistLocal(); }
        else if (act === 'aot') {
          cfg.alwaysOnTop = !cfg.alwaysOnTop;
          bringToFront(id);
          applyWidgetGeom(id);
          persistLocal();
          showToast(cfg.alwaysOnTop ? '항상 위에 고정됨' : '항상 위에 고정 해제');
        } else if (act === 'pin') {
          cfg.pinned = !cfg.pinned;
          applyWidgetGeom(id);
          persistLocal();
          showToast(cfg.pinned ? '위젯 위치 잠금됨' : '위젯 위치 잠금 해제');
        } else if (act === 'min') {
          cfg.minimized = !cfg.minimized;
          if (cfg.minimized) cfg.maximized = false;
          applyWidgets();
          persistLocal();
          showToast(cfg.minimized ? '– 위젯 접힘 (제목줄 – 또는 ⋮ 메뉴로 펼치기)' : '위젯 펼쳐짐');
        } else if (act === 'tools') {
          cfg.toolsOpen = !cfg.toolsOpen;
          applyWidgetGeom(id);
          persistLocal();
        } else if (act === 'max') {
          cfg.maximized = !cfg.maximized;
          cfg.minimized = false;
          applyWidgets();
          persistLocal();
        } else if (act === 'close') {
          closeWidgetWithUndo(id);
        }
        closeWidgetCtxMenu();
      });
      const ctxOp = document.getElementById('wctx-opacity');
      if (ctxOp) {
        ctxOp.addEventListener('input', () => {
          if (!ctxTargetWidgetId || !state.widgets[ctxTargetWidgetId]) return;
          const v = Number(ctxOp.value);
          state.widgets[ctxTargetWidgetId].opacity = v;
          document.getElementById('wctx-opacity-val').textContent = v + '%';
          queueGeom(ctxTargetWidgetId);
          persistLocal();
        });
      }
    }
    document.addEventListener('pointerdown', (e) => {
      if (ctxTargetWidgetId && !e.target.closest('#widget-ctx-menu') && !e.target.closest('.w-menu-btn')) closeWidgetCtxMenu();
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeWidgetCtxMenu(); });

    document.addEventListener('click', (e) => {
      if (suppressNextCtxClick) { e.preventDefault(); e.stopPropagation(); return; }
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
        if (id === 'w-voice') { refreshVoiceStudentSelect(); if (typeof syncRemoteVoices === 'function') syncRemoteVoices(true); }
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
      const pinBtn = e.target.closest('.w-pin-btn');
      if (pinBtn) {
        const w = pinBtn.closest('.widget');
        if (w) {
          state.widgets[w.id].pinned = !state.widgets[w.id].pinned;
          persistLocal();
          applyWidgetGeom(w.id);
          showToast(state.widgets[w.id].pinned ? '위젯 위치 고정' : '위젯 고정 해제');
        }
        return;
      }
      const menuBtn = e.target.closest('.w-menu-btn');
      if (menuBtn) {
        e.stopPropagation();
        const w = menuBtn.closest('.widget');
        if (w) {
          const menuEl = document.getElementById('widget-ctx-menu');
          if (ctxTargetWidgetId === w.id && menuEl && menuEl.classList.contains('open')) {
            closeWidgetCtxMenu();
          } else {
            const r = menuBtn.getBoundingClientRect();
            openWidgetCtxMenu(w.id, r.left, r.bottom + 4);
          }
        }
        return;
      }
      const toolBtn = e.target.closest('.w-pill-tools');
      if (toolBtn) {
        const w = toolBtn.closest('.widget');
        if (w) { state.widgets[w.id].toolsOpen = !state.widgets[w.id].toolsOpen; persistLocal(); applyWidgetGeom(w.id); }
      }
    });
  }
