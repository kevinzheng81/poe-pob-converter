// 倉庫分類規則：文字 ⇄ 結構、條件組合、口語解析。純邏輯，不碰 DOM（node 也能跑測試）。
(function (root) {
  'use strict';

  var MAX_TERMS = 8;

  // ===== 規則文字 ⇄ 結構 =====
  // 規則 = { notes: [說明行], target: '=5' 或 '==雜物$', items: [{c:'//註解'} 或 {t:'條件行（不含 @）'}] }
  function parse(text) {
    var groups = [], cur = null, pending = [];
    String(text || '').replace(/\r/g, '').split('\n').forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      if (line[0] === '=') {
        cur = { notes: pending, target: line, items: [] };
        pending = [];
        groups.push(cur);
      } else if (line[0] === '@') {
        if (!cur) { cur = { notes: [], target: '', items: [] }; groups.push(cur); }
        pending.forEach(function (c) { cur.items.push({ c: c }); });
        pending = [];
        cur.items.push({ t: line.slice(1) });
      } else {
        pending.push(line);
      }
    });
    if (pending.length) {
      if (cur) pending.forEach(function (c) { cur.items.push({ c: c }); });
      else groups.push({ notes: pending, target: '', items: [] });
    }
    return groups;
  }

  function render(groups) {
    return groups.map(function (g) {
      var out = g.notes.slice();
      if (g.target) out.push(g.target);
      g.items.forEach(function (it) { out.push(it.c != null ? it.c : '@' + it.t); });
      return out.join('\n');
    }).filter(Boolean).join('\n\n');
  }

  // 「=3,4,6-9」「==雜物$」 ⇄ { kind, value, exact }
  function parseTarget(s) {
    s = String(s || '').trim();
    if (s.indexOf('==') === 0) {
      var v = s.slice(2).trim(), exact = /\$$/.test(v);
      return { kind: 'name', value: exact ? v.slice(0, -1) : v, exact: exact };
    }
    if (s[0] === '=') return { kind: 'num', value: s.slice(1).trim(), exact: false };
    return { kind: 'num', value: '', exact: false };
  }
  function formatTarget(t) {
    var v = String(t.value || '').trim();
    if (!v) return '';
    if (t.kind === 'name') return '==' + v + (t.exact ? '$' : '');
    return '=' + normalizePages(v);
  }
  // 「9、10」「6到9」「3 4」→「9,10」「6-9」「3,4」
  function normalizePages(v) {
    return String(v).replace(/[０-９]/g, function (d) { return String.fromCharCode(d.charCodeAt(0) - 0xFEE0); })
      .replace(/\s*(?:到|至|~|～|－|—|-)\s*/g, '-')
      .replace(/\s*(?:[,，、及和與跟]|\s)\s*/g, ',')
      .replace(/^,+|,+$/g, '').replace(/,{2,}/g, ',');
  }

  function splitTerms(line) { return String(line).split('&'); }

  // 檢查問題，回傳中文訊息陣列
  function lint(groups) {
    var msgs = [];
    groups.forEach(function (g, i) {
      var name = '第 ' + (i + 1) + ' 條規則';
      if (!g.target) msgs.push(name + '沒有指定倉庫頁（= 或 ==）');
      else {
        var t = parseTarget(g.target);
        if (t.kind === 'num' && !/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(t.value)) msgs.push(name + '的頁數格式不對：' + g.target);
        if (t.kind === 'name' && !t.value) msgs.push(name + '的倉庫頁名稱是空的');
      }
      var conds = g.items.filter(function (it) { return it.t != null; });
      if (!conds.length) msgs.push(name + '沒有任何 @ 條件');
      conds.forEach(function (it) {
        var n = splitTerms(it.t).length;
        if (n > MAX_TERMS) msgs.push(name + '有一行用了 ' + n + ' 個條件，最多 ' + MAX_TERMS + ' 個：@' + it.t);
        if (splitTerms(it.t).some(function (x) { return !x.replace(/^!/, '').trim(); })) msgs.push(name + '有空的條件（多了 & 或 !）：@' + it.t);
        try { splitTerms(it.t).forEach(function (x) { new RegExp(x.replace(/^!/, '')); }); }
        catch (e) { msgs.push(name + '的正規表示式有誤：@' + it.t); }
      });
    });
    return msgs;
  }

  // ===== 條件組合 =====
  // 類別：每個類別是一組「擇一」的條件，每個選項是一串要同時成立的條件
  var CATS = {
    weapon:   { name: '武器', alts: [['^每秒攻擊次數:']] },
    armour:   { name: '防具', alts: [['!^每秒攻擊次數:', '^插槽:']] },
    jewelry:  { name: '飾品（護身符、魔符、戒指、腰帶）', alts: [['護身符'], ['魔符'], ['戒指'], ['之戒'], ['腰帶']] },
    ring:     { name: '戒指', alts: [['戒指$'], ['之戒$']] },
    amulet:   { name: '護身符', alts: [['護身符$'], ['魔符$']] },
    belt:     { name: '腰帶', alts: [['腰帶$']] },
    jewel:    { name: '珠寶', alts: [['珠寶$']] },
    flask:    { name: '藥劑', alts: [['藥劑$']] },
    map:      { name: '地圖（POE1）', alts: [['（階級 \\d+）$']] },
    waystone: { name: '換界石（POE2 地圖）', alts: [['換界石']] },
    tablet:   { name: '碑牌', alts: [['碑牌']] }
  };
  CATS.gear = { name: '裝備（武器＋防具＋飾品）', alts: CATS.weapon.alts.concat(CATS.armour.alts, CATS.jewelry.alts) };
  var CAT_ORDER = ['gear', 'weapon', 'armour', 'jewelry', 'ring', 'amulet', 'belt', 'jewel', 'flask', 'map', 'waystone', 'tablet'];
  // 可以排除的類別（取第一個條件加 !）
  var NEG = { weapon: ['!^每秒攻擊次數:'], jewel: ['!珠寶$'], flask: ['!藥劑$'], map: ['!（階級 \\d+）$'],
    ring: ['!戒指$', '!之戒$'], amulet: ['!護身符$', '!魔符$'], belt: ['!腰帶$'], waystone: ['!換界石'], tablet: ['!碑牌'] };

  var RARITIES = ['普通', '魔法', '稀有', '傳奇', '寶石', '通貨', '命運卡'];

  function emptyCriteria() {
    return { rarity: '', ident: '', cats: [], notCats: [], ilvlOp: '>=', ilvl: '', tiers: '', quality: false,
      corrupt: '', eight: false, prefix: '', suffix: '', include: '', exclude: '' };
  }

  // 「14,15」「14-16」→ [14,15] / [14,15,16]
  function expandNums(s) {
    var out = [];
    normalizePages(s).split(',').forEach(function (p) {
      var m = p.match(/^(\d+)-(\d+)$/);
      if (m) { for (var i = +m[1]; i <= +m[2] && out.length < 40; i++) out.push(i); }
      else if (/^\d+$/.test(p)) out.push(+p);
    });
    return out;
  }
  function listText(s) {
    return String(s || '').split(/[,，、\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  // 條件 → 多行（每行一串用 & 連接的條件）
  function buildLines(c) {
    var head = [];
    if (c.rarity) head.push('稀有度: ' + c.rarity);
    if (c.ident === 'unid') head.push('^未鑑定$');
    if (c.ident === 'id') head.push('!^未鑑定');

    var tail = [];
    if (c.ilvl !== '' && c.ilvl != null) tail.push('物品等級' + (c.ilvlOp || '>=') + c.ilvl);
    if (c.quality) tail.push('^品質:');
    if (c.corrupt === 'yes') tail.push('^已汙染$');
    if (c.corrupt === 'no') tail.push('!^已汙染$');
    if (c.eight) tail.push('八方圖');
    if (c.prefix) tail.push(c.prefix + '前綴');
    if (c.suffix) tail.push(c.suffix + '後綴');
    listText(c.include).forEach(function (x) { tail.push(x); });
    listText(c.exclude).forEach(function (x) { tail.push('!' + x.replace(/^!/, '')); });
    (c.notCats || []).forEach(function (k) { (NEG[k] || []).forEach(function (x) { tail.push(x); }); });

    // 八方圖、前後綴本身就代表地圖，跟範例一樣不再加地圖條件
    var mapLike = c.eight || c.prefix || c.suffix;
    var cats = (c.cats || []).filter(function (k) { return CATS[k] && !(mapLike && k === 'map'); });

    // 階級：有選換界石就用 POE2 寫法，否則用 POE1 地圖
    var tiers = expandNums(c.tiers || '');
    var alts = [];
    if (tiers.length) {
      var poe2 = cats.indexOf('waystone') >= 0;
      var rest = cats.filter(function (k) { return k !== 'map' && k !== 'waystone'; });
      tiers.forEach(function (t) { alts.push([poe2 ? '換界石階級: ' + t + '$' : '（階級 ' + t + '）$']); });
      rest.forEach(function (k) { CATS[k].alts.forEach(function (a) { alts.push(a); }); });
    } else {
      cats.forEach(function (k) { CATS[k].alts.forEach(function (a) { alts.push(a); }); });
    }
    if (!alts.length) alts = [[]];

    var seen = {}, lines = [];
    alts.forEach(function (a) {
      var terms = head.concat(a, tail);
      if (!terms.length) return;
      var s = terms.join('&');
      if (!seen[s]) { seen[s] = 1; lines.push(s); }
    });
    return lines;
  }

  function describe(c) {
    var parts = [];
    if (c.rarity) parts.push(c.rarity);
    if (c.ident === 'unid') parts.push('未鑑定');
    if (c.ident === 'id') parts.push('已鑑定');
    (c.cats || []).forEach(function (k) { if (CATS[k]) parts.push(CATS[k].name.replace(/（.*/, '')); });
    if (c.tiers) parts.push(c.tiers + ' 階');
    if (c.ilvl !== '' && c.ilvl != null) parts.push('物品等級' + c.ilvlOp + c.ilvl);
    if (c.quality) parts.push('有品質');
    if (c.corrupt === 'yes') parts.push('已汙染');
    if (c.corrupt === 'no') parts.push('未汙染');
    if (c.eight) parts.push('八方圖');
    if (c.prefix) parts.push(c.prefix + '前綴');
    if (c.suffix) parts.push(c.suffix + '後綴');
    (c.notCats || []).forEach(function (k) { if (CATS[k]) parts.push('不含' + CATS[k].name.replace(/（.*/, '')); });
    listText(c.include).forEach(function (x) { parts.push('含「' + x + '」'); });
    listText(c.exclude).forEach(function (x) { parts.push('不含「' + x + '」'); });
    return parts.join('、');
  }

  // ===== 口語解析 =====
  // 回傳 { criteria, target: {kind,value,exact}, comment, unknown: [] }
  var CAT_WORDS = [
    ['gear', /裝備/], ['weapon', /武器/], ['armour', /防具/], ['jewelry', /飾品|首飾/],
    ['ring', /戒指/], ['amulet', /護身符|項鍊|項鏈|魔符/], ['belt', /腰帶/], ['jewel', /珠寶/],
    ['flask', /藥劑|藥水/], ['waystone', /換界石|poe2\s*地圖/i], ['tablet', /碑牌/], ['map', /地圖/]
  ];

  function nl(input) {
    var s = String(input || '').trim();
    var c = emptyCriteria(), target = { kind: 'num', value: '', exact: false };
    s = s.replace(/[０-９]/g, function (d) { return String.fromCharCode(d.charCodeAt(0) - 0xFEE0); });

    // --- 目標倉庫頁 ---
    var body = s, m;
    var exact = /完全(比對|符合|一樣|相同)|\$\s*$/.test(s);
    // 頁名：放到「雜物」、放到 雜物 頁、頁名叫 雜物
    m = s.match(/(?:放|存|丟|收|移|搬)\s*(?:到|在|進|至|入)?\s*[「『“"]([^」』”"]+)[」』”"]/) ||
        s.match(/(?:頁名|名稱|名字)\s*(?:叫|是|為|=)?\s*[「『“"]?([^\s「」『』“”"，,。]+?)[」』”"]?(?:的?(?:倉庫)?頁)?(?:[，,。\s]|完全|$)/) ||
        s.match(/(?:放|存|丟|收|移|搬)\s*(?:到|在|進|至|入)\s*([^\s\d，,。「」『』]+?)(?:倉庫)?頁/) ||
        s.match(/==\s*([^\s$]+)\$?/);
    if (m) {
      target = { kind: 'name', value: m[1].replace(/\$$/, ''), exact: exact };
      body = s.replace(m[0], ' ');
    } else {
      // 頁數：放第5頁、存到9,10頁、先放9頁滿了放10頁、→ 5、=3,4,6-9
      var nums = [], re = /(?:第|=|→|->|放|存|丟|收|到|在|進)\s*(\d+(?:\s*(?:[,，、及和與跟]|到|至|~|～|-)\s*\d+)*)\s*(?:頁|號)?|(\d+(?:\s*(?:[,，、及和與跟]|到|至|~|～|-)\s*\d+)*)\s*(?:頁|號)/g, hit, cut = [];
      while ((hit = re.exec(s))) {
        // 「14、15階」是地圖階級不是頁數
        var after = s.slice(re.lastIndex, re.lastIndex + 2);
        if (/^\s*(階|級|前綴|後綴|詞|以上|以下)/.test(after)) continue;
        var before = s.slice(Math.max(0, hit.index - 4), hit.index + 1);
        if (/物品等級|物等|ilvl|等級/i.test(before)) continue;
        nums.push(normalizePages(hit[1] || hit[2]));
        cut.push(hit[0]);
      }
      if (nums.length) {
        target.value = nums.join(',');
        cut.forEach(function (x) { body = body.replace(x, ' '); });
      }
    }
    body = body.replace(/滿了?|滿倉|先|再|然後|依序|接著|完全(比對|符合|一樣|相同)/g, ' ');

    // --- 物品等級 ---
    m = body.match(/(?:物品等級|物等|ilvl|item\s*level)\s*(>=|<=|>|<|=|≥|≤|大於等於|小於等於|大於|小於|超過|低於)?\s*(\d+)\s*(以上|以下|以內|或以上|或以下|\+)?/i);
    if (m) {
      var op = { '≥': '>=', '≤': '<=', '大於等於': '>=', '小於等於': '<=', '大於': '>', '小於': '<', '超過': '>', '低於': '<' }[m[1]] || m[1];
      if (!op) op = /以下|以內/.test(m[3] || '') ? '<=' : (/以上|\+/.test(m[3] || '') ? '>=' : '>=');
      c.ilvlOp = op; c.ilvl = m[2];
      body = body.replace(m[0], ' ');
    }

    // --- 前後綴、八方圖 ---
    if ((m = body.match(/(\d)\s*個?\s*前綴/))) { c.prefix = m[1]; body = body.replace(m[0], ' '); }
    if ((m = body.match(/(\d)\s*個?\s*後綴/))) { c.suffix = m[1]; body = body.replace(m[0], ' '); }
    if (/八方圖|八詞|8\s*詞|八條詞綴|8\s*條詞綴/.test(body)) { c.eight = true; body = body.replace(/八方圖|八詞|8\s*詞|八條詞綴|8\s*條詞綴/g, ' '); }

    // --- 地圖階級：14、15 階 / T16 / 14到16階 ---
    m = body.match(/(\d+(?:\s*(?:[,，、及和與跟]|到|至|~|～|-)\s*\d+)*)\s*階/) || body.match(/\bT\s*(\d+(?:\s*[,，、\-~]\s*T?\s*\d+)*)/i);
    if (m) { c.tiers = normalizePages(m[1].replace(/T/gi, '')); body = body.replace(m[0], ' '); }

    // --- 包含 / 排除的文字 ---
    var inc = [], exc = [];
    body = body.replace(/(不含|不要|排除|除了|沒有|不包含)\s*[「『“"]([^」』”"]+)[」』”"]/g, function (_, __, x) { exc.push(x); return ' '; });
    body = body.replace(/(?:含|包含|有|帶)\s*[「『“"]([^」』”"]+)[」』”"]/g, function (_, x) { inc.push(x); return ' '; });
    body = body.replace(/[「『“"]([^」』”"]+)[」』”"]/g, function (_, x) { inc.push(x); return ' '; });
    c.include = inc.join(', '); c.exclude = exc.join(', ');

    // --- 排除類別：不含珠寶、除了藥劑 ---
    body = body.replace(/(不含|不要|排除|除了|非)\s*(武器|珠寶|藥劑|藥水|地圖|戒指|護身符|項鍊|腰帶|換界石|碑牌)/g, function (_, __, w) {
      var k = { '武器': 'weapon', '珠寶': 'jewel', '藥劑': 'flask', '藥水': 'flask', '地圖': 'map', '戒指': 'ring', '護身符': 'amulet', '項鍊': 'amulet', '腰帶': 'belt', '換界石': 'waystone', '碑牌': 'tablet' }[w];
      if (c.notCats.indexOf(k) < 0) c.notCats.push(k);
      return ' ';
    });

    // --- 稀有度 / 鑑定 / 汙染 / 品質 ---
    if (/未鑑定|沒鑑定|未辨識|沒辨識|未鑒定/.test(body)) c.ident = 'unid';
    else if (/已鑑定|鑑定過|有鑑定|已辨識/.test(body)) c.ident = 'id';
    body = body.replace(/未鑑定|沒鑑定|未辨識|沒辨識|未鑒定|已鑑定|鑑定過|有鑑定|已辨識/g, ' ');
    if (/未汙染|沒汙染|未污染|沒污染|未腐化|沒腐化/.test(body)) c.corrupt = 'no';
    else if (/汙染|污染|腐化/.test(body)) c.corrupt = 'yes';
    body = body.replace(/[未沒已]?(汙染|污染|腐化)(過)?/g, ' ');
    if (/品質/.test(body)) { c.quality = true; body = body.replace(/有?品質/g, ' '); }

    var RW = [['傳奇', /傳奇|暗金|橘色|橘裝/], ['稀有', /稀有|黃裝|黃色/], ['魔法', /魔法|藍裝|藍色/], ['普通', /普通|白裝|白色/],
      ['命運卡', /命運卡|卡片|卡牌/], ['通貨', /通貨|貨幣|石頭/], ['寶石', /技能寶石|輔助寶石|寶石/]];
    for (var i = 0; i < RW.length; i++) if (RW[i][1].test(body)) { c.rarity = RW[i][0]; body = body.replace(RW[i][1], ' '); break; }

    // --- 類別 ---
    CAT_WORDS.forEach(function (cw) {
      if (cw[1].test(body)) {
        if (c.cats.indexOf(cw[0]) < 0) c.cats.push(cw[0]);
        body = body.replace(new RegExp(cw[1].source, 'gi'), ' ');
      }
    });
    // 「戒指」「護身符」都選了就不用再加「飾品」；「裝備」與細項同時出現時保留細項
    if (c.cats.length > 1 && c.cats.indexOf('gear') >= 0) c.cats.splice(c.cats.indexOf('gear'), 1);
    if (c.tiers && !c.cats.some(function (k) { return k === 'map' || k === 'waystone'; })) c.cats.push(/poe2/i.test(s) ? 'waystone' : 'map');
    if (/poe2/i.test(s) && c.cats.indexOf('map') >= 0) c.cats[c.cats.indexOf('map')] = 'waystone';

    var unknown = body.replace(/poe[12]|的|和|與|跟|及|或|、|,|，|。|放|存|丟|收|到|在|進|至|入|把|將|要|都|全部|所有|物品|東西|頁|倉庫|\s|[()（）→=>\-]/gi, '');
    return { criteria: c, target: target, comment: s.replace(/\s+/g, ' '), unknown: unknown };
  }

  // 口語 → 規則（多行輸入每行一條）
  function nlToGroups(text) {
    return String(text || '').split(/\n|；|;/).map(function (x) { return x.trim(); }).filter(Boolean).map(function (line) {
      var r = nl(line);
      return { parsed: r, group: { notes: ['//' + r.comment], target: formatTarget(r.target), items: buildLines(r.criteria).map(function (t) { return { t: t }; }) } };
    });
  }

  var EXAMPLE = [
    '//搬磚倉庫頁 - 未鑑定的稀有裝備', '=5',
    '//未鑑定武器 ', '@稀有度: 稀有&^未鑑定$&^每秒攻擊次數:',
    '//未鑑定防具', '@稀有度: 稀有&^未鑑定$&!^每秒攻擊次數:&^插槽:',
    '//未鑑定飾品', '@稀有度: 稀有&^未鑑定&護身符', '@稀有度: 稀有&^未鑑定&魔符', '@稀有度: 稀有&^未鑑定&戒指', '@稀有度: 稀有&^未鑑定&之戒', '@稀有度: 稀有&^未鑑定&腰帶',
    '', '//搬磚倉庫頁 - 已鑑定的稀有裝備 (先存9頁, 若滿了存10頁)', '=9,10', '@稀有度: 稀有&!^未鑑定&!珠寶$',
    '', '//品質藥劑', '=10', '@藥劑$&^品質:',
    '', '//傳奇戒指', '=12', '@稀有度: 傳奇&戒指$', '@稀有度: 傳奇&之戒$',
    '', '//POE2 地圖 (14、15存同頁)', '=15', '@換界石階級: 14$', '@換界石階級: 15$',
    '', '//POE2 地圖 (其它)', '=16', '@換界石', '@碑牌',
    '', '//八詞地圖', '=17', '@八方圖',
    '', '//指定前/後綴數量的地圖', '=18', '@3前綴', '@2前綴&3後綴'
  ].join('\n');

  var api = { parse: parse, render: render, parseTarget: parseTarget, formatTarget: formatTarget, normalizePages: normalizePages,
    lint: lint, buildLines: buildLines, describe: describe, emptyCriteria: emptyCriteria, nl: nl, nlToGroups: nlToGroups,
    CATS: CATS, CAT_ORDER: CAT_ORDER, RARITIES: RARITIES, MAX_TERMS: MAX_TERMS, EXAMPLE: EXAMPLE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StashRules = api;
})(this);
