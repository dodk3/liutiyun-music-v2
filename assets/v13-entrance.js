/* ============================================================
   V13 Cinematic Entrance
   播放器出场：虹膜展开、封面推进、景深粒子、声波扩散与分层入场。
   纯 Canvas2D + WAAPI/CSS，无图片贴图，不拦截操作，尊重减弱动态。
   ============================================================ */
(function () {
  'use strict';

  var player = document.getElementById('player');
  if (!player || player.__v13Entrance) return;
  player.__v13Entrance = true;

  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var DURATION = 2550;
  var CSS_HOLD = 1850;

  var layer = null;
  var cv = null;
  var ctx = null;
  var raf = 0;
  var startAt = 0;
  var lastFrame = 0;
  var active = false;
  var finished = false;
  var timers = [];
  var irisAnim = null;
  var particles = [];
  var rings = [];
  var W = 0;
  var H = 0;
  var DPR = 1;
  var glowSprite = makeGlowSprite();

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutQuint(t) { return 1 - Math.pow(1 - t, 5); }

  function later(fn, ms) {
    var id = setTimeout(fn, ms);
    timers.push(id);
    return id;
  }

  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  function makeGlowSprite() {
    var s = document.createElement('canvas');
    s.width = s.height = 96;
    var g = s.getContext('2d');
    var grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.16, 'rgba(238,243,255,.96)');
    grad.addColorStop(0.42, 'rgba(166,184,255,.30)');
    grad.addColorStop(1, 'rgba(120,140,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 96, 96);
    return s;
  }

  function accentColor() {
    var c = '';
    try { c = getComputedStyle(player).getPropertyValue('--c1').trim(); } catch (e) {}
    return c || 'hsl(224 92% 70%)';
  }

  function origin() {
    var el = document.getElementById('pArt');
    if (!el || el.getBoundingClientRect().width < 24) el = document.getElementById('lhArt');
    var r = el && el.getBoundingClientRect();
    var pr = player.getBoundingClientRect();
    if (r && r.width > 24) {
      return {
        x: r.left - pr.left + r.width / 2,
        y: r.top - pr.top + r.height / 2
      };
    }
    return { x: W / 2, y: H * (W >= 820 ? 0.43 : 0.38) };
  }

  function resize() {
    var r = player.getBoundingClientRect();
    W = r.width || window.innerWidth;
    H = r.height || window.innerHeight;
    DPR = Math.min(W < 720 ? 1.6 : 2, window.devicePixelRatio || 1);
    if (!cv || !ctx) return;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function seed() {
    particles = [];
    rings = [];

    var o = origin();
    var area = W * H;
    var minSide = Math.min(W, H);
    var burstN = Math.round(clamp(area / 10500, 54, W >= 1100 ? 128 : 96));
    var dustN = Math.round(clamp(area / 21000, 24, 54));
    var i, a, speed, life, size;

    for (i = 0; i < burstN; i++) {
      a = Math.random() * Math.PI * 2;
      speed = 0.035 + Math.pow(Math.random(), 1.35) * 0.17;
      life = 620 + Math.random() * 880;
      particles.push({
        kind: 'spark',
        x: o.x + (Math.random() - 0.5) * 22,
        y: o.y + (Math.random() - 0.5) * 22,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 0.025,
        drag: 0.965 + Math.random() * 0.014,
        size: 5 + Math.random() * 11,
        life: life,
        maxLife: life,
        spin: Math.random() * Math.PI * 2,
        tw: 0.8 + Math.random() * 1.9
      });
    }

    for (i = 0; i < dustN; i++) {
      life = 1450 + Math.random() * 1050;
      size = 4 + Math.random() * 13;
      particles.push({
        kind: 'dust',
        x: Math.random() * W,
        y: H * (0.18 + Math.random() * 0.9),
        vx: (Math.random() - 0.5) * 0.012,
        vy: -(0.008 + Math.random() * 0.032),
        size: size,
        life: life,
        maxLife: life,
        ph: Math.random() * Math.PI * 2,
        tw: 0.5 + Math.random() * 1.3
      });
    }

    rings.push({ delay: 110, r0: minSide * 0.055, max: minSide * 0.34, life: 820, maxLife: 820, w: 1.7 });
    rings.push({ delay: 230, r0: minSide * 0.04, max: minSide * 0.48, life: 980, maxLife: 980, w: 1.1 });
    rings.push({ delay: 360, r0: minSide * 0.025, max: minSide * 0.62, life: 1120, maxLife: 1120, w: 0.72 });
  }

  function draw(now) {
    if (!active || !ctx) return;
    var ms = now - startAt;
    var dtMs = clamp(now - (lastFrame || now - 16.7), 1, 34);
    var dt = dtMs / 16.667;
    lastFrame = now;

    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    var o = origin();
    var color = accentColor();
    var i, p, t, rr, alpha, x, y, size;

    /* 开场中心柔光 */
    if (ms < 760) {
      t = clamp(ms / 760, 0, 1);
      rr = Math.min(W, H) * (0.18 + easeOutCubic(t) * 0.42);
      alpha = (1 - t) * 0.22;
      var flash = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, rr);
      flash.addColorStop(0, 'rgba(255,255,255,' + alpha.toFixed(3) + ')');
      flash.addColorStop(0.34, 'rgba(190,205,255,' + (alpha * 0.55).toFixed(3) + ')');
      flash.addColorStop(1, 'rgba(140,160,255,0)');
      ctx.fillStyle = flash;
      ctx.fillRect(0, 0, W, H);
    }

    /* 声波环 */
    for (i = rings.length - 1; i >= 0; i--) {
      var rg = rings[i];
      var rms = ms - rg.delay;
      if (rms < 0) continue;
      t = clamp(rms / rg.life, 0, 1);
      if (t >= 1) { rings.splice(i, 1); continue; }
      rr = rg.r0 + (rg.max - rg.r0) * easeOutQuint(t);
      alpha = (1 - t) * (i === 0 ? 0.34 : 0.20);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = i === 0 ? 'rgba(255,255,255,.95)' : color;
      ctx.lineWidth = rg.w * (1 - t * 0.55);
      ctx.beginPath();
      ctx.arc(o.x, o.y, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    /* 粒子 */
    for (i = 0; i < particles.length; i++) {
      p = particles[i];
      p.life -= dtMs;
      if (p.life <= 0) continue;

      var lifeT = clamp(p.life / p.maxLife, 0, 1);
      if (p.kind === 'spark') {
        p.vx *= Math.pow(p.drag, dt);
        p.vy *= Math.pow(p.drag, dt);
        p.vy += 0.00016 * dtMs;
        p.x += p.vx * dtMs;
        p.y += p.vy * dtMs;
        var appear = clamp((p.maxLife - p.life) / 80, 0, 1);
        alpha = appear * Math.pow(lifeT, 1.18) * 0.62 *
          (0.74 + 0.26 * Math.sin(ms / 82 * p.tw + p.spin));
        size = p.size * (0.52 + lifeT * 0.78);
      } else {
        p.ph += 0.011 * dt;
        p.x += (p.vx + Math.sin(p.ph) * 0.010) * dtMs;
        p.y += p.vy * dtMs;
        var age = 1 - lifeT;
        alpha = Math.sin(clamp(age, 0, 1) * Math.PI) * 0.20;
        size = p.size * (0.78 + 0.24 * Math.sin(p.ph * 1.7));
      }

      if (alpha <= 0.012) continue;
      x = p.x - size / 2;
      y = p.y - size / 2;
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.drawImage(glowSprite, x, y, size, size);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (ms < DURATION) {
      raf = requestAnimationFrame(draw);
    } else {
      finishLayer();
    }
  }

  function buildLayer() {
    removeLayer();
    layer = document.createElement('div');
    layer.className = 'v13-layer';
    layer.setAttribute('aria-hidden', 'true');

    cv = document.createElement('canvas');
    cv.className = 'v13-cv';

    var vignette = document.createElement('i');
    vignette.className = 'v13-vignette';

    layer.appendChild(cv);
    layer.appendChild(vignette);
    player.appendChild(layer);

    ctx = cv.getContext('2d');
    resize();
  }

  function playIris() {
    if (reduce || typeof player.animate !== 'function') return;
    try {
      var o = origin();
      var maxR = Math.hypot(Math.max(o.x, W - o.x), Math.max(o.y, H - o.y)) + 90;
      irisAnim = player.animate([
        { clipPath: 'circle(0px at ' + o.x + 'px ' + o.y + 'px)', offset: 0 },
        { clipPath: 'circle(' + Math.min(W, H) * 0.16 + 'px at ' + o.x + 'px ' + o.y + 'px)', offset: 0.34 },
        { clipPath: 'circle(' + maxR + 'px at ' + o.x + 'px ' + o.y + 'px)', offset: 1 }
      ], {
        duration: 1180,
        easing: 'cubic-bezier(.16,1,.3,1)',
        fill: 'both'
      });
      irisAnim.onfinish = function () {
        player.style.clipPath = '';
        irisAnim = null;
      };
      irisAnim.oncancel = function () {
        player.style.clipPath = '';
        irisAnim = null;
      };
    } catch (e) {
      player.style.clipPath = '';
    }
  }

  function startCanvas() {
    if (reduce || !cv) return;
    seed();
    active = true;
    finished = false;
    startAt = performance.now();
    lastFrame = startAt;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(draw);
    later(finishLayer, DURATION + 120);
  }

  function finishLayer() {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    if (layer) layer.classList.add('v13-out');
    later(removeLayer, 520);
  }

  function removeLayer() {
    cancelAnimationFrame(raf);
    if (irisAnim) {
      try { irisAnim.cancel(); } catch (e) {}
      irisAnim = null;
    }
    player.style.clipPath = '';
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = null;
    cv = null;
    ctx = null;
    particles = [];
    rings = [];
    active = false;
  }

  function open() {
    clearTimers();
    removeLayer();
    player.classList.remove('v13-in');
    void player.offsetWidth;
    player.classList.add('v13-in');

    if (!reduce) {
      buildLayer();
      playIris();
      later(startCanvas, 90);
    }

    later(function () { player.classList.remove('v13-in'); }, CSS_HOLD);
  }

  function close() {
    clearTimers();
    player.classList.remove('v13-in');
    removeLayer();
  }

  var wasOn = player.classList.contains('on');
  new MutationObserver(function () {
    var on = player.classList.contains('on');
    if (on && !wasOn) open();
    if (!on && wasOn) close();
    wasOn = on;
  }).observe(player, { attributes: true, attributeFilter: ['class'] });

  window.addEventListener('resize', function () {
    if (active && cv) resize();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && active) finishLayer();
  });

  window.V13Entrance = { replay: open };
})();
