/* ============================================================
   流体云 · 前端错误上报
   - 捕获未处理异常 / Promise rejection，去重后批量上报
   - 上报失败静默，绝不能反过来影响播放
   ============================================================ */
(function (w) {
  'use strict';
  var App = w.App;
  if (!App) return;

  var ENDPOINT = '/api/v4/log';
  var queue = [];
  var seen = {};
  var timer = 0;
  var MAX_MSG = 1800;

  function version() {
    var m = document.querySelector('meta[name="build"]');
    return m ? m.content : '';
  }

  function token() {
    try {
      var t = localStorage.getItem('fc3.token') || '';
      return (t && t !== 'local') ? t : '';
    } catch (e) { return ''; }
  }

  function push(level, msg, src, line) {
    try {
      msg = String(msg == null ? '' : msg);
      if (!msg || /Script error|ResizeObserver loop/.test(msg)) return;
      var key = msg.slice(0, 200);
      var now = Date.now();
      if (seen[key] && now - seen[key] < 60000) return; /* 同类错误 1 分钟只报一次 */
      seen[key] = now;
      if (msg.length > MAX_MSG) msg = msg.slice(0, MAX_MSG);
      queue.push({
        level: level, msg: msg, src: src || '', line: line || 0,
        ver: version(), ts: now
      });
      if (queue.length >= 8) flush(false);
      else schedule();
    } catch (e) {}
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(function () { timer = 0; flush(false); }, 12000);
  }

  function flush(keepalive) {
    if (!queue.length) return;
    if (!App.relay || !App.relay()) return;
    var batch = queue.splice(0, 20);
    var headers = { 'Content-Type': 'application/json' };
    var gw = App.CFG && App.CFG.relayToken;
    if (gw) headers.Authorization = 'Bearer ' + gw;
    var tk = token();
    if (tk) headers['X-Token'] = tk;
    try {
      fetch(App.relay() + ENDPOINT, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({ logs: batch }),
        keepalive: !!keepalive,
        credentials: 'omit'
      }).catch(function () {
        /* 失败就丢弃，不回填，避免弱网下堆积 */
      });
    } catch (e) {}
  }

  w.addEventListener('error', function (e) {
    push('error', (e.message || 'error') + (e.error && e.error.stack ? '\n' + e.error.stack : ''),
      e.filename, e.lineno);
  }, true);

  w.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    push('error', 'unhandledrejection: ' + ((r && (r.stack || r.message)) || String(r)));
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flush(true);
  });

  w.LiuLog = { push: push, flush: flush };
})(window);
