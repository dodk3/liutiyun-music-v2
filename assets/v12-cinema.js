/* ============================================================
   V12 Cinema Entrance
   播放器出场：封面落点粒子迸发 + 电影尘埃 + 两道扩散波。
   纯 Canvas2D，无图片贴图；尊重 reduced-motion，不拦截操作。
   ============================================================ */
(function () {
  'use strict';

  var player = document.getElementById('player');
  if (!player || player.__v12Cinema) return;
  player.__v12Cinema = true;

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cv = null, ctx = null, raf = 0, dead = true;
  var startAt = 0, removeTimer = 0, fadeTimer = 0;
  var particles = [], rings = [], W = 0, H = 0, DPR = 1;
  var DURATION = 2500;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function makeGlowSprite() {
    var s = document.createElement('canvas');
    s.width = s.height = 64;
    var g = s.getContext('2d');
    var grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.18, 'rgba(232,240,255,.92)');
    grad.addColorStop(0.48, 'rgba(150,174,255,.28)');
    grad.addColorStop(1, 'rgba(120,140,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return s;
  }
  var glow = makeGlowSprite();

  function origin() {
    var el = document.getElementById('pArt');
    if (!el || el.getBoundingClientRect().width < 20) el = document.getElementById('lhArt');
    var r = el && el.getBoundingClientRect();
    var pr = player.getBoundingClientRect();
    if (r && r.width > 20) {
      return {
        x: r.left - pr.left + r.width / 2,
        y: r.top - pr.top + r.height / 2
      };
    }
    return { x: W / 2, y: H * (W >= 900 ? 0.46 : 0.38) };
  }

  function resize() {
    var r = player.getBoundingClientRect();
    W = r.width || window.innerWidth;
    H = r.height || window.innerHeight;
    DPR = Math.min(W < 720 ? 1.75 : 2, window.devicePixelRatio || 1);
    if (!cv) return;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function seed() {
    particles = [];
    rings = [];
    var o = origin();
    var area = W * H;
    var burstN = Math.round(clamp(area / 9000, 58, W >= 1000 ? 132 : 104));
    var dustN = Math.round(clamp(area / 18000, 28, 62));
    var i, a, speed, life;

    for (i = 0; i < burstN; i++) {
      a = Math.random() * Math.PI * 2;
      speed = 0.075 + Math.pow(Math.random(), 1.45) * 0.28;
      life = 680 + Math.random() * 900;
      particles.push({
        kind: 'spark',
        x: o.x + (Math.random() - .5) * 18,
        y: o.y + (Math.random() - .5) * 18,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 0.035,
        drag: 0.968 + Math.random() * 0.012,
        size: 4 + Math.random() * 9,
        life: life,
        maxLife: life,
        spin: Math.random() * Math.PI * 2,
        tw: 0.7 + Math.random() * 1.8
      });
    }

    for (i = 0; i < dustN; i++) {
      life = 1500 + Math.random() * 1300;
      particles.push({
        kind: 'dust',
        x: Math.random() * W,
        y: H * (0.25 + Math.random() * 0.85),
        vx: (Math.random() - .5) * 0.018,
        vy: -(0.012 + Math.random() * 0.04),
        size: 3 + Math.random() * 10,
        life: life,
        maxLife: life,
        ph: Math.random() * Math.PI * 2,
        tw: 0.5 + Math.random() * 1.4
      });
    }

    rings.push({ r0: Math.min(W, H) * 0.055, max: Math.min(W, H) * 0.30, life: 820, maxLife: 820, w: 1.4 });
    rings.push({ r0: Math.min(W, H) * 0.035, max: Math.min(W, H) * 0.22, life: 1040, maxLife: 1040, w: 0.9, delay: 110 });
  }

  function draw(now) {
    if (dead || !ctx) return;
    var ms = now - startAt;
    var dt = clamp(now - (draw.last || now - 16), 1, 34) / 16.667;
    draw.last = now;

    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    var o = origin();
    var i, p, t, x, y, alpha, size;

    for (i = rings.length - 1; i >= 0; i--) {
      var rg = rings[i];
      var rms = ms - (rg.delay || 0);
      if (rms < 0) continue;
      t = clamp(rms / rg.life, 0, 1);
      if (t >= 1) { rings.splice(i, 1); continue; }
      var rr = rg.r0 + (rg.max - rg.r0) * easeOutCubic(t);
      alpha = (1 - t) * 0.20;
      ctx.strokeStyle = 'rgba(226,235,255,' + alpha.toFixed(3) + ')';
      ctx.lineWidth = rg.w * (1 - t * .55);
      ctx.beginPath();
      ctx.arc(o.x, o.y, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (i = 0; i < particles.length; i++) {
      p = particles[i];
      p.life -= dt * 16.667;
      if (p.life <= 0) continue;

      if (p.kind === 'spark') {
        p.vx *= Math.pow(p.drag, dt);
        p.vy *= Math.pow(p.drag, dt);
        p.vy += 0.0009 * dt;
        p.x += p.vx * dt * 16;
        p.y += p.vy * dt * 16;
        var lifeT = p.life / p.maxLife;
        var appear = clamp((p.maxLife - p.life) / 90, 0, 1);
        alpha = appear * Math.pow(lifeT, 1.25) * 0.58 * (0.76 + 0.24 * Math.sin(ms / 90 * p.tw + p.spin));
        size = p.size * (0.55 + lifeT * 0.75);
      } else {
        p.ph += 0.012 * dt;
        p.x += (p.vx + Math.sin(p.ph) * 0.012) * dt * 16;
        p.y += p.vy * dt * 16;
        var age = 1 - p.life / p.maxLife;
        alpha = Math.sin(clamp(age, 0, 1) * Math.PI) * 0.24;
        size = p.size * (0.8 + 0.25 * Math.sin(p.ph * 1.7));
      }

      if (alpha <= 0.01) continue;
      x = p.x - size / 2;
      y = p.y - size / 2;
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.drawImage(glow, x, y, size, size);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (ms < DURATION) {
      raf = requestAnimationFrame(draw);
    } else {
      finishCanvas();
    }
  }

  function finishCanvas() {
    if (!cv) return;
    cv.classList.add('v12-fade');
    clearTimeout(removeTimer);
    removeTimer = setTimeout(removeCanvas, 520);
  }

  function removeCanvas() {
    clearTimeout(fadeTimer);
    clearTimeout(removeTimer);
    if (cv && cv.parentNode) cv.parentNode.removeChild(cv);
    cv = null;
    ctx = null;
    dead = true;
    cancelAnimationFrame(raf);
  }

  function play() {
    if (reduce) return;
    removeCanvas();
    cv = document.createElement('canvas');
    cv.className = 'v12-cine-cv';
    cv.setAttribute('aria-hidden', 'true');
    player.insertBefore(cv, player.querySelector('.p-top') || null);
    ctx = cv.getContext('2d');
    resize();
    seed();
    dead = false;
    startAt = performance.now() + 150;
    raf = requestAnimationFrame(function (now) {
      startAt = now;
      draw.last = now;
      raf = requestAnimationFrame(draw);
    });
    fadeTimer = setTimeout(finishCanvas, DURATION);
  }

  function open() {
    clearTimeout(removeTimer);
    player.classList.remove('v12-cine');
    void player.offsetWidth;
    player.classList.add('v12-cine');
    setTimeout(play, 120);
    clearTimeout(removeTimer);
    removeTimer = setTimeout(function () {
      player.classList.remove('v12-cine');
    }, 1500);
  }

  function close() {
    clearTimeout(removeTimer);
    player.classList.remove('v12-cine');
    removeCanvas();
  }

  var wasOn = player.classList.contains('on');
  new MutationObserver(function () {
    var on = player.classList.contains('on');
    if (on && !wasOn) open();
    if (!on && wasOn) close();
    wasOn = on;
  }).observe(player, { attributes: true, attributeFilter: ['class'] });

  window.addEventListener('resize', function () {
    if (!dead && cv) resize();
  });

  window.V12Cinema = { play: open };
})();
