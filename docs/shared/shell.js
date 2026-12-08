/*
 * POE 工具共用外殼：外觀方案 + 側邊欄。
 * 在 <head> 同步載入，先套用外觀避免閃爍；DOM 準備好後再插入側邊欄。
 * 外觀存在 localStorage 的 poeTools:skin，兩個頁面共用。
 * 遊戲版本（POE1／POE2）存在 poeTools:game，各頁用 window.PoeGame.get() 讀取；切換後重新載入頁面。
 */
(function () {
  'use strict';
  const KEY = 'poeTools:skin';
  const ROOT = new URL('..', document.currentScript.src).href;   // docs/ 根目錄
  const GAME_KEY = 'poeTools:game';
  const GAMES = [['poe1', 'POE1'], ['poe2', 'POE2']];
  function readGame() {
    const q = new URLSearchParams(location.search).get('game');   // ?game=poe2 可直接指定
    if (q === 'poe1' || q === 'poe2') { try { localStorage.setItem(GAME_KEY, q); } catch { /* 無痕模式 */ } return q; }
    try { return localStorage.getItem(GAME_KEY) === 'poe2' ? 'poe2' : 'poe1'; } catch { return 'poe1'; }
  }
  const game = readGame();
  document.documentElement.dataset.game = game;
  window.PoeGame = {
    get: () => game,
    label: () => game === 'poe2' ? 'POE2' : 'POE1',
    set(g) {
      if (g === game) return;
      try { localStorage.setItem(GAME_KEY, g); } catch { /* 無痕模式 */ }
      const u = new URL(location.href); u.searchParams.delete('game');
      location.href = u.href;
    },
  };

  const SKINS = [
    ['parchment-light', '羊皮紙・淺色'],
    ['parchment-dark', '羊皮紙・深色'],
    ['relic', '暗金遺物'],
    ['slate-light', '石板儀表板・淺色'],
    ['slate-dark', '石板儀表板・深色'],
  ];
  const TOOLS = [
    { href: '', name: '裝備轉 POB', icon: '<path d="M4 7h10M4 12h7M4 17h10M15 9l5 3-5 3"/>' },
    { href: 'stash/', name: '倉庫估價', icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M8 14h3"/>' },
  ];

  function read() {
    try {
      let k = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!k) k = JSON.parse(localStorage.getItem('poeStash:skin') || 'null');   // 舊設定
      return k;
    } catch { return null; }
  }
  function apply(k) {
    const legacy = { parchment: 'parchment-light', slate: 'slate-light' };
    k = legacy[k] || k;
    if (!SKINS.some(s => s[0] === k)) k = 'parchment-light';
    const [base, mode] = k.split('-');
    const el = document.documentElement;
    if (base === 'parchment') delete el.dataset.skin; else el.dataset.skin = base;
    el.dataset.theme = base === 'relic' ? 'dark' : (mode || 'light');   // 不跟系統深色模式走
    return k;
  }
  let current = apply(read());

  const svg = (inner, cls) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${inner}</svg>`;
  const ICON_TAB = '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>';
  const ICON_MENU = '<path d="M4 6h16M4 12h16M4 18h16"/>';

  function build() {
    const here = location.href.split(/[?#]/)[0].replace(/index\.html$/, '');
    const side = document.createElement('aside');
    side.className = 'shell-side';
    side.setAttribute('aria-label', '工具選單');
    const items = TOOLS.map(t => {
      const url = ROOT + t.href;
      const cur = here === url ? ' aria-current="page"' : '';
      return `<div class="shell-item"${cur}>
        <a class="go" href="${url}">${svg(t.icon)}<span>${t.name}</span></a>
        <a class="tab" href="${url}" target="_blank" rel="noopener" title="在新分頁開啟" aria-label="在新分頁開啟${t.name}">${svg(ICON_TAB)}</a>
      </div>`;
    }).join('');
    side.innerHTML = `
      <button class="shell-close" type="button" aria-label="關閉選單">×</button>
      <div class="shell-brand">POE 工具箱<small>台服 ${window.PoeGame.label()}</small></div>
      <div class="shell-game" role="group" aria-label="遊戲版本">${GAMES.map(g => `<button type="button" data-game="${g[0]}" aria-pressed="${g[0] === game}">${g[1]}</button>`).join('')}</div>
      <nav class="shell-nav"><div class="shell-sec">工具</div>${items}</nav>
      <div class="shell-foot">
        <label for="shellSkin">外觀</label>
        <select id="shellSkin">${SKINS.map(s => `<option value="${s[0]}">${s[1]}</option>`).join('')}</select>
      </div>`;
    const toggle = document.createElement('button');
    toggle.type = 'button'; toggle.className = 'shell-toggle';
    toggle.innerHTML = svg(ICON_MENU) + '<span>工具</span>';
    const scrim = document.createElement('div'); scrim.className = 'shell-scrim';
    document.body.prepend(side, toggle, scrim);
    document.body.classList.add('has-shell');

    side.querySelectorAll('.shell-game button').forEach(b => b.addEventListener('click', () => window.PoeGame.set(b.dataset.game)));
    const sel = side.querySelector('#shellSkin');
    sel.value = current;
    sel.addEventListener('change', () => {
      current = apply(sel.value);
      try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* 無痕模式 */ }
      window.dispatchEvent(new Event('resize'));   // 讓圖表依新顏色重畫
    });
    const open = v => document.body.classList.toggle('shell-open', v);
    toggle.addEventListener('click', () => open(true));
    scrim.addEventListener('click', () => open(false));
    side.querySelector('.shell-close').addEventListener('click', () => open(false));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') open(false); });
  }

  // 另一個分頁改了外觀，這頁也跟著換
  window.addEventListener('storage', e => {
    if (e.key !== KEY) return;
    current = apply(read());
    const sel = document.getElementById('shellSkin'); if (sel) sel.value = current;
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
