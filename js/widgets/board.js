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
    // ---------- 판서에 띄운 자료(그림·PDF) ----------
    // PDF 파일은 칠판 상태에 넣지 않고 이 브라우저에 따로 둔다. 상태에 넣으면 저장 한도를 넘어 판서까지 저장되지 않는다.
    const PdfStore = {
      mem: {}, none: {},
      run(mode, fn) {
        return new Promise((ok, no) => {
          const o = indexedDB.open('cb_board_files', 1);
          o.onupgradeneeded = () => o.result.createObjectStore('pdf');
          o.onerror = () => no(o.error);
          o.onsuccess = () => { const db = o.result, tx = db.transaction('pdf', mode), rq = fn(tx.objectStore('pdf')); tx.oncomplete = () => { db.close(); ok(rq && rq.result); }; tx.onabort = tx.onerror = () => { db.close(); no(tx.error); }; };
        });
      },
      async put(key, bytes) { this.mem[key] = bytes; delete this.none[key]; try { await this.run('readwrite', st => st.put({ bytes, at: Date.now() }, key)); return true; } catch (_) { return false; } },
      async get(key) {
        if (this.mem[key]) return this.mem[key];
        try { const r = await this.run('readonly', st => st.get(key)); if (r && r.bytes) { this.mem[key] = r.bytes; this.run('readwrite', st => st.put({ bytes: r.bytes, at: Date.now() }, key)).catch(() => {}); return r.bytes; } } catch (_) {}
        return null;
      },
      // 넉 달 동안 한 번도 열지 않은 파일은 치운다
      tidy() { this.run('readwrite', st => { const c = st.openCursor(); c.onsuccess = () => { const x = c.result; if (!x) return; if (Date.now() - (x.value.at || 0) > 120 * 864e5) x.delete(); x.continue(); }; }).catch(() => {}); }
    };
    window.__cbPdfBytes = (key) => PdfStore.get(key);
    async function pdfKeyOf(bytes) {
      try { return 'pdf_' + Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('').slice(0, 24); } catch (_) { return 'pdf_' + Date.now(); }
    }
    // PDF 도구는 화면보다 늦게 들어온다. 새로고침 뒤에는 조금 기다린다.
    async function pdfLib() { for (let i = 0; i < 100 && !window.pdfjsLib; i++) await new Promise(r => setTimeout(r, 200)); return window.pdfjsLib; }
    async function pdfDoc(key) {
      if (!pdfCache[key]) {
        const bytes = await PdfStore.get(key);
        if (!bytes) { PdfStore.none[key] = true; return null; }
        // 넘겨준 배열은 비워지므로 베껴서 넘긴다
        pdfCache[key] = pdfjsLib.getDocument({ data: bytes.slice() }).promise.catch(e => { delete pdfCache[key]; throw e; });
      }
      return pdfCache[key];
    }
    const sheetKey = (sh) => sh.kind === 'pdf' ? `pdf|${sh.pdfKey}|${sh.page || 1}` : `img|${String(sh.dataUrl || '').length}|${String(sh.dataUrl || '').slice(-40)}`;
    const sheetWait = {};
    const SHEET_KEEP = 10, SHEET_MAX = 2800;
    // 자료 한 쪽을 그릴 수 있게 준비한다. 최근에 본 몇 쪽만 들고 있는다.
    function readySheet(sh, scale) {
      const key = sheetKey(sh), had = sheetCache[key];
      if (had && !(scale > had.s * 1.05)) return Promise.resolve(had);
      if (sheetWait[key]) return sheetWait[key];
      const job = (async () => {
        if (sh.kind === 'img') {
          const im = new Image(); im.src = sh.dataUrl; await im.decode();
          return { el: im, w: im.naturalWidth, h: im.naturalHeight, s: Infinity };
        }
        const doc = await pdfLib() ? await pdfDoc(sh.pdfKey) : null; if (!doc) return null;
        const pg = await doc.getPage(Math.max(1, Math.min(sh.page || 1, doc.numPages))), v1 = pg.getViewport({ scale: 1 });
        const s = Math.min(SHEET_MAX / Math.max(v1.width, v1.height), Math.max(scale || 0, 1.3 * Math.min(cvBg.width / v1.width, cvBg.height / v1.height), 1));
        const vp = pg.getViewport({ scale: s }), off = document.createElement('canvas');
        off.width = Math.round(vp.width); off.height = Math.round(vp.height);
        await pg.render({ canvasContext: off.getContext('2d'), viewport: vp }).promise;
        return { el: off, w: v1.width, h: v1.height, s: s >= SHEET_MAX / Math.max(v1.width, v1.height) - 0.001 ? Infinity : s };
      })().then(r => {
        delete sheetWait[key]; if (!r) return null;
        delete sheetCache[key]; sheetCache[key] = r;
        const old = Object.keys(sheetCache); if (old.length > SHEET_KEEP) delete sheetCache[old[0]];
        return r;
      }).catch(() => { delete sheetWait[key]; if (sh.kind === 'pdf') PdfStore.none[sh.pdfKey] = true; return null; });
      return (sheetWait[key] = job);
    }
    // 자료를 키우거나 옮기거나 창 크기가 바뀌면, 그 위에 쓴 것도 같이 움직인다. 바뀌었으면 true
    function moveInkWithSheet(page, now) {
      const was = page.view; page.view = now;
      if (!was || ['x', 'y', 's', 'r'].every(k => Math.abs(was[k] - now[k]) < 1e-6)) return false;
      const k = now.s / was.s, a = (now.r - was.r) * Math.PI / 180, co = Math.round(Math.cos(a)), si = Math.round(Math.sin(a));
      const mv = (q) => { const dx = (q.x - was.x) * k, dy = (q.y - was.y) * k; q.x = now.x + dx * co - dy * si; q.y = now.y + dx * si + dy * co; };
      (page.strokes || []).forEach(st => { (st.points || []).forEach(mv); if (st.width) st.width *= k; });
      (page.textBoxes || []).forEach(mv);
      return !!((page.strokes || []).length || (page.textBoxes || []).length);
    }
    function drawSheetOn(ctx, page) {
      const sh = page.sheet, cw = cvBg.width, ch = cvBg.height, cached = sheetCache[sheetKey(sh)];
      if (!cached) {
        if (sh.kind === 'pdf') {
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cw, ch);
          if (PdfStore.none[sh.pdfKey]) { ctx.fillStyle = '#64748b'; ctx.font = '24px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('이 컴퓨터에 없는 PDF입니다. 같은 파일을 다시 열면 이어집니다.', cw / 2, ch / 2); ctx.textAlign = 'start'; return; }
        }
        readySheet(sh).then(r => { if (curScene().sheet && sheetKey(curScene().sheet) === sheetKey(sh) && (r || PdfStore.none[sh.pdfKey])) drawBg(); });
        return;
      }
      const rot = (sh.rot || 0) % 360, swap = rot % 180 !== 0;
      const scale = Math.min(cw / (swap ? cached.h : cached.w), ch / (swap ? cached.w : cached.h)) * (sh.zoom || 1);
      if (scale > cached.s * 1.15) readySheet(sh, scale).then(r => { if (r && r !== cached && curScene().sheet === sh) drawBg(); });
      const now = { x: cw / 2 + (sh.ox || 0), y: ch / 2 + (sh.oy || 0), s: scale, r: rot };
      if (moveInkWithSheet(page, now)) { redrawInk(); renderBoardTextBoxes(); }
      ctx.save();
      ctx.translate(now.x, now.y);
      ctx.rotate(rot * Math.PI / 180);
      ctx.drawImage(cached.el, -(cached.w * scale) / 2, -(cached.h * scale) / 2, cached.w * scale, cached.h * scale);
      ctx.restore();
      if (sh.kind === 'pdf') { const sc = state.scenes[state.sceneIdx]; [1, -1].forEach(d => { const n = sc.pages && sc.pages[sc.pageIdx + d]; if (n && n.sheet && n.sheet.kind === 'pdf') readySheet(n.sheet); }); }
    }
    const pageHasInk = (p) => !!((p.strokes || []).length || (p.textBoxes || []).length);
    // 판서 쪽 옮기기. 단추, 화살표 키, 폰 리모컨이 모두 여기로 온다.
    function goPage(i) {
      const sc = state.scenes[state.sceneIdx], from = curScene();
      if (drawing || i < 0 || i >= sc.pages.length) return false;
      sc.pageIdx = i; selectedTbId = null;
      const to = curScene(), a = from.sheet, b = to.sheet;
      // 앞 쪽에서 키워 보거나 돌려 놓았으면 아직 안 쓴 쪽도 같은 모양으로 본다
      if (a && b && a.gid && a.gid === b.gid && !pageHasInk(to)) { ['zoom', 'rot', 'ox', 'oy'].forEach(k => { b[k] = a[k]; }); delete to.view; }
      autoSwitchPenColorForSurface('page');
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
      return true;
    }
    // 쪽을 여러 장 넣거나 뺄 때. 취소하면 통째로 되돌린다.
    function setPages(label, pages, idx) {
      const sIdx = state.sceneIdx, sc = state.scenes[sIdx], was = { pages: sc.pages, idx: sc.pageIdx }, now = { pages, idx };
      const put = (v) => { if (state.scenes[sIdx] !== sc) return; sc.pages = v.pages.slice(); sc.pageIdx = v.idx; state.sceneIdx = sIdx; selectedTbId = null; autoSwitchPenColorForSurface('page'); window.__cbRefreshBoard(); };
      was.pages = was.pages.slice(); put(now);
      if (window.__cbPushUndo) window.__cbPushUndo({ label, undo: () => put(was), redo: () => put(now) });
      persistLocal();
    }
    async function openPdf(file) {
      if (!window.pdfjsLib) { showToast('PDF를 여는 도구를 아직 받지 못했습니다. 인터넷을 확인하고 다시 해 주세요.'); return; }
      let key, doc;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        key = await pdfKeyOf(bytes);
        const kept = PdfStore.put(key, bytes);
        doc = await pdfDoc(key);
        if (!await kept) showToast('이 PDF는 새로고침하면 다시 열어야 합니다(브라우저에 둘 자리가 없습니다).');
      } catch (e) { delete PdfStore.mem[key]; showToast(e && e.name === 'PasswordException' ? '암호가 걸린 PDF입니다. 암호를 풀고 저장한 파일을 열어 주세요.' : 'PDF 파일을 열지 못했습니다.'); return; }
      const sc = state.scenes[state.sceneIdx], cur = curScene(), n = doc.numPages, gid = 'g' + Date.now();
      if (cur.sheet && cur.sheet.pdfKey === key) { drawBg(); showToast('이 PDF는 이미 열려 있습니다.'); return; }
      const add = Array.from({ length: n }, (_, i) => ({ strokes: [], textBoxes: [], bg: cur.bg || 0, sheet: { kind: 'pdf', pdfKey: key, gid, page: i + 1, totalPages: n, zoom: 1, rot: 0, ox: 0, oy: 0 } }));
      // 빈 쪽에서 열면 그 자리에, 쓴 것이 있으면 그 뒤에. 다른 PDF를 보던 중이면 그 PDF 뒤에.
      const pages = sc.pages.slice(); let at = sc.pageIdx, drop = 1;
      if (cur.sheet && cur.sheet.gid) { while (at + 1 < pages.length && pages.slice(at + 1).some(p => p.sheet && p.sheet.gid === cur.sheet.gid)) at++; at++; drop = 0; } else if (pageHasInk(cur)) { at++; drop = 0; }
      pages.splice(at, drop, ...add);
      setPages('PDF 열기', pages, at);
      showToast(`PDF ${n}쪽을 열었습니다. 화살표 키로도 넘깁니다.`);
    }
    function closeSheet() {
      const sc = state.scenes[state.sceneIdx], sh = curScene().sheet; if (!sh) return;
      if (!sh.gid) { curScene().sheet = null; delete curScene().view; autoSwitchPenColorForSurface('close'); drawBg(); persistLocal(); return; }
      const mine = (p) => p.sheet && p.sheet.gid === sh.gid, at = sc.pages.findIndex(mine), rest = sc.pages.filter(p => !mine(p));
      if (!rest.length) rest.push({ strokes: [], textBoxes: [], bg: curScene().bg || 0, sheet: null });
      setPages('PDF 치우기', rest, Math.min(at, rest.length - 1));
      showToast('PDF와 그 위에 쓴 것을 치웠습니다. 취소를 누르면 돌아옵니다.');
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
        drawSheetOn(ctxBg, sc);
        document.getElementById('sheetbar').classList.add('show');
        document.getElementById('sheetbar').classList.toggle('one', sc.sheet.kind !== 'pdf');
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
    window.__cbExportAllScenes = async () => {
      const out = [];
      const off = document.createElement('canvas');
      off.width = Math.max(640, cvBg.width || 640);
      off.height = Math.max(400, cvBg.height || 400);
      const octx = off.getContext('2d');
      for (const [idx, sc0] of state.scenes.slice().entries()) {
        for (const [pIdx, sc] of ensurePages(sc0).slice().entries()) {
        // PDF는 쓴 쪽만 남긴다
        if (!pageHasInk(sc) && !(sc.sheet && sc.sheet.kind !== 'pdf')) continue;
        if (sc.sheet) await readySheet(sc.sheet);
        const wasScene = state.sceneIdx, wasPage = sc0.pageIdx;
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
        state.sceneIdx = wasScene; sc0.pageIdx = wasPage;
        window.__cbRefreshBoard();
        out.push({ title: '수업화면' + (idx + 1) + '-판서' + (pIdx + 1), imageDataUrl: off.toDataURL('image/png') });
        }
      }
      return out;
    };
    window.__cbSetBoardImage = (dataUrl) => {
      if (curScene().sheet && curScene().sheet.gid) document.getElementById('btn-board-scene-add').click();
      delete curScene().view;
      curScene().sheet = { kind: 'img', dataUrl, zoom: 1, rot: 0, ox: 0, oy: 0, page: 1, totalPages: 1 };
      const autoCol = autoSwitchPenColorForSurface('sheet');
      state.widgets['w-board'].visible = true;
      bringToFront('w-board');
      applyWidgets();
      drawBg();
      persistLocal();
      showToast(autoCol ? '활동지를 띄웠습니다. 흰 펜을 검정으로 자동 전환했습니다.' : '활동지를 띄웠습니다.');
    };
    // 예전에 상태 속에 섞여 들어간 PDF 내용은 걷어낸다
    [state.scenes].concat(Object.values(state.classStates || {}).map(c => c && c.scenes), (state.pastSessions || []).map(x => x && x.allScenesSnapshot)).forEach(list => (Array.isArray(list) ? list : []).forEach(sc => (sc.pages || [sc]).forEach(p => { if (p && p.sheet) delete p.sheet.pdfData; })));
    setTimeout(() => PdfStore.tidy(), 20000);
    // 화살표 키와 발표용 리모컨(PageUp·PageDown)으로 쪽 넘기기. 글을 쓰거나 다른 창을 보는 중에는 끼어들지 않는다.
    window.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key], el = document.activeElement, cfg = state.widgets && state.widgets['w-board'];
      if (!d || e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !cfg || !cfg.visible || cfg.minimized) return;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|VIDEO|AUDIO)$/.test(el.tagName))) return;
      if (document.querySelector('.modal-backdrop.open') || !document.getElementById('w-board').getClientRects().length) return;
      e.preventDefault();
      document.getElementById(d > 0 ? 'btn-board-page-next' : 'btn-board-page-prev').click();
    });
    // 반이나 교시를 고른 뒤 손을 떼면 화살표가 그 칸을 바꾸지 않게 한다
    document.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT' && !e.target.closest('.modal-backdrop')) e.target.blur(); });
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
        openPdf(file);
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
    document.getElementById('sheetPgPrev').addEventListener('click', () => document.getElementById('btn-board-page-prev').click());
    document.getElementById('sheetPgNext').addEventListener('click', () => document.getElementById('btn-board-page-next').click());
    document.getElementById('sheetClose').addEventListener('click', closeSheet);
    function saveSceneLayout() {
      const sc = state.scenes[state.sceneIdx]; if (!sc) return;
      sc.widgets = JSON.parse(JSON.stringify(state.widgets));
      sc.noticeItems = JSON.parse(JSON.stringify(state.noticeItems || []));
      sc.noticeText = state.noticeText || '';
    }
    function loadSceneLayout() {
      const sc = state.scenes[state.sceneIdx]; if (!sc) return;
      if (sc.widgets) { state.widgets = Object.assign(defaultWidgets(), JSON.parse(JSON.stringify(sc.widgets))); dropOldWidgets(state.widgets); }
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
      const blank = { strokes: [], textBoxes: [], bg: curScene().bg || 0, sheet: null };
      // PDF를 보던 중이면 바로 다음에 빈 쪽을 끼운다
      if (curScene().sheet && curScene().sheet.gid) { const pages = sc.pages.slice(); pages.splice(sc.pageIdx + 1, 0, blank); setPages('판서 쪽 추가', pages, sc.pageIdx + 1); showToast('빈 쪽을 끼웠습니다'); return; }
      sc.pages.push(blank);
      sc.pageIdx = sc.pages.length - 1; selectedTbId = null;
      updateSceneBadge(); drawBg(); redrawInk(); renderBoardTextBoxes(); persistLocal();
      showToast('판서 쪽 추가');
    });
    document.getElementById('btn-board-page-prev').addEventListener('click', () => {
      const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
      if (sc.pageIdx <= 0) { showToast('첫 판서 쪽입니다.'); return; }
      goPage(sc.pageIdx - 1);
    });
    document.getElementById('btn-board-page-next').addEventListener('click', () => {
      const sc = state.scenes[state.sceneIdx]; ensurePages(sc);
      if (sc.pageIdx >= sc.pages.length - 1) { showToast('마지막 판서 쪽입니다.'); return; }
      goPage(sc.pageIdx + 1);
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
