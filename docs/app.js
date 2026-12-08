// 網頁互動：翻譯方向、範例、複製、最近 10 筆紀錄
(function () {
  var GAME = window.PoeGame ? window.PoeGame.get() : 'poe1';
  var POE2 = GAME === 'poe2';
  var SAMPLES_POE2 = {
    zh: [
      "物品種類: 項鍊\n稀有度: 稀有\n災厄 護符\n恆星項鍊\n--------\n需求: 等級 60\n--------\n物品等級: 82\n--------\n+12 點全部能力值 (implicit)\n--------\n+80 最大生命\n+30 精魂\n+35% 火焰抗性\n全部召喚物技能等級 +2\n+20% 冰冷抗性 (desecrated)",
      "物品種類: 戒指\n稀有度: 魔法\n藍玉戒指\n--------\n物品等級: 75\n--------\n+25% 冰冷抗性 (implicit)\n--------\n+70 最大生命\n增加 20% 找到的物品稀有度"
    ],
    en: [
      "Item Class: Amulets\nRarity: Rare\nDoom Charm\nStellar Amulet\n--------\nRequires: Level 60\n--------\nItem Level: 82\n--------\n+12 to all Attributes (implicit)\n--------\n+80 to maximum Life\n+30 to Spirit\n+35% to Fire Resistance\n+2 to Level of all Minion Skills"
    ]
  };
  var SAMPLES = POE2 ? SAMPLES_POE2 : {
    zh: [
      "物品種類: 頭部\n稀有度: 稀有\n災難 王冠\n靈主之環\n--------\n品質: +20% (augmented)\n能量護盾: 250 (augmented)\n--------\n需求:\n等級: 69\n智慧: 154\n--------\n插槽: B-B-B-G\n--------\n物品等級: 86\n--------\n+55 最大能量護盾\n增加 80% 最大能量護盾\n+45 智慧\n+40% 冰冷與閃電抗性\n-10% 混沌抗性\n+12% 混沌抗性 (crafted)\n--------\n塑者之物",
      "物品種類: 腰帶\n稀有度: 傳奇\n獵首\n皮革腰帶\n--------\n需求:\n等級: 40\n--------\n物品等級: 85\n--------\n+32 最大生命 (implicit)\n--------\n+45 力量\n+40 敏捷\n+60 最大生命\n當你擊殺稀有怪物時，獲得它的詞綴 60 秒\n--------\n「一個人的榮耀之路，是用他人的屍體鋪成的」",
      "物品種類: 臟器\n高階 恐喙鳥之首\n--------\n頭\n--------\n物品等級: 1\n--------\n每秒對6公尺範圍內的敵人施加凋零，持續5秒 (implicit)\n--------\n將此物帶給城鎮或藏身處中的柳條人以將其附上。",
      "物品種類: 鞋子\n稀有度: 魔法\n活力的 異色鞋 之速度\n--------\n物品等級: 80\n--------\n+8% 火焰與冰冷抗性 (implicit)\n--------\n增加 25% 移動速度\n+70 最大生命"
    ],
    en: [
      "Item Class: Helmets\nRarity: Rare\nDoom Crown\nHubris Circlet\n--------\nQuality: +20% (augmented)\nEnergy Shield: 250 (augmented)\n--------\nRequires Level 69, 154 Int\n--------\nSockets: B-B-B-G\n--------\nItem Level: 86\n--------\n+55 to maximum Energy Shield\n80% increased maximum Energy Shield\n+40% to Cold and Lightning Resistances\n-10% to Chaos Resistance\n+12% to Chaos Resistance (crafted)\n--------\nShaper Item",
      "Item Class: Belts\nRarity: Unique\nHeadhunter\nLeather Belt\n--------\nItem Level: 85\n--------\n+32 to maximum Life (implicit)\n--------\n+45 to Strength\n+40 to Dexterity\n+60 to maximum Life\nWhen you Kill a Rare monster, you gain its Modifiers for 60 seconds",
      "Item Class: Viscera\nGreater Severed Rhoa Head\n--------\nHead\n--------\nItem Level: 1\n--------\nEvery second, inflict Withered on Enemies within 6 metres for 5 seconds (implicit)\n--------\nTake this to the Wickerman in a town or hideout to attach it."
    ]
  };
  var POB = POE2 ? 'POB（PoE2 版）' : 'POB';
  var TEXT = {
    zh: {
      inLabel: '遊戲複製的中文', outLabel: POB + ' 用的英文', copy: '複製英文', dir: '中→英',
      steps: ['遊戲內滑鼠指著裝備按 <kbd>Ctrl</kbd>+<kbd>C</kbd>（或 <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd>）', '貼到左邊，右邊自動翻成英文', '按「複製英文」，到 ' + POB + ' 的 Items → Create custom → 貼上']
    },
    en: {
      inLabel: '英文裝備文字', outLabel: '中文', copy: '複製中文', dir: '英→中',
      steps: ['從 ' + POB + '、國際服或交易網站複製英文裝備文字', '貼到左邊，右邊自動翻成中文', '按「複製中文」拿去用']
    }
  };
  var RLABEL = { Unique: '傳奇', Rare: '稀有', Magic: '魔法', Normal: '普通', Gem: '寶石', Currency: '通貨', Viscera: '臟器' };
  var HIST_KEY = POE2 ? 'poe-pob-history-poe2' : 'poe-pob-history', HIST_MAX = 10;
  var $ = function (id) { return document.getElementById(id); };
  var src = $('src'), out = $('out'), conv = null, isSample = true, mode = 'zh';
  var sampleIdx = { zh: 0, en: 0 }, lastReport = null, saveTimer = null, curHistId = null;

  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  ['optKeepName', 'optKeepUnknown'].forEach(function (id) {
    $(id).checked = load(id) === '1';
    $(id).addEventListener('change', function () { store(id, this.checked ? '1' : '0'); run(); });
  });

  function setMode(m) {
    mode = m;
    $('modeZh').setAttribute('aria-pressed', String(m === 'zh'));
    $('modeEn').setAttribute('aria-pressed', String(m === 'en'));
    var t = TEXT[m];
    $('inLabel').textContent = t.inLabel;
    $('outLabel').textContent = t.outLabel;
    $('btnCopy').textContent = t.copy;
    $('steps').innerHTML = t.steps.map(function (s, i) { return '<li data-n="' + (i + 1) + '">' + s + '</li>'; }).join('');
    $('keepNameWrap').hidden = m !== 'zh';
  }

  function run() {
    $('sampleTag').hidden = !isSample;
    if (!conv) return;
    var text = src.value;
    if (!text.trim()) { out.textContent = ''; $('summary').innerHTML = ''; $('missed').hidden = true; lastReport = null; return; }
    var opts = { keepName: $('optKeepName').checked, keepUnknown: $('optKeepUnknown').checked };
    var r = mode === 'zh' ? conv.convert(text, opts) : conv.convertEnToZh(text, opts);
    out.textContent = r.text;
    lastReport = r.report;
    var rep = r.report, chips = [];
    if (rep.rarity) chips.push('<span class="chip r-' + esc(rep.rarity) + '">' + esc(RLABEL[rep.rarity] || rep.rarity) + '</span>');
    if (rep.base) chips.push('<span class="chip">' + esc((rep.rarity === 'Unique' && rep.name ? rep.name + ' · ' : '') + rep.base) + '</span>');
    chips.push('<span class="chip good">已翻譯 ' + rep.ok + ' 行</span>');
    if (rep.missed.length) chips.push('<span class="chip bad">未翻譯 ' + rep.missed.length + ' 行</span>');
    $('summary').innerHTML = chips.join('');
    $('missed').hidden = !rep.missed.length;
    $('missedList').innerHTML = rep.missed.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('');
  }

  // ---- 紀錄（存在瀏覽器 localStorage，最多 10 筆）----
  function readHist() {
    try { var a = JSON.parse(load(HIST_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function writeHist(a) { store(HIST_KEY, JSON.stringify(a)); }
  function labelFor(rep, input) {
    var first = input.trim().split('\n')[0];
    if (!rep) return first;
    var name = rep.rarity === 'Unique' && rep.name ? rep.name : (rep.base || '');
    return (RLABEL[rep.rarity] ? RLABEL[rep.rarity] + ' · ' : '') + (name || first);
  }
  function saveCurrent() {
    if (isSample || !conv || !src.value.trim() || !out.textContent) return;
    var input = src.value;
    var a = readHist().filter(function (h) { return h.input !== input; });
    var item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), mode: mode, input: input, label: labelFor(lastReport, input) };
    a.unshift(item);
    writeHist(a.slice(0, HIST_MAX));
    curHistId = item.id;
    renderHist();
  }
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveCurrent, 1200); }
  function fmtTime(t) {
    var d = new Date(t), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function renderHist() {
    var a = readHist();
    $('histEmpty').hidden = a.length > 0;
    $('btnClearHist').hidden = !a.length;
    $('histList').innerHTML = a.map(function (h) {
      return '<li class="' + (h.id === curHistId ? 'cur' : '') + '">' +
        '<span class="t">' + fmtTime(h.t) + '</span>' +
        '<span class="d">' + TEXT[h.mode === 'en' ? 'en' : 'zh'].dir + '</span>' +
        '<span class="n" title="' + esc(h.label) + '">' + esc(h.label) + '</span>' +
        '<span class="acts"><button type="button" data-act="load" data-id="' + esc(h.id) + '">載入</button>' +
        '<button type="button" class="danger" data-act="del" data-id="' + esc(h.id) + '">刪除</button></span></li>';
    }).join('');
  }
  $('histList').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var id = b.getAttribute('data-id'), a = readHist();
    if (b.getAttribute('data-act') === 'del') {
      writeHist(a.filter(function (h) { return h.id !== id; }));
      if (curHistId === id) curHistId = null;
      renderHist();
    } else {
      var h = a.filter(function (x) { return x.id === id; })[0];
      if (!h) return;
      clearTimeout(saveTimer);
      setMode(h.mode === 'en' ? 'en' : 'zh');
      src.value = h.input; isSample = false; curHistId = h.id;
      run(); renderHist(); src.focus();
    }
  });
  var armTimer = null;
  $('btnClearHist').addEventListener('click', function () {
    var b = this;
    if (!b.classList.contains('armed')) {
      b.classList.add('armed'); b.textContent = '再按一次確認清除';
      armTimer = setTimeout(function () { b.classList.remove('armed'); b.textContent = '全部清除'; }, 3000);
      return;
    }
    clearTimeout(armTimer); b.classList.remove('armed'); b.textContent = '全部清除';
    writeHist([]); curHistId = null; renderHist();
  });

  // ---- 輸入與按鈕 ----
  src.addEventListener('input', function () {
    isSample = false; curHistId = null;
    if (src.value.trim()) { var d = PoeConverter.detect(src.value); if (d !== mode) setMode(d); }
    run(); scheduleSave();
  });
  $('modeZh').addEventListener('click', function () { if (mode === 'zh') return; setMode('zh'); if (isSample) src.value = SAMPLES.zh[sampleIdx.zh]; run(); });
  $('modeEn').addEventListener('click', function () { if (mode === 'en') return; setMode('en'); if (isSample) src.value = SAMPLES.en[sampleIdx.en]; run(); });
  $('btnClear').addEventListener('click', function () { src.value = ''; isSample = false; curHistId = null; run(); renderHist(); src.focus(); });
  $('btnSample').addEventListener('click', function () {
    var list = SAMPLES[mode];
    sampleIdx[mode] = (sampleIdx[mode] + 1) % list.length;
    src.value = list[sampleIdx[mode]]; isSample = true; curHistId = null; clearTimeout(saveTimer);
    run(); renderHist();
  });
  $('btnCopy').addEventListener('click', function () {
    var t = out.textContent;
    if (!t) return;
    clearTimeout(saveTimer); saveCurrent();
    function ok() { $('toast').textContent = '已複製'; setTimeout(function () { $('toast').textContent = ''; }, 1800); }
    function fallback() {
      var range = document.createRange(); range.selectNodeContents(out);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      $('toast').textContent = '已選取，請按 Ctrl+C';
    }
    try { navigator.clipboard.writeText(t).then(ok, fallback); } catch (e) { fallback(); }
  });

  setMode('zh');
  src.value = SAMPLES.zh[0];
  run();
  renderHist();

  $('gameTitle').textContent = POE2 ? 'POE2' : 'POE';
  $('gameSub').textContent = POE2 ? '台服 POE2 中文 ⇄ Path of Building (PoE2) 英文' : '台服中文 ⇄ Path of Building 英文';
  document.title = (POE2 ? 'POE2' : 'POE') + ' 裝備轉 POB';
  $('noteData').hidden = POE2; $('noteDataPoe2').hidden = !POE2;
  fetch(POE2 ? 'data-poe2.json' : 'data.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    conv = new PoeConverter(d, { game: GAME });
    $('status').innerHTML = (POE2 ? 'POE2 ' : '') + '對照資料：<b>' + Object.keys(d.stats).length.toLocaleString() + '</b> 條詞綴 · <b>' +
      Object.keys(d.bases).length.toLocaleString() + '</b> 種基底 · <b>' + Object.keys(d.uniques).length.toLocaleString() + '</b> 件傳奇';
    run();
  }).catch(function () {
    $('status').textContent = '對照資料載入失敗，請重新整理頁面。';
  });
})();
