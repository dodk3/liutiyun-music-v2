/* 流体云音乐 V3.2 · 核心层（账号 / 数据 / 播放 / 登录 / 社区） */
(function (w) {
  'use strict';

  var LS = {
    theme: 'fc3.theme', cfg: 'fc3.cfg', ncm: 'fc3.ncmCk', qq: 'fc3.qqCk',
    recent: 'fc3.recent', comm: 'fc3.comm', vol: 'fc3.vol', loop: 'fc3.loop',
    loopLimit: 'fc3.loopLimit',
    token: 'fc3.token', user: 'fc3.user', users: 'fc3.localUsers', qqUser: 'fc3.qqUser', miniPos: 'fc3.miniPos'
  };
  var DEF = {
    netease: 'https://zm.wwoyun.cn',
    qqMeta: 'https://api.vkeys.cn',
    relay: 'https://ep-08y8gqva7rjm2n3x31wk746jxr.ep.tianacloud.com',
    relayToken: 'tia_18XRb4WlJWTQwJyTn8sf4AADiYU6qz5PGGdw97V331iw'
  };

  function read(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function readJSON(k, d) { try { var v = JSON.parse(read(k, '')); return v == null ? d : v; } catch (e) { return d; } }

  var CFG = Object.assign({}, DEF, readJSON(LS.cfg, {}));
  /* 一次性迁移：旧配置里把前端页面地址误填成后端，或没带访问令牌时，改回官方后端 */
  (function () {
    var bad = !CFG.relay || /dodk3\.github\.io|localhost:809[0-9]/.test(String(CFG.relay)) || /\/liutiyun-music-v2/i.test(String(CFG.relay));
    if (bad) CFG.relay = DEF.relay;
    if (!CFG.relayToken) CFG.relayToken = DEF.relayToken;
    CFG.relay = String(CFG.relay || '').replace(/\/+$/, '');
    write(LS.cfg, JSON.stringify(CFG));
  })();
  function cfg(k, v) {
    if (v === undefined) return CFG[k] || '';
    CFG[k] = String(v || '').trim().replace(/\/+$/, '');
    write(LS.cfg, JSON.stringify(CFG));
    return CFG[k];
  }
  /* 支持 ?relay=http://host:8088 直接带后端地址打开（方便分享局域网地址） */
  try {
    var qp = new URLSearchParams(location.search);
    if (qp.get('relay')) cfg('relay', qp.get('relay'));
    if (qp.get('ncm')) cfg('netease', qp.get('ncm'));
  } catch (e) {}

  function relay() { return (CFG.relay || '').replace(/\/+$/, ''); }
  var LIVE = null;              /* null=还没探测，true=后端通，false=地址不通 */
  function online() { return !!relay() && LIVE !== false; }

  /* 同源自动接入：页面由后端自己托管时（http://ip:8088）不用再填地址 */
  function autoRelay() {
    if (relay()) return Promise.resolve(true);
    if (/^https?:$/.test(location.protocol) === false) return Promise.resolve(false);
    if (/github\.io$|gitee\.io$/.test(location.hostname)) return Promise.resolve(false);
    return http(location.origin + '/api/ping', null, 4000).then(function (j) {
      if (j && j.ok && !relay()) { cfg('relay', location.origin); LIVE = true; emit('auth', AUTH.user); return true; }
      return false;
    }).catch(function () { return false; });
  }

  var BV = null;
  function probeRelay() {
    var base = String(relay() || '').replace(/\/+$/, '');
    if (!base) return Promise.resolve({ kind: 'none' });
    return http(base + '/api/ping', null, 5000).then(function (j) {
      if (j && j.ok) { LIVE = true; return backendVer().then(function (v) { return { kind: 'ok', ver: v }; }); }
      LIVE = false; return { kind: 'not-relay' };
    }).catch(function () { LIVE = false; return { kind: 'not-relay' }; });
  }
  function backendVer() {
    if (!relay()) return Promise.resolve('');
    if (BV !== null) return Promise.resolve(BV);
    return http(relay() + '/api/ver', null, 5000).then(function (j) { BV = (j && j.ver) || '?'; return BV; })
      .catch(function () { BV = ''; return ''; });
  }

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
    var rbase = String(CFG.relay || '').replace(/\/+$/, '');
    if (rbase && String(url).indexOf(rbase) === 0) {
      o.headers = Object.assign({}, o.headers || {});
      if (CFG.relayToken) o.headers.Authorization = 'Bearer ' + CFG.relayToken;
    }
    /* 后端网关首次会回 401 挑战并下发凭证，隔一次重试即可通过 */
    var isRelay = !!rbase && String(url).indexOf(rbase) === 0;
    function attempt(left) {
      return fetch(url, o).then(function (r) {
        if (r.status === 401 && isRelay && left > 0) {
          return new Promise(function (res) { setTimeout(res, 260); }).then(function () { return attempt(left - 1); });
        }
        clearTimeout(t);
        return r.text().then(function (txt) {
          var j = null;
          try { j = txt ? JSON.parse(txt) : null; } catch (e) {}
          if (!r.ok || (j && j.ok === false)) {
            throw new Error((j && (j.err || j.message)) || ('接口 ' + r.status));
          }
          if (!j) throw new Error('返回内容不是 JSON');
          return j;
        });
      }, function (e) { clearTimeout(t); throw new Error(e.name === 'AbortError' ? '请求超时' : '网络异常'); });
    }
    return attempt(1);
  }
  function api(path, opt) {
    var r = relay();
    if (!r) return Promise.reject(new Error('未连接后端'));
    var o = Object.assign({}, opt || {});
    o.headers = Object.assign({}, o.headers || {});
    if (AUTH.token && AUTH.token !== 'local') o.headers['X-Token'] = AUTH.token;
    return http(r + path, o, 20000);
  }

  /* ---------------- 状态 ---------------- */
  var S = {
    view: 'home', queue: [], qi: -1, playing: false, trial: false, cap: 0, trialEnded: false, br: 0, note: '',
    ncmCk: read(LS.ncm, ''), qqCk: read(LS.qq, ''),
    recent: readJSON(LS.recent, []), loop: read(LS.loop, 'seq'), loopLimit: Math.max(0, parseInt(read(LS.loopLimit, '0'), 10) || 0), oneCount: 0, vol: Number(read(LS.vol, '0.7')),
    search: { q: '', src: 'netease', res: { netease: null, qq: null }, err: { netease: '', qq: '' }, loading: { netease: false, qq: false } },
    pl: { id: '', name: '', cover: '', songs: [], done: false, fetching: false, rendered: 0, ids: {}, total: 0 }
  };

  /* ---------------- 账号（先注册后登录） ---------------- */
  var AUTH = { token: read(LS.token, ''), user: readJSON(LS.user, null) };
  function authSet(token, user) {
    AUTH.token = token || ''; AUTH.user = user || null;
    write(LS.token, AUTH.token);
    write(LS.user, JSON.stringify(AUTH.user));
    emit('auth', AUTH.user);
  }
  function currentUser() { return AUTH.user; }

  function normUser(u) {
    return {
      id: u.id,
      email: u.email || (String(u.phone || '').indexOf('@') >= 0 ? u.phone : ''),
      phone: u.phone || '',
      nickname: u.nickname || u.nick || ('云友' + u.id),
      avatar: u.avatar || '',
      bio: u.bio || ''
    };
  }

  function postAuth(path, body) {
    if (!online()) return Promise.reject(new Error('没连后端，账号必须保存在服务器'));
    return api(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (j) {
      if (j && j.token && j.user) authSet(j.token, normUser(j.user));
      return j;
    });
  }

  function emailCode(email, purpose) {
    email = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Promise.reject(new Error('邮箱格式不正确'));
    return postAuth('/api/v4/auth/email/code', { email: email, purpose: purpose || 'login' });
  }

  function registerEmail(payload) {
    return postAuth('/api/v4/auth/email/register', {
      email: String(payload.email || '').trim().toLowerCase(),
      code: String(payload.code || '').trim(),
      pass: payload.password || '',
      nick: String(payload.nickname || '').trim()
    }).then(function (j) { return AUTH.user; });
  }

  function loginEmail(email, password) {
    return postAuth('/api/v4/auth/email/login', {
      email: String(email || '').trim().toLowerCase(),
      pass: password || ''
    }).then(function () { return AUTH.user; });
  }

  function loginEmailCode(email, code) {
    return postAuth('/api/v4/auth/email/code-login', {
      email: String(email || '').trim().toLowerCase(),
      code: String(code || '').trim()
    }).then(function () { return AUTH.user; });
  }

  function passwordStrength(pass, email) {
    pass = String(pass || '');
    var score = 0;
    if (pass.length >= 8) score += 1;
    if (pass.length >= 12) score += 1;
    if (/[a-z]/.test(pass) && /[A-Z]/.test(pass)) score += 1;
    if (/\d/.test(pass)) score += 1;
    if (/[^A-Za-z0-9]/.test(pass)) score += 1;
    if (/^(.)\1{7,}$/.test(pass) || /12345678|password|qwerty/i.test(pass)) score = Math.min(score, 1);
    var local = String(email || '').split('@')[0];
    if (local.length >= 3 && pass.toLowerCase().indexOf(local.toLowerCase()) >= 0) score = Math.min(score, 1);
    if (score <= 1) return { score: 1, label: '弱', color: '#ff6b6b' };
    if (score <= 3) return { score: 2, label: '中等', color: '#ffc857' };
    return { score: 3, label: '强', color: '#43d9a3' };
  }

  function register(phone, password, nickname) {
    return registerEmail({ email: phone, password: password, nickname: nickname, code: '' });
  }

  function login(phone, password) {
    return loginEmail(phone, password);
  }

  function logout() {
    if (online() && AUTH.token && AUTH.token !== 'local') {
      api('/api/v4/auth/logout', { method: 'POST' }).catch(function () {});
    }
    authSet('', null);
    return Promise.resolve();
  }

  function refreshMe() {
    if (!online() || !AUTH.token || AUTH.token === 'local') return Promise.resolve(AUTH.user);
    return api('/api/v4/auth/me').then(function (j) { authSet(AUTH.token, normUser(j.user)); return AUTH.user; }).catch(function () { return AUTH.user; });
  }

  /* ---------------- 网易云 API ---------------- */
  function ncm(path, params) {
    var q = new URLSearchParams();
    Object.keys(params || {}).forEach(function (k) { if (params[k] != null) q.set(k, params[k]); });
    if (S.ncmCk) q.set('cookie', S.ncmCk);
    q.set('t', Date.now());
    return http(cfg('netease') + path + '?' + q.toString());
  }
  function mapNcmSong(s) {
    var arr = (s.ar || s.artists || []);
    var ar = arr.map(function (a) { return a.name; }).join(' / ');
    var al = s.al || s.album || {};
    return {
      id: String(s.id), src: 'netease', name: s.name, artist: ar || '未知歌手',
      album: al.name || '', cover: https(al.picUrl || (s.album && s.album.picUrl) || ''),
      dur: (s.dt || s.duration || 0) / 1000, vip: s.fee === 1,
      /* 歌手 / 专辑页需要 id；QQ 源没有，打开时按名字反查 */
      artistId: arr[0] && arr[0].id ? String(arr[0].id) : '',
      albumId: al.id ? String(al.id) : ''
    };
  }

  /* ---------------- 歌手 / 专辑 ---------------- */
  function findArtistId(name) {
    return ncm('/search', { keywords: name, type: 100, limit: 10 }).then(function (j) {
      var list = (j.result && j.result.artists) || [];
      if (!list.length) throw new Error('没搜到「' + name + '」这位歌手');
      var hit = list.filter(function (a) { return a.name === name; })[0] || list[0];
      return { id: String(hit.id), name: hit.name };
    });
  }
  function findAlbumId(name, artist) {
    var kw = (name + ' ' + (artist || '')).trim();
    return ncm('/search', { keywords: kw, type: 10, limit: 10 }).then(function (j) {
      var list = (j.result && j.result.albums) || [];
      if (!list.length) throw new Error('没搜到「' + name + '」这张专辑');
      var hit = list.filter(function (a) { return a.name === name; })[0] || list[0];
      return { id: String(hit.id), name: hit.name, artist: (hit.artist && hit.artist.name) || '' };
    });
  }
  function artistInfo(id) {
    return ncm('/artists', { id: id }).then(function (j) {
      if (j.code !== 200 || !j.artist) throw new Error('歌手信息读取失败');
      var a = j.artist;
      return {
        id: String(a.id), name: a.name,
        pic: https(a.picUrl || a.img1v1Url || ''),
        brief: a.briefDesc || '',
        songs: (j.hotSongs || []).map(mapNcmSong),
        musicSize: a.musicSize || 0, albumSize: a.albumSize || 0
      };
    });
  }
  function artistAlbums(id, limit) {
    return ncm('/artist/album', { id: id, limit: limit || 30 }).then(function (j) {
      return (j.hotAlbums || []).map(function (a) {
        return {
          id: String(a.id), name: a.name, cover: https(a.picUrl || ''),
          year: a.publishTime ? new Date(a.publishTime).getFullYear() : '',
          size: a.size || 0
        };
      });
    });
  }
  function albumInfo(id) {
    return ncm('/album', { id: id }).then(function (j) {
      if (j.code !== 200 || !j.album) throw new Error('专辑信息读取失败');
      var a = j.album;
      return {
        id: String(a.id), name: a.name, cover: https(a.picUrl || ''),
        artist: (a.artist && a.artist.name) || '',
        artistId: a.artist && a.artist.id ? String(a.artist.id) : '',
        year: a.publishTime ? new Date(a.publishTime).getFullYear() : '',
        desc: a.description || '',
        songs: (j.songs || []).map(mapNcmSong)
      };
    });
  }

  /* ---------------- QQ 音乐 ---------------- */
  function mapQQSong(x) {
    return {
      id: String(x.id || x.mid || x.songmid || ''), mid: x.mid || x.songmid || '',
      src: 'qq', name: x.song || x.name || '', artist: x.singer || x.artist || '未知歌手',
      album: x.album || '', cover: https(x.cover || ''), dur: parseInterval(x.interval) || Number(x.dur) || 0,
      vip: /付费|VIP/i.test(x.pay || '')
    };
  }
  function qqSearch(kw, n, page) {
    /* vkeys 上游对 num>20 会直接报"没有找到相关歌曲"，这里压到 20 */
    n = Math.min(n || 20, 20); page = page || 1;
    var direct = function () {
      return http(cfg('qqMeta') + '/v2/music/tencent?word=' + encodeURIComponent(kw) + '&num=' + n + '&page=' + page).then(function (j) {
        if (j.code !== 200 || !j.data) throw new Error(j.message || 'QQ 搜索失败');
        return j.data.map(mapQQSong).filter(function (x) { return x.name && x.mid; });
      });
    };
    if (relay() && LIVE !== false) {
      return api('/api/qq/search?k=' + encodeURIComponent(kw) + '&n=' + n + '&p=' + page).then(function (j) {
        if (j.code && j.code !== 200) throw new Error(j.message || 'QQ 搜索失败');
        var arr = j.data || j.songs || [];
        var out = arr.map(mapQQSong).filter(function (x) { return x.name && x.mid; });
        if (!out.length) throw new Error('empty');
        return out;
      }).catch(direct);
    }
    return direct();
  }
  /* QQ 登录后读自己的歌单：cookie 里带 uin */
  function qqUin() { var m = String(S.qqCk || '').match(/uin=o?(\d+)/); return m ? m[1] : ''; }
  function qqRepair() {
    if (!relay() || !S.qqCk) return Promise.resolve(false);
    return http(relay() + '/api/qq/repair?ck=' + encodeURIComponent(S.qqCk), null, 40000).then(function (j) {
      if (j && j.ok && j.cookie) {
        S.qqCk = j.cookie; write(LS.qqCk, j.cookie);
        return true;
      }
      return false;
    }).catch(function () { return false; });
  }
  function qqDebug() {
    if (!relay() || !S.qqCk) return Promise.reject(new Error('未登录 QQ 音乐'));
    return http(relay() + '/api/qq/debug?uin=' + encodeURIComponent(qqUin()) + '&ck=' + encodeURIComponent(S.qqCk), null, 40000);
  }
  function qqPlaylists() {
    if (!relay()) return Promise.reject(new Error('QQ 歌单需要后端'));
    if (!S.qqCk) return Promise.reject(new Error('先扫码登录 QQ 音乐'));
    return http(relay() + '/api/qq/playlists?uin=' + encodeURIComponent(qqUin()) + '&ck=' + encodeURIComponent(S.qqCk), null, 22000)
      .then(function (j) {
        if (j.need_login) throw new Error('QQ 登录已过期，重新扫码');
        if (j.ok === false) throw new Error(j.err || 'QQ 歌单读取失败');
        var out = (j.list || []).map(function (p) {
          return { id: String(p.id), src: 'qq', name: p.name, cover: https(p.cover || ''), count: p.count || 0 };
        });
        out.note = j.note || '';
        out.upcode = j.upcode;
        return out;
      });
  }
  function qqPlaylistSongs(id, page, n) {
    if (!relay()) return Promise.reject(new Error('QQ 歌单需要后端'));
    if (!S.qqCk) return Promise.reject(new Error('先扫码登录 QQ 音乐'));
    return http(relay() + '/api/qq/playlist?id=' + encodeURIComponent(id) + '&dirid=' + encodeURIComponent(id) +
      '&p=' + (page || 1) + '&n=' + (n || 100) + '&uin=' + encodeURIComponent(qqUin()) + '&ck=' + encodeURIComponent(S.qqCk), null, 22000)
      .then(function (j) {
        if (j.need_login) throw new Error('QQ 登录已过期，重新扫码');
        if (j.ok === false) throw new Error(j.err || 'QQ 歌单读取失败');
        return { songs: (j.songs || []), name: j.name || '', cover: https(j.cover || ''), count: j.count || 0 };
      });
  }
  function qqLyric(song) {
    var u = relay()
      ? relay() + '/api/qq/lyric?mid=' + encodeURIComponent(song.mid || '') + '&id=' + encodeURIComponent(song.id) + '&ck=' + encodeURIComponent(S.qqCk || '')
      : cfg('qqMeta') + '/v2/music/tencent/lyric?id=' + encodeURIComponent(song.id);
    return http(u).then(function (j) {
      var d = j.data || j;
      return (d && (d.lrc || d.lyric)) || '';
    });
  }

  /* ---------------- 播放地址 ---------------- */
  var urlCache = {};
  /* QQ 歌 → 网易云同名曲兜底（QQ 未登录/VIP 限制时，直接把歌放出来） */
  function ncmMatch(song) {
    var kw = (song.name || '') + ' ' + (song.artist || '').split(' / ')[0];
    return ncm('/search', { keywords: kw.trim(), limit: 6, type: 1 }).then(function (j) {
      var list = ((j.result || {}).songs) || [];
      if (!list.length) throw new Error('网易云没找到同名曲');
      var want = String(song.name || '').replace(/\s/g, '').toLowerCase();
      var pick = null;
      for (var i = 0; i < list.length; i++) {
        var nm = String(list[i].name || '').replace(/\s/g, '').toLowerCase();
        if (nm === want) { pick = list[i]; break; }
      }
      if (!pick) pick = list[0];
      return ncm('/song/url', { id: pick.id, br: 320000 }).then(function (u) {
        var d = (u.data || [])[0];
        if (!d || !d.url) throw new Error('网易云同名曲也没版权');
        return { url: https(d.url), br: d.br || 0, trial: false, cap: 0, note: '网易云同名曲', alt: 'ncm' };
      });
    });
  }

  /* ---- QQ 直连通道：后端不通时，浏览器直接 JSONP 问 QQ 要地址 ---- */
  function qqGuid() {
    var g = read('fc3.guid', '');
    if (!g) { g = String(Math.floor(Math.random() * 8e9) + 1e9); write('fc3.guid', g); }
    return g;
  }
  function qqCk(name) {
    var m = String(S.qqCk || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
    return m ? m[1] : '';
  }
  function qqJsonp(data, ms) {
    return new Promise(function (resolve, reject) {
      var cb = 'qqcb' + Math.random().toString(36).slice(2);
      var s = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () { fin(reject, new Error('QQ 接口超时')); }, ms || 12000);
      function fin(fn, v) {
        if (done) return; done = true;
        clearTimeout(timer);
        try { delete w[cb]; } catch (e) { w[cb] = undefined; }
        if (s.parentNode) s.parentNode.removeChild(s);
        fn(v);
      }
      w[cb] = function (d) { fin(resolve, d); };
      s.onerror = function () { fin(reject, new Error('QQ 接口连不上')); };
      s.src = 'https://u.y.qq.com/cgi-bin/musicu.fcg?format=jsonp&callback=' + cb + '&data=' + encodeURIComponent(JSON.stringify(data));
      document.head.appendChild(s);
    });
  }
  function qqSip(sips) {
    var list = sips || [], i;
    for (i = 0; i < list.length; i++) if (/stream\.qqmusic\.qq\.com/.test(list[i])) return https(list[i]);
    return list.length ? https(list[0]) : 'https://ws.stream.qqmusic.qq.com/';
  }
  /* 探一下这个地址是不是真音频：QQ 会给无权限账号回 100 字节占位 */
  function probeAudio(u) {
    return fetch(u, { headers: { Range: 'bytes=0-4095' }, cache: 'no-store' }).then(function (r) {
      return r.arrayBuffer();
    }).then(function (b) { return b.byteLength > 1024; }).catch(function () { return true; });
  }
  function qqDirect(song) {
    var mid = song.mid || song.id;
    if (!mid) return Promise.reject(new Error('缺少 QQ songmid'));
    var uin = qqUin() || '0';
    var authst = qqCk('qqmusic_key') || qqCk('qm_keyst');
    var guid = qqGuid();
    var files = ['M800' + mid + mid + '.mp3', 'M500' + mid + mid + '.mp3', 'C400' + mid + mid + '.m4a'];
    var param = { guid: guid, songmid: [mid, mid, mid], songtype: [0, 0, 0], uin: uin, loginflag: 1, platform: '20', filename: files };
    if (authst) param.authst = authst;
    var data = {
      req_0: { module: 'vkey.GetVkeyServer', method: 'CgiGetVkey', param: param },
      comm: { uin: Number(uin) || 0, format: 'jsonp', ct: 24, cv: 0 }
    };
    return qqJsonp(data).then(function (d) {
      var dd = d && d.req_0 && d.req_0.data;
      if (!dd) throw new Error('QQ 接口没返回数据');
      var purl = '', i;
      for (i = 0; i < (dd.midurlinfo || []).length; i++) {
        if (dd.midurlinfo[i] && dd.midurlinfo[i].purl) { purl = dd.midurlinfo[i].purl; break; }
      }
      var sip = qqSip(dd.sip);
      /* 有 purl 就是完整曲目（免费曲 / 会员曲），没有就退回官方试听片段 */
      if (purl) return { url: https(sip + purl), trial: false, cap: 0, br: 320, note: '' };
      var test = dd.testfilewifi || dd.testfile || '';
      if (test) {
        var tu = https(sip + test);
        return probeAudio(tu).then(function (ok) {
          if (!ok) throw new Error('会员专享：QQ 没给非会员试听片段，换一首或开通会员');
          return {
            url: tu, trial: true, cap: 60, br: 128,
            note: authst ? '会员专享：非会员 60 秒试听' : '未登录 QQ：60 秒试听'
          };
        });
      }
      throw new Error('这首 QQ 曲目没有可用地址（会员专享或版权限制）');
    });
  }

  function songURL(song) {
    var key = song.src + ':' + song.id;
    if (urlCache[key]) return Promise.resolve(urlCache[key]);
    if (song.src === 'qq') {
      var viaBackend = (relay() && LIVE !== false)
        ? http(relay() + '/api/qq/url?mid=' + encodeURIComponent(song.mid || song.id) + '&id=' + encodeURIComponent(song.id) + '&uin=' + encodeURIComponent(qqUin() || '') + '&ck=' + encodeURIComponent(S.qqCk || ''), null, 22000).then(function (j) {
          if (j && j.url) return { url: https(j.url), trial: !!j.trial, cap: j.cap || (j.trial ? 30 : 0), br: j.br || 0, note: j.note || '' };
          throw new Error((j && j.note) || '后端没返回地址');
        })
        : Promise.reject(new Error('后端不在线'));
      return viaBackend.catch(function () { return qqDirect(song); }).then(function (r) {
        if (!r || !r.url) throw new Error('这首 QQ 曲目没有可用地址（会员专享或版权限制）');
        urlCache[key] = r;
        return r;
      }).catch(function (e) {
        /* 不再用网易云同名曲顶替：QQ 放不了就如实报错 */
        var err = e instanceof Error ? e : new Error('QQ 播放失败');
        err.qqOnly = true;
        throw err;
      });
    }
    return ncm('/song/url', { id: song.id, br: 320000 }).then(function (j) {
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

  /* 离线缓存优先：有本地 blob 就直连，不再走网络 */
  function srcOf(s) {
    if (!w.LiuOffline || !w.LiuOffline.blobURL) return songURL(s);
    return w.LiuOffline.blobURL(s.id).catch(function () { return ''; }).then(function (u) {
      if (u) return { url: u, local: true, trial: false, cap: 0, br: 0, note: '' };
      return songURL(s);
    });
  }

  function playAt(i) {
    if (i < 0) i = S.queue.length - 1;
    if (i >= S.queue.length) i = 0;
    var s = S.queue[i]; if (!s) return;
    S.qi = i; S.trial = false; S.cap = 0; S.trialEnded = false; S.br = 0; S.retryQQ = 0;
    S.netRetry = 0; S.stallRetry = 0; S.oneCount = 0;
    var token = ++PLAY_TOKEN;
    emit('song', s);
    try {
      var mm = document.getElementById('mini');
      if (mm) {
        var wasPlaying = !audio.paused;
        mm.style.display = '';
        mm.classList.add('show');
        if (wasPlaying) {
          mm.classList.remove('v4in');
        } else {
          mm.classList.remove('v4in'); void mm.offsetWidth; mm.classList.add('v4in');
        }
      }
    } catch (e) {}
    audio.pause();
    emit('loading', true);
    srcOf(s).then(function (r) {
      if (token !== PLAY_TOKEN) return;
      S.trial = !!r.trial; S.cap = r.cap || 0; S.trialEnded = false; S.br = r.br || 0; S.note = r.note || '';
      audio._tok = token;
      audio.src = r.url;
      audio.volume = S.vol;
      var p = audio.play();
      if (p && p.catch) p.catch(function () { emit('needtap'); });
      emit('loading', false);
      emit('meta');
      pushRecent(s);
      setupMedia(s);
      loadLyric(s);
      loadComments(s);
    }).catch(function (e) {
      if (token !== PLAY_TOKEN) return;
      emit('loading', false);
      emit('error', (e && e.needQQ) ? e : (e.message || '播放失败'));
    });
  }

  function toggle() {
    if (!current()) return;
    if (!audio.src) { playAt(S.qi); return; }
    if (audio.paused) audio.play().catch(function () {}); else audio.pause();
  }
  function next(auto) {
    if (!S.queue.length) return;
    if (S.loop === 'one' && auto) {
      S.oneCount = (S.oneCount || 0) + 1;
      var limit = S.loopLimit || 0;
      if (limit > 0 && S.oneCount >= limit) {
        /* 达到设定播放遍数：重置计数并按列表/随机规则进入下一首 */
        S.oneCount = 0;
        emit('loopcount', { count: limit, limit: limit, finished: true });
      } else {
        audio.currentTime = 0;
        audio.play().catch(function () {});
        emit('loopcount', { count: S.oneCount, limit: limit, finished: false });
        return;
      }
    }
    if (S.loop === 'rand') { playAt(Math.floor(Math.random() * S.queue.length)); return; }
    playAt(S.qi + 1);
  }
  function prev() {
    if (!S.queue.length) return;
    if (audio.currentTime > 4) { audio.currentTime = 0; return; }
    playAt(S.qi - 1);
  }
  function setLoop(m) { S.loop = m || 'seq'; S.oneCount = 0; write(LS.loop, S.loop); emit('loop', S.loop); emit('loopcount', { count: 0, limit: S.loopLimit || 0 }); }
  function setLoopLimit(n) {
    n = Math.max(0, Math.min(999, parseInt(n, 10) || 0));
    S.loopLimit = n;
    S.oneCount = 0;
    write(LS.loopLimit, String(n));
    emit('looplimit', n);
    emit('loopcount', { count: 0, limit: n });
  }
  function setSeek(t) { try { audio.currentTime = t; } catch (e) {} }
  function setVol(v) { S.vol = Math.max(0, Math.min(1, v)); audio.volume = S.vol; write(LS.vol, String(S.vol)); emit('vol', S.vol); }

  /* 试听片段本身可能不足 60 秒：按真实时长收紧 cap，避免"没播完就跳下一首" */
  audio.addEventListener('loadedmetadata', function () {
    if (S.trial && S.cap && isFinite(audio.duration) && audio.duration > 0 && audio.duration < S.cap) {
      S.cap = Math.max(1, audio.duration - 0.2);
    }
  });
  audio.addEventListener('timeupdate', function () {
    var t = audio.currentTime, d = audio.duration || 0;
    if (S.trial && S.cap && !S.trialEnded && t >= S.cap - 0.3) {
      S.trialEnded = true;
      audio.pause();
      try { audio.currentTime = Math.min(S.cap, d || S.cap); } catch (e) {}
      emit('trialend', { cap: S.cap });
    }
    emit('time', { t: t, d: d });
  });
  audio.addEventListener('play', function () { S.playing = true; S.failStreak = 0; emit('playing', true); });
  audio.addEventListener('pause', function () { S.playing = false; emit('playing', false); });
  audio.addEventListener('ended', function () { next(true); });
  /* 重新取流并从原进度续播（vkey 过期 / 断流都走这里） */
  function freshReload(s, token, seekTo) {
    delete urlCache[s.src + ':' + s.id];
    emit('loading', true);
    return songURL(s).then(function (r) {
      if (token !== PLAY_TOKEN) return;
      S.trial = !!r.trial; S.cap = r.cap || 0; S.br = r.br || 0; S.note = r.note || '';
      var resume = seekTo && seekTo > 3 ? seekTo : 0;
      var onMeta = function () {
        audio.removeEventListener('loadedmetadata', onMeta);
        if (resume && isFinite(audio.duration) && resume < audio.duration - 1) {
          try { audio.currentTime = resume; } catch (e) {}
        }
      };
      audio.addEventListener('loadedmetadata', onMeta);
      audio._tok = token;
      audio.src = r.url + (r.url.indexOf('?') > -1 ? '&' : '?') + '_r=' + Date.now();
      var p = audio.play();
      if (p && p.catch) p.catch(function () { emit('needtap'); });
      emit('loading', false);
      emit('meta');
    });
  }

  var skipTimer = 0;
  function giveUpSkip(s) {
    emit('loading', false);
    S.failStreak = (S.failStreak || 0) + 1;
    /* 连续 3 首都失败：多半是网络断了，停止跳歌，避免列表被瞬间跳空 */
    if (S.failStreak >= 3) {
      emit('error', { netFail: true, fatal: true, message: '网络连接不稳定，已停止自动切歌，点播放器重试' });
      return;
    }
    emit('error', { netFail: true, message: '连接不稳定，自动切下一首' });
    clearTimeout(skipTimer);
    var token = PLAY_TOKEN;
    skipTimer = setTimeout(function () {
      if (token === PLAY_TOKEN) next(false);
    }, 1200);
  }

  /* 音频元素报错（403/断流/解码）：换新地址最多重试 2 次，再失败轻提示并跳过 */
  audio.addEventListener('error', function () {
    if (!audio.src || audio._tok !== PLAY_TOKEN) return;
    var code = audio.error ? audio.error.code : 0;
    if (code === 1) return; /* MEDIA_ERR_ABORTED：切歌主动中断 */
    var s = current();
    if (!s) return;
    S.netRetry = (S.netRetry || 0) + 1;
    if (S.netRetry <= 2) {
      var token = PLAY_TOKEN;
      var seekTo = audio.currentTime || 0;
      freshReload(s, token, seekTo).catch(function (e) {
        if (token !== PLAY_TOKEN) return;
        /* 取流阶段就被拒（会员/版权）：按原错误文案走，不自动跳 */
        emit('loading', false);
        emit('error', (e && e.needQQ) ? e : ((e && e.message) || '播放失败'));
      });
      return;
    }
    giveUpSkip(s);
  });

  /* 播放中卡住（stalled 且缓冲不足）：每首歌最多自愈一次，从原进度重连 */
  var stallTimer = 0;
  audio.addEventListener('stalled', function () {
    var s = current();
    if (!s || audio.paused || S.trialEnded) return;
    if (S.stallRetry || S.netRetry > 0) return;
    clearTimeout(stallTimer);
    stallTimer = setTimeout(function () {
      if (audio.paused || audio.readyState >= 3 || S.stallRetry) return;
      if (PLAY_TOKEN !== audio._tok) return;
      S.stallRetry = 1;
      var token = PLAY_TOKEN;
      var seekTo = audio.currentTime || 0;
      freshReload(s, token, seekTo).catch(function () {});
    }, 2500);
  });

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
    var out = [];
    String(txt || '').split(/\r?\n/).forEach(function (ln) {
      var m = ln.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
      if (!m) return;
      var s = m[3].replace(/\[.*?\]/g, '').trim();
      if (s) out.push({ t: Number(m[1]) * 60 + Number(m[2]), s: s });
    });
    return out.sort(function (a, b) { return a.t - b.t; });
  }
  /* 网易云逐字 YRC：[行起ms,行时长ms](字起ms,字时长ms,0)文本… */
  function parseYRC(txt) {
    var out = [];
    String(txt || '').split(/\r?\n/).forEach(function (ln) {
      var lm = ln.match(/^\s*\[(\d+),(\d+)\](.*)$/);
      if (!lm) return;
      var t = Number(lm[1]) / 1000, dur = Number(lm[2]) / 1000;
      var rest = lm[3] || '', words = [], s = '';
      var re = /\((\d+),(\d+),\d+\)([^(]*)/g, m;
      while ((m = re.exec(rest))) {
        var wt = Number(m[1]) / 1000, wd = Math.max(0.05, Number(m[2]) / 1000);
        var ws = (m[3] || '').replace(/\s+/g, ' ');
        if (ws) { words.push({ t: wt, d: wd, s: ws }); s += ws; }
      }
      s = s.trim();
      if (s) out.push({ t: t, dur: dur, s: s, w: words.length ? words : null });
    });
    return out.sort(function (a, b) { return a.t - b.t; });
  }
  /* 按时间戳给主歌词行贴副行（翻译/罗马音），±0.4s 容差 */
  function attachSub(main, sub, field) {
    if (!main.length || !sub.length) return;
    for (var i = 0; i < main.length; i++) {
      var best = null, bd = 5; /* 0.5s */
      for (var j = 0; j < sub.length; j++) {
        var d = Math.abs(sub[j].t - main[i].t);
        if (d < bd) { bd = d; best = sub[j].s; }
      }
      if (best != null) main[i][field] = best;
    }
  }
  function loadLyric(song) {
    lyr = []; lyricFor = song.id + song.src; emit('lyric', lyr);
    var job = song.src === 'qq'
      ? qqLyric(song).catch(function () { return ''; }).then(function (txt) {
          return { main: txt, tr: '', ro: '' };
        })
      : ncm('/lyric', { id: song.id }).then(function (j) {
          return {
            main: (j.lrc && j.lrc.lyric) || '',
            yrc: (j.yrc && j.yrc.lyric) || '',
            tr: (j.tlyric && j.tlyric.lyric) || '',
            ro: (j.romalrc && j.romalrc.lyric) || ''
          };
        });
    job.then(function (d) {
      if (lyricFor !== song.id + song.src) return;
      var yrc = parseYRC(d.yrc);
      var main = yrc.length ? yrc : parseLRC(d.main);
      if (d.tr) attachSub(main, parseLRC(d.tr), 'tr');
      if (d.ro) attachSub(main, parseLRC(d.ro), 'ro');
      lyr = main;
      emit('lyric', lyr);
      emit('lyricsub', { tr: !!d.tr, ro: !!d.ro });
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

  /* ---------------- 音乐账号 ---------------- */
  function ncmQR() {
    return http(cfg('netease') + '/login/qr/key?t=' + Date.now()).then(function (j) {
      var key = j.data && j.data.unikey;
      if (!key) throw new Error('二维码没有生成');
      return http(cfg('netease') + '/login/qr/create?key=' + encodeURIComponent(key) + '&qrimg=true&t=' + Date.now()).then(function (k) {
        return { key: key, img: (k.data && k.data.qrimg) || '' };
      });
    });
  }
  function ncmQRCheck(key) { return http(cfg('netease') + '/login/qr/check?key=' + encodeURIComponent(key) + '&t=' + Date.now()); }
  function saveNcmCookie(ck) { S.ncmCk = ck || ''; write(LS.ncm, S.ncmCk); emit('auth', AUTH.user); }
  function saveQQCookie(ck) { S.qqCk = ck || ''; write(LS.qq, S.qqCk); urlCache = {}; emit('auth', AUTH.user); }

  var QQU = readJSON(LS.qqUser, null);
  function qqAccount() { return QQU; }
  function qqProfile() {
    if (!relay() || !S.qqCk) return Promise.resolve(QQU);
    return http(relay() + '/api/qq/profile?uin=' + encodeURIComponent(qqUin()) + '&ck=' + encodeURIComponent(S.qqCk), null, 15000)
      .then(function (j) {
        if (!j || j.ok === false) return QQU;
        QQU = { nick: j.nick || (QQU && QQU.nick) || '', avatar: https(j.avatar || ''), uin: j.uin || qqUin(), diag: j.diag || '' };
        write(LS.qqUser, JSON.stringify(QQU));
        emit('auth', AUTH.user);
        return QQU;
      })
      .catch(function () { return QQU; });
  }
  function qqLogout() {
    S.qqCk = ''; write(LS.qq, '');
    QQU = null; try { localStorage.removeItem(LS.qqUser); } catch (e) {}
    urlCache = {};
    emit('auth', AUTH.user);
    return Promise.resolve(true);
  }
  function ncmLogout() {
    S.ncmCk = ''; write(LS.ncm, '');
    S.account = null;
    urlCache = {};
    emit('auth', AUTH.user);
    return Promise.resolve(true);
  }
  function ncmProfile() {
    if (!S.ncmCk) return Promise.resolve(null);
    return ncm('/user/account').then(function (j) {
      var pf = j.profile;
      if (!pf) return null;
      S.account = { nickname: pf.nickname, avatar: https(pf.avatarUrl || ''), uid: pf.userId };
      return S.account;
    }).catch(function () { return S.account || null; });
  }

  function qqQR() {
    if (!relay()) return Promise.reject(new Error('QQ 扫码需要后端：我的 → 服务地址填 http://你的主机:8088'));
    return http(relay() + '/api/qq/qr', null, 35000).then(function (j) {
      if (!j.img) throw new Error('二维码没有生成');
      return j;
    });
  }
  function qqQRCheck(sid) { return http(relay() + '/api/qq/check?sid=' + encodeURIComponent(sid), null, 20000); }

  /* ---------------- 社区 ---------------- */
  function localPosts() { return readJSON(LS.comm, []); }
  function saveLocal(list) { write(LS.comm, JSON.stringify(list.slice(0, 200))); }

  function mapPost(p) {
    var me = AUTH.user;
    return {
      id: p.id, uid: p.author && p.author.id, name: (p.author && p.author.nick) || '云友',
      color: '#7280ff', text: p.text || '', song: p.song && p.song.id ? p.song : null,
      ts: (p.ts || 0) * 1000, likes: p.likes || 0, liked: false,
      kind: p.kind, anon: p.anon, mine: !!(me && p.author && p.author.id === me.id && !p.anon)
    };
  }
  function commList(kind) {
    if (!relay()) return Promise.resolve([]);
    return api('/api/v4/community/feed?kind=' + encodeURIComponent(kind || 'all') + '&limit=50')
      .then(function (j) { return (j.list || []).map(mapPost); })
      .catch(function () { return []; });
  }
  function commPost(text, song, extra) {
    var me = AUTH.user;
    if (!me) return Promise.reject(new Error('请先注册 / 登录'));
    extra = extra || {};
    var kind = extra.kind || (song ? 'music' : 'daily');
    var clean = song ? { id: song.id, src: song.src, name: song.name, artist: song.artist, cover: song.cover } : null;
    return api('/api/v4/community/post', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: kind, text: String(text || '').slice(0, 500), anon: extra.anon ? 1 : 0, song: clean })
    }).then(function () { return commList(); });
  }
  function commDel(id) {
    return api('/api/v4/community/del', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: Number(id) })
    });
  }
  function commLike(id) {
    return api('/api/v4/community/like', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ post_id: Number(id) })
    }).then(function (j) { return j.likes; });
  }
  function petGet() { return api('/api/v4/pet'); }
  function petAct(act, name) {
    return api('/api/v4/pet/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ act: act, name: name || '' })
    }).then(function (j) { return j.pet; });
  }
  function friendsList() { return api('/api/v4/friends'); }
  function friendAdd(phone) {
    return api('/api/v4/friends/add', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: phone })
    });
  }
  function chatsList() { return api('/api/v4/messages'); }
  function messagesOf(peer) { return api('/api/v4/messages?peer=' + encodeURIComponent(peer)); }
  function sendMessage(to, text) {
    return api('/api/v4/messages/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: Number(to), text: text })
    });
  }

  /* ---------------- 导出 ---------------- */
  w.App = {
    LS: LS, S: S, cfg: cfg, CFG: CFG, relay: relay, online: online, autoRelay: autoRelay,
    on: on, emit: emit, theme: function () { return theme; }, applyTheme: applyTheme, toggleTheme: toggleTheme,
    esc: esc, https: https, fmt: fmt, ago: ago, bigNum: bigNum, parseInterval: parseInterval, http: http,
    register: register, login: login, logout: logout, refreshMe: refreshMe, user: currentUser,
    emailCode: emailCode, registerEmail: registerEmail, loginEmail: loginEmail,
    loginEmailCode: loginEmailCode, passwordStrength: passwordStrength,
    ncm: ncm, mapNcmSong: mapNcmSong, findArtistId: findArtistId, findAlbumId: findAlbumId,
    artistInfo: artistInfo, artistAlbums: artistAlbums, albumInfo: albumInfo, qqSearch: qqSearch, qqRepair: qqRepair, qqDebug: qqDebug, qqPlaylists: qqPlaylists, qqPlaylistSongs: qqPlaylistSongs, qqUin: qqUin, songURL: songURL,
    topPlaylists: topPlaylists, newSongs: newSongs, myPlaylists: myPlaylists,
    playlistDetail: playlistDetail, playlistTracks: playlistTracks, account: account,
    playList: playList, playAt: playAt, toggle: toggle, next: next, prev: prev,
    current: current, setSeek: setSeek, setVol: setVol, setLoop: setLoop, setLoopLimit: setLoopLimit, audio: audio,
    lyric: function () { return lyr; }, loadComments: loadComments,
    backendVer: backendVer, probeRelay: probeRelay, getBVer: function () { return BV; }, ncmQR: ncmQR, ncmQRCheck: ncmQRCheck, saveNcmCookie: saveNcmCookie, saveQQCookie: saveQQCookie, qqProfile: qqProfile, qqAccount: qqAccount, qqLogout: qqLogout, ncmLogout: ncmLogout, ncmProfile: ncmProfile,
    qqQR: qqQR, qqQRCheck: qqQRCheck,
    commList: commList, petGet: petGet, petAct: petAct, friendsList: friendsList, friendAdd: friendAdd,
    chatsList: chatsList, messagesOf: messagesOf, sendMessage: sendMessage, commPost: commPost, commDel: commDel, commLike: commLike
  };
})(window);
