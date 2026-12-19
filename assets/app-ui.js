/* 流体云音乐 V3.2 · 界面层 */
(function () {
  'use strict';
  var App = window.App, S = App.S, LS = App.LS;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = App.esc, fmt = App.fmt;
  var toastTimer = null;

  function toast(msg) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }

  /* ================= 路由 ================= */
  var views = ['home', 'search', 'pl', 'comm', 'me'];
  function go(v, silent) {
    if (views.indexOf(v) < 0) v = 'home';
    S.view = v;
    views.forEach(function (x) {
      var el = $('#v-' + x); if (el) el.classList.toggle('on', x === v);
    });
    $$('.tabbar button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); });
    if (v === 'pl') renderPl();
    if (v === 'comm') renderComm();
    if (v === 'me') renderMe();
    if (!silent) { try { history.replaceState(null, '', '#view=' + v); } catch (e) {} }
    window.scrollTo(0, 0);
  }

  /* ================= 首页 ================= */
  /* 歌手 / 专辑名做成链接：data-a 歌手，data-b 专辑，data-ai/data-bi 是已有 id，
     没有 id 的（QQ 源）打开时按名字反查。点链接不能触发整行播放。 */
  function aLink(s) {
    var one = String(s.artist || '').split(' / ')[0];
    return '<a class="lnk" data-a="' + esc(one) + '"' + (s.artistId ? ' data-ai="' + esc(s.artistId) + '"' : '') + '>' + esc(s.artist) + '</a>';
  }
  function bLink(s) {
    if (!s.album) return '';
    return ' · <a class="lnk" data-b="' + esc(s.album) + '"' + (s.albumId ? ' data-bi="' + esc(s.albumId) + '"' : '') +
      ' data-ba="' + esc(String(s.artist || '').split(' / ')[0]) + '">' + esc(s.album) + '</a>';
  }

  function songRow(s, i) {
    return '<div class="row" data-i="' + i + '" data-src="' + s.src + '" data-id="' + esc(s.id) + '">' +
      '<span class="no">' + (i + 1) + '</span>' +
      '<div class="ck">' + (s.cover ? '<img src="' + esc(s.cover) + '" loading="lazy" alt="">' : '♪') + '</div>' +
      '<div class="ri"><b>' + esc(s.name) + '</b><small>' + aLink(s) + bLink(s) +
      (s.src === 'qq' ? ' <em class="tagq">QQ</em>' : '') + '</small></div>' +
      '<span class="du">' + (s.dur ? fmt(s.dur) : '') + '</span></div>';
  }

  function paintServerTip() {
    var t = $('#heroTip'); if (!t) return;
    if (App.online()) { t.style.display = 'none'; return; }
    t.style.display = '';
    t.textContent = '未连接后端 · 点这里填地址（账号 / 社区 / QQ 扫码）';
  }

  function renderHome() {
    paintServerTip();
    var last = S.recent[0];
    var hi = $('#hiLast');
    if (last) {
      hi.style.display = '';
      hi.innerHTML = '<img src="' + esc(last.cover) + '" alt=""><div><small>继续听</small><b>' + esc(last.name) + '</b></div><span>▶</span>';
      hi.onclick = function () { App.playList(S.recent, 0); };
    }
    App.newSongs(12).then(function (list) {
      $('#newRow').innerHTML = list.map(function (s, i) {
        return '<div class="card sm" data-new="' + i + '"><div class="cv">' + (s.cover ? '<img src="' + esc(s.cover) + '" loading="lazy" alt="">' : '♪') +
          '<span class="pl">▶</span></div><div class="nm">' + esc(s.name) + '</div><div class="ar">' + aLink(s) + '</div></div>';
      }).join('') || '<div class="empty">新歌没取到，稍后再试</div>';
      $('#newRow').onclick = function (e) {
        var c = e.target.closest('[data-new]'); if (!c) return;
        App.playList(list, Number(c.dataset.new));
      };
    }).catch(function () { $('#newRow').innerHTML = '<div class="empty">新歌没取到（网易云接口）</div>'; });

    App.topPlaylists(12).then(function (list) {
      $('#hotPl').innerHTML = list.map(function (p) {
        return '<div class="card" data-pl="' + p.id + '"><div class="cv">' + (p.cover ? '<img src="' + esc(p.cover) + '" loading="lazy" alt="">' : '♪') +
          '<span class="cnt">' + App.bigNum(p.play) + '</span></div><div class="nm">' + esc(p.name) + '</div><div class="ar">' + p.count + ' 首</div></div>';
      }).join('');
      $('#hotPl').onclick = function (e) {
        var c = e.target.closest('[data-pl]'); if (!c) return;
        openDetail(c.dataset.pl);
      };
    }).catch(function () { $('#hotPl').innerHTML = '<div class="empty">歌单没取到，检查「我的 → 服务与接口」</div>'; });

    paintRecent();
  }

  function paintRecent() {
    var box = $('#recentBox'), sec = $('#recSec');
    if (!S.recent.length) { box.innerHTML = ''; sec.style.display = 'none'; return; }
    sec.style.display = '';
    box.innerHTML = S.recent.map(songRow).join('');
  }

  /* ================= 搜索 ================= */
  function renderTabs() {
    var r = S.search.res, st = S.search;
    var tabs = $('#srcTabs');
    var items = [
      { k: 'netease', label: '网易云', n: r.netease ? r.netease.length : null },
      { k: 'qq', label: 'QQ音乐', n: r.qq ? r.qq.length : null }
    ];
    tabs.innerHTML = items.map(function (t) {
      var on = st.src === t.k ? 'on' : '';
      var num = t.n == null ? (st.loading[t.k] ? '…' : '') : t.n;
      return '<button class="' + on + '" data-src="' + t.k + '">' + t.label +
        (num !== '' ? '<em>' + num + '</em>' : '') + '</button>';
    }).join('');
  }

  /* 搜索历史 */
  var HK = 'fc3.kwHist';
  function histGet() { try { return JSON.parse(localStorage.getItem(HK) || '[]'); } catch (e) { return []; } }
  function histPush(q) {
    var l = histGet().filter(function (x) { return x !== q; });
    l.unshift(q);
    try { localStorage.setItem(HK, JSON.stringify(l.slice(0, 10))); } catch (e) {}
  }
  function paintHist() {
    var h = $('#searchHist'); if (!h) return;
    var l = histGet();
    h.innerHTML = l.length
      ? l.map(function (k) { return '<button class="chip" data-k="' + esc(k) + '">' + esc(k) + '</button>'; }).join('') +
        '<button class="chip clr" data-hist="clear">清空</button>'
      : '';
  }

  function paintSearch() {
    renderTabs();
    paintHist();
    var st = S.search, box = $('#searchBody');
    if (!st.q) {
      box.innerHTML = '<div class="empty">搜歌名、歌手、专辑都行。<br><b>网易云</b> 和 <b>QQ音乐</b> 两个源会一起搜，点上面的标签切换。</div>';
      return;
    }
    if (st.loading[st.src] && !(st.res[st.src] || []).length) {
      box.innerHTML = '<div class="empty">正在 ' + (st.src === 'netease' ? '网易云' : 'QQ音乐') + ' 里找「' + esc(st.q) + '」…</div>';
      return;
    }
    var list = st.res[st.src] || [];
    if (st.err[st.src] && !list.length) {
      box.innerHTML = '<div class="empty">' + esc(st.err[st.src]) + '</div>';
      return;
    }
    if (!list.length) { box.innerHTML = '<div class="empty">这个源没有结果，换个词或换下面的标签试试</div>'; return; }

    var bar = '';
    if (st.src === 'qq') {
      bar = '<div class="qtools">' +
        '<button id="qqPlayAll">▶ 播放全部</button>' +
        (st.qqMore ? '<button id="qqMore">加载更多</button>' : '') +
        '<span class="qs">QQ 音乐 · ' + (App.S.qqCk ? '已登录 · 免费曲完整播放 / 会员曲 60 秒试听' : '未登录 · QQ 曲目 60 秒试听') + '</span></div>';
    }
    box.innerHTML = bar + '<div class="rows">' + list.map(songRow).join('') + '</div>';
    box.onclick = function (e) {
      if (e.target.closest('#qqPlayAll')) { App.playList(list, 0); return; }
      if (e.target.closest('#qqMore')) { loadMoreQQ(); return; }
      var row = e.target.closest('.row'); if (!row) return;
      App.playList(list, Number(row.dataset.i));
    };
  }

  function dedupe(list) {
    var seen = {}, out = [];
    list.forEach(function (s) {
      var k = s.src + ':' + (s.mid || s.id);
      if (seen[k]) return;
      seen[k] = 1; out.push(s);
    });
    return out;
  }

  function doSearch(q) {
    if (!q) return;
    q = String(q).trim(); if (!q) return;
    histPush(q);
    S.search.q = q;
    S.search.res = { netease: null, qq: null };
    S.search.err = { netease: '', qq: '' };
    S.search.loading = { netease: true, qq: true };
    S.search.page = 1; S.search.qqMore = false;
    paintSearch();
    App.ncm('/cloudsearch', { keywords: q, limit: 40 }).then(function (j) {
      S.search.res.netease = (j.result && j.result.songs || []).map(App.mapNcmSong);
      S.search.loading.netease = false; paintSearch();
    }).catch(function (e) { S.search.loading.netease = false; S.search.err.netease = e.message; paintSearch(); });

    App.qqSearch(q, 40, 1).then(function (list) {
      S.search.res.qq = dedupe(list);
      S.search.loading.qq = false;
      S.search.qqMore = list.length >= 20;
      paintSearch();
    }).catch(function (e) { S.search.loading.qq = false; S.search.err.qq = e.message; paintSearch(); });
  }

  var qqMoreBusy = false;
  function loadMoreQQ() {
    if (qqMoreBusy) return;
    qqMoreBusy = true;
    S.search.page = (S.search.page || 1) + 1;
    App.qqSearch(S.search.q, 40, S.search.page).then(function (list) {
      qqMoreBusy = false;
      var merged = dedupe((S.search.res.qq || []).concat(list));
      S.search.res.qq = merged;
      S.search.qqMore = list.length >= 20;
      paintSearch();
      if (!list.length) toast('没有更多了');
    }).catch(function (e) { qqMoreBusy = false; toast(e.message); });
  }

  /* ================= 歌单 ================= */
  function plCard(p, attr) {
    return '<div class="card" data-' + attr + '="' + esc(p.id) + '"><div class="cv">' +
      (p.cover ? '<img src="' + esc(p.cover) + '" loading="lazy" alt="">' : '♪') +
      '</div><div class="nm">' + esc(p.name) + '</div><div class="ar">' + (p.count ? p.count + ' 首' : '') + '</div></div>';
  }

  function renderPl() {
    var box = $('#plBody');
    var hasQQ = !!S.qqCk, hasNCM = !!S.ncmCk;
    if (!hasQQ && !hasNCM) {
      box.innerHTML = '<div class="empty">还没登录。<br>右上角「登录」→ 扫码，<b>网易云</b> 或 <b>QQ音乐</b> 随便登一个，这里就列出你自己的歌单。</div>';
      return;
    }
    var html = '';
    if (hasQQ) {
      html += '<div class="sec"><h3>QQ 音乐</h3><span class="more" data-qreload="1">刷新</span></div>' +
        '<div class="grid" id="qqPlGrid"><div class="empty sm">读取你的 QQ 歌单…</div></div>';
    }
    if (hasNCM) {
      html += '<div class="sec"><h3>网易云</h3></div>' +
        '<div class="grid" id="ncmPlGrid"><div class="empty sm">读取你的网易云歌单…</div></div>';
    }
    box.innerHTML = html;

    if (hasQQ) {
      App.qqPlaylists().then(function (list) {
        var g = $('#qqPlGrid'); if (!g) return;
        g.innerHTML = list.length ? list.map(function (p) { return plCard(p, 'qpl'); }).join('')
          : '<div class="empty sm">' + (list.note ? esc(list.note) : '没读到歌单：这个账号可能没有自建歌单，或登录已过期') +
            '<br><button class="btn-ghost" id="qqPlRetry" style="margin-top:10px">重新读取</button></div>';
        var rt = $('#qqPlRetry');
        if (rt) rt.onclick = function () { renderPl(); };
      }).catch(function (e) {
        var g = $('#qqPlGrid'); if (g) g.innerHTML = '<div class="empty sm">' + esc(e.message) + '</div>';
      });
    }
    if (hasNCM) {
      App.myPlaylists().then(function (list) {
        var g = $('#ncmPlGrid'); if (!g) return;
        g.innerHTML = list.length ? list.map(function (p) { return plCard(p, 'pl'); }).join('')
          : '<div class="empty sm">你还没有自建歌单</div>';
      }).catch(function (e) {
        var g = $('#ncmPlGrid'); if (g) g.innerHTML = '<div class="empty sm">' + esc(e.message) + '</div>';
      });
    }

    box.onclick = function (e) {
      var rl = e.target.closest('[data-qreload]');
      if (rl) { renderPl(); return; }
      var q = e.target.closest('[data-qpl]');
      if (q) { openQQDetail({ id: q.dataset.qpl, name: q.querySelector('.nm').textContent }); return; }
      var c = e.target.closest('[data-pl]');
      if (c) openDetail(c.dataset.pl);
    };
  }

  /* ================= 歌单详情 ================= */
  var PL_LIMIT = 8000, PL_PAGE = 500;
  var currentPl = null;

  function openDetail(id) {
    var d = $('#detail');
    currentPl = { src: 'netease', id: id, songs: [], page: 0, done: false, busy: false };
    d.classList.add('on');
    $('#dtName').textContent = '歌单'; $('#dtSub').textContent = '正在读取…';
    $('#dtArt').innerHTML = '♪'; $('#dtBg').style.backgroundImage = ''; $('#dtList').innerHTML = '';
    $('#dtCount').textContent = '0 首';
    App.playlistDetail(id).then(function (p) {
      $('#dtName').textContent = p.name;
      $('#dtSub').textContent = (p.creator || '') + (p.desc ? ' · ' + p.desc.slice(0, 60) : '');
      $('#dtArt').innerHTML = p.cover ? '<img src="' + esc(p.cover) + '" alt="">' : '♪';
      $('#dtBg').style.backgroundImage = p.cover ? 'url("' + p.cover + '")' : '';
      $('#dtCount').textContent = Math.min(p.count || 0, PL_LIMIT) + ' 首';
      loadPlPage();
    }).catch(function (e) { $('#dtSub').textContent = e.message; });
  }

  /* QQ 歌单详情：一次 100 首，滚到底继续要 */
  function openQQDetail(p) {
    var d = $('#detail');
    currentPl = { src: 'qq', id: String(p.id), songs: [], page: 1, done: false, busy: false, name: p.name || 'QQ 歌单' };
    d.classList.add('on');
    $('#dtName').textContent = p.name || 'QQ 歌单';
    $('#dtSub').textContent = 'QQ 音乐';
    $('#dtArt').innerHTML = '♪'; $('#dtBg').style.backgroundImage = ''; $('#dtList').innerHTML = '';
    $('#dtCount').textContent = '0 首';
    loadPlPage();
  }

  function loadPlPage() {
    var c = currentPl;
    if (!c || c.busy || c.done) return;
    if (c.src === 'artist' || c.src === 'album') return;   /* 这俩一次取完，没有分页 */
    if (c.src === 'qq') return loadQQPlPage(c);
    if (c.songs.length >= PL_LIMIT) { c.done = true; return; }
    c.busy = true;
    App.playlistTracks(c.id, PL_PAGE, c.page * PL_PAGE).then(function (list) {
      c.busy = false;
      if (!list.length) { c.done = true; return; }
      var offset = c.songs.length;
      c.songs = c.songs.concat(list).slice(0, PL_LIMIT);
      c.page++;
      var html = list.map(function (s, i) { return songRow(s, offset + i); }).join('');
      $('#dtList').insertAdjacentHTML('beforeend', html);
      $('#dtCount').textContent = c.songs.length + ' 首' + (c.songs.length >= PL_LIMIT ? '（已限流 8000）' : '');
      if (list.length < PL_PAGE) c.done = true;
    }).catch(function () { c.busy = false; c.done = true; });
  }

  function loadQQPlPage(c) {
    c.busy = true;
    App.qqPlaylistSongs(c.id, c.page, 100).then(function (r) {
      c.busy = false;
      if (r.name) { c.name = r.name; $('#dtName').textContent = r.name; }
      if (r.cover) { $('#dtArt').innerHTML = '<img src="' + esc(r.cover) + '" alt="">'; $('#dtBg').style.backgroundImage = 'url("' + r.cover + '")'; }
      if (r.count) $('#dtSub').textContent = 'QQ 音乐 · ' + r.count + ' 首';
      var list = r.songs || [];
      if (!list.length) {
        c.done = true;
        if (!c.songs.length) {
          $('#dtList').innerHTML = '<div class="empty sm">这个歌单没读到歌（可能全是版权受限曲目，或登录已过期）<br><button class="btn-ghost" id="plRetry" style="margin-top:10px">重新读取</button></div>';
          var rt = $('#plRetry');
          if (rt) rt.onclick = function () { c.done = false; c.page = 1; loadQQPlPage(c); };
        }
        return;
      }
      var offset = c.songs.length;
      c.songs = c.songs.concat(list);
      c.page++;
      $('#dtList').insertAdjacentHTML('beforeend', list.map(function (s, i) { return songRow(s, offset + i); }).join(''));
      $('#dtCount').textContent = c.songs.length + ' 首';
      if (list.length < 100) c.done = true;
    }).catch(function (e) {
      c.busy = false; c.done = true;
      if (!c.songs.length) $('#dtList').innerHTML = '<div class="empty sm">' + esc(e.message) + '</div>';
    });
  }

  /* ================= 歌手 / 专辑 ================= */
  /* 复用歌单详情浮层：同一个 #detail，靠 currentPl.src 区分模式，
     dtStack 记录「歌手 → 专辑 → 再点歌手」的层级，返回时逐层退。 */
  var dtStack = [];

  function dtSnapshot() {
    if (!currentPl) return null;
    if (currentPl.src === 'artist') return { t: 'a', name: currentPl.name, id: currentPl.id };
    if (currentPl.src === 'album') return { t: 'b', name: currentPl.name, id: currentPl.id, artist: currentPl.artist };
    return null;
  }

  function dtReset(mode) {
    var d = $('#detail');
    d.classList.add('on');
    d.dataset.mode = mode;
    $('#dtExtra').innerHTML = '';
    $('#dtList').innerHTML = '';
    $('#dtArt').innerHTML = '♪';
    $('#dtBg').style.backgroundImage = '';
    $('#dtCount').textContent = '读取中…';
    $('#dtName').textContent = '读取中…';
    $('#dtSub').textContent = '';
    $('#dtList').scrollTop = 0;
  }

  /* mode: 'root' 新开一层并清空栈；'push' 压栈；'back' 只出栈不压栈 */
  function openArtist(name, id, mode) {
    if (mode === 'root' || !mode) dtStack = [];
    else if (mode === 'push') { var sn = dtSnapshot(); if (sn) dtStack.push(sn); }
    dtReset('artist');
    currentPl = { src: 'artist', id: id || '', name: name || '歌手', artist: name || '', songs: [], busy: false, done: true };
    $('#dtName').textContent = name || '歌手';
    $('#dtSub').textContent = '正在读取歌手信息…';

    var pid = id ? Promise.resolve(id) : App.findArtistId(name).then(function (r) { return r.id; });
    pid.then(function (aid) {
      currentPl.id = aid;
      return Promise.all([
        App.artistInfo(aid),
        App.artistAlbums(aid, 30).catch(function () { return []; })
      ]);
    }).then(function (res) {
      if (!currentPl || currentPl.src !== 'artist') return;
      renderArtist(res[0], res[1]);
    }).catch(function (e) {
      if (!currentPl || currentPl.src !== 'artist') return;
      $('#dtSub').textContent = e.message;
      $('#dtCount').textContent = '—';
      $('#dtList').innerHTML = '<div class="empty sm">' + esc(e.message) + '</div>';
    });
  }

  function renderArtist(info, albums) {
    $('#dtName').textContent = info.name;
    $('#dtSub').textContent = (info.musicSize ? info.musicSize + ' 首单曲' : '歌手') +
      (info.albumSize ? ' · ' + info.albumSize + ' 张专辑' : '');
    if (info.pic) {
      $('#dtArt').innerHTML = '<img src="' + esc(info.pic) + '" alt="">';
      $('#dtBg').style.backgroundImage = 'url("' + info.pic + '")';
    }
    currentPl.songs = info.songs || [];
    currentPl.name = info.name;
    $('#dtCount').textContent = currentPl.songs.length + ' 首热门';

    var ex = '';
    if (albums && albums.length) {
      ex += '<div class="sec"><h3>专辑</h3><span class="more">' + albums.length + ' 张</span></div>' +
        '<div class="albrow">' + albums.map(function (a) {
          return '<div class="alb" data-b="' + esc(a.name) + '" data-bi="' + esc(a.id) + '" data-ba="' + esc(info.name) + '">' +
            '<div class="cv">' + (a.cover ? '<img src="' + esc(a.cover) + '" loading="lazy" alt="">' : '♪') + '</div>' +
            '<div class="nm">' + esc(a.name) + '</div>' +
            '<div class="ar">' + [a.year, a.size ? a.size + ' 首' : ''].filter(Boolean).join(' · ') + '</div></div>';
        }).join('') + '</div>';
    }
    if (info.brief) ex += '<div class="abrief">' + esc(info.brief.slice(0, 240)) + '</div>';
    $('#dtExtra').innerHTML = ex;

    $('#dtList').innerHTML = currentPl.songs.length
      ? '<div class="sec"><h3>热门歌曲</h3><span class="more">点歌名直接播</span></div>' +
        currentPl.songs.map(function (s, i) { return songRow(s, i); }).join('')
      : '<div class="empty sm">这个歌手没有取到可播放的歌曲</div>';
  }

  function openAlbum(name, id, artistName, mode) {
    if (mode === 'root' || !mode) dtStack = [];
    else if (mode === 'push') { var sn = dtSnapshot(); if (sn) dtStack.push(sn); }
    dtReset('album');
    currentPl = { src: 'album', id: id || '', name: name || '专辑', artist: artistName || '', songs: [], busy: false, done: true };
    $('#dtName').textContent = name || '专辑';
    $('#dtSub').textContent = artistName || '正在读取专辑…';

    var pid = id ? Promise.resolve(id) : App.findAlbumId(name, artistName).then(function (r) { return r.id; });
    pid.then(function (bid) {
      currentPl.id = bid;
      return App.albumInfo(bid);
    }).then(function (a) {
      if (!currentPl || currentPl.src !== 'album') return;
      currentPl.name = a.name;
      currentPl.artist = a.artist || currentPl.artist;
      currentPl.songs = a.songs || [];
      $('#dtName').textContent = a.name;
      $('#dtSub').innerHTML = (a.artist
        ? '<a class="lnk" data-a="' + esc(a.artist) + '"' + (a.artistId ? ' data-ai="' + esc(a.artistId) + '"' : '') + '>' + esc(a.artist) + '</a>'
        : '') + (a.year ? ' · ' + a.year : '');
      if (a.cover) {
        $('#dtArt').innerHTML = '<img src="' + esc(a.cover) + '" alt="">';
        $('#dtBg').style.backgroundImage = 'url("' + a.cover + '")';
      }
      $('#dtCount').textContent = currentPl.songs.length + ' 首';
      $('#dtExtra').innerHTML = a.desc ? '<div class="abrief">' + esc(a.desc.slice(0, 240)) + '</div>' : '';
      $('#dtList').innerHTML = currentPl.songs.length
        ? currentPl.songs.map(function (s, i) { return songRow(s, i); }).join('')
        : '<div class="empty sm">这张专辑没有取到可播放的曲目</div>';
    }).catch(function (e) {
      if (!currentPl || currentPl.src !== 'album') return;
      $('#dtSub').textContent = e.message;
      $('#dtCount').textContent = '—';
      $('#dtList').innerHTML = '<div class="empty sm">' + esc(e.message) + '</div>';
    });
  }

  function dtBack() {
    var prev = dtStack.pop();
    if (!prev) { $('#detail').classList.remove('on'); return; }
    if (prev.t === 'a') { openArtist(prev.name, prev.id, 'back'); return; }
    openAlbum(prev.name, prev.id, prev.artist, 'back');
  }

  /* 歌手 / 专辑链接的全局点击（捕获阶段，抢在整行播放之前） */
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('a.lnk[data-a],a.lnk[data-b]') : null;
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    var inDetail = !!el.closest('#detail');
    var mode = inDetail && currentPl && (currentPl.src === 'album' || currentPl.src === 'artist') ? 'push' : 'root';
    if (el.hasAttribute('data-a')) openArtist(el.getAttribute('data-a'), el.getAttribute('data-ai') || '', mode);
    else openAlbum(el.getAttribute('data-b'), el.getAttribute('data-bi') || '', el.getAttribute('data-ba') || '', mode);
  }, true);

  /* ================= 社区 ================= */
  var commFilter = 'all', commCache = [];

  var chatPeer = null, chatTimer = null;
  function renderFriends() {
    var box = $('#commBody');
    if (!App.user()) { box.innerHTML = '<div class="empty">登录后可加好友、私聊</div>'; return; }
    box.innerHTML = '<div class="fadd"><input id="fPhone" maxlength="11" placeholder="对方手机号"><button class="btn-primary" id="fAdd">加好友</button></div><div id="fList"><div class="empty">读取中…</div></div>';
    $('#fAdd').onclick = function () {
      var v = $('#fPhone').value.trim();
      App.friendAdd(v).then(function (j) { toast('已加上 ' + (j.friend && j.friend.nick || '')); renderFriends(); })
        .catch(function (e) { toast(e.message); });
    };
    App.friendsList().then(function (j) {
      var list = j.list || [];
      $('#fList').innerHTML = list.length
        ? list.map(function (f) {
            return '<div class="fitem" data-peer="' + f.id + '" data-nick="' + esc(f.nick) + '">' +
              '<div class="fav">' + esc((f.nick || '友').slice(0, 1)) + '</div><div><b>' + esc(f.nick) + '</b>' +
              '<small style="display:block;color:var(--dim);font-size:11px">' + esc(f.phone || '') + '</small></div></div>';
          }).join('')
        : '<div class="empty">还没有好友，上面输入对方手机号加一个</div>';
      $('#fList').onclick = function (e) {
        var it = e.target.closest('[data-peer]'); if (!it) return;
        openChat(it.dataset.peer, it.dataset.nick);
      };
    }).catch(function (e) { $('#fList').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }

  function openChat(peer, nick) {
    chatPeer = peer;
    $('#chatTitle').textContent = nick || '私聊';
    $('#chatSheet').classList.add('on');
    pullChat();
    clearInterval(chatTimer);
    chatTimer = setInterval(pullChat, 5000);
  }
  function pullChat() {
    if (!chatPeer) return;
    App.messagesOf(chatPeer).then(function (j) {
      var me = App.user() || {};
      var list = (j.list || []).slice().reverse();
      var box = $('#chatList');
      box.innerHTML = list.length ? list.map(function (m) {
        return '<div class="m' + (m.from === me.id ? ' me' : '') + '">' + esc(m.text) + '</div>';
      }).join('') : '<div class="empty">还没有消息，打个招呼</div>';
      box.scrollTop = box.scrollHeight;
    }).catch(function () {});
  }

  function renderPet() {
    var box = $('#petCard');
    if (!box) return;
    if (!App.user()) { box.innerHTML = ''; return; }
    App.petGet().then(function (j) {
      var p = j.pet || {};
      box.innerHTML = '<div class="pc-in"><div class="pc-av">☁️</div>' +
        '<div class="pc-main"><b>' + esc(p.name || '小云') + ' · Lv.' + (p.level || 1) + '</b>' +
        '<small>经验 ' + (p.exp || 0) + '/' + (p.next_exp || 100) + '</small>' +
        '<div class="pc-bars"><div class="pc-bar" title="饱食"><i style="width:' + (p.hunger || 0) + '%"></i></div>' +
        '<div class="pc-bar" title="心情"><i style="width:' + (p.mood || 0) + '%"></i></div></div></div>' +
        '<div class="pc-btns"><button data-pet="feed">喂一口</button><button data-pet="play">陪它玩</button></div></div>';
      box.onclick = function (e) {
        var b = e.target.closest('[data-pet]');
        if (!b) return;
        b.disabled = true;
        App.petAct(b.dataset.pet).then(function () { renderPet(); toast(b.dataset.pet === 'feed' ? '它吃饱啦' : '它开心了一点'); })
          .catch(function (err) { b.disabled = false; toast(err.message); });
      };
    }).catch(function () { box.innerHTML = ''; });
  }

  function renderComm() {
    var me = App.user();
    $('#commSub').textContent = App.online()
      ? '所有注册用户共享一条时间线：发一首歌 + 一句话，别人点赞、点进去就能直接听。'
      : '未连接后端：现在是本机社区。连上后端（我的 → 服务与接口）后，同一后端的用户都能看到彼此。';
    $('#btnCommAuth').textContent = me ? ('已登录 · ' + me.nickname) : '登录 / 注册';
    $('#btnCommAuth').style.display = me ? 'none' : '';
    var box = $('#commBody');
    if (commFilter === 'friends') { renderFriends(); renderPet(); return; }
    box.innerHTML = '<div class="empty">读取中…</div>';
    App.commList(commFilter).then(function (list) {
      commCache = list;
      paintComm();
    }).catch(function () { box.innerHTML = '<div class="empty">社区读取失败</div>'; });
    renderPet();
  }

  function paintComm() {
    var me = App.user();
    var list = commCache;
    var box = $('#commBody');
    if (!list.length) {
      box.innerHTML = '<div class="empty">' + (commFilter === 'mine' ? '你还没发过，点「发一条」' : '还没有动态，做第一个') + '</div>';
      return;
    }
    box.innerHTML = list.map(function (p) {
      var initial = esc((p.name || '匿').slice(0, 1));
      var col = p.color || '#7280ff';
      var song = p.song ? '<div class="psong" data-play="' + esc(p.id) + '">' +
        '<div class="pc">' + (p.song.cover ? '<img src="' + esc(p.song.cover) + '" loading="lazy" alt="">' : '♪') + '<i>▶</i></div>' +
        '<div class="pi"><b>' + esc(p.song.name) + '</b><small>' + esc(p.song.artist || '') + (p.song.src === 'qq' ? ' · QQ' : '') + '</small></div></div>' : '';
      return '<article class="post" data-id="' + esc(p.id) + '">' +
        '<div class="pa" style="background:' + col + '">' + initial + '</div>' +
        '<div class="pb"><div class="pt"><b>' + esc(p.name) + '</b><small>' + App.ago(p.ts) + '</small></div>' +
        '<div class="px">' + esc(p.text) + '</div>' + song +
        '<div class="pfoot"><button class="lk' + (p.liked ? ' on' : '') + '" data-like="' + esc(p.id) + '">' + (p.liked ? '♥' : '♡') + ' <em>' + (p.likes || 0) + '</em></button>' +
        (p.mine ? '<button class="dl" data-del="' + esc(p.id) + '">删除</button>' : '') + '</div></div></article>';
    }).join('');
  }

  function openComposer() {
    var me = App.user();
    if (!me) { openAuth('reg'); toast('先注册一个账号'); return; }
    var cur = App.current();
    $('#cpSong').innerHTML = cur
      ? '<div class="cpsong"><div class="pc">' + (cur.cover ? '<img src="' + esc(cur.cover) + '" alt="">' : '♪') + '</div>' +
        '<div class="pi"><b>' + esc(cur.name) + '</b><small>' + esc(cur.artist) + '</small></div>' +
        '<span class="ok">已附带</span></div>'
      : '<div class="cpsong off"><div class="pc">♪</div><div class="pi"><b>没有正在播放的歌</b><small>发纯文字也可以</small></div></div>';
    $('#cpText').value = '';
    $('#composer').classList.add('on');
    setTimeout(function () { $('#cpText').focus(); }, 260);
  }

  /* ================= 播放器 ================= */
  var TINT = {}, page = 0, lastPanel = 'lyr', activePanel = 'lyr';
  var lyrSet = (function () {
    var d = { fontSize: 21, offset: 0, trans: true, roma: false, v: 3 };
    try {
      var saved = JSON.parse(localStorage.getItem('fc3.lyrset') || '{}') || {};
      Object.assign(d, saved);
      if (saved.v !== 3) {
        /* V11 录屏风默认展示翻译；迁移一次，用户之后的手动选择仍会保存 */
        if (saved.v < 3) d.trans = true;
        d.v = 3;
        try { localStorage.setItem('fc3.lyrset', JSON.stringify(d)); } catch (e) {}
      }
    } catch (e) {}
    return d;
  })();
  function saveLyrSet() { try { localStorage.setItem('fc3.lyrset', JSON.stringify(lyrSet)); } catch (e) {} }
  function applyLyrFont() { var tr = lyrTrackEl(); if (tr) tr.style.setProperty('--lyr-font', lyrSet.fontSize + 'px'); }
  function popMini() {
    var m = document.getElementById('mini');
    if (!m) return;
    m.classList.remove('v4in');
    void m.offsetWidth;
    m.classList.add('v4in');
  }

  function wide() { return window.innerWidth >= 820; }
  function openPlayer() {
    $('#player').classList.add('on');
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () {
      paintLyric(App.audio.currentTime || 0);
      requestAnimationFrame(function () {
        lyrPlaced = false;
        paintLyric(App.audio.currentTime || 0);
      });
    });
  }
  function closePlayer() { $('#player').classList.remove('on'); document.body.style.overflow = ''; }

  function setPage(n) {
    page = Math.max(0, Math.min(1, n));
    $('#pPages').style.transform = 'translateX(' + (-page * 50) + '%)';
    $$('#pDots i').forEach(function (d, i) { d.classList.toggle('on', i === page); });
    var pl0 = $('#player');
    if (pl0) pl0.classList.toggle('page1', page === 1);
    var bt0 = document.querySelector('.badge-tip'); if (bt0) bt0.hidden = true;
    var foot = $('#pFoot');
    if (foot) foot.classList.toggle('hidden', page === 1);
    if (page === 1) {
      lyrKey = '';
      requestAnimationFrame(function () {
        lyrPlaced = false;
        paintLyric(App.audio.currentTime || 0);
      });
    }
  }

  /* 歌词 / 评论 面板切换（同一页内） */
  function switchPanel(panel) {
    activePanel = panel; lastPanel = panel;
    var lyr = $('#slideLyr'), cmt = $('#slideCmt');
    if (lyr) lyr.hidden = panel !== 'lyr';
    if (cmt) cmt.hidden = panel !== 'cmt';
    var head = $('#lyrHead');
    if (head) head.style.display = panel === 'lyr' ? '' : 'none';
    var pl = $('#player');
    if (pl) pl.classList.toggle('is-cmt', panel === 'cmt');
    if (panel === 'cmt') paintCmtNow(App.audio.currentTime || 0);
    var bt = document.querySelector('.badge-tip'); if (bt) bt.hidden = true;
    $$('#pSeg .seg-btn').forEach(function (b) {
      b.classList.toggle('on', b.dataset.panel === panel);
    });
    if (panel === 'lyr') {
      lyrKey = '';
      requestAnimationFrame(function () {
        lyrPlaced = false;
        paintLyric(App.audio.currentTime || 0);
      });
    }
  }

  function hashTint(str) {
    var h = 0;
    str = String(str || 'x');
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
    var r1 = function (h) { return 'hsl(' + h + ' 62% 58%)'; };
    return { c1: r1(h), c2: r1((h + 42) % 360), glow: 'hsla(' + h + ' 70% 55% / .45)' };
  }

  function tintFrom(url) {
    if (!url) return Promise.resolve(null);
    if (TINT[url]) return Promise.resolve(TINT[url]);
    var tries = [url];
    if (App.relay && App.relay()) tries.push(App.relay() + '/api/img?u=' + encodeURIComponent(url));

    function pick(el) {
      var c = document.createElement('canvas'), n = 16;
      c.width = n; c.height = n;
      var x = c.getContext('2d');
      x.drawImage(el, 0, 0, n, n);
      var d = x.getImageData(0, 0, n, n).data;
      var r = 0, g = 0, b = 0, best = null, bestL = -1;
      for (var i = 0; i < d.length; i += 4) {
        var R = d[i], G = d[i + 1], B = d[i + 2];
        r += R; g += G; b += B;
        var L = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        if (L > bestL) { bestL = L; best = [R, G, B]; }
      }
      var k = d.length / 4;
      var avg = [Math.round(r / k), Math.round(g / k), Math.round(b / k)];
      return { c1: 'rgb(' + avg.join(',') + ')', c2: 'rgb(' + best.join(',') + ')', glow: 'rgba(' + best.join(',') + ',.5)' };
    }

    return new Promise(function (resolve) {
      var i = 0;
      function attempt() {
        if (i >= tries.length) { var t = hashTint(url); TINT[url] = t; resolve(t); return; }
        var src = tries[i++];
        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = function () {
          var t = null;
          try { t = pick(img); } catch (e) { t = null; }
          if (t) { TINT[url] = t; resolve(t); } else attempt();
        };
        img.onerror = attempt;
        img.src = src;
      }
      attempt();
    });
  }

  /* 播放主封面按高分屏取较大尺寸；列表/背景模糊/歌词小图仍走缩略图省流。
     已带网易云 imageView 处理协议的 URL 不覆盖；QQ 等其他源原样返回。 */
  function hiResCover(u, size) {
    if (!u || !/(^|\.)music\.126\.net$/.test((function () { try { return new URL(u, location.href).hostname; } catch (e) { return ''; } })())) return u;
    try {
      var url = new URL(u, location.href);
      if (/[?&]imageView=/.test(url.search)) return u;
      var sz = String(size || 800);
      url.searchParams.set('param', sz + 'y' + sz);
      return url.toString();
    } catch (e) { return u; }
  }

  var paintSeq = 0;
  function paintSong(s) {
    var seq = ++paintSeq;
    var pl = $('#player');
    $('#pTitle').textContent = s.name;
    var pOne = String(s.artist || '').split(' / ')[0];
    $('#pArtist').innerHTML = '<a class="lnk" data-a="' + esc(pOne) + '"' +
      (s.artistId ? ' data-ai="' + esc(s.artistId) + '"' : '') + '>' + esc(s.artist) + '</a>';
    var img = $('#pArtImg'), art = $('#pArt');
    var coverURL = s.cover ? hiResCover(s.cover, 800) : '';
    art.classList.toggle('noimg', !s.cover);
    art.classList.remove('art-in');
    void art.offsetWidth;
    art.classList.add('art-in');
    setTimeout(function () { art.classList.remove('art-in'); }, 700);
    if (s.cover) {
      img.classList.add('cover-swap');
      img.onload = function () { art.classList.remove('noimg'); img.classList.remove('cover-swap'); };
      img.onerror = function () { art.classList.add('noimg'); img.classList.remove('cover-swap'); };
      img.src = coverURL;
      /* 缓存命中时 load 仍异步触发；此为同步完成兜底，避免一直停在透明态 */
      if (img.complete && img.naturalWidth) { art.classList.remove('noimg'); img.classList.remove('cover-swap'); }
    } else {
      img.removeAttribute('src');
      img.classList.remove('cover-swap');
    }

    /* 先用稳定哈希色接管，避免异步取色期间残留上一首的 --c1/--c2。 */
    var fallbackTint = hashTint(s.cover || (s.name + '|' + s.artist));
    pl.style.setProperty('--c1', fallbackTint.c1);
    pl.style.setProperty('--c2', fallbackTint.c2);
    pl.style.setProperty('--glow', fallbackTint.glow);

    var bg = $('#pBg');
    if (bg) {
      bg.classList.remove('bg-in');
      if (!s.cover) {
        bg.style.backgroundImage = '';
      } else {
        var bgImg = new Image();
        bgImg.onload = function () {
          if (seq !== paintSeq) return;
          bg.style.backgroundImage = 'url("' + coverURL + '")';
          bg.classList.add('bg-in');
        };
        bgImg.onerror = function () {
          if (seq !== paintSeq) return;
          bg.style.backgroundImage = 'url("' + s.cover + '")';
          bg.classList.add('bg-in');
        };
        bgImg.src = coverURL;
      }
    }
    $$('#pBlobs i').forEach(function (b) { b.style.backgroundImage = s.cover ? 'url("' + coverURL + '")' : ''; });
    $('#pTrial').classList.remove('on');
    paintBadges('');
    /* 同步歌词屏顶部小封面条 */
    var lhT = $('#lhTitle'), lhA = $('#lhArtist'), lhImg = $('#lhArtImg'), lhArt = $('#lhArt');
    if (lhT) lhT.textContent = s.name;
    if (lhA) lhA.textContent = s.artist;
    if (lhArt) lhArt.classList.toggle('noimg', !s.cover);
    if (lhImg) { if (s.cover) lhImg.src = s.cover; else lhImg.removeAttribute('src'); }
    setPage(0);

    /* 快速收掉上一首的光晕层，避免多首快速切歌时旧颜色叠在新颜色上。 */
    var wash = $('#pWash');
    if (wash) {
      Array.prototype.forEach.call(wash.querySelectorAll('.wl'), function (old) {
        old.classList.remove('in');
        setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 260);
      });
    }

    tintFrom(s.cover).then(function (t) {
      if (!t || seq !== paintSeq) return;
      pl.style.setProperty('--c1', t.c1);
      pl.style.setProperty('--c2', t.c2);
      pl.style.setProperty('--glow', t.glow);
      if (wash) {
        var layer = document.createElement('div');
        layer.className = 'wl';
        layer.style.background = 'radial-gradient(120% 80% at 18% 0%, ' + t.c1 + ' 0%, transparent 62%),' +
          'radial-gradient(100% 70% at 92% 100%, ' + t.c2 + ' 0%, transparent 66%)';
        wash.appendChild(layer);
        requestAnimationFrame(function () { layer.classList.add('in'); });
        setTimeout(function () { if (layer.parentNode) layer.parentNode.removeChild(layer); }, 1500);
      }
    });
    pl.classList.add('glow');
  }

  function paintBadges(extra) {
    var s = App.current(); if (!s) return;
    var b = [];
    var q = S.br ? (S.br >= 320 ? 'HQ极高' : Math.round(S.br / 1000) + 'kbps') : 'HQ极高';
    b.push('<span class="bg" data-badge="q">' + esc(q) + '</span>');
    var lyc = s.src === 'qq' ? 'Vkeys·LRC' : '网易云·LRC';
    var hasLrc = cleanLyric(App.lyric()).length > 0;
    b.push('<span class="bg lyric-src" data-badge="l"' + (hasLrc ? '' : ' style="display:none"') + '><svg viewBox="0 0 24 24"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>' + esc(lyc) + '</span>');
    if (S.trial) b.push('<span class="bg warn">试听 ' + (S.cap || 60) + 's</span>');
    if (extra) b.push('<span class="bg warn">' + esc(extra) + '</span>');
    $('#pBadges').innerHTML = b.join('');
  }

  /* 徽章点开：展示音质 / 歌词源详情 */
  function initBadgeTip() {
    var box = $('#pBadges'); if (!box || box.dataset.tip) return;
    box.dataset.tip = '1';
    var tip = document.createElement('div');
    tip.className = 'badge-tip'; tip.hidden = true;
    document.body.appendChild(tip);
    box.addEventListener('click', function (e) {
      var el = e.target.closest('.bg[data-badge]');
      if (!el) { tip.hidden = true; return; }
      var s = App.current() || {};
      var k = el.dataset.badge;
      if (k === 'q') {
        var br = (S && S.br) ? Math.round(S.br / 1000) + ' kbps' : '未知码率';
        tip.innerHTML = '<b>' + (S && S.br >= 320 ? '极高音质' : '标准音质') + '</b>' +
          '<p>码率 ' + br + ' · 音源 ' + (s.src === 'qq' ? 'QQ 音乐' : '网易云音乐') + '</p>';
      } else {
        tip.innerHTML = '<b>逐行 LRC 歌词</b><p>来源 ' + (s.src === 'qq' ? 'Vkeys 接口' : '网易云 /lyric') + '，支持翻译与罗马音</p>';
      }
      tip.hidden = false;
      var r = el.getBoundingClientRect();
      tip.style.top = (r.bottom + 8) + 'px';
      var w = tip.offsetWidth || 220;
      tip.style.left = Math.max(10, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 10)) + 'px';
    });
    document.addEventListener('pointerdown', function (e) {
      if (!tip.hidden && !e.target.closest('#pBadges')) tip.hidden = true;
    });
  }

  function paintTime(t, d) {
    if (S.trial) {
      var tag = $('#pTrialTag');
      if (tag) tag.textContent = S.trialEnded ? '试听已结束' : (S.cap ? ('试听 · 剩 ' + Math.max(0, Math.ceil(S.cap - t)) + 's') : '试听');
    }
    $('#tNow').textContent = fmt(t);
    $('#tAll').textContent = fmt(d);
    var capMark = $('#capMark');
    if (S.trial && S.cap && d > S.cap) { capMark.classList.add('on'); capMark.style.left = (S.cap / d * 100) + '%'; }
    else capMark.classList.remove('on');
    var pct = d ? (t / d) * 100 : 0;
    $('#seekFill').style.width = pct + '%';
    $('#seekKnob').style.left = pct + '%';
    $('#miniProg').style.width = pct + '%';
    if (page === 1 || wide()) paintLyric(t);
    paintCmtNow(t);
  }

  var pendingQQPlay = -1;
  var lyrItems = [];
  var lastLyrIdx = -2;
  var lyrCur = 0, lyrKey = '', lyrPauseUntil = 0, lyrDragging = false, lyrPlaced = false;

  function lyrTrackEl() { return $('#lyrTrack'); }

  /* 把当前行平滑对齐到歌词区中线；instant 用于首次进屏直接落位 */
  function lyrAlign(el, instant) {
    var box = $('#lyrBox'), track = lyrTrackEl();
    if (!box || !track || !el) return;
    var boxH = box.clientHeight;
    var maxY = Math.max(0, track.scrollHeight - boxH);
    var want = el.offsetTop - boxH * 0.34;
    lyrCur = Math.max(0, Math.min(want, maxY));
    track.style.transition = instant ? 'none' : 'transform .6s cubic-bezier(.25,.8,.3,1)';
    track.style.transform = 'translate3d(0,' + (-lyrCur).toFixed(2) + 'px,0)';
  }

  var LYRIC_CREDIT = /^(作词|作曲|编曲|制作人|制作|出品|监制|混音|母带|录音|吉他|贝斯|鼓|和声|弦乐|统筹|企划|发行|演唱|原唱|词|曲|OP|SP|Producer|Composer|Lyricist|Arranger|Mixing|Mastering)\s*[:：]/i;
  function isPlaceholderLyric(text) {
    var n = String(text || '').normalize('NFKC').toLowerCase()
      .replace(/[\s\.,!?;:，。！？；：、~～…\-—_()（）\[\]【】"'’“”|/\\]+/g, '');
    if (!n) return true;
    if (/^(暂无歌词|歌词暂无|暂无歌词文本|歌词加载中|纯音乐|器乐|轻音乐)$/.test(n)) return true;
    if (/^纯音乐(?:请)?(?:尽情)?欣赏(?:它吧)?$/.test(n)) return true;
    if (n.indexOf('纯音乐') !== -1 && n.indexOf('欣赏') !== -1 && n.length <= 30) return true;
    return /^(?:no)?instrumental(?:music)?(?:please enjoy)?$/.test(n) ||
      /^nolyric(?:text)?$/.test(n);
  }
  function cleanLyric(raw) {
    var out = [], last = '';
    (raw || []).forEach(function (l) {
      var t = String((l && l.s) || '').trim();
      if (!t || isPlaceholderLyric(t)) return;
      if (LYRIC_CREDIT.test(t)) return;
      if (t === last) return;
      last = t;
      out.push({ t: l.t, s: t, tr: l.tr || '', ro: l.ro || '', w: Array.isArray(l.w) ? l.w : null });
    });
    return out;
  }

  /* 三态景深：on 当前行 / near 邻行 / far 其余，class 切换由 CSS 过渡，不每帧写景深变量 */
  function paintLyric(t) {
    var list = cleanLyric(App.lyric());
    var box = $('#lyrBox'), track = lyrTrackEl();
    if (!box || !track) return;
    applyLyrFont();
    var lrcBadge = $('#pBadges .lyric-src');
    if (lrcBadge) lrcBadge.style.display = list.length ? '' : 'none';
    if (!list.length) {
      if (lyrKey !== 'empty') {
        track.innerHTML = '<div class="lyric-message-container"><span class="message-text">纯音乐，请欣赏</span></div>';
        track.style.transition = 'none';
        track.style.transform = 'translate3d(0,0,0)';
        lyrKey = 'empty'; lyrItems = []; lastLyrIdx = -2; lyrCur = 0; lyrPlaced = false;
      }
      return;
    }
    var key = list.length + '|' + (list[0] && list[0].s) + '|' + (list[list.length - 1] && list[list.length - 1].s) +
      '|' + (lyrSet.trans ? 'T' : '') + (lyrSet.roma ? 'R' : '');
    if (lyrKey !== key) {
      track.innerHTML = list.map(function (l) {
        var sub = '';
        if (lyrSet.roma && l.ro && l.ro !== l.s && l.ro !== l.tr) sub += '<div class="content-sub ro">' + esc(l.ro) + '</div>';
        if (lyrSet.trans && l.tr && l.tr !== l.s) sub += '<div class="content-sub tr">' + esc(l.tr) + '</div>';
        var body;
        if (l.w && l.w.length) {
          body = l.w.map(function (w) {
            return '<span class="yrc-word" data-wt="' + w.t + '" data-wd="' + w.d + '">' + esc(w.s) + '</span>';
          }).join('');
        } else {
          body = esc(l.s || '♪');
        }
        return '<div class="lrc-line' + (l.w && l.w.length ? ' is-yrc' : '') + '" data-t="' + l.t + '"><div class="content"><span class="content-text">' + body + '</span>' + sub + '</div></div>';
      }).join('');
      lyrItems = $$('#lyrTrack .lrc-line');
      lyrKey = key; lastLyrIdx = -2; lyrCur = 0; lyrPlaced = false;
      track.style.transition = 'none';
      track.style.transform = 'translate3d(0,0,0)';
      track.classList.remove('lyr-in');
      void track.offsetWidth;
      track.classList.add('lyr-in');
    }
    var eff = t - lyrSet.offset / 1000;
    var idx = -1;
    for (var i = 0; i < list.length; i++) { if (list[i].t <= eff) idx = i; else break; }
    if (idx !== lastLyrIdx) {
      lastLyrIdx = idx;
      lyrItems.forEach(function (el, j) {
        el.classList.toggle('on', j === idx);
        el.classList.toggle('near', j !== idx && Math.abs(j - idx) === 1);
        el.classList.toggle('far', j !== idx && Math.abs(j - idx) > 1);
        el.classList.toggle('past', j < idx);
      });
    }
    if (idx >= 0 && lyrItems[idx] && !lyrDragging && Date.now() >= lyrPauseUntil) {
      lyrAlign(lyrItems[idx], !lyrPlaced);
      lyrPlaced = true;
    }
  }

  /* 歌词区手势：跟手拖动，松手 2.6s 后自动回到当前行 */
  function initLyricDrag() {
    var box = $('#lyrBox');
    if (!box || box.dataset.dg) return;
    box.dataset.dg = '1';
    var startY = 0, baseY = 0, active = false, moved = false;
    box.addEventListener('pointerdown', function (e) {
      startY = e.clientY; baseY = lyrCur; active = true; moved = false;
    });
    box.addEventListener('pointermove', function (e) {
      if (!active) return;
      var dy = e.clientY - startY;
      if (!moved && Math.abs(dy) < 8) return;
      moved = true; lyrDragging = true;
      var track = lyrTrackEl();
      var maxY = Math.max(0, track.scrollHeight - box.clientHeight);
      lyrCur = Math.max(0, Math.min(baseY - dy, maxY));
      track.style.transition = 'none';
      track.style.transform = 'translate3d(0,' + (-lyrCur).toFixed(2) + 'px,0)';
    });
    function up(e) {
      if (!active) return;
      active = false;
      if (moved) {
        lyrDragging = false;
        lyrPauseUntil = Date.now() + 2600;
        if (lastLyrIdx >= 0 && lyrItems[lastLyrIdx]) lyrAlign(lyrItems[lastLyrIdx], false);
      } else if (e && e.type === 'pointerup' && e.target && e.target.closest && window.App && App.setSeek) {
        /* 轻点某行歌词：seek 到该行；拖动翻歌词不走这里 */
        var line = e.target.closest('.lrc-line');
        if (line && line.dataset.t != null) {
          var t = parseFloat(line.dataset.t);
          if (!isNaN(t)) {
            App.setSeek(t);
            line.classList.remove('lrc-tap');
            void line.offsetWidth;
            line.classList.add('lrc-tap');
            setTimeout(function () { line.classList.remove('lrc-tap'); }, 480);
          }
        }
      }
    }
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('pointerleave', up);
  }

  function fmtCommentTime(ms) {
    if (!ms) return '';
    var d = new Date(Number(ms));
    if (isNaN(d.getTime())) return '';
    function p(n) { return (n < 10 ? '0' : '') + n; }
    var y = d.getFullYear(), now = new Date().getFullYear();
    var md = p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    return (y === now ? '' : y + '-') + md;
  }

  function paintCmtNow(t) {
    var el = $('#cmtNow'), txt = $('#cmtNowTxt');
    if (!el || !txt) return;
    if (page !== 1 || activePanel !== 'cmt') return;
    var list = cleanLyric(App.lyric());
    if (!list.length) { el.hidden = true; return; }
    var idx = -1;
    for (var i = 0; i < list.length; i++) { if (list[i].t <= t) idx = i; else break; }
    if (idx < 0) { el.hidden = true; return; }
    var s = list[idx].s || '';
    if (txt.textContent !== s) txt.textContent = s;
    el.hidden = false;
  }

  function paintComments(d) {
    var box = $('#cmtBox');
    var total = d.total ? App.bigNum(d.total) : 0;
    $('#cmtN').textContent = total;
    var segN = $('#segCmtN'); if (segN) segN.textContent = total;
    if (d.loading) { box.innerHTML = '<div class="comment-state"><span>评论加载中…</span></div>'; return; }
    if (!d.list.length) {
      var cur = App.current() || {};
      box.innerHTML = '<div class="comment-state"><span>' + (cur.src === 'qq'
        ? 'QQ 音乐这边没有评论数据；同名歌在网易云版的评论区里'
        : '这首歌还没有评论，去网易云抢个沙发') + '</span></div>';
      return;
    }
    box.innerHTML = d.list.map(function (c) {
      var avatar = c.avatar
        ? '<img src="' + esc(c.avatar) + '" loading="lazy" referrerpolicy="no-referrer" alt="">'
        : '<span class="avatar-fallback">' + esc(String(c.name || '♪').slice(0, 1)) + '</span>';
      var time = c.time ? '<span class="comment-time">' + fmtCommentTime(c.time) + '</span>' : '';
      var likes = c.likes ? '<span class="liked-count"><svg viewBox="0 0 24 24"><path d="M7 10v12H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1h3zm2 0 4.8-8.4A1.8 1.8 0 0 1 17 2.8V7h4.1a2 2 0 0 1 1.9 2.5l-1.8 6A2 2 0 0 1 19.3 18H9V10z"/></svg>' + App.bigNum(c.likes) + '</span>' : '';
      return '<article class="comment-item"><div class="avatar">' + avatar + '</div>' +
        '<div class="comment-body"><div class="comment-meta"><div class="comment-user"><span class="nickname">' + esc(c.name) + '</span></div></div>' +
        '<div class="comment-content"><span>' + esc(c.text) + '</span></div>' +
        '<div class="comment-actions">' + time + likes + '</div></div></article>';
    }).join('');
  }

  function showPanel(which, silent) {
    switchPanel(which === 'cmt' ? 'cmt' : 'lyr');
    if (!silent) setPage(1);
  }

  /* 三屏已改为外层左右滑动，旧的面板内横滑同步不再需要 */
  function initPanelSwipe() {
    var panel = $('#pPanel');
    if (!panel || panel.dataset.sw) return;
    panel.dataset.sw = '1';
  }


  function paintPlayIcon(on) {
    var svg = on ? '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zm6 0h4v14h-4z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
    var a = $('#btnPlayIcon'), b = $('#miniPlayIcon');
    if (a) a.innerHTML = svg;
    if (b) b.innerHTML = svg;
  }

  var LOOP_ICONS = {
    seq: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
    one: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/><path d="M12 9.5v5M9.75 9.5h4.5" stroke-width="1.6"/></svg>',
    rand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M4 20L21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/></svg>'
  };
  function paintLoop() {
    var el = $('#btnLoop'); if (!el) return;
    var m = S.loop || 'seq';
    var t = { seq: '顺序播放', one: '单曲循环', rand: '随机播放' }[m] || '顺序播放';
    el.title = t;
    el.innerHTML = LOOP_ICONS[m] || LOOP_ICONS.seq;
    el.classList.toggle('active', m !== 'seq');
  }

  function paintVol() {
    var f = $('#volFill'); if (f) f.style.width = Math.round(S.vol * 100) + '%';
  }

  /* 收藏 */
  function favs() { try { return JSON.parse(localStorage.getItem('fc3.fav') || '[]'); } catch (e) { return []; } }
  function isFav(s) { return s ? favs().some(function (x) { return x.id === s.id && x.src === s.src; }) : false; }
  function toggleFav() {
    var s = App.current(); if (!s) return;
    var list = favs(), i = -1;
    list.forEach(function (x, k) { if (x.id === s.id && x.src === s.src) i = k; });
    if (i > -1) { list.splice(i, 1); toast('已取消收藏'); }
    else { list.unshift({ id: s.id, mid: s.mid, src: s.src, name: s.name, artist: s.artist, cover: s.cover, dur: s.dur }); toast('已收藏'); }
    localStorage.setItem('fc3.fav', JSON.stringify(list.slice(0, 300)));
    var b = $('#btnFav'); if (b) b.textContent = i > -1 ? '♡' : '♥';
  }

  /* ================= 我的 ================= */
  function qqAva() { var u = App.qqAccount() || {}; return u.avatar || ''; }

  function qqSub() {
    var u = App.qqAccount() || {};
    return u.nick ? esc(u.nick) : 'QQ 音乐';
  }

  function buildVer() {
    var m = document.querySelector('meta[name="build"]');
    return m && m.content ? m.content : '本地未标记版本';
  }

  function renderMe() {
    var me = App.user(), box = $('#meBody');
    var ncmOn = !!S.ncmCk, qqOn = !!S.qqCk;
    var fav = favs();
    var acc = App.account();

    var head = me
      ? '<div class="me-card"><div class="ma" style="background:' + (me.color || '#7280ff') + '">' + esc((me.nickname || 'U').slice(0, 1)) + '</div>' +
        '<div class="mi"><b>' + esc(me.nickname) + '</b><small>@' + esc(me.username) + (me.local ? ' · 本地账号' : '') + '</small></div>' +
        '<button class="btn-ghost" id="doLogout">退出</button></div>'
      : '<div class="me-card"><div class="ma">?</div><div class="mi"><b>未登录</b><small>注册一个账号，才能发歌、点赞</small></div>' +
        '<button class="btn-primary" id="doAuth">注册</button></div>';

    var rows = [];
    rows.push('<div class="me-sec"><h4>社区账号</h4>' +
      (me ? '<div class="li"><div class="lt"><b>' + esc(me.nickname) + '</b><small>' + esc(me.email || '邮箱账号已登录') + '</small></div><span class="st on">已登录</span></div>'
        : '<div class="li" id="liAuth"><div class="lt"><b>邮箱注册 / 登录</b><small>QQ 邮箱验证码或强密码登录</small></div><span class="st">去登录</span></div>') +
      '</div>');

    rows.push('<div class="me-sec"><h4>音乐账号</h4>' +
      '<div class="li" data-login="netease"><div class="lt"><b>网易云音乐</b><small>' + (acc ? esc(acc.nickname) : '扫码登录，解锁歌单与 VIP 曲目') + '</small></div><span class="st ' + (ncmOn ? 'on' : '') + '">' + (ncmOn ? '已登录' : '扫码') + '</span></div>' +
      '<div class="li" data-login="qq">' + (qqOn ? ('<span class="li-avaw">'
        + (qqAva() ? '<img class="li-ava" src="' + esc(qqAva()) + '" alt="" onerror="this.remove()">' : '')
        + '<i class="li-ava li-ava-t">' + esc((App.qqAccount() && App.qqAccount().nick ? App.qqAccount().nick : 'Q').charAt(0)) + '</i></span>') : '') +
        '<div class="lt"><b>QQ 音乐</b><small>' + (qqOn ? qqSub() : '用另一台手机的 QQ 扫码') + '</small></div><span class="st ' + (qqOn ? 'on' : '') + '">' + (qqOn ? '已登录' : '扫码') + '</span></div>' +
      '</div>');

    rows.push('<div class="me-sec"><h4>我的收藏 · ' + fav.length + '</h4>' +
      (fav.length ? '<div class="rows">' + fav.slice(0, 6).map(songRow).join('') + '</div>'
        : '<div class="empty sm">播放时点 ♡ 就会出现在这里</div>') + '</div>');

    rows.push('<div class="me-sec"><h4>服务</h4>' +
      '<div class="li" id="liSrv"><div class="lt"><b>后端</b><small>' + (App.online()
        ? esc(App.relay()) + (App.getBVer() ? ' · relay v' + esc(App.getBVer()) : (App.getBVer() === '' ? ' · 旧版（缺 QQ 扫码接口，更新 relay/server.js）' : ''))
        : (App.cfg('relay') ? '填了地址但连不上（' + esc(App.cfg('relay')) + '）——这个地址不是流体云后端？' : '未连接（账号/社区仅本机，QQ 扫码不可用）')) + '</small></div><span class="st ' + (App.online() ? 'on' : '') + '">' + (App.online() ? '已连接' : '未连接') + '</span></div>' +
      '<div class="li" id="liTheme"><div class="lt"><b>主题</b><small>' + (App.theme() === 'dark' ? '深色' : '浅色') + '</small></div><span class="st">切换</span></div>' +
      '<div class="li" id="liFx"><div class="lt"><b>音效引擎</b><small>' + (window.FX && FX.on() ? '已开启 · ' + esc(FX.name()) : '耳机 EQ / 声场 / 低音增强') + '</small></div><span class="st ' + (window.FX && FX.on() ? 'on' : '') + '">' + (window.FX && FX.on() ? '调整' : '开启') + '</span></div>' +
      '<div class="li" id="liApk"><div class="lt"><b>Android 版</b><small>' + (window.LiutiNative ? '已安装 · ' + (function(){try{return 'V'+LiutiNative.version()}catch(e){return 'V7'}})() + ' · 桌面歌词 / 小组件 / 后台播' : '下载 APK：桌面双行歌词、桌面小组件、后台播放') + '</small></div><span class="st ' + (window.LiutiNative ? 'on' : '') + '">' + (window.LiutiNative ? '原生' : '下载') + '</span></div>' +
      '<div class="li" id="liSet"><div class="lt"><b>服务与接口</b><small>后端地址 / 网易云 API / QQ 元数据</small></div><span class="st">设置</span></div>' +
      '<div class="li"><div class="lt"><b>页面版本</b><small>' + esc(buildVer()) + ' · 长按可复制链接强制刷新</small></div><span class="st">' + (App.online() ? '在线' : '离线') + '</span></div>' +
      '</div>');

    box.innerHTML = head + rows.join('');

    box.onclick = function (e) {
      var t = e.target;
      if (t.closest('#doAuth')) return openAuth('reg');
      if (t.closest('#doLogout')) {
        App.logout().then(function () { toast('已退出'); paintHeader(); renderMe(); renderComm(); });
        return;
      }
      if (t.closest('#liAuth')) return openAuth('login');
      var lg = t.closest('[data-login]');
      if (lg) return openLogin(lg.dataset.login);
      if (t.closest('#liSrv') || t.closest('#liSet')) return openSettings();
      if (t.closest('#liTheme')) { App.toggleTheme(); return renderMe(); }
      if (t.closest('#liFx')) { if (window.FX) FX.open(); return; }
      if (t.closest('#liApk')) {
        if (window.LiutiNative) return toast('已经是原生版了');
        location.href = 'download/liutiyun-v7.apk';
        return;
      }
      var row = t.closest('.row');
      if (row && fav.length) {
        App.playList(fav, Number(row.dataset.i));
      }
    };
  }

  function paintHeader() {
    var me = App.user();
    var av = $('#avatar');
    av.textContent = me ? (me.nickname || 'U').slice(0, 1) : '我';
    $('#btnLogin').textContent = me ? me.nickname.slice(0, 4) : '登录';
  }

  /* ================= 邮箱账号弹层 ================= */
  var authMode = 'reg';
  var loginMode = 'pass';
  var codeLeft = 0;
  var codeTimer = 0;

  function authEmail() { return ($('#auEmail').value || '').trim().toLowerCase(); }
  function setAuthNote(msg, type) {
    $('#authNote').innerHTML = msg ? '<span class="' + (type === 'ok' ? 'ok' : 'err') + '">' + esc(msg) + '</span>' : '';
  }
  function stopCodeTimer() {
    if (codeTimer) clearInterval(codeTimer);
    codeTimer = 0; codeLeft = 0;
    var btn = $('#auSendCode');
    if (btn) { btn.disabled = false; btn.textContent = '发送验证码'; }
  }
  function startCodeCountdown(sec) {
    codeLeft = Math.max(1, Number(sec) || 60);
    var btn = $('#auSendCode');
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = codeLeft + 's 后重发';
    codeTimer = setInterval(function () {
      codeLeft -= 1;
      if (codeLeft <= 0) { stopCodeTimer(); return; }
      btn.textContent = codeLeft + 's 后重发';
    }, 1000);
  }
  function paintPasswordStrength() {
    var box = $('#pwStrength');
    if (!box) return;
    if (authMode !== 'reg' || !$('#auPass').value) { box.hidden = true; return; }
    var r = App.passwordStrength($('#auPass').value, authEmail());
    box.hidden = false;
    box.dataset.level = String(r.score);
    box.querySelector('span').textContent = r.label;
  }
  function setLoginMode(m) {
    loginMode = m === 'code' ? 'code' : 'pass';
    $$('#authLoginTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.lmode === loginMode); });
    setAuthMode(authMode);
  }
  function openAuth(mode) {
    if (App.user()) { toast('已经登录：' + App.user().nickname); go('me'); return; }
    authMode = mode === 'login' ? 'login' : 'reg';
    loginMode = 'pass';
    $('#authSheet').classList.add('on');
    setAuthMode(authMode);
  }
  function setAuthMode(m) {
    authMode = m;
    stopCodeTimer();
    $$('#authSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === m); });
    $('#authLoginTabs').hidden = m !== 'login';
    $$('#authLoginTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.lmode === loginMode); });

    var reg = m === 'reg';
    var codeLogin = !reg && loginMode === 'code';
    $('#fNick').hidden = !reg;
    $('#fCode').hidden = !(reg || codeLogin);
    $('#fPass').hidden = codeLogin;
    $('#fPass2').hidden = !reg;
    $('#pwStrength').hidden = !reg;
    $('#auPass').setAttribute('autocomplete', reg ? 'new-password' : 'current-password');

    $('#authTitle').textContent = reg ? '注册流体账号' : '登录';
    $('#authSub').textContent = reg ? '邮箱验证后设置密码，先注册再登录' : (codeLogin ? '用邮箱验证码登录' : '使用邮箱和密码登录');
    $('#authGo').textContent = reg ? '注册并登录' : (codeLogin ? '验证码登录' : '登录');
    setAuthNote(App.online() ? '' : '当前未连接账号服务器，请先在「我的 → 服务与接口」检查后端地址。');
  }

  function sendAuthCode() {
    var email = authEmail();
    var btn = $('#auSendCode');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAuthNote('请先填写正确的邮箱'); return; }
    btn.disabled = true;
    btn.textContent = '发送中…';
    var purpose = authMode === 'reg' ? 'register' : 'login';
    App.emailCode(email, purpose).then(function (j) {
      startCodeCountdown(j.cooldown || 60);
      if (j.devCode) setAuthNote('测试模式验证码：' + j.devCode, 'ok');
      else toast('验证码已发送到邮箱');
    }).catch(function (e) {
      stopCodeTimer();
      setAuthNote(e.message || '验证码发送失败');
    });
  }

  function submitAuth() {
    var email = authEmail();
    var pass = $('#auPass').value;
    var code = ($('#auCode').value || '').trim();
    var nick = $('#auNick').value.trim();
    var btn = $('#authGo');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAuthNote('请填写正确的邮箱'); return; }

    var job;
    if (authMode === 'reg') {
      var pass2 = $('#auPass2').value;
      var strength = App.passwordStrength(pass, email);
      if (!code) { setAuthNote('请填写邮箱验证码'); return; }
      if (strength.score < 2) { setAuthNote('密码强度太低，请使用 8 位以上字母加数字的组合'); return; }
      if (pass !== pass2) { setAuthNote('两次输入的密码不一致'); return; }
      btn.disabled = true;
      job = App.registerEmail({ email: email, code: code, password: pass, nickname: nick });
    } else if (loginMode === 'code') {
      if (!code) { setAuthNote('请填写验证码'); return; }
      btn.disabled = true;
      job = App.loginEmailCode(email, code);
    } else {
      if (!pass) { setAuthNote('请填写密码'); return; }
      btn.disabled = true;
      job = App.loginEmail(email, pass);
    }

    job.then(function (user) {
      btn.disabled = false;
      stopCodeTimer();
      $('#authSheet').classList.remove('on');
      $('#auPass').value = '';
      $('#auPass2').value = '';
      $('#auCode').value = '';
      toast((authMode === 'reg' ? '欢迎，' : '欢迎回来，') + user.nickname);
      paintHeader(); renderMe(); renderComm();
    }).catch(function (e) {
      btn.disabled = false;
      var msg = e.message || '出错了';
      if (authMode === 'login' && loginMode === 'pass' && /没有这个邮箱|先注册/.test(msg)) msg += '，先点上面「注册」';
      setAuthNote(msg);
    });
  }

  /* ================= 音乐账号弹层 ================= */
  var qrTimer = null;
  function openLogin(prov) {
    $('#loginSheet').classList.add('on');
    prov = prov || 'qq';   /* 默认直接进 QQ 音乐扫码 */
    $$('#loginSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.p === prov); });
    startLogin(prov);
  }
  function stopQR() { clearInterval(qrTimer); qrTimer = null; }

  function acctCard(o) {
    return '<div class="acct"><div class="aca">' +
      (o.avatar ? '<img src="' + esc(o.avatar) + '" alt="">' : esc((o.nick || 'M').slice(0, 1))) +
      '</div><div class="aci"><b>' + esc(o.nick || '已登录') + '</b><small>' + esc(o.sub || '') + '</small></div>' +
      '<span class="acok">已登录</span></div>' + (o.btns || '');
  }

  function renderQQAccount() {
    var body = $('#loginBody'), note = $('#loginNote');
    var u = App.qqAccount() || {};
    var uin = String(App.qqUin() || u.uin || '').replace(/^0+/, '') || '';
    var nick = u.nick || 'QQ 音乐用户';
    var ck = String(App.S.qqCk || '');
    var hasTicket = ck.indexOf('qm_keyst=') >= 0 || ck.indexOf('qqmusic_key=') >= 0;
    body.innerHTML = acctCard({
      avatar: u.avatar, nick: nick,
      sub: hasTicket ? 'QQ 音乐' : 'QQ 音乐 · 播放权限待确认',
      btns: '<div class="acbtns"><button class="btn-primary" id="qqGoPl">我的 QQ 歌单</button>' +
        '<button class="btn-ghost" id="qqOut">退出登录</button></div>' +
        '<button class="btn-ghost" id="qqDbg" style="width:100%;margin-top:8px">诊断登录态</button>' +
        (u.nick ? '' : '<button class="btn-ghost" id="qqRef" style="width:100%;margin-top:8px">刷新头像昵称</button>')
    });
    note.innerHTML = '登录态只保存在这台设备；退出后 VIP 曲目回到 60 秒试听。';
    var out = $('#qqOut');
    if (out) out.onclick = function () {
      App.qqLogout().then(function () {
        toast('已退出 QQ 音乐');
        renderMe(); paintHeader();
        startLogin('qq');
      });
    };
    var gp = $('#qqGoPl');
    if (gp) gp.onclick = function () { $('#loginSheet').classList.remove('on'); go('pl'); };
    var dg = $('#qqDbg');
    if (dg) dg.onclick = function () {
      dg.textContent = '诊断中…';
      App.qqDebug().then(function (d) {
        dg.textContent = '诊断登录态';
        var p = d.profile || {};
        note.innerHTML = '<div class="diagbox">uin ' + esc(String(d.uin)) + ' · cookie ' + d.cookieLen + 'B · logged ' + d.logged +
          '<br>keys: ' + esc((d.keys || []).join(',')) +
          '<br>昵称: ' + esc(p.nick || '(空)') + ' / diag ' + esc(p.diag || '-') +
          '<br>歌单 upcode ' + d.playlists_upcode + ' · 数量 ' + d.playlists_n +
          '<br>取流 trial ' + d.vkey_trial + ' · logged ' + d.vkey_logged + '</div>';
      }).catch(function (e) { dg.textContent = '诊断登录态'; toast(e.message || '诊断失败'); });
    };
    var rf = $('#qqRef');
    if (rf) rf.onclick = function () {
      rf.textContent = '读取中…';
      App.qqProfile().then(function (p3) {
        if (p3 && p3.nick) { toast('已更新：' + p3.nick); renderQQAccount(); renderMe(); }
        else { rf.textContent = '还是没拿到昵称'; toast('这个登录态读不到昵称'); }
      });
    };
    if (!u.nick || !u.avatar) {
      App.qqProfile().then(function (p2) { if (p2 && (p2.nick || p2.avatar) && $('#loginBody').innerHTML.indexOf('acct') > -1) renderQQAccount(); });
    }
  }

  function renderNcmAccount() {
    var body = $('#loginBody'), note = $('#loginNote');
    var acc = App.account();
    body.innerHTML = acctCard({
      avatar: acc && acc.avatar, nick: acc && acc.nickname ? acc.nickname : '网易云用户',
      sub: acc && acc.uid ? 'UID ' + acc.uid : '已绑定 Cookie',
      btns: '<div class="acbtns"><button class="btn-primary" id="ncmGoPl">我的网易云歌单</button>' +
        '<button class="btn-ghost" id="ncmOut">退出登录</button></div>'
    });
    note.innerHTML = 'Cookie 只保存在这台设备；退出后会员曲目需要重新扫码。';
    var out = $('#ncmOut');
    if (out) out.onclick = function () {
      App.ncmLogout().then(function () {
        toast('已退出网易云');
        renderMe(); paintHeader();
        startLogin('netease');
      });
    };
    var gp = $('#ncmGoPl');
    if (gp) gp.onclick = function () { $('#loginSheet').classList.remove('on'); go('pl'); };
    if (!acc || !acc.nickname) {
      App.ncmProfile().then(function (p2) { if (p2 && $('#loginBody') && $('#loginBody').innerHTML.indexOf('acct') > -1) renderNcmAccount(); });
    }
  }

  function startLogin(prov) {
    stopQR();
    var body = $('#loginBody'), note = $('#loginNote');
    note.innerHTML = '';
    if (prov === 'qq' && S.qqCk) return renderQQAccount();
    if (prov === 'netease' && S.ncmCk) return renderNcmAccount();
    if (prov === 'netease') {
      body.innerHTML = '<div class="qrbox"><div class="sk" style="width:180px;height:180px;border-radius:14px"></div><div class="tiny">生成二维码…</div></div>';
      App.ncmQR().then(function (q) {
        body.innerHTML = '<div class="qrbox"><img class="qr" src="' + q.img + '" alt="网易云二维码">' +
          '<div class="tiny" id="qrState">打开网易云音乐 App → 扫一扫</div></div>';
        qrTimer = setInterval(function () {
          App.ncmQRCheck(q.key).then(function (r) {
            var st = $('#qrState'); if (!st) return;
            if (r.code === 800) { st.textContent = '二维码过期了，点上面标签重新生成'; stopQR(); }
            if (r.code === 801) st.textContent = '等待扫码…';
            if (r.code === 802) st.textContent = '已扫码，请在手机上确认';
            if (r.code === 803) {
              stopQR();
              App.saveNcmCookie(r.cookie);
              st.textContent = '登录成功 ✓';
              toast('网易云已登录');
              App.ncmProfile().then(function () { renderMe(); paintHeader(); renderNcmAccount(); });
            }
          }).catch(function () {});
        }, 2500);
      }).catch(function (e) {
        body.innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
      });
      note.innerHTML = '二维码由你的网易云 API 生成；登录后 Cookie 只存在本机 localStorage。';
      return;
    }

    body.innerHTML = '<div class="empty">正在向后端要 QQ 二维码…</div>';
    if (!App.online()) {
      body.innerHTML = App.cfg('relay')
        ? '<div class="empty">填的后端连不上：<br><b style="word-break:break-all">' + esc(App.cfg('relay')) + '</b><br>它不是流体云后端（/api/ping 也不通），二维码只能由后端生成。<br>后端地址长这样：<b>http://电脑IP:8088</b></div>'
        : '<div class="empty">QQ 扫码需要后端。<br>到「我的 → 服务与接口」填后端地址（例如 http://192.168.1.20:8088），后端跑起来后这里就有二维码。</div>';
      note.innerHTML = '后端已内置 QQ 二维码接口：<b>node relay/server.js</b> → /api/qq/qr';
      return;
    }
    App.qqQR().then(function (q) {
      body.innerHTML = '<div class="qrbox"><img class="qr" src="' + q.img + '" alt="QQ 二维码">' +
        '<div class="tiny" id="qrState">' + esc(q.tip || '用另一台手机的 QQ 扫一扫') + '</div>' +
        '<div class="tiny dim">别用同一台手机扫自己屏幕上的码</div>' +
        '<button class="btn-ghost" id="qrAgain" style="margin-top:10px;padding:8px 16px;font-size:12px">换一张二维码</button></div>';
      var againBtn = body.querySelector('#qrAgain');
      if (againBtn) againBtn.onclick = function () { startLogin('qq'); };
      qrTimer = setInterval(function () {
        App.qqQRCheck(q.sid).then(function (r) {
          var st = $('#qrState'); if (!st) return;
          if (r.state === 'scanned') { st.textContent = '已扫码，请在手机上点「确认登录」'; return; }
          if (r.state === 'expired') { st.textContent = '二维码过期了，点下面「换一张二维码」'; stopQR(); return; }
          if (r.state === 'wait') { st.textContent = '等待扫码…'; return; }
          if (r.state === 'ok') {
            stopQR();
            App.saveQQCookie(r.cookie || '');
            var noKey = (r.cookie || '').indexOf('qm_keyst=') < 0 && (r.cookie || '').indexOf('qqmusic_key=') < 0;
            st.textContent = noKey ? '已登录，播放权限还没生效，点「换一张二维码」再来一次' : '已登录';
            $('#pTrial').classList.remove('on');
            toast('QQ 音乐已登录');
            renderMe(); paintHeader();
            App.qqProfile().then(function () {
              renderQQAccount();
              var cur = App.current();
              var i = (typeof pendingQQPlay === 'number' && pendingQQPlay >= 0) ? pendingQQPlay : App.S.qi;
              pendingQQPlay = -1;
              if (cur && cur.src === 'qq') App.playAt(i);
            });
          }
        }).catch(function () {});
      }, 2200);
    }).catch(function (e) {
      var msg = String(e.message || e);
      var is404 = /404/.test(msg);
      body.innerHTML = '<div class="empty">' + (is404 ? '这个后端还不会生成 QQ 二维码（接口 404）' : esc(msg)) + '</div>' +
        (is404
          ? '<div class="tiny dim" style="margin-top:10px;line-height:1.75">两种可能：这个地址<b>根本不是流体云后端</b>（比如填成了网易云 API），或者后端是<b>旧版</b>没有 <b>/api/qq/qr</b>。<br>先点下面按钮，它会告诉你属于哪一种。</div>' +
            '<button class="btn-ghost" id="qqVerBtn" style="margin-top:10px;padding:9px 18px;font-size:12.5px">检测后端版本</button>'
          : '<button class="btn-ghost" id="qqVerBtn" style="margin-top:10px;padding:9px 18px;font-size:12.5px">重新试一次</button>');
      var vb = body.querySelector('#qqVerBtn');
      if (vb) vb.onclick = function () {
        if (!is404) { startLogin('qq'); return; }
        vb.textContent = '检测中…';
        App.probeRelay().then(function (r) {
          if (r.kind === 'none') { vb.textContent = '还没填后端地址（我的 → 服务与接口）'; return; }
          if (r.kind === 'not-relay') { vb.textContent = '这个地址不是流体云后端：/api/ping 也不通，像网易云 API 的地址'; return; }
          vb.textContent = r.ver
            ? ('后端 v' + r.ver + ' · 接口齐了，点「QQ 音乐」标签重试')
            : '后端能通，但没有 /api/ver：还是旧版 relay';
        }, function () { vb.textContent = '检测失败，重试一次'; });
      };
    });
    note.innerHTML = '二维码由你的后端实时向 <b>ssl.ptlogin2.qq.com</b> 申请（appid 716027609），扫码后后端用 qm_keyst 换播放地址。';
  }

  /* ================= 设置 ================= */
  function openSettings() {
    $('#stRelay').value = App.relay();
    $('#stNcm').value = App.cfg('netease');
    $('#stQQ').value = App.cfg('qqMeta');
    $('#settings').classList.add('on');
  }

  /* ================= 绑定 ================= */
  function bind() {
    $$('.tabbar button').forEach(function (b) {
      b.onclick = function () { go(b.dataset.v); };
    });
    $('#btnTheme').onclick = function () {
      var t = App.toggleTheme();
      toast(t === 'dark' ? '深色' : '浅色');
    };
    $('#heroTip').onclick = function () { openSettings(); };
    $('#btnLogin').onclick = function () {
      if (App.user()) go('me'); else openAuth('login');
    };
    $('#avatar').onclick = function () {
      if (App.user()) go('me'); else openAuth('reg');
    };

    /* 搜索 */
    $('#btnSearch').onclick = function () { doSearch($('#kw').value.trim()); };
    $('#kw').addEventListener('keydown', function (e) { if (e.key === 'Enter') doSearch(this.value.trim()); });
    $('#kwClear').onclick = function () { $('#kw').value = ''; this.style.display = 'none'; };
    $('#kw').addEventListener('input', function () { $('#kwClear').style.display = this.value ? '' : 'none'; });
    var hb = $('#searchHist');
    if (hb) hb.onclick = function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      if (c.dataset.hist === 'clear') { try { localStorage.removeItem(HK); } catch (er) {} paintHist(); return; }
      $('#kw').value = c.dataset.k;
      doSearch(c.dataset.k);
    };
    $('#srcTabs').onclick = function (e) {
      var b = e.target.closest('[data-src]'); if (!b) return;
      S.search.src = b.dataset.src; paintSearch();
    };

    /* 首页最近播放 */
    $('#recentBox').onclick = function (e) {
      var row = e.target.closest('.row'); if (!row) return;
      App.playList(S.recent, Number(row.dataset.i));
    };
    $('#clearRecent').onclick = function () {
      S.recent = []; localStorage.setItem(LS.recent, '[]'); paintRecent();
    };

    /* 歌单详情 */
    $('#dtBack').onclick = dtBack;
    $('#dtExtra').onclick = function (e) {
      var el = e.target.closest('.alb');
      if (el) openAlbum(el.dataset.b, el.dataset.bi, el.dataset.ba, 'push');
    };
    $('#dtPlayAll').onclick = function () {
      if (!currentPl || !currentPl.songs.length) return toast('还没加载到歌');
      App.playList(currentPl.songs, 0);
    };
    $('#dtShuffle').onclick = function () {
      if (!currentPl || !currentPl.songs.length) return toast('还没加载到歌');
      App.playList(currentPl.songs.slice().sort(function () { return Math.random() - 0.5; }), 0);
    };
    $('#dtList').onclick = function (e) {
      var row = e.target.closest('.row');
      if (row && currentPl) { App.playList(currentPl.songs, Number(row.dataset.i)); }
    };
    $('#dtList').onscroll = function () {
      if (this.scrollTop + this.clientHeight > this.scrollHeight - 400) loadPlPage();
    };

    /* 社区 */
    $('#btnPost').onclick = openComposer;
    $('#btnCommAuth').onclick = function () { openAuth('reg'); };
    $('#commFilter').onclick = function (e) {
      var b = e.target.closest('[data-f]'); if (!b) return;
      commFilter = b.dataset.f;
      $$('#commFilter button').forEach(function (x) { x.classList.toggle('on', x === b); });
      renderComm(); return;
      paintComm();
    };
    $('#commBody').onclick = function (e) {
      var like = e.target.closest('[data-like]');
      if (like) {
        if (!App.user()) { openAuth('reg'); return; }
        var id = like.dataset.like;
        App.commLike(id).then(function () {
          var p = commCache.filter(function (x) { return x.id === id; })[0];
          if (p) { p.likes = Math.max(0, (p.likes || 0) + (p.liked ? -1 : 1)); p.liked = !p.liked; }
          paintComm();
        }).catch(function (err) { toast(err.message); });
        return;
      }
      var del = e.target.closest('[data-del]');
      if (del) {
        if (!confirm('删除这条动态？')) return;
        App.commDel(del.dataset.del).then(function () {
          commCache = commCache.filter(function (x) { return x.id !== del.dataset.del; });
          paintComm(); toast('已删除');
        }).catch(function (err) { toast(err.message); });
        return;
      }
      var play = e.target.closest('[data-play]');
      if (play) {
        var p = commCache.filter(function (x) { return x.id === play.dataset.play; })[0];
        if (p && p.song && p.song.id) { App.playList([p.song], 0); }
      }
    };

    /* 发布 */
    $('#cpSend').onclick = function () {
      var txt = $('#cpText').value.trim();
      if (!txt) return toast('写点什么再发');
      var btn = this;
      btn.disabled = true;
      var kd = $('#cpKind') ? $('#cpKind').value : 'daily';
      var an = $('#cpAnon') && $('#cpAnon').checked;
      App.commPost(txt, (kd === 'music' ? App.current() : null), { kind: kd, anon: an }).then(function () {
        btn.disabled = false;
        $('#composer').classList.remove('on');
        toast('已发布');
        renderComm();
      }).catch(function (err) { btn.disabled = false; toast(err.message); });
    };

    /* 账号弹层 */
    $('#authSeg').onclick = function (e) {
      var b = e.target.closest('[data-mode]'); if (!b) return;
      setAuthMode(b.dataset.mode);
    };
    $('#authLoginTabs').onclick = function (e) {
      var b = e.target.closest('[data-lmode]'); if (!b) return;
      setLoginMode(b.dataset.lmode);
    };
    $('#auSendCode').onclick = sendAuthCode;
    $('#auPass').addEventListener('input', paintPasswordStrength);
    $('#authGo').onclick = submitAuth;
    $('#chatSend').onclick = function () {
      var v = $('#chatInput').value.trim();
      if (!v || !chatPeer) return;
      $('#chatInput').value = '';
      App.sendMessage(chatPeer, v).then(pullChat).catch(function (e) { toast(e.message); });
    };
    $('#chatSheet').addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) { clearInterval(chatTimer); chatPeer = null; }
    });
    ['auEmail', 'auCode', 'auPass', 'auPass2'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('keydown', function (e) { if (e.key === 'Enter') submitAuth(); });
    });

    $('#loginSeg').onclick = function (e) {
      var b = e.target.closest('[data-p]'); if (!b) return;
      startLogin(b.dataset.p);
      $$('#loginSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
    };

    /* 弹层关闭 */
    $$('.sheet').forEach(function (s) {
      s.addEventListener('click', function (e) {
        if (e.target.closest('[data-close]')) {
          s.classList.remove('on');
          if (s.id === 'loginSheet') stopQR();
        }
      });
    });

    /* 设置 */
    $('#stSave').onclick = function () {
      var r = App.cfg('relay', $('#stRelay').value);
      App.cfg('netease', $('#stNcm').value);
      App.cfg('qqMeta', $('#stQQ').value);
      $('#settings').classList.remove('on');
      toast(r ? '已保存后端地址' : '已保存（未填后端）');
      paintHeader(); renderMe();
      if (App.online()) App.refreshMe().then(function () { paintHeader(); renderMe(); });
    };
    $('#stTest').onclick = function () {
      var r = ($('#stRelay').value || '').trim().replace(/\/+$/, '');
      if (!r) return toast('先填后端地址');
      var b = this; b.disabled = true;
      App.http(r + '/api/ping', null, 8000).then(function (j) {
        b.disabled = false;
        toast('连上了：' + (j.name || 'backend') + ' ' + (j.version || '') + ' · ' + (j.users || 0) + ' 用户 / ' + (j.posts || 0) + ' 帖');
      }).catch(function (e) {
        b.disabled = false;
        toast('连不上：' + e.message);
      });
    };

    /* 播放器 */
    $('#mini').onclick = function (e) { if (e.target.closest('button')) return; if (App.current()) openPlayer(); };
    initMiniDrag();
    initLyricDrag();
    initPanelSwipe();
    initBadgeTip();
    $('#miniPlay').onclick = function (e) { e.stopPropagation(); App.toggle(); };
    $('#miniNext').onclick = function (e) { e.stopPropagation(); App.next(false); };
    $('#pClose').onclick = closePlayer;
    $('#btnPlay').onclick = function () { App.toggle(); };
    $('#btnPrev').onclick = function () { App.prev(); };
    $('#btnNext').onclick = function () { App.next(false); };
    $('#btnLoop').onclick = function () {
      var order = ['seq', 'one', 'rand'], i = order.indexOf(S.loop);
      App.setLoop(order[(i + 1) % 3]);
    };

    /* 歌词设置面板 */
    var lyrPop = $('#lyrSetPop'), gear = $('#btnLyrSet');
    function syncLyrSetUI() {
      var fv = $('#lsFontVal'), ov = $('#lsOffVal');
      if (fv) fv.textContent = lyrSet.fontSize;
      if (ov) ov.textContent = (lyrSet.offset > 0 ? '+' : '') + lyrSet.offset + 'ms';
      var tr = $('#lsTrans'), rm = $('#lsRoma');
      if (tr) tr.classList.toggle('on', lyrSet.trans);
      if (rm) rm.classList.toggle('on', lyrSet.roma);
    }
    function refreshLyr() { if (page === 1) paintLyric(App.audio.currentTime || 0); }
    if (gear && lyrPop) {
      gear.onclick = function (e) { e.stopPropagation(); lyrPop.hidden = !lyrPop.hidden; syncLyrSetUI(); };
      lyrPop.addEventListener('click', function (e) { e.stopPropagation(); });
      $('#lsFontMinus').onclick = function () { lyrSet.fontSize = Math.max(13, lyrSet.fontSize - 1); saveLyrSet(); applyLyrFont(); syncLyrSetUI(); };
      $('#lsFontPlus').onclick = function () { lyrSet.fontSize = Math.min(30, lyrSet.fontSize + 1); saveLyrSet(); applyLyrFont(); syncLyrSetUI(); };
      $('#lsOffMinus').onclick = function () { lyrSet.offset = Math.max(-500, lyrSet.offset - 100); saveLyrSet(); syncLyrSetUI(); refreshLyr(); };
      $('#lsOffPlus').onclick = function () { lyrSet.offset = Math.min(500, lyrSet.offset + 100); saveLyrSet(); syncLyrSetUI(); refreshLyr(); };
      var swTr = $('#lsTrans'), swRm = $('#lsRoma');
      if (swTr) swTr.onclick = function () { lyrSet.trans = !lyrSet.trans; saveLyrSet(); syncLyrSetUI(); lyrKey = ''; refreshLyr(); };
      if (swRm) swRm.onclick = function () { lyrSet.roma = !lyrSet.roma; saveLyrSet(); syncLyrSetUI(); lyrKey = ''; refreshLyr(); };
    }

    /* 进度条 */
    var seeking = false;
    function seekAt(e) {
      var box = $('#seek').getBoundingClientRect();
      var x = (e.touches ? e.touches[0].clientX : e.clientX) - box.left;
      var p = Math.max(0, Math.min(1, x / box.width));
      var d = App.audio.duration || 0;
      if (d) App.setSeek(p * d);
    }
    $('#seek').addEventListener('pointerdown', function (e) { seeking = true; seekAt(e); });
    window.addEventListener('pointermove', function (e) { if (seeking) seekAt(e); });
    window.addEventListener('pointerup', function () { seeking = false; });

    var voling = false;
    function volAt(e) {
      var box = $('#volTrack').getBoundingClientRect();
      var x = (e.touches ? e.touches[0].clientX : e.clientX) - box.left;
      App.setVol(Math.max(0, Math.min(1, x / box.width)));
    }
    var volBtn = $('#volBtn'), volBox = $('.vol');
    if (volBtn && volBox) {
      volBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        volBox.classList.toggle('open');
      });
    }
    $('#volTrack').addEventListener('pointerdown', function (e) { e.stopPropagation(); voling = true; volAt(e); });
    window.addEventListener('pointermove', function (e) { if (voling) volAt(e); });
    window.addEventListener('pointerup', function () { voling = false; });

    /* 歌词点击跳转 */
    $('#lyrBox').onclick = function (e) {
      var sp = e.target.closest('[data-t]'); if (!sp) return;
      App.setSeek(Number(sp.dataset.t));
    };
    $$('#pDots i').forEach(function (d, i) { d.onclick = function () { setPage(i); }; });

    /* 歌词 / 评论 切换器 */
    $$('#pSeg .seg-btn').forEach(function (b) {
      b.onclick = function () { switchPanel(b.dataset.panel); };
    });

    /* 左右滑动两页：唱片 → 内容 */
    var sx = 0, sy = 0, swiping = false;
    var pages = $('#pPages');
    pages.addEventListener('touchstart', function (e) {
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; swiping = true;
    }, { passive: true });
    pages.addEventListener('touchend', function (e) {
      if (!swiping) return;
      swiping = false;
      var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0 && page < 1) setPage(page + 1);
        if (dx > 0 && page > 0) setPage(page - 1);
      }
    });
    pages.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) > 40) {
        if (e.deltaX > 0 && page < 1) setPage(page + 1);
        if (e.deltaX < 0 && page > 0) setPage(page - 1);
      }
    }, { passive: true });

    /* 数据事件 */
    App.on('song', function (s) {
      paintSong(s);
      $('#mini').classList.add('on');
      $('#miniTitle').textContent = s.name;
      $('#miniArtist').textContent = s.artist;
      $('#miniCover').innerHTML = s.cover ? '<img src="' + esc(s.cover) + '" alt="">' : '♪';
    });
    App.on('time', function (d) { paintTime(d.t, d.d); });
    App.on('playing', function (on) {
      paintPlayIcon(on);
      $('#player').classList.toggle('playing', on);
    });
    App.on('loop', paintLoop);
    App.on('vol', paintVol);
    App.on('lyric', function () { lyrKey = ''; lyrItems = []; lastLyrIdx = -2; if (page === 1) paintLyric(App.audio.currentTime || 0); });
    App.on('loading', function (on) {
      var pl = $('#player');
      if (pl) pl.classList.toggle('loading', !!on);
      var mm = $('#mini');
      if (mm) mm.classList.toggle('loading', !!on);
      if (on) { var pn0 = $('#pNote'); if (pn0) pn0.classList.remove('on'); }
      if (!on) { var pe = $('#pErr'); if (pe) pe.classList.remove('on'); }
    });
    App.on('comments', paintComments);
    var peEl = $('#pErr');
    if (peEl) peEl.onclick = function () { peEl.classList.remove('on'); App.playAt(App.S.qi); };
    var pNoteTimer = 0;
    var pnNext = $('#pNoteNext');
    if (pnNext) pnNext.onclick = function () { $('#pNote').classList.remove('on'); App.next(false); };
    App.on('meta', function () { paintBadges(''); });
    App.on('error', function (m) {
      var t = String((m && m.message) || m || '');
      if (m && m.netFail) {
        /* 断流重试耗尽：只留底部一行轻提示，不弹红框；内核会自动切下一首 */
        var pnN = $('#pNote'), pnTx = $('#pNoteTxt');
        if (pnTx) pnTx.textContent = m.fatal ? '网络不稳定，点播放器重试' : '连接不稳定，已切下一首';
        if (pnN) { pnN.classList.add('on'); clearTimeout(pNoteTimer); pNoteTimer = setTimeout(function () { pnN.classList.remove('on'); }, 5000); }
        paintBadges(m.fatal ? '播放失败' : '');
        if (m.fatal) {
          var peF = $('#pErr');
          if (peF && App.current()) peF.classList.add('on');
        }
        return;
      }
      if (m && m.needQQ) {
        /* QQ 没登录：直接把扫码卡片弹出来，扫完自动续播 */
        pendingQQPlay = App.S.qi;
        $('#loginSheet').classList.add('on');
        startLogin('qq');
        paintBadges('扫完码自动播放');
        return;
      }
      var isVip = /会员|权限|版权/.test(t);
      if (isVip) {
        /* 会员曲：QQ 给不了片段就只留一行轻提示，不遮画面、不叫报错 */
        var pnV = $('#pNote'), pnT = $('#pNoteTxt');
        if (pnT) pnT.textContent = '会员专享 · 这首放不了';
        if (pnV) { pnV.classList.add('on'); clearTimeout(pNoteTimer); pNoteTimer = setTimeout(function () { pnV.classList.remove('on'); }, 6000); }
        paintBadges('会员专享');
        return;
      }
      toast(t);
      paintBadges(/后端|relay|服务地址/i.test(t) ? '需要连后端才能播' : (t.length > 16 ? t.slice(0, 16) + '…' : t));
      var pe = $('#pErr');
      if (pe && App.current()) {
        var pt = $('#pErrTitle'), pn = $('#pErrNote');
        if (pt) pt.textContent = '播放失败';
        if (pn) pn.textContent = (t.length > 26 ? t.slice(0, 26) + '…' : t) + ' · 点这里重试';
        pe.classList.add('on');
      }
    });
    App.on('recent', paintRecent);
    $('#pTrialBtn').onclick = function () {
      $('#pTrial').classList.remove('on');
      /* 已登录 = 会员过期/无权限，引导开通会员；未登录先扫码 */
      if (S.qqCk) window.open('https://y.qq.com/vip', '_blank');
      else openLogin('qq');
    };
    $('#pTrialClose').onclick = function () {
      $('#pTrial').classList.remove('on');
      App.next(false);
    };
    App.on('trialend', function () {
      var tip = $('#pTrialNote'), btn = $('#pTrialBtn');
      if (tip) {
        tip.textContent = S.qqCk
          ? '这个账号没有该曲目的完整权限（会员专享），开通 QQ 音乐会员后可听完整版'
          : '未登录只能试听 60 秒；登录后有权限的曲目可完整播放';
      }
      if (btn) btn.textContent = S.qqCk ? '开通会员听完整版' : '用 QQ 扫码登录';
      $('#pTrial').classList.add('on');
      paintBadges('');
      toast('VIP 曲目 60 秒试听结束');
    });
    App.on('auth', function () { paintHeader(); if (S.view === 'me') renderMe(); });
  }

  /* ================= 启动 ================= */

  /* 小播放器可拖拽，位置记住 */
  function miniPosKey() { return (LS && LS.miniPos) || 'fc3.miniPos'; }
  function miniLoad() {
    try { var p = JSON.parse(localStorage.getItem(miniPosKey()) || 'null'); return p && typeof p.x === 'number' ? p : null; } catch (e) { return null; }
  }
  function miniSave(p) { try { localStorage.setItem(miniPosKey(), JSON.stringify(p)); } catch (e) {} }
  function miniApply(el, p) {
    if (!p) return;
    el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
    el.style.right = 'auto'; el.style.bottom = 'auto';
  }
  function initMiniDrag() {
    var el = $('#mini');
    if (!el || el.dataset.drag) return;
    el.dataset.drag = '1';
    miniApply(el, miniLoad());
    var st = null, moved = false;
    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      var r = el.getBoundingClientRect();
      st = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, w: r.width, h: r.height };
      moved = false;
      try { el.setPointerCapture(e.pointerId); } catch (er) {}
    });
    el.addEventListener('pointermove', function (e) {
      if (!st) return;
      var dx = e.clientX - st.sx, dy = e.clientY - st.sy;
      if (!moved && Math.sqrt(dx * dx + dy * dy) < 7) return;
      moved = true;
      el.classList.add('dragging', 'grabbed');
      var maxX = window.innerWidth - st.w - 8, maxY = window.innerHeight - st.h - 76;
      var x = Math.max(8, Math.min(st.ox + dx, Math.max(8, maxX)));
      var y = Math.max(8, Math.min(st.oy + dy, Math.max(8, maxY)));
      el.style.left = x + 'px'; el.style.top = y + 'px';
      el.style.right = 'auto'; el.style.bottom = 'auto';
    });
    function end(e) {
      if (!st) return;
      st = null;
      el.classList.remove('dragging', 'grabbed');
      if (moved) {
        var r = el.getBoundingClientRect();
        var snapX = Math.round(r.left);
        var mid = window.innerWidth / 2;
        if (snapX < 24) snapX = 10;
        else if (snapX + r.width > window.innerWidth - 24) snapX = Math.round(window.innerWidth - r.width - 10);
        if (Math.abs(snapX - r.left) > 0.5) {
          el.style.transition = 'left .22s cubic-bezier(.2,.8,.2,1)';
          el.style.left = snapX + 'px';
          setTimeout(function () { el.style.transition = ''; }, 240);
        }
        miniSave({ x: snapX, y: Math.round(r.top) });
        setTimeout(function () { moved = false; }, 80);
      }
      try { el.releasePointerCapture(e.pointerId); } catch (er) {}
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', function (e) {
      if (moved) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    window.addEventListener('resize', function () {
      var p = miniLoad();
      if (p) {
        var r = el.getBoundingClientRect();
        var maxX = window.innerWidth - r.width - 8, maxY = window.innerHeight - r.height - 76;
        miniApply(el, { x: Math.min(p.x, Math.max(8, maxX)), y: Math.min(p.y, Math.max(8, maxY)) });
      }
      if (document.getElementById('player').classList.contains('on')) {
        lyrPlaced = false;
        showPanel(lastPanel, true);
        paintLyric(App.audio.currentTime || 0);
      }
    });
  }

  function boot() {
    /* 旧版登录只拿到 QQ 互联票（没有 qm_keyst），留着只会一首首失败，启动时直接清掉逼重扫 */
    try {
      var oldCk = String(App.S.qqCk || '');
      if (oldCk && oldCk.indexOf('qm_keyst=') < 0 && oldCk.indexOf('qqmusic_key=') < 0) App.saveQQCookie('');
    } catch (e) {}
    App.applyTheme(App.theme());
    paintHeader(); paintLoop(); paintVol();
    bind();
    renderHome();
    paintSearch();

    var h = (location.hash || '').replace(/^#/, '');
    var m = h.match(/view=(\w+)/);
    var p = h.match(/playlist=(\w+)/);
    /* 开场动画交由 assets/boot.js 收场；这里只做最后兜底 */
    setTimeout(function () {
      var sp = document.getElementById('splash');
      if (sp && !sp.__v5done) sp.classList.add('gone');
    }, 5200);
    if (p) { go('home', true); openDetail(p[1]); return; }
    if (m) go(m[1], true);

    App.autoRelay().then(function (ok) {
      if (!ok) { paintServerTip(); return; }
      paintServerTip(); paintHeader();
      if (S.view === 'me') renderMe();
      if (S.view === 'comm') renderComm();
      App.refreshMe().then(function () { paintHeader(); });
    });
    App.newSongs(8).then(function (list) { if (!S.queue.length) S.queue = list; }).catch(function () {});
    if (App.relay()) {
      App.probeRelay().then(function (r) {
        paintServerTip(); paintHeader();
        if (S.view === 'me') renderMe();
        if (S.view === 'comm') renderComm();
        if (r.kind === 'not-relay') toast('后端地址不通，不是流体云后端');
      });
    }
    App.backendVer().then(function (v) { if (v !== null && S.view === 'me') renderMe(); });
    if (S.qqCk) App.qqProfile().then(function () { if (S.view === 'me') renderMe(); });
    if (S.ncmCk) App.ncmProfile().then(function () { if (S.view === 'me') renderMe(); });

    /* ?login=qq 直接弹出 QQ 音乐扫码 */
    try {
      var want = new URLSearchParams(location.search).get('login');
      if (want) setTimeout(function () { openLogin(want === 'netease' ? 'netease' : 'qq'); }, 600);
    } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
