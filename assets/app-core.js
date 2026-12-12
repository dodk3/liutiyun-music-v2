/* 流体云音乐 v3 · 核心层（配置 / 数据 / 播放 / 登录 / 社区） */
(function (w) {
  'use strict';

  /* ---------------- 存储 & 配置 ---------------- */
  var LS = {
    theme: 'fc3.theme', cfg: 'fc3.cfg', ncm: 'fc3.ncmCk', qq: 'fc3.qqCk',
    recent: 'fc3.recent', comm: 'fc3.comm', me: 'fc3.me', vol: 'fc3.vol', loop: 'fc3.loop', wx: 'fc3.wx'
  };
  var DEF = {
    netease: 'https://zm.wwoyun.cn',   // 你的网易云 API 主机
    qqMeta: 'https://api.vkeys.cn',    // QQ 元数据（搜索/歌词）
    relay: '',                          // 自建服务地址，如 http://192.168.1.20:8088
    wxAppId: ''                         // 微信开放平台 AppID（公众号扫码登录用）
  };

  function read(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function readJSON(k, d) { try { var v = JSON.parse(read(k, '')); return v == null ? d : v; } catch (e) { return d; } }

  var CFG = Object.assign({}, DEF, readJSON(LS.cfg, {}));
  function cfg(k, v) {
    if (v === undefined) return CFG[k] || '';
    CFG[k] = String(v || '').trim().replace(/\/+$/, '');
    var o = {}; Object.keys(DEF).forEach(function (x) { o[x] = CFG[x]; });
    write(LS.cfg, JSON.stringify(o));
    return CFG[k];
  }
  function relay() { var r = CFG.relay || ''; return r.replace(/\/+$/, ''); }

  /* ---------------- 主题 ---------------- */
  var theme = read(LS.theme, '') || (w.matchMedia && w.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  function applyTheme(t) {
    theme = t === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    write(LS.theme, theme);
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', theme === 'light' ? '#f3f4f9' : '#06070b');
    emit('theme', theme);
  }
  function toggleTheme() { applyTheme(theme === 'dark' ? 'light' : 'dark'); return theme; }

  /* ---------------- 事件 ---------------- */
  var bus = {};
  function on(ev, fn) { (bus[ev] = bus[ev] || []).push(fn); }
  function emit(ev, d) { (bus[ev] || []).forEach(function (f) { try { f(d); } catch (e) { console.warn(e); } }); }

  /* ---------------- 工具 ---------------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function https(u) { return String(u == null ? '' : u).replace(/^http:\/\//, 'https://'); }
  function fmt(n) { n = Math.max(0, Math.floor(n || 0)); var m = Math.floor(n / 60), s = n % 60; return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
  function ago(ts) {
    var d = Math.floor((Date.now() - ts) / 1000);
    if (d < 60) return '刚刚';
    if (d < 3600) return Math.floor(d / 60) + ' 分钟前';
    if (d < 86400) return Math.floor(d / 3600) + ' 小时前';
    if (d < 86400 * 30) return Math.floor(d / 86400) + ' 天前';
    var x = new Date(ts); return (x.getMonth() + 1) + '月' + x.getDate() + '日';
  }
  function bigNum(n) { n = Number(n) || 0; return n >= 100000 ? (n / 10000).toFixed(1).replace('.0', '') + '万' : String(n); }
  function parseInterval(s) {
    var m = String(s || '').match(/(\d+)\s*分\s*(\d+)?\s*秒/);
    if (m) return Number(m[1]) * 60 + Number(m[2] || 0);
    if (/^\d+$/.test(String(s))) return Number(s);
    return 0;
  }

  function http(url, opt, ms) {
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, ms || 18000);
    var o = Object.assign({ cache: 'no-store', signal: ctl.signal }, opt || {});
    return fetch(url, o).then(function (r) {
      clearTimeout(t);
      if (!r.ok) throw new Error('接口 ' + r.status);
      return r.json();
    }, function (e) { clearTimeout(t); throw new Error(e.name === 'AbortError' ? '请求超时' : '网络异常'); });
  }

  /* ---------------- 状态 ---------------- */
  var S = {
    view: 'home', queue: [], qi: -1, playing: false, trial: false, br: 0,
    ncmCk: read(LS.ncm, ''), qqCk: read(LS.qq, ''), wxUser: readJSON(LS.wx, null),
    recent: readJSON(LS.recent, []), loop: read(LS.loop, 'seq'), vol: Number(read(LS.vol, '0.7')),
    search: { q: '', src: 'netease', res: { netease: null, qq: null }, err: { netease: '', qq: '' }, loading: { netease: false, qq: false } },
    pl: { id: '', name: '', cover: '', songs: [], loaded: 0, total: 0, loading: false, done: false, shown: 0 }
  };

  /* ---------------- 网易云 API ---------------- */
  function ncm(path, params) {
    var q = new URLSearchParams();
    Object.keys(params || {}).forEach(function (k) { if (params[k] != null) q.set(k, params[k]); });
    if (S.ncmCk) q.set('cookie', S.ncmCk);
    q.set('t', Date.now());
    return http(cfg('netease') + path + '?' + q.toString());
  }
  function mapNcmSong(s) {
    var ar = (s.ar || s.artists || []).map(function (a) { return a.name; }).join(' / ');
    var al = s.al || s.album || {};
    return {
      id: String(s.id), src: 'netease', name: s.name, artist: ar || '未知歌手',
      album: al.name || '', cover: https(al.picUrl || (s.album && s.album.picUrl) || ''),
      dur: (s.dt || s.duration || 0) / 1000, vip: s.fee === 1
    };
  }

  /* ---------------- QQ 音乐 API ---------------- */
  function qqSearch(kw, n) {
    n = n || 40;
    if (relay()) {
      return http(relay() + '/api/qq/search?k=' + encodeURIComponent(kw) + '&n=' + n).then(function (j) {
        return (j.songs || []).map(function (x) {
          return { id: String(x.id || x.mid), mid: x.mid, src: 'qq', name: x.name, artist: x.artist || '未知歌手', album: x.album || '', cover: https(x.cover || ''), dur: Number(x.dur) || 0, vip: true };
        });
      });
    }
    return http(cfg('qqMeta') + '/v2/music/tencent?word=' + encodeURIComponent(kw) + '&num=' + n + '&page=1').then(function (j) {
      if (j.code !== 200 || !j.data) throw new Error(j.message || 'QQ 搜索失败');
      return j.data.map(function (x) {
        return {
          id: String(x.id || x.mid), mid: x.mid, src: 'qq', name: x.song || x.name,
          artist: x.singer || '未知歌手', album: x.album || '', cover: https(x.cover || ''),
          dur: parseInterval(x.interval), vip: /付费|VIP/i.test(x.pay || '')
        };
      });
    });
  }
  function qqLyric(song) {
    var u = relay()
      ? relay() + '/api/qq/lyric?id=' + encodeURIComponent(song.id)
      : cfg('qqMeta') + '/v2/music/tencent/lyric?id=' + encodeURIComponent(song.id);
    return http(u).then(function (j) {
      var d = j.data || j;
      return (d && (d.lrc || d.lyric)) || '';
    });
  }

  /* ---------------- 播放地址 ---------------- */
  var urlCache = {};
  function songURL(song) {
    var key = song.src + ':' + song.id;
    if (urlCache[key]) return Promise.resolve(urlCache[key]);
    if (song.src === 'qq') {
      if (!relay()) {
        return Promise.reject(new Error('QQ 播放需要自建服务：我的 → 服务地址 填 http://你的主机:8088'));
      }
      return http(relay() + '/api/qq/url?mid=' + encodeURIComponent(song.mid || song.id) + '&id=' + encodeURIComponent(song.id) + '&ck=' + encodeURIComponent(S.qqCk || ''), null, 22000).then(function (j) {
        if (!j.url) throw new Error(j.note || 'QQ 返回无地址（可能需登录或为 VIP 曲目）');
        var r = { url: j.url, trial: !!j.trial, cap: j.cap || 0 };
        if (!r.trial) urlCache[key] = r;
        return r;
      });
    }
    var p = { id: song.id, br: 320000 };
    return ncm('/song/url', p).then(function (j) {
      var d = (j.data || [])[0];
      if (d && d.url) return { url: https(d.url), br: d.br || 0 };
      if (!S.ncmCk) throw new Error('这首歌要登录后才能播放（右上角登录网易云）');
      return ncm('/song/url', { id: song.id, br: 128000 }).then(function (j2) {
        var d2 = (j2.data || [])[0];
        if (!d2 || !d2.url) throw new Error('没有可用播放地址（版权或 VIP 限制）');
        return { url: https(d2.url), br: d2.br || 0 };
      });
    });
  }

  /* ---------------- 播放器 ---------------- */
  var audio = document.getElementById('audio');
  var PLAY_TOKEN = 0;

  function current() { return S.queue[S.qi] || null; }

  function playList(list, index) {
    if (!list || !list.length) return;
    S.queue = list.slice();
    playAt(index || 0);
  }

  function playAt(i) {
    if (i < 0) i = S.queue.length - 1;
    if (i >= S.queue.length) i = 0;
    var s = S.queue[i]; if (!s) return;
    S.qi = i; S.trial = false; S.br = 0;
    var token = ++PLAY_TOKEN;
    emit('song', s);
    audio.pause();
    emit('loading', true);
    songURL(s).then(function (r) {
      if (token !== PLAY_TOKEN) return;
      S.trial = !!r.trial; S.br = r.br || 0;
      audio.src = r.url;
      audio.volume = S.vol;
      var p = audio.play();
      if (p && p.catch) p.catch(function () { emit('needtap'); });
      emit('loading', false);
      pushRecent(s);
      setupMedia(s);
      loadLyric(s);
      loadComments(s);
    }).catch(function (e) {
      if (token !== PLAY_TOKEN) return;
      emit('loading', false);
      emit('error', e.message || '播放失败');
    });
  }

  function toggle() {
    if (!current()) return;
    if (!audio.src) { playAt(S.qi); return; }
    if (audio.paused) audio.play().catch(function () {}); else audio.pause();
  }
  function next(auto) {
    if (!S.queue.length) return;
    if (S.loop === 'one' && auto) { audio.currentTime = 0; audio.play().catch(function () {}); return; }
    if (S.loop === 'rand') { playAt(Math.floor(Math.random() * S.queue.length)); return; }
    playAt(S.qi + 1);
  }
  function prev() {
    if (!S.queue.length) return;
    if (audio.currentTime > 4) { audio.currentTime = 0; return; }
    playAt(S.qi - 1);
  }
  function setLoop(m) { S.loop = m || 'seq'; write(LS.loop, S.loop); emit('loop', S.loop); }
  function setSeek(t) { try { audio.currentTime = t; } catch (e) {} }
  function setVol(v) { S.vol = Math.max(0, Math.min(1, v)); audio.volume = S.vol; write(LS.vol, String(S.vol)); emit('vol', S.vol); }

  audio.addEventListener('timeupdate', function () { emit('time', { t: audio.currentTime, d: audio.duration || 0 }); });
  audio.addEventListener('play', function () { S.playing = true; emit('playing', true); });
  audio.addEventListener('pause', function () { S.playing = false; emit('playing', false); });
  audio.addEventListener('ended', function () { next(true); });
  audio.addEventListener('error', function () { if (audio.src) emit('error', '音频加载失败，试试下一首'); });

  function setupMedia(s) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: s.name, artist: s.artist, album: s.album || '流体云音乐',
        artwork: s.cover ? [{ src: s.cover, sizes: '512x512', type: 'image/jpeg' }] : []
      });
      navigator.mediaSession.setActionHandler('play', toggle);
      navigator.mediaSession.setActionHandler('pause', toggle);
      navigator.mediaSession.setActionHandler('previoustrack', prev);
      navigator.mediaSession.setActionHandler('nexttrack', function () { next(false); });
    } catch (e) {}
  }

  function pushRecent(s) {
    S.recent = S.recent.filter(function (x) { return !(x.id === s.id && x.src === s.src); });
    S.recent.unshift({ id: s.id, mid: s.mid, src: s.src, name: s.name, artist: s.artist, cover: s.cover, dur: s.dur });
    S.recent = S.recent.slice(0, 10);
    write(LS.recent, JSON.stringify(S.recent));
    emit('recent', S.recent);
  }

  /* ---------------- 歌词 / 评论 ---------------- */
  var lyricFor = '', lyr = [];
  function parseLRC(txt) {
    var out = [], lines = String(txt || '').split(/\r?\n/);
    lines.forEach(function (ln) {
      var m = ln.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
      if (!m) return;
      var t = Number(m[1]) * 60 + Number(m[2]);
      var s = m[3].replace(/\[.*?\]/g, '').trim();
      if (s) out.push({ t: t, s: s });
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }
  function loadLyric(song) {
    lyr = []; lyricFor = song.id + song.src; emit('lyric', lyr);
    var job = song.src === 'qq'
      ? qqLyric(song).catch(function () { return ''; })
      : ncm('/lyric', { id: song.id }).then(function (j) { return (j.lrc && j.lrc.lyric) || ''; });
    job.then(function (txt) {
      if (lyricFor !== song.id + song.src) return;
      lyr = parseLRC(txt);
      emit('lyric', lyr);
    }).catch(function () {});
  }
  var cmtFor = '';
  function loadComments(song) {
    if (song.src !== 'netease') { cmtFor = song.id + song.src; emit('comments', { list: [], total: 0 }); return; }
    cmtFor = song.id; emit('comments', { list: [], total: 0, loading: true });
    http(cfg('netease') + '/comment/music?id=' + encodeURIComponent(song.id) + '&limit=30&t=' + Date.now() + (S.ncmCk ? '&cookie=' + encodeURIComponent(S.ncmCk) : ''))
      .then(function (j) {
        if (cmtFor !== song.id) return;
        var list = (j.hotComments || []).concat(j.comments || []).map(function (c) {
          return { name: (c.user && c.user.nickname) || '匿名', avatar: https((c.user && c.user.avatarUrl) || ''), text: c.content, likes: c.likedCount || 0, time: c.time };
        });
        emit('comments', { list: list.slice(0, 40), total: j.total || list.length });
      }).catch(function () { emit('comments', { list: [], total: 0 }); });
  }

  /* ---------------- 首页数据 ---------------- */
  function topPlaylists(n) {
    return ncm('/top/playlist', { limit: n || 12, order: 'hot' }).then(function (j) {
      return (j.playlists || []).map(function (p) {
        return { id: p.id, name: p.name, cover: https(p.coverImgUrl || ''), count: p.trackCount || 0, play: p.playCount || 0 };
      });
    });
  }
  function newSongs(n) {
    return ncm('/personalized/newsong', { limit: n || 12 }).then(function (j) {
      return (j.result || []).map(function (x) {
        var s = x.song || x;
        var ar = (s.artists || []).map(function (a) { return a.name; }).join(' / ');
        return {
          id: String(s.id), src: 'netease', name: s.name, artist: ar,
          album: (s.album && s.album.name) || '', cover: https(x.picUrl || (s.album && s.album.picUrl) || ''),
          dur: (s.duration || s.dt || 0) / 1000
        };
      }).filter(function (x) { return x.id && x.id !== 'undefined'; });
    });
  }
  function myPlaylists() {
    if (!S.ncmCk) return Promise.reject(new Error('未登录网易云'));
    return ncm('/user/account').then(function (j) {
      var pf = j.profile; if (!pf) throw new Error('登录已失效');
      S.account = { nickname: pf.nickname, avatar: https(pf.avatarUrl || ''), uid: pf.userId };
      return ncm('/user/playlist', { uid: pf.userId, limit: 60 }).then(function (k) {
        return (k.playlist || []).filter(function (p) { return p && p.id; }).map(function (p) {
          return { id: p.id, name: p.name, cover: https(p.coverImgUrl || ''), count: p.trackCount || 0 };
        });
      });
    });
  }
  function playlistDetail(id) {
    return ncm('/playlist/detail', { id: id }).then(function (j) {
      var p = j.playlist || {};
      return { name: p.name || '', cover: https(p.coverImgUrl || ''), count: p.trackCount || 0, desc: p.description || '', creator: (p.creator && p.creator.nickname) || '' };
    });
  }
  function playlistTracks(id, limit, offset) {
    return ncm('/playlist/track/all', { id: id, limit: limit, offset: offset }).then(function (j) {
      return (j.songs || []).map(mapNcmSong);
    });
  }
  function account() { return S.account || null; }

  /* ---------------- 登录：网易云 ---------------- */
  function ncmQR() {
    return http(cfg('netease') + '/login/qr/key?t=' + Date.now()).then(function (j) {
      var key = j.data && j.data.unikey;
      if (!key) throw new Error('二维码没有生成');
      return http(cfg('netease') + '/login/qr/create?key=' + encodeURIComponent(key) + '&qrimg=true&t=' + Date.now()).then(function (k) {
        return { key: key, img: (k.data && k.data.qrimg) || '' };
      });
    });
  }
  function ncmQRCheck(key) {
    return http(cfg('netease') + '/login/qr/check?key=' + encodeURIComponent(key) + '&t=' + Date.now());
  }
  function saveNcmCookie(ck) { S.ncmCk = ck || ''; write(LS.ncm, S.ncmCk); emit('auth', 'netease'); }
  function saveQQCookie(ck) { S.qqCk = ck || ''; write(LS.qq, S.qqCk); emit('auth', 'qq'); }

  /* ---------------- 登录：QQ（走自建服务） ---------------- */
  function qqQR() {
    if (!relay()) return Promise.reject(new Error('QQ 扫码需要在「我的 → 服务地址」填写自建服务地址'));
    return http(relay() + '/api/qq/qr', null, 20000).then(function (j) {
      if (!j.img) throw new Error('二维码没有生成');
      return j; // {sid, img, tip}
    });
  }
  function qqQRCheck(sid) {
    return http(relay() + '/api/qq/check?sid=' + encodeURIComponent(sid), null, 20000);
  }

  /* ---------------- 登录：微信（需 AppID） ---------------- */
  function wxAvailable() { return !!cfg('wxAppId'); }
  function wxQR() {
    if (!relay()) return Promise.reject(new Error('微信登录需要自建服务'));
    return http(relay() + '/api/wx/qr', null, 20000);
  }
  function wxCheck(sid) {
    return http(relay() + '/api/wx/check?sid=' + encodeURIComponent(sid), null, 20000);
  }
  function setWxUser(u) { S.wxUser = u; write(LS.wx, JSON.stringify(u || null)); emit('auth', 'wechat'); }

  /* ---------------- 社区 ---------------- */
  var COMM_KEY = LS.comm;
  function localPosts() { return readJSON(COMM_KEY, []); }
  function saveLocal(list) { write(COMM_KEY, JSON.stringify(list.slice(0, 200))); }

  function commList() {
    var local = localPosts();
    if (!relay()) return Promise.resolve(local);
    return http(relay() + '/api/comm/list', null, 12000).then(function (j) {
      var remote = (j.posts || []);
      var ids = {};
      remote.forEach(function (p) { ids[p.id] = 1; });
      var merged = remote.concat(local.filter(function (p) { return !ids[p.id]; }));
      merged.sort(function (a, b) { return b.ts - a.ts; });
      return merged;
    }).catch(function () { return local; });
  }
  function commPost(text, song) {
    var me = S.account || S.wxUser || {};
    var p = {
      id: 'p' + Date.now() + Math.random().toString(36).slice(2, 6),
      uid: me.uid || 'local',
      name: me.nickname || (me.nick || '我'),
      avatar: me.avatar || '',
      text: String(text || '').slice(0, 500),
      song: song ? { id: song.id, src: song.src, mid: song.mid, name: song.name, artist: song.artist, cover: song.cover } : null,
      ts: Date.now(), likes: 0, liked: false, mine: true
    };
    var local = localPosts(); local.unshift(p); saveLocal(local);
    if (relay()) http(relay() + '/api/comm/post', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }).catch(function () {});
    return p;
  }
  function commDel(id) {
    saveLocal(localPosts().filter(function (p) { return p.id !== id; }));
    if (relay()) http(relay() + '/api/comm/del?id=' + encodeURIComponent(id), { method: 'POST' }).catch(function () {});
  }
  function commLike(id) {
    var local = localPosts();
    var hit = null;
    local = local.map(function (p) {
      if (p.id !== id) return p;
      hit = p; p.liked = !p.liked; p.likes = Math.max(0, (p.likes || 0) + (p.liked ? 1 : -1)); return p;
    });
    saveLocal(local);
    if (relay()) http(relay() + '/api/comm/like?id=' + encodeURIComponent(id), { method: 'POST' }).catch(function () {});
    return hit;
  }

  /* ---------------- 导出 ---------------- */
  w.App = {
    LS: LS, S: S, cfg: cfg, CFG: CFG, relay: relay,
    on: on, emit: emit, theme: function () { return theme; }, applyTheme: applyTheme, toggleTheme: toggleTheme,
    esc: esc, https: https, fmt: fmt, ago: ago, bigNum: bigNum, parseInterval: parseInterval,
    ncm: ncm, mapNcmSong: mapNcmSong, qqSearch: qqSearch, songURL: songURL,
    topPlaylists: topPlaylists, newSongs: newSongs, myPlaylists: myPlaylists,
    playlistDetail: playlistDetail, playlistTracks: playlistTracks, account: account,
    playList: playList, playAt: playAt, toggle: toggle, next: next, prev: prev,
    current: current, setSeek: setSeek, setVol: setVol, setLoop: setLoop, audio: audio,
    lyric: function () { return lyr; }, loadComments: loadComments,
    ncmQR: ncmQR, ncmQRCheck: ncmQRCheck, saveNcmCookie: saveNcmCookie, saveQQCookie: saveQQCookie,
    qqQR: qqQR, qqQRCheck: qqQRCheck, wxAvailable: wxAvailable, wxQR: wxQR, wxCheck: wxCheck, setWxUser: setWxUser,
    commList: commList, commPost: commPost, commDel: commDel, commLike: commLike,
    crypto: null
  };
})(window);
