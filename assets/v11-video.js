/* V11.0.2 PC 边缘频谱：
   默认用轻量模拟电平，避免为了可视化重建 MediaElement 音频链；
   如果音效/频谱模块已经挂了 AnalyserNode，则自动使用真实频域数据。 */
(function () {
  'use strict';

  var player = document.getElementById('player');
  if (!player) return;

  var BAR_COUNT = 30;
  var root = document.createElement('div');
  root.className = 'v11-edge-spectrum';
  root.setAttribute('aria-hidden', 'true');

  var bars = [];
  for (var i = 0; i < BAR_COUNT; i++) {
    var b = document.createElement('i');
    b.className = 'v11-es-bar';
    root.appendChild(b);
    bars.push(b);
  }
  player.appendChild(root);

  var levels = new Array(BAR_COUNT).fill(0.18);
  var raf = 0;
  var last = 0;

  function desktop() {
    return window.innerWidth >= 820;
  }

  function audio() {
    return window.App && App.audio ? App.audio : null;
  }

  function realFrequency(index) {
    var bus = window.LiuBus;
    if (!bus || !bus.ana || !bus.freq) return null;
    try {
      bus.ana.getByteFrequencyData(bus.freq);
      /* 左缘条是纵向排列的横向电平条，主要取低中频，避免高频长期为空。 */
      var maxBin = Math.min(bus.freq.length - 1, Math.floor(bus.freq.length * 0.62));
      var start = Math.floor(index / BAR_COUNT * maxBin);
      var end = Math.max(start + 1, Math.floor((index + 1) / BAR_COUNT * maxBin));
      var sum = 0;
      for (var k = start; k < end; k++) sum += bus.freq[k] || 0;
      return Math.max(0.08, Math.min(1, sum / (end - start) / 255));
    } catch (e) {
      return null;
    }
  }

  function simulated(index, t, playing) {
    var u = index / (BAR_COUNT - 1);
    var envelope = 0.34 + 0.66 * Math.sin(Math.PI * u);
    var waveA = 0.5 + 0.5 * Math.sin(t * 2.15 + index * 0.58);
    var waveB = 0.5 + 0.5 * Math.sin(t * 3.35 - index * 0.31 + 1.7);
    var pulse = playing ? 0.22 + 0.56 * Math.pow(waveA * 0.62 + waveB * 0.38, 1.7) : 0.08;
    return Math.max(0.08, Math.min(0.96, (0.12 + pulse) * envelope));
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!desktop() || !player.classList.contains('on')) {
      root.classList.remove('is-on');
      return;
    }
    root.classList.add('is-on');
    if (now - last < 42) return;
    last = now;

    var a = audio();
    var playing = !!(a && !a.paused && !a.ended);
    var t = now / 1000;

    for (var i = 0; i < BAR_COUNT; i++) {
      var target = realFrequency(i);
      if (target == null) target = simulated(i, t, playing);
      /* 快上慢下，形成跟手但不抽搐的电平感。 */
      var cur = levels[i];
      var next = cur + (target - cur) * (target > cur ? 0.42 : 0.16);
      levels[i] = next;
      bars[i].style.setProperty('--v', next.toFixed(3));
    }
  }

  function start() {
    if (raf) return;
    raf = requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
