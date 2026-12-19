/* ============================================================
   流体云 · 一起听（轮询房间）
   - 房主端上报 歌曲/播放状态/进度，访客端 2.5s 轮询并跟随
   - 访客只接收不回推，避免控制回环
   ============================================================ */
(function (w, d) {
  'use strict';
  var App = w.App;
  if (!App) return;

  var POLL_GUEST = 2500;
  var POLL_HOST = 5000;
  var DRIFT = 4;            // 进度偏差超过 4s 才校正
  var SEEK_WAIT = 12000;    // 切歌后等待可 seek 的最长时间

  var state = {
    code: '', role: '',          // role: host | guest
    timer: 0, pushTimer: 0, pollTimer: 0,
    lastTs: 0, listeners: 0, fail: 0,
    pendingSeek: -1, seekBound: false,
    busy: false, closed: false
  };

  function token() {
    try {
      var t = localStorage.getItem('fc3.token') || '';
      return (t && t !== 'local') ? t : '';
    } catch (e) { return ''; }
  }
  function loggedIn() { return !!token() && !!(App.user && App.user()); }

  /* 不用 App.http：它会对 ok:false 直接 throw，丢掉 closed 等业务标记 */
  function api(path, body) {
    var gw = (App.CFG && App.CFG.relayToken) || '';
    return fetch(App.relay() + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Token': token(),
        'Authorization': 'Bearer ' + gw
      },
      body: JSON.stringify(body || {})
    }).then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, net: true, err: '网络异常' }; });
  }

  function mapSong(s) {
    return {
      id: String(s.id), mid: s.mid || '', src: s.src || '',
      name: s.name || '', artist: s.artist || '',
      cover: s.cover || s.pic || '', dur: s.dur || 0
    };
  }

  function songSnapshot() {
    var s = App.current && App.current();
    if (!s || !s.id) return null;
    return mapSong(s);
  }

  /* 同步房主当前队列（最多 50 首），访客切歌时整单跟随 */
  function queueSnapshot() {
    var S = App.S;
    if (!S || !S.queue || !S.queue.length) return { queue: [], qi: 0 };
    var qi = Math.max(0, Math.min(S.qi || 0, S.queue.length - 1));
    return { queue: S.queue.slice(0, 50).map(mapSong), qi: qi };
  }

  function toast(msg) { if (App.toast) App.toast(msg); }

  /* ---------------- 房主上报 ---------------- */
  function pushState(immediate) {
    if (state.role !== 'host' || !state.code) return;
    clearTimeout(state.pushTimer);
    var run = function () {
      var a = App.audio;
      var q = queueSnapshot();
      api('/api/v4/room/state', {
        code: state.code,
        song: songSnapshot(),
        playing: !a.paused,
        position: a.currentTime || 0,
        queue: q.queue,
        qi: q.qi
      });
    };
    if (immediate) run();
    else state.pushTimer = setTimeout(run, 350);
  }

  function bindHostEvents() {
    if (state._bound) return;
    state._bound = true;
    App.on('song', function () { if (state.role === 'host') pushState(true); });
    App.on('playing', function () { if (state.role === 'host') pushState(false); });
    try {
      App.audio.addEventListener('seeked', function () {
        if (state.role === 'host') pushState(false);
      });
    } catch (e) {}
    setInterval(function () {
      if (state.role === 'host' && !App.audio.paused) pushState(true);
    }, 3000);
  }

  /* ---------------- 访客跟随 ---------------- */
  function songKey(s) { return s ? (s.src + ':' + s.id) : ''; }

  function tryPendingSeek() {
    if (state.pendingSeek < 0) return;
    var a = App.audio;
    if (a.readyState >= 1 && isFinite(a.duration) && a.duration > 0) {
      try { a.currentTime = Math.min(state.pendingSeek, a.duration - 0.5); } catch (e) {}
      state.pendingSeek = -1;
    }
  }

  function bindSeekReady() {
    if (state.seekBound) return;
    state.seekBound = true;
    var a = App.audio;
    ['loadedmetadata', 'canplay', 'durationchange'].forEach(function (ev) {
      a.addEventListener(ev, tryPendingSeek);
    });
    setInterval(function () { if (state.pendingSeek >= 0) tryPendingSeek(); }, 500);
  }

  function applyRemote(st, serverNow) {
    if (!st || !st.ts) return;
    if (st.ts <= state.lastTs) return;
    state.lastTs = st.ts;

    var a = App.audio;
    var cur = App.current();
    var remoteKey = songKey(st.song);
    var localKey = songKey(cur);

    if (st.song && remoteKey && remoteKey !== localKey) {
      /* 房主切歌：优先整单同步队列，否则单曲替换，并跳到同步进度 */
      state.pendingSeek = st.position || 0;
      bindSeekReady();
      try {
        if (st.queue && st.queue.length) {
          var qi = Math.max(0, Math.min(st.qi || 0, st.queue.length - 1));
          App.playList(st.queue, qi);
        } else {
          App.playList([st.song], 0);
        }
      } catch (e) {}
      setTimeout(tryPendingSeek, 800);
      setTimeout(tryPendingSeek, 2500);
      return;
    }

    if (!cur) return;

    /* 播放 / 暂停对齐（访客本地操作不会回推，无回环） */
    if (st.playing && a.paused) { try { App.toggle(); } catch (e) {} }
    else if (!st.playing && !a.paused) { try { App.toggle(); } catch (e) {} }

    /* 进度对齐：按服务端时间推算当前应在位置 */
    if (isFinite(st.position) && a.readyState >= 1 && isFinite(a.duration) && a.duration > 0) {
      var elapsed = st.playing ? Math.max(0, (serverNow - st.ts) / 1000) : 0;
      var expected = st.position + elapsed;
      if (Math.abs(a.currentTime - expected) > DRIFT) {
        try { a.currentTime = Math.min(expected, a.duration - 0.5); } catch (e) {}
      }
    }
  }

  function baseInterval() {
    return state.role === 'guest' ? POLL_GUEST : POLL_HOST;
  }

  function schedulePoll(delay) {
    clearTimeout(state.pollTimer);
    state.pollTimer = setTimeout(poll, delay);
  }

  function poll() {
    if (!state.code || state.closed) return;
    api('/api/v4/room/poll', { code: state.code }).then(function (j) {
      if (!state.code || state.closed) return;
      if (!j || !j.ok) {
        if (j && j.closed) { closeByServer(); return; }
        /* 网络抖动 / 服务冷启动：退避重试，不退出房间 */
        state.fail++;
        render();
        var back = Math.min(15000, baseInterval() * Math.pow(1.6, Math.min(state.fail, 4)));
        schedulePoll(back);
        return;
      }
      var recovered = state.fail > 0;
      state.fail = 0;
      state.listeners = j.listeners || 1;
      if (state.role === 'guest') applyRemote(j.state, j.server_time || Date.now());
      render();
      if (recovered) schedulePoll(baseInterval());
      else schedulePoll(baseInterval());
    }).catch(function () {
      state.fail++;
      schedulePoll(Math.min(15000, baseInterval() * 2));
    });
  }

  function startTimer() {
    clearTimeout(state.pollTimer);
    schedulePoll(400);
  }

  function closeByServer() {
    clearTimeout(state.pollTimer);
    var wasGuest = state.role === 'guest';
    state.code = ''; state.role = ''; state.lastTs = 0; state.pendingSeek = -1;
    render();
    toast(wasGuest ? '房主已结束房间' : '房间已结束');
  }

  function leave(silent) {
    var code = state.code, role = state.role;
    clearTimeout(state.pollTimer);
    state.code = ''; state.role = ''; state.lastTs = 0; state.pendingSeek = -1;
    render();
    if (code && token()) {
      if (navigator.sendBeacon && role === 'host') {
        /* 页面关闭时尽力通知；普通离开走 fetch 即可 */
      }
      api('/api/v4/room/leave', { code: code }).catch(function () {});
    }
    if (!silent) toast('已离开一起听');
  }

  /* ---------------- 加入 / 创建 ---------------- */
  function createRoom() {
    if (state.busy) return;
    state.busy = true; render();
    api('/api/v4/room/create', {}).then(function (j) {
      state.busy = false;
      if (!j || !j.ok) { toast((j && j.err) || '创建失败'); render(); return; }
      state.code = j.code; state.role = 'host'; state.closed = false;
      state.listeners = 1; state.lastTs = 0;
      bindHostEvents(); startTimer(); pushState(true); render();
    }).catch(function (e) {
      state.busy = false; toast('网络异常，稍后再试'); render();
    });
  }

  function joinRoom(code) {
    code = String(code || '').replace(/\D/g, '');
    if (code.length !== 6) { toast('输入 6 位房间号'); return; }
    if (state.busy) return;
    state.busy = true; render();
    api('/api/v4/room/join', { code: code }).then(function (j) {
      state.busy = false;
      if (!j || !j.ok) { toast((j && j.err) || '加入失败'); render(); return; }
      state.code = code;
      state.role = j.host ? 'host' : 'guest';
      state.listeners = j.listeners || 1;
      state.lastTs = 0; state.pendingSeek = -1;
      state.closed = false;
      if (state.role === 'host') bindHostEvents();
      startTimer();
      if (state.role === 'guest') applyRemote(j.state, j.server_time || Date.now());
      render();
      toast(state.role === 'host' ? '房间已恢复' : '已加入，跟随房主播放');
    }).catch(function () {
      state.busy = false; toast('网络异常，稍后再试'); render();
    });
  }

  /* ---------------- UI ---------------- */
  var CSS =
    '#player .p-top .lt-chip.pbtn{width:auto;min-width:0;height:34px;padding:0 13px;border-radius:17px;' +
    'display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;flex:none;margin:0;' +
    'font-size:12px;font-weight:500;line-height:1;border:1px solid rgba(255,255,255,.14);' +
    'background:rgba(18,20,28,.52);color:rgba(255,255,255,.82);-webkit-backdrop-filter:blur(14px);' +
    'backdrop-filter:blur(14px);cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '#player .p-top .lt-chip.pbtn.on{background:rgba(114,128,255,.92);border-color:transparent;color:#fff}' +
    '#player .p-top .lt-chip i{width:7px;height:7px;border-radius:50%;background:#8a90a6;flex:none}' +
    '#player .p-top .lt-chip.on i{background:#fff;box-shadow:0 0 8px rgba(255,255,255,.8)}' +
    /* 播放器舞台恒为深色，但 #player 只覆盖了 --dim/--color；
       浅色全局主题下 --sheet/--card 仍是白色，会造成白底白字。
       房间面板在自己的作用域内补齐整套深色变量，与播放器统一。 */
    '#roomSheet{--sheet:#0d1018;--card:#171a23;--card-hi:#1f2330;' +
    '--line:rgba(255,255,255,.09);--txt:#f2f4fa;--dim:rgba(255,255,255,.6);' +
    '--dim2:rgba(255,255,255,.38);--acc:#7280ff;color:#f2f4fa}' +
    '#roomSheet .panel{max-width:420px;color:var(--txt)}' +
    '.rm-code{font-size:34px;letter-spacing:8px;text-indent:8px;font-weight:700;text-align:center;margin:14px 0 4px;font-variant-numeric:tabular-nums}' +
    '.rm-sub{text-align:center;font-size:12px;color:var(--dim);margin-bottom:16px}' +
    '.rm-row{display:flex;gap:10px;margin-top:10px}' +
    '.rm-row input{flex:1;min-width:0;height:42px;border-radius:12px;border:1px solid var(--line);' +
    'background:var(--card);color:var(--txt);padding:0 14px;font-size:15px;letter-spacing:1px}' +
    '.rm-row input::placeholder{color:var(--dim2)}' +
    '.rm-btn{height:42px;padding:0 18px;border-radius:12px;border:0;cursor:pointer;font-size:14px;' +
    'background:#7280ff;color:#fff;white-space:nowrap}' +
    '.rm-btn.ghost{background:var(--card);color:var(--txt);border:1px solid var(--line)}' +
    '.rm-btn:disabled{opacity:.5}' +
    '.rm-now{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;' +
    'background:var(--card);border:1px solid var(--line);margin:6px 0 4px}' +
    '.rm-now img{width:40px;height:40px;border-radius:8px;object-fit:cover;background:var(--card-hi)}' +
    '.rm-now b{display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.rm-now small{display:block;font-size:11px;color:var(--dim);margin-top:3px}' +
    '.rm-hint{font-size:12px;color:var(--dim);line-height:1.7;margin:12px 2px 0}' +
    '@media(min-width:820px){' +
    '#roomSheet .panel{top:50%;bottom:auto;left:50%;right:auto;width:420px;' +
    'max-width:calc(100vw - 48px);max-height:86vh;border-radius:24px;' +
    'transform:translate(-50%,-50%);animation:rmPop .22s cubic-bezier(.22,.7,.3,1)}' +
    '@keyframes rmPop{from{opacity:0;transform:translate(-50%,-47%) scale(.98)}' +
    'to{opacity:1;transform:translate(-50%,-50%) scale(1)}}' +
    '}';

  function injectStyle() {
    if (d.getElementById('ltRoomStyle')) return;
    var st = d.createElement('style');
    st.id = 'ltRoomStyle';
    st.textContent = CSS;
    d.head.appendChild(st);
  }

  function ensureSheet() {
    if (d.getElementById('roomSheet')) return;
    injectStyle();
    var wrap = d.createElement('div');
    wrap.className = 'sheet';
    wrap.id = 'roomSheet';
    wrap.innerHTML =
      '<div class="mask" data-close></div>' +
      '<div class="panel">' +
        '<div class="ph"><div><b>一起听</b><small>同步播放进度，和朋友同听一首歌</small></div>' +
        '<button class="x" data-close>✕</button></div>' +
        '<div id="rmBody"></div>' +
      '</div>';
    // 挂进播放器容器：宽屏播放器收成居中舞台时，弹层才能跟随居中，
    // 否则挂 body 会相对整个浏览器视口贴左下角。
    (d.getElementById('player') || d.body).appendChild(wrap);
  }

  function currentName() {
    var s = App.current && App.current();
    return s ? s.name : '';
  }

  function render() {
    var chip = d.getElementById('ltChip');
    if (chip) {
      chip.classList.toggle('on', !!state.code);
      var txt = chip.querySelector('span');
      if (txt) txt.textContent = state.code ? ('房间 ' + state.code) : '一起听';
    }
    var body = d.getElementById('rmBody');
    if (!body) return;

    if (!loggedIn()) {
      body.innerHTML =
        '<div class="rm-hint" style="margin:4px 0 14px">登录流体社区账号后才能创建或加入房间。</div>' +
        '<div class="rm-row"><button class="rm-btn" id="rmLogin" style="width:100%">登录 / 注册</button></div>';
      return;
    }

    if (!state.code) {
      body.innerHTML =
        '<div class="rm-row"><button class="rm-btn" id="rmCreate" style="flex:1"' +
          (state.busy ? ' disabled' : '') + '>创建房间</button></div>' +
        '<div class="rm-row">' +
          '<input id="rmCode" inputmode="numeric" maxlength="6" placeholder="输入 6 位房间号">' +
          '<button class="rm-btn ghost" id="rmJoin">加入</button>' +
        '</div>' +
        '<div class="rm-hint">房主控制切歌、暂停和进度，加入的朋友会自动跟随。房间在房主离开后关闭。</div>';
      var ci = d.getElementById('rmCode');
      if (ci) ci.addEventListener('input', function () {
        ci.value = ci.value.replace(/\D/g, '').slice(0, 6);
      });
      return;
    }

    var roleText;
    if (state.fail >= 2) roleText = '网络不稳，正在重连…';
    else roleText = state.role === 'host' ? '你是房主 · 控制播放' : '跟随房主播放';
    body.innerHTML =
      '<div class="rm-code">' + state.code + '</div>' +
      '<div class="rm-sub">' + roleText + ' · ' + state.listeners + ' 人在线</div>' +
      '<div class="rm-now"><div style="width:40px;height:40px;border-radius:8px;background:rgba(255,255,255,.1)"></div>' +
        '<div style="min-width:0"><b>' + (currentName() || '等待播放') + '</b>' +
        '<small>' + (state.role === 'host' ? '你的操作会实时同步给访客' : '进度偏差较大时会自动校正') + '</small></div>' +
      '</div>' +
      '<div class="rm-row"><button class="rm-btn ghost" id="rmLeave" style="flex:1">' +
        (state.role === 'host' ? '结束房间' : '离开房间') + '</button></div>';
  }

  function openSheet() {
    ensureSheet();
    render();
    var sh = d.getElementById('roomSheet');
    if (sh) sh.classList.add('on');
  }
  function closeSheet() {
    var sh = d.getElementById('roomSheet');
    if (sh) sh.classList.remove('on');
  }

  function injectChip() {
    var top = d.querySelector('.p-top');
    if (!top || d.getElementById('ltChip')) return;
    injectStyle();
    var b = d.createElement('button');
    b.className = 'pbtn lt-chip';
    b.id = 'ltChip';
    b.innerHTML = '<i></i><span>一起听</span>';
    b.addEventListener('click', openSheet);
    top.insertBefore(b, top.firstChild);
    render();
  }

  d.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    if (t.closest('#rmCreate')) { createRoom(); return; }
    if (t.closest('#rmJoin')) {
      var ci = d.getElementById('rmCode');
      joinRoom(ci ? ci.value : '');
      return;
    }
    if (t.closest('#rmLeave')) { leave(false); closeSheet(); return; }
    if (t.closest('#rmLogin')) {
      closeSheet();
      var au = d.getElementById('authSheet');
      if (au) au.classList.add('on');
      return;
    }
    /* 点遮罩/关闭按钮时仅关面板，房间继续 */
    if (t.hasAttribute && t.hasAttribute('data-close') && t.closest('#roomSheet')) {
      closeSheet();
    }
  });

  if (App.on) {
    App.on('auth', function () { render(); });
  }

  /* 访客真正离开页面时补发 leave（房主不发：移动端切后台也会触发，避免误关房） */
  w.addEventListener('pagehide', function () {
    if (!state.code || state.role !== 'guest' || !token()) return;
    try {
      var gw = (App.CFG && App.CFG.relayToken) || '';
      fetch(App.relay() + '/api/v4/room/leave', {
        method: 'POST', keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          'X-Token': token(),
          'Authorization': 'Bearer ' + gw
        },
        body: JSON.stringify({ code: state.code })
      }).catch(function () {});
    } catch (e) {}
  });

  function init() {
    injectChip();
    if ('MutationObserver' in w) {
      var p = d.getElementById('player');
      if (p) new MutationObserver(function () { injectChip(); }).observe(p, { childList: true, subtree: false });
    }
    setInterval(injectChip, 2000);
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', init);
  else init();

  w.LiuRoom = {
    create: createRoom, join: joinRoom, leave: leave,
    open: openSheet, state: function () { return state; }
  };
})(window, document);
