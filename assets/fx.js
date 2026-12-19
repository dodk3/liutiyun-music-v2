/* 流体云 V5 · 音效引擎 Pro + 蓝牙耳机识别 */
(function () {
  var w = window;
  var A = function () { return document.getElementById('audio'); };
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('fc5.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('fc5.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ---------- 蓝牙 / 输出设备 ---------- */
  var bt = { name: '', id: '', kind: '' };

  function pretty(label) {
    var s = String(label || '').replace(/\s+/g, ' ').trim();
    s = s.replace(/^(Default|Communications|默认|通讯)\s*[-–—:]\s*/i, '');
    s = s.replace(/\s*\((?:Bluetooth|蓝牙)\)\s*$/i, '');
    return s;
  }
  function looksBt(s) {
    return /bt|bluetooth|蓝牙|airpods|buds|freebuds|wh-|wf-|beats|soundcore|redmi|mi\s*buds|耳机|headphone|headset|earbud/i.test(s || '');
  }

  function paintChip() {
    var chip = document.getElementById('btChip');
    if (!chip) return;
    if (bt.name) {
      chip.hidden = false;
      chip.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 3v18l5-4.2-10-7.6 10-3.4L12 21"/></svg><span>' + bt.name.replace(/[<>&]/g, '') + '</span>';
    } else {
      chip.hidden = true;
    }
  }

  function scanBt(silent) {
    var native = null;
    if (window.LiutiNative && window.LiutiNative.btName) {
      try {
        var nm = window.LiutiNative.btName();
        if (nm && nm !== 'null' && String(nm).trim()) native = { name: pretty(String(nm).trim()), kind: 'native' };
      } catch (e) {}
    }
    var settle = function (web) {
      var next = native || web || { name: '', id: '', kind: '' };
      if (next.name !== bt.name || next.kind !== bt.kind) {
        bt = { name: next.name || '', id: next.id || '', kind: next.kind || '' };
      }
      paintChip();
      paintSheet();
    };
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) { settle(null); return; }
    navigator.mediaDevices.enumerateDevices().then(function (list) {
      var hit = null, fallback = null;
      list.forEach(function (d) {
        if (d.kind !== 'audiooutput') return;
        var lb = pretty(d.label);
        if (!lb) return;
        var isDefault = /^(default|默认|内置|扬声器|speaker|听筒|earpiece|phone|手机)/i.test(lb);
        if (!isDefault && !fallback) fallback = { name: lb, id: d.deviceId };
        if (looksBt(lb)) hit = { name: lb, id: d.deviceId };
      });
      settle(hit || fallback);
    }).catch(function () { settle(null); });
  }

  /* 用户主动选择输出设备（同时把当前音频切到那台） */
  function pickOutput() {
    var md = navigator.mediaDevices;
    if (!md) { toast('这个浏览器不支持选设备'); return; }
    if (md.selectAudioOutput) {
      md.selectAudioOutput().then(function (d) {
        bt = { name: pretty(d.label) || '耳机', id: d.deviceId, kind: 'sink' };
        paintChip();
        if (A() && A().setSinkId && d.deviceId) {
          A().setSinkId(d.deviceId).then(function () { toast('已切到 ' + bt.name); })
            .catch(function () { toast('已识别 ' + bt.name + '，输出仍需系统切换'); });
        } else { toast('已识别 ' + bt.name); }
        saveBt();
      }).catch(function (e) {
        if (String(e && e.name) === 'NotAllowedError') return;
        md.enumerateDevices().then(function () { toast('没拿到设备名，请在系统里确认蓝牙已连'); });
      });
      return;
    }
    toast('系统没开放设备选择，请在通知栏切到蓝牙耳机');
  }

  function saveBt() { LS.set('bt', bt); }
  function loadBt() {
    var s = LS.get('bt', null);
    if (s && s.name) { bt = s; paintChip(); }
  }

  /* ---------- 音效引擎 ---------- */
  var PRESETS = {
    flat: { name: '原声', b: 0, m: 0, t: 0, p: 0, w: 0, g: 0 },
    pop: { name: '流行', b: 3.5, m: -1.5, t: 2.5, p: 2, w: 18, g: 1 },
    vocal: { name: '人声', b: -2, m: 3.5, t: 1, p: 4.5, w: 0, g: 1.5 },
    classic: { name: '古典', b: 1, m: 0, t: 1.5, p: 1, w: 34, g: 0.5 },
    rock: { name: '摇滚', b: 5, m: -2.5, t: 3.5, p: 3, w: 12, g: 1.5 },
    edm: { name: '电子', b: 6.5, m: -3, t: 3, p: 1, w: 44, g: 2 },
    night: { name: '深夜', b: 2.5, m: -3.5, t: -1.5, p: -2, w: 8, g: 3 }
  };

  var fx = {
    on: false, preset: 'flat',
    p: { b: 0, m: 0, t: 0, p: 0, w: 0, g: 0 },
    ctx: null, src: null, nodes: {}, ready: false
  };

  function buildChain() {
    var ctx = fx.ctx;
    var src = fx.src;
    var n = fx.nodes;
    n.pre = ctx.createGain();
    n.bass = ctx.createBiquadFilter(); n.bass.type = 'lowshelf'; n.bass.frequency.value = 110;
    n.mid = ctx.createBiquadFilter(); n.mid.type = 'peaking'; n.mid.frequency.value = 900; n.mid.Q.value = 0.85;
    n.pres = ctx.createBiquadFilter(); n.pres.type = 'peaking'; n.pres.frequency.value = 3200; n.pres.Q.value = 1.1;
    n.treb = ctx.createBiquadFilter(); n.treb.type = 'highshelf'; n.treb.frequency.value = 7200;
    n.comp = ctx.createDynamicsCompressor();
    n.comp.threshold.value = -18; n.comp.knee.value = 22; n.comp.ratio.value = 2.6;
    n.comp.attack.value = 0.008; n.comp.release.value = 0.22;
    n.out = ctx.createGain();

    /* 立体声宽度：左右交叉 + 微延时 */
    n.split = ctx.createChannelSplitter(2);
    n.merge = ctx.createChannelMerger(2);
    n.gL = ctx.createGain(); n.gR = ctx.createGain();
    n.xL = ctx.createGain(); n.xR = ctx.createGain();
    n.dL = ctx.createDelay(0.05); n.dL.delayTime.value = 0.011;
    n.dR = ctx.createDelay(0.05); n.dR.delayTime.value = 0.011;
    n.xL.gain.value = 0; n.xR.gain.value = 0;

    src.connect(n.pre);
    n.pre.connect(n.bass); n.bass.connect(n.mid); n.mid.connect(n.pres);
    n.pres.connect(n.treb); n.treb.connect(n.split);

    n.split.connect(n.gL, 0); n.gL.connect(n.merge, 0, 0);
    n.split.connect(n.gR, 1); n.gR.connect(n.merge, 0, 1);
    n.split.connect(n.dL, 0); n.dL.connect(n.xL); n.xL.connect(n.merge, 0, 1);
    n.split.connect(n.dR, 1); n.dR.connect(n.xR); n.xR.connect(n.merge, 0, 0);

    n.merge.connect(n.comp); n.comp.connect(n.out);
    n.out.connect((w.LiuBus && w.LiuBus.master) ? w.LiuBus.master : ctx.destination);
    fx.ready = true;
  }

  function apply() {
    if (!fx.ready) return;
    var p = fx.p, n = fx.nodes;
    var now = fx.ctx.currentTime;
    n.bass.gain.setTargetAtTime(p.b, now, 0.06);
    n.mid.gain.setTargetAtTime(p.m, now, 0.06);
    n.pres.gain.setTargetAtTime(p.p, now, 0.06);
    n.treb.gain.setTargetAtTime(p.t, now, 0.06);
    n.out.gain.setTargetAtTime(Math.pow(10, p.g / 20), now, 0.06);
    var x = Math.max(0, Math.min(1, p.w / 100));
    n.xL.gain.setTargetAtTime(x * 0.62, now, 0.08);
    n.xR.gain.setTargetAtTime(x * 0.62, now, 0.08);
    n.gL.gain.setTargetAtTime(1 - x * 0.18, now, 0.08);
    n.gR.gain.setTargetAtTime(1 - x * 0.18, now, 0.08);
  }

  function corsOk(url) {
    if (!url) return Promise.resolve(false);
    if (/^blob:|^data:/.test(url)) return Promise.resolve(true);
    return fetch(url, { method: 'HEAD', mode: 'cors', cache: 'no-store' })
      .then(function (r) {
        var acao = r.headers.get('access-control-allow-origin');
        return acao === '*' || (acao && acao !== 'null') || r.type === 'opaque';
      })
      .catch(function () { return false; });
  }

  function enable(silent) {
    var a = A();
    if (!a) return;
    if (!fx.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { if (!silent) toast('这台设备不支持音效引擎'); return; }
      fx.ctx = new AC();
    }
    if (fx.ctx.state === 'suspended') fx.ctx.resume();
    if (fx.ready) {
      fx.on = true;
      try { fx.src.disconnect(); } catch (e) {}
      try { fx.src.connect(fx.nodes.pre); } catch (e) {}
      try { fx.nodes.out.connect((w.LiuBus && w.LiuBus.master) ? w.LiuBus.master : fx.ctx.destination); } catch (e) {}
      apply(); paintSheet(); return;
    }

    corsOk(a.currentSrc || a.src).then(function (ok) {
      if (!ok) {
        if (!silent) toast('这个音源不给跨域，音效放不了（换 QQ 源试试）');
        paintSheet();
        return;
      }
      try {
        var t0 = a.currentTime || 0;
        var playing = !a.paused && !a.ended;
        /* crossOrigin 必须在加载前设好，否则 MediaElementSource 会静音 */
        if (a.crossOrigin !== 'anonymous') {
          a.crossOrigin = 'anonymous';
          if (a.getAttribute('src')) { try { a.load(); } catch (e) {} }
        }
        var bus = (w.LiuBus && w.LiuBus.take) ? w.LiuBus.take() : null;
        if (bus) { fx.ctx = bus.ctx; fx.src = bus.src; }
        else {
          fx.src = fx.ctx.createMediaElementSource(a);
          if (w.LiuBus && w.LiuBus.adopt) w.LiuBus.adopt(fx.ctx, fx.src);
        }
        buildChain();
        fx.on = true;
        apply();

        var resume = function () {
          if (t0 > 0.4) { try { a.currentTime = t0; } catch (e) {} }
          if (playing) { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); }
        };
        if (a.readyState >= 2) resume();
        else a.addEventListener('canplay', resume, { once: true });
        setTimeout(resume, 1600);

        /* 跨域挂了就自动退回原声，别让用户面对静音 */
        var guard = setTimeout(function () {
          if (a.error) { a.removeEventListener('error', onErr); }
        }, 6000);
        var onErr = function () {
          clearTimeout(guard);
          fx.on = false;
          paintSheet();
          toast('音源跨域失败，已回到原声');
          var pr = a.play(); if (pr && pr.catch) pr.catch(function () {});
        };
        a.addEventListener('error', onErr, { once: true });

        paintSheet();
        if (!silent) toast('音效引擎已开启 · ' + PRESETS[fx.preset].name);
      } catch (e) {
        fx.on = false;
        paintSheet();
        if (!silent) toast('音效挂载失败，已保持原声');
      }
    });
  }

  function disable() {
    fx.on = false;
    /* 拆不掉 MediaElementSource，只能把音效归零（浏览器限制） */
    if (fx.ready) {
      fx.p = { b: 0, m: 0, t: 0, p: 0, w: 0, g: 0 };
      apply();
      try { fx.nodes.out.disconnect(); } catch (e) {}
      try { fx.src.connect((w.LiuBus && w.LiuBus.master) ? w.LiuBus.master : fx.ctx.destination); } catch (e) {}
    }
    paintSheet();
  }

  function setPreset(k) {
    fx.preset = k;
    var pr = PRESETS[k];
    if (!pr) return;
    fx.p = { b: pr.b, m: pr.m, t: pr.t, p: pr.p, w: pr.w, g: pr.g };
    LS.set('fxp', { preset: k, p: fx.p });
    if (fx.on) apply();
    paintSheet();
  }

  /* ---------- 面板 ---------- */
  function ensureSheet() {
    if (document.getElementById('fxSheet')) return;
    var d = document.createElement('div');
    d.className = 'sheet fx';
    d.id = 'fxSheet';
    d.innerHTML = '<div class="mask" data-close></div><div class="panel">'
      + '<div class="ph"><div><b>音效引擎 <em class="fx-pro">PRO</em></b><small id="fxOut">输出：系统默认</small></div><button class="x" data-close>✕</button></div>'
      + '<div class="fx-top"><span>耳机音效</span><button class="fx-sw" id="fxSw" role="switch"></button></div>'
      + '<div class="fx-presets" id="fxPresets"></div>'
      + '<div class="fx-sliders" id="fxSliders"></div>'
      + '<div class="fx-foot"><button class="btn-ghost" id="fxReset">恢复原声</button><button class="btn-ghost" id="fxPickBt">检测耳机</button></div>'
      + '<div class="fx-note">音效在浏览器里实时处理，切歌不会掉。要求音源允许跨域，QQ 源一般可以，网易白名单源也可以。</div>'
      + '</div>';
    document.body.appendChild(d);

    d.addEventListener('click', function (e) {
      if (e.target.hasAttribute && e.target.hasAttribute('data-close')) d.classList.remove('on');
    });

    var ps = d.querySelector('#fxPresets');
    Object.keys(PRESETS).forEach(function (k) {
      var b = document.createElement('button');
      b.className = 'fx-chip';
      b.dataset.k = k;
      b.textContent = PRESETS[k].name;
      b.onclick = function () {
        setPreset(k);
        if (!fx.on) enable();
      };
      ps.appendChild(b);
    });

    var sl = d.querySelector('#fxSliders');
    [
      ['b', '低音', -12, 12], ['m', '中音', -12, 12], ['t', '高音', -12, 12],
      ['w', '声场', 0, 100], ['g', '增益', -6, 8]
    ].forEach(function (row) {
      var wrap = document.createElement('div');
      wrap.className = 'fx-row';
      wrap.innerHTML = '<label>' + row[1] + '</label><input type="range" data-k="' + row[0] + '" min="' + row[2] + '" max="' + row[3] + '" step="0.5"><b data-v="' + row[0] + '">0</b>';
      sl.appendChild(wrap);
    });
    sl.addEventListener('input', function (e) {
      var k = e.target.dataset.k;
      if (!k) return;
      fx.p[k] = parseFloat(e.target.value);
      fx.preset = 'custom';
      if (fx.on) apply();
      LS.set('fxp', { preset: 'custom', p: fx.p });
      paintSheet();
    });

    d.querySelector('#fxSw').onclick = function () { fx.on ? disable() : enable(); };
    d.querySelector('#fxReset').onclick = function () { setPreset('flat'); if (!fx.on) enable(); };
    d.querySelector('#fxPickBt').onclick = function () { pickOutput(); };
  }

  function paintSheet() {
    var d = document.getElementById('fxSheet');
    if (!d) return;
    var sw = d.querySelector('#fxSw');
    sw.classList.toggle('on', fx.on);
    var out = d.querySelector('#fxOut');
    if (out) out.textContent = '输出：' + (bt.name ? bt.name + (bt.kind === 'sink' ? ' · 已切换' : ' · 已连接') : '系统默认');
    Array.prototype.forEach.call(d.querySelectorAll('.fx-chip'), function (b) {
      b.classList.toggle('on', b.dataset.k === fx.preset);
    });
    d.querySelectorAll('#fxSliders input').forEach(function (inp) {
      var v = fx.p[inp.dataset.k] || 0;
      if (document.activeElement !== inp) inp.value = v;
      var lab = d.querySelector('[data-v="' + inp.dataset.k + '"]');
      if (lab) lab.textContent = (v > 0 ? '+' : '') + (Math.round(v * 10) / 10);
    });
    d.classList.toggle('is-on', fx.on);
  }

  function openSheet() {
    ensureSheet();
    paintSheet();
    document.getElementById('fxSheet').classList.add('on');
  }

  /* ---------- 挂进播放器 ---------- */
  function inject() {
    var top = document.querySelector('.p-top');
    if (top && !document.getElementById('btChip')) {
      var chip = document.createElement('div');
      chip.className = 'bt-chip';
      chip.id = 'btChip';
      chip.hidden = true;
      chip.title = '当前音频输出设备';
      chip.onclick = pickOutput;
      top.appendChild(chip);

      var fxBtn = document.createElement('button');
      fxBtn.className = 'pbtn fx-btn';
      fxBtn.id = 'btnFx';
      fxBtn.setAttribute('aria-label', '音效');
      fxBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 12h2.2l2-6 3 12 2.6-9 2 6H21"/></svg>';
      fxBtn.onclick = openSheet;
      top.appendChild(fxBtn);
    }
    paintChip();
  }

  function toast(msg) {
    if (window.App && App.toast) { try { App.toast(msg); return; } catch (e) {} }
    var t = document.getElementById('v5toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'v5toast';
      t.className = 'v5-toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }

  /* 恢复上次的音效设置 */
  function restore() {
    var s = LS.get('fxp', null);
    if (s && s.p) { fx.preset = s.preset || 'custom'; fx.p = s.p; }
    loadBt();
  }

  /* ---------- 原生壳（APK）：把播放状态推给系统，锁屏/原子岛就有卡片 ---------- */
  function hookNative() {
    var N = window.LiutiNative;
    if (!N) return;
    var a = A();
    if (a) {
      var push = function () {
        try {
          var t = (document.getElementById('pTitle') || {}).textContent || '';
          var ar = (document.getElementById('pArtist') || {}).textContent || '';
          if (t === '未播放') t = '流体云音乐';
          N.media(t, ar, !a.paused && !a.ended);
        } catch (e) {}
      };
      ['play', 'pause', 'loadedmetadata', 'ended'].forEach(function (ev) { a.addEventListener(ev, push); });
      setInterval(function () { if (a && !a.paused) push(); }, 8000);
      setTimeout(push, 1200);
    }
    try {
      if (N.isVivo && N.isVivo()) document.documentElement.setAttribute('data-vendor', 'vivo');
    } catch (e) {}
  }

  function init() {
    restore();
    inject();
    hookNative();
    scanBt(true);
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', function () { scanBt(true); });
    }
    /* APK：每 4 秒探一次，断开即消失、重连即出现 */
    if (window.LiutiNative && window.LiutiNative.btName) {
      setInterval(function () { scanBt(true); }, 4000);
    }
    /* 播放器每次打开时刷新一次设备名 */
    var pl = document.getElementById('player');
    if (pl) {
      new MutationObserver(function () {
        if (pl.classList.contains('on')) { inject(); scanBt(true); }
      }).observe(pl, { attributes: true, attributeFilter: ['class'] });
    }
  }

  window.FX = { open: openSheet, enable: enable, disable: disable, preset: setPreset, pick: pickOutput, state: fx,
    name: function () { return (PRESETS[fx.preset] || { name: '自定义' }).name; },
    on: function () { return !!fx.on; } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
