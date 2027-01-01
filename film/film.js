// 촬영용 화면 1: 저장하는 곳을 수업용과 떼어 놓고, 서버로는 아무것도 보내지 않는다.
(function () {
  'use strict';
  var P = 'film_', S = Storage.prototype, g = S.getItem, s = S.setItem, r = S.removeItem;
  S.getItem = function (k) { return g.call(this, P + k); };
  S.setItem = function (k, v) { s.call(this, P + k, v); };
  S.removeItem = function (k) { r.call(this, P + k); };
  S.clear = function () { var t = this; Object.keys(t).filter(function (k) { return k.indexOf(P) === 0; }).forEach(function (k) { r.call(t, k); }); };
  if (window.indexedDB) { var o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (n, v) { return v === undefined ? o.call(this, P + n) : o.call(this, P + n, v); }; }
  // 같은 브라우저의 다른 탭에서 온 소식: 촬영용 것만 이름을 되돌려 전한다
  window.addEventListener('storage', function (e) {
    if (!e.isTrusted) return;
    e.stopImmediatePropagation();
    if (e.key && e.key.indexOf(P) === 0) window.dispatchEvent(new StorageEvent('storage', { key: e.key.slice(P.length), oldValue: e.oldValue, newValue: e.newValue, storageArea: e.storageArea, url: e.url }));
  });
  var f = window.fetch;
  window.fetch = function (u) { return /script\.google(usercontent)?\.com/.test(String((u && u.url) || u)) ? Promise.reject(new Error('촬영용 화면이라 보내지 않습니다')) : f.apply(window, arguments); };

  var q = new URLSearchParams(location.search), ep = Number(q.get('ep')) || 0;
  var names = '강가람 고은솔 구다온 권새봄 김한결 김초롱 나보람 남이든 도아람 류샛별 문가온 민다솜 박누리 배하늘 백찬솔 서라온 손미르 송아름 신바다 안여울 양단비 오한별 윤슬기 임푸름'.split(' ');
  var list = names.map(function (n, i) { return (2300 + i + 1) + ' ' + n; });
  window.__FILM = { ep: ep, cls: '2-3', list: list };

  if (!q.get('mode')) {
    localStorage.clear(); sessionStorage.clear();
    var W = {}, z = 10;
    ['w-board', 'w-groups', 'w-lesson', 'w-attendance', 'w-poll', 'w-submit', 'w-cam', 'w-media', 'w-notice', 'w-timer', 'w-picker', 'w-qr', 'w-comm'].forEach(function (id) {
      W[id] = { visible: false, x: 10, y: 10, w: 560, h: 420, z: z++, maximized: false, minimized: false, pinned: false };
    });
    var show = function (id, slot) { W[id].visible = true; W[id].slot = slot; W[id].z = 40; };
    if (ep === 1) show('w-board', 'main');
    else if (ep === 2 || ep === 4) { show('w-groups', 'main'); show('w-timer', 's1'); show('w-comm', 's2'); }
    else if (ep === 3) { /* 빈 화면에서 시작 */ }
    else if (ep === 5) show('w-groups', 'main');
    else { show('w-groups', 'main'); show('w-timer', 's1'); show('w-comm', 's2'); }
    var ga = {};
    if (ep !== 3) list.forEach(function (x, i) { ga['2-3_' + x] = i % 6 + 1; });
    var note = ep === 1 ? '친구의 글에서 마음에 드는 문장 하나를 골라 보세요.' : '1. 인상 깊은 구절에 밑줄 긋기  2. 모둠에서 까닭 이야기하기  3. 다 되면 이름 카드 누르기';
    localStorage.setItem('cb_moved_20261226', 'film');
    localStorage.setItem('cb_say_vis', 'public');
    localStorage.setItem('classboard_v4_complete_state_v1', JSON.stringify({
      selectedClass: '2-3', rosters: { '2-3': list }, gasUrl: '', widgets: W, groupAssignments: ga, groupSize: 4, todayProgress: '',
      noticeText: note, noticeItems: [{ id: 'w-notice', title: '안내 1', html: note, fontSize: 24 }], feedbackPresetsUpgradedV2: true, commPresetsUpgradedV2: true,
      pollQuestion: '오늘 글에서 가장 마음에 남은 것은?', pollOptions: ['첫 문장', '인물의 말', '마지막 장면'], camSource: 'phone', studentStageCount: 3, groupStageCount: 3
    }));
  }
  var css = '#autosave-badge,#lesson-id-badge,#day-chip,#btn-past-sessions{display:none!important}';
  document.write('<style>' + css + '</style>');
})();
