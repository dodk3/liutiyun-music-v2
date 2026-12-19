/* ============================================================
   V11.3 Cinematic Boot
   粒子汇聚 + 环形声波 + 品牌揭幕。只负责启动页。
   ============================================================ */
(function () {
  'use strict';

  var sp = document.getElementById('splash');
  if (!sp || sp.__v113Boot) return;
  sp.__v113Boot = true;
  sp.classList.add('v113');

  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var cv = sp.querySelector('.b9-cv');
  var ctx = cv ? cv.getContext('2d') : null;
  var word = sp.querySelector('.b9-word');

  if (word && !word.querySelector('.v113-ch')) {
    var text = word.textContent || '流体云';
    word.textContent = '';
    Array.prototype.forEach.call(Array.from(text), function (ch) {
      var s = document.createElement('span');
      s.className = 'v113-ch';
      s.textContent = ch;
      word.appendChild(s);
    });
  }

  var W = 0, H = 0, DPR = 1;
  var particles = [];
  var raf = 0;
  var t0 = 0;
  var dead = false;
  var finished = false;

  var CONV = 1120;
  var HOLD = 2260;
  var END = 2860;
  var A = [139, 151, 255];
  var B = [63, 224, 207];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function clamp01(v) { return clamp(v, 0, 1); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutQuint(t) { return 1 - Math.pow(1 - t, 5); }

  function resize() {
    if (!cv || !ctx) return;
    W = sp.clientWidth || window.innerWidth;
    H = sp.clientHeight || window.innerHeight;
    DPR = Math.min(W < 720 ? 1.75 : 2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function colorAt(t, alpha) {
    var r = Math.round(A[0] + (B[0] - A[0]) * t);
    var g = Math.round(A[1] + (B[1] - A[1]) * t);
    var b = Math.round(A[2] + (B[2] - A[2]) * t);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  function seed() {
    particles = [];
    var n = W < 480 ? 118 : 176;
    var cx = W / 2;
    var cy = H * 0.40;
    var R = Math.min(W, H) * 0.112;

    for (var i = 0; i < n; i++) {
      var ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
      var rr = R * (0.72 + Math.random() * 0.52);
      var startAng = Math.random() * Math.PI * 2;
      var dist = Math.max(W, H) * (0.48 + Math.random() * 0.58);
      particles.push({
        tx: cx + Math.cos(ang) * rr,
        ty: cy + Math.sin(ang) * rr * 0.92,
        x: cx + Math.cos(startAng) * dist,
        y: cy + Math.sin(startAng) * dist,
        vx: 0,
        vy: 0,
        r: 1.3 + Math.random() * 2.7,
        t: i / n,
        ph: Math.random() * Math.PI * 2,
        orbit: 0.55 + Math.random() * 1.25
      });
    }
  }

  function drawSpectrum(cx, cy, radius, form, ms, exitP) {
    var bars = W < 480 ? 56 : 84;
    var alpha = form * (1 - exitP) * 0.58;
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.lineCap = 'round';
    for (var i = 0; i < bars; i++) {
      var a = (i / bars) * Math.PI * 2 - Math.PI / 2;
      var wave =
        Math.sin(ms / 260 + i * 0.42) * 0.5 +
        Math.sin(ms / 170 + i * 0.17) * 0.32 +
        Math.sin(ms / 410 + i * 0.71) * 0.18;
      wave = Math.abs(wave);
      var len = (5 + wave * Math.min(W, H) * 0.030) * form;
      var r1 = radius * (1.42 + exitP * 0.35);
      var r2 = r1 + len * (1 + exitP * 0.8);
      var x1 = cx + Math.cos(a) * r1;
      var y1 = cy + Math.sin(a) * r1;
      var x2 = cx + Math.cos(a) * r2;
      var y2 = cy + Math.sin(a) * r2;

      ctx.strokeStyle = colorAt(i / bars, alpha * (0.45 + wave * 0.55));
      ctx.lineWidth = W < 480 ? 1.4 : 1.8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function frame(now) {
    if (dead || !ctx) return;
    var ms = now - t0;
    var cx = W / 2;
    var cy = H * 0.40;
    var form = easeOutCubic(clamp01(ms / CONV));
    var exitP = easeOutQuint(clamp01((ms - HOLD) / (END - HOLD)));
    var R = Math.min(W, H) * 0.112;
    var alpha = 1 - exitP;

    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    var glowR = R * (2.35 + exitP * 1.8);
    var glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR);
    glow.addColorStop(0, 'rgba(154, 166, 255,' + (0.34 * form * alpha).toFixed(3) + ')');
    glow.addColorStop(0.42, 'rgba(91, 122, 244,' + (0.16 * form * alpha).toFixed(3) + ')');
    glow.addColorStop(1, 'rgba(63, 224, 207, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalAlpha = 0.72 * form * alpha;
    ctx.strokeStyle = colorAt(0.62, 0.52);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, R * (1.24 + exitP * 0.5), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * form);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.beginPath();
    ctx.arc(cx, cy, R * (1.72 + exitP * 0.7), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawSpectrum(cx, cy, R, form, ms, exitP);

    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var tx = p.tx;
      var ty = p.ty;

      if (ms > CONV * 0.78 && exitP === 0) {
        var sec = (ms - CONV) / 1000;
        var dx = tx - cx;
        var dy = ty - cy;
        var wob = 1 + Math.sin(sec * 1.55 + p.ph) * 0.055;
        tx = cx + dx * wob + Math.cos(sec * p.orbit + p.ph) * 2.1;
        ty = cy + dy * wob + Math.sin(sec * p.orbit + p.ph) * 2.1;
      }

      if (exitP > 0) {
        var ex = tx - cx;
        var ey = ty - cy;
        var el = Math.hypot(ex, ey) || 1;
        var push = exitP * exitP * Math.max(W, H) * 0.52;
        tx += (ex / el) * push;
        ty += (ey / el) * push;
      }

      var spring = 0.045 + form * 0.052;
      p.vx += (tx - p.x) * spring;
      p.vy += (ty - p.y) * spring;
      p.vx *= 0.82;
      p.vy *= 0.82;
      p.x += p.vx;
      p.y += p.vy;

      var twinkle = 0.72 + 0.28 * Math.sin(ms / 120 + p.ph);
      ctx.globalAlpha = alpha * (0.48 + 0.52 * form) * twinkle;
      ctx.fillStyle = colorAt(p.t, 1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 - exitP * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (ms >= END) {
      finish();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (finished) return;
    finished = true;
    dead = true;
    cancelAnimationFrame(raf);

    document.body.classList.add('b8-in');
    document.body.classList.add('v9-in');
    sp.classList.add('gone');

    try { sessionStorage.setItem('fc5.boot', '1'); } catch (e) {}
    setTimeout(function () {
      if (sp.parentNode) sp.parentNode.removeChild(sp);
    }, 680);
  }

  function start() {
    resize();

    if (reduce || !ctx) {
      setTimeout(finish, 520);
    } else {
      seed();
      t0 = performance.now();
      raf = requestAnimationFrame(frame);
      setTimeout(finish, 4300);
    }

    var skip = sp.querySelector('.b9-skip');
    if (skip) {
      skip.addEventListener('click', function (e) {
        e.stopPropagation();
        finish();
      });
    }

    sp.addEventListener('click', function (e) {
      if (e.target === sp) finish();
    });

    window.addEventListener('resize', function () {
      if (dead) return;
      resize();
      seed();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
