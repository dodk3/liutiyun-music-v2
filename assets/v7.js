/* ============================================================
   流体云 V7 · 增强层
   1) 快捷键 + 系统媒体控制（MediaSession）
   2) 播放稳定性：下一首预热、断流重试、缓冲感知
   3) 歌词版式三档
   4) 歌单分享卡
   5) Service Worker 离线外壳
   6) 每日推荐
   ============================================================ */
(function (w, d) {
  'use strict';
  var App = w.App;
  if (!App) return;
  var $ = function (s, r) { return (r || d).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); };
  function el(t, c) { var e = d.createElement(t); if (c) e.className = c; return e; }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function toast(m) { try { App.toast(m); } catch (e) {} }

  /* ---------------- 1. 快捷键 ---------------- */
  var Kb = (function () {
    var on = store('fc7.kb') !== '0';
    function typing(e) {
      var t = e.target;
      if (!t) return false;
      var tag = (t.tagName || '').toLowerCase();
      return tag === 'input' || tag === 'textarea' || t.isContentEditable;
    }
    function playing() { return !!document.getElementById('player') && $('#player').classList.contains('on'); }
    function openP() {
      if (playing()) return;
      var pl = $('#player');
      if (!pl) return;
      pl.classList.add('on');
      d.body.style.overflow = 'hidden';
      try { App.emit('open'); } catch (e) {}
      var cur = App.current && App.current();
      if (cur) { try { App.playAt(App.S.qi); } catch (e) {} }
    }
    function closeP() {
      $('#player').classList.remove('on');
      d.body.style.overflow = '';
    }
    function handle(e) {
      if (!on || typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      var k = e.code || '';
      var ar = App.audio;
      switch (k) {
        case 'Space':
          if (!playing()) { openP(); e.preventDefault(); return; }
          App.toggle(); e.preventDefault(); break;
        case 'ArrowRight':
          if (e.shiftKey && ar) { try { ar.currentTime = Math.min(ar.duration || 1e9, ar.currentTime + 10); } catch (x) {} }
          else App.next();
          e.preventDefault(); break;
        case 'ArrowLeft':
          if (e.shiftKey && ar) { try { ar.currentTime = Math.max(0, ar.currentTime - 10); } catch (x) {} }
          else App.prev();
          e.preventDefault(); break;
        case 'ArrowUp':
          App.setVol(Math.min(1, (App.S.vol || 0) + 0.05));
          toast('音量 ' + Math.round(App.S.vol * 100) + '%');
          e.preventDefault(); break;
        case 'ArrowDown':
          App.setVol(Math.max(0, (App.S.vol || 0) - 0.05));
          toast('音量 ' + Math.round(App.S.vol * 100) + '%');
          e.preventDefault(); break;
        case 'KeyF':
          playing() ? closeP() : openP(); e.preventDefault(); break;
        case 'KeyL': {
          var modes = [
            { k: 'seq', n: '顺序播放' },
            { k: 'one', n: '单曲循环' },
            { k: 'rand', n: '随机播放' }
          ];
          var li = 0;
          for (var mi = 0; mi < modes.length; mi++) if (modes[mi].k === App.S.loop) { li = mi; break; }
          var next2 = modes[(li + 1) % modes.length];
          App.setLoop(next2.k);
          toast(next2.n);
          e.preventDefault(); break;
        }
        case 'KeyM':
          App.setVol(App.S.vol > 0 ? 0 : 0.8);
          toast(App.S.vol > 0 ? '已静音' : '已取消静音');
          e.preventDefault(); break;
        case 'Escape':
          if (playing()) { closeP(); e.preventDefault(); }
          break;
      }
    }
    function init() { d.addEventListener('keydown', handle, true); }
    return { init: init, on: function () { return on; }, set: function (v) { on = v; store('fc7.kb', v ? '1' : '0'); } };
  })();

  /* ---------------- 1b. 系统媒体控制 ---------------- */
  var MS = (function () {
    var ms = navigator.mediaSession;
    if (!ms) return { init: function () {} };
    function abs(u) { if (!u) return ''; if (/^https?:|^data:|^blob:/.test(u)) return u; try { return new URL(u, location.href).href; } catch (e) { return u; } }
    function setMeta(s) {
      if (!s || !w.MediaMetadata) return;
      try {
        ms.metadata = new MediaMetadata({
          title: s.name || '流体云音乐',
          artist: s.artist || '',
          album: s.album || '流体云音乐',
          artwork: s.cover || s.pic ? [{ src: abs(s.cover || s.pic), sizes: '512x512', type: 'image/jpeg' }] : []
        });
      } catch (e) {}
    }
    function state() {
      try { ms.playbackState = (App.audio && !App.audio.paused && !App.audio.ended) ? 'playing' : 'paused'; } catch (e) {}
    }
    function init() {
      try {
        ms.setActionHandler('play', function () { App.audio.play(); });
        ms.setActionHandler('pause', function () { App.audio.pause(); });
        ms.setActionHandler('previoustrack', function () { App.prev(); });
        ms.setActionHandler('nexttrack', function () { App.next(); });
        ms.setActionHandler('seekbackward', function () { try { App.audio.currentTime = Math.max(0, App.audio.currentTime - 10); } catch (e) {} });
        ms.setActionHandler('seekforward', function () { try { App.audio.currentTime = App.audio.currentTime + 10; } catch (e) {} });
        ms.setActionHandler('seekto', function (e) { if (e && e.seekTime != null) { try { App.audio.currentTime = e.seekTime; } catch (x) {} } });
      } catch (e) {}
      App.on('song', function (s) { setMeta(s); state(); });
      App.on('playing', state);
      App.on('meta', function () { setMeta(App.current()); });
      var a = App.audio;
      if (a) {
        ['play', 'pause', 'ended'].forEach(function (ev) { a.addEventListener(ev, state); });
      }
    }
    return { init: init };
  })();

  /* ---------------- 2. 播放稳定性 ---------------- */
  var Stable = (function () {
    var warmed = '';
    function warmNext() {
      try {
        var S = App.S;
        if (!S || !S.queue || S.queue.length < 2) return;
        var ni = (S.qi + 1) % S.queue.length;
        var s = S.queue[ni];
        if (!s || !s.id) return;
        var key = s.id + ':' + (s.src || '');
        if (key === warmed) return;
        warmed = key;
        /* 触发一次取流，把 vkey 塞进缓存，切歌就直接命中 */
        Promise.resolve(App.songURL ? App.songURL(s) : null).catch(function () {});
      } catch (e) {}
    }
    var lastSave = 0;
    function savePos() {
      try {
        var s = App.current();
        if (!s || !a.currentTime || a.currentTime < 3) return;
        localStorage.setItem('fc7.pos', JSON.stringify({ id: s.id, src: s.src || '', t: a.currentTime, ts: Date.now() }));
      } catch (e) {}
    }
    /* 进度记忆：只恢复「上一次退出前」保存的位置，本次会话内手动重播不跳转 */
    var bootAt = Date.now();
    var restoredKey = '';
    function clearPos(id) {
      try {
        var p = JSON.parse(localStorage.getItem('fc7.pos') || 'null');
        if (p && (!id || p.id === id)) localStorage.removeItem('fc7.pos');
      } catch (e) {}
    }
    function maybeRestore(s) {
      if (!s) return;
      var key = s.id + ':' + (s.src || '');
      if (restoredKey === key) return;
      var pos = null;
      try { pos = JSON.parse(localStorage.getItem('fc7.pos') || 'null'); } catch (e) {}
      if (!pos || pos.id !== s.id || !(pos.t >= 5)) return;
      if ((pos.ts || 0) > bootAt) return; /* 本次会话存的，不恢复 */
      if (Date.now() - (pos.ts || 0) > 7 * 864e5) return;
      restoredKey = key;
      var tries = 0;
      var doSeek = function () {
        var cur = App.current();
        if (!cur || cur.id !== s.id) return;
        if (!isFinite(a.duration) || a.duration <= 0) { if (++tries < 20) setTimeout(doSeek, 300); return; }
        if (pos.t > a.duration - 12) return; /* 快听完了，从头来 */
        try { a.currentTime = pos.t; } catch (e) {}
      };
      if (a.readyState >= 1) doSeek();
      a.addEventListener('loadedmetadata', doSeek, { once: true });
      setTimeout(doSeek, 1200);
    }
    function init() {
      a = App.audio;
      if (!a) return;
      App.on('time', function (o) {
        var d = o && o.d, t = o && o.t;
        if (!d || !isFinite(d)) return;
        if (d - t <= 20) warmNext();
        if (t - lastSave > 5) { lastSave = t; savePos(); }
      });
      App.on('song', maybeRestore);
      a.addEventListener('pause', savePos);
      a.addEventListener('ended', function () {
        var s = App.current();
        if (s) clearPos(s.id);
      });
      /* 切后台回来：若被系统暂停过，恢复一次 */
      d.addEventListener('visibilitychange', function () {
        if (d.visibilityState === 'visible' && App.S && App.S.playing && a.paused && !App.S.trialEnded) {
          var p = a.play(); if (p && p.catch) p.catch(function () {});
        }
      });
      w.addEventListener('pagehide', savePos);
    }
    var a = null;
    return { init: init };
  })();

  /* ---------------- 3. 歌词版式 ---------------- */
  var Layout = (function () {
    var KEY = 'fc7.lyt';
    var cur = store(KEY) || 'center';
    var MODES = [
      { k: 'center', n: '居中' },
      { k: 'poster', n: '海报' },
      { k: 'karaoke', n: '大字' }
    ];
    function apply() {
      var tr = $('#lyrTrack');
      if (tr) tr.setAttribute('data-lyt', cur);
      $$('#v7Lyt .v7-chip').forEach(function (b) { b.classList.toggle('on', b.dataset.k === cur); });
    }
    function set(k) { cur = k; store(KEY, k); apply(); }
    function inject() {
      var pop = $('#lyrSetPop');
      if (!pop || $('#v7Lyt')) return;
      var box = el('div', 'v7-lyt'); box.id = 'v7Lyt';
      box.innerHTML = '<div class="v7-lab">版式</div><div class="v7-chips">' +
        MODES.map(function (m) { return '<button class="v7-chip" data-k="' + m.k + '">' + m.n + '</button>'; }).join('') +
        '</div>';
      pop.appendChild(box);
      box.addEventListener('click', function (e) {
        var b = e.target.closest('.v7-chip');
        if (b) set(b.dataset.k);
      });
      apply();
    }
    function init() {
      apply();
      var pop = $('#lyrSetPop');
      if (pop) {
        inject();
        new MutationObserver(inject).observe(pop, { childList: true });
      } else {
        new MutationObserver(function () {
          var p2 = $('#lyrSetPop');
          if (p2 && !p2._v7) { p2._v7 = 1; new MutationObserver(inject).observe(p2, { childList: true }); inject(); }
        }).observe(d.body, { childList: true, subtree: true });
      }
      App.on('song', function () { setTimeout(apply, 60); });
    }
    return { init: init, apply: apply, set: set, cur: function () { return cur; } };
  })();

  /* ---------------- 4. 歌单分享卡 ---------------- */
  var PlShare = (function () {
    function wrap(c, text, maxW) {
      var out = [], line = '';
      for (var i = 0; i < text.length; i++) {
        var t = line + text[i];
        if (c.measureText(t).width > maxW && line) { out.push(line); line = text[i]; }
        else line = t;
      }
      if (line) out.push(line);
      return out;
    }
    function roundRect(c, x, y, w2, h2, r) {
      c.beginPath();
      c.moveTo(x + r, y);
      c.arcTo(x + w2, y, x + w2, y + h2, r);
      c.arcTo(x + w2, y + h2, x, y + h2, r);
      c.arcTo(x, y + h2, x, y, r);
      c.arcTo(x, y, x + w2, y, r);
      c.closePath();
    }
    function loadImg(src) {
      return new Promise(function (res) {
        if (!src) return res(null);
        var im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = function () { res(im); };
        im.onerror = function () { res(null); };
        im.src = src;
      });
    }
    function open() {
      var name = ($('#dtName') || {}).textContent || '歌单';
      var coverImg = '';
      var artImg = $('#dtArtImg') || ($('#dtArt') && $('#dtArt').querySelector('img'));
      if (artImg && artImg.src) coverImg = artImg.src;
      if (!coverImg) {
        var bgEl = $('#dtBg') || $('#dtArt');
        var bg = bgEl ? (bgEl.style.backgroundImage || '') : '';
        var m = bg.match(/url\(["']?(.*?)["']?\)/);
        if (m) coverImg = m[1];
      }
      var rows = $$('#dtList .row').slice(0, 5).map(function (r) {
        var t = r.querySelector('.ri b, .row-t, .t, b');
        var s2 = r.querySelector('.ri small, .row-s, .s, small, i');
        return { name: (t ? t.textContent : '').trim(), sub: (s2 ? s2.textContent : '').trim() };
      }).filter(function (x) { return x.name; });
      var cnt = ($('#dtCount') || {}).textContent || '';

      var W = 1080, H = 1440;
      var cv = el('canvas'); cv.width = W; cv.height = H;
      var c = cv.getContext('2d');
      loadImg(coverImg).then(function (im) {
        var g = c.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, '#171c2e'); g.addColorStop(.55, '#232a49'); g.addColorStop(1, '#0e1220');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        /* 光斑 */
        [[880, 200, 520, 'rgba(126,140,255,.42)'], [140, 1240, 480, 'rgba(120,225,255,.20)']].forEach(function (b) {
          var rg = c.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
          rg.addColorStop(0, b[3]); rg.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = rg; c.beginPath(); c.arc(b[0], b[1], b[2], 0, Math.PI * 2); c.fill();
        });
        /* 封面 */
        var CZ = 500, CX = (W - CZ) / 2, CY = 110;
        c.save();
        c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 60; c.shadowOffsetY = 24;
        roundRect(c, CX, CY, CZ, CZ, 40); c.fillStyle = '#242a3d'; c.fill();
        c.restore();
        c.save();
        roundRect(c, CX, CY, CZ, CZ, 40); c.clip();
        if (im) c.drawImage(im, CX, CY, CZ, CZ);
        else { c.fillStyle = '#2b3350'; c.fill(); c.fillStyle = 'rgba(255,255,255,.22)'; c.font = '110px system-ui'; c.textAlign = 'center'; c.fillText('♪', W / 2, CY + CZ / 2 + 38); }
        c.restore();

        /* 歌单名 */
        c.textAlign = 'center';
        c.fillStyle = '#fff';
        c.font = '700 62px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
        var nl = wrap(c, name, 880);
        var ny = CY + CZ + 110;
        nl.slice(0, 2).forEach(function (l, i) { c.fillText(l, W / 2, ny + i * 76); });
        c.fillStyle = 'rgba(255,255,255,.5)';
        c.font = '400 30px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
        c.fillText(cnt || (rows.length + ' 首'), W / 2, ny + nl.slice(0, 2).length * 76 + 24);

        /* 曲目 */
        c.textAlign = 'left';
        var ly = ny + nl.slice(0, 2).length * 76 + 96;
        var NAME_FONT = '500 32px "PingFang SC",system-ui,sans-serif';
        var SUB_FONT = '400 24px "PingFang SC",system-ui,sans-serif';
        rows.slice(0, 5).forEach(function (r, i) {
          var y = ly + i * 78;
          c.fillStyle = 'rgba(255,255,255,.28)';
          c.font = '500 28px system-ui';
          c.fillText(String(i + 1).padStart(2, '0'), 120, y);
          /* 先按歌名宽度给歌手留位，避免两种字号混排时测量错位重叠 */
          c.font = SUB_FONT;
          var sub = r.sub ? wrap(c, r.sub, 260)[0] || '' : '';
          var subW = sub ? c.measureText(sub).width + 16 : 0;
          c.font = NAME_FONT;
          var nm = wrap(c, r.name, 760 - subW)[0] || '';
          c.fillStyle = 'rgba(255,255,255,.9)';
          c.fillText(nm, 186, y);
          if (sub) {
            var nameW = c.measureText(nm).width;
            c.fillStyle = 'rgba(255,255,255,.38)';
            c.font = SUB_FONT;
            c.fillText(sub, 186 + nameW + 16, y);
          }
        });

        /* 底部水印 */
        c.textAlign = 'left';
        c.fillStyle = 'rgba(255,255,255,.55)';
        c.font = '600 28px system-ui';
        c.fillText('流体云音乐', 96, H - 116);
        c.fillStyle = 'rgba(255,255,255,.3)';
        c.font = '400 24px system-ui';
        c.fillText('dodk3.github.io/tongziling  ·  @桐梓林雨季', 96, H - 76);

        show(cv);
      });
    }
    function show(cv) {
      var wrap2 = $('#v7Share');
      if (!wrap2) {
        wrap2 = el('div', 'sheet v7share'); wrap2.id = 'v7Share';
        wrap2.innerHTML = '<div class="mask" data-close></div><div class="panel"><div class="v7sh-img"><img alt=""></div>'
          + '<div class="v7sh-btns"><button class="btn-ghost" id="v7ShSave">保存图片</button>'
          + '<button class="btn-primary" id="v7ShShare">分享</button>'
          + '<button class="btn-ghost" data-close>关闭</button></div></div>';
        d.body.appendChild(wrap2);
        wrap2.addEventListener('click', function (e) {
          if (e.target.hasAttribute('data-close')) wrap2.classList.remove('on');
        });
      }
      var img = wrap2.querySelector('img');
      var url = cv.toDataURL('image/png');
      img.src = url;
      wrap2.classList.add('on');
      wrap2.querySelector('#v7ShSave').onclick = function () {
        var a = el('a'); a.href = url; a.download = '流体云歌单-' + Date.now() + '.png'; a.click();
        toast('已保存到下载');
      };
      wrap2.querySelector('#v7ShShare').onclick = function () {
        cv.toBlob(function (blob) {
          var f = new File([blob], 'liuti-playlist.png', { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [f] })) {
            navigator.share({ files: [f], title: '流体云音乐', text: '分享一个歌单' }).catch(function () {});
          } else toast('这台设备不支持直接分享，点保存图片吧');
        });
      };
    }
    function inject() {
      var acts = $('#dtActions') || $('.dt-actions');
      if (!acts || $('#v7PlShare')) return;
      var b = el('button', 'btn-ghost'); b.id = 'v7PlShare'; b.textContent = '分享';
      b.onclick = open;
      acts.appendChild(b);
    }
    function init() {
      var i = setInterval(function () {
        inject();
        if ($('#v7PlShare')) clearInterval(i);
      }, 1200);
      inject();
    }
    return { init: init, open: open };
  })();

  /* ---------------- 5. Service Worker ---------------- */
  var SW = (function () {
    var prompted = false;

    /* 非阻塞「新版本已就绪」提示条：不自动刷新，避免打断正在播放的歌 */
    function showUpdate() {
      if (prompted || !d.body) return;
      prompted = true;

      var st = d.createElement('style');
      st.textContent =
        '#swUpd{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 12px);' +
        'transform:translate(-50%,-160%);z-index:2147483000;display:flex;align-items:center;gap:10px;' +
        'max-width:calc(100vw - 28px);padding:8px 8px 8px 15px;border-radius:999px;' +
        'background:rgba(18,20,28,.94);color:#fff;' +
        'font:13px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;' +
        'box-shadow:0 12px 34px rgba(0,0,0,.45);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);' +
        'transition:transform .45s cubic-bezier(.22,.9,.3,1)}' +
        '#swUpd.on{transform:translate(-50%,0)}' +
        '#swUpd b{font-weight:600;white-space:nowrap}' +
        '#swUpd button{border:0;cursor:pointer;font-family:inherit}' +
        '#swUpd .ok{background:#fff;color:#111;border-radius:999px;padding:7px 15px;font-size:13px;font-weight:600}' +
        '#swUpd .x{background:transparent;color:rgba(255,255,255,.58);font-size:18px;line-height:1;padding:4px 7px}';
      d.head.appendChild(st);

      var bar = d.createElement('div');
      bar.id = 'swUpd';
      bar.innerHTML = '<b>发现新版本</b><button class="ok" type="button">刷新</button>' +
        '<button class="x" type="button" aria-label="稍后">×</button>';
      d.body.appendChild(bar);
      requestAnimationFrame(function () { requestAnimationFrame(function () { bar.classList.add('on'); }); });

      bar.querySelector('.ok').addEventListener('click', function () { w.location.reload(); });
      bar.querySelector('.x').addEventListener('click', function () {
        bar.classList.remove('on');
        setTimeout(function () { if (bar.parentNode) bar.parentNode.removeChild(bar); }, 420);
      });
    }

    function init() {
      if (!('serviceWorker' in navigator)) return;
      if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
      w.addEventListener('load', function () {
        /* 首次安装也会因 skipWaiting+claim 触发 controllerchange，用此标记区分「更新」 */
        var wasControlled = !!navigator.serviceWorker.controller;
        var refreshing = false;

        navigator.serviceWorker.register('sw.js', { scope: './' }).then(function (reg) {
          if (reg.waiting && navigator.serviceWorker.controller) showUpdate();
          reg.addEventListener('updatefound', function () {
            var nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', function () {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdate();
            });
          });
          /* 长时间挂着 / 切回标签页时主动查一次更新 */
          setInterval(function () { try { reg.update(); } catch (e) {} }, 3600000);
          d.addEventListener('visibilitychange', function () {
            if (!d.hidden) { try { reg.update(); } catch (e) {} }
          });
        }).catch(function () {});

        var ctrl = navigator.serviceWorker;
        if (ctrl) {
          ctrl.addEventListener('controllerchange', function () {
            if (!wasControlled || refreshing) return;
            refreshing = true;
            showUpdate();
          });
        }
      });
    }
    return { init: init };
  })();

  /* ---------------- 6. 每日推荐 ---------------- */
  var Daily = (function () {
    var cacheKey = '';
    function todaySeed() {
      var t = new Date();
      return t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate();
    }
    function pick(arr, n, seed) {
      var a = arr.slice(), out = [];
      var x = seed;
      while (a.length && out.length < n) {
        x = (x * 9301 + 49297) % 233280;
        out.push(a.splice(Math.floor(x / 233280 * a.length), 1)[0]);
      }
      return out;
    }
    function render(list) {
      var box = $('#v7Daily');
      if (!box) return;
      if (!list.length) { box.style.display = 'none'; return; }
      box.style.display = '';
      var cover = list[0].cover || list[0].pic || '';
      var esc = (App.esc || function (x) { return String(x == null ? '' : x); });
      box.innerHTML = '<div class="v7d-in">'
        + '<div class="v7d-art">' + (cover ? '' : '♪') + '</div>'
        + '<div class="v7d-meta"><div class="v7d-hi">今天听什么</div>'
        + '<div class="v7d-names">' + list.slice(0, 3).map(function (s) { return '<span>' + esc(s.name || '') + '</span>'; }).join('') + '</div>'
        + '<div class="v7d-sub">按你的口味挑了 ' + list.length + ' 首</div></div>'
        + '<button class="v7d-play">播放</button></div>';
      if (cover) {
        var artEl = box.querySelector('.v7d-art');
        if (artEl) artEl.style.backgroundImage = 'url("' + String(cover).replace(/["\\)]/g, '') + '")';
      }
      box.querySelector('.v7d-play').onclick = function () { App.playList(list, 0); };
      box.onclick = function (e) { if (!e.target.closest('.v7d-play')) App.playList(list, 0); };
    }
    function build() {
      var seed = todaySeed();
      cacheKey = 'fc7.daily.' + seed;
      var cached = store(cacheKey);
      if (cached) { try { render(JSON.parse(cached)); return; } catch (e) {} }
      Promise.all([
        Promise.resolve(App.topPlaylists ? App.topPlaylists() : []).catch(function () { return []; }),
        Promise.resolve()
      ]).then(function (r) {
        var pls = r[0] || [];
        if (!pls.length) return;
        var seedNum = parseInt(seed.replace(/-/g, ''), 10) % 99991;
        var use = pick(pls, 2, seedNum);
        Promise.all(use.map(function (p) {
          return Promise.resolve(App.playlistTracks(p.id)).catch(function () { return []; });
        })).then(function (sets) {
          var pool = [];
          sets.forEach(function (s2) { pool = pool.concat((s2 || []).slice(0, 12)); });
          /* 去掉最近听过的，避免天天推一样 */
          var recent = [];
          try { recent = (JSON.parse(localStorage.getItem('fc3.recent') || '[]') || []).map(function (x) { return x.id; }); } catch (e) {}
          var fresh = pool.filter(function (s2) { return recent.indexOf(s2.id) < 0; });
          var out = pick(fresh.length >= 5 ? fresh : pool, 6, seedNum + 7);
          if (!out.length) return;
          try { localStorage.setItem(cacheKey, JSON.stringify(out)); } catch (e) {}
          render(out);
        });
      }).catch(function () {});
    }
    function init() {
      var hero = $('#v-home .hero');
      if (!hero || $('#v7Daily')) return;
      var box = el('div', 'v7d'); box.id = 'v7Daily';
      box.style.display = 'none';
      hero.parentNode.insertBefore(box, hero.nextSibling);
      build();
      App.on('song', function () { /* 数据可能后到 */ });
      setTimeout(build, 6000);
    }
    return { init: init, build: build };
  })();

  /* ---------------- 启动 ---------------- */
  function boot() {
    Kb.init();
    MS.init();
    Stable.init();
    Layout.init();
    PlShare.init();
    SW.init();
    Daily.init();
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else boot();

  w.LiuV7 = { Kb: Kb, Layout: Layout, PlShare: PlShare, Daily: Daily };
})(window, document);
