/*
 * POE 台服倉庫估價（書籤小工具）
 *
 * 這支腳本由書籤載入，依所在網站做不同的事：
 *
 * - 在 pathofexile.tw：用你自己的登入狀態讀倉庫（/character-window/get-stash-items，
 *   官網倉庫頁使用的舊式介面），依價格表算出總值。不讀取也不傳送 POESESSID。
 * - 在 poepricer.com：讀一次它頁面上公開顯示的通貨與傳奇價格，交給 pathofexile.tw
 *   的分頁存起來（6 小時內不必重抓）。
 *
 * 所有資料只存在你自己的瀏覽器（localStorage）。請求會依照伺服器回傳的
 * X-Rate-Limit 標頭自動放慢。
 */
(() => {
  'use strict';
  const VERSION = '0.2.0';
  const TW = 'https://pathofexile.tw';
  const PRICER_ORIGINS = ['https://www.poepricer.com', 'https://poepricer.com'];
  const PRICE_STALE = 6 * 3600 * 1000;
  const LS = 'poeStashTool:';
  const HASH_KEY = 'poeStashPrices=';
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const host = location.hostname;
  if (/(^|\.)poepricer\.com$/.test(host)) { runOnPricer(); return; }
  if (!/(^|\.)pathofexile\.tw$/.test(host)) {
    alert('請在 https://pathofexile.tw（登入後）或 https://www.poepricer.com 上點這個書籤。');
    return;
  }
  if (window.__poeStashTool) { window.__poeStashTool.show(); window.__poeStashTool.checkHash(); return; }

  // ---------- localStorage（失敗時靜默） ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); return true; } catch { return false; } },
  };

  // ---------- 限速 ----------
  const policies = {};   // key -> { rules: [[max, periodSec]], hist: [ms] }
  let onWait = () => {};

  function parseRules(h) {
    const names = (h.get('x-rate-limit-rules') || '').split(',').map(s => s.trim()).filter(Boolean);
    const rules = [], states = [];
    for (const n of names) {
      const r = h.get('x-rate-limit-' + n.toLowerCase());
      const s = h.get('x-rate-limit-' + n.toLowerCase() + '-state');
      if (!r) continue;
      const ss = (s || '').split(',').map(x => x.split(':').map(Number));
      r.split(',').map(x => x.split(':').map(Number)).forEach((x, i) => {
        rules.push([x[0], x[1]]); states.push(ss[i] ? ss[i][0] : 0);
      });
    }
    return { rules, states };
  }

  async function waitFor(key) {
    const p = policies[key];
    if (!p || !p.rules.length) return;
    for (;;) {
      const now = Date.now();
      let wait = 0;
      for (const [max, period] of p.rules) {
        const allow = max > 3 ? max - 1 : max;   // 留一次餘裕
        const win = p.hist.filter(t => now - t < period * 1000);
        if (win.length >= allow) wait = Math.max(wait, win[win.length - allow] + period * 1000 - now + 500);
      }
      if (wait <= 0) return;
      onWait(wait);
      await sleep(Math.min(wait, 1000));
    }
  }

  async function rlFetch(key, url, opts = {}) {
    for (let attempt = 0; attempt < 4; attempt++) {
      await waitFor(key);
      const p = policies[key] || (policies[key] = { rules: [], hist: [] });
      p.hist.push(Date.now());
      if (p.hist.length > 200) p.hist.splice(0, p.hist.length - 200);
      const res = await fetch(url, Object.assign({ credentials: 'include' }, opts));
      const { rules, states } = parseRules(res.headers);
      if (rules.length) {
        p.rules = rules;
        const now = Date.now();   // 伺服器記錄的次數比我們多時補上
        rules.forEach(([, period], i) => {
          const mine = p.hist.filter(t => now - t < period * 1000).length;
          for (let k = mine; k < states[i]; k++) p.hist.push(now);
        });
        p.hist.sort((a, b) => a - b);
      }
      if (res.status === 429) {
        const ra = Number(res.headers.get('retry-after')) || 60;
        onWait(ra * 1000);
        await sleep(ra * 1000 + 500);
        continue;
      }
      return res;
    }
    throw new Error('請求一直被限速，請稍後再試');
  }

  async function getJSON(key, url, opts) {
    const res = await rlFetch(key, url, opts);
    let j = null;
    try { j = await res.json(); } catch { /* not json */ }
    if (!res.ok || (j && j.error)) {
      const err = new Error(j && j.error ? j.error.message : ('HTTP ' + res.status));
      err.status = res.status; throw err;
    }
    return j;
  }

  // ---------- 官網資料 ----------
  async function detectAccountName() {
    try {
      const j = await getJSON('misc', '/character-window/get-account-name');
      if (j && j.accountName) return j.accountName;
    } catch { /* fall through */ }
    try {
      const html = await (await fetch('/my-account', { credentials: 'include' })).text();
      // 個人檔案網址是「名稱-1234」，倉庫 API 要的是「名稱#1234」
      const m = html.match(/\/account\/view-profile\/([^"'?<>\/#]+)/);
      if (m) return decodeURIComponent(m[1]).replace(/-(\d{4})$/, '#$1');
    } catch { /* ignore */ }
    return '';
  }

  async function getLeagues() {
    return (await getJSON('misc', '/api/trade/data/leagues')).result.map(l => l.id);
  }

  function stashUrl(account, league, tabIndex, tabs) {
    const q = new URLSearchParams({ accountName: account, realm: 'pc', league, tabs: tabs ? '1' : '0', tabIndex: String(tabIndex) });
    return '/character-window/get-stash-items?' + q;
  }

  async function getTabList(account, league) {
    const j = await getJSON('stash', stashUrl(account, league, 0, true));
    const out = [];
    const walk = tabs => {
      for (const t of tabs || []) {
        if (t.children && t.children.length) walk(t.children);
        else if (!t.hidden) out.push({ i: t.i, n: t.n, type: t.type });
      }
    };
    walk(j.tabs);
    return out;
  }

  async function getTabItems(account, league, i) {
    return (await getJSON('stash', stashUrl(account, league, i, false))).items || [];
  }

  // ---------- 價格表 ----------
  // { league, t, src, divine, prices: { 中文名稱: 混沌價 } }
  const table = league => store.get('table:' + league, null);
  const manual = league => store.get('manual:' + league, {});

  function importTable(data) {
    if (!data || !data.league || !data.prices) return false;
    const ok = store.set('table:' + data.league, data);
    if (ok) store.set('league', data.league);
    return ok;
  }

  function priceOf(league, name) {
    const m = manual(league);
    if (m[name] != null) return { chaos: m[name], manual: true };
    const t = table(league);
    if (t && t.prices[name] != null) return { chaos: t.prices[name] };
    return null;
  }

  // 傳奇用名稱（name），其餘用 typeLine
  function keyOf(it) {
    if (it.frameType === 3 && it.name) return it.name;
    return it.typeLine || it.baseType || '';
  }

  function aggregate(items) {
    const by = new Map();
    for (const it of items) {
      const name = keyOf(it);
      if (!name) continue;
      const cur = by.get(name) || { name, qty: 0, icon: it.icon || '', unique: it.frameType === 3 };
      cur.qty += it.stackSize || 1;
      by.set(name, cur);
    }
    return [...by.values()];
  }

  // ---------- 介面 ----------
  const hostEl = document.createElement('div');
  hostEl.id = 'poe-stash-tool';
  hostEl.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;';
  const root = hostEl.attachShadow({ mode: 'open' });
  root.innerHTML = `
<style>
:host { all: initial; }
.panel { pointer-events:auto; position:fixed; top:16px; right:16px; width:min(580px, calc(100vw - 32px)); max-height:calc(100vh - 32px);
  display:flex; flex-direction:column; background:#1e1c17; color:#ece7dc; border:1px solid #4a4336; border-radius:10px;
  font:14px/1.55 "Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif; box-shadow:0 10px 40px rgba(0,0,0,.5); }
header { display:flex; align-items:center; gap:8px; padding:10px 14px; border-bottom:1px solid #36322a; }
header b { font-size:15px; flex:1; }
header small { color:#a29b8c; font-weight:400; margin-left:6px; }
button { font:inherit; background:#2a2720; color:#ece7dc; border:1px solid #4a4336; border-radius:6px; padding:4px 10px; cursor:pointer; }
button:hover { border-color:#d9843f; }
button.primary { background:#d9843f; color:#1a1209; border-color:#d9843f; font-weight:600; }
button:disabled { opacity:.5; cursor:default; }
.body { overflow:auto; padding:12px 14px; display:grid; gap:12px; }
.row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
label { color:#a29b8c; font-size:13px; }
input, select { font:inherit; background:#15140f; color:#ece7dc; border:1px solid #4a4336; border-radius:6px; padding:3px 8px; }
input[type=text] { width:170px; }
.tabs { display:flex; flex-wrap:wrap; gap:4px 10px; max-height:150px; overflow:auto; border:1px solid #36322a; border-radius:6px; padding:6px 8px; }
.tabs label { color:#ece7dc; font-size:13px; display:flex; gap:4px; align-items:center; }
.status { color:#a29b8c; font-size:13px; min-height:1.4em; }
.err { color:#ef8a6f; }
.pt { font-size:13px; color:#a29b8c; }
.pt b { color:#ece7dc; font-weight:500; }
.pt .stale { color:#ef8a6f; }
.total { display:flex; gap:18px; align-items:baseline; flex-wrap:wrap; }
.total .big { font-size:24px; font-weight:700; color:#e2c84a; font-variant-numeric:tabular-nums; }
table { width:100%; border-collapse:collapse; font-variant-numeric:tabular-nums; }
th, td { padding:3px 6px; border-bottom:1px solid #2c2922; text-align:right; white-space:nowrap; }
th { color:#a29b8c; font-weight:500; font-size:12px; position:sticky; top:0; background:#1e1c17; }
td.name { text-align:left; white-space:normal; }
td.name span { display:inline-flex; gap:6px; align-items:center; }
td.name img { width:22px; height:22px; object-fit:contain; }
td.name .u { color:#d9843f; }
.muted { color:#857e70; }
td.price { cursor:pointer; text-decoration:underline dotted #857e70; }
td.price.m { color:#8aa6f0; }
.note { font-size:12px; color:#857e70; margin:6px 0 0; }
</style>
<div class="panel">
  <header><b>倉庫估價<small>台服 · v${VERSION}</small></b><button data-act="close">關閉</button></header>
  <div class="body">
    <div class="row">
      <label>帳號 <input type="text" data-k="account" placeholder="例如 name#1234"></label>
      <label>聯盟 <select data-k="league"></select></label>
      <button data-act="tabs">讀取分頁</button>
    </div>
    <div class="row pt"><span data-k="pt"></span><button data-act="pull">從 poepricer 更新價格</button></div>
    <div data-k="tabsBox" hidden>
      <div class="row" style="margin-bottom:6px"><label>選要估價的分頁</label>
        <button data-act="all">全選</button><button data-act="none">全不選</button></div>
      <div class="tabs" data-k="tabs"></div>
    </div>
    <div class="row">
      <button class="primary" data-act="run" disabled>開始估價</button>
      <label><input type="checkbox" data-k="showUnpriced"> 顯示沒價格的物品</label>
    </div>
    <div class="status" data-k="status"></div>
    <div data-k="result" hidden>
      <div class="total"><span>總值 <span class="big" data-k="tc">0</span> 混沌</span><span>≈ <b data-k="td">—</b> 神聖</span><span class="muted" data-k="tn"></span></div>
      <table><thead><tr><th style="text-align:left">物品</th><th>數量</th><th>單價(混)</th><th>小計(混)</th></tr></thead><tbody data-k="rows"></tbody></table>
      <p class="note">價格取自 poepricer 公開的台服參考價（通貨來自官方通貨交易所，傳奇來自公開交易倉庫），傳奇不分連線數、腐化等版本。點單價可以手動改（藍色是手動價），清空就恢復。</p>
    </div>
  </div>
</div>`;
  document.documentElement.appendChild(hostEl);
  const $ = k => root.querySelector(`[data-k="${k}"]`);
  const btn = a => root.querySelector(`[data-act="${a}"]`);
  const setStatus = (t, err) => { const s = $('status'); s.textContent = t; s.classList.toggle('err', !!err); };
  onWait = ms => { if (ms > 1500) setStatus(`官方限速中，等待 ${Math.ceil(ms / 1000)} 秒…`); };

  let lastItems = null;
  const fmt = v => v == null ? '—' : (v >= 100 ? Math.round(v).toLocaleString() : v >= 1 ? (+v.toFixed(1)).toString() : (+v.toFixed(3)).toString());

  function renderTableInfo() {
    const league = $('league').value;
    const t = table(league);
    const el = $('pt');
    if (!t) { el.innerHTML = '還沒有價格表：先按右邊按鈕，在打開的 poepricer 頁面上再點一次書籤。'; return; }
    const age = Date.now() - t.t;
    const n = Object.keys(t.prices).length;
    const h = age < 3600e3 ? `${Math.max(1, Math.round(age / 60e3))} 分鐘前` : `${Math.round(age / 3600e3)} 小時前`;
    el.innerHTML = `價格表：<b>${n.toLocaleString()}</b> 筆，${t.divine ? `神聖石 <b>${Math.round(t.divine)}</b> 混，` : ''}<span class="${age > PRICE_STALE ? 'stale' : ''}">${h}更新</span>`;
  }

  function render() {
    renderTableInfo();
    if (!lastItems) return;
    const league = $('league').value;
    const t = table(league);
    const divine = (priceOf(league, '神聖石') || {}).chaos || (t && t.divine);
    let total = 0, unpriced = 0;
    const rows = aggregate(lastItems).map(r => {
      const p = priceOf(league, r.name);
      const unit = p ? p.chaos : null;
      const sub = unit != null ? unit * r.qty : null;
      if (sub != null) total += sub; else unpriced++;
      return { r, unit, sub, p };
    }).sort((a, b) => (b.sub || 0) - (a.sub || 0) || b.r.qty - a.r.qty);
    $('tc').textContent = fmt(total);
    $('td').textContent = divine ? (total / divine).toFixed(2) : '—';
    $('tn').textContent = `${rows.length} 種物品，${unpriced} 種沒有價格`;
    const show = $('showUnpriced').checked;
    const tb = $('rows'); tb.textContent = '';
    for (const { r, unit, sub, p } of rows) {
      if (sub == null && !show) continue;
      const tr = document.createElement('tr');
      const tdN = document.createElement('td'); tdN.className = 'name';
      const sp = document.createElement('span');
      if (r.icon) { const im = document.createElement('img'); im.src = r.icon; im.alt = ''; im.loading = 'lazy'; sp.appendChild(im); }
      const nm = document.createElement('span'); nm.textContent = r.name; if (r.unique) nm.className = 'u';
      sp.appendChild(nm); tdN.appendChild(sp);
      const tdQ = document.createElement('td'); tdQ.textContent = r.qty.toLocaleString();
      const tdU = document.createElement('td'); tdU.textContent = fmt(unit);
      tdU.className = 'price' + (p && p.manual ? ' m' : '');
      tdU.title = p && p.manual ? '手動價（點擊修改）' : '點擊手動設定價格';
      tdU.onclick = () => {
        const v = prompt(`${r.name} 每個值多少混沌石？（留空恢復預設價格）`, unit != null ? String(+unit.toFixed(4)) : '');
        if (v === null) return;
        const m = manual(league);
        if (v.trim() === '') delete m[r.name];
        else if (isFinite(+v)) m[r.name] = +v;
        store.set('manual:' + league, m);
        render();
      };
      const tdS = document.createElement('td'); tdS.textContent = fmt(sub); if (sub == null) tdS.className = 'muted';
      tr.append(tdN, tdQ, tdU, tdS); tb.appendChild(tr);
    }
    $('result').hidden = false;
  }

  async function loadTabs() {
    const account = $('account').value.trim().replace(/-(\d{4})$/, '#$1');
    $('account').value = account;
    const league = $('league').value;
    if (!account) { setStatus('請先填帳號名稱（含 # 後面的數字）', true); return; }
    store.set('account', account); store.set('league', league);
    setStatus('讀取分頁清單…');
    try {
      const tabs = await getTabList(account, league);
      const box = $('tabs'); box.textContent = '';
      const saved = store.get('tabs:' + league, null);
      for (const t of tabs) {
        const l = document.createElement('label');
        const c = document.createElement('input'); c.type = 'checkbox'; c.value = t.i;
        c.checked = saved ? saved.includes(t.i) : /Currency|Fragment|Essence|Delve|Blight|Delirium|Ultimatum|Divination|Unique/i.test(t.type || '');
        l.append(c, document.createTextNode(t.n || ('#' + t.i)));
        box.appendChild(l);
      }
      $('tabsBox').hidden = false; btn('run').disabled = false;
      setStatus(`共 ${tabs.length} 個分頁。預設勾選通貨、碎片、精髓等分頁，可自行調整。`);
    } catch (e) {
      setStatus(e.status === 401 || e.status === 403 ? '讀不到倉庫：請確認已登入 pathofexile.tw，帳號名稱正確（含 #數字），聯盟選對。' : '讀取失敗：' + e.message, true);
    }
  }

  async function run() {
    const account = $('account').value.trim();
    const league = $('league').value;
    const sel = [...root.querySelectorAll('.tabs input:checked')].map(c => +c.value);
    if (!sel.length) { setStatus('至少勾一個分頁', true); return; }
    store.set('tabs:' + league, sel);
    btn('run').disabled = true;
    try {
      const items = [];
      for (let k = 0; k < sel.length; k++) {
        setStatus(`讀取分頁 ${k + 1}/${sel.length}…`);
        items.push(...await getTabItems(account, league, sel[k]));
      }
      lastItems = items;
      render();
      const t = table(league);
      setStatus(`完成（${new Date().toLocaleTimeString()}），共 ${items.length} 件物品。` +
        (!t ? ' 還沒有價格表，請先從 poepricer 更新價格。' : Date.now() - t.t > PRICE_STALE ? ' 價格表超過 6 小時，建議更新。' : ''));
    } catch (e) {
      setStatus('發生錯誤：' + e.message, true);
    } finally {
      btn('run').disabled = false;
    }
  }

  function onPrices(data, how) {
    if (importTable(data)) {
      const sel = $('league');
      if ([...sel.options].some(o => o.value === data.league)) sel.value = data.league;
      setStatus(`已更新價格表（${how}）：${data.league}，${Object.keys(data.prices).length} 筆。`);
      render();
    } else setStatus('價格表存不進 localStorage（可能是無痕模式或空間不足）', true);
  }

  // 從 poepricer 分頁傳回來的價格
  window.addEventListener('message', ev => {
    if (!PRICER_ORIGINS.includes(ev.origin)) return;
    const d = ev.data;
    if (d && d.type === 'poeStashPrices') { onPrices(d.data, '自動'); try { ev.source.postMessage({ type: 'poeStashPricesOk' }, ev.origin); } catch { /* ignore */ } }
  });

  function checkHash() {
    const i = location.hash.indexOf(HASH_KEY);
    if (i < 0) return false;
    try {
      const data = JSON.parse(decodeURIComponent(location.hash.slice(i + HASH_KEY.length)));
      history.replaceState(null, '', location.pathname + location.search);
      onPrices(data, '網址帶入');
      return true;
    } catch (e) { setStatus('網址裡的價格資料讀不出來：' + e.message, true); return false; }
  }

  btn('close').onclick = () => { hostEl.style.display = 'none'; };
  btn('tabs').onclick = loadTabs;
  btn('run').onclick = run;
  btn('pull').onclick = () => {
    window.open('https://www.poepricer.com/?view=currency#poeStashPull', 'poeStashPricer');
    setStatus('已打開 poepricer：等頁面載入後，在那個分頁點一次書籤，價格會自動傳回來。');
  };
  btn('all').onclick = () => root.querySelectorAll('.tabs input').forEach(c => { c.checked = true; });
  btn('none').onclick = () => root.querySelectorAll('.tabs input').forEach(c => { c.checked = false; });
  $('showUnpriced').onchange = render;
  $('league').onchange = () => { store.set('league', $('league').value); render(); };

  (async () => {
    $('account').value = store.get('account', '');
    try {
      const leagues = await getLeagues();
      const sel = $('league');
      for (const id of leagues) { const o = document.createElement('option'); o.value = o.textContent = id; sel.appendChild(o); }
      const saved = store.get('league', '');
      if (saved && leagues.includes(saved)) sel.value = saved;
    } catch (e) { setStatus('讀不到聯盟清單：' + e.message, true); }
    renderTableInfo();
    const imported = checkHash();   // 剛匯入價格時不要蓋掉那則訊息
    if (!$('account').value) {
      if (!imported) setStatus('偵測帳號名稱…');
      const n = await detectAccountName();
      if (n) { $('account').value = n; if (!imported) setStatus('已帶入帳號，按「讀取分頁」。'); }
      else if (!imported) setStatus('偵測不到帳號：請確認已登入 pathofexile.tw，或手動填入帳號名稱（含 #數字）。');
    }
  })();

  window.__poeStashTool = {
    show() { hostEl.style.display = ''; },
    checkHash,
    _test(items) { lastItems = items; render(); return aggregate(items); },   // 測試用
  };

  // =====================================================================
  // 在 poepricer.com 上：讀公開價格，傳回 pathofexile.tw
  // =====================================================================
  function runOnPricer() {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483646;background:#1e1c17;color:#ece7dc;border:1px solid #d9843f;border-radius:8px;padding:12px 16px;font:14px/1.6 system-ui,sans-serif;max-width:360px;box-shadow:0 8px 30px rgba(0,0,0,.5)';
    box.textContent = '倉庫估價：讀取 poepricer 價格中…';
    document.body.appendChild(box);
    const say = t => { box.textContent = '倉庫估價：' + t; };

    (async () => {
      try {
        const g = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' → HTTP ' + r.status); return r.json(); };
        const { league } = await g('/api/v1/poe1/league/latest');
        const L = encodeURIComponent(league);
        const prices = {};
        let divine = null;
        const cur = await g(`/api/v1/poe1/currency/latest?league=${L}`);
        for (const c of cur) {
          const v = c.price && c.price.chaosPer1;
          if (c.name && v != null && isFinite(v)) prices[c.name] = v;
          if (c.code === 'divine' || c.name === '神聖石') divine = v;
        }
        prices['混沌石'] = 1;
        // 傳奇：同名多種版本時取掛單數最多的那個
        const uni = await g(`/api/v1/poe1/unique/latest?league=${L}`);
        const best = {};
        for (const u of uni) {
          const v = u.price && u.price.chaosEquivalent != null ? u.price.chaosEquivalent : u.medianChaos;
          if (!u.name || v == null || !isFinite(v) || u.priceStatus === 'expired') continue;
          if (!best[u.name] || (u.listingCount || 0) > (best[u.name].n || 0)) best[u.name] = { v, n: u.listingCount || 0 };
        }
        for (const [k, b] of Object.entries(best)) if (prices[k] == null) prices[k] = b.v;
        const data = { league, t: Date.now(), src: 'poepricer', divine, prices };
        const n = Object.keys(prices).length;

        const op = window.opener;
        if (op && !op.closed) {
          let acked = false;
          const onAck = ev => { if (ev.origin === TW && ev.data && ev.data.type === 'poeStashPricesOk') acked = true; };
          window.addEventListener('message', onAck);
          op.postMessage({ type: 'poeStashPrices', data }, TW);
          for (let k = 0; k < 20 && !acked; k++) await sleep(100);
          window.removeEventListener('message', onAck);
          if (acked) { say(`已傳回 ${n} 筆價格（${league}），這個分頁可以關了。`); setTimeout(() => window.close(), 1500); return; }
        }
        // 沒有原本的 pathofexile.tw 分頁：用網址帶過去
        say(`讀到 ${n} 筆價格，正在打開 pathofexile.tw…到了之後請再點一次書籤。`);
        location.href = TW + '/trade#' + HASH_KEY + encodeURIComponent(JSON.stringify(data));
      } catch (e) {
        say('讀取失敗：' + e.message);
      }
    })();
  }
})();
