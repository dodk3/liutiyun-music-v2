/* ============================================================
   流体云 · 云同步（收藏 / 最近 / 统计 / 设置）
   - 按 key 做最后写入获胜（LWW），时间戳由本机写入时打点
   - 只在社区账号登录后工作；音乐 Cookie / 登录票据不同步
   ============================================================ */
(function (w, d) {
  'use strict';
  var App = w.App;
  if (!App) return;

  var KEYS = [
    'fc3.fav', 'fc3.recent', 'fc5.stats', 'fc3.lyrset',
    'fc3.theme', 'fc3.loop', 'fc3.vol', 'fc3.kwHist',
    'fc7.lyt', 'fc7.kb', 'fc7.pos'
  ];
  var META_BASE = 'fc3.cloudMeta';
  var PULL_PATH = '/api/v4/sync/pull';
  var PUSH_PATH = '/api/v4/sync/push';

  /* 同步基线按账号隔离，避免同机切换账号时串时间戳 */
  function metaKey() {
    var u = App.user && App.user();
    return META_BASE + (u && u.id ? ('.' + u.id) : '');
  }
  function loadMeta() {
    var m = { ts: {}, pushed: {}, lastOk: 0 };
    try {
      var saved = JSON.parse(localStorage.getItem(metaKey()) || 'null');
      if (saved && typeof saved === 'object') {
        m.ts = saved.ts || {};
        m.pushed = saved.pushed || {};
        m.lastOk = saved.lastOk || 0;
      }
    } catch (e) {}
    return m;
  }
  var meta = loadMeta();
  function saveMeta() {
    try { localStorage.setItem(metaKey(), JSON.stringify(meta)); } catch (e) {}
  }

  var applying = false;   // 正在写入远端数据，不要回推
  var pushTimer = 0;
  var syncing = false;
  var lastError = '';

  function token() {
    try {
      var t = localStorage.getItem('fc3.token') || '';
      return (t && t !== 'local') ? t : '';
    } catch (e) { return ''; }
  }
  function loggedIn() { return !!token() && !!(App.user && App.user()); }

  function api(path, body) {
    return App.http(App.relay() + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Token': token() },
      body: JSON.stringify(body || {})
    }, 20000);
  }

  /* 捕获本页面对受控键的修改时间 */
  var origSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    var ret = origSetItem.apply(this, arguments);
    if (!applying && this === w.localStorage && KEYS.indexOf(k) >= 0) {
      meta.ts[k] = Date.now();
      schedulePush(2500);
    }
    return ret;
  };

  function localValue(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }

  function pull() {
    return api(PULL_PATH, { keys: KEYS }).then(function (j) {
      var kv = (j && j.kv) || {};
      Object.keys(kv).forEach(function (k) {
        if (KEYS.indexOf(k) < 0) return;
        var item = kv[k] || {};
        var remoteV = item.v == null ? '' : String(item.v);
        var remoteTs = item.ts || 0;
        var localTs = meta.ts[k] || 0;
        var localHas = localValue(k) != null;
        /* 本机缺这个键（如新设备/刚清空）时直接回填；否则按时间戳 LWW */
        if (!localHas || remoteTs > localTs) {
          applying = true;
          try { localStorage.setItem(k, remoteV); } catch (e) {}
          applying = false;
          meta.ts[k] = remoteTs;
          meta.pushed[k] = remoteV;
        }
      });
      saveMeta();
    });
  }

  function push() {
    var items = {};
    KEYS.forEach(function (k) {
      var v = localValue(k);
      if (v == null || v === '') return;
      if (meta.pushed[k] === v) return;
      items[k] = { v: v, ts: meta.ts[k] || Date.now() };
    });
    if (!Object.keys(items).length) return Promise.resolve({ skipped: true });
    return api(PUSH_PATH, { items: items }).then(function (j) {
      var tsMap = (j && j.ts) || {};
      Object.keys(items).forEach(function (k) {
        /* 服务端接受或已有更新版本，都以当前本地值作为“已上报”基线；
           若服务端版本更新，随后的 pull 会覆盖成本地应为的内容。 */
        meta.pushed[k] = localValue(k);
        if (tsMap[k]) meta.ts[k] = tsMap[k];
      });
      saveMeta();
      return j;
    });
  }

  function sync(manual) {
    if (!loggedIn()) { paint(); return Promise.resolve({ login: false }); }
    if (syncing) return Promise.resolve({ busy: true });
    syncing = true; lastError = ''; paint();
    return pull()
      .then(push)
      .then(pull)
      .then(function () {
        syncing = false;
        meta.lastOk = Date.now();
        saveMeta(); paint();
        if (manual && App.toast) App.toast('云同步完成');
        return { ok: true };
      })
      .catch(function (e) {
        syncing = false;
        lastError = (e && e.message) || '同步失败';
        paint();
        if (manual && App.toast) App.toast('同步失败：' + lastError);
        return { ok: false, err: lastError };
      });
  }

  function schedulePush(delay) {
    if (!loggedIn()) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { sync(false); }, delay || 3000);
  }

  /* ---------------- 我的页状态行（注入，不改 app-ui 模板） ---------------- */
  function fmtTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function paint() {
    var row = d.getElementById('liCloud');
    if (!row) return;
    var sub = row.querySelector('.lt small');
    var st = row.querySelector('.st');
    if (!loggedIn()) {
      if (sub) sub.textContent = '登录社区账号后，收藏 / 最近 / 设置自动同步';
      if (st) { st.textContent = '未开启'; st.classList.remove('on'); }
      return;
    }
    if (syncing) {
      if (sub) sub.textContent = '正在同步收藏与设置…';
      if (st) { st.textContent = '同步中'; st.classList.add('on'); }
      return;
    }
    if (lastError) {
      if (sub) sub.textContent = '上次同步失败：' + lastError;
      if (st) { st.textContent = '重试'; st.classList.remove('on'); }
      return;
    }
    if (meta.lastOk) {
      if (sub) sub.textContent = '收藏 / 最近 / 统计 / 偏好已同步 · ' + fmtTime(meta.lastOk);
      if (st) { st.textContent = '已同步'; st.classList.add('on'); }
    } else {
      if (sub) sub.textContent = '收藏 / 最近 / 统计 / 偏好自动同步';
      if (st) { st.textContent = '开启'; st.classList.add('on'); }
    }
  }

  function injectRow() {
    var meBody = d.getElementById('meBody');
    if (!meBody || d.getElementById('liCloud')) return;
    var secs = meBody.querySelectorAll('.me-sec');
    var target = secs[secs.length - 1]; /* 服务分组 */
    if (!target) return;
    var div = d.createElement('div');
    div.className = 'li';
    div.id = 'liCloud';
    div.innerHTML = '<div class="lt"><b>云同步</b><small>收藏 / 最近 / 统计 / 设置</small></div>' +
      '<span class="st">…</span>';
    target.insertBefore(div, target.firstChild);
    paint();
  }

  d.addEventListener('click', function (e) {
    var row = e.target.closest && e.target.closest('#liCloud');
    if (!row) return;
    if (!loggedIn()) {
      var auth = d.getElementById('liAuth');
      if (auth) auth.click();
      return;
    }
    sync(true);
  });

  function initUI() {
    injectRow();
    var meBody = d.getElementById('meBody');
    if (meBody && 'MutationObserver' in w) {
      new MutationObserver(function () { injectRow(); }).observe(meBody, { childList: true });
    }
    App.on('auth', function (u) {
      meta = loadMeta();
      if (u && loggedIn()) setTimeout(function () { sync(false); }, 800);
      paint();
      setTimeout(injectRow, 50);
    });
    /* 启动时若已登录，自动拉一次 */
    if (loggedIn()) setTimeout(function () { sync(false); }, 2500);
    /* 回前台 / 定时 / 切后台前同步 */
    d.addEventListener('visibilitychange', function () {
      if (d.visibilityState === 'visible') schedulePush(1000);
      else if (loggedIn()) { try { push(); } catch (e) {} }
    });
    setInterval(function () { if (loggedIn()) sync(false); }, 120000);
    paint();
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', initUI);
  else initUI();

  w.LiuCloud = { sync: sync, pull: pull, push: push, keys: KEYS };
})(window, document);
