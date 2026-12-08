// ==UserScript==
// @name         POE 台服倉庫估價：資料橋接
// @namespace    https://kevinzheng81.github.io/poe-pob-converter/
// @version      1.1.0
// @description  讓 GitHub Pages 上的倉庫估價頁用你的登入狀態讀 pathofexile.tw 倉庫（POE1／POE2），並讀 poepricer 公開價格。只允許固定的唯讀網址。
// @match        https://kevinzheng81.github.io/poe-pob-converter/stash/*
// @grant        GM_xmlhttpRequest
// @connect      pathofexile.tw
// @connect      www.poepricer.com
// @run-at       document-start
// @updateURL    https://kevinzheng81.github.io/poe-pob-converter/stash/poe-stash-bridge.user.js
// @downloadURL  https://kevinzheng81.github.io/poe-pob-converter/stash/poe-stash-bridge.user.js
// ==/UserScript==

/*
 * 估價頁送出 { source: 'poeStashPage', type: 'req', id, url } 的訊息，
 * 這支腳本檢查網址在白名單內後，用 GM_xmlhttpRequest（帶 pathofexile.tw 的登入 cookie）
 * 發出 GET，再把狀態碼、回應標頭與內容傳回頁面。
 *
 * 只允許 GET，且只允許下面這幾種網址，所以頁面無法用它對你的帳號做任何修改。
 * 腳本不會讀取、儲存或傳送 POESESSID。
 */
(function () {
  'use strict';
  const VERSION = '1.1.0';
  const ALLOW = [
    /^https:\/\/pathofexile\.tw\/character-window\/get-stash-items\?[^#]*$/,
    /^https:\/\/pathofexile\.tw\/api\/trade2?\/data\/leagues$/,
    /^https:\/\/pathofexile\.tw\/my-account$/,
    /^https:\/\/www\.poepricer\.com\/api\/v1\/poe[12]\/(league\/latest|currency\/latest\?league=[^#&]*|unique\/latest\?league=[^#&]*)$/,
  ];

  const reply = msg => window.postMessage(Object.assign({ source: 'poeStashBridge', version: VERSION }, msg), location.origin);

  window.addEventListener('message', ev => {
    // Tampermonkey 沙盒裡的 window 是包裝過的，不能拿來比對 ev.source；只接受同網域的訊息
    if (ev.origin !== location.origin) return;
    const d = ev.data;
    if (!d || d.source !== 'poeStashPage') return;
    if (d.type === 'ping') { reply({ type: 'hello' }); return; }
    if (d.type !== 'req') return;
    const url = String(d.url || '');
    if (!ALLOW.some(re => re.test(url))) {
      reply({ type: 'res', id: d.id, status: 0, error: '不在允許清單內的網址：' + url });
      return;
    }
    GM_xmlhttpRequest({
      method: 'GET',
      url,
      anonymous: false,          // 帶上 pathofexile.tw 的登入 cookie
      timeout: 30000,
      onload: r => reply({ type: 'res', id: d.id, status: r.status, headers: r.responseHeaders || '', text: r.responseText, finalUrl: r.finalUrl }),
      onerror: () => reply({ type: 'res', id: d.id, status: 0, error: '連線失敗' }),
      ontimeout: () => reply({ type: 'res', id: d.id, status: 0, error: '逾時' }),
    });
  });

  reply({ type: 'hello' });
})();
