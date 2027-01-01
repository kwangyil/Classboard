// 촬영용 화면 2: 서버에 묻는 자리를 이 화면 안에서 답한다.
(function () {
  'use strict';
  var n = 0;
  try { state.gasUrl = ''; } catch (_) {} // 학생·활동지 쪽도 서버 없이 돈다
  // 말로 남긴 것에서 이름 찾기. 수업용은 서버가 하는 일을 여기서는 명단과 바로 견준다.
  function who(text, names) {
    return (names || []).filter(function (x) { var full = String(x).replace(/^\d+\s+/, ''); return text.indexOf(full) >= 0 || text.indexOf(full.slice(1)) >= 0; });
  }
  window.apiPost = function (action, p) {
    p = p || {};
    if (action === 'teacher_feedback' && (p.audioBase64 || p.names)) {
      var t = String(p.text || '').trim();
      return Promise.resolve(t ? { ok: true, id: 'film' + (++n), text: t, sure: who(t, p.names), maybe: [], visibility: p.visibility } : { ok: true, pending: true });
    }
    return Promise.resolve({ ok: true });
  };
  window.apiGet = function () { return Promise.resolve({ ok: true, items: [] }); };
})();
