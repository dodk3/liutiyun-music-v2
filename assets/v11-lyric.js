/* ============================================================
   流体云 V11 · 歌词进度引擎
   用 rAF 给当前歌词行写 --p（0~1），驱动 CSS 扫光。
   只读 DOM/data-t 与 audio.currentTime，不改播放/seek 状态。
   ============================================================ */
(function () {
  'use strict';

  var raf = 0;
  var lastEl = null;

  function offsetSec() {
    try {
      var s = JSON.parse(localStorage.getItem('fc3.lyrset') || '{}');
      return (Number(s.offset) || 0) / 1000;
    } catch (e) { return 0; }
  }

  function nextStart(el) {
    var n = el && el.nextElementSibling;
    while (n && n.dataset && n.dataset.t == null) n = n.nextElementSibling;
    if (n && n.dataset) {
      var t = parseFloat(n.dataset.t);
      if (!isNaN(t)) return t;
    }
    return NaN;
  }

  function paintAt(eff) {
    var track = document.querySelector('#lyrTrack');
    if (!track) return;
    var active = track.querySelector('.lrc-line.on');

    if (lastEl && lastEl !== active) lastEl.style.removeProperty('--p');
    lastEl = active;
    if (!active) return;

    var start = parseFloat(active.dataset.t);
    if (isNaN(start)) return;
    var end = nextStart(active);
    if (isNaN(end) || end <= start) end = start + 6.5;

    var words = active.querySelectorAll('.yrc-word');
    if (words.length) {
      /* 逐字模式：每个字按自身起止时间填充 */
      words.forEach(function (wd) {
        var wt = parseFloat(wd.dataset.wt);
        var dur = parseFloat(wd.dataset.wd) || 0.3;
        var wp = (eff - wt) / dur;
        wp = wp < 0 ? 0 : (wp > 1 ? 1 : wp);
        wd.style.setProperty('--wp', wp.toFixed(3));
      });
      active.style.removeProperty('--p');
      return;
    }

    var p = (eff - start) / (end - start);
    p = p < 0 ? 0 : (p > 1 ? 1 : p);
    active.style.setProperty('--p', p.toFixed(3));
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    var player = document.getElementById('player');
    if (!player || !player.classList.contains('on')) return;
    var au = window.App && App.audio;
    if (!au && typeof window.__v11Time !== 'function') return;
    // 暂停时也刷新一次（seek 后 currentTime 变化），rAF 本身轻量
    var t = typeof window.__v11Time === 'function'
      ? window.__v11Time()
      : (au.currentTime || 0);
    paintAt(t - offsetSec());
  }

  function start() {
    if (raf) return;
    raf = requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  /* 测试/外部手动驱动 */
  window.V11Lyr = { paintAt: paintAt };
})();
