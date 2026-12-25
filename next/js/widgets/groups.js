  // === 3. 활동·조 편성 (모둠별 묶음 + 드래그 이동 + 미배정 + 진행률/전원완료 알림 + 피드백 삭제/대상 항상표시) ===
  function getClassGroupNumbers(list) {
    const grpSet = new Set();
    (list || []).forEach(stu => {
      const g = state.groupAssignments[state.selectedClass + '_' + stu];
      if (g) grpSet.add(Number(g));
    });
    const extras = (state.extraGroups && state.extraGroups[state.selectedClass]) || [];
    extras.forEach(g => { if (Number(g) > 0) grpSet.add(Number(g)); });
    return Array.from(grpSet).sort((a, b) => a - b);
  }

  function makeFeedbackSig(f) {
    return `${f.className || ''}|${f.targetType || ''}|${f.targetName || ''}|${f.text || ''}`;
  }
  function makeFeedbackRecordKey(f) {
    if (f && f.id) return 'id:' + f.id;
    return `${f.className || ''}|${f.targetType || ''}|${f.targetName || ''}|${f.text || ''}|${f.time || f.timestamp || ''}`;
  }

  function getStageColorClass(st, maxSt) {
    const s = Number(st) || 0;
    const m = Math.max(1, Number(maxSt) || 3);
    if (s <= 0) return 'stage-0';
    if (s >= m) return 'stage-done';
    if (s === 1) return 'stage-1';
    if (s === 2) return 'stage-2';
    if (s === 3) return 'stage-3';
    if (s === 4) return 'stage-4';
    return 'stage-5';
  }

  function renderRoster() {
    const grid = document.getElementById('roster-grid');
    const gbar = document.getElementById('group-stage-bar');
    const fbSel = document.getElementById('fb-target-select');
    const list = getActiveRosterList();
    const stuMaxStage = Math.max(1, Number(state.studentStageCount || state.stageCount) || 3);
    const grpMaxStage = Math.max(1, Number(state.groupStageCount || state.stageCount) || 3);
    const maxStage = stuMaxStage;
    grid.innerHTML = '';

    let doneCnt = 0;
    const grps = getClassGroupNumbers(list);
    const byGroup = {};
    grps.forEach(g => { byGroup[g] = []; });
    const unassigned = [];

    list.forEach(stu => {
      const key = state.selectedClass + '_' + stu;
      const st = state.studentStage[key] || 0;
      if (st >= stuMaxStage) doneCnt++;
      const g = Number(state.groupAssignments[key] || 0);
      if (g && byGroup[g]) byGroup[g].push(stu);
      else unassigned.push(stu);
    });

    function buildStudentChip(stu, inGroup) {
      const key = state.selectedClass + '_' + stu;
      const st = state.studentStage[key] || 0;
      const chip = document.createElement('div');
      chip.className = 'stu-chip ' + getStageColorClass(st, stuMaxStage);
      chip.dataset.stu = stu;
      const lbl = document.createElement('span');
      lbl.className = 'chip-lbl';
      lbl.innerHTML = stuHtml(stu) + (st === 0 ? '' : `<em>${st >= stuMaxStage ? '완료' : st + '단계'}</em>`);
      chip.appendChild(lbl);
      if (inGroup) {
        const rmBtn = document.createElement('button');
        rmBtn.className = 'stu-unassign-btn';
        rmBtn.textContent = '×';
        rmBtn.title = '미배정으로 빼기';
        rmBtn.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        rmBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const __before = snapGroupState();
          delete state.groupAssignments[key];
          pushGroupUndo('미배정으로 빼기', __before);
          persistLocal();
          renderRoster();
        });
        chip.appendChild(rmBtn);
      }

      // 클릭(단계 전환) vs 드래그(모둠 이동 / 미배정) 구분
      chip.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.stu-unassign-btn')) return;
        const sx = e.clientX, sy = e.clientY;
        let dragging = false, ghost = null;
        const onMove = (ev) => {
          if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
            dragging = true;
            chip.classList.add('dragging-stu');
            ghost = document.createElement('div');
            ghost.className = 'stu-drag-ghost';
            ghost.textContent = stu;
            document.body.appendChild(ghost);
          }
          if (dragging && ghost) {
            ghost.style.left = ev.clientX + 'px';
            ghost.style.top = ev.clientY + 'px';
            grid.querySelectorAll('.group-box').forEach(b => b.classList.remove('drop-over'));
            const hit = document.elementFromPoint(ev.clientX, ev.clientY);
            const targetBox = hit && hit.closest('.group-box');
            if (targetBox) targetBox.classList.add('drop-over');
          }
        };
        const onUp = (ev) => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          chip.classList.remove('dragging-stu');
          if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
          grid.querySelectorAll('.group-box').forEach(b => b.classList.remove('drop-over'));
          if (dragging) {
            const hit = document.elementFromPoint(ev.clientX, ev.clientY);
            const targetBox = hit && hit.closest('.group-box');
            if (targetBox) {
              const __before = snapGroupState();
              const targetGrp = Number(targetBox.dataset.dropGroup || 0);
              if (targetGrp > 0) {
                state.groupAssignments[key] = targetGrp;
                showToast(`${stu} → ${targetGrp}조 이동`);
              } else {
                delete state.groupAssignments[key];
                showToast(`${stu} → 미배정으로 이동`);
              }
              pushGroupUndo('모둠 이동', __before);
              persistLocal();
              renderRoster();
            }
          } else {
            // 일반 클릭: 활동 단계 순환 + 전원 완료 알림 체크
            const prevGrpDone = inGroup && byGroup[inGroup] && byGroup[inGroup].length > 0 &&
              byGroup[inGroup].every(m => (state.studentStage[state.selectedClass + '_' + m] || 0) >= maxStage);
            const prevAllDone = list.length > 0 && doneCnt === list.length;
            const nextSt = (st + 1) % (maxStage + 1);
            const __before = snapGroupState();
            state.studentStage[key] = nextSt;
            pushGroupUndo('활동 단계', __before);
            persistLocal();
            renderRoster();
            if (nextSt >= maxStage) {
              if (inGroup && !prevGrpDone && byGroup[inGroup].every(m => (state.studentStage[state.selectedClass + '_' + m] || 0) >= maxStage)) {
                showToast(`${inGroup}조 전원 활동 완료!`);
              }
              if (!prevAllDone && list.length > 0 && list.every(m => (state.studentStage[state.selectedClass + '_' + m] || 0) >= maxStage)) {
                showToast('🏆 전체 학생 활동 완료!');
              }
            }
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });
      return chip;
    }

    if (grps.length) {
      grps.forEach(g => {
        const members = byGroup[g] || [];
        const gDone = members.filter(m => (state.studentStage[state.selectedClass + '_' + m] || 0) >= maxStage).length;
        const pct = members.length ? Math.round((gDone / members.length) * 100) : 0;
        const isAllDone = members.length > 0 && gDone === members.length;
        const gKey = state.selectedClass + '_G' + g;
        const gst = state.groupStage[gKey] || 0;
        const gStageCls = getStageColorClass(gst, grpMaxStage);

        const box = document.createElement('div');
        box.className = 'group-box ' + gStageCls + (isAllDone ? ' all-done' : '');
        box.dataset.dropGroup = String(g);
        box.innerHTML = `
          <div class="group-box-head" title="눌러서 ${g}조 빠른 피드백 열기">
            <span>${g}조 (${gDone}/${members.length} · ${pct}%)${isAllDone ? ' ' : ''} </span>
            <button class="grp-pill ${gStageCls}" data-gstage="${g}" style="padding:1px 6px;font-size:10.5px;">${gst === 0 ? '준비' : gst >= grpMaxStage ? '완료' : gst + '단계'}</button>
          </div>
          <div class="grp-prog-wrap"><div class="grp-prog-fill" style="width:${pct}%;"></div></div>
          <div class="group-members"></div>`;
        box.querySelector('[data-gstage]').addEventListener('click', (ev) => {
          ev.stopPropagation();
          state.groupStage[gKey] = (gst + 1) % (grpMaxStage + 1);
          persistLocal();
          renderRoster();
        });
        box.addEventListener('click', (ev) => {
          if (ev.target.closest('.stu-chip') || ev.target.closest('[data-gstage]') || ev.target.closest('.stu-unassign-btn')) return;
          if (typeof openGroupFeedbackModal === 'function') openGroupFeedbackModal(g, members);
        });
        const memWrap = box.querySelector('.group-members');
        if (!members.length) {
          memWrap.innerHTML = '<span style="font-size:10.5px;color:#94a3b8;">학생을 여기로 끌어다 놓으세요</span>';
        } else {
          members.forEach(stu => memWrap.appendChild(buildStudentChip(stu, g)));
        }
        grid.appendChild(box);
      });

      // 미배정 영역 (항상 표시해 빼기/다시 넣기 가능)
      const uBox = document.createElement('div');
      uBox.className = 'group-box unassigned-box';
      uBox.dataset.dropGroup = '0';
      uBox.innerHTML = `
        <div class="group-box-head">
          <span>미배정 (${unassigned.length}명)</span>
          <span style="font-size:10px;color:#64748b;">끌어서 모둠에 넣거나 빼기</span>
        </div>
        <div class="group-members"></div>`;
      const uWrap = uBox.querySelector('.group-members');
      if (!unassigned.length) {
        uWrap.innerHTML = '<span style="font-size:10.5px;color:#94a3b8;">여기로 학생을 끌어서 놓으면 모둠에서 빠집니다.</span>';
      } else {
        unassigned.forEach(stu => uWrap.appendChild(buildStudentChip(stu, 0)));
      }
      grid.appendChild(uBox);
    } else {
      // 모둠 편성 전: 미배정 영역에 전원 표시 + 바로 모둠 자동 편성 버튼 노출
      const uBox = document.createElement('div');
      uBox.className = 'group-box unassigned-box';
      uBox.dataset.dropGroup = '0';
      uBox.innerHTML = `<div class="group-box-head"><span>전체 활동 명단 (${list.length}명 · 모둠 편성 전)</span><button type="button" id="btn-auto-groups-inline" class="tool-btn active" style="height:26px;padding:0 9px;font-size:11.5px;">모둠 자동 편성</button></div><div class="group-members"></div>`;
      const autoInlineBtn = uBox.querySelector('#btn-auto-groups-inline');
      if (autoInlineBtn) {
        autoInlineBtn.addEventListener('click', () => {
          const origBtn = document.getElementById('btn-auto-groups');
          if (origBtn) origBtn.click();
        });
      }
      const uWrap = uBox.querySelector('.group-members');
      list.forEach(stu => uWrap.appendChild(buildStudentChip(stu, 0)));
      grid.appendChild(uBox);
    }

    // 상단 모둠 요약 바 (모둠별 진행률 한눈에 보기)
    if (grps.length) {
      gbar.style.display = 'flex';
      gbar.innerHTML = '';
      grps.forEach(g => {
        const members = byGroup[g] || [];
        const gDone = members.filter(m => (state.studentStage[state.selectedClass + '_' + m] || 0) >= maxStage).length;
        const pct = members.length ? Math.round((gDone / members.length) * 100) : 0;
        const b = document.createElement('button');
        b.className = 'grp-pill' + (members.length && gDone === members.length ? ' done' : '');
        b.textContent = `${g}조 ${pct}%`;
        const gKeyPill = state.selectedClass + '_G' + g;
        const gstPill = state.groupStage[gKeyPill] || 0;
        b.className = 'grp-pill ' + getStageColorClass(gstPill, grpMaxStage);
        b.title = `${g}조 빠른 피드백 열기`;
        b.addEventListener('click', () => {
          if (fbSel) fbSel.value = `group:${g}조`;
          if (typeof openGroupFeedbackModal === 'function') openGroupFeedbackModal(g, members);
        });
        gbar.appendChild(b);
      });
    } else {
      gbar.style.display = 'none';
    }

    // 피드백 대상 셀렉트: 모둠 대상은 편성 전에도 항상 최상단에 눈에 띄게 표시
    if (fbSel) {
      const prev = fbSel.value;
      const grpHtml = grps.length
        ? `<optgroup label="모둠 대상">` +
          grps.map(g => `<option value="group:${g}조">${g}조 (모둠)</option>`).join('') +
          `</optgroup>`
        : '';
      fbSel.innerHTML =
        grpHtml +
        `<optgroup label="학생 대상">` +
        list.map(s => `<option value="student:${escHtml(s)}">${escHtml(s)}</option>`).join('') +
        `</optgroup>`;
      if (prev && Array.from(fbSel.options).some(o => o.value === prev)) fbSel.value = prev;
    }

    // 8. 완료·미완성·단계별 일괄 피드백 대상 버튼 바 (결석·조퇴·자리비움 자동 제외된 list 기준)
    const batchBar = document.getElementById('stage-batch-fb-bar');
    if (batchBar) {
      batchBar.innerHTML = '';
      const doneStus = list.filter(s => (state.studentStage[state.selectedClass + '_' + s] || 0) >= stuMaxStage);
      const incStus = list.filter(s => (state.studentStage[state.selectedClass + '_' + s] || 0) < stuMaxStage);
      const stageGroups = [
        { label: '완료한 학생', cls: 'stage-done', stus: doneStus, icon: '' },
        { label: '아직 미완성', cls: 'stage-incomplete', stus: incStus, icon: '' },
        { label: '준비 중', cls: 'stage-0', stus: list.filter(s => (state.studentStage[state.selectedClass + '_' + s] || 0) === 0), icon: '' }
      ];
      for (let stIdx = 1; stIdx < stuMaxStage; stIdx++) {
        stageGroups.push({
          label: `${stIdx}단계`,
          cls: getStageColorClass(stIdx, stuMaxStage),
          stus: list.filter(s => (state.studentStage[state.selectedClass + '_' + s] || 0) === stIdx),
          icon: ''
        });
      }
      stageGroups.forEach(sg => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'stage-batch-btn ' + sg.cls;
        const isEmpty = sg.stus.length === 0;
        btn.disabled = isEmpty;
        btn.textContent = `${sg.icon ? sg.icon + ' ' : ''}${sg.label} (${sg.stus.length})`;
        btn.addEventListener('click', () => {
          if (isEmpty) return;
          if (typeof openBatchFeedbackModal === 'function') openBatchFeedbackModal(sg.label, sg.stus, sg.cls);
        });
        batchBar.appendChild(btn);
      });
    }

    // 피드백 로그 (일괄 피드백은 1줄로 접고 일괄 되돌리기 제공, 개별 피드백은 항목별 삭제)
    const fbLog = document.getElementById('fb-log-box');
    if (fbLog) {
      const visibleAll = (state.feedbacks || [])
        .filter(f => f.className === state.selectedClass && f.visibility !== 'private');
      const entries = [];
      const seenBatch = new Set();
      for (let i = visibleAll.length - 1; i >= 0; i--) {
        const f = visibleAll[i];
        if (f.batchId) {
          if (seenBatch.has(f.batchId)) continue;
          seenBatch.add(f.batchId);
          const members = visibleAll.filter(x => x.batchId === f.batchId);
          entries.push({ isBatch: true, batchId: f.batchId, label: f.batchLabel || '일괄', text: f.text, members });
        } else {
          entries.push({ isBatch: false, item: f });
        }
        if (entries.length >= 10) break;
      }
      fbLog.innerHTML = '';
      entries.forEach(en => {
        const row = document.createElement('div');
        row.className = 'fb-log-item';
        if (en.isBatch) {
          const namesTitle = en.members.map(m => m.targetName).join(', ');
          row.title = `대상: ${namesTitle}`;
          row.innerHTML =
            `<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">• <b>${escHtml(en.label)} (${en.members.length}명)</b>: ${escHtml(en.text)}</span>` +
            `<button type="button" class="fb-batch-undo-btn" title="이 일괄 피드백 전체 되돌리기">되돌리기</button>`;
          row.querySelector('.fb-batch-undo-btn').addEventListener('click', () => {
            if (typeof undoFeedbackBatch === 'function') undoFeedbackBatch(en.batchId);
          });
        } else {
          const f = en.item;
          row.innerHTML = `<span>• <b>${escHtml(f.targetName)}</b>: ${escHtml(f.text)}</span><button class="fb-del-btn" title="피드백 삭제">×</button>`;
          row.querySelector('.fb-del-btn').addEventListener('click', () => {
            const idx = state.feedbacks.indexOf(f);
            if (idx > -1) {
              state.feedbacks.splice(idx, 1);
              if (!Array.isArray(state.deletedFeedbackKeys)) state.deletedFeedbackKeys = [];
              state.deletedFeedbackKeys.push(f.srvKey || makeFeedbackRecordKey(f));
              persistLocal();
              renderRoster();
              showToast('피드백 삭제됨');
            }
          });
        }
        fbLog.appendChild(row);
      });
    }
    const allDoneFlag = list.length > 0 && doneCnt === list.length;
    document.getElementById('groups-mini-stat').textContent = `${doneCnt}/${list.length}` + (allDoneFlag ? ' ' : '');
    renderFeedbackPresets();
    if (typeof renderLiveTicker === 'function') renderLiveTicker();
  }
