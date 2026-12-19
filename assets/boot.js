/* 流体云 V5 开场：粒子漩涡 → 音环 → 坍缩光爆 */
(function () {
  var sp = document.getElementById('splash');
  if (!sp) return;
  if (sp.__v5done) return;
  sp.__v5done = false;

  /* 本会话内已经看过一次（点了跳过/刚播完）就不再挡一轮 */
  var seen = false;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;

  var cv = sp.querySelector('canvas');
  var ctx = cv ? cv.getContext('2d', { alpha: true }) : null;
  var W = 0, H = 0, DPR = 1, CX = 0, CY = 0;
  var parts = [], n = 0, t0 = 0, raf = 0, killed = false;

  function size() {
    if (!ctx) return;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = sp.clientWidth || window.innerWidth;
    H = sp.clientHeight || window.innerHeight;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    CX = W / 2; CY = H * 0.46;
  }

  var PAL = [
    [124, 140, 255],   /* indigo */
    [96, 190, 255],    /* sky */
    [63, 216, 201],    /* teal */
    [206, 216, 255]    /* near white */
  ];

  function build() {
    var area = W * H;
    n = Math.round(Math.min(1500, Math.max(620, area / 1500)));
    if (reduce) n = Math.min(n, 300);
    parts = new Array(n);
    for (var i = 0; i < n; i++) {
      var layer = i % 3;
      var ang = (i % 3) * (2.0944) + (Math.random() - 0.5) * 0.52;
      parts[i] = {
        a: ang,
        arm: ang,
        r0: 200 + Math.random() * Math.max(W, H) * 0.85,
        sp: (0.35 + Math.random() * 0.85) * (i % 2 ? 1 : -1),
        sz: 0.55 + Math.random() * 1.15,
        pal: Math.random() < 0.5 ? 0 : (Math.random() < 0.5 ? 1 : (Math.random() < 0.6 ? 2 : 3)),
        w: Math.random() * Math.PI * 2,
        layer: layer,
        d: 0.7 + Math.random() * 0.6
      };
    }
  }

  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  /* 时间轴（毫秒） */
  var T_CONV = 980;    /* 汇聚 */
  var T_RING = 1750;   /* 音环呼吸 */
  var T_CRUSH = 2140;  /* 坍缩 */
  var T_FLASH = 2280;

  function draw(now) {
    if (!ctx) return;
    var t = now - t0;
    var p = Math.min(1, t / T_CONV);

    /* 拖尾：半透明覆盖而不是清屏 */
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(4,5,10,' + (t < 60 ? 1 : 0.24) + ')';
    ctx.fillRect(0, 0, W, H);

    var ringBase = Math.min(W, H) * 0.185;
    var crush = t > T_RING ? Math.min(1, (t - T_RING) / (T_CRUSH - T_RING)) : 0;
    var cu = ease(crush);
    var globalA = Math.min(1, t / 300);

    /* 扩散声波环 */
    ctx.globalCompositeOperation = 'lighter';
    for (var k = 0; k < 3; k++) {
      var wave = ((t * 0.16 + k * 300) % 900) / 900;
      var wr = (0.06 + wave * 0.95) * Math.min(W, H) * 0.62;
      ctx.globalAlpha = (1 - wave) * 0.13 * globalA;
      ctx.strokeStyle = k === 1 ? 'rgba(63,216,201,1)' : 'rgba(124,140,255,1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(CX, CY, wr, 0, 6.2832);
      ctx.stroke();
    }

    for (var i = 0; i < n; i++) {
      var q = parts[i];
      /* 螺旋臂：半径越小缠得越紧 */
      var ring = ringBase + q.layer * ringBase * 0.40 + Math.sin(t * 0.0044 + q.w) * 8 * (1 - cu);
      var rr = q.r0 + (ring - q.r0) * ease(Math.min(1, p * (0.6 + q.d * 0.55)));
      rr *= (1 - cu * 0.95);
      rr += Math.sin(t * 0.0065 + q.w * 2.4) * (2 + q.layer * 1.4) * (1 - cu * 0.7);

      var ang = q.arm + t * 0.00048 * q.sp * (1 + cu * 1.4) + Math.log(Math.max(56, rr)) * 1.42;

      var x = CX + Math.cos(ang) * rr;
      var y = CY + Math.sin(ang) * rr * 0.80 + Math.sin(t * 0.0016 + ang) * 5 * (1 - cu);

      /* 中心留空，别糊住品牌字 */
      var near = rr < 168 ? Math.max(0, (rr - 54) / 122) : 1;
      var al = globalA * (0.30 + 0.66 * ease(p)) * (1 - cu * 0.3) * (0.18 + 0.82 * near);
      var sz = q.sz * (1 + (1 - p) * 0.75) * (1 - cu * 0.45);
      var c = PAL[q.pal];

      ctx.globalAlpha = Math.max(0, Math.min(1, al * (0.62 + 0.38 * Math.sin(t * 0.0032 + q.w))));
      ctx.fillStyle = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
      ctx.beginPath();
      ctx.arc(x, y, sz, 0, 6.2832);
      ctx.fill();

      /* 沿螺旋拉出细尾迹 */
      if (i % 7 === 0 && p > 0.2) {
        var a2 = ang - 0.075;
        var r2 = rr * 1.028;
        ctx.globalAlpha *= 0.30;
        ctx.strokeStyle = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
        ctx.lineWidth = sz * 0.62;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(CX + Math.cos(a2) * r2, CY + Math.sin(a2) * r2 * 0.80);
        ctx.stroke();
      }
    }

    /* 中心内核辉光 */
    var coreR = (6 + 14 * (1 - p) + cu * 30) * DPR;
    var g = ctx.createRadialGradient(CX, CY, 0, CX, CY, coreR);
    g.addColorStop(0, 'rgba(255,255,255,' + (0.20 + 0.5 * cu) + ')');
    g.addColorStop(0.42, 'rgba(140,160,255,' + (0.10 + 0.3 * cu) + ')');
    g.addColorStop(1, 'rgba(80,100,255,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(CX, CY, coreR, 0, 6.2832);
    ctx.fill();

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    if (t >= T_FLASH) burst();
    else raf = requestAnimationFrame(draw);
  }

  function burst() {
    var fl = sp.querySelector('.b5-flash');
    if (fl) fl.classList.add('on');
    finish();
  }

  function finish() {
    if (killed) return;
    killed = true;
    sp.__v5done = true;
    cancelAnimationFrame(raf);
    sp.classList.add('gone');
    try { sessionStorage.setItem('fc5.boot', '1'); } catch (e) {}
    setTimeout(function () {
      if (sp && sp.parentNode) sp.parentNode.removeChild(sp);
    }, 700);
  }

  function start() {
    size();
    if (ctx) build();
    t0 = performance.now();
    if (ctx && !reduce) raf = requestAnimationFrame(draw);
    else {
      /* 降级：直接亮文字，1.6s 收场 */
      setTimeout(finish, 1600);
    }
    var sk = sp.querySelector('.b5-skip');
    if (sk) sk.addEventListener('click', function (e) { e.stopPropagation(); finish(); });
    sp.addEventListener('click', function (e) { if (e.target === sp) finish(); });
    /* 兜底：任何异常都不能一直盖住首页 */
    setTimeout(function () { if (!killed) finish(); }, 4200);
    window.addEventListener('resize', function () {
      if (killed) return;
      size(); build();
    });
  }

  if (seen) { finish(); return; }

  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
