/* V11.1 播放器增强：
   1. PC 左缘频谱优先用 captureStream/Analyser 对齐真实声音，失败再平滑模拟；
   2. “活力四射”高潮灯光：歌词重复段/时长经验点触发，持续 5s 后消失；
   3. 单曲循环遍数浮层；
   4. 切歌/歌词过渡的 GPU 合成优化。 */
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
    var bar = document.createElement('i');
    bar.className = 'v11-es-bar';
    root.appendChild(bar);
    bars.push(bar);
  }
  player.appendChild(root);

  var fxLayer = document.createElement('div');
  fxLayer.className = 'v11-fx-layer';
  fxLayer.setAttribute('aria-hidden', 'true');
  for (var p = 0; p < 9; p++) {
    var beam = document.createElement('i');
    beam.className = 'v11-fx-beam';
    beam.style.setProperty('--x', (4 + p * 11.5 + (Math.random() * 5 - 2.5)).toFixed(1) + '%');
    beam.style.setProperty('--w', (130 + Math.random() * 150).toFixed(0) + 'px');
    beam.style.setProperty('--a', (-24 + Math.random() * 48).toFixed(1) + 'deg');
    beam.style.setProperty('--sw', (7 + Math.random() * 13).toFixed(1) + 'deg');
    beam.style.setProperty('--d', (1.7 + Math.random() * 1.5).toFixed(2) + 's');
    beam.style.setProperty('--delay', (-Math.random() * 2.2).toFixed(2) + 's');
    beam.style.setProperty('--o', (0.58 + Math.random() * 0.34).toFixed(2));
    fxLayer.appendChild(beam);
  }
  var slideLyr = document.getElementById('slideLyr');
  if (slideLyr) slideLyr.appendChild(fxLayer);

  var levels = new Array(BAR_COUNT).fill(0.16);
  var raf = 0;
  var lastFrame = 0;
  var lastAnalyse = 0;
  var audioCtx = null;
  var analyser = null;
  var freqData = null;
  var captureTried = false;
  var realSignal = false;

  var lastClimax = 0;
  var climaxTimer = 0;
  var currentSongKey = '';

  /* 高潮时间点：歌词重复段优先，无歌词时使用时长经验点。 */
  var highlightTimes = [];
  var highlightFired = [];
  var computedKey = '';
  var lastTime = 0;
  var duration = 0;

  function desktop() { return window.innerWidth >= 820; }
  function audio() { return window.App && App.audio ? App.audio : null; }
  function energyEnabled() {
    try { return localStorage.getItem('fc3.v11.energy') !== '0'; } catch (e) { return true; }
  }

  function ensureCapture() {
    if (captureTried || analyser) return;
    var a = audio();
    if (!a) return;
    captureTried = true;
    try {
      var stream = null;
      if (a.captureStream) stream = a.captureStream();
      else if (a.mozCaptureStream) stream = a.mozCaptureStream();
      if (!stream || !stream.getAudioTracks || !stream.getAudioTracks().length) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      var src = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.78;
      analyser.minDecibels = -88;
      analyser.maxDecibels = -18;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      src.connect(analyser);
      if (audioCtx.state === 'suspended' && !a.paused) audioCtx.resume().catch(function () {});
    } catch (e) {
      audioCtx = null; analyser = null; freqData = null;
    }
  }

  function getAnalyserData() {
    var a = audio();
    if (!a || a.paused || a.ended) return null;

    /* 音效/旧频谱模块已经建过 AnalyserNode 时直接复用。 */
    var bus = window.LiuBus;
    if (bus && bus.ana && bus.freq) {
      try {
        bus.ana.getByteFrequencyData(bus.freq);
        return {
          data: bus.freq,
          bins: bus.ana.frequencyBinCount,
          sampleRate: (bus.ctx && bus.ctx.sampleRate) || 44100,
          fftSize: bus.ana.fftSize
        };
      } catch (e) {}
    }

    ensureCapture();
    if (analyser && freqData) {
      try {
        analyser.getByteFrequencyData(freqData);
        return {
          data: freqData,
          bins: analyser.frequencyBinCount,
          sampleRate: audioCtx.sampleRate || 44100,
          fftSize: analyser.fftSize
        };
      } catch (e) {}
    }
    return null;
  }

  function sampleBins(info) {
    var data = info.data;
    var fft = info.fftSize || info.bins * 2;
    var sr = info.sampleRate || 44100;
    var maxHz = Math.min(14000, sr / 2 * 0.82);
    var sum = 0;
    var max = 0;
    var out = [];
    for (var i = 0; i < BAR_COUNT; i++) {
      var f0 = 42 * Math.pow(maxHz / 42, i / BAR_COUNT);
      var f1 = 42 * Math.pow(maxHz / 42, (i + 1) / BAR_COUNT);
      var b0 = Math.max(1, Math.floor(f0 * fft / sr));
      var b1 = Math.max(b0 + 1, Math.min(info.bins - 1, Math.ceil(f1 * fft / sr)));
      var v = 0;
      for (var k = b0; k < b1; k++) v += data[k] || 0;
      v = v / (b1 - b0) / 255;
      out.push(v);
      sum += v;
      if (v > max) max = v;
    }
    return { bars: out, avg: sum / BAR_COUNT, max: max };
  }

  function simulated(index, t, playing) {
    var u = index / (BAR_COUNT - 1);
    var envelope = 0.32 + 0.68 * Math.sin(Math.PI * u);
    var waveA = 0.5 + 0.5 * Math.sin(t * 2.15 + index * 0.58);
    var waveB = 0.5 + 0.5 * Math.sin(t * 3.35 - index * 0.31 + 1.7);
    var pulse = playing ? 0.20 + 0.54 * Math.pow(waveA * 0.62 + waveB * 0.38, 1.7) : 0.07;
    return Math.max(0.07, Math.min(0.95, (0.11 + pulse) * envelope));
  }

  function resetSchedule() {
    highlightTimes = [];
    highlightFired = [];
    computedKey = '';
    lastTime = 0;
  }

  function normalizeLyric(s) {
    return String(s || '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/[\s\.,!?;:'"()\[\]{}，。！？；：、“”‘’（）《》〈〉…—\-_~·]/g, '')
      .toLowerCase();
  }

  function isMetaLyric(n) {
    return !n || n.length < 3 ||
      /^(作词|作曲|编曲|制作人|监制|混音|母带|和声|吉他|贝斯|鼓|键盘|录音|出品|发行|op|sp|isrc)/.test(n);
  }

  /* 找“后面再次出现的重复歌词簇”：副歌通常是同一组歌词在中后段重复。 */
  function detectLyricHighlights(lines, dur) {
    if (!lines || lines.length < 6) return [];
    var firstAt = Object.create(null);
    var clusters = [];
    var cur = null;

    lines.forEach(function (line) {
      var t = Number(line && line.t);
      if (!isFinite(t) || t < 0) return;
      var n = normalizeLyric(line.s);
      if (isMetaLyric(n)) return;

      if (firstAt[n] != null) {
        if (t - firstAt[n] < 8) return;
        if (!cur || t - cur.end > 14) {
          cur = { start: t, end: t, texts: Object.create(null), hits: 0 };
          clusters.push(cur);
        }
        cur.end = t;
        cur.texts[n] = (cur.texts[n] || 0) + 1;
        cur.hits++;
      } else {
        firstAt[n] = t;
      }
    });

    var scored = clusters.map(function (c) {
      var distinct = Object.keys(c.texts).length;
      var pos = dur > 30 ? c.start / dur : 0.6;
      var posScore = (pos >= 0.22 && pos <= 0.9)
        ? 1 - Math.abs(pos - 0.62) / 0.55
        : 0.15;
      var score = distinct * 4 + c.hits * 1.4 + posScore * 3;
      if (c.start < 14 && dur > 70) score -= 4;
      return { t: Math.max(0, c.start - 1.1), score: score };
    }).filter(function (x) { return x.score >= 4.2; })
      .sort(function (a, b) { return b.score - a.score; });

    var picked = [];
    scored.forEach(function (x) {
      if (picked.length >= 3) return;
      if (picked.every(function (y) { return Math.abs(y - x.t) > 24; })) picked.push(x.t);
    });
    return picked.sort(function (a, b) { return a - b; });
  }

  /* 无歌词/重复段识别失败时，按常见流行曲结构给一个可靠的经验高潮点。 */
  function fallbackHighlights(dur) {
    if (!isFinite(dur) || dur < 24) return [];
    if (dur >= 150) {
      return [
        Math.max(34, dur * 0.39),
        Math.min(dur - 14, dur * 0.68)
      ].filter(function (t, i, arr) { return i === 0 || t - arr[i - 1] > 30; });
    }
    return [Math.max(14, dur * 0.58)];
  }

  function recomputeHighlights() {
    var song = window.App && App.current ? App.current() : null;
    if (!duration && song && song.dur) duration = Number(song.dur) || 0;
    var lines = window.App && App.lyric ? App.lyric() : [];
    var key = currentSongKey + '|' + (lines ? lines.length : 0) + '|' + Math.round(duration || 0);
    if (key === computedKey) return;
    computedKey = key;

    var times = detectLyricHighlights(lines, duration);
    if (!times.length) times = fallbackHighlights(duration);
    highlightTimes = times;
    highlightFired = times.map(function () { return false; });
    if (window) window.__v11Highlights = times.slice();
  }

  function triggerClimax(force) {
    if (!energyEnabled()) return;
    if (!player.classList.contains('on')) return;
    var now = Date.now();
    if (!force && now - lastClimax < 12000) return;
    lastClimax = now;
    player.classList.remove('v11-climax');
    void player.offsetWidth;
    player.classList.add('v11-climax');
    clearTimeout(climaxTimer);
    climaxTimer = setTimeout(function () { player.classList.remove('v11-climax'); }, 5000);
  }

  function onTime(payload) {
    if (!payload) return;
    var t = Number(payload.t) || 0;
    var d = Number(payload.d) || 0;
    if (d > 0) duration = d;

    if (t < lastTime - 2.5) {
      /* 手动/循环重播后退：允许后面的高潮点再触发。 */
      highlightTimes.forEach(function (h, i) { if (h > t - 1) highlightFired[i] = false; });
    }

    recomputeHighlights();
    if (energyEnabled() && player.classList.contains('on')) {
      highlightTimes.forEach(function (h, i) {
        if (highlightFired[i]) return;
        if (t >= h && t - h <= 1.15 && (lastTime <= h + 0.4 || Math.abs(t - h) < 0.55)) {
          highlightFired[i] = true;
          triggerClimax(false);
        } else if (t > h + 2.5) {
          highlightFired[i] = true;
        }
      });
    }
    lastTime = t;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!desktop() || !player.classList.contains('on')) {
      root.classList.remove('is-on');
      return;
    }
    root.classList.add('is-on');
    if (now - lastFrame < 42) return;
    lastFrame = now;

    var a = audio();
    var playing = !!(a && !a.paused && !a.ended);
    var info = playing ? getAnalyserData() : null;
    var sampled = info ? sampleBins(info) : null;
    realSignal = !!(sampled && sampled.max > 0.035);

    var t = now / 1000;
    for (var i = 0; i < BAR_COUNT; i++) {
      var target;
      if (realSignal) {
        /* 低频在下方，镜像成参考视频里的纵向阶梯；轻微增益让弱音也可见。 */
        var idx = BAR_COUNT - 1 - i;
        target = Math.max(0.08, Math.min(1, Math.pow(sampled.bars[idx] * 1.28, 0.82)));
      } else {
        target = simulated(i, t, playing);
      }
      var cur = levels[i];
      var next = cur + (target - cur) * (target > cur ? 0.46 : 0.18);
      levels[i] = next;
      bars[i].style.setProperty('--v', next.toFixed(3));
    }
  }

  function start() { if (!raf) raf = requestAnimationFrame(frame); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  if (window.App && App.on) {
    App.on('time', onTime);
    App.on('lyric', function () { recomputeHighlights(); });
    App.on('loopcount', function (e) {
      if (e && e.finished === false) {
        highlightFired = highlightTimes.map(function () { return false; });
        lastTime = 0;
      }
    });
    App.on('playing', function (on) {
      if (on) {
        ensureCapture();
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
      }
    });
    App.on('song', function (s) {
      currentSongKey = String((s && (s.id || s.name)) || '');
      duration = Number((s && s.dur) || 0);
      resetSchedule();
      player.classList.remove('v11-climax');
      clearTimeout(climaxTimer);
      lastClimax = 0;
      captureTried = false;
      analyser = null;
      freqData = null;
      audioCtx = null;
      realSignal = false;
      setTimeout(recomputeHighlights, 300);
      setTimeout(recomputeHighlights, 1800);
    });
  }

  /* ---------- 歌词设置：活力四射开关 ---------- */
  function injectEnergySwitch() {
    var pop = document.getElementById('lyrSetPop');
    if (!pop || document.getElementById('lsEnergyRow')) return;
    var row = document.createElement('div');
    row.className = 'ls-row switch';
    row.id = 'lsEnergyRow';
    row.innerHTML = '<span class="ls-label">活力四射灯光</span>' +
      '<button class="ls-test" id="lsEnergyTest" type="button">试一下</button>' +
      '<button class="ls-switch" id="lsEnergy" aria-label="高潮灯光开关"></button>';
    pop.appendChild(row);
    var sw = row.querySelector('#lsEnergy');
    var testBtn = row.querySelector('#lsEnergyTest');
    function sync() { sw.classList.toggle('on', energyEnabled()); }
    sync();
    testBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!energyEnabled()) {
        try { localStorage.setItem('fc3.v11.energy', '1'); } catch (err) {}
        sync();
      }
      triggerClimax(true);
    });
    sw.addEventListener('click', function (e) {
      e.stopPropagation();
      var next = !energyEnabled();
      try { localStorage.setItem('fc3.v11.energy', next ? '1' : '0'); } catch (err) {}
      sync();
      if (!next) player.classList.remove('v11-climax');
    });
  }
  injectEnergySwitch();
  setTimeout(injectEnergySwitch, 800);

  /* ---------- 单曲循环遍数 ---------- */
  var loopBtn = document.getElementById('btnLoop');
  if (loopBtn && window.App) {
    var loopPop = document.createElement('div');
    loopPop.className = 'v11-loop-pop';
    loopPop.innerHTML =
      '<b>单曲播放遍数</b>' +
      '<div class="v11-loop-opts">' +
      '<button data-n="0">∞ 无限</button>' +
      '<button data-n="1">1 遍</button>' +
      '<button data-n="3">3 遍</button>' +
      '<button data-n="5">5 遍</button>' +
      '<button data-n="10">10 遍</button>' +
      '</div><small>达到设定遍数后自动切下一首</small>';
    document.body.appendChild(loopPop);

    function currentLimit() { return App.S && App.S.loopLimit || 0; }
    function syncLoop() {
      var m = App.S && App.S.loop || 'seq';
      player.dataset.loop = m;
      loopBtn.dataset.limit = String(currentLimit());
      Array.prototype.forEach.call(loopPop.querySelectorAll('button'), function (b) {
        b.classList.toggle('on', Number(b.dataset.n) === currentLimit());
      });
    }
    function placePop() {
      var r = loopBtn.getBoundingClientRect();
      loopPop.style.left = Math.max(12, Math.min(window.innerWidth - 236, r.left - 78)) + 'px';
      loopPop.style.bottom = Math.max(90, window.innerHeight - r.top + 12) + 'px';
    }
    function openPop() { syncLoop(); placePop(); loopPop.classList.add('on'); }
    function closePop() { loopPop.classList.remove('on'); }

    var pressTimer = 0;
    var longFired = false;
    loopBtn.addEventListener('pointerdown', function () {
      longFired = false;
      pressTimer = setTimeout(function () {
        longFired = true;
        openPop();
        if (navigator.vibrate) navigator.vibrate(12);
      }, 480);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
      loopBtn.addEventListener(ev, function () { clearTimeout(pressTimer); });
    });
    loopBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); openPop(); });
    loopBtn.addEventListener('click', function (e) {
      if (longFired) {
        e.stopImmediatePropagation();
        e.preventDefault();
        longFired = false;
      } else {
        closePop();
      }
    }, true);
    loopBtn.addEventListener('click', function () {
      setTimeout(function () {
        if (App.S.loop === 'one') {
          try {
            if (!localStorage.getItem('fc3.loopHint')) {
              localStorage.setItem('fc3.loopHint', '1');
              if (App.toast) App.toast('长按循环按钮，可设置播放遍数');
            }
          } catch (e) {}
        }
      }, 0);
    });
    loopPop.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-n]');
      if (!b) return;
      var n = Number(b.dataset.n);
      if (App.setLoopLimit) App.setLoopLimit(n);
      if (App.S.loop !== 'one' && App.setLoop) App.setLoop('one');
      syncLoop();
      closePop();
    });
    document.addEventListener('click', function (e) {
      if (!loopPop.classList.contains('on')) return;
      if (e.target === loopBtn || loopPop.contains(e.target)) return;
      closePop();
    });
    window.addEventListener('resize', closePop);
    if (App.on) {
      App.on('loop', syncLoop);
      App.on('looplimit', syncLoop);
    }
    syncLoop();
  }
})();
