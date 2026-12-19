/* ===== V6：队列 / 离线缓存 / 频谱 / 歌词卡 / 年度报告 ===== */
(function (w, d) {
  'use strict';
  var App = w.App;
  if (!App) return;

  var $ = function (s, r) { return (r || d).querySelector(s); };
  function el(tag, cls, html) { var e = d.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function fmtSize(b) { if (!b) return '0M'; return b > 1048576 ? (b / 1048576).toFixed(1) + 'M' : Math.round(b / 1024) + 'K'; }
  function fmtNum(n) { n = Number(n) || 0; return n >= 10000 ? (n / 10000).toFixed(1) + '万' : String(n); }
  function mmss(t) { t = Math.max(0, Math.round(t || 0)); var m = Math.floor(t / 60), s = t % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function toast(m) { try { App.toast ? App.toast(m) : w.toast && w.toast(m); } catch (e) {} }
  function LSget(k, dflt) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; } }
  function LSset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* ================= 1. 音频总线（频谱 & 音效共用一条链） ================= */
  var Bus = {
    ctx: null, srcNode: null, master: null, ana: null, freq: null, own: false, attached: false,
    ensure: function () {
      if (this.ctx) return this.ctx;
      var AC = w.AudioContext || w.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      return this.ctx;
    },
    /* 自建：src -> master(->ana) -> destination */
    buildOwn: function (audio) {
      if (!this.ensure()) return false;
      try {
        this.srcNode = this.ctx.createMediaElementSource(audio);
        this.master = this.ctx.createGain();
        this.ana = this.ctx.createAnalyser();
        this.ana.fftSize = 512;
        this.ana.smoothingTimeConstant = 0.82;
        this.freq = new Uint8Array(this.ana.frequencyBinCount);
        this.srcNode.connect(this.master);
        this.master.connect(this.ana);
        this.master.connect(this.ctx.destination);
        this.own = true; this.attached = true;
        return true;
      } catch (e) { return false; }
    },
    /* 被音效引擎接管时让出直连，交给 fx 链 */
    take: function () {
      if (!this.srcNode || !this.ctx) return null;
      if (this.own) { try { this.srcNode.disconnect(); } catch (e) {} }
      if (!this.master) {
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
      }
      if (!this.ana) {
        this.ana = this.ctx.createAnalyser();
        this.ana.fftSize = 512;
        this.ana.smoothingTimeConstant = 0.82;
        this.freq = new Uint8Array(this.ana.frequencyBinCount);
        try { this.srcNode.connect(this.ana); } catch (e) {}
      }
      return { ctx: this.ctx, src: this.srcNode };
    },
    /* 音效先接管时，v6 只挂一个只读取样器 */
    adopt: function (ctx, src) {
      this.ctx = ctx; this.srcNode = src; this.own = false; this.attached = true;
      if (!this.master) { this.master = ctx.createGain(); this.master.connect(ctx.destination); }
      if (!this.ana) {
        this.ana = ctx.createAnalyser();
        this.ana.fftSize = 512;
        this.ana.smoothingTimeConstant = 0.82;
        this.freq = new Uint8Array(this.ana.frequencyBinCount);
        try { src.connect(this.ana); } catch (e) {}
      }
    }
  };
  w.LiuBus = Bus;

  /* ================= 2. 频谱 ================= */
  var Vis = {
    on: false, raf: 0, cv: null, cx: null, mini: null, mcx: null, t: 0,
    mount: function () {
      if (this.cv) return;
      var meta = $('#pArt');
      if (!meta) return;
      var host = meta.parentNode;
      var cv = el('canvas'); cv.id = 'v6Vis';
      host.insertBefore(cv, meta.nextSibling);
      this.cv = cv; this.cx = cv.getContext('2d');
    },
    resize: function () {
      if (!this.cv) return;
      var r = this.cv.getBoundingClientRect(), dpr = Math.min(w.devicePixelRatio || 1, 2);
      if (r.width < 2) return;
      this.cv.width = Math.round(r.width * dpr);
      this.cv.height = Math.round(r.height * dpr);
    },
    enable: function () {
      var a = App.audio;
      if (!a) return;
      this.mount();
      var go = function () {
        Vis.on = true;
        Vis.cv.classList.add('on');
        Vis.resize();
        Vis.loop();
        var b = $('#v6BtnVis'); if (b) b.classList.add('on');
      };
      if (Bus.attached) { go(); return; }
      /* 直接接管音频链路：与音效引擎同一套做法，失败由 audio error 兜底 */
      var t0 = a.currentTime || 0, playing = !a.paused;
      if (a.crossOrigin !== 'anonymous') {
        a.crossOrigin = 'anonymous';
        if (a.getAttribute('src')) { try { a.load(); } catch (e) {} }
      }
      if (!Bus.buildOwn(a)) { toast('这台设备不支持频谱'); return; }
      var resume = function () {
        if (t0 > 0.4) { try { a.currentTime = t0; } catch (e) {} }
        if (playing) { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); }
      };
      if (a.readyState >= 2) resume(); else a.addEventListener('canplay', resume, { once: true });
      setTimeout(resume, 1500);
      go();
      /* 跨域不给数据时如实提示，别让用户以为坏了 */
      setTimeout(function () {
        if (!Vis.on || !Bus.ana) return;
        var f = new Uint8Array(Bus.ana.frequencyBinCount);
        Bus.ana.getByteFrequencyData(f);
        var mx = 0; for (var i = 0; i < f.length; i++) if (f[i] > mx) mx = f[i];
        if (mx === 0 && !a.paused) toast('这个音源不给跨域，频谱可能不动（换 QQ 源试试）');
      }, 3000);
    },
    disable: function () {
      this.on = false;
      if (this.cv) this.cv.classList.remove('on');
      var b = $('#v6BtnVis'); if (b) b.classList.remove('on');
      cancelAnimationFrame(this.raf); this.raf = 0;
    },
    loop: function () {
      var V = Vis;
      if (V.raf) return;
      var draw = function () {
        V.raf = requestAnimationFrame(draw);
        if (!V.on || !Bus.ana) return;
        var cv = V.cv; if (!cv) return;
        var W = cv.width, H = cv.height;
        if (!W || !H) { V.resize(); return; }
        var cx = V.cx;
        Bus.ana.getByteFrequencyData(Bus.freq);
        cx.clearRect(0, 0, W, H);
        var playing = Bus.freq.some(function (v) { return v > 4; });
        V.t += playing ? 0.012 : 0.004;
        var N = 56, gap = W * 0.004, bw = (W - gap * (N - 1)) / N;
        var grad = cx.createLinearGradient(0, H, 0, 0);
        grad.addColorStop(0, playing ? 'rgba(124,140,255,.95)' : 'rgba(124,140,255,.38)');
        grad.addColorStop(1, playing ? 'rgba(150,225,255,.95)' : 'rgba(150,225,255,.32)');
        cx.fillStyle = grad;
        for (var i = 0; i < N; i++) {
          var k = Math.abs(i - (N - 1) / 2) / ((N - 1) / 2);
          var idx = Math.floor(Math.pow(k, 1.05) * (Bus.freq.length * 0.6));
          var v = (Bus.freq[idx] || 0) / 255;
          var hh = Math.max(H * 0.08, v * H * (playing ? 1 : 0.55));
          var x = i * (bw + gap);
          cx.beginPath();
          var r = Math.min(bw / 2, 3);
          cx.moveTo(x, H); cx.lineTo(x, H - hh + r);
          cx.quadraticCurveTo(x, H - hh, x + r, H - hh);
          cx.lineTo(x + bw - r, H - hh);
          cx.quadraticCurveTo(x + bw, H - hh, x + bw, H - hh + r);
          cx.lineTo(x + bw, H);
          cx.closePath(); cx.fill();
        }
      };
      V.raf = requestAnimationFrame(draw);
    }
  };

  function corsOk(audio) {
    var u = (audio && (audio.currentSrc || audio.src)) || '';
    if (!u) return Promise.resolve(false);
    if (u.indexOf('blob:') === 0) return Promise.resolve(true);
    return fetch(u, { method: 'GET', headers: { Range: 'bytes=0-1' }, mode: 'cors' })
      .then(function (r) { return r.type !== 'opaque'; })
      .catch(function () {
        return fetch(u, { method: 'HEAD', mode: 'cors' }).then(function (r) { return r.type !== 'opaque'; }).catch(function () { return false; });
      });
  }

  /* ================= 3. 离线缓存（IndexedDB） ================= */
  var Off = {
    db: null, memo: {}, open: function () {
      if (this.db) return Promise.resolve(this.db);
      return new Promise(function (res, rej) {
        var r = indexedDB.open('liuti_offline', 1);
        r.onupgradeneeded = function () {
          var db = r.result;
          if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
        };
        r.onsuccess = function () { Off.db = r.result; res(Off.db); };
        r.onerror = function () { rej(r.error); };
      });
    },
    put: function (rec) {
      return this.open().then(function (db) {
        return new Promise(function (res, rej) {
          var tx = db.transaction('tracks', 'readwrite');
          tx.objectStore('tracks').put(rec);
          tx.oncomplete = function () { res(rec); };
          tx.onerror = function () { rej(tx.error); };
        });
      });
    },
    get: function (id) {
      return this.open().then(function (db) {
        return new Promise(function (res, rej) {
          var tx = db.transaction('tracks', 'readonly');
          var q = tx.objectStore('tracks').get(String(id));
          q.onsuccess = function () { res(q.result || null); };
          q.onerror = function () { rej(q.error); };
        });
      });
    },
    del: function (id) {
      return this.open().then(function (db) {
        return new Promise(function (res) {
          var tx = db.transaction('tracks', 'readwrite');
          tx.objectStore('tracks').delete(String(id));
          tx.oncomplete = function () { delete Off.memo[id]; res(); };
        });
      });
    },
    clear: function () {
      return this.open().then(function (db) {
        return new Promise(function (res) {
          var tx = db.transaction('tracks', 'readwrite');
          tx.objectStore('tracks').clear();
          tx.oncomplete = function () { Off.memo = {}; res(); };
        });
      });
    },
    list: function () {
      return this.open().then(function (db) {
        return new Promise(function (res) {
          var tx = db.transaction('tracks', 'readonly');
          var q = tx.objectStore('tracks').getAll();
          q.onsuccess = function () { res(q.result || []); };
          q.onerror = function () { res([]); };
        });
      });
    },
    /* 返回可直接喂给 audio 的 blob URL（同步用 memo，异步预取） */
    blobURL: function (id) {
      var m = this.memo[id];
      if (m) return Promise.resolve(m);
      return this.get(id).then(function (r) {
        if (!r || !r.blob) return '';
        var u = URL.createObjectURL(r.blob);
        Off.memo[id] = u;
        return u;
      }).catch(function () { return ''; });
    },
    size: function () {
      return this.list().then(function (a) { return a.reduce(function (s, x) { return s + (x.size || 0); }, 0); });
    }
  };
  w.LiuOffline = Off;

  /* ================= 4. 统计（年度报告用） ================= */
  var KEY = 'fc5.stats';
  var Stats = {
    data: null,
    load: function () {
      if (this.data) return this.data;
      var d0 = LSget(KEY, null) || {};
      this.data = {
        totalSec: d0.totalSec || 0,
        songs: d0.songs || {},
        artists: d0.artists || {},
        hours: d0.hours || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        days: d0.days || {},
        since: d0.since || Date.now()
      };
      return this.data;
    },
    save: function () { LSset(KEY, this.data); },
    onSong: function (s) {
      if (!s) return;
      var D = this.load();
      var id = String(s.id || s.name);
      var rec = D.songs[id] || { n: 0, name: s.name || '', artist: s.artist || s.singer || '', cov: s.cover || s.pic || '' };
      rec.n++; rec.name = s.name || rec.name; rec.artist = s.artist || s.singer || rec.artist;
      if (!rec.cov) rec.cov = s.cover || s.pic || '';
      D.songs[id] = rec;
      var ar = (s.artist || s.singer || '').split(/[\/,&、]/)[0].trim();
      if (ar) D.artists[ar] = (D.artists[ar] || 0) + 1;
      var now = new Date(), h = now.getHours(), day = now.toISOString().slice(0, 10);
      D.hours[h] = (D.hours[h] || 0) + 1;
      D.days[day] = (D.days[day] || 0) + 1;
      this.save();
    },
    addSec: function (sec) {
      if (!(sec > 0)) return;
      var D = this.load();
      D.totalSec += sec;
      this._p = (this._p || 0) + 1;
      if (this._p % 6 === 0) this.save();
    }
  };
  var lastT = 0;
  App.on('song', function (s) { Stats.onSong(s); lastT = 0; dlPaint(); });
  App.on('time', function (o) {
    if (!o || !o.t) return;
    var dt = o.t - lastT;
    if (dt > 0 && dt < 3) Stats.addSec(dt);
    lastT = o.t;
  });
  App.on('playing', function (p) { if (!p) { Stats.save(); } });

  /* ================= 5. 队列 ================= */
  var QueueUI = {
    sheet: null, dragIdx: -1,
    build: function () {
      if (this.sheet) return this.sheet;
      var s = el('div', 'sheet v6q');
      s.innerHTML = '<div class="mask" data-close></div><div class="panel v6p">'
        + '<div class="v6p-head"><div><b>播放队列</b><small id="v6qCount">0 首</small></div><button class="x" data-close>✕</button></div>'
        + '<div class="v6-tools"><button id="v6qShuffle">随机播放</button><button id="v6qClear">清空</button></div>'
        + '<div class="v6p-body" id="v6qBody"></div></div>';
      d.body.appendChild(s);
      s.addEventListener('click', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-close')) s.classList.remove('on'); });
      s.querySelector('#v6qShuffle').onclick = function () {
        var q = App.S.queue; if (q.length < 2) return;
        var i = Math.floor(Math.random() * q.length); App.playAt(i); QueueUI.paint();
      };
      s.querySelector('#v6qClear').onclick = function () {
        App.audio.pause(); try { App.audio.removeAttribute('src'); } catch (e) {}
        App.S.queue = []; App.S.qi = -1; QueueUI.paint(); QueueUI.count();
        toast('队列已清空');
      };
      this.sheet = s;
      return s;
    },
    count: function () {
      var c = $('#v6qCount');
      if (c) c.textContent = App.S.queue.length + ' 首';
      var b = $('#v6BtnQueue');
      if (b) b.classList.toggle('on', App.S.queue.length > 0);
    },
    open: function () { this.build().classList.add('on'); this.paint(); },
    paint: function () {
      var box = $('#v6qBody'); if (!box) return;
      var q = App.S.queue, qi = App.S.qi;
      if (!q.length) { box.innerHTML = '<div class="v6-empty">队列是空的<br>去歌单里点一首开始</div>'; this.count(); return; }
      box.innerHTML = q.map(function (s, i) {
        return '<div class="q-row' + (i === qi ? ' on' : '') + '" data-i="' + i + '">'
          + '<span class="q-drag">⋮⋮</span>'
          + '<span class="q-bar"></span>'
          + '<img class="q-cov" loading="lazy" src="' + esc(s.cover || s.pic || '') + '" alt="">'
          + '<div class="q-meta"><div class="q-name">' + esc(s.name || '未知') + '</div><div class="q-sub">' + esc(s.artist || s.singer || '') + '</div></div>'
          + '<span class="q-dur">' + (s.dur ? mmss(s.dur) : '') + '</span>'
          + '<button class="q-del" data-del="' + i + '">✕</button></div>';
      }).join('');
      this.count();
      this.bind(box);
    },
    bind: function (box) {
      if (box._b) return; box._b = 1;
      box.addEventListener('click', function (e) {
        var del = e.target.closest && e.target.closest('[data-del]');
        if (del) {
          var i = +del.dataset.del;
          App.S.queue.splice(i, 1);
          if (App.S.qi > i) App.S.qi--;
          else if (App.S.qi === i) { App.S.qi = Math.max(0, i - 1); if (App.S.queue.length) App.playAt(App.S.qi); }
          QueueUI.paint(); return;
        }
        var row = e.target.closest && e.target.closest('.q-row');
        if (row) { App.playAt(+row.dataset.i); QueueUI.paint(); }
      });
      /* 拖动排序 */
      var dragEl = null;
      box.addEventListener('pointerdown', function (e) {
        var row = e.target.closest && e.target.closest('.q-row'); if (!row) return;
        if (e.target.closest('[data-del]')) return;
        dragEl = row; row.classList.add('dragging');
        row.setPointerCapture && row.setPointerCapture(e.pointerId);
      });
      box.addEventListener('pointermove', function (e) {
        if (!dragEl) return;
        var rows = Array.prototype.slice.call(box.querySelectorAll('.q-row'));
        var y = e.clientY;
        rows.forEach(function (r) {
          if (r === dragEl) return;
          var b = r.getBoundingClientRect();
          if (y > b.top && y < b.bottom) {
            var from = +dragEl.dataset.i, to = +r.dataset.i;
            if (from !== to) {
              var mv = App.S.queue.splice(from, 1)[0];
              App.S.queue.splice(to, 0, mv);
              if (App.S.qi === from) App.S.qi = to;
              else if (from < App.S.qi && to >= App.S.qi) App.S.qi--;
              else if (from > App.S.qi && to <= App.S.qi) App.S.qi++;
              QueueUI.paint();
              dragEl = box.querySelector('.q-row[data-i="' + to + '"]');
              if (dragEl) dragEl.classList.add('dragging');
            }
          }
        });
      });
      var end = function () { if (dragEl) dragEl.classList.remove('dragging'); dragEl = null; };
      box.addEventListener('pointerup', end);
      box.addEventListener('pointercancel', end);
    }
  };

  /* ================= 6. 下载 ================= */
  var dl = { busy: false, id: '', pct: 0 };
  function ensureDlBtn() {
    var badges = $('#pBadges');
    if (!badges || $('#v6DlBtn')) return;
    var b = el('button', 'v6-dl', '离线');
    b.id = 'v6DlBtn';
    b.onclick = function () { dl.busy ? null : startDownload(); };
    badges.appendChild(b);
  }
  function dlPaint() {
    ensureDlBtn();
    var b = $('#v6DlBtn'); if (!b) return;
    var s = App.current(); if (!s) return;
    Off.get(s.id).then(function (r) {
      if (r) { b.classList.add('done'); b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>已离线'; }
      else if (dl.busy && dl.id === s.id) { b.classList.remove('done'); b.textContent = '下载 ' + dl.pct + '%'; }
      else { b.classList.remove('done'); b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3v10l3.5-3.5L17 11l-5 5-5-5 1.5-1.5L12 13V3zM5 19h14v2H5z"/></svg>离线'; }
    });
  }
  function startDownload() {
    var s = App.current();
    if (!s || dl.busy) return;
    if (!App.S.trial) {
      /* 试听态也能下，但只下试听片段不划算，提示 */
    }
    dl.busy = true; dl.id = s.id; dl.pct = 0; dlPaint();
    var url = App.audio.currentSrc || App.audio.src;
    var rec = { id: String(s.id), name: s.name || '', artist: s.artist || s.singer || '', cover: s.cover || s.pic || '', size: 0, ts: Date.now() };
    fetch(url, { mode: 'cors' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var total = +(r.headers.get('content-length') || 0);
      var chunks = [], got = 0;
      var reader = r.body.getReader();
      var step = function () {
        return reader.read().then(function (o) {
          if (o.done) return;
          chunks.push(o.value); got += o.value.length;
          if (total) { dl.pct = Math.min(99, Math.round(got / total * 100)); dlPaint(); }
          return step();
        });
      };
      return step().then(function () {
        var blob = new Blob(chunks, { type: r.headers.get('content-type') || 'audio/mpeg' });
        rec.size = blob.size; rec.blob = blob;
        return Off.put(rec);
      });
    }).then(function () {
      dl.busy = false; dl.pct = 100; dlPaint();
      toast('已存到离线缓存 · ' + (rec.size ? fmtSize(rec.size) : ''));
    }).catch(function (e) {
      dl.busy = false; dlPaint();
      toast('下载失败：' + (e.message || '音源不给跨域'));
    });
  }

  var DlUI = {
    sheet: null,
    build: function () {
      if (this.sheet) return this.sheet;
      var s = el('div', 'sheet v6dl');
      s.innerHTML = '<div class="mask" data-close></div><div class="panel v6p">'
        + '<div class="v6p-head"><div><b>离线缓存</b><small id="v6dlInfo">0 首 · 0M</small></div><button class="x" data-close>✕</button></div>'
        + '<div class="v6-tools"><button id="v6dlPlay">全部加入队列</button><button class="danger" id="v6dlClear">清空</button></div>'
        + '<div class="v6p-body" id="v6dlBody"></div></div>';
      d.body.appendChild(s);
      s.addEventListener('click', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-close')) s.classList.remove('on'); });
      s.querySelector('#v6dlClear').onclick = function () {
        Off.clear().then(function () { Off.memo = {}; DlUI.paint(); toast('离线缓存已清空'); });
      };
      s.querySelector('#v6dlPlay').onclick = function () {
        Off.list().then(function (a) {
          if (!a.length) return;
          var list = a.map(function (x) { return { id: x.id, name: x.name, artist: x.artist, cover: x.cover }; });
          App.playList(list, 0); s.classList.remove('on');
        });
      };
      this.sheet = s;
      return s;
    },
    open: function () { this.build().classList.add('on'); this.paint(); },
    paint: function () {
      var box = $('#v6dlBody'); if (!box) return;
      Off.list().then(function (a) {
        a.sort(function (x, y) { return y.ts - x.ts; });
        var total = a.reduce(function (s, x) { return s + (x.size || 0); }, 0);
        var info = $('#v6dlInfo'); if (info) info.textContent = a.length + ' 首 · ' + fmtSize(total);
        if (!a.length) { box.innerHTML = '<div class="v6-empty">还没有离线歌曲<br>播放时点右上角「离线」即可缓存整首</div>'; return; }
        box.innerHTML = a.map(function (x) {
          return '<div class="dl-row" data-id="' + esc(x.id) + '">'
            + '<img class="q-cov" src="' + esc(x.cover || '') + '" alt="">'
            + '<div class="q-meta"><div class="q-name">' + esc(x.name) + '</div><div class="q-sub">' + esc(x.artist) + '</div></div>'
            + '<span class="dl-size">' + fmtSize(x.size) + '</span>'
            + '<button class="q-del" data-rm="' + esc(x.id) + '">✕</button></div>';
        }).join('');
        if (!box._b) {
          box._b = 1;
          box.addEventListener('click', function (e) {
            var rm = e.target.closest && e.target.closest('[data-rm]');
            if (rm) { Off.del(rm.dataset.rm).then(function () { DlUI.paint(); dlPaint(); }); return; }
            var row = e.target.closest && e.target.closest('.dl-row');
            if (row) {
              App.playList([{ id: row.dataset.id }], 0);
              DlUI.sheet.classList.remove('on');
            }
          });
        }
      });
    }
  };

  /* ================= 7. 歌词分享卡 ================= */
  var Share = {
    line: '', sheet: null, blob: null,
    open: function (text) {
      this.line = text || (App.audio.currentTime ? '' : '');
      var s = this.sheet;
      if (!s) {
        s = el('div'); s.id = 'v6Share';
        s.innerHTML = '<div class="v6s-wrap"><img id="v6Shot" alt=""><div class="v6s-btns">'
          + '<button class="pry" id="v6sSave">保存图片</button><button class="gho" id="v6sShare">分享</button><button class="gho" id="v6sClose">关闭</button></div></div>';
        d.body.appendChild(s);
        s.addEventListener('click', function (e) { if (e.target === s) s.classList.remove('on'); });
        s.querySelector('#v6sClose').onclick = function () { s.classList.remove('on'); };
        s.querySelector('#v6sSave').onclick = function () { Share.save(); };
        s.querySelector('#v6sShare').onclick = function () { Share.nativeShare(); };
        this.sheet = s;
      }
      s.classList.add('on');
      this.render().then(function (u) { $('#v6Shot').src = u; }).catch(function () { toast('生成失败'); });
    },
    render: function () {
      var s = App.current() || {};
      var W = 1080, H = 1920;
      var cv = el('canvas'); cv.width = W; cv.height = H;
      var c = cv.getContext('2d');
      var cover = s.cover || s.pic || '';
      var lines = wrapText(this.line || (s.name || ''), 15);

      function bg() {
        var g = c.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, '#1a2038'); g.addColorStop(.5, '#2a3160'); g.addColorStop(1, '#141a2e');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        var blobs = [[880, 260, 520, 'rgba(126,140,255,.55)'], [150, 1560, 460, 'rgba(120,225,255,.26)'], [540, 820, 560, 'rgba(190,150,255,.22)']];
        blobs.forEach(function (b) {
          var rg = c.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
          rg.addColorStop(0, b[3]); rg.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = rg; c.beginPath(); c.arc(b[0], b[1], b[2], 0, 7); c.fill();
        });
      }
      function text() {
        c.textAlign = 'left';
        var fs = lines.length > 3 ? 54 : 64;
        c.fillStyle = '#ffffff';
        c.font = '600 ' + fs + 'px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
        var startY = 900 - (lines.length - 1) * fs * 0.62;
        lines.forEach(function (l, i) { c.fillText(l, 96, startY + i * fs * 1.40); });
        c.fillStyle = 'rgba(255,255,255,.62)';
        c.font = '400 28px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
        c.fillText('— ' + (s.artist || s.singer || '未知歌手'), 96, startY + lines.length * fs * 1.40 + 6);
        c.fillStyle = 'rgba(255,255,255,.34)';
        c.font = '500 23px "PingFang SC",sans-serif';
        c.fillText('流体云音乐', 96, 118);
        c.textAlign = 'right';
        c.fillText(new Date().toLocaleDateString('zh-CN'), W - 96, 118);
        c.textAlign = 'left';
        c.fillStyle = 'rgba(255,255,255,.28)';
        c.font = '500 21px "PingFang SC",sans-serif';
        c.fillText(String(s.name || '').slice(0, 30), 96, H - 104);
        c.textAlign = 'right';
        c.fillText('@桐梓林雨季', W - 96, H - 104);
      }
      bg(); text();
      return new Promise(function (res) {
        if (!cover) return res(toBlob(cv));
        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = function () {
          try {
            var box = 300, x = (W - box) / 2, y = 210;
            c.save();
            c.beginPath();
            var r = 44;
            c.moveTo(x + r, y); c.arcTo(x + box, y, x + box, y + box, r);
            c.arcTo(x + box, y + box, x, y + box, r); c.arcTo(x, y + box, x, y, r);
            c.arcTo(x, y, x + box, y, r); c.closePath();
            c.clip();
            c.drawImage(img, x, y, box, box);
            c.restore();
          } catch (e) {}
          try { cv.toDataURL(); } catch (err) { bg(); text(); }
          res(toBlob(cv));
        };
        img.onerror = function () { res(toBlob(cv)); };
        img.src = cover;
      });
    },
    save: function () { LSset(KEY, this.data); },
    onSong: function (s) {
      if (!s) return;
      var D = this.load();
      var id = String(s.id || s.name);
      var rec = D.songs[id] || { n: 0, name: s.name || '', artist: s.artist || s.singer || '', cov: s.cover || s.pic || '' };
      rec.n++; rec.name = s.name || rec.name; rec.artist = s.artist || s.singer || rec.artist;
      if (!rec.cov) rec.cov = s.cover || s.pic || '';
      D.songs[id] = rec;
      var ar = (s.artist || s.singer || '').split(/[\/,&、]/)[0].trim();
      if (ar) D.artists[ar] = (D.artists[ar] || 0) + 1;
      var now = new Date(), h = now.getHours(), day = now.toISOString().slice(0, 10);
      D.hours[h] = (D.hours[h] || 0) + 1;
      D.days[day] = (D.days[day] || 0) + 1;
      this.save();
    },
    addSec: function (sec) {
      if (!(sec > 0)) return;
      var D = this.load();
      D.totalSec += sec;
      this._p = (this._p || 0) + 1;
      if (this._p % 6 === 0) this.save();
    }
  };
  var lastT = 0;
  App.on('song', function (s) { Stats.onSong(s); lastT = 0; dlPaint(); });
  App.on('time', function (o) {
    if (!o || !o.t) return;
    var dt = o.t - lastT;
    if (dt > 0 && dt < 3) Stats.addSec(dt);
    lastT = o.t;
  });
  App.on('playing', function (p) { if (!p) { Stats.save(); } });

  /* ================= 5. 队列 ================= */
  var QueueUI = {
    sheet: null, dragIdx: -1,
    build: function () {
      if (this.sheet) return this.sheet;
      var s = el('div', 'sheet v6q');
      s.innerHTML = '<div class="mask" data-close></div><div class="panel v6p">'
        + '<div class="v6p-head"><div><b>播放队列</b><small id="v6qCount">0 首</small></div><button class="x" data-close>✕</button></div>'
        + '<div class="v6-tools"><button id="v6qShuffle">随机播放</button><button id="v6qClear">清空</button></div>'
        + '<div class="v6p-body" id="v6qBody"></div></div>';
      d.body.appendChild(s);
      s.addEventListener('click', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-close')) s.classList.remove('on'); });
      s.querySelector('#v6qShuffle').onclick = function () {
        var q = App.S.queue; if (q.length < 2) return;
        var i = Math.floor(Math.random() * q.length); App.playAt(i); QueueUI.paint();
      };
      s.querySelector('#v6qClear').onclick = function () {
        App.audio.pause(); try { App.audio.removeAttribute('src'); } catch (e) {}
        App.S.queue = []; App.S.qi = -1; QueueUI.paint(); QueueUI.count();
        toast('队列已清空');
      };
      this.sheet = s;
      return s;
    },
    count: function () {
      var c = $('#v6qCount');
      if (c) c.textContent = App.S.queue.length + ' 首';
      var b = $('#v6BtnQueue');
      if (b) b.classList.toggle('on', App.S.queue.length > 0);
    },
    open: function () { this.build().classList.add('on'); this.paint(); },
    paint: function () {
      var box = $('#v6qBody'); if (!box) return;
      var q = App.S.queue, qi = App.S.qi;
      if (!q.length) { box.innerHTML = '<div class="v6-empty">队列是空的<br>去歌单里点一首开始</div>'; this.count(); return; }
      box.innerHTML = q.map(function (s, i) {
        return '<div class="q-row' + (i === qi ? ' on' : '') + '" data-i="' + i + '">'
          + '<span class="q-drag">⋮⋮</span>'
          + '<span class="q-bar"></span>'
          + '<img class="q-cov" loading="lazy" src="' + esc(s.cover || s.pic || '') + '" alt="">'
          + '<div class="q-meta"><div class="q-name">' + esc(s.name || '未知') + '</div><div class="q-sub">' + esc(s.artist || s.singer || '') + '</div></div>'
          + '<span class="q-dur">' + (s.dur ? mmss(s.dur) : '') + '</span>'
          + '<button class="q-del" data-del="' + i + '">✕</button></div>';
      }).join('');
      this.count();
      this.bind(box);
    },
    bind: function (box) {
      if (box._b) return; box._b = 1;
      box.addEventListener('click', function (e) {
        var del = e.target.closest && e.target.closest('[data-del]');
        if (del) {
          var i = +del.dataset.del;
          App.S.queue.splice(i, 1);
          if (App.S.qi > i) App.S.qi--;
          else if (App.S.qi === i) { App.S.qi = Math.max(0, i - 1); if (App.S.queue.length) App.playAt(App.S.qi); }
          QueueUI.paint(); return;
        }
        var row = e.target.closest && e.target.closest('.q-row');
        if (row) { App.playAt(+row.dataset.i); QueueUI.paint(); }
      });
      /* 拖动排序 */
      var dragEl = null;
      box.addEventListener('pointerdown', function (e) {
        var row = e.target.closest && e.target.closest('.q-row'); if (!row) return;
        if (e.target.closest('[data-del]')) return;
        dragEl = row; row.classList.add('dragging');
        row.setPointerCapture && row.setPointerCapture(e.pointerId);
      });
      box.addEventListener('pointermove', function (e) {
        if (!dragEl) return;
        var rows = Array.prototype.slice.call(box.querySelectorAll('.q-row'));
        var y = e.clientY;
        rows.forEach(function (r) {
          if (r === dragEl) return;
          var b = r.getBoundingClientRect();
          if (y > b.top && y < b.bottom) {
            var from = +dragEl.dataset.i, to = +r.dataset.i;
            if (from !== to) {
              var mv = App.S.queue.splice(from, 1)[0];
              App.S.queue.splice(to, 0, mv);
              if (App.S.qi === from) App.S.qi = to;
              else if (from < App.S.qi && to >= App.S.qi) App.S.qi--;
              else if (from > App.S.qi && to <= App.S.qi) App.S.qi++;
              QueueUI.paint();
              dragEl = box.querySelector('.q-row[data-i="' + to + '"]');
              if (dragEl) dragEl.classList.add('dragging');
            }
          }
        });
      });
      var end = function () { if (dragEl) dragEl.classList.remove('dragging'); dragEl = null; };
      box.addEventListener('pointerup', end);
      box.addEventListener('pointercancel', end);
    }
  };

  /* ================= 6. 下载 ================= */
  var dl = { busy: false, id: '', pct: 0 };
  function ensureDlBtn() {
    var badges = $('#pBadges');
    if (!badges || $('#v6DlBtn')) return;
    var b = el('button', 'v6-dl', '离线');
    b.id = 'v6DlBtn';
    b.onclick = function () { dl.busy ? null : startDownload(); };
    badges.appendChild(b);
  }
  function dlPaint() {
    ensureDlBtn();
    var b = $('#v6DlBtn'); if (!b) return;
    var s = App.current(); if (!s) return;
    Off.get(s.id).then(function (r) {
      if (r) { b.classList.add('done'); b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>已离线'; }
      else if (dl.busy && dl.id === s.id) { b.classList.remove('done'); b.textContent = '下载 ' + dl.pct + '%'; }
      else { b.classList.remove('done'); b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3v10l3.5-3.5L17 11l-5 5-5-5 1.5-1.5L12 13V3zM5 19h14v2H5z"/></svg>离线'; }
    });
  }
  function startDownload() {
    var s = App.current();
    if (!s || dl.busy) return;
    if (!App.S.trial) {
      /* 试听态也能下，但只下试听片段不划算，提示 */
    }
    dl.busy = true; dl.id = s.id; dl.pct = 0; dlPaint();
    var url = App.audio.currentSrc || App.audio.src;
    var rec = { id: String(s.id), name: s.name || '', artist: s.artist || s.singer || '', cover: s.cover || s.pic || '', size: 0, ts: Date.now() };
    fetch(url, { mode: 'cors' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var total = +(r.headers.get('content-length') || 0);
      var chunks = [], got = 0;
      var reader = r.body.getReader();
      var step = function () {
        return reader.read().then(function (o) {
          if (o.done) return;
          chunks.push(o.value); got += o.value.length;
          if (total) { dl.pct = Math.min(99, Math.round(got / total * 100)); dlPaint(); }
          return step();
        });
      };
      return step().then(function () {
        var blob = new Blob(chunks, { type: r.headers.get('content-type') || 'audio/mpeg' });
        rec.size = blob.size; rec.blob = blob;
        return Off.put(rec);
      });
    }).then(function () {
      dl.busy = false; dl.pct = 100; dlPaint();
      toast('已存到离线缓存 · ' + (rec.size ? fmtSize(rec.size) : ''));
    }).catch(function (e) {
      dl.busy = false; dlPaint();
      toast('下载失败：' + (e.message || '音源不给跨域'));
    });
  }

  var DlUI = {
    sheet: null,
    build: function () {
      if (this.sheet) return this.sheet;
      var s = el('div', 'sheet v6dl');
      s.innerHTML = '<div class="mask" data-close></div><div class="panel v6p">'
        + '<div class="v6p-head"><div><b>离线缓存</b><small id="v6dlInfo">0 首 · 0M</small></div><button class="x" data-close>✕</button></div>'
        + '<div class="v6-tools"><button id="v6dlPlay">全部加入队列</button><button class="danger" id="v6dlClear">清空</button></div>'
        + '<div class="v6p-body" id="v6dlBody"></div></div>';
      d.body.appendChild(s);
      s.addEventListener('click', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-close')) s.classList.remove('on'); });
      s.querySelector('#v6dlClear').onclick = function () {
        Off.clear().then(function () { Off.memo = {}; DlUI.paint(); toast('离线缓存已清空'); });
      };
      s.querySelector('#v6dlPlay').onclick = function () {
        Off.list().then(function (a) {
          if (!a.length) return;
          var list = a.map(function (x) { return { id: x.id, name: x.name, artist: x.artist, cover: x.cover }; });
          App.playList(list, 0); s.classList.remove('on');
        });
      };
      this.sheet = s;
      return s;
    },
    open: function () { this.build().classList.add('on'); this.paint(); },
    paint: function () {
      var box = $('#v6dlBody'); if (!box) return;
      Off.list().then(function (a) {
        a.sort(function (x, y) { return y.ts - x.ts; });
        var total = a.reduce(function (s, x) { return s + (x.size || 0); }, 0);
        var info = $('#v6dlInfo'); if (info) info.textContent = a.length + ' 首 · ' + fmtSize(total);
        if (!a.length) { box.innerHTML = '<div class="v6-empty">还没有离线歌曲<br>播放时点右上角「离线」即可缓存整首</div>'; return; }
        box.innerHTML = a.map(function (x) {
          return '<div class="dl-row" data-id="' + esc(x.id) + '">'
            + '<img class="q-cov" src="' + esc(x.cover || '') + '" alt="">'
            + '<div class="q-meta"><div class="q-name">' + esc(x.name) + '</div><div class="q-sub">' + esc(x.artist) + '</div></div>'
            + '<span class="dl-size">' + fmtSize(x.size) + '</span>'
            + '<button class="q-del" data-rm="' + esc(x.id) + '">✕</button></div>';
        }).join('');
        if (!box._b) {
          box._b = 1;
          box.addEventListener('click', function (e) {
            var rm = e.target.closest && e.target.closest('[data-rm]');
            if (rm) { Off.del(rm.dataset.rm).then(function () { DlUI.paint(); dlPaint(); }); return; }
            var row = e.target.closest && e.target.closest('.dl-row');
            if (row) {
              App.playList([{ id: row.dataset.id }], 0);
              DlUI.sheet.classList.remove('on');
            }
          });
        }
      });
    }
  };

  /* ================= 7. 歌词分享卡 ================= */
  var Share = {
    line: '', sheet: null, blob: null,
    open: function (text) {
      this.line = text || (App.audio.currentTime ? '' : '');
      var s = this.sheet;
      if (!s) {
        s = el('div'); s.id = 'v6Share';
        s.innerHTML = '<div class="v6s-wrap"><img id="v6Shot" alt=""><div class="v6s-btns">'
          + '<button class="pry" id="v6sSave">保存图片</button><button class="gho" id="v6sShare">分享</button><button class="gho" id="v6sClose">关闭</button></div></div>';
        d.body.appendChild(s);
        s.addEventListener('click', function (e) { if (e.target === s) s.classList.remove('on'); });
        s.querySelector('#v6sClose').onclick = function () { s.classList.remove('on'); };
        s.querySelector('#v6sSave').onclick = function () { Share.save(); };
        s.querySelector('#v6sShare').onclick = function () { Share.nativeShare(); };
        this.sheet = s;
      }
      s.classList.add('on');
      this.render().then(function (u) { $('#v6Shot').src = u; }).catch(function () { toast('生成失败'); });
    },
    render: function () {
      var s = App.current() || {};
      var W = 1080, H = 1920;
      var cv = el('canvas'); cv.width = W; cv.height = H;
      var c = cv.getContext('2d');
      var cover = s.cover || s.pic || '';
      var lines = wrapText(this.line || (s.name || ''), 16);
      var drawRest = function () {
        /* 背景 */
        c.fillStyle = '#08090e'; c.fillRect(0, 0, W, H);
        /* 歌词 */
        c.textAlign = 'left';
        c.fillStyle = '#ffffff';
        var fs = lines.length > 5 ? 52 : 62;
        c.font = '600 ' + fs + 'px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
        var y = H * 0.42 - (lines.length - 1) * fs * 0.72;
        lines.forEach(function (l, i) { c.fillText(l, 96, y + i * fs * 1.44); });
        /* 歌手 */
        c.fillStyle = 'rgba(255,255,255,.62)';
        c.font = '400 30px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
        c.fillText('— ' + (s.artist || s.singer || '未知歌手'), 96, y + lines.length * fs * 1.44 + 10);
        /* 顶栏 */
        c.fillStyle = 'rgba(255,255,255,.4)';
        c.font = '500 24px "PingFang SC",sans-serif';
        c.fillText('流体云音乐', 96, 120);
        c.textAlign = 'right';
        c.fillText(new Date().toLocaleDateString('zh-CN'), W - 96, 120);
        /* 底栏 */
        c.textAlign = 'left';
        c.fillStyle = 'rgba(255,255,255,.3)';
        c.font = '500 22px "PingFang SC",sans-serif';
        c.fillText(s.name || '', 96, H - 110);
        c.textAlign = 'right';
        c.fillText('@桐梓林雨季', W - 96, H - 110);
      };
      return new Promise(function (res) {
        if (!cover) { drawRest(); return res(toBlob(cv)); }
        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = function () {
          /* 封面铺满 + 高斯感：缩放+多次半透明层 */
          c.drawImage(img, 0, 0, W, H);
          c.fillStyle = 'rgba(6,7,12,.62)'; c.fillRect(0, 0, W, H);
          var g = c.createLinearGradient(0, 0, 0, H);
          g.addColorStop(0, 'rgba(6,7,12,.55)');
          g.addColorStop(.45, 'rgba(6,7,12,.42)');
          g.addColorStop(1, 'rgba(6,7,12,.86)');
          c.fillStyle = g; c.fillRect(0, 0, W, H);
          drawRest();
          res(toBlob(cv));
        };
        img.onerror = function () { drawRest(); res(toBlob(cv)); };
        img.src = cover;
      });
    },
    save: function () {
      var u = $('#v6Shot') && $('#v6Shot').src; if (!u) return;
      var a = d.createElement('a'); a.href = u; a.download = '歌词卡-' + Date.now() + '.png';
      d.body.appendChild(a); a.click(); a.remove();
      toast('已保存到相册/下载');
    },
    nativeShare: function () {
      var self = this;
      if (!navigator.canShare || !this.blob) { this.save(); return; }
      var f = new File([this.blob], 'lyric.png', { type: 'image/png' });
      if (!navigator.canShare({ files: [f] })) { this.save(); return; }
      navigator.share({ files: [f], title: '歌词卡' }).catch(function () {});
    }
  };
  function wrapText(t, max) {
    t = String(t || '').trim();
    if (!t) return [''];
    var out = [], cur = '';
    for (var i = 0; i < t.length; i++) {
      cur += t[i];
      if (cur.length >= max || /[.。!?！？]$/.test(cur) && cur.length > max * 0.7) { out.push(cur); cur = ''; }
    }
    if (cur) out.push(cur);
    if (out.length > 7) out = out.slice(0, 7);
    return out;
  }
  function toBlob(cv) {
    return new Promise(function (res) {
      cv.toBlob(function (b) {
        Share.blob = b;
        res(URL.createObjectURL(b));
      }, 'image/png', 0.94);
    });
  }

  /* ================= 8. 年度报告 ================= */
  var Rep = {
    el: null, idx: 0,
    open: function () {
      Stats.save();
      if (!this.el) this.build();
      this.el.classList.add('on');
      this.paint();
    },
    build: function () {
      var w0 = el('div'); w0.id = 'v6Rep';
      w0.innerHTML = '<div class="rep-top"><b>2026 年度听歌报告</b><button class="x" id="v6RepX">✕</button></div>'
        + '<div class="rep-scroll" id="v6RepScroll"></div>';
      d.body.appendChild(w0);
      w0.querySelector('#v6RepX').onclick = function () { w0.classList.remove('on'); };
      this.el = w0;
      var self = this;
      w0.querySelector('#v6RepScroll').addEventListener('scroll', function (e) {
        var cards = w0.querySelectorAll('.rep-card');
        var i = Math.round(e.target.scrollTop / e.target.clientHeight);
        self.idx = i;
        w0.querySelectorAll('.rep-dots i').forEach(function (n, k) { n.classList.toggle('on', k === i); });
      });
    },
    paint: function () {
      var D = Stats.load();
      var songs = Object.keys(D.songs).map(function (k) { return D.songs[k]; }).sort(function (a, b) { return b.n - a.n; });
      var arts = Object.keys(D.artists).map(function (k) { return { n: k, v: D.artists[k] }; }).sort(function (a, b) { return b.v - a.v; });
      var totalH = Math.round(D.totalSec / 3600 * 10) / 10;
      var mins = Math.round(D.totalSec / 60);
      var minutesTxt = mins >= 1 ? (fmtNum(mins) + ' 分钟') : (Math.round(D.totalSec) + ' 秒');
      var maxH = Math.max.apply(null, D.hours.concat([1]));
      var peak = D.hours.indexOf(Math.max.apply(null, D.hours));
      var days = Object.keys(D.days).length;
      var top1 = songs[0] || { name: '还没有', n: 0, artist: '' };
      var now = new Date(), isYear = now.getMonth() === 11;

      var cards = [];
      cards.push('<section class="rep-card" style="--rep-c:#7280ff">'
        + '<div class="rep-k">LISTENING REPORT</div>'
        + '<div class="rep-big">这一年<br>你听了 <em>' + minutesTxt + '</em></div>'
        + '<div class="rep-sub">' + (totalH >= 1 ? '合 ' + totalH + ' 小时' : '还在起步') + ' · 覆盖 ' + days + ' 天<br>播放 ' + songs.reduce(function (s, x) { return s + x.n; }, 0) + ' 次</div>'
        + '<div class="rep-foot"><span>流体云音乐</span><span>' + now.getFullYear() + '</span></div></section>');

      cards.push('<section class="rep-card" style="--rep-c:#8c99ff">'
        + '<div class="rep-k">TOP ARTISTS</div>'
        + '<div class="rep-big">听得最多的是</div>'
        + '<div class="rep-sub" style="font-size:26px;color:#fff;font-weight:600;margin-top:10px">' + esc(arts[0] ? arts[0].n : '还没有人') + '</div>'
        + '<div class="rep-list">' + arts.slice(0, 5).map(function (a, i) {
          return '<div class="rep-li"><i>0' + (i + 1) + '</i><b>' + esc(a.n) + '</b><span>' + a.v + ' 次</span></div>';
        }).join('') + '</div>'
        + '<div class="rep-foot"><span>这一年最常按下了播放</span><span></span></div></section>');

      cards.push('<section class="rep-card" style="--rep-c:#59c2ff">'
        + '<div class="rep-k">ON REPEAT</div>'
        + '<div class="rep-big">单曲循环王</div>'
        + '<div class="rep-sub" style="font-size:22px;color:#fff;margin-top:12px">' + esc(top1.name) + '</div>'
        + '<div class="rep-sub">' + esc(top1.artist || '') + ' · 播放 ' + (top1.n || 0) + ' 次</div>'
        + '<div class="rep-list">' + songs.slice(1, 5).map(function (x, i) {
          return '<div class="rep-li"><i>0' + (i + 2) + '</i><b>' + esc(x.name) + '</b><span>' + x.n + ' 次</span></div>';
        }).join('') + '</div>'
        + '<div class="rep-foot"><span>有些歌就是要反复听</span><span></span></div></section>');

      cards.push('<section class="rep-card" style="--rep-c:#ff8fa3">'
        + '<div class="rep-k">YOUR RHYTHM</div>'
        + '<div class="rep-big">你最常在 <em>' + (peak >= 0 ? peak : '?') + '</em> 点听歌</div>'
        + '<div class="rep-bars">' + D.hours.map(function (v) {
          return '<i style="height:' + Math.max(3, v / maxH * 100) + '%"></i>';
        }).join('') + '</div>'
        + '<div class="rep-sub">0 点 — 23 点 · 每一格都是那天的你</div>'
        + '<div class="rep-foot"><span>凌晨的歌最难删</span><span></span></div></section>');

      cards.push('<section class="rep-card" style="--rep-c:#b18cff">'
        + '<div class="rep-k">SEE YOU NEXT YEAR</div>'
        + '<div class="rep-big">' + (isYear ? '十二月了<br>今年就到这吧' : '下一次<br>继续一起听') + '</div>'
        + '<div class="rep-sub">数据只存在这台设备上，不上传<br>流体云音乐 · 桐梓林雨季</div>'
        + '<div class="rep-act"><button id="v6RepCard">生成分享卡</button></div>'
        + '<div class="rep-foot"><span>液体一样流动的一年</span><span></span></div></section>');

      var sc = $('#v6RepScroll');
      sc.innerHTML = cards.join('') + '<div class="rep-dots">' + cards.map(function (_, i) { return '<i class="' + (i === 0 ? 'on' : '') + '"></i>'; }).join('') + '</div>';
      var b = $('#v6RepCard');
      if (b) b.onclick = function () { Rep.shareCard(); };
    },
    shareCard: function () {
      var D = Stats.load();
      var songs = Object.keys(D.songs).map(function (k) { return D.songs[k]; }).sort(function (a, b) { return b.n - a.n; });
      var arts = Object.keys(D.artists).map(function (k) { return { n: k, v: D.artists[k] }; }).sort(function (a, b) { return b.v - a.v; });
      var cv = el('canvas'); cv.width = 1080; cv.height = 1600;
      var c = cv.getContext('2d');
      var g = c.createLinearGradient(0, 0, 1080, 1600);
      g.addColorStop(0, '#0b0d16'); g.addColorStop(1, '#161a2e');
      c.fillStyle = g; c.fillRect(0, 0, 1080, 1600);
      c.fillStyle = 'rgba(114,128,255,.22)';
      c.beginPath(); c.arc(920, 220, 300, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,.5)'; c.font = '500 26px "PingFang SC",sans-serif';
      c.fillText('2026 年度听歌报告', 80, 150);
      c.fillStyle = '#fff'; c.font = '700 84px "PingFang SC",sans-serif';
      c.fillText(Math.round(D.totalSec / 60) + ' 分钟', 80, 300);
      c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '400 28px "PingFang SC",sans-serif';
      c.fillText('听过 ' + Object.keys(D.songs).length + ' 首 · 最爱 ' + (arts[0] ? arts[0].n : '—'), 80, 356);
      c.font = '500 30px "PingFang SC",sans-serif'; c.fillStyle = 'rgba(255,255,255,.8)';
      c.fillText('TOP 5', 80, 480);
      songs.slice(0, 5).forEach(function (x, i) {
        c.fillStyle = 'rgba(255,255,255,.35)'; c.font = '400 26px "PingFang SC",sans-serif';
        c.fillText('0' + (i + 1), 80, 560 + i * 84);
        c.fillStyle = '#fff'; c.font = '500 34px "PingFang SC",sans-serif';
        c.fillText(String(x.name).slice(0, 22), 140, 560 + i * 84);
        c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,.4)'; c.font = '400 24px "PingFang SC",sans-serif';
        c.fillText(x.n + ' 次', 1000, 560 + i * 84); c.textAlign = 'left';
      });
      c.fillStyle = 'rgba(255,255,255,.3)'; c.font = '400 24px "PingFang SC",sans-serif';
      c.fillText('流体云音乐 · @桐梓林雨季', 80, 1520);
      cv.toBlob(function (b) {
        Share.blob = b;
        var url = URL.createObjectURL(b);
        Share.open('');
        $('#v6Shot').src = url;
      }, 'image/png', 0.94);
    }
  };

  /* ================= 9. 注入 UI ================= */
  function injectPlayerBtns() {
    var top = $('.p-top'); if (!top || $('#v6BtnQueue')) return;
    var q = el('button', 'v6-btn', '<svg viewBox="0 0 24 24"><path d="M4 6h11v2H4zm0 5h11v2H4zm0 5h7v2H4zm14-9v7.2a2.8 2.8 0 1 0 2 2.7V5h-2z"/></svg>');
    q.id = 'v6BtnQueue'; q.title = '播放队列'; q.setAttribute('aria-label', '播放队列');
    var v = el('button', 'v6-btn', '<svg viewBox="0 0 24 24"><path d="M4 14h2v6H4zm4-5h2v11H8zm4 3h2v8h-2zm4-8h2v16h-2zm4 5h2v11h-2z"/></svg>');
    v.id = 'v6BtnVis'; v.title = '频谱可视化'; v.setAttribute('aria-label', '频谱');
    var cl = $('#pClose');
    if (cl) { top.insertBefore(q, cl); top.insertBefore(v, cl); }
    else { top.appendChild(q); top.appendChild(v); }
    q.onclick = function () { QueueUI.open(); };
    v.onclick = function () { Vis.on ? Vis.disable() : Vis.enable(); };
  }

  function injectDownloadBtn() {
    var badges = $('#pBadges'); if (!badges) return;
    if ($('#v6DlBtn')) return;
    var b = el('button', 'v6-dl', '离线'); b.id = 'v6DlBtn';
    b.onclick = function () { dl.busy ? null : startDownload(); };
    badges.appendChild(b);
    dlPaint();
  }

  function injectMeRows() {
    var apk = $('#liApk'); if (!apk || $('#liV6Off')) return;
    var row = el('div', 'li'); row.id = 'liV6Off';
    row.innerHTML = '<div class="lt"><b>离线缓存</b><small id="v6MeOffTxt">已存 0 首 · 0M</small></div><span class="st">管理</span>';
    apk.parentNode.insertBefore(row, apk.nextSibling);
    if (Float.supported()) {
      var rf = el('div', 'li'); rf.id = 'liV6Float';
      rf.innerHTML = '<div class="lt"><b>桌面歌词</b><small>悬浮在其他应用上显示歌词</small></div><span class="st">关闭</span>';
      row.parentNode.insertBefore(rf, row.nextSibling);
      rf.onclick = function () { Float.toggle(); };
    }
    var row2 = el('div', 'li'); row2.id = 'liV6Rep';
    row2.innerHTML = '<div class="lt"><b>年度听歌报告<em class="tag">NEW</em></b><small>2026 · 这一年的歌</small></div><span class="st on">查看</span>';
    row.parentNode.insertBefore(row2, (document.getElementById('liV6Float') || row).nextSibling);
    row.onclick = function () { DlUI.open(); };
    row2.onclick = function () { Rep.open(); };
    Off.list().then(function (a) {
      var t = $('#v6MeOffTxt');
      if (t) t.textContent = '已存 ' + a.length + ' 首 · ' + fmtSize(a.reduce(function (s, x) { return s + (x.size || 0); }, 0));
    });
  }

  /* 长按歌词生成分享卡 */
  function bindLongPress() {
    var box = $('#lyrBox'); if (!box) return;
    var timer = 0, lineText = '';
    box.addEventListener('pointerdown', function (e) {
      var line = e.target.closest && e.target.closest('.lrc-line');
      if (!line) return;
      lineText = (line.querySelector('.content-text') || {}).textContent || line.textContent || '';
      timer = setTimeout(function () { if (lineText) Share.open(lineText); }, 520);
    });
    ['pointerup', 'pointermove', 'pointercancel', 'pointerleave'].forEach(function (ev) {
      box.addEventListener(ev, function () { clearTimeout(timer); });
    });
  }

  var meObs = new MutationObserver(function () { injectMeRows(); });
  /* 顶栏统一顺序：队列 → 频谱 → 音效 → 蓝牙 → 收起 */
  function layoutTop() {
    var top = $('.p-top'); if (!top) return;
    ['v6BtnQueue', 'v6BtnVis', 'btnFx', 'btChip', 'pClose'].forEach(function (id) {
      var e = document.getElementById(id);
      if (e) top.appendChild(e);
    });
  }

  /* 宽屏：把歌词/评论胶囊并入顶栏，与按钮同一排 */
  function segDock() {
    var seg = $('#pSeg'), top = $('.p-top'), pp2 = $('.pp2');
    if (!seg || !top || !pp2) return;
    var wide = window.innerWidth >= 820;
    if (wide) { if (seg.parentNode !== top) top.insertBefore(seg, top.firstChild); }
    else { if (seg.parentNode !== pp2) pp2.insertBefore(seg, pp2.firstChild); }
  }
  window.addEventListener('resize', function () { segDock(); layoutTop(); });

  function boot() {
    injectPlayerBtns();
    injectDownloadBtn();
    injectMeRows();
    bindLongPress();
    QueueUI.count();
    Off.list().then(function (a) {
      /* 预取 blob URL，切歌即用 */
      a.forEach(function (x) { if (x.blob) Off.memo[x.id] = URL.createObjectURL(x.blob); });
    });
    meObs.observe(d.body, { childList: true, subtree: true });
    segDock(); layoutTop();
    setTimeout(function(){ segDock(); layoutTop(); }, 600);
    setTimeout(function(){ segDock(); layoutTop(); }, 2000);
    setTimeout(layoutTop, 2000);
    App.on('song', function () { setTimeout(layoutTop, 40); });
    var badges = $('#pBadges');
    if (badges) new MutationObserver(function () { ensureDlBtn(); }).observe(badges, { childList: true });
    App.on('song', function () { setTimeout(ensureDlBtn, 0); setTimeout(dlPaint, 60); });
    App.on('meta', function () { setTimeout(ensureDlBtn, 0); });
    d.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('#liV6Off')) DlUI.open();
      if (e.target.closest && e.target.closest('#liV6Rep')) Rep.open();
    });
    w.addEventListener('resize', function () { Vis.resize(); });
    Float.init();
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else boot();


  /* ================= 桌面歌词（APK 原生悬浮窗） ================= */
  var Float = (function () {
    var KEY = 'fc5.float';
    var N = window.LiutiNative;
    var ok = !!(N && N.lyricFloat);
    var on = (localStorage.getItem(KEY) === '1') || LSget(KEY, false) === true;
    var last = '', timer = null, lastInfo = '';

    function supported() { return ok; }
    function isOn() { return ok && on; }
    function push(line, info, playing) {
      if (!on) return;
      try { N.lyric(line || '', info || '', !!playing); } catch (e) {}
    }
    function nextLine() {
      var curEl = document.querySelector('#lyrTrack .lrc-line.on');
      if (!curEl) return '';
      var nx = curEl.nextElementSibling;
      while (nx && !nx.classList.contains('lrc-line')) nx = nx.nextElementSibling;
      if (!nx) return '';
      var e = nx.querySelector('.content-text') || nx.querySelector('.content');
      return e ? (e.textContent || '').trim() : '';
    }
    function cur() {
      var e = document.querySelector('#lyrTrack .lrc-line.on .content-text')
        || document.querySelector('#lyrTrack .lrc-line.on .content');
      var t = e ? (e.textContent || '').trim() : '';
      var s = App.current && App.current();
      var info = s ? ((s.name || '') + (s.artist ? ' · ' + s.artist : '')) : '流体云音乐';
      var a = App.audio;
      var playing = a ? (!a.paused && !a.ended) : false;
      return {
        line: t, next: nextLine(), info: info, playing: playing,
        pos: a ? (a.currentTime || 0) : 0,
        dur: (a && isFinite(a.duration)) ? a.duration : 0
      };
    }
    function tick() {
      if (!on) return;
      var c = cur();
      window.__liutiFloatOn = true;
      /* 新版壳：每帧带上下一句与进度，供双行歌词和进度条使用 */
      if (N.lyricEx) {
        try {
          N.lyricEx(JSON.stringify({
            line: c.line, next: c.next, info: c.info, playing: c.playing,
            pos: c.pos, dur: c.dur
          }));
        } catch (e) {}
        return;
      }
      if (c.line !== last || c.info !== lastInfo) {
        last = c.line; lastInfo = c.info;
        push(c.line, c.info, c.playing);
      }
    }
    function start() {
      if (!ok) return;
      if (on && N.hasOverlay && !N.hasOverlay()) { request(); return; }
      on = true;
      try { localStorage.setItem(KEY, '1'); } catch (e) {}
      window.__liutiFloatOn = true;
      try { N.lyricFloat(true); } catch (e) {}
      clearInterval(timer);
      timer = setInterval(tick, 350);
      tick(); paintRow();
    }
    function stop() {
      on = false;
      try { localStorage.setItem(KEY, '0'); } catch (e) {}
      window.__liutiFloatOn = false;
      clearInterval(timer); timer = null;
      try { N.lyricFloat(false); } catch (e) {}
      paintRow();
    }
    function request() {
      try { N.requestOverlay(); } catch (e) {}
      App.toast('去系统里允许「显示在其他应用上层」，回来就自动出现');
    }
    function toggle() { on ? stop() : start(); }
    /* 原生悬浮窗“关闭”按钮回调 */
    try { w.__liutiFloatStop = stop; } catch (e) {}

    function paintRow() {
      var r = $('#liV6Float'); if (!r) return;
      var st = r.querySelector('.st');
      var sub = r.querySelector('small');
      if (st) { st.textContent = on ? '已开' : '关闭'; st.classList.toggle('on', on); }
      if (sub) sub.textContent = on ? '双行歌词 · 长按调字号 / 锁定位置' : '悬浮在其他应用上显示歌词';
    }

    function init() {
      if (!ok) return;
      if (on) { setTimeout(start, 900); }
      window.addEventListener('liuti:floatoff', function () { stop(); App.toast('桌面歌词已关闭'); });
    }
    return { supported: supported, on: isOn, toggle: toggle, start: start, stop: stop, init: init, paint: paintRow };
  })();

  /* 对外 */
  w.LiuV6 = { Queue: QueueUI, Offline: Off, Vis: Vis, Share: Share, Rep: Rep, Stats: Stats, Bus: Bus, Float: Float };
})(window, document);
