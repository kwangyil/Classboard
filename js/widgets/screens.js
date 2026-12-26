  // === 수업 화면 목록 모달 (추가·복제·이름변경·순서이동) ===
  document.getElementById('btn-screens').addEventListener('click', () => { renderScreenList(); document.getElementById('modal-screens').classList.add('open'); });
  document.getElementById('btn-screen-add').addEventListener('click', () => {
    if (window.__cbSaveSceneLayout) window.__cbSaveSceneLayout();
    const ns = makeScene('화면 ' + (state.scenes.length + 1));
    const baseW = defaultWidgets();
    Object.keys(baseW).forEach(k => { baseW[k].visible = (k === 'w-board'); });
    ns.widgets = baseW;
    ns.noticeItems = [{ id: 'w-notice', title: '안내 1', html: '', fontSize: 16 }];
    ns.noticeText = '';
    state.scenes.push(ns);
    state.sceneIdx = state.scenes.length - 1;
    if (window.__cbLoadSceneLayout) window.__cbLoadSceneLayout();
    else if (window.__cbRefreshBoard) window.__cbRefreshBoard();
    renderScreenList();
    document.getElementById('modal-screens').classList.remove('open');
    showToast(`➕ 새 수업 화면(${ns.name}) 추가됨`);
  });
  function renderScreenList() {
    const box = document.getElementById('screen-list-body');
    box.innerHTML = '';
    state.scenes.forEach((sc, idx) => {
      const row = document.createElement('div');
      row.className = 'screen-item' + (idx === state.sceneIdx ? ' active' : '');
      row.innerHTML = `
        <div style="display:flex;align-items:center;gap:6px;flex:1;">
          <button class="tool-btn" data-sc-go="${idx}">${idx + 1}. ${escHtml(sc.name || ('화면 ' + (idx + 1)))}</button>
        </div>
        <div style="display:flex;gap:4px;">
          <button class="tool-btn" data-sc-ren="${idx}" title="이름 변경">이름</button>
          <button class="tool-btn" data-sc-dup="${idx}" title="복제">복제</button>
          <button class="tool-btn" data-sc-up="${idx}" title="위로">▲</button>
          <button class="tool-btn" data-sc-dn="${idx}" title="아래로">▼</button>
          <button class="tool-btn" data-sc-del="${idx}" title="이 화면 없애기">이 화면 없애기</button>
        </div>`;
      box.appendChild(row);
    });
    box.querySelectorAll('[data-sc-go]').forEach(b => b.addEventListener('click', () => {
      const targetIdx = Number(b.dataset.scGo);
      if (targetIdx !== state.sceneIdx) {
        if (window.__cbSaveSceneLayout) window.__cbSaveSceneLayout();
        state.sceneIdx = targetIdx;
        if (window.__cbLoadSceneLayout) window.__cbLoadSceneLayout();
        else if (window.__cbRefreshBoard) window.__cbRefreshBoard();
      }
      renderScreenList();
      document.getElementById('modal-screens').classList.remove('open');
    }));
    box.querySelectorAll('[data-sc-ren]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.scRen);
      const next = prompt('화면 이름을 입력하세요:', state.scenes[i].name || '');
      if (next && next.trim()) { state.scenes[i].name = next.trim(); window.__cbRefreshBoard(); persistLocal(); renderScreenList(); }
    }));
    box.querySelectorAll('[data-sc-dup]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.scDup);
      if (window.__cbSaveSceneLayout) window.__cbSaveSceneLayout();
      const copy = JSON.parse(JSON.stringify(state.scenes[i]));
      copy.id = 'sc_' + Date.now();
      copy.name = (copy.name || '화면') + ' (복사)';
      state.scenes.splice(i + 1, 0, copy);
      state.sceneIdx = i + 1;
      if (window.__cbLoadSceneLayout) window.__cbLoadSceneLayout();
      else window.__cbRefreshBoard();
      renderScreenList();
    }));
    box.querySelectorAll('[data-sc-up]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.scUp);
      if (i <= 0) return;
      [state.scenes[i - 1], state.scenes[i]] = [state.scenes[i], state.scenes[i - 1]];
      state.sceneIdx = i - 1;
      window.__cbRefreshBoard(); persistLocal(); renderScreenList();
    }));
    box.querySelectorAll('[data-sc-dn]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.scDn);
      if (i >= state.scenes.length - 1) return;
      [state.scenes[i + 1], state.scenes[i]] = [state.scenes[i], state.scenes[i + 1]];
      state.sceneIdx = i + 1;
      window.__cbRefreshBoard(); persistLocal(); renderScreenList();
    }));
    box.querySelectorAll('[data-sc-del]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.scDel);
      if (window.__cbDeleteSceneAt) {
        if (window.__cbDeleteSceneAt(i)) renderScreenList();
      } else {
        if (state.scenes.length <= 1) { showToast('최소 1개 화면은 남아 있어야 합니다.'); return; }
        state.scenes.splice(i, 1);
        state.sceneIdx = Math.max(0, Math.min(state.sceneIdx, state.scenes.length - 1));
        window.__cbRefreshBoard(); persistLocal(); renderScreenList();
      }
    }));
  }
