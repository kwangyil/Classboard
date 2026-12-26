  // === 1. 판서 보드: 3-레이어 증분 렌더링 (#lyBg/#lyInk/#lyLive) + 배경 6종(줄노트 포함) + 직선/도형 + 글상자 크기 + 활동지 꽉차게/핀치줌 ===
  const BOARD_BGS = [
    { name: '칠판', fill: '#1e293b', grid: null },
    { name: '화이트보드', fill: '#ffffff', grid: null },
    { name: '줄노트', fill: '#ffffff', grid: 'lined' },
    { name: '모눈', fill: '#ffffff', grid: 'grid' },
    { name: '도트', fill: '#ffffff', grid: 'dot' },
    { name: '한지', fill: '#fdf8ee', grid: null }
  ];
  function initBoardCanvas() {
    const stage = document.getElementById('board-stage');
    const cvBg = document.getElementById('lyBg'), ctxBg = cvBg.getContext('2d');
    const cvInk = document.getElementById('lyInk'), ctxInk = cvInk.getContext('2d');
    const cvLive = document.getElementById('lyLive'), ctxLive = cvLive.getContext('2d');
    let tool = 'pen', color = '#ffffff', penWidth = 4, drawing = false;
    const PEN_COLOR_NAMES = {
      '#ffffff': '흰색', '#000000': '검정', '#facc15': '노랑', '#4ade80': '초록',
      '#38bdf8': '하늘', '#f472b6': '분홍', '#fb923c': '주황', '#ef4444': '빨강'
    };
    function syncPenColorUI() {
      const norm = String(color || '#ffffff').toLowerCase();
      document.querySelectorAll('.color-dot').forEach(x => x.classList.toggle('active', String(x.dataset.color || '').toLowerCase() === norm));
      const sw = document.getElementById('board-cur-color-swatch');
      const nm = document.getElementById('board-cur-color-name');
      if (sw) sw.style.background = color;
      document.documentElement.style.setProperty('--pen', color);
      if (nm) nm.textContent = PEN_COLOR_NAMES[norm] || color;
    }
    function setBoardPenColor(nextColor) {
      color = nextColor;
      syncPenColorUI();
    }
    function isLightPenColor(hex) {
      const norm = String(hex || '').toLowerCase().trim();
      return norm === '#ffffff' || norm === '#fff' || norm === '#f8fafc' || norm === '#fdf8ee';
    }
    function isDarkPenColor(hex) {
      const norm = String(hex || '').toLowerCase().trim();
      return norm === '#000000' || norm === '#000' || norm === '#111827' || norm === '#0f172a' || norm === '#1e293b';
    }
    function autoSwitchPenColorForSurface(reason) {
      const sc = curScene();
      const isLightSurface = !!sc.sheet || (((sc.bg || 0) % BOARD_BGS.length) !== 0);
      if (isLightSurface) {
        if (isLightPenColor(color)) {
          setBoardPenColor('#000000');
          return '#000000';
        }
        return null;
      }
      if (isDarkPenColor(color)) {
        setBoardPenColor('#ffffff');
        return '#ffffff';
      }
      return null;
    }
    let tbFontSize = 18, selectedTbId = null;
    let currentStroke = null, lastPt = null, drawPointerId = null;
    const sheetCache = {};
    const pdfCache = {};
    const activePointers = new Map();
    let pinchState = null;

    function ensurePages(sc) {
      if (!Array.isArray(sc.pages) || !sc.pages.length) {
        sc.pages = [{ strokes: sc.strokes || [], textBoxes: sc.textBoxes || [], bg: sc.bg || 0, sheet: sc.sheet || null }];
        sc.pageIdx = 0;
      }
      if (typeof sc.pageIdx !== 'number' || sc.pageIdx < 0 || sc.pageIdx >= sc.pages.length) sc.pageIdx = 0;
      return sc.pages;
    }
    function curScene() {
      if (!state.scenes[state.sceneIdx]) state.sceneIdx = 0;
      const sc = state.scenes[state.sceneIdx];
      return ensurePages(sc)[sc.pageIdx];
    }
    function curStrokes() {
      const sc = curScene();
      if (!Array.isArray(sc.strokes)) sc.strokes = [];
      return sc.strokes;
    }
    function updateSceneBadge() {
      const el = document.getElementById('board-scene-badge');
      const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
      if (el) el.textContent = `${sc.pageIdx + 1}/${sc.pages.length}`;
      const nav = document.getElementById('scene-nav-label'); if (nav) nav.textContent = `${state.sceneIdx + 1}/${state.scenes.length}`;
      if (window.__cbRemoteNotify) window.__cbRemoteNotify();
    }
    function distToSegment(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1, dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return Math.hypot(px - x1, py - y1);
      let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }
    function hitTestStroke(x, y) {
      const list = curStrokes();
      for (let i = list.length - 1; i >= 0; i--) {
        const st = list[i];
        if (!st || st.tool === 'eraser') continue;
        const pts = st.points || [];
        const threshold = Math.max(12, (st.width || 4) * 2.5);
        if (st.tool === 'line' && pts.length >= 2) {
          if (distToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= threshold) return i;
          continue;
        }
        if (st.tool === 'rect' && pts.length >= 2) {
          const x1 = Math.min(pts[0].x, pts[1].x), y1 = Math.min(pts[0].y, pts[1].y);
          const x2 = Math.max(pts[0].x, pts[1].x), y2 = Math.max(pts[0].y, pts[1].y);
          if (
            distToSegment(x, y, x1, y1, x2, y1) <= threshold ||
            distToSegment(x, y, x2, y1, x2, y2) <= threshold ||
            distToSegment(x, y, x2, y2, x1, y2) <= threshold ||
            distToSegment(x, y, x1, y2, x1, y1) <= threshold
          ) return i;
          continue;
        }
        if (st.tool === 'circle' && pts.length >= 2) {
          const cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
          const rx = Math.max(1, Math.abs(pts[1].x - pts[0].x) / 2);
          const ry = Math.max(1, Math.abs(pts[1].y - pts[0].y) / 2);
          const nx = (x - cx) / rx, ny = (y - cy) / ry;
          const normDist = Math.hypot(nx, ny);
          const avgR = (rx + ry) / 2;
          if (Math.abs(normDist - 1) * avgR <= threshold) return i;
          continue;
        }
        for (let j = 0; j < pts.length; j++) {
          if (Math.hypot(x - pts[j].x, y - pts[j].y) <= threshold) return i;
          if (j > 0 && distToSegment(x, y, pts[j - 1].x, pts[j - 1].y, pts[j].x, pts[j].y) <= threshold) return i;
        }
      }
      return -1;
    }
    function drawSheetOn(ctx, sh) {
      if (!sh) return;
      const key = `${sh.kind}|${sh.page || 1}|${sh.rot || 0}|${String(sh.dataUrl || '').slice(-40)}`;
      const cached = sheetCache[key];
      if (!cached) {
        if (sh.kind === 'img') {
          const im = new Image();
          im.onload = () => { sheetCache[key] = { el: im, w: im.naturalWidth, h: im.naturalHeight }; drawBg(); };
          im.src = sh.dataUrl;
        } else if (sh.kind === 'pdf' && window.pdfjsLib) {
          const renderPdf = (doc) => {
            sh.totalPages = doc.numPages;
            const pgNum = Math.max(1, Math.min(sh.page || 1, doc.numPages));
            document.getElementById('sheetPgLbl').textContent = `${pgNum}/${doc.numPages}`;
            doc.getPage(pgNum).then(pg => {
              const vp = pg.getViewport({ scale: 1.5 });
              const off = document.createElement('canvas');
              off.width = vp.width; off.height = vp.height;
              return pg.render({ canvasContext: off.getContext('2d'), viewport: vp }).promise.then(() => {
                sheetCache[key] = { el: off, w: off.width, h: off.height };
                drawBg();
              });
            }).catch(() => showToast('PDF 페이지를 불러오지 못했습니다.'));
          };
          if (pdfCache[sh.pdfKey]) {
            renderPdf(pdfCache[sh.pdfKey]);
          } else if (sh.pdfData) {
            pdfjsLib.getDocument({ data: sh.pdfData }).promise.then(doc => {
              pdfCache[sh.pdfKey] = doc;
              renderPdf(doc);
            }).catch(() => showToast('PDF 파일을 열지 못했습니다.'));
          }
        }
        return;
      }
      const cw = cvBg.width, ch = cvBg.height;
      const rot = ((sh.rot || 0) % 360) * Math.PI / 180;
      const swap = ((sh.rot || 0) % 180) !== 0;
      const iw = swap ? cached.h : cached.w;
      const ih = swap ? cached.w : cached.h;
      const baseScale = Math.min(cw / iw, ch / ih);
      const scale = baseScale * (sh.zoom || 1);
      ctx.save();
      ctx.translate(cw / 2 + (sh.ox || 0), ch / 2 + (sh.oy || 0));
      ctx.rotate(rot);
      ctx.drawImage(cached.el, -(cached.w * scale) / 2, -(cached.h * scale) / 2, cached.w * scale, cached.h * scale);
      ctx.restore();
    }
    function drawBg() {
      const sc = curScene();
      document.getElementById('w-board').classList.toggle('on-paper', !!sc.sheet || ((sc.bg || 0) % BOARD_BGS.length) !== 0);
      document.querySelectorAll('[data-board-bg]').forEach(b => b.classList.toggle('active', Number(b.dataset.boardBg) === (sc.bg || 0) % BOARD_BGS.length));
      const bgDef = BOARD_BGS[(sc.bg || 0) % BOARD_BGS.length];
      ctxBg.clearRect(0, 0, cvBg.width, cvBg.height);
      ctxBg.fillStyle = bgDef.fill;
      ctxBg.fillRect(0, 0, cvBg.width, cvBg.height);
      if (bgDef.grid === 'lined') {
        ctxBg.strokeStyle = 'rgba(148,163,184,0.42)';
        ctxBg.lineWidth = 1;
        for (let y = 34; y < cvBg.height; y += 30) {
          ctxBg.beginPath(); ctxBg.moveTo(0, y); ctxBg.lineTo(cvBg.width, y); ctxBg.stroke();
        }
        ctxBg.strokeStyle = 'rgba(239,68,68,0.32)';
        ctxBg.beginPath(); ctxBg.moveTo(42, 0); ctxBg.lineTo(42, cvBg.height); ctxBg.stroke();
      } else if (bgDef.grid === 'grid') {
        ctxBg.strokeStyle = 'rgba(148,163,184,0.28)';
        ctxBg.lineWidth = 1;
        for (let x = 24; x < cvBg.width; x += 24) { ctxBg.beginPath(); ctxBg.moveTo(x, 0); ctxBg.lineTo(x, cvBg.height); ctxBg.stroke(); }
        for (let y = 24; y < cvBg.height; y += 24) { ctxBg.beginPath(); ctxBg.moveTo(0, y); ctxBg.lineTo(cvBg.width, y); ctxBg.stroke(); }
      } else if (bgDef.grid === 'dot') {
        ctxBg.fillStyle = 'rgba(148,163,184,0.45)';
        for (let x = 20; x < cvBg.width; x += 24) {
          for (let y = 20; y < cvBg.height; y += 24) { ctxBg.fillRect(x, y, 2, 2); }
        }
      }
      if (sc.sheet) {
        drawSheetOn(ctxBg, sc.sheet);
        document.getElementById('sheetbar').classList.add('show');
        document.getElementById('sheetPgLbl').textContent = `${sc.sheet.page || 1}/${sc.sheet.totalPages || 1}`;
      } else {
        document.getElementById('sheetbar').classList.remove('show');
      }
    }
    function paintStroke(ctx, st) {
      const pts = st.points || [];
      if (!pts.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (st.tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = st.width || 24;
      } else if (st.tool === 'highlighter') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = st.color || '#facc15';
        ctx.lineWidth = (st.width || 4) * 3;
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = st.color || '#ffffff';
        ctx.lineWidth = st.width || 4;
      }
      if (st.tool === 'line' && pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.stroke();
      } else if (st.tool === 'rect' && pts.length >= 2) {
        const x = Math.min(pts[0].x, pts[1].x), y = Math.min(pts[0].y, pts[1].y);
        const w = Math.abs(pts[1].x - pts[0].x), h = Math.abs(pts[1].y - pts[0].y);
        ctx.strokeRect(x, y, w, h);
      } else if (st.tool === 'circle' && pts.length >= 2) {
        const cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
        const rx = Math.max(1, Math.abs(pts[1].x - pts[0].x) / 2);
        const ry = Math.max(1, Math.abs(pts[1].y - pts[0].y) / 2);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        if (pts.length === 1) ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
        else for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }
    function redrawInk() {
      ctxInk.clearRect(0, 0, cvInk.width, cvInk.height);
      ctxLive.clearRect(0, 0, cvLive.width, cvLive.height);
      curStrokes().forEach(st => paintStroke(ctxInk, st));
    }
    function liveDot(p) {
      ctxLive.save();
      ctxLive.lineCap = 'round';
      ctxLive.lineJoin = 'round';
      if (tool === 'highlighter') {
        ctxLive.globalAlpha = 0.35;
        ctxLive.strokeStyle = color;
        ctxLive.lineWidth = penWidth * 3;
      } else {
        ctxLive.strokeStyle = color;
        ctxLive.lineWidth = penWidth;
      }
      ctxLive.beginPath();
      ctxLive.moveTo(p.x, p.y);
      ctxLive.lineTo(p.x + 0.1, p.y + 0.1);
      ctxLive.stroke();
      ctxLive.restore();
    }
    function segTo(from, to) {
      ctxLive.save();
      ctxLive.lineCap = 'round';
      ctxLive.lineJoin = 'round';
      if (tool === 'highlighter') {
        ctxLive.globalAlpha = 0.35;
        ctxLive.strokeStyle = color;
        ctxLive.lineWidth = penWidth * 3;
      } else {
        ctxLive.strokeStyle = color;
        ctxLive.lineWidth = penWidth;
      }
      ctxLive.beginPath();
      ctxLive.moveTo(from.x, from.y);
      ctxLive.lineTo(to.x, to.y);
      ctxLive.stroke();
      ctxLive.restore();
    }
    function eraseTo(from, to) {
      ctxInk.save();
      ctxInk.globalCompositeOperation = 'destination-out';
      ctxInk.lineCap = 'round';
      ctxInk.lineJoin = 'round';
      ctxInk.lineWidth = 24;
      ctxInk.beginPath();
      ctxInk.moveTo(from.x, from.y);
      ctxInk.lineTo(to.x, to.y);
      ctxInk.stroke();
      ctxInk.restore();
    }
    function sizeLayers() {
      const w = Math.max(1, stage.clientWidth);
      const h = Math.max(1, stage.clientHeight);
      if (cvBg.width === w && cvBg.height === h) return;
      [cvBg, cvInk, cvLive].forEach(c => { c.width = w; c.height = h; });
      drawBg();
      redrawInk();
    }
    window.__cbResizeBoard = sizeLayers;
    if (typeof ResizeObserver === 'function') new ResizeObserver(sizeLayers).observe(stage);

    const tbSizeRange = document.getElementById('board-tb-size');
    const tbSizeVal = document.getElementById('board-tb-size-val');
    function syncTbSizeUI(val) {
      tbFontSize = Math.max(12, Math.min(48, Number(val) || 18));
      if (tbSizeRange) tbSizeRange.value = String(tbFontSize);
      if (tbSizeVal) tbSizeVal.textContent = tbFontSize + 'px';
    }
    if (tbSizeRange) {
      tbSizeRange.addEventListener('input', () => {
        syncTbSizeUI(tbSizeRange.value);
        if (selectedTbId) {
          const sc = curScene();
          const tb = (sc.textBoxes || []).find(t => t.id === selectedTbId);
          if (tb) {
            tb.fontSize = tbFontSize;
            const domBox = document.querySelector(`#board-text-layer .board-textbox[data-tbid="${selectedTbId}"]`);
            if (domBox) domBox.style.fontSize = tbFontSize + 'px';
            persistLocal();
          }
        }
      });
    }
    function selectBoardTextBox(tbId) {
      selectedTbId = tbId;
      document.querySelectorAll('#board-text-layer .board-textbox').forEach(el => {
        el.classList.toggle('selected', el.dataset.tbid === tbId);
      });
      if (tbId) {
        const tb = (curScene().textBoxes || []).find(t => t.id === tbId);
        if (tb && tb.fontSize) syncTbSizeUI(tb.fontSize);
      }
    }

    function renderBoardTextBoxes() {
      const layer = document.getElementById('board-text-layer');
      if (!layer) return;
      const sc = curScene();
      if (!Array.isArray(sc.textBoxes)) sc.textBoxes = [];
      layer.innerHTML = '';
      sc.textBoxes.forEach((tb, idx) => {
        const box = document.createElement('div');
        box.className = 'board-textbox' + (tool === 'move' ? ' move-mode' : '') + (tb.id === selectedTbId ? ' selected' : '');
        box.dataset.tbid = tb.id || ('tb_' + idx);
        box.style.left = (tb.x || 20) + 'px';
        box.style.top = (tb.y || 20) + 'px';
        box.style.fontSize = (tb.fontSize || 18) + 'px';
        box.style.color = (tb.color && tb.color !== '#ffffff') ? tb.color : '#0f172a';
        const ed = document.createElement('div');
        ed.className = 'tb-edit';
        ed.contentEditable = tool === 'move' ? 'false' : 'true';
        ed.textContent = tb.text || '';
        ed.addEventListener('focus', () => selectBoardTextBox(tb.id));
        ed.addEventListener('input', () => { tb.text = ed.textContent; persistLocal(); });
        const del = document.createElement('button');
        del.className = 'tb-del';
        del.textContent = '×';
        del.title = '글상자 삭제';
        del.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
          const removed = sc.textBoxes.splice(idx, 1)[0];
          if (selectedTbId === tb.id) selectedTbId = null;
          if (window.__cbPushUndo && removed) {
            window.__cbPushUndo({
              label: '글상자 삭제',
              undo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) { targetSc.textBoxes.splice(idx, 0, removed); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
              },
              redo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) {
                  const pos = targetSc.textBoxes.findIndex(x => x.id === removed.id);
                  if (pos > -1) targetSc.textBoxes.splice(pos, 1);
                  state.sceneIdx = sIdx; window.__cbRefreshBoard();
                }
              }
            });
          }
          persistLocal();
          renderBoardTextBoxes();
        });
        box.addEventListener('pointerdown', (ev) => {
          if (ev.target === del) return;
          selectBoardTextBox(tb.id);
          if (tool !== 'move' && ev.target === ed) return;
          ev.preventDefault();
          ev.stopPropagation();
          const sx = ev.clientX, sy = ev.clientY, ox = tb.x || 0, oy = tb.y || 0;
          box.setPointerCapture(ev.pointerId);
          const onM = (mv) => {
            tb.x = Math.max(0, ox + (mv.clientX - sx));
            tb.y = Math.max(0, oy + (mv.clientY - sy));
            box.style.left = tb.x + 'px';
            box.style.top = tb.y + 'px';
          };
          const onU = () => {
            box.removeEventListener('pointermove', onM);
            box.removeEventListener('pointerup', onU);
            if ((Math.abs(tb.x - ox) > 2 || Math.abs(tb.y - oy) > 2) && window.__cbPushUndo) {
              const nx = tb.x, ny = tb.y, sIdx = state.sceneIdx, pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
              window.__cbPushUndo({
                label: '글상자 이동',
                undo: () => { tb.x = ox; tb.y = oy; state.sceneIdx = sIdx; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx; window.__cbRefreshBoard(); },
                redo: () => { tb.x = nx; tb.y = ny; state.sceneIdx = sIdx; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx; window.__cbRefreshBoard(); }
              });
            }
            persistLocal();
          };
          box.addEventListener('pointermove', onM);
          box.addEventListener('pointerup', onU);
        });
        box.appendChild(ed);
        box.appendChild(del);
        layer.appendChild(box);
      });
    }
    window.__cbRefreshBoard = () => { updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); };
    window.__cbExportAllScenes = () => {
      const origIdx = state.sceneIdx;
      const out = [];
      const off = document.createElement('canvas');
      off.width = Math.max(640, cvBg.width || 640);
      off.height = Math.max(400, cvBg.height || 400);
      const octx = off.getContext('2d');
      state.scenes.forEach((sc0, idx) => {
        ensurePages(sc0);
        sc0.pages.forEach((sc, pIdx) => {
        const hasContent = (sc.strokes && sc.strokes.length) || (sc.textBoxes && sc.textBoxes.length) || sc.sheet;
        if (!hasContent) return;
        state.sceneIdx = idx; sc0.pageIdx = pIdx;
        drawBg(); redrawInk();
        octx.clearRect(0, 0, off.width, off.height);
        octx.drawImage(cvBg, 0, 0, off.width, off.height);
        octx.drawImage(cvInk, 0, 0, off.width, off.height);
        (sc.textBoxes || []).forEach(tb => {
          const fs = tb.fontSize || 18;
          octx.save();
          octx.fillStyle = 'rgba(255,255,255,0.92)';
          octx.fillRect(tb.x || 20, tb.y || 20, Math.max(180, fs * 10), fs + 14);
          octx.fillStyle = (tb.color && tb.color !== '#ffffff') ? tb.color : '#0f172a';
          octx.font = `bold ${fs}px sans-serif`;
          octx.fillText(String(tb.text || '').slice(0, 40), (tb.x || 20) + 6, (tb.y || 20) + fs + 4);
          octx.restore();
        });
        out.push({ title: '수업화면' + (idx + 1) + '-판서' + (pIdx + 1), imageDataUrl: off.toDataURL('image/png') });
        });
      });
      state.sceneIdx = origIdx;
      drawBg(); redrawInk(); renderBoardTextBoxes();
      return out;
    };
    window.__cbSetBoardImage = (dataUrl) => {
      curScene().sheet = { kind: 'img', dataUrl, zoom: 1, rot: 0, ox: 0, oy: 0, page: 1, totalPages: 1 };
      const autoCol = autoSwitchPenColorForSurface('sheet');
      state.widgets['w-board'].visible = true;
      bringToFront('w-board');
      applyWidgets();
      drawBg();
      persistLocal();
      showToast(autoCol ? '활동지를 띄웠습니다. 흰 펜을 검정으로 자동 전환했습니다.' : '활동지를 띄웠습니다.');
    };
    sizeLayers();
    updateSceneBadge();
    renderBoardTextBoxes();
    syncPenColorUI();
    window.addEventListener('resize', sizeLayers);
    const TOOL_GROUP = { 'stroke-eraser': 'eraser', line: 'shape', rect: 'shape', circle: 'shape' };
    let lastShape = 'line';
    function syncToolUI() {
      document.querySelectorAll('[data-btool]').forEach(x => x.classList.toggle('active', x.dataset.btool === tool));
      const grp = TOOL_GROUP[tool] || tool;
      document.querySelectorAll('[data-tool-group]').forEach(x => x.classList.toggle('active', x.dataset.toolGroup === grp));
      if (grp === 'shape') lastShape = tool;
    }
    // 지우개·글자·도형은 누르면 도구가 바로 잡히고, 고를 것이 위에 펼쳐진다
    document.querySelectorAll('.pen-btn:not([data-btool])').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.toolGroup;
      if ((TOOL_GROUP[tool] || tool) === k) return;
      tool = k === 'shape' ? lastShape : k;
      syncToolUI();
      cvLive.style.cursor = tool === 'text' ? 'text' : 'crosshair';
      renderBoardTextBoxes();
      if (tool === 'text') showToast('칠판을 누르면 글상자가 생깁니다');
    }));
    document.querySelectorAll('[data-btool]').forEach(b => b.addEventListener('click', () => {
      tool = b.dataset.btool;
      syncToolUI();
      if (b.classList.contains('pen-btn')) setWidgetPan(document.getElementById('w-board'), null);
      cvLive.style.cursor = tool === 'move' ? 'grab' : tool === 'text' ? 'text' : 'crosshair';
      renderBoardTextBoxes();
    }));
    document.querySelectorAll('[data-bwidth]').forEach(b => b.addEventListener('click', () => {
      penWidth = Number(b.dataset.bwidth) || 4;
      document.querySelectorAll('[data-bwidth]').forEach(x => x.classList.toggle('active', Number(x.dataset.bwidth) === penWidth));
    }));
    document.querySelectorAll('.color-dot').forEach(d => d.addEventListener('click', () => {
      setBoardPenColor(d.dataset.color);
      if (tool === 'eraser' || tool === 'stroke-eraser') tool = 'pen';
      syncToolUI();
    }));
    syncToolUI();
    document.querySelectorAll('[data-board-bg]').forEach(b => b.addEventListener('click', () => {
      curScene().bg = Number(b.dataset.boardBg);
      autoSwitchPenColorForSurface('bg');
      drawBg();
      persistLocal();
    }));
    document.getElementById('btn-board-sheet').addEventListener('click', () => {
      document.getElementById('file-board-sheet').click();
    });
    document.getElementById('file-board-sheet').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const fr = new FileReader();
        fr.onload = () => {
          const pdfKey = 'pdf_' + Date.now();
          curScene().sheet = { kind: 'pdf', pdfKey, pdfData: new Uint8Array(fr.result), page: 1, totalPages: 1, zoom: 1, rot: 0, ox: 0, oy: 0 };
          const autoCol = autoSwitchPenColorForSurface('sheet');
          drawBg();
          showToast(autoCol ? 'PDF 활동지를 열었습니다. 흰 펜을 검정으로 자동 전환했습니다.' : 'PDF 활동지를 열었습니다.');
        };
        fr.readAsArrayBuffer(file);
      } else {
        const fr = new FileReader();
        fr.onload = () => window.__cbSetBoardImage(fr.result);
        fr.readAsDataURL(file);
      }
    });
    document.getElementById('sheetFit').addEventListener('click', () => { const sh = curScene().sheet; if (sh) { sh.zoom = 1; sh.ox = 0; sh.oy = 0; drawBg(); } });
    document.getElementById('sheetIn').addEventListener('click', () => { const sh = curScene().sheet; if (sh) { sh.zoom = Math.min(5, (sh.zoom || 1) * 1.15); drawBg(); } });
    document.getElementById('sheetOut').addEventListener('click', () => { const sh = curScene().sheet; if (sh) { sh.zoom = Math.max(0.3, (sh.zoom || 1) / 1.15); drawBg(); } });
    document.getElementById('sheetRot').addEventListener('click', () => { const sh = curScene().sheet; if (sh) { sh.rot = ((sh.rot || 0) + 90) % 360; drawBg(); } });
    document.getElementById('sheetPgPrev').addEventListener('click', () => { const sh = curScene().sheet; if (sh && sh.page > 1) { sh.page--; drawBg(); } });
    document.getElementById('sheetPgNext').addEventListener('click', () => { const sh = curScene().sheet; if (sh && sh.page < (sh.totalPages || 1)) { sh.page++; drawBg(); } });
    document.getElementById('sheetClose').addEventListener('click', () => { curScene().sheet = null; autoSwitchPenColorForSurface('close'); drawBg(); persistLocal(); });
    function saveSceneLayout() {
      const sc = state.scenes[state.sceneIdx]; if (!sc) return;
      sc.widgets = JSON.parse(JSON.stringify(state.widgets));
      sc.noticeItems = JSON.parse(JSON.stringify(state.noticeItems || []));
      sc.noticeText = state.noticeText || '';
    }
    function loadSceneLayout() {
      const sc = state.scenes[state.sceneIdx]; if (!sc) return;
      if (sc.widgets) { state.widgets = Object.assign(defaultWidgets(), JSON.parse(JSON.stringify(sc.widgets))); if ('w-mask' in state.widgets) delete state.widgets['w-mask']; }
      if (sc.noticeItems) { state.noticeItems = JSON.parse(JSON.stringify(sc.noticeItems)); state.noticeText = sc.noticeText || ''; if (typeof syncNoticeWidgetsFromState === 'function') syncNoticeWidgetsFromState(); }
      applyWidgets();
      selectedTbId = null;
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
    }
    function deleteSceneAt(targetIdx) {
      if (state.scenes.length <= 1) { showToast('수업 화면이 하나뿐이라 없앨 수 없습니다.'); return false; }
      saveSceneLayout();
      const removedIdx = Math.max(0, Math.min(targetIdx, state.scenes.length - 1));
      const removedScene = JSON.parse(JSON.stringify(state.scenes[removedIdx]));
      state.scenes.splice(removedIdx, 1);
      if (state.sceneIdx > removedIdx) state.sceneIdx--;
      if (state.sceneIdx >= state.scenes.length) state.sceneIdx = state.scenes.length - 1;
      loadSceneLayout();
      if (window.__cbPushUndo) {
        window.__cbPushUndo({
          label: '수업 화면 삭제',
          undo: () => {
            saveSceneLayout();
            const ins = Math.max(0, Math.min(removedIdx, state.scenes.length));
            state.scenes.splice(ins, 0, JSON.parse(JSON.stringify(removedScene)));
            state.sceneIdx = ins;
            loadSceneLayout();
          },
          redo: () => {
            if (state.scenes.length <= 1) return;
            saveSceneLayout();
            const found = state.scenes.findIndex(s => s && s.id === removedScene.id);
            const delIdx = found > -1 ? found : Math.max(0, Math.min(removedIdx, state.scenes.length - 1));
            state.scenes.splice(delIdx, 1);
            if (state.sceneIdx >= state.scenes.length) state.sceneIdx = state.scenes.length - 1;
            loadSceneLayout();
          }
        });
      }
      showToast('수업 화면 삭제됨 (취소로 복구 가능)');
      return true;
    }
    window.__cbSaveSceneLayout = saveSceneLayout;
    window.__cbLoadSceneLayout = loadSceneLayout;
    window.__cbDeleteSceneAt = deleteSceneAt;
    document.getElementById('btn-board-scene-add').addEventListener('click', () => {
      const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
      sc.pages.push({ strokes: [], textBoxes: [], bg: curScene().bg || 0, sheet: null });
      sc.pageIdx = sc.pages.length - 1; selectedTbId = null;
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
      showToast('판서 쪽 추가');
    });
    document.getElementById('btn-board-page-prev').addEventListener('click', () => {
      const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
      if (sc.pageIdx <= 0) { showToast('첫 판서 쪽입니다.'); return; }
      sc.pageIdx--; selectedTbId = null;
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
    });
    document.getElementById('btn-board-page-next').addEventListener('click', () => {
      const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
      if (sc.pageIdx >= sc.pages.length - 1) { showToast('마지막 판서 쪽입니다. ➕ 판서 쪽으로 추가하세요.'); return; }
      sc.pageIdx++; selectedTbId = null;
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
    });
    document.getElementById('btn-board-page-del').addEventListener('click', () => {
      const sIdx = state.sceneIdx;
      const sc = state.scenes[sIdx]; ensurePages(sc);
      if (sc.pages.length <= 1) { showToast('판서 쪽이 하나뿐이라 없앨 수 없습니다.'); return; }
      const pIdx = sc.pageIdx;
      const removedPage = JSON.parse(JSON.stringify(sc.pages[pIdx]));
      sc.pages.splice(pIdx, 1);
      if (sc.pageIdx >= sc.pages.length) sc.pageIdx = sc.pages.length - 1;
      selectedTbId = null;
      if (window.__cbPushUndo) {
        window.__cbPushUndo({
          label: '판서 쪽 삭제',
          undo: () => {
            const target = state.scenes[sIdx];
            if (!target) return;
            ensurePages(target);
            const ins = Math.max(0, Math.min(pIdx, target.pages.length));
            target.pages.splice(ins, 0, JSON.parse(JSON.stringify(removedPage)));
            state.sceneIdx = sIdx;
            target.pageIdx = ins;
            loadSceneLayout();
          },
          redo: () => {
            const target = state.scenes[sIdx];
            if (!target) return;
            ensurePages(target);
            if (target.pages.length <= 1) return;
            const delAt = Math.max(0, Math.min(pIdx, target.pages.length - 1));
            target.pages.splice(delAt, 1);
            if (target.pageIdx >= target.pages.length) target.pageIdx = target.pages.length - 1;
            state.sceneIdx = sIdx;
            loadSceneLayout();
          }
        });
      }
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
      showToast('판서 쪽 삭제됨 (취소로 복구 가능)');
    });
    document.getElementById('btn-scene-prev').addEventListener('click', () => {
      if (state.sceneIdx <= 0) { showToast('첫 수업 화면입니다.'); return; }
      saveSceneLayout(); state.sceneIdx--; loadSceneLayout();
    });
    document.getElementById('btn-scene-next').addEventListener('click', () => {
      if (state.sceneIdx >= state.scenes.length - 1) {
        document.getElementById('btn-screen-add').click();
        return;
      }
      saveSceneLayout(); state.sceneIdx++; loadSceneLayout();
    });
    window.__cbRemoteBoard = {
      getInfo: () => {
        const sc = state.scenes[state.sceneIdx];
        const pages = sc ? ensurePages(sc) : [];
        return {
          sceneIdx: state.sceneIdx || 0,
          sceneCount: (state.scenes || []).length || 1,
          pageIdx: sc ? (sc.pageIdx || 0) : 0,
          pageCount: pages.length || 1
        };
      },
      scenePrev: () => {
        if (state.sceneIdx <= 0) { showToast('첫 수업 화면입니다.'); return { ok: false, message: '첫 수업 화면입니다.' }; }
        saveSceneLayout(); state.sceneIdx--; loadSceneLayout();
        return { ok: true, message: `수업 화면 ${state.sceneIdx + 1}/${state.scenes.length}` };
      },
      sceneNextNoCreate: () => {
        if (state.sceneIdx >= state.scenes.length - 1) { showToast('마지막 수업 화면입니다.'); return { ok: false, message: '마지막 수업 화면입니다.' }; }
        saveSceneLayout(); state.sceneIdx++; loadSceneLayout();
        return { ok: true, message: `수업 화면 ${state.sceneIdx + 1}/${state.scenes.length}` };
      },
      pagePrev: () => {
        const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
        if (sc.pageIdx <= 0) { showToast('첫 판서 쪽입니다.'); return { ok: false, message: '첫 판서 쪽입니다.' }; }
        document.getElementById('btn-board-page-prev').click();
        return { ok: true, message: `판서 ${sc.pageIdx + 1}/${sc.pages.length}` };
      },
      pageNext: () => {
        const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
        if (sc.pageIdx >= sc.pages.length - 1) { showToast('마지막 판서 쪽입니다.'); return { ok: false, message: '마지막 판서 쪽입니다.' }; }
        document.getElementById('btn-board-page-next').click();
        return { ok: true, message: `판서 ${sc.pageIdx + 1}/${sc.pages.length}` };
      },
      liveStroke: (payload) => {
        if (!payload || !Array.isArray(payload.points) || !payload.points.length) return { ok: false, message: '좌표 없음' };
        const bCfg = state.widgets && state.widgets['w-board'];
        if (bCfg && (!bCfg.visible || bCfg.minimized)) {
          bCfg.visible = true;
          bCfg.minimized = false;
          bringToFront('w-board');
          applyWidgets();
        }
        sizeLayers();
        const w = Math.max(1, cvLive.width), h = Math.max(1, cvLive.height);
        const pts = payload.points.map(p => ({ x: Math.max(0, Math.min(1, Number(p.x) || 0)) * w, y: Math.max(0, Math.min(1, Number(p.y) || 0)) * h }));
        const st = {
          tool: ['pen', 'highlighter', 'eraser'].includes(payload.tool) ? payload.tool : 'pen',
          color: String(payload.color || '#ffffff'),
          width: Math.max(2, Math.min(36, Number(payload.width) || 4)),
          points: pts
        };
        ctxLive.clearRect(0, 0, w, h);
        if (st.tool === 'eraser') {
          for (let i = 1; i < pts.length; i++) eraseTo(pts[i - 1], pts[i]);
        } else {
          paintStroke(ctxLive, st);
        }
        return { ok: true, message: '판서 중' };
      },
      commitStroke: (payload) => {
        if (!payload || !Array.isArray(payload.points) || !payload.points.length) return { ok: false, message: '좌표 없음' };
        const bCfg = state.widgets && state.widgets['w-board'];
        if (bCfg && (!bCfg.visible || bCfg.minimized)) {
          bCfg.visible = true;
          bCfg.minimized = false;
          bringToFront('w-board');
          applyWidgets();
        }
        sizeLayers();
        const w = Math.max(1, cvLive.width), h = Math.max(1, cvLive.height);
        const pts = payload.points.map(p => ({ x: Math.max(0, Math.min(1, Number(p.x) || 0)) * w, y: Math.max(0, Math.min(1, Number(p.y) || 0)) * h }));
        const stTool = ['pen', 'highlighter', 'eraser'].includes(payload.tool) ? payload.tool : 'pen';
        const added = {
          tool: stTool,
          color: String(payload.color || '#ffffff'),
          width: stTool === 'eraser' ? 24 : Math.max(2, Math.min(36, Number(payload.width) || 4)),
          points: pts
        };
        const sIdx = state.sceneIdx;
        const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
        curStrokes().push(added);
        paintStroke(ctxInk, added);
        ctxLive.clearRect(0, 0, w, h);
        if (window.__cbPushUndo) {
          window.__cbPushUndo({
            label: '리모컨 판서',
            undo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null;
              if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) {
                const pos = targetSc.strokes.lastIndexOf(added);
                if (pos > -1) targetSc.strokes.splice(pos, 1);
                state.sceneIdx = sIdx;
                window.__cbRefreshBoard();
              }
            },
            redo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null;
              if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) {
                targetSc.strokes.push(added);
                state.sceneIdx = sIdx;
                window.__cbRefreshBoard();
              }
            }
          });
        }
        persistLocal();
        return { ok: true, message: '리모컨 판서 반영됨' };
      },
      clearBoard: () => {
        const bCfg = state.widgets && state.widgets['w-board'];
        if (bCfg && (!bCfg.visible || bCfg.minimized)) {
          bCfg.visible = true;
          bCfg.minimized = false;
          bringToFront('w-board');
          applyWidgets();
        }
        const clearBtn = document.getElementById('btn-board-clear');
        if (clearBtn) clearBtn.click();
        return { ok: true, message: '판서 비우기 완료' };
      },
      undoBoard: () => {
        const undoBtn = document.getElementById('btn-global-undo');
        if (undoBtn) undoBtn.click();
        return { ok: true, message: '실행취소 완료' };
      }
    };
    document.getElementById('btn-scene-del').addEventListener('click', () => {
      deleteSceneAt(state.sceneIdx);
    });
    document.getElementById('btn-board-clear').addEventListener('click', () => {
      const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
      const sc = curScene();
      const prevStrokes = (sc.strokes || []).slice();
      const prevTbs = JSON.parse(JSON.stringify(sc.textBoxes || []));
      if (!prevStrokes.length && !prevTbs.length) return;
      sc.strokes = [];
      sc.textBoxes = [];
      selectedTbId = null;
      if (window.__cbPushUndo) {
        window.__cbPushUndo({
          label: '판서 비우기',
          undo: () => {
            const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
            if (targetSc) { targetSc.strokes = prevStrokes.slice(); targetSc.textBoxes = JSON.parse(JSON.stringify(prevTbs)); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
          },
          redo: () => {
            const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
            if (targetSc) { targetSc.strokes = []; targetSc.textBoxes = []; state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
          }
        });
      }
      redrawInk();
      renderBoardTextBoxes();
      persistLocal();
      showToast('판서 비우기 완료');
    });

    let sheetDrag = null;
    const isShapeTool = (t) => t === 'line' || t === 'rect' || t === 'circle';
    window.addEventListener('pointerup', () => { if (document.querySelector('#w-board .w-pan.open') && !drawing && boardTouched) { boardTouched = false; setWidgetPan(document.getElementById('w-board'), null); } });
    let boardTouched = false;
    cvLive.addEventListener('pointerdown', () => { boardTouched = true; });
    cvLive.addEventListener('pointerdown', (e) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType || 'touch' });
      // 2. 판서 이동/확대 분리: 이동 모드에서는 핀치 확대를 끄고, 그리기 중 두 번째 접촉(손바닥)이 닿아도 획을 취소하지 않으며 임계치(42px) 이상 벌어질 때만 핀치 시작
      const PINCH_ZOOM_THRESHOLD = 42;
      if (activePointers.size === 2 && curScene().sheet && tool !== 'move') {
        const pts = Array.from(activePointers.values());
        const sh = curScene().sheet;
        pinchState = {
          initDist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1,
          zoomBaseDist: null,
          zoomActive: false,
          threshold: PINCH_ZOOM_THRESHOLD,
          initMid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
          initZoom: sh.zoom || 1,
          initOx: sh.ox || 0,
          initOy: sh.oy || 0
        };
        return;
      }
      if (pinchState && pinchState.zoomActive) return;
      if (drawing && drawPointerId !== null && e.pointerId !== drawPointerId) return;
      const r = cvLive.getBoundingClientRect();
      const pt = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (tool === 'text') {
        const sc = curScene();
        const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
        if (!Array.isArray(sc.textBoxes)) sc.textBoxes = [];
        const newTb = { id: 'tb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5), x: Math.max(4, pt.x - 10), y: Math.max(4, pt.y - 12), text: '텍스트 입력', color, fontSize: tbFontSize };
        sc.textBoxes.push(newTb);
        selectedTbId = newTb.id;
        if (window.__cbPushUndo) {
          window.__cbPushUndo({
            label: '글상자 추가',
            undo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) {
                const pos = targetSc.textBoxes.findIndex(x => x.id === newTb.id);
                if (pos > -1) targetSc.textBoxes.splice(pos, 1);
                state.sceneIdx = sIdx; window.__cbRefreshBoard();
              }
            },
            redo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) { targetSc.textBoxes.push(newTb); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
            }
          });
        }
        persistLocal();
        renderBoardTextBoxes();
        const eds = document.querySelectorAll('#board-text-layer .tb-edit');
        if (eds.length) eds[eds.length - 1].focus();
        return;
      }
      if (tool === 'move') {
        const sh = curScene().sheet;
        if (sh) {
          sheetDrag = { sx: e.clientX, sy: e.clientY, ox: sh.ox || 0, oy: sh.oy || 0 };
          cvLive.setPointerCapture(e.pointerId);
        }
        return;
      }
      if (tool === 'stroke-eraser') {
        drawing = true;
        drawPointerId = e.pointerId;
        cvLive.setPointerCapture(e.pointerId);
        const hit = hitTestStroke(pt.x, pt.y);
        if (hit > -1) {
          const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
          const removed = curStrokes().splice(hit, 1)[0];
          if (window.__cbPushUndo && removed) {
            window.__cbPushUndo({
              label: '획 지우기',
              undo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) { targetSc.strokes.splice(hit, 0, removed); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
              },
              redo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) {
                  const pos = targetSc.strokes.indexOf(removed);
                  if (pos > -1) targetSc.strokes.splice(pos, 1);
                  state.sceneIdx = sIdx; window.__cbRefreshBoard();
                }
              }
            });
          }
          redrawInk(); persistLocal(); showToast('획/개체 삭제됨');
        }
        return;
      }
      drawing = true;
      drawPointerId = e.pointerId;
      lastPt = pt;
      cvLive.setPointerCapture(e.pointerId);
      if (isShapeTool(tool)) {
        currentStroke = { tool, color, width: penWidth, points: [pt, pt] };
        ctxLive.clearRect(0, 0, cvLive.width, cvLive.height);
        paintStroke(ctxLive, currentStroke);
      } else {
        currentStroke = {
          tool, color,
          width: tool === 'eraser' ? 24 : penWidth,
          points: [pt]
        };
        if (tool === 'eraser') eraseTo(pt, { x: pt.x + 0.1, y: pt.y + 0.1 });
        else liveDot(pt);
      }
    });
    cvLive.addEventListener('pointermove', (e) => {
      if (activePointers.has(e.pointerId)) {
        const prevPtr = activePointers.get(e.pointerId);
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: (prevPtr && prevPtr.type) || e.pointerType || 'touch' });
      }
      if (pinchState && activePointers.size >= 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const sh = curScene().sheet;
        if (sh) {
          if (!pinchState.zoomActive && Math.abs(dist - pinchState.initDist) >= (pinchState.threshold || 42)) {
            pinchState.zoomActive = true;
            pinchState.zoomBaseDist = dist;
            if (drawing) {
              drawing = false; currentStroke = null; lastPt = null; drawPointerId = null; sheetDrag = null;
              ctxLive.clearRect(0, 0, cvLive.width, cvLive.height);
            }
          }
          if (pinchState.zoomActive && pinchState.zoomBaseDist) {
            sh.zoom = Math.max(0.3, Math.min(5, pinchState.initZoom * (dist / pinchState.zoomBaseDist)));
            drawBg();
            return;
          }
        }
      }
      if (sheetDrag) {
        const sh = curScene().sheet;
        if (sh) {
          sh.ox = sheetDrag.ox + (e.clientX - sheetDrag.sx);
          sh.oy = sheetDrag.oy + (e.clientY - sheetDrag.sy);
          drawBg();
        }
        return;
      }
      if (!drawing) return;
      if (drawPointerId !== null && e.pointerId !== drawPointerId) return;
      const r = cvLive.getBoundingClientRect();
      const pt = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (tool === 'stroke-eraser') {
        const hit = hitTestStroke(pt.x, pt.y);
        if (hit > -1) {
          const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
          const removed = curStrokes().splice(hit, 1)[0];
          if (window.__cbPushUndo && removed) {
            window.__cbPushUndo({
              label: '획 지우기',
              undo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) { targetSc.strokes.splice(hit, 0, removed); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
              },
              redo: () => {
                const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
                if (targetSc) {
                  const pos = targetSc.strokes.indexOf(removed);
                  if (pos > -1) targetSc.strokes.splice(pos, 1);
                  state.sceneIdx = sIdx; window.__cbRefreshBoard();
                }
              }
            });
          }
          redrawInk();
        }
        return;
      }
      if (currentStroke && isShapeTool(currentStroke.tool)) {
        currentStroke.points[1] = pt;
        ctxLive.clearRect(0, 0, cvLive.width, cvLive.height);
        paintStroke(ctxLive, currentStroke);
        return;
      }
      if (currentStroke && lastPt) {
        currentStroke.points.push(pt);
        if (tool === 'eraser') eraseTo(lastPt, pt);
        else segTo(lastPt, pt);
        lastPt = pt;
      }
    });
    const finishStroke = (e) => {
      if (e && activePointers.has(e.pointerId)) activePointers.delete(e.pointerId);
      if (pinchState) {
        if (pinchState.zoomActive) {
          if (activePointers.size < 2) { pinchState = null; persistLocal(); }
          return;
        }
        if (activePointers.size < 2) pinchState = null;
        if (e && drawPointerId !== null && e.pointerId !== drawPointerId) return;
      }
      if (sheetDrag) { sheetDrag = null; persistLocal(); return; }
      if (!drawing) return;
      if (e && drawPointerId !== null && e.pointerId !== drawPointerId) return;
      drawing = false;
      drawPointerId = null;
      if (currentStroke) {
        const sIdx = state.sceneIdx; const pIdx = state.scenes[sIdx] ? (state.scenes[sIdx].pageIdx || 0) : 0;
        const added = currentStroke;
        curStrokes().push(added);
        if (added.tool !== 'eraser') {
          paintStroke(ctxInk, added);
          ctxLive.clearRect(0, 0, cvLive.width, cvLive.height);
        }
        if (window.__cbPushUndo) {
          window.__cbPushUndo({
            label: '판서 획',
            undo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) {
                const pos = targetSc.strokes.lastIndexOf(added);
                if (pos > -1) targetSc.strokes.splice(pos, 1);
                state.sceneIdx = sIdx; window.__cbRefreshBoard();
              }
            },
            redo: () => {
              const targetSc = state.scenes[sIdx] ? ensurePages(state.scenes[sIdx])[pIdx] : null; if (state.scenes[sIdx]) state.scenes[sIdx].pageIdx = pIdx;
              if (targetSc) { targetSc.strokes.push(added); state.sceneIdx = sIdx; window.__cbRefreshBoard(); }
            }
          });
        }
        currentStroke = null;
        lastPt = null;
        persistLocal();
      }
    };
    cvLive.addEventListener('pointerup', finishStroke);
    cvLive.addEventListener('pointercancel', finishStroke);
  }
