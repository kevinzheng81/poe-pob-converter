// POE1／POE2 台服裝備文字 ⇄ Path of Building 英文文字（中→英、英→中）
// POE2 對應 Path of Building Community (PoE2)，用 new Converter(data, { game: 'poe2' })
(function (root) {
  'use strict';
  var NUM = /(?<![\d.#])[+-]?(?:#|\d+(?:\.\d+)?)/g;
  var NUMV = /(?<![\d.])([+-]?)(\d+(?:\.\d+)?)/g;

  function key(s) {
    return s.replace(NUM, '#').replace(/[ \t　]+/g, '');
  }

  var RARITY = { '普通': 'Normal', '中': 'Normal', '魔法': 'Magic', '稀有': 'Rare', '傳奇': 'Unique', '寶石': 'Gem', '通貨': 'Currency', '命運卡': 'Divination Card', '任務': 'Quest' };

  // 「標籤: 值」類型的屬性行
  var PROPS = [
    ['品質', 'Quality'], ['插槽', 'Sockets'], ['物品等級', 'Item Level'], ['等級', 'Level'],
    ['護甲', 'Armour'], ['閃避值', 'Evasion Rating'], ['能量護盾', 'Energy Shield'], ['保護', 'Ward'],
    ['格擋率', 'Chance to Block'], ['物理傷害', 'Physical Damage'], ['元素傷害', 'Elemental Damage'],
    ['混沌傷害', 'Chaos Damage'], ['暴擊率', 'Critical Strike Chance'], ['每秒攻擊次數', 'Attacks per Second'],
    ['武器範圍', 'Weapon Range'], ['力量', 'Str'], ['敏捷', 'Dex'], ['智慧', 'Int'],
    ['堆疊數量', 'Stack Size'], ['範圍', 'Radius'], ['限制', 'Limited to'],
    ['經驗值', 'Experience'], ['持續', 'Lasts'], ['消耗', 'Consumes'], ['目前有', 'Currently has'],
    ['魔力消耗', 'Cost'], ['施放時間', 'Cast Time'], ['冷卻時間', 'Cooldown Time']
  ];
  // POE2 新增或改名的屬性（取自 Exiled Exchange 2 的台服／國際服 client strings）
  var PROPS_POE2 = [
    ['護甲值', 'Armour'], ['格擋機率', 'Block chance'], ['暴擊率', 'Critical Hit Chance'], ['精魂', 'Spirit'],
    ['護符欄位', 'Charm Slots'], ['重新裝填時間', 'Reload Time'], ['閃電傷害', 'Lightning Damage'],
    ['冰冷傷害', 'Cold Damage'], ['火焰傷害', 'Fire Damage'], ['賦予技能', 'Grants Skill'],
    ['換界石階級', 'Waystone Tier'], ['區域等級', 'Area Level'], ['可用的復活數', 'Revives Available'],
    ['怪群大小', 'Pack Size'], ['魔法怪物', 'Magic Monsters'], ['稀有怪物', 'Rare Monsters'],
    ['換界石掉落機率', 'Waystone Drop Chance'], ['物品稀有度', 'Item Rarity'], ['怪物稀有度', 'Monster Rarity'],
    ['怪物效能', 'Monster Effectiveness'], ['試煉數量', 'Number of Trials'], ['魔力消耗', 'Cost'], ['精魂保留', 'Reservation']
  ];
  var LINES_POE2 = { '褻瀆前綴': 'Desecrated Prefix', '褻瀆後綴': 'Desecrated Suffix', '聖化的': 'Sanctified', '雙重 Corrupted': 'Twice Corrupted' };
  function propMap(game) {
    var m = {};
    PROPS.forEach(function (p) { m[p[0]] = p[1]; });
    if (game === 'poe2') PROPS_POE2.forEach(function (p) { m[p[0]] = p[1]; });
    return m;
  }
  var PROPMAP = propMap('poe1');

  // 整行對照
  var LINES = {
    '已汙染': 'Corrupted', '二次汙染': 'Twice Corrupted', '已複製': 'Mirrored', '未鑑定': 'Unidentified', '分化': 'Split',
    '塑者之物': 'Shaper Item', '尊師之物': 'Elder Item', '聖戰軍王物品': 'Crusader Item', '狩獵者物品': 'Hunter Item',
    '救贖者物品': 'Redeemer Item', '總督軍物品': 'Warlord Item', '追憶之物': 'Synthesised Item',
    '吞噬天地物品': 'Eater of Worlds Item', '卓烙總督物品': 'Searing Exarch Item', '灼烙總督物品': 'Searing Exarch Item',
    '破裂之物': 'Fractured Item', '已破裂物品': 'Fractured Item', '破裂物品': 'Fractured Item',
    '需求:': 'Requirements:', '需求：': 'Requirements:', '隱匿前綴': 'Veiled Prefix', '隱匿後綴': 'Veiled Suffix',
    '貼模傳奇': 'Foil Unique', '不可調整的': 'Unmodifiable'
  };

  // 3.30 臟器（Wickerman）
  var VISCERA_LINES = { '頭': 'Head', '軀幹': 'Torso', '上肢': 'Upper Limb', '下肢': 'Lower Limb',
    '將此物帶給城鎮或藏身處中的柳條人以將其附上。': 'Take this to the Wickerman in a town or hideout to attach it.' };
  var VISCERA_PREFIX = [[/^(低階|次級|較小的?|小型)\s*/, 'Lesser '], [/^(高階|強大的?|大型|卓越)\s*/, 'Greater ']];

  var TAGS = /\s*\((implicit|crafted|enchant|fractured|scourge|crucible|desecrated|veiled|rune)\)\s*$/;

  function Converter(data, cfg) {
    this.game = (cfg && cfg.game) || data.game || 'poe1';
    var poe2 = this.game === 'poe2';
    this.propMap = poe2 ? propMap('poe2') : PROPMAP;
    this.lines = poe2 ? Object.assign({}, LINES, LINES_POE2) : LINES;
    this.propMapZh = {};
    var pz = this.propMapZh;
    PROPS.concat(poe2 ? PROPS_POE2 : []).forEach(function (p) { if (!(p[1] in pz)) pz[p[1]] = p[0]; });
    if (poe2) PROPS_POE2.forEach(function (p) { pz[p[1]] = p[0]; });   // POE2 用新說法（護甲值、格擋機率…）
    this.linesZh = poe2 ? Object.assign({}, LINES_ZH, invert(LINES_POE2)) : LINES_ZH;
    this.stats = data.stats;
    this.bases = data.bases;
    this.uniques = data.uniques;
    this.gems = data.gems;
    this.viscera = data.viscera || {};
    this.visceraNames = Object.keys(this.viscera).sort(function (a, b) { return b.length - a.length; });
    // 基底名稱依長度排序，供魔法物品名稱中尋找
    this.baseNames = Object.keys(this.bases).sort(function (a, b) { return b.length - a.length; });
    // 英→中 反向表
    this.statsEn = data.statsEn || {};
    var inv = function (o, f) { var r = {}; Object.keys(o).forEach(function (k) { var v = f ? f(o[k]) : o[k]; if (!(v in r)) r[v] = k; }); return r; };
    this.basesEn = inv(this.bases);
    this.uniquesEn = inv(this.uniques, function (v) { return v[0]; });
    this.gemsEn = inv(this.gems);
    this.visceraEn = inv(this.viscera);
    this.baseNamesEn = Object.keys(this.basesEn).sort(function (a, b) { return b.length - a.length; });
    this.visceraNamesEn = Object.keys(this.visceraEn).sort(function (a, b) { return b.length - a.length; });
  }

  Converter.prototype.translateStat = function (line, table) {
    table = table || this.stats;
    var raw = line;
    // 進階複製（Ctrl+Alt+C）的數值範圍：+45(40-49) → +45
    var clean = raw.replace(/\(\.\.\.\)|（\.\.\.）/g, '').replace(/\((?:[+-]?\d+(?:\.\d+)?)[-–](?:[+-]?\d+(?:\.\d+)?)\)/g, '')
      .replace(/\s*—\s*無法使用的值\s*$/, '').trim();
    var hit = table[key(clean)];
    if (!hit) return null;
    var vals = [];
    var m; NUMV.lastIndex = 0;
    while ((m = NUMV.exec(clean))) vals.push({ sign: m[1], v: m[2] });
    var mask = hit[1];
    var use = vals.filter(function (_, i) { return !mask || mask[i] === '1'; });
    var i = 0;
    var out = hit[0].replace(/([+-]?)#/g, function (all, tsign) {
      var x = use[i++];
      if (!x) return all;
      var sign = x.sign || (tsign === '-' ? '-' : '');
      if (tsign === '+' && !x.sign) sign = '+';
      return sign + x.v;
    });
    return out;
  };

  Converter.prototype.findViscera = function (name) {
    var n = name.replace(/\s+/g, '');
    for (var i = 0; i < this.visceraNames.length; i++) {
      var b = this.visceraNames[i];
      if (n.indexOf(b.replace(/\s+/g, '')) !== -1) {
        var pre = '';
        var rest = name.trim();
        VISCERA_PREFIX.forEach(function (p) { if (p[0].test(rest)) pre = p[1]; });
        return pre + this.viscera[b];
      }
    }
    return null;
  };

  Converter.prototype.findBase = function (name) {
    var n = name.replace(/^精良的\s*/, '').replace(/^(異常的|相異的|幻影的)\s*/, '').trim();
    if (this.bases[n]) return this.bases[n];
    var compact = n.replace(/\s+/g, '');
    for (var i = 0; i < this.baseNames.length; i++) {
      var b = this.baseNames[i];
      if (b.length < 2) continue;
      if (compact.indexOf(b.replace(/\s+/g, '')) !== -1) return this.bases[b];
    }
    return null;
  };

  Converter.prototype.convert = function (text, opts) {
    opts = opts || {};
    var self = this;
    var lines = text.replace(/\r/g, '').split('\n');
    var sections = [[]];
    lines.forEach(function (l) {
      if (/^-{4,}\s*$/.test(l)) sections.push([]);
      else sections[sections.length - 1].push(l.replace(/\s+$/, ''));
    });
    sections = sections.map(function (s) { return s.filter(function (l) { return l.trim() !== ''; }); })
      .filter(function (s) { return s.length; });

    var out = [];
    var report = { ok: 0, missed: [], name: '', base: '', rarity: '' };
    if (!sections.length) return { text: '', report: report };

    // ---- 標頭區 ----
    var head = sections[0];
    var rarity = '';
    var hi = 0;
    var isViscera = /^物品種類[:：]\s*臟器/.test(head[0]) ||
      lines.some(function (l) { return l.trim() === '將此物帶給城鎮或藏身處中的柳條人以將其附上。'; });
    if (/^物品種類[:：]/.test(head[0])) hi++;
    var rm = head[hi] && head[hi].match(/^稀有度[:：]\s*(.+)$/);
    if (rm) { rarity = RARITY[rm[1].trim()] || rm[1].trim(); hi++; }
    report.rarity = rarity;
    var names = head.slice(hi);
    if (!isViscera && !rarity && names[0] && this.findViscera(names[0])) isViscera = true;
    report.viscera = isViscera;
    if (isViscera) {
      var vEn = this.findViscera(names[0] || '');
      if (!vEn) report.missed.push(names[0] || '');
      out.push('Item Class: Viscera');
      out.push(vEn || names[0] || '');
      report.rarity = 'Viscera'; report.base = vEn || names[0] || '';
      names = [];
    } else
    out.push('Rarity: ' + (rarity || 'Rare'));

    var nameLine = names[0] || '', baseLine = names[1] || '';
    if (isViscera) {
      // 已處理
    } else if (rarity === 'Unique') {
      var u = this.uniques[nameLine.replace(/^(穢生|殘存)\s*/, '').trim()];
      var bEn = (baseLine && this.findBase(baseLine)) || (u && u[1]) || '';
      var nEn = u ? u[0] : (opts.keepName ? nameLine : 'Unknown Unique');
      if (!u) report.missed.push(nameLine);
      out.push(nEn); if (bEn) out.push(bEn);
      report.name = nEn; report.base = bEn;
    } else if (rarity === 'Rare') {
      if (names.length >= 2) {
        var b = this.findBase(baseLine);
        if (!b) report.missed.push(baseLine);
        out.push(opts.keepName ? nameLine : 'Imported Item');
        out.push(b || baseLine);
        report.name = opts.keepName ? nameLine : 'Imported Item'; report.base = b || baseLine;
      } else {
        var b1 = this.findBase(nameLine);
        if (!b1) report.missed.push(nameLine);
        out.push(b1 || nameLine); report.base = b1 || nameLine;
      }
    } else if (rarity === 'Gem') {
      var g = this.gems[nameLine.trim()];
      if (!g) report.missed.push(nameLine);
      out.push(g || nameLine); report.base = g || nameLine;
    } else {
      var b2 = this.findBase(nameLine);
      if (!b2) report.missed.push(nameLine);
      out.push(b2 || nameLine); report.base = b2 || nameLine;
    }

    // ---- 其餘區塊 ----
    for (var s = 1; s < sections.length; s++) {
      var sec = sections[s];
      var outSec = [];
      var pendingTag = '';
      for (var j = 0; j < sec.length; j++) {
        var line = sec[j].trim();

        // 進階複製的詞綴說明行 { 前綴 "名稱" (階層：1) }
        if (/^\{.*\}$/.test(line)) {
          pendingTag = /大師工藝|工藝/.test(line) ? 'crafted' : (/破裂/.test(line) ? 'fractured' : (/固定詞綴/.test(line) ? 'implicit' : ''));
          continue;
        }
        if (isViscera && VISCERA_LINES[line]) { outSec.push(VISCERA_LINES[line]); report.ok++; continue; }
        if (self.lines[line]) { outSec.push(self.lines[line]); report.ok++; continue; }

        // 多行詞綴：先試合併 3 行、2 行
        var done = false;
        for (var span = 3; span >= 2 && !done; span--) {
          if (j + span > sec.length) continue;
          var chunk = sec.slice(j, j + span).map(function (x) { return x.trim(); });
          var tagM = chunk[span - 1].match(TAGS);
          var joined = chunk.map(function (x) { return x.replace(TAGS, ''); }).join('\n');
          var tr = self.translateStat(joined);
          if (tr) {
            var tg = tagM ? ' (' + tagM[1] + ')' : (pendingTag ? ' (' + pendingTag + ')' : '');
            tr.split('\n').forEach(function (x) { outSec.push(x + tg); });
            report.ok += span; j += span - 1; done = true;
          }
        }
        if (done) continue;

        // 單行詞綴
        var tagM1 = line.match(TAGS);
        var body = line.replace(TAGS, '');
        var t1 = self.translateStat(body);
        if (t1) {
          var tg1 = tagM1 ? ' (' + tagM1[1] + ')' : (pendingTag ? ' (' + pendingTag + ')' : '');
          outSec.push(t1 + tg1); report.ok++; continue;
        }

        // 屬性行 標籤: 值
        var pm = line.match(/^([^:：]+)[:：]\s*(.*)$/);
        if (pm && self.propMap[pm[1].trim()]) {
          var val = pm[2].replace(/\(增幅\)|（增幅）/g, '(augmented)').replace(/\(未符合\)|（未符合）/g, '(unmet)');
          outSec.push(self.propMap[pm[1].trim()] + ': ' + val); report.ok++; continue;
        }
        // 新版需求行：需求 等級 60, 100 敏捷
        var rq = line.match(/^需求\s*[:：]?\s*(.+)$/);
        if (rq) {
          var parts = rq[1].split(/[,，]\s*/).map(function (p) {
            var lv = p.match(/^等級\s*[:：]?\s*(\d+)/);
            if (lv) return 'Level ' + lv[1];
            var at = p.match(/^(\d+)\s*(力量|敏捷|智慧)/) || p.match(/^(力量|敏捷|智慧)\s*(\d+)/);
            if (at) { var n = /\d/.test(at[1]) ? at[1] : at[2]; var a = /\d/.test(at[1]) ? at[2] : at[1]; return n + ' ' + PROPMAP[a]; }
            return p;
          });
          outSec.push((self.game === 'poe2' ? 'Requires: ' : 'Requires ') + parts.join(', ')); report.ok++; continue;
        }

        report.missed.push(line);
        if (opts.keepUnknown) outSec.push(line);
      }
      if (outSec.length) { out.push('--------'); out = out.concat(outSec); }
    }
    return { text: out.join('\n'), report: report };
  };

  // ===================== 英文 → 中文 =====================
  function invert(o) { var r = {}; Object.keys(o).forEach(function (k) { if (!(o[k] in r)) r[o[k]] = k; }); return r; }
  var RARITY_ZH = invert(RARITY);
  var LINES_ZH = invert(LINES);
  LINES_ZH['Requirements:'] = '需求:';
  var VISCERA_LINES_ZH = invert(VISCERA_LINES);
  var ATTR_ZH = { Str: '力量', Dex: '敏捷', Int: '智慧', Strength: '力量', Dexterity: '敏捷', Intelligence: '智慧' };

  Converter.prototype.findEnName = function (name, names, table) {
    var n = name.trim();
    if (table[n]) return table[n];
    for (var i = 0; i < names.length; i++) {
      if (names[i].length >= 4 && n.indexOf(names[i]) !== -1) return table[names[i]];
    }
    return null;
  };

  Converter.prototype.convertEnToZh = function (text, opts) {
    opts = opts || {};
    var self = this;
    var sections = [[]];
    text.replace(/\r/g, '').split('\n').forEach(function (l) {
      if (/^-{4,}\s*$/.test(l)) sections.push([]);
      else sections[sections.length - 1].push(l.replace(/\s+$/, ''));
    });
    sections = sections.map(function (s) { return s.filter(function (l) { return l.trim() !== ''; }); })
      .filter(function (s) { return s.length; });
    var out = [];
    var report = { ok: 0, missed: [], name: '', base: '', rarity: '' };
    if (!sections.length) return { text: '', report: report };

    var head = sections[0], hi = 0, itemClass = '', rarity = '';
    var cm = head[0] && head[0].match(/^Item Class:\s*(.+)$/);
    if (cm) { itemClass = cm[1].trim(); hi++; }
    var rm = head[hi] && head[hi].match(/^Rarity:\s*(.+)$/);
    if (rm) { rarity = rm[1].trim(); rarity = rarity.charAt(0).toUpperCase() + rarity.slice(1).toLowerCase(); hi++; }
    var names = head.slice(hi);
    var isViscera = itemClass === 'Viscera';
    report.rarity = isViscera ? 'Viscera' : rarity;
    var nameLine = names[0] || '', baseLine = names[1] || '';

    if (isViscera) {
      out.push('物品種類: 臟器');
      var v = this.findEnName(nameLine, this.visceraNamesEn, this.visceraEn);
      var pre = /^Lesser /.test(nameLine) ? '低階 ' : (/^Greater /.test(nameLine) ? '高階 ' : '');
      if (!v) report.missed.push(nameLine);
      out.push(v ? pre + v : nameLine); report.base = v || nameLine;
    } else {
      out.push('稀有度: ' + (RARITY_ZH[rarity] || rarity || '稀有'));
      if (rarity === 'Unique' || rarity === 'Relic') {
        var u = this.uniquesEn[nameLine.trim()];
        var b = baseLine ? this.findEnName(baseLine, this.baseNamesEn, this.basesEn) : null;
        if (!u) report.missed.push(nameLine);
        out.push(u || nameLine); if (baseLine) out.push(b || baseLine);
        report.name = u || nameLine; report.base = b || baseLine;
      } else if (rarity === 'Rare' && names.length >= 2) {
        var b2 = this.findEnName(baseLine, this.baseNamesEn, this.basesEn);
        if (!b2) report.missed.push(baseLine);
        out.push(nameLine); out.push(b2 || baseLine);
        report.name = nameLine; report.base = b2 || baseLine;
      } else if (rarity === 'Gem') {
        var g = this.gemsEn[nameLine.trim()];
        if (!g) report.missed.push(nameLine);
        out.push(g || nameLine); report.base = g || nameLine;
      } else {
        var b3 = this.findEnName(nameLine.replace(/^Superior /, ''), this.baseNamesEn, this.basesEn);
        if (!b3) report.missed.push(nameLine);
        out.push(b3 || nameLine); report.base = b3 || nameLine;
      }
    }

    for (var s = 1; s < sections.length; s++) {
      var sec = sections[s], outSec = [], pendingTag = '';
      for (var j = 0; j < sec.length; j++) {
        var line = sec[j].trim();
        if (/^\{.*\}$/.test(line)) {
          pendingTag = /Master Crafted/.test(line) ? 'crafted' : (/Fractured/.test(line) ? 'fractured' : (/Implicit/.test(line) ? 'implicit' : ''));
          continue;
        }
        if (isViscera && VISCERA_LINES_ZH[line]) { outSec.push(VISCERA_LINES_ZH[line]); report.ok++; continue; }
        if (self.linesZh[line]) { outSec.push(self.linesZh[line]); report.ok++; continue; }

        var done = false;
        for (var span = 3; span >= 2 && !done; span--) {
          if (j + span > sec.length) continue;
          var chunk = sec.slice(j, j + span).map(function (x) { return x.trim(); });
          var tagM = chunk[span - 1].match(TAGS);
          var tr = self.translateStat(chunk.map(function (x) { return x.replace(TAGS, ''); }).join('\n'), self.statsEn);
          if (tr) {
            var tg = tagM ? ' (' + tagM[1] + ')' : (pendingTag ? ' (' + pendingTag + ')' : '');
            tr.split('\n').forEach(function (x) { outSec.push(x + tg); });
            report.ok += span; j += span - 1; done = true;
          }
        }
        if (done) continue;

        var tagM1 = line.match(TAGS);
        var t1 = self.translateStat(line.replace(TAGS, ''), self.statsEn);
        if (t1) {
          outSec.push(t1 + (tagM1 ? ' (' + tagM1[1] + ')' : (pendingTag ? ' (' + pendingTag + ')' : ''))); report.ok++; continue;
        }

        var pm = line.match(/^([^:]+):\s*(.*)$/);
        if (pm && self.propMapZh[pm[1].trim()]) { outSec.push(self.propMapZh[pm[1].trim()] + ': ' + pm[2]); report.ok++; continue; }
        if (pm && pm[1].trim() === 'Item Class') continue;

        var rq = line.match(/^Requires:?\s+(.+)$/);
        if (rq) {
          var parts = rq[1].split(/,\s*/).map(function (p) {
            var lv = p.match(/^Level\s+(\d+)/);
            if (lv) return '等級 ' + lv[1];
            var at = p.match(/^(\d+)\s+(\w+)/);
            if (at && ATTR_ZH[at[2]]) return at[1] + ' ' + ATTR_ZH[at[2]];
            return p;
          });
          outSec.push('需求: ' + parts.join(', ')); report.ok++; continue;
        }

        report.missed.push(line);
        if (opts.keepUnknown) outSec.push(line);
      }
      if (outSec.length) { out.push('--------'); out = out.concat(outSec); }
    }
    return { text: out.join('\n'), report: report };
  };

  // 判斷貼上的文字是英文還是中文
  Converter.detect = function (text) {
    if (/^(Item Class|Rarity):/m.test(text)) return 'en';
    if (/^(物品種類|稀有度)[:：]/m.test(text)) return 'zh';
    return /[一-鿿]/.test(text) ? 'zh' : 'en';
  };

  root.PoeConverter = Converter;
  if (typeof module !== 'undefined') module.exports = Converter;
})(typeof window !== 'undefined' ? window : globalThis);
