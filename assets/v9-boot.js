/* ============================================================
   流体云 V9 开场 · 流体聚合
   散落液滴 -> 螺旋汇聚成流体球 -> 光波扩散让位首页。
   纯 Canvas2D，无外部依赖；可跳过；尊重减弱动态偏好。
   ============================================================ */
(function () {
  'use strict';
  var sp = document.getElementById('splash');
  if (!sp || sp.__v9boot) return;
  sp.__v9boot = true;

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
  var cv = sp.querySelector('.b9-cv');
  var ctx = cv ? cv.getContext('2d') : null;

  var W = 0, H = 0, DPR = 1, parts = [];
  var raf = 0, t0 = 0, dead = false;

  var CONV = 880, HOLD = 1680, END = 2240;
  var A = [125, 138, 255], B = [74, 230, 210];

  function resize() {
    if (!cv || !ctx) return;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = sp.clientWidth || window.innerWidth;
    H = sp.clientHeight || window.innerHeight;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function mix(i) {
    var t = i / parts.length;
    return 'rgb(' +
      Math.round(A[0] + (B[0] - A[0]) * t) + ',' +
      Math.round(A[1] + (B[1] - A[1]) * t) + ',' +
      Math.round(A[2] + (B[2] - A[2]) * t) + ')';
  }

  function seed() {
    parts = [];
    var n = W < 480 ? 118 : 170;
    var cx = W / 2, cy = H * 0.40;
    var R = Math.min(W, H) * 0.115;
    for (var i = 0; i < n; i++) {
      var ang = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      var rr = R * (0.55 + Math.random() * 0.75);
      // 从屏幕外/远处随机汇聚
      var ea = Math.random() * Math.PI * 2;
      var dist = Math.max(W, H) * (0.55 + Math.random() * 0.5);
      parts.push({
        tx: cx + Math.cos(ang) * rr,
        ty: cy + Math.sin(ang) * rr * 0.92,
        x: cx + Math.cos(ea) * dist,
        y: cy + Math.sin(ea) * dist,
        vx: 0, vy: 0,
        r: 1.4 + Math.random() * 2.6,
        c: mix(i),
        ph: Math.random() * Math.PI * 2,
        orbit: 0.6 + Math.random() * 1.4
      });
    }
  }

  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  function frame(now) {
    if (dead) return;
    var ms = now - t0;
    var cx = W / 2, cy = H * 0.40;
    var form = easeOut(clamp01(ms / CONV));
    var exitP = clamp01((ms - HOLD) / (END - HOLD));
    var orbR = Math.min(W, H) * 0.115 * (0.6 + 0.4 * form) * (1 + exitP * 2.6);
    var alpha = 1 - exitP;

    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    // 中心流体光晕
    if (form > 0.15 && exitP < 1) {
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, orbR * 2.5);
      var ga = 0.5 * form * alpha;
      g.addColorStop(0, 'rgba(150,160,255,' + ga + ')');
      g.addColorStop(0.45, 'rgba(90,120,240,' + (ga * 0.5) + ')');
      g.addColorStop(1, 'rgba(60,200,200,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 扩散环
    if (exitP > 0) {
      ctx.strokeStyle = 'rgba(150,200,255,' + (0.5 * (1 - exitP)) + ')';
      ctx.lineWidth = 2 * (1 - exitP) + 0.5;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR * (0.7 + exitP * 1.8), 0, Math.PI * 2);
      ctx.stroke();
    }

    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var tx = p.tx, ty = p.ty;

      // 汇聚后绕球轻微流动
      if (ms > CONV * 0.8 && exitP === 0) {
        var sw = (ms - CONV) / 1000;
        var wob = 1 + Math.sin(sw * 1.6 + p.ph) * 0.06;
        var dx = tx - cx, dy = ty - cy;
        tx = cx + dx * wob + Math.cos(sw * p.orbit + p.ph) * 2.2;
        ty = cy + dy * wob + Math.sin(sw * p.orbit + p.ph) * 2.2;
      }
      if (exitP > 0) {
        var ex = tx - cx, ey = ty - cy, el = Math.hypot(ex, ey) || 1;
        tx += (ex / el) * exitP * exitP * Math.max(W, H) * 0.5;
        ty += (ey / el) * exitP * exitP * Math.max(W, H) * 0.5;
      }

      var k = 0.045 + form * 0.05;
      p.vx += (tx - p.x) * k;
      p.vy += (ty - p.y) * k;
      p.vx *= 0.82; p.vy *= 0.82;
      p.x += p.vx; p.y += p.vy;

      ctx.globalAlpha = alpha * (0.55 + 0.45 * form);
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 - exitP * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (ms >= END) { finish(); return; }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    document.body.classList.add('b8-in');
    document.body.classList.add('v9-in');
    sp.classList.add('gone');
    try { sessionStorage.setItem('fc5.boot', '1'); } catch (e) {}
    setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 620);
  }

  function start() {
    resize();
    seed();
    t0 = performance.now();
    if (reduce || !ctx) { setTimeout(finish, 420); return; }
    raf = requestAnimationFrame(frame);

    var sk = sp.querySelector('.b9-skip');
    if (sk) sk.addEventListener('click', function (e) { e.stopPropagation(); finish(); });
    sp.addEventListener('click', function (e) { if (e.target === sp) finish(); });
    setTimeout(finish, 3800); // 兜底
    window.addEventListener('resize', function () { if (!dead) { resize(); seed(); } });
  }

  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
