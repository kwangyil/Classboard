  // === 한글 파일(HWP 5.0, HWPX)에서 글과 표를 순서대로 읽는다. 파일은 이 브라우저 밖으로 나가지 않는다. ===
  const Hwp = {
    async inflate(u8) { const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw')); const r = s.getReader(), out = []; let n = 0; try { for (;;) { const { done, value } = await r.read(); if (done) break; out.push(value); n += value.length; } } catch (e) { if (!n) throw e; } const a = new Uint8Array(n); let p = 0; out.forEach(x => { a.set(x, p); p += x.length; }); return a; },
    cfb(u8) {
      const v = new DataView(u8.buffer, u8.byteOffset, u8.length), ss = 1 << v.getUint16(30, true), ms = 1 << v.getUint16(32, true), fat = [], END = 0xFFFFFFFA;
      const off = (n) => (n + 1) * ss, dif = []; for (let i = 0; i < 109; i++) dif.push(v.getUint32(76 + i * 4, true));
      let d = v.getUint32(68, true), g = 0; while (d < END && g++ < 1e4) { const o = off(d); for (let i = 0; i < ss / 4 - 1; i++) dif.push(v.getUint32(o + i * 4, true)); d = v.getUint32(o + ss - 4, true); }
      dif.filter(x => x < END).forEach(s => { for (let i = 0; i < ss / 4; i++) fat.push(v.getUint32(off(s) + i * 4, true)); });
      const chain = (s, t) => { const a = []; let k = 0; while (s < END && k++ < 1e6) { a.push(s); s = t[s]; } return a; };
      const read = (s, size) => { const c = chain(s, fat), a = new Uint8Array(c.length * ss); c.forEach((x, i) => a.set(u8.subarray(off(x), off(x) + ss), i * ss)); return size == null ? a : a.subarray(0, size); };
      const dir = read(v.getUint32(48, true)), dv = new DataView(dir.buffer), ent = [];
      for (let i = 0; i + 128 <= dir.length; i += 128) { const n = dv.getUint16(i + 64, true); let name = ''; for (let j = 0; j < n - 2; j += 2) name += String.fromCharCode(dv.getUint16(i + j, true)); ent.push({ name, type: dir[i + 66], l: dv.getUint32(i + 68, true), r: dv.getUint32(i + 72, true), c: dv.getUint32(i + 76, true), s: dv.getUint32(i + 116, true), size: dv.getUint32(i + 120, true) }); }
      const mfs = read(v.getUint32(60, true)), mf = []; { const m = new DataView(mfs.buffer); for (let i = 0; i + 4 <= mfs.length; i += 4) mf.push(m.getUint32(i, true)); }
      const mini = read(ent[0].s), get = (e) => { if (e.size >= 4096) return read(e.s, e.size); const c = chain(e.s, mf), a = new Uint8Array(c.length * ms); c.forEach((x, i) => a.set(mini.subarray(x * ms, x * ms + ms), i * ms)); return a.subarray(0, e.size); };
      const out = {}; const walk = (i, p) => { const e = ent[i]; if (!e || i > ent.length) return; walk(e.l, p); walk(e.r, p); if (e.type === 2) out[p + e.name] = () => get(e); else walk(e.c, p + e.name + '/'); }; walk(ent[0].c, ''); return out;
    },
    tree(u8) {
      const v = new DataView(u8.buffer, u8.byteOffset, u8.length), root = { lv: -1, kids: [] }, st = [root]; let p = 0;
      while (p + 4 <= u8.length) { const h = v.getUint32(p, true); p += 4; let n = h >>> 20; if (n === 0xFFF) { n = v.getUint32(p, true); p += 4; } const x = { tag: h & 1023, lv: (h >>> 10) & 1023, b: u8.subarray(p, p + n), kids: [] }; p += n; while (st[st.length - 1].lv >= x.lv) st.pop(); st[st.length - 1].kids.push(x); st.push(x); }
      return root;
    },
    // 문단 하나 → 글과, 글 사이에 놓인 표·그림
    para(x) {
      const out = []; let t = ''; const ctrl = x.kids.filter(k => k.tag === 71); let ci = 0; const flush = () => { if (t.trim()) out.push({ p: t.replace(/\s+$/, '') }); t = ''; };
      x.kids.filter(k => k.tag === 67).forEach(k => { const v = new DataView(k.b.buffer, k.b.byteOffset, k.b.length); for (let i = 0; i + 1 < k.b.length;) { const c = v.getUint16(i, true); if (c > 31) { t += String.fromCharCode(c); i += 2; } else if (c === 10) { t += '\n'; i += 2; } else if (c === 13 || c === 0 || c >= 24) { if (c === 30 || c === 31) t += ' '; if (c === 24) t += '-'; i += 2; } else { if (c === 9) t += '\t'; if ([1, 2, 3, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23].includes(c)) { const o = ctrl[ci++]; const r = o ? this.ctrl(o) : []; if (r.length) { flush(); out.push(...r); } } i += 16; } } });
      flush(); while (ci < ctrl.length) out.push(...this.ctrl(ctrl[ci++]));
      return out;
    },
    lists(kids) { const ls = []; kids.forEach(k => { if (k.tag === 72) ls.push({ h: k.b, out: [] , kids: k.kids}); else if (k.tag === 66 && ls.length) ls[ls.length - 1].out.push(...this.para(k)); }); ls.forEach(l => l.kids.forEach(k => { if (k.tag === 66) l.out.push(...this.para(k)); })); return ls; },
    ctrl(o) {
      const id = String.fromCharCode(o.b[3], o.b[2], o.b[1], o.b[0]);
      if (id === 'tbl ') { const rows = []; this.lists(o.kids).forEach(l => { if (l.h.length < 16) return; const v = new DataView(l.h.buffer, l.h.byteOffset, l.h.length), c = v.getUint16(8, true), r = v.getUint16(10, true); (rows[r] = rows[r] || []).push({ c, cs: v.getUint16(12, true), rs: v.getUint16(14, true), h: v.getUint32(20, true), out: l.out }); }); return [{ table: rows.filter(Boolean).map(r => r.sort((a, b) => a.c - b.c)) }]; }
      if (id === 'gso ') { const out = []; let pic = false; const go = (k) => { out.push(...this.lists(k.kids).flatMap(l => l.out)); k.kids.forEach(x => { if (x.tag === 85) pic = true; if (x.tag !== 72 && x.tag !== 66) go(x); }); }; go(o); return pic ? [{ img: 1 }, ...out] : out; }
      if (id === 'eqed') return [{ eq: 1 }];
      return [];   // 머리말, 쪽 번호, 단 나누기 따위
    },
    // HWPX: 압축 파일 속의 XML
    async zip(u8) {
      const v = new DataView(u8.buffer, u8.byteOffset, u8.length), out = {}; let e = u8.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('열 수 없는 파일입니다');
      let p = v.getUint32(e + 16, true); const td = new TextDecoder();
      for (let i = v.getUint16(e + 10, true); i-- > 0;) { const m = v.getUint16(p + 10, true), n = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), o = v.getUint32(p + 42, true), name = td.decode(u8.subarray(p + 46, p + 46 + nl)), s = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true), d = u8.subarray(s, s + n); out[name] = async () => td.decode(m ? await this.inflate(d) : d); p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
      return out;
    },
    xpara(p) {
      const out = []; let t = ''; const flush = () => { if (t.trim()) out.push({ p: t.replace(/\s+$/, '') }); t = ''; }, kids = (x, n) => Array.from(x.children).filter(c => c.localName === n), num = (x, a) => Number(x && x.getAttribute(a)) || 0;
      const subs = (x) => Array.from(x.children).flatMap(c => c.localName === 'p' ? this.xpara(c) : ['subList', 'drawText', 'container'].includes(c.localName) || c.querySelector && c.localName !== 'caption' && c.children.length ? subs(c) : []);
      kids(p, 'run').forEach(run => Array.from(run.children).forEach(c => {
        if (c.localName === 't') c.childNodes.forEach(n => { t += n.nodeType === 3 ? n.nodeValue : n.localName === 'tab' ? '\t' : n.localName === 'lineBreak' ? '\n' : /space/i.test(n.localName || '') ? ' ' : (n.textContent || ''); });
        else if (c.localName === 'tbl') { flush(); out.push({ table: kids(c, 'tr').map(r => kids(r, 'tc').map(k => { const a = kids(k, 'cellAddr')[0], s = kids(k, 'cellSpan')[0]; return { c: num(a, 'colAddr'), cs: num(s, 'colSpan') || 1, rs: num(s, 'rowSpan') || 1, out: subs(k) }; })) }); }
        else if (c.localName === 'pic') { flush(); out.push({ img: 1 }); }
        else if (c.localName === 'equation') out.push({ eq: 1 });
        else if (!['ctrl', 'secPr'].includes(c.localName)) { const s = subs(c); if (s.length) { flush(); out.push(...s); } }
      }));
      flush(); return out;
    },
    async read(u8) {
      if (u8[0] === 0x50 && u8[1] === 0x4B) {
        const z = await this.zip(u8), out = []; if (!z['Contents/section0.xml']) throw new Error('한글 파일이 아닙니다');
        for (let i = 0; z[`Contents/section${i}.xml`]; i++) Array.from(new DOMParser().parseFromString(await z[`Contents/section${i}.xml`](), 'application/xml').documentElement.children).forEach(p => { if (p.localName === 'p') out.push(...this.xpara(p)); });
        return out;
      }
      if (u8[0] !== 0xD0) throw new Error('한글 파일이 아니거나 아주 오래된 형식입니다. 한글에서 다시 저장해 주세요');
      const f = this.cfb(u8); if (!f['FileHeader']) throw new Error('한글 파일이 아닙니다'); const head = f['FileHeader'](), flag = head[36]; if (flag & 2) throw new Error('암호가 걸린 문서입니다'); if (flag & 4) throw new Error('배포용 문서라 열 수 없습니다. 보통 문서로 저장해 주세요');
      const out = []; for (let i = 0; f['BodyText/Section' + i]; i++) { let b = f['BodyText/Section' + i](); if (flag & 1) b = await this.inflate(b); this.tree(b).kids.forEach(k => { if (k.tag === 66) out.push(...this.para(k)); }); } return out;
    }
  };

  // 한글에서 읽은 덩어리를 활동지 글(제목·지문·활동·질문)로 바꾼다. 짐작이므로 선생님이 보고 저장한다. notes: 살펴보실 것
  function hwpToLesson(blocks, fileName) {
    const notes = [], plain = (b) => b.map(x => x.p != null ? x.p.trim() : x.table ? x.table.map(r => r.map(c => plain(c.out).replace(/\n/g, ' ')).join(' | ')).join('\n') : '').filter(Boolean).join('\n');
    const PUA = /^\s*[\u{F02B1}-\u{F02C4}]\s*/u, kinds = [/^\s*활동\s*\d+\s*[.:)]?\s*/, PUA, /^\s*(?:ㅇ|○|●)\s+/, /^\s*(?:□|■)\s*/, /^\s*(?:문제\s*)?\d+\s*\.\s*/, /^\s*[-–]\s+/], ps = blocks.filter(x => x.p != null).map(x => x.p);
    const hit = (k) => ps.filter(p => k.test(p)).length, act = kinds.find((k, i) => hit(k) > 1 || (!i && hit(k))) || kinds.slice(0, 5).find(hit), sub = act === kinds[4] ? /^\s*(?:\(\d+\)|\d+\)|[①-⑳])\s*/ : /^\s*(?:\(\d+\)|\d+[.)]|[①-⑳])\s*/, CH = /[①-⑧]/, pick = /것은|것을|고른|고르/;
    const o = { title: '', pass: [], parts: [] }; let part = null, img = 0, grid = 0;
    blocks.forEach(x => {
      if (x.img) { img++; return; }
      if (x.table) {
        const cells = x.table.flat(), txt = plain([x]);
        if (!part && /이름\s*:|\(\s*\)\s*반/.test(txt)) return;                       // 학년·반·이름 칸
        let body = '';
        if (cells.length === 1) body = plain(cells[0].out);
        else {
          const wide = x.table[0].length === 1 && x.table.length > 1; if (!part && wide && !o.title) { o.title = plain(x.table[0][0].out).split('\n')[0]; }
          const rows = x.table.slice(!part && wide ? 1 : 0);
          const two = rows.length && rows[0].length === 2 && rows[0].every(c => plain(c.out).split('\n').length > 8);
          if (two) body = rows.map(r => r.map(c => plain(c.out)).join('\n\n')).join('\n\n');
          else { body = rows.map(r => r.map(c => plain(c.out).replace(/\n/g, ' ') || '(    )').join('  ')).join('\n'); if (cells.some(c => !plain(c.out))) grid++; }
        }
        if (!body) { if (part) return; else return; }
        if (part) part.pass.push(body); else o.pass.push(body);
        return;
      }
      if (x.p == null) return;
      const p = x.p.trim();
      if (act && act.test(x.p)) { part = { t: p.replace(act, '').trim(), pass: [], qs: [] }; o.parts.push(part); }
      else if (part && CH.test(p.charAt(0)) && pick.test(part.qs.length ? part.qs[part.qs.length - 1].split('\n보기: ')[0] : part.t)) { if (!part.qs.length) { part.qs = [part.t]; part.t = ''; } p.split(/(?=[①-⑧])/).map(s => s.replace(/^[①-⑧]\s*/, '').trim()).filter(Boolean).forEach(s => { part.qs[part.qs.length - 1] += '\n보기: ' + s; }); }
      else if (part && sub.test(p)) part.qs.push(p.replace(sub, ''));
      else if (part && part.qs.length) part.qs[part.qs.length - 1] += '\n' + p;
      else if (part) part.t += '\n' + p;
      else if (!o.title) o.title = p.replace(/^[□■\s]+/, ''); else o.pass.push(p);
    });
    // 활동 표시가 없으면 묻거나 시키는 문장을 하나씩 활동으로 삼는다
    if (!o.parts.length) { const ask = /(\?|보자|보세요|봅시다|하시오|쓰시오|하세요|쓰세요|하라|합시다)[.!]?$/; o.pass = o.pass.flatMap(t => t.split('\n')).filter(t => { if (!ask.test(t.trim())) return true; o.parts.push({ t: t.trim(), pass: [], qs: [] }); return false; }); if (o.parts.length) notes.push('활동 표시가 없어 묻는 문장마다 활동으로 나눴습니다'); else { o.parts.push({ t: '', pass: [], qs: [''] }); notes.push('질문을 찾지 못했습니다. 질문을 직접 써 주세요'); } }
    if (!o.title) o.title = String(fileName || '').replace(/\.[^.]+$/, '');
    o.parts.forEach(p => { if (!p.qs.length) { p.qs = [p.t]; p.t = ''; } });
    const eq = blocks.filter(x => x.eq).length;
    if (img) notes.push(`그림 ${img}개는 빠졌습니다`); if (eq) notes.push(`수식 ${eq}개는 빠졌습니다`); if (grid) notes.push(`빈칸이 있는 표 ${grid}개는 글로 풀었습니다`);
    const s = [`제목: ${o.title}`]; if (o.pass.length) s.push('지문: ' + o.pass.join('\n\n'));
    o.parts.forEach(p => { s.push('활동: ' + p.t); if (p.pass.length) s.push('지문: ' + p.pass.join('\n\n')); p.qs.forEach(q => s.push('질문: ' + q)); });
    const src = s.join('\n'), odd = (src.match(/[\uE000-\uF8FF\uFF9E-\uFFDC\u{F0000}-\u{FFFFF}]/gu) || []).length; if (odd) notes.push(`옛한글이나 특수 글자 ${odd}개는 깨져 보일 수 있습니다`);
    return { src, notes };
  }
