/*
 * POE 台服倉庫估價（書籤小工具）
 *
 * 在 pathofexile.tw 登入後執行。所有請求都在官網頁面內、用你自己的登入狀態送出，
 * 不讀取也不傳送 POESESSID，資料只存在你的瀏覽器（localStorage）。
 *
 * 1. 讀倉庫：/character-window/get-stash-items（官網倉庫頁使用的舊式介面）
 * 2. 報價：/api/trade/exchange/{聯盟}（官方通貨兌換搜尋），以混沌石計價
 * 3. 依照伺服器回傳的 X-Rate-Limit 標頭自動放慢請求
 */
(() => {
  'use strict';
  if (window.__poeStashTool) { window.__poeStashTool.show(); return; }
  if (!/(^|\.)pathofexile\.tw$/.test(location.hostname)) {
    alert('請先打開 https://pathofexile.tw 並登入，再點這個書籤。');
    return;
  }

  const VERSION = '0.1.0';
  const PRICE_TTL = 6 * 3600 * 1000;   // 報價快取 6 小時
  const LS = 'poeStashTool:';

  // ---------- localStorage（失敗時靜默） ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* ignore */ } },
  };

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ---------- 限速 ----------
  // 每個 policy 記錄自己的請求時間，並以伺服器回傳的 state 校正。
  const policies = {};   // key -> { rules: [[max, periodSec]], hist: [ms] }
  let onWait = () => {};

  function parseRules(h) {
    const names = (h.get('x-rate-limit-rules') || '').split(',').map(s => s.trim()).filter(Boolean);
    const rules = [], states = [];
    for (const n of names) {
      const r = h.get('x-rate-limit-' + n.toLowerCase());
      const s = h.get('x-rate-limit-' + n.toLowerCase() + '-state');
      if (!r) continue;
      const rs = r.split(',').map(x => x.split(':').map(Number));
      const ss = (s || '').split(',').map(x => x.split(':').map(Number));
      rs.forEach((x, i) => { rules.push([x[0], x[1]]); states.push(ss[i] ? ss[i][0] : 0); });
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
        if (win.length >= allow) {
          const oldest = win[win.length - allow];
          wait = Math.max(wait, oldest + period * 1000 - now + 500);
        }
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
        // 伺服器記錄的次數比我們多（例如剛才在其他分頁查過），補上
        const now = Date.now();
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

  // ---------- 官網資料 ----------
  async function getJSON(key, url, opts) {
    const res = await rlFetch(key, url, opts);
    let j = null;
    try { j = await res.json(); } catch { /* not json */ }
    if (!res.ok || (j && j.error)) {
      const msg = j && j.error ? j.error.message : ('HTTP ' + res.status);
      const err = new Error(msg); err.status = res.status; throw err;
    }
    return j;
  }

  async function detectAccountName() {
    try {
      const j = await getJSON('misc', '/character-window/get-account-name');
      if (j && j.accountName) return j.accountName;
    } catch { /* fall through */ }
    try {
      const html = await (await fetch('/my-account', { credentials: 'include' })).text();
      const m = html.match(/\/account\/view-profile\/([^"'?<>\/]+)/);
      if (m) return decodeURIComponent(m[1]);
    } catch { /* ignore */ }
    return '';
  }

  async function getLeagues() {
    const j = await getJSON('misc', '/api/trade/data/leagues');
    return j.result.map(l => l.id);
  }

  let staticMap = null;   // 中文名稱 -> { id, image, cat }
  async function getStatic() {
    if (staticMap) return staticMap;
    const j = await getJSON('misc', '/api/trade/data/static');
    staticMap = new Map();
    for (const cat of j.result) {
      for (const e of cat.entries) {
        if (!e.id || e.id === 'sep' || !e.text) continue;
        if (!staticMap.has(e.text)) staticMap.set(e.text, { id: e.id, image: e.image, cat: cat.id });
      }
    }
    return staticMap;
  }

  function stashUrl(account, league, tabIndex, tabs) {
    const q = new URLSearchParams({ accountName: account, realm: 'pc', league, tabs: tabs ? '1' : '0', tabIndex: String(tabIndex) });
    return '/character-window/get-stash-items?' + q;
  }

  async function getTabList(account, league) {
    const j = await getJSON('stash', stashUrl(account, league, 0, true));
    const out = [];
    const walk = (tabs) => {
      for (const t of tabs || []) {
        if (t.children && t.children.length) walk(t.children);
        else if (!t.hidden) out.push({ i: t.i, n: t.n, type: t.type, colour: t.colour });
      }
    };
    walk(j.tabs);
    return out;
  }

  async function getTabItems(account, league, i) {
    const j = await getJSON('stash', stashUrl(account, league, i, false));
    return j.items || [];
  }

  // ---------- 報價 ----------
  function median(arr) {
    const a = arr.slice().sort((x, y) => x - y);
    if (!a.length) return null;
    return a[Math.floor(a.length / 2)];   // 偶數取較高那個，避開 1:1 的釣魚單
  }

  async function queryExchange(league, want, have) {
    const body = { query: { status: { option: 'online' }, have, want: [want] }, sort: { have: 'asc' }, engine: 'new' };
    const j = await getJSON('exchange', '/api/trade/exchange/' + encodeURIComponent(league), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const samples = [];
    for (const l of Object.values(j.result || {})) {
      for (const o of (l.listing && l.listing.offers) || []) {
        if (o.item.currency !== want || !o.item.amount) continue;
        samples.push({ cur: o.exchange.currency, per: o.exchange.amount / o.item.amount, stock: o.item.stock });
      }
    }
    return samples;
  }

  // 回傳每個單位值多少混沌石
  async function priceOf(league, id, divine) {
    if (id === 'chaos') return { chaos: 1, n: 1, src: '基準' };
    const samples = await queryExchange(league, id, id === 'divine' ? ['chaos'] : ['chaos', 'divine']);
    const vals = samples.map(s => s.cur === 'divine' ? (divine ? s.per * divine : null) : s.per).filter(v => v != null && isFinite(v));
    if (!vals.length) return { chaos: null, n: 0, src: '無掛單' };
    // 去掉偏離中位數 5 倍以上的單
    const m = median(vals);
    const kept = vals.filter(v => v >= m / 5 && v <= m * 5);
    return { chaos: median(kept), n: kept.length, src: '通貨兌換' };
  }

  // ---------- 介面 ----------
  const host = document.createElement('div');
  host.id = 'poe-stash-tool';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
<style>
:host { all: initial; }
.panel { pointer-events:auto; position:fixed; top:16px; right:16px; width:min(560px, calc(100vw - 32px)); max-height:calc(100vh - 32px);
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
.total { display:flex; gap:18px; align-items:baseline; flex-wrap:wrap; }
.total .big { font-size:24px; font-weight:700; color:#e2c84a; font-variant-numeric:tabular-nums; }
table { width:100%; border-collapse:collapse; font-variant-numeric:tabular-nums; }
th, td { padding:3px 6px; border-bottom:1px solid #2c2922; text-align:right; white-space:nowrap; }
th { color:#a29b8c; font-weight:500; font-size:12px; position:sticky; top:0; background:#1e1c17; }
td.name { text-align:left; white-space:normal; display:flex; gap:6px; align-items:center; }
td.name img { width:22px; height:22px; object-fit:contain; }
td.muted, .muted { color:#857e70; }
td.price { cursor:pointer; text-decoration:underline dotted #857e70; }
.note { font-size:12px; color:#857e70; }
</style>
<div class="panel">
  <header><b>倉庫估價<small>台服 · v${VERSION}</small></b><button data-act="close">關閉</button></header>
  <div class="body">
    <div class="row">
      <label>帳號 <input type="text" data-k="account" placeholder="例如 name#1234"></label>
      <label>聯盟 <select data-k="league"></select></label>
      <button data-act="tabs">讀取分頁</button>
    </div>
    <div data-k="tabsBox" hidden>
      <div class="row" style="margin-bottom:6px"><label>選要估價的分頁</label>
        <button data-act="all">全選</button><button data-act="none">全不選</button></div>
      <div class="tabs" data-k="tabs"></div>
    </div>
    <div class="row">
      <button class="primary" data-act="run" disabled>開始估價</button>
      <button data-act="stop" hidden>停止</button>
      <button data-act="clear">清除報價快取</button>
    </div>
    <div class="status" data-k="status"></div>
    <div data-k="result" hidden>
      <div class="total"><span>總值 <span class="big" data-k="tc">0</span> 混沌</span><span>≈ <b data-k="td">0</b> 神聖</span><span class="muted" data-k="tn"></span></div>
      <table><thead><tr><th style="text-align:left">物品</th><th>數量</th><th>單價(混)</th><th>小計(混)</th></tr></thead><tbody data-k="rows"></tbody></table>
      <p class="note">單價取官方通貨兌換在線掛單的中位數，點單價可以手動改。台服掛單少，數字只是參考。傳奇、寶石、裝備目前不估價。</p>
    </div>
  </div>
</div>`;
  document.documentElement.appendChild(host);
  const $ = k => root.querySelector(`[data-k="${k}"]`);
  const btn = a => root.querySelector(`[data-act="${a}"]`);
  const setStatus = (t, err) => { const s = $('status'); s.textContent = t; s.classList.toggle('err', !!err); };

  let stopFlag = false;
  let lastAgg = null;
  onWait = ms => { if (ms > 1500) setStatus(`官方限速中，等待 ${Math.ceil(ms / 1000)} 秒…`); };

  function priceCache(league) { return store.get('prices:' + league, {}); }
  function savePrice(league, id, p) { const c = priceCache(league); c[id] = Object.assign({ t: Date.now() }, p); store.set('prices:' + league, c); }
  function cachedPrice(league, id) {
    const p = priceCache(league)[id];
    if (!p) return null;
    if (p.manual) return p;
    return Date.now() - p.t < PRICE_TTL ? p : null;
  }

  const fmt = v => v == null ? '—' : (v >= 100 ? Math.round(v).toLocaleString() : v >= 1 ? v.toFixed(1) : v.toFixed(3));

  function render(league) {
    if (!lastAgg) return;
    const divine = (cachedPrice(league, 'divine') || {}).chaos;
    let total = 0, unpriced = 0;
    const rows = lastAgg.list.map(r => {
      const p = r.id ? cachedPrice(league, r.id) : null;
      const unit = p ? p.chaos : null;
      const sub = unit != null ? unit * r.qty : null;
      if (sub != null) total += sub; else unpriced++;
      return { r, unit, sub, p };
    }).sort((a, b) => (b.sub || 0) - (a.sub || 0));
    $('tc').textContent = fmt(total);
    $('td').textContent = divine ? (total / divine).toFixed(2) : '—';
    $('tn').textContent = `${lastAgg.list.length} 種物品，${unpriced} 種未估價` + (lastAgg.skipped ? `，${lastAgg.skipped} 件非通貨類略過` : '');
    const tb = $('rows'); tb.textContent = '';
    for (const { r, unit, sub, p } of rows) {
      const tr = document.createElement('tr');
      const tdN = document.createElement('td'); tdN.className = 'name';
      if (r.icon) { const im = document.createElement('img'); im.src = r.icon; im.alt = ''; tdN.appendChild(im); }
      tdN.appendChild(document.createTextNode(r.name));
      const tdQ = document.createElement('td'); tdQ.textContent = r.qty.toLocaleString();
      const tdU = document.createElement('td'); tdU.textContent = fmt(unit);
      if (r.id) {
        tdU.className = 'price';
        tdU.title = p ? (p.manual ? '手動設定' : `${p.src}，${p.n} 筆樣本`) : '尚未報價';
        tdU.onclick = () => {
          const v = prompt(`${r.name} 每個值多少混沌石？（留空恢復自動報價）`, unit != null ? String(+unit.toFixed(4)) : '');
          if (v === null) return;
          if (v.trim() === '') { const c = priceCache(league); delete c[r.id]; store.set('prices:' + league, c); }
          else if (isFinite(+v)) savePrice(league, r.id, { chaos: +v, n: 0, src: '手動', manual: true });
          render(league);
        };
      } else tdU.className = 'muted';
      const tdS = document.createElement('td'); tdS.textContent = fmt(sub); if (sub == null) tdS.className = 'muted';
      tr.append(tdN, tdQ, tdU, tdS); tb.appendChild(tr);
    }
    $('result').hidden = false;
  }

  function aggregate(items, map) {
    const by = new Map(); let skipped = 0;
    for (const it of items) {
      const name = it.typeLine || it.baseType || '';
      const hit = map.get(name) || map.get(it.baseType) || (it.name ? map.get(it.name) : null);
      if (!hit) { skipped++; continue; }
      const key = hit.id;
      const cur = by.get(key) || { id: hit.id, name, qty: 0, icon: it.icon || '' };
      cur.qty += it.stackSize || 1;
      by.set(key, cur);
    }
    return { list: [...by.values()].sort((a, b) => b.qty - a.qty), skipped };
  }

  async function loadTabs() {
    const account = $('account').value.trim();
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
        c.checked = saved ? saved.includes(t.i) : /Currency|Fragment|Essence|Delve|Blight|Delirium|Ultimatum|Metamorph|Divination|Flask/i.test(t.type || '');
        l.append(c, document.createTextNode(t.n || ('#' + t.i)));
        box.appendChild(l);
      }
      $('tabsBox').hidden = false; btn('run').disabled = false;
      setStatus(`共 ${tabs.length} 個分頁。預設勾選通貨類分頁，可自行調整。`);
    } catch (e) {
      setStatus(e.status === 403 || e.status === 401 ? '讀不到倉庫：請確認已登入 pathofexile.tw，帳號名稱正確（含 #數字）。' : '讀取失敗：' + e.message, true);
    }
  }

  async function run() {
    const account = $('account').value.trim();
    const league = $('league').value;
    const sel = [...root.querySelectorAll('.tabs input:checked')].map(c => +c.value);
    if (!sel.length) { setStatus('至少勾一個分頁', true); return; }
    store.set('tabs:' + league, sel);
    stopFlag = false; btn('run').disabled = true; btn('stop').hidden = false;
    try {
      const map = await getStatic();
      const items = [];
      for (let k = 0; k < sel.length && !stopFlag; k++) {
        setStatus(`讀取分頁 ${k + 1}/${sel.length}…`);
        items.push(...await getTabItems(account, league, sel[k]));
      }
      lastAgg = aggregate(items, map);
      render(league);
      // 先報神聖石，再依數量多寡報價
      const need = ['divine', ...lastAgg.list.map(r => r.id).filter(id => id !== 'divine')].filter(id => !cachedPrice(league, id));
      for (let k = 0; k < need.length && !stopFlag; k++) {
        setStatus(`報價 ${k + 1}/${need.length}（官方限速約每 10 秒一筆，可隨時停止，已報的會留著）`);
        const divine = (cachedPrice(league, 'divine') || {}).chaos;
        try { savePrice(league, need[k], await priceOf(league, need[k], divine)); }
        catch (e) { setStatus('報價失敗：' + e.message, true); }
        render(league);
      }
      setStatus(stopFlag ? '已停止。' : `完成，${new Date().toLocaleTimeString()}`);
    } catch (e) {
      setStatus('發生錯誤：' + e.message, true);
    } finally {
      btn('run').disabled = false; btn('stop').hidden = true;
    }
  }

  btn('close').onclick = () => { host.style.display = 'none'; };
  btn('tabs').onclick = loadTabs;
  btn('run').onclick = run;
  btn('stop').onclick = () => { stopFlag = true; };
  btn('all').onclick = () => root.querySelectorAll('.tabs input').forEach(c => { c.checked = true; });
  btn('none').onclick = () => root.querySelectorAll('.tabs input').forEach(c => { c.checked = false; });
  btn('clear').onclick = () => { const l = $('league').value; const c = priceCache(l); for (const k of Object.keys(c)) if (!c[k].manual) delete c[k]; store.set('prices:' + l, c); render(l); setStatus('已清除自動報價（手動價保留）'); };

  (async () => {
    $('account').value = store.get('account', '');
    try {
      const leagues = await getLeagues();
      const sel = $('league');
      for (const id of leagues) { const o = document.createElement('option'); o.value = o.textContent = id; sel.appendChild(o); }
      const saved = store.get('league', '');
      if (saved && leagues.includes(saved)) sel.value = saved;
    } catch (e) { setStatus('讀不到聯盟清單：' + e.message, true); }
    if (!$('account').value) {
      setStatus('偵測帳號名稱…');
      const n = await detectAccountName();
      if (n) { $('account').value = n; setStatus('已帶入帳號，按「讀取分頁」。'); }
      else setStatus('偵測不到帳號：請確認已登入，或手動填入帳號名稱（含 #數字）。');
    }
  })();

  window.__poeStashTool = {
    show() { host.style.display = ''; },
    // 測試用：不讀倉庫，直接拿一組物品估價
    _test(items) { return getStatic().then(map => { lastAgg = aggregate(items, map); render($('league').value); return lastAgg; }); },
    _priceOf: priceOf,
  };
})();
