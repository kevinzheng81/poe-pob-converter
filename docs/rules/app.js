// 倉庫分類規則頁面：口語輸入、表單、規則清單、輸出文字（存在 localStorage）
(function () {
  'use strict';
  var R = window.StashRules;
  var KEY = 'poeTools:stashRules';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  var groups = [];
  function load() {
    var t = null;
    try { t = localStorage.getItem(KEY); } catch (e) { /* 無痕模式 */ }
    groups = R.parse(t == null ? R.EXAMPLE : t);
  }
  function save() {
    try { localStorage.setItem(KEY, R.render(groups)); } catch (e) { /* 無痕模式 */ }
  }

  // ===== 規則清單 =====
  function itemsText(g) { return g.items.map(function (it) { return it.c != null ? it.c : '@' + it.t; }).join('\n'); }
  function textItems(s) {
    return s.split('\n').map(function (l) { return l.trim(); }).filter(Boolean)
      .map(function (l) { return l[0] === '@' ? { t: l.slice(1) } : { c: l }; });
  }

  function renderGroups() {
    var box = $('groups');
    box.innerHTML = groups.map(function (g, i) {
      var t = R.parseTarget(g.target);
      var note = (g.notes[0] || '').replace(/^\/\/\s*/, '');
      var rows = Math.min(12, Math.max(2, g.items.length));
      return '<div class="group" data-i="' + i + '">' +
        '<div class="top"><span class="no">' + (i + 1) + '</span>' +
        '<input class="note" data-k="note" value="' + esc(note) + '" placeholder="說明（// 註解）" aria-label="說明">' +
        '<span class="acts"><button type="button" class="mini" data-a="up" aria-label="上移">↑</button><button type="button" class="mini" data-a="down" aria-label="下移">↓</button><button type="button" class="mini danger" data-a="del">刪除</button></span></div>' +
        '<div class="tgt">放到 <select data-k="kind" aria-label="目標"><option value="num"' + (t.kind === 'num' ? ' selected' : '') + '>頁數</option><option value="name"' + (t.kind === 'name' ? ' selected' : '') + '>頁名</option></select>' +
        '<input class="val" data-k="val" value="' + esc(t.value) + '" placeholder="' + (t.kind === 'name' ? '例如 雜物' : '例如 9,10') + '" aria-label="頁數或頁名">' +
        '<label' + (t.kind === 'name' ? '' : ' hidden') + '><input type="checkbox" data-k="exact"' + (t.exact ? ' checked' : '') + '> 完全比對</label></div>' +
        '<textarea data-k="items" rows="' + rows + '" spellcheck="false" aria-label="條件（@ 開頭，一行一條）">' + esc(itemsText(g)) + '</textarea>' +
        '</div>';
    }).join('');
    $('groupsEmpty').hidden = groups.length > 0;
  }

  function update(skipGroups) {
    if (!skipGroups) renderGroups();
    $('out').value = R.render(groups);
    $('btnApply').hidden = true;
    var msgs = R.lint(groups);
    $('lint').hidden = !msgs.length;
    $('lintList').innerHTML = msgs.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('');
    save();
  }

  $('groups').addEventListener('input', function (e) {
    var el = e.target, box = el.closest('.group'); if (!box) return;
    var g = groups[+box.dataset.i], k = el.dataset.k;
    if (k === 'note') {
      var v = el.value.trim();
      if (v) g.notes[0] = '//' + v; else g.notes.shift();
    } else if (k === 'items') {
      g.items = textItems(el.value);
    } else {
      var kind = box.querySelector('[data-k="kind"]').value;
      var val = box.querySelector('[data-k="val"]').value;
      var exact = box.querySelector('[data-k="exact"]').checked;
      box.querySelector('[data-k="exact"]').parentNode.hidden = kind !== 'name';
      g.target = R.formatTarget({ kind: kind, value: val, exact: exact });
      if (!g.target && val.trim() === '') g.target = '';
    }
    update(true);
  });
  $('groups').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-a]'); if (!b) return;
    var i = +b.closest('.group').dataset.i, a = b.dataset.a;
    if (a === 'del') {
      if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = '確定刪除'; setTimeout(function () { b.classList.remove('armed'); b.textContent = '刪除'; }, 3000); return; }
      groups.splice(i, 1);
    } else {
      var j = a === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= groups.length) return;
      var t = groups[i]; groups[i] = groups[j]; groups[j] = t;
    }
    update();
  });

  // 新規則：目標頁跟現有規則一樣就併進去（說明變成 // 註解）
  function addGroup(g) {
    var same = g.target && groups.find(function (x) { return x.target === g.target; });
    if (same) {
      g.notes.forEach(function (n) { same.items.push({ c: n }); });
      g.items.forEach(function (it) { same.items.push(it); });
      return '已併入現有的 ' + g.target + ' 規則';
    }
    groups.push(g);
    return '已加入第 ' + groups.length + ' 條規則';
  }

  // ===== 表單 =====
  R.RARITIES.forEach(function (r) { $('fRarity').insertAdjacentHTML('beforeend', '<option>' + r + '</option>'); });
  $('fCats').innerHTML = R.CAT_ORDER.map(function (k) {
    return '<label><input type="checkbox" value="' + k + '"> ' + esc(R.CATS[k].name.replace(/（.*/, '')) + '</label>';
  }).join('');

  var notCats = [];   // 表單沒有這欄，口語解析出的「不含珠寶」等暫存在這裡
  function readForm() {
    var c = R.emptyCriteria();
    c.rarity = $('fRarity').value; c.ident = $('fIdent').value; c.corrupt = $('fCorrupt').value;
    c.cats = Array.prototype.map.call($('fCats').querySelectorAll('input:checked'), function (x) { return x.value; });
    c.notCats = notCats.slice();
    c.ilvlOp = $('fIlvlOp').value; c.ilvl = $('fIlvl').value.trim();
    c.quality = $('fQuality').checked; c.tiers = $('fTiers').value.trim(); c.eight = $('fEight').checked;
    c.prefix = $('fPrefix').value; c.suffix = $('fSuffix').value;
    c.include = $('fInc').value; c.exclude = $('fExc').value;
    return c;
  }
  function fillForm(c, target, note) {
    $('fRarity').value = c.rarity; $('fIdent').value = c.ident; $('fCorrupt').value = c.corrupt;
    $('fCats').querySelectorAll('input').forEach(function (x) { x.checked = c.cats.indexOf(x.value) >= 0; });
    notCats = c.notCats.slice();
    $('fIlvlOp').value = c.ilvlOp || '>='; $('fIlvl').value = c.ilvl;
    $('fQuality').checked = c.quality; $('fTiers').value = c.tiers; $('fEight').checked = c.eight;
    $('fPrefix').value = c.prefix; $('fSuffix').value = c.suffix;
    $('fInc').value = c.include; $('fExc').value = c.exclude;
    $('fTgtKind').value = target.kind; $('fTgtVal').value = target.value; $('fExact').checked = target.exact;
    $('fNote').value = note || '';
    formChanged();
  }
  function formGroup() {
    var c = readForm();
    var note = $('fNote').value.trim() || R.describe(c);
    return {
      group: {
        notes: note ? ['//' + note] : [],
        target: R.formatTarget({ kind: $('fTgtKind').value, value: $('fTgtVal').value, exact: $('fExact').checked }),
        items: R.buildLines(c).map(function (t) { return { t: t }; })
      },
      empty: !R.buildLines(c).length
    };
  }
  function formChanged() {
    var name = $('fTgtKind').value === 'name';
    $('fExactWrap').hidden = !name;
    $('fTgtVal').placeholder = name ? '例如 雜物' : '例如 9,10';
    var f = formGroup();
    var extra = notCats.length ? '（另含口語的「不含」條件）' : '';
    $('fPreview').textContent = f.empty ? '選擇條件後，這裡會顯示產生的規則' : R.render([f.group]);
    $('fMsg').textContent = extra;
  }
  $('form').addEventListener('input', formChanged);
  $('form').addEventListener('change', formChanged);
  $('fReset').addEventListener('click', function () { notCats = []; fillForm(R.emptyCriteria(), { kind: 'num', value: '', exact: false }, ''); });
  $('fAdd').addEventListener('click', function () {
    var f = formGroup();
    if (f.empty) { $('fMsg').textContent = '還沒有選任何條件'; return; }
    if (!f.group.target) { $('fMsg').textContent = '請填要放到哪一頁'; $('fTgtVal').focus(); return; }
    $('fMsg').textContent = addGroup(f.group);
    update();
  });

  // ===== 口語 =====
  function showParsed(list) {
    $('nlOut').innerHTML = list.map(function (x) {
      var p = x.parsed, t = p.target;
      var where = t.value ? (t.kind === 'name' ? '頁名「' + esc(t.value) + '」' + (t.exact ? '（完全比對）' : '') : '第 ' + esc(t.value) + ' 頁') : '<span class="unk">沒看到要放哪一頁</span>';
      var what = R.describe(p.criteria) || '<span class="unk">沒有看懂任何條件</span>';
      return '<div><b>' + what + '</b> → ' + where + (p.unknown ? ' <span class="unk">（沒看懂：' + esc(p.unknown) + '）</span>' : '') + '</div>';
    }).join('');
  }
  $('nlFill').addEventListener('click', function () {
    var list = R.nlToGroups($('nlIn').value);
    if (!list.length) return;
    showParsed(list.slice(0, 1));
    var p = list[0].parsed;
    fillForm(p.criteria, p.target, p.comment);
    if (list.length > 1) $('nlOut').insertAdjacentHTML('beforeend', '<p class="hint">只填了第一行；要一次加入多行請按「直接加入規則」。</p>');
  });
  $('nlAdd').addEventListener('click', function () {
    var list = R.nlToGroups($('nlIn').value);
    if (!list.length) return;
    showParsed(list);
    var msgs = [];
    list.forEach(function (x) {
      if (!x.group.items.length) { msgs.push('「' + x.parsed.comment + '」沒有條件，略過'); return; }
      msgs.push(addGroup(x.group));
    });
    $('nlOut').insertAdjacentHTML('beforeend', '<p class="hint">' + esc(msgs.join('；')) + '</p>');
    update();
  });

  // ===== 輸出文字 =====
  $('out').addEventListener('input', function () { $('btnApply').hidden = false; });
  $('btnApply').addEventListener('click', function () { groups = R.parse($('out').value); update(); });
  $('btnCopy').addEventListener('click', function () {
    var text = $('out').value;
    var done = function () { $('toast').textContent = '已複製'; setTimeout(function () { $('toast').textContent = ''; }, 1800); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() { $('out').select(); try { document.execCommand('copy'); done(); } catch (e) { $('toast').textContent = '請手動複製'; } }
  });
  $('btnSample').addEventListener('click', function () { groups = R.parse(R.EXAMPLE); update(); });
  $('btnClear').addEventListener('click', function () {
    var b = $('btnClear');
    if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = '確定清空'; setTimeout(function () { b.classList.remove('armed'); b.textContent = '全部清空'; }, 3000); return; }
    b.classList.remove('armed'); b.textContent = '全部清空';
    groups = []; update();
  });

  load();
  update();
  formChanged();
})();
