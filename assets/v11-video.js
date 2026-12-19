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

  var lightCanvas = document.createElement('canvas');
  lightCanvas.className = 'v11-flow-cv';
  lightCanvas.setAttribute('aria-hidden', 'true');
  var flowHost = document.getElementById('pWash') || player;
  flowHost.appendChild(lightCanvas);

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

  /* 实时光束引擎：全部由 Canvas 每帧绘制，不使用光束图片或静态渐变贴图。 */
  var LightEngine = (function () {
    if (!lightCanvas || !lightCanvas.getContext) return null;
    var ctx = lightCanvas.getContext('2d');
    if (!ctx) return null;

    var W = 0, H = 0, dpr = 1, raf = 0, startAt = 0, lastDraw = 0;
    var energy = 0.28, energyAvg = 0.28, flash = 0;
    var beams = [], dust = [];
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function rand(a, b) { return a + Math.random() * (b - a); }

    function seed() {
      var narrow = W < 620;
      var count = narrow ? 6 : 9;
      beams = [];
      for (var i = 0; i < count; i++) {
        beams.push({
          x: (i + 0.5) / count + rand(-0.035, 0.035),
          angle: rand(-0.34, 0.34),
          sweep: rand(0.08, 0.24),
          speed: rand(0.42, 0.92),
          phase: rand(0, Math.PI * 2),
          width: rand(narrow ? 82 : 120, narrow ? 150 : 245),
          top: rand(5, 11),
          alpha: rand(0.62, 1)
        });
      }
      dust = [];
      for (var d = 0; d < (narrow ? 34 : 62); d++) {
        dust.push({
          x: Math.random(), y: Math.random(),
          r: rand(0.45, 1.5), vy: rand(0.008, 0.032),
          ph: rand(0, Math.PI * 2), a: rand(0.05, 0.22)
        });
      }
    }

    function resize() {
      var parent = lightCanvas.parentElement;
      if (!parent) return;
      var r = parent.getBoundingClientRect();
      var nw = Math.max(1, r.width), nh = Math.max(1, r.height);
      if (Math.abs(nw - W) < 1 && Math.abs(nh - H) < 1 && lightCanvas.width) return;
      W = nw; H = nh;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      lightCanvas.width = Math.round(W * dpr);
      lightCanvas.height = Math.round(H * dpr);
      lightCanvas.style.width = W + 'px';
      lightCanvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    }

    function readEnergy(t) {
      var e = 0, real = false;
      try {
        var info = getAnalyserData();
        if (info) {
          var sm = sampleBins(info);
          if (sm && sm.max > 0.03) {
            e = sm.avg;
            real = true;
            readEnergy.bars = sm.bars;
          }
        }
      } catch (err) {}

      if (!real) {
        e = 0.27 +
          0.15 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.65), 3) +
          0.055 * Math.sin(t * 9.4) * Math.sin(t * 3.1);
        var pseudo = [];
        for (var pi = 0; pi < 64; pi++) {
          pseudo.push(0.22 + 0.52 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.4 + pi * 0.43), 2.2));
        }
        readEnergy.bars = pseudo;
      }
      energy += (e - energy) * (e > energy ? 0.30 : 0.12);
      energyAvg += ((real ? e : 0.31) - energyAvg) * 0.035;
      if (e > energyAvg * 1.22 + 0.055) flash = Math.min(1, flash + 0.58);
      flash *= 0.90;
      return Math.max(0, Math.min(1, energy * 0.92 + flash * 0.22));
    }

    function themeColor(name, fallback) {
      var raw = '';
      try { raw = getComputedStyle(player).getPropertyValue(name) || ''; } catch (e) {}
      var hex = raw.match(/#([0-9a-f]{3}|[0-9a-f]{6})/i);
      if (hex) {
        var h = hex[1];
        if (h.length === 3) h = h.split('').map(function (x) { return x + x; }).join('');
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
      }
      var nums = raw.match(/\d+/g);
      if (nums && nums.length >= 3) return [Number(nums[0]), Number(nums[1]), Number(nums[2])];
      return fallback;
    }

    function rgba(c, a) {
      return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')';
    }

    function coverCenter() {
      var host = lightCanvas.parentElement || player;
      var hr = host.getBoundingClientRect();
      var art = document.getElementById('pArt');
      if (art) {
        var r = art.getBoundingClientRect();
        var visible = r.width > 24 && r.height > 24 && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;
        if (visible) {
          return {
            x: r.left - hr.left + r.width / 2,
            y: r.top - hr.top + r.height / 2,
            r: Math.max(r.width, r.height) * 0.62,
            visible: true
          };
        }
      }
      return { x: W / 2, y: H * 0.22, r: Math.min(W, H) * 0.16, visible: false };
    }

    function drawLiquidWaves(t, e, env, c1, c2) {
      var rows = W < 820 ? 4 : 3;
      for (var row = 0; row < rows; row++) {
        var baseY = H * (0.20 + row * 0.19);
        var amp = (14 + 22 * e) * (W < 820 ? 1 : 1.25);
        ctx.beginPath();
        for (var x = -30; x <= W + 30; x += 26) {
          var y = baseY +
            Math.sin(x * 0.0075 + t * (1.05 + row * 0.13) + row * 1.9) * amp +
            Math.sin(x * 0.017 - t * 1.7 + row) * amp * 0.28;
          if (x === -30) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        var g = ctx.createLinearGradient(0, 0, W, 0);
        var col = row % 2 ? c1 : c2;
        g.addColorStop(0, rgba(col, 0));
        g.addColorStop(0.22, rgba(col, 0.16 * env));
        g.addColorStop(0.5, 'rgba(255,255,255,' + (0.19 * env * (0.55 + e)).toFixed(3) + ')');
        g.addColorStop(0.78, rgba(col, 0.16 * env));
        g.addColorStop(1, rgba(col, 0));
        ctx.strokeStyle = g;
        ctx.lineWidth = (1.25 + row * 0.5) * (0.7 + e * 0.7);
        ctx.stroke();
      }
    }

    function draw(now) {
      if (!player.classList.contains('v11-climax')) { stop(); return; }
      raf = requestAnimationFrame(draw);
      if (now - lastDraw < 16) return;
      lastDraw = now;

      resize();
      if (!W || !H) return;
      var t = (now - startAt) / 1000;
      if (t > 5.2) { stop(); return; }
      var e = readEnergy(t);
      var env = Math.min(1, t / 0.55, (5 - t) / 0.75);
      env = Math.max(0, env);
      var c1 = themeColor('--c1', [92, 132, 255]);
      var c2 = themeColor('--c2', [72, 220, 214]);

      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';

      /* 低饱和专辑色液态光晕，缓慢漂移并随能量呼吸。 */
      for (var i = 0; i < 5; i++) {
        var col = i % 2 ? c1 : c2;
        var bx = W * (0.18 + 0.64 * (0.5 + 0.5 * Math.sin(t * 0.22 + i * 1.71)));
        var by = H * (0.20 + 0.60 * (0.5 + 0.5 * Math.cos(t * 0.18 + i * 2.13)));
        var br = Math.min(W, H) * (0.30 + 0.10 * e + 0.035 * Math.sin(t * 1.4 + i));
        var bg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        bg.addColorStop(0, rgba(col, (0.13 + 0.12 * e) * env));
        bg.addColorStop(0.48, rgba(col, 0.06 * env));
        bg.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
      }

      var cc = coverCenter();

      if (cc.visible) {
        var baseR = cc.r * (1.02 + 0.025 * e);

        /* 封面外圈扩散涟漪。 */
        for (var k = 0; k < 4; k++) {
          var age = (t * (0.30 + 0.20 * e) + k / 4) % 1;
          var rr = baseR * (1 + age * (W < 820 ? 0.72 : 1.05));
          var alpha = (1 - age) * (0.10 + 0.24 * e) * env;
          ctx.beginPath();
          ctx.arc(cc.x, cc.y, rr, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255,255,255,' + alpha.toFixed(3) + ')';
          ctx.lineWidth = 1.1 + 2.2 * (1 - age);
          ctx.stroke();
        }

        /* 环形频谱：真实频域不可用时使用平滑律动兜底。 */
        var bars = readEnergy.bars;
        var N = 72;
        ctx.save();
        ctx.translate(cc.x, cc.y);
        ctx.rotate(t * 0.055);
        for (var b = 0; b < N; b++) {
          var v = bars && bars.length ? bars[Math.floor(b / N * bars.length)] : 0.35;
          v = Math.max(0.08, Math.min(1, v * (0.75 + e * 0.7)));
          var a0 = b / N * Math.PI * 2;
          var inner = baseR + 12;
          var outer = inner + 5 + v * (W < 820 ? 18 : 27);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
          ctx.lineTo(Math.cos(a0) * outer, Math.sin(a0) * outer);
          ctx.strokeStyle = 'rgba(255,255,255,' + ((0.16 + 0.34 * v) * env).toFixed(3) + ')';
          ctx.lineWidth = W < 820 ? 1.25 : 1.65;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        ctx.restore();

        /* 两圈反向流动的弧形高光。 */
        for (var j = 0; j < 2; j++) {
          var ar = baseR + 42 + j * 20;
          var start = t * (j ? -0.42 : 0.34) + j * 1.7;
          ctx.beginPath();
          ctx.arc(cc.x, cc.y, ar, start, start + Math.PI * (1.05 + 0.25 * e));
          ctx.strokeStyle = 'rgba(255,255,255,' + ((0.10 + 0.16 * e) * env).toFixed(3) + ')';
          ctx.lineWidth = 2.2 + j;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      } else {
        drawLiquidWaves(t, e, env, c1, c2);
      }

      ctx.globalCompositeOperation = 'source-over';
    }

    function start() {
      if (reduced) return;
      resize();
      if (raf) cancelAnimationFrame(raf);
      startAt = performance.now();
      lastDraw = 0;
      energy = 0.28; energyAvg = 0.28; flash = 0;
      raf = requestAnimationFrame(draw);
    }

    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (ctx && W && H) ctx.clearRect(0, 0, W, H);
    }

    window.addEventListener('resize', function () { if (raf) resize(); });
    return { start: start, stop: stop };
  })();

  function triggerClimax(force) {
    if (!energyEnabled()) return;
    if (!player.classList.contains('on')) return;
    var now = Date.now();
    if (!force && now - lastClimax < 12000) return;
    lastClimax = now;
    player.classList.remove('v11-climax');
    if (LightEngine) LightEngine.stop();
    void player.offsetWidth;
    player.classList.add('v11-climax');
    if (LightEngine) LightEngine.start();
    clearTimeout(climaxTimer);
    climaxTimer = setTimeout(function () {
      player.classList.remove('v11-climax');
      if (LightEngine) setTimeout(function () { LightEngine.stop(); }, 420);
    }, 5000);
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
      if (LightEngine) LightEngine.stop();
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
