/* 流体云音乐 v3 · 界面层 */
(function (w) {
  'use strict';
  var App = w.App, S = App.S;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = App.esc;
  var LISTS = { search: [], recent: [], pl: [], home: [] };
  var CAP = 8000, PAGE = 500;

  /* ---------------- 基础 UI ---------------- */
  var toastT;
  function toast(msg) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  function go(view) {
    S.view = view;
    $$('.view').forEach(function (v) { v.classList.toggle('on', v.id === 'v-' + view); });
    $$('.tabbar button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === view); });
    if (view === 'pl') renderPl();
    if (view === 'comm') renderComm();
    if (view === 'me') renderMe();
    var st = $('#stage'); if (st) st.scrollTop = 0;
    var cur = $('#v-' + view); if (cur) cur.scrollTop = 0;
  }

  function sheetOpen(id) { var el = $('#' + id); if (el) el.classList.add('open'); }
  function sheetClose(id) { var el = $('#' + id); if (el) el.classList.remove('open'); }

  function songRow(s, i, listKey) {
    var tag = s.src === 'qq' ? '<span class="tag">QQ</span>' : '';
    var cov = s.cover
      ? `<div class="cover"><img loading="lazy" src="${esc(s.cover)}" alt="" onerror="this.style.display='none'"></div>`
      : `<div class="cover">♪</div>`;
    var playing = (function () {
      var c = App.current();
      return c && String(c.id) === String(s.id) && c.src === s.src;
    })();
    return `<div class="row${playing ? ' playing' : ''}" data-list="${listKey}" data-i="${i}">
      ${cov}
      <div class="rtxt"><b>${esc(s.name)}</b><small>${tag}${esc(s.artist)}${s.album ? ' · ' + esc(s.album) : ''}</small></div>
      <span class="rdur">${s.dur ? App.fmt(s.dur) : ''}</span>
    </div>`;
  }

  function bindListTap(box) {
    box.addEventListener('click', function (e) {
      var row = e.target.closest('.row'); if (!row) return;
      var key = row.getAttribute('data-list') || '';
      var arr = LISTS[key] || [];
      var i = Number(row.getAttribute('data-i'));
      if (arr[i]) App.playList(arr.slice(), i);
    });
  }

  /* ---------------- 主题 ---------------- */
  function paintTheme() {
    var b = $('#btnTheme');
    if (b) b.textContent = App.theme() === 'dark' ? '☾' : '☀';
  }

  /* ---------------- 首页 ---------------- */
  function renderHero() {
    var h = new Date().getHours();
    var word = h < 6 ? '夜深了，来点轻的' : h < 11 ? '早上好，先来一首' : h < 14 ? '午后适合慢歌' : h < 18 ? '下午听点什么' : h < 22 ? '今晚想听点什么' : '睡前最后一首';
    $('#hiTitle').textContent = word;
    var last = S.recent[0];
    var box = $('#hiLast');
    if (!last) { box.style.display = 'none'; return; }
    box.style.display = 'flex';
    box.innerHTML = `<img src="${esc(last.cover || '')}" alt=""><div class="rtxt"><b>${esc(last.name)}</b><small>${esc(last.artist)}</small></div><span class="go">继续</span>`;
    box.onclick = function () { App.playList([last], 0); openPlayer(); };
  }

  function renderHome() {
    renderHero();
    // 热门歌单
    var box = $('#hotPl');
    App.topPlaylists(9).then(function (list) {
      LISTS.home = list;
      box.innerHTML = list.map(function (p) {
        return `<div class="pcard" data-pl="${p.id}" data-pn="${esc(p.name)}" data-pc="${esc(p.cover)}" data-pcnt="${p.count}">
          <div class="ph"><img loading="lazy" src="${esc(p.cover)}" alt="" onerror="this.style.display='none'"><span class="cnt">${App.bigNum(p.play)}</span></div>
          <b>${esc(p.name)}</b></div>`;
      }).join('');
    }).catch(function () {
      box.innerHTML = '<div class="empty" style="padding:16px 0;grid-column:1/-1">热门歌单加载失败<br><span style="font-size:11px">检查网络或 API 地址</span></div>';
    });
    // 新歌
    App.newSongs(12).then(function (list) {
      LISTS.home = list;
      $('#newRow').innerHTML = list.map(function (s, i) {
        return `<div class="hcard" data-list="home" data-i="${i}">
          <div class="ph"><img loading="lazy" src="${esc(s.cover)}" alt="" onerror="this.style.display='none'"></div>
          <b>${esc(s.name)}</b><small>${esc(s.artist)}</small></div>`;
      }).join('');
    }).catch(function () { $('#newRow').innerHTML = ''; });
    renderRecent();
  }

  function renderRecent() {
    var sec = $('#recSec'), box = $('#recentBox');
    if (!S.recent.length) { sec.style.display = 'none'; box.innerHTML = ''; return; }
    sec.style.display = 'flex';
    LISTS.recent = S.recent;
    box.innerHTML = S.recent.map(function (s, i) { return songRow(s, i, 'recent'); }).join('');
  }

  /* ---------------- 搜索 ---------------- */
  function paintTabs() {
    var q = S.search;
    var tabs = $('#srcTabs');
    var defs = [
      { k: 'netease', n: '网易云' },
      { k: 'qq', n: 'QQ音乐' }
    ];
    tabs.innerHTML = defs.map(function (d) {
      var st = q.loading[d.k] ? '…' : (q.err[d.k] ? '!' : (q.res[d.k] ? q.res[d.k].length : ''));
      var on = q.src === d.k ? ' on' : '';
      var fail = q.err[d.k] ? ' fail' : '';
      return `<div class="tab${on}${fail}" data-src="${d.k}">${d.n}${st !== '' ? ` <em>${st}</em>` : ''}</div>`;
    }).join('');
  }

  function paintSearchBody() {
    var q = S.search, box = $('#searchBody');
    if (!q.q) {
      box.innerHTML = `<div class="empty"><div class="ico">🔍</div>输入歌名、歌手或专辑<br><span style="font-size:11px">搜完再选网易云 / QQ音乐</span></div>`;
      return;
    }
    var src = q.src;
    if (q.loading[src] && !q.res[src]) {
      box.innerHTML = '<div class="sk sk-line"></div><div class="sk sk-line"></div><div class="sk sk-line"></div><div class="sk sk-line"></div><div class="sk sk-line"></div>';
      return;
    }
    if (q.err[src]) {
      box.innerHTML = `<div class="empty"><div class="ico">⚠</div>${esc(q.err[src])}<br><span style="font-size:11px">点上面的标签重试</span></div>`;
      return;
    }
    var list = q.res[src] || [];
    if (!list.length) {
      box.innerHTML = `<div class="empty"><div class="ico">🫧</div>${src === 'qq' ? 'QQ音乐' : '网易云'}没找到「${esc(q.q)}」<br><span style="font-size:11px">换个标签看看另一家</span></div>`;
      return;
    }
    LISTS.search = list;
    var other = src === 'qq' ? 'netease' : 'qq';
    var oh = q.res[other] ? `<div class="hintbar">另一家也有 <b>${q.res[other].length}</b> 首，点上面的标签切换</div>` : '';
    box.innerHTML = oh + `<div class="sect"><h3>${src === 'qq' ? 'QQ音乐' : '网易云音乐'}</h3><small>${list.length} 首 · 点歌播放</small></div><div class="rows">` +
      list.map(function (s, i) { return songRow(s, i, 'search'); }).join('') + '</div>';
  }

  function paintSearch() {
    paintTabs(); paintSearchBody();
    var h = $('#searchHint'); if (h) h.style.display = S.search.q ? 'none' : 'flex';
  }

  function paintFav() {
    var s = App.current(); var b = $('#btnFav'); if (!b) return;
    if (!s) { b.textContent = '♡'; b.style.color = ''; return; }
    var favs = [];
    try { favs = JSON.parse(localStorage.getItem('fc3.fav') || '[]'); } catch (e) {}
    var on = favs.indexOf(s.src + ':' + s.id) > -1;
    b.textContent = on ? '♥' : '♡';
    b.style.color = on ? 'var(--acc)' : '';
  }

  function doSearch() {
    var kw = ($('#kw').value || '').trim();
    if (!kw) { toast('先输入歌名或歌手'); return; }
    if (S.search.q === kw && (S.search.loading.netease || S.search.loading.qq)) return;
    S.search.q = kw;
    ['netease', 'qq'].forEach(function (src) {
      S.search.loading[src] = true; S.search.err[src] = ''; S.search.res[src] = null;
    });
    paintSearch();
    // 网易云
    App.ncm('/cloudsearch', { keywords: kw, limit: 40, type: 1 }).then(function (j) {
      var arr = ((j.result && j.result.songs) || []).map(App.mapNcmSong);
      S.search.res.netease = arr;
    }).catch(function (e) {
      S.search.err.netease = e.message || '网易云搜索失败';
    }).then(function () {
      S.search.loading.netease = false;
      if (!S.search.res.netease || !S.search.res.netease.length) {
        if (S.search.res.qq && S.search.res.qq.length) S.search.src = 'qq';
      }
      paintSearch();
    });
    // QQ
    App.qqSearch(kw, 40).then(function (arr) {
      S.search.res.qq = arr;
    }).catch(function (e) {
      S.search.err.qq = e.message || 'QQ 搜索失败';
    }).then(function () {
      S.search.loading.qq = false;
      paintSearch();
    });
  }

  /* ---------------- 我的歌单 ---------------- */
  function renderPl() {
    var box = $('#plBody');
    if (!S.ncmCk) {
      box.innerHTML = `<div class="pl-empty"><div class="big">☁</div>登录网易云后，这里会显示你的歌单<br>
        <button class="btn-primary" id="plLogin" style="margin-top:16px">扫码登录</button>
        <div class="tiny" style="margin-top:14px">登录只保存在本机浏览器，用来读取你自己的歌单与播放权限</div></div>`;
      var b = $('#plLogin'); if (b) b.onclick = function () { openLogin('netease'); };
      return;
    }
    box.innerHTML = '<div class="sk sk-line"></div><div class="sk sk-line"></div>';
    App.myPlaylists().then(function (list) {
      if (!list.length) { box.innerHTML = '<div class="pl-empty">还没有歌单</div>'; return; }
      LISTS.pl = list;
      box.innerHTML = `<div class="sect"><h3>我的歌单</h3><small>${list.length} 个</small></div><div class="grid">` +
        list.map(function (p) {
          return `<div class="pcard" data-pl="${p.id}" data-pn="${esc(p.name)}" data-pc="${esc(p.cover)}" data-pcnt="${p.count}">
            <div class="ph"><img loading="lazy" src="${esc(p.cover)}" alt="" onerror="this.style.display='none'"><span class="cnt">${p.count}</span></div>
            <b>${esc(p.name)}</b></div>`;
        }).join('') + '</div>';
    }).catch(function (e) {
      box.innerHTML = `<div class="pl-empty">${esc(e.message || '读取失败')}<br><button class="btn-ghost" id="plRe" style="margin-top:12px">重新登录</button></div>`;
      var b = $('#plRe'); if (b) b.onclick = function () { openLogin('netease'); };
    });
  }

  /* ---------------- 歌单详情 ---------------- */
  function openDetail(el) {
    var id = el.getAttribute('data-pl');
    var name = el.getAttribute('data-pn') || '歌单';
    var cover = el.getAttribute('data-pc') || '';
    var count = Number(el.getAttribute('data-pcnt') || 0);
    S.pl = { id: id, name: name, cover: cover, count: count, songs: [], done: false, fetching: false, rendered: 0, ids: {} };
    LISTS.pl = S.pl.songs;
    $('#dtName').textContent = name;
    $('#dtBg').style.backgroundImage = cover ? `url("${cover}")` : 'none';
    $('#dtArt').innerHTML = cover ? `<img src="${esc(cover)}" alt="">` : '♪';
    $('#dtSub').textContent = (count ? count + ' 首 · ' : '') + '正在读取…';
    $('#dtCount').textContent = count ? count + ' 首' : '';
    $('#dtList').innerHTML = '<div class="loadmore">载入中…</div>';
    $('#detail').classList.add('open');
    $('#dtList').scrollTop = 0;

    App.playlistDetail(id).then(function (d) {
      if (S.pl.id !== id) return;
      if (d.name) { S.pl.name = d.name; $('#dtName').textContent = d.name; }
      if (d.cover) { S.pl.cover = d.cover; $('#dtBg').style.backgroundImage = `url("${d.cover}")`; $('#dtArt').innerHTML = `<img src="${esc(d.cover)}" alt="">`; }
      S.pl.total = d.count || count;
      $('#dtSub').textContent = [d.count ? d.count + ' 首' : '', d.creator ? 'by ' + d.creator : ''].filter(Boolean).join(' · ');
      $('#dtCount').textContent = (S.pl.total || 0) + ' 首';
    }).catch(function () {});

    fillTracks(id);
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function fillTracks(id) {
    if (S.pl.fetching) return;
    S.pl.fetching = true;
    (function nextPage() {
      if (S.pl.id !== id) { S.pl.fetching = false; return; }
      if (S.pl.done || S.pl.songs.length >= CAP) { S.pl.fetching = false; updateDetailFoot(); return; }
      App.playlistTracks(id, PAGE, S.pl.songs.length).then(function (page) {
        if (S.pl.id !== id) { S.pl.fetching = false; return; }
        if (!page.length) { S.pl.done = true; S.pl.fetching = false; updateDetailFoot(); return; }
        page.forEach(function (s) {
          var k = s.src + s.id;
          if (S.pl.ids[k]) return;
          S.pl.ids[k] = 1; S.pl.songs.push(s);
        });
        if (S.pl.songs.length > CAP) S.pl.songs = S.pl.songs.slice(0, CAP);
        if (page.length < PAGE) S.pl.done = true;
        appendDetailRows(120);
        updateDetailHead();
        if (S.pl.fetching) setTimeout(nextPage, 30);
      }).catch(function (e) {
        S.pl.fetching = false;
        if (!S.pl.songs.length) $('#dtList').innerHTML = `<div class="empty">${esc(e.message || '歌单读取失败')}</div>`;
        else toast(e.message || '部分歌曲读取失败');
        updateDetailFoot();
      });
    })();
  }

  function updateDetailHead() {
    if (S.pl.total) $('#dtSub').textContent = S.pl.total + ' 首 · 已载入 ' + S.pl.songs.length;
    else $('#dtSub').textContent = '已载入 ' + S.pl.songs.length + ' 首';
  }
  function updateDetailFoot() {
    var foot = $('#dtFoot');
    if (!foot) {
      foot = document.createElement('div');
      foot.id = 'dtFoot'; foot.className = 'dt-tip';
      $('#dtList').appendChild(foot);
    }
    var cap = S.pl.songs.length >= CAP;
    foot.textContent = S.pl.done
      ? (cap ? `已达上限 ${CAP} 首（本地限流）` : `共 ${S.pl.songs.length} 首 · 到底了`)
      : `已载入 ${S.pl.songs.length} 首 · 继续载入中…（上限 ${CAP}）`;
  }

  function appendDetailRows(n) {
    var box = $('#dtList');
    var foot = $('#dtFoot');
    if (foot) foot.remove();
    if (!S.pl.songs.length) return;
    if (S.pl.rendered === 0) box.innerHTML = '';
    var end = Math.min(S.pl.songs.length, S.pl.rendered + n);
    var html = '';
    for (var i = S.pl.rendered; i < end; i++) html += songRow(S.pl.songs[i], i, 'pl');
    if (html) box.insertAdjacentHTML('beforeend', html);
    S.pl.rendered = end;
    updateDetailFoot();
  }

  /* ---------------- 播放器 UI ---------------- */
  var lyrEls = [], activeLyr = -1;

  function openPlayer() {
    if (!App.current()) { toast('先选一首歌'); return; }
    $('#player').classList.add('open');
  }
  function closePlayer() { $('#player').classList.remove('open'); }

  function paintSong(s) {
    if (!s) return;
    $('#mini').classList.add('show');
    $('#miniCover').innerHTML = s.cover ? `<img src="${esc(s.cover)}" alt="">` : '♪';
    $('#miniTitle').textContent = s.name;
    $('#miniArtist').textContent = s.artist;
    $('#pBg').style.backgroundImage = s.cover ? `url("${s.cover}")` : 'none';
    $('#pArt').innerHTML = s.cover ? `<img src="${esc(s.cover)}" alt="">` : '<div style="display:grid;place-items:center;height:100%;font-size:40px">♪</div>';
    $('#pTitle').textContent = s.name;
    $('#pArtist').textContent = s.artist + (s.album ? ' · ' + s.album : '');
    $('#pSrc').textContent = s.src === 'qq' ? 'QQ音乐' : '网易云';
    activeLyr = -1;
    // 高亮列表中的当前行
    $$('.row.playing').forEach(function (r) { r.classList.remove('playing'); });
    $$('.row[data-i]').forEach(function (r) {
      var arr = LISTS[r.getAttribute('data-list')] || [];
      var it = arr[Number(r.getAttribute('data-i'))];
      if (it && String(it.id) === String(s.id) && it.src === s.src) r.classList.add('playing');
    });
  }

  function paintPlaying(on) {
    $('#player').classList.toggle('paused', !on);
    $('#btnPlayIcon').innerHTML = on
      ? '<svg viewBox="0 0 24 24"><path d="M8 6h4v12H8zm6 0h4v12h-4z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
    $('#miniPlayIcon').innerHTML = on
      ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 6h4v12H8zm6 0h4v12h-4z"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
  }

  function paintTime(d) {
    var dur = d.d || 0;
    $('#tNow').textContent = App.fmt(d.t);
    $('#tAll').textContent = App.fmt(dur);
    var pct = dur ? Math.min(100, d.t / dur * 100) : 0;
    var f = $('#seekFill'), k = $('#seekKnob'), m = $('#miniProg');
    if (f) f.style.width = pct + '%';
    if (k) k.style.left = pct + '%';
    if (m) m.style.width = pct + '%';
    // 歌词滚动
    var arr = App.lyric();
    if (!arr.length) return;
    var idx = -1;
    for (var i = 0; i < arr.length; i++) { if (arr[i].t <= d.t + 0.25) idx = i; else break; }
    if (idx !== activeLyr && lyrEls[idx]) {
      lyrEls.forEach(function (el) { el.classList.remove('on'); });
      lyrEls[idx].classList.add('on');
      activeLyr = idx;
      var p = $('#pPanel');
      var top = lyrEls[idx].offsetTop - p.clientHeight / 2 + 30;
      p.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  }

  function paintLyric(arr) {
    var box = $('#lyrBox');
    lyrEls = [];
    activeLyr = -1;
    if (!arr.length) { box.innerHTML = '<b class="on">纯音乐，请欣赏</b>'; return; }
    box.innerHTML = arr.map(function (l) { return `<b>${esc(l.s)}</b>`; }).join('');
    lyrEls = $$('b', box);
  }

  function paintComments(d) {
    var box = $('#cmtBox');
    $('#cmtN').textContent = d.total ? App.bigNum(d.total) : '';
    if (d.loading) { box.innerHTML = '<div class="loadmore">评论载入中…</div>'; return; }
    if (!d.list.length) { box.innerHTML = '<div class="empty" style="padding:30px 0">暂无评论</div>'; return; }
    box.innerHTML = d.list.map(function (c) {
      return `<div class="cmt">${c.avatar ? `<img src="${esc(c.avatar)}" alt="" loading="lazy">` : '<img alt="">'}
        <div class="cm"><div class="nm">${esc(c.name)}<em>${App.ago(c.time * 1000)}</em></div>
        <div class="tx">${esc(c.text)}</div><div class="lk">♥ ${c.liked || 0}</div></div></div>`;
    }).join('');
  }

  function paintBadges() {
    var s = App.current(); if (!s) return;
    var arr = [s.src === 'qq' ? 'QQ音乐' : '网易云音乐'];
    if (S.trial) arr.push('试听片段');
    if (S.br) arr.push(Math.round(S.br / 1000) + 'kbps');
    if (s.vip) arr.push('VIP');
    $('#pBadges').innerHTML = arr.map(function (x) { return `<i>${x}</i>`; }).join('');
    $('#qTag').textContent = S.br ? Math.round(S.br / 1000) + 'k' : (S.trial ? '试听' : '标准');
  }

  function paintLoop() {
    var map = { seq: '顺序', one: '单曲', rand: '随机' };
    $('#btnLoop').textContent = map[S.loop] || '顺序';
  }
  function paintVol() {
    $('#volFill').style.width = Math.round(S.vol * 100) + '%';
  }

  /* ---------------- 登录 ---------------- */
  var LOGIN = { p: 'netease', timer: null, key: '', sid: '', qrFor: '' };

  function openLogin(p) {
    LOGIN.p = p || 'netease';
    paintLogin();
    sheetOpen('loginSheet');
  }
  function closeLogin() {
    sheetClose('loginSheet');
    if (LOGIN.timer) { clearInterval(LOGIN.timer); LOGIN.timer = null; }
  }

  function paintLogin() {
    $$('#loginSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.p === LOGIN.p); });
    var box = $('#loginBody');
    var note = $('#loginNote');
    if (LOGIN.timer) { clearInterval(LOGIN.timer); LOGIN.timer = null; }

    if (LOGIN.p === 'netease') {
      $('#loginTip').textContent = S.ncmCk ? '已完成登录，可换号或退出' : '用网易云音乐 App 扫码';
      box.innerHTML = `<div class="qrbox" id="qrBox"><div class="spin"></div></div>
        <div class="qstatus" id="qrStatus">正在获取二维码…</div>
        <div class="rowbtns"><button class="btn-ghost" id="qrReload">重新生成</button>
        <button class="btn-ghost" id="btnLogout">${S.ncmCk ? '退出登录' : '取消'}</button></div>
        <div class="field"><label>也可以直接粘贴 Cookie（MUSIC_U=…）</label>
        <input id="ckInput" placeholder="MUSIC_U=xxxx; os=pc">
        <div class="rowbtns"><button class="btn-primary" id="ckSave">保存 Cookie</button></div></div>`;
      note.innerHTML = '登录信息只保存在当前浏览器，仅用于你本人的播放权限、歌单与评论。';
      $('#qrReload').onclick = startNcmQR;
      $('#btnLogout').onclick = function () {
        if (!S.ncmCk) { closeLogin(); return; }
        App.saveNcmCookie(''); S.account = null; markLogin(); closeLogin(); toast('已退出网易云'); renderPl(); renderMe();
      };
      $('#ckSave').onclick = function () {
        var v = ($('#ckInput').value || '').trim();
        if (v.indexOf('=') < 0) { toast('Cookie 格式应形如 a=1; b=2'); return; }
        App.saveNcmCookie(v); markLogin(); closeLogin(); toast('网易云已登录'); renderPl(); renderMe();
      };
      startNcmQR();
      return;
    }

    if (LOGIN.p === 'qq') {
      var hasRelay = !!App.relay();
      $('#loginTip').textContent = S.qqCk ? 'QQ音乐已登录' : 'QQ 扫码登录（走自建服务）';
      box.innerHTML = hasRelay
        ? `<div class="qrbox" id="qrBox"><div class="spin"></div></div>
           <div class="qstatus" id="qrStatus">正在获取二维码…</div>
           <div class="rowbtns"><button class="btn-ghost" id="qrReload">重新生成</button>
           <button class="btn-ghost" id="btnLogout">${S.qqCk ? '退出登录' : '取消'}</button></div>`
        : `<div class="hintbar">QQ 扫码需要先把 <b>自建服务</b> 跑起来（仓库里 relay/server.js），并在这里填地址，例如 <b>http://192.168.1.20:8088</b>。静态页面本身拿不到 QQ 的 Cookie。</div>
           <div class="field"><label>服务地址（同一局域网 / 公网均可）</label><input id="relayInput" placeholder="http://192.168.1.20:8088" value="${esc(App.cfg('relay'))}"></div>
           <div class="rowbtns"><button class="btn-primary" id="relaySave">保存并连接</button></div>
           <div class="field"><label>或直接粘贴 QQ 音乐 Cookie（uin=…; qm_keyst=…）</label>
           <input id="qqCkInput" placeholder="uin=o0123; qm_keyst=...">
           <div class="rowbtns"><button class="btn-ghost" id="qqCkSave">保存 Cookie</button></div></div>`;
      note.innerHTML = '自建服务负责生成 QQ 登录二维码并保存会话，页面只拿 sessionId，不接触你的 Cookie 原文。';
      if (hasRelay) {
        $('#qrReload').onclick = startQQQR;
        $('#btnLogout').onclick = function () {
          if (!S.qqCk) { closeLogin(); return; }
          App.saveQQCookie(''); markLogin(); closeLogin(); toast('已退出 QQ音乐'); renderMe();
        };
        startQQQR();
      } else {
        $('#relaySave').onclick = function () {
          var v = ($('#relayInput').value || '').trim();
          App.cfg('relay', v);
          toast('服务地址已保存');
          paintLogin();
        };
        $('#qqCkSave').onclick = function () {
          var v = ($('#qqCkInput').value || '').trim();
          if (v.indexOf('=') < 0) { toast('Cookie 格式不对'); return; }
          App.saveQQCookie(v); markLogin(); closeLogin(); toast('QQ音乐已登录'); renderMe();
        };
      }
      return;
    }

    // 微信
    $('#loginTip').textContent = '微信扫码登录';
    if (!App.wxAvailable()) {
      box.innerHTML = `<div class="hintbar">微信登录需要 <b>微信开放平台</b> 的 AppID / AppSecret，写在 relay/config.json 里（或下面直接填 AppID）。二维码由自建服务向微信服务器申请。</div>
        <div class="field"><label>微信 AppID</label><input id="wxInput" placeholder="wx1234567890abcdef" value="${esc(App.cfg('wxAppId'))}"></div>
        <div class="rowbtns"><button class="btn-primary" id="wxSave">保存</button></div>`;
      note.innerHTML = '在微信公众平台配置「网页授权域名」为你的局域网/公网域名后即可扫码。';
      $('#wxSave').onclick = function () {
        App.cfg('wxAppId', ($('#wxInput').value || '').trim());
        toast('已保存'); paintLogin();
      };
      return;
    }
    box.innerHTML = `<div class="qrbox" id="qrBox"><div class="spin"></div></div>
      <div class="qstatus" id="qrStatus">正在获取二维码…</div>
      <div class="rowbtns"><button class="btn-ghost" id="qrReload">重新生成</button></div>`;
    note.innerHTML = '微信登录用于同步社区身份，不影响听歌。';
    $('#qrReload').onclick = startWXQR;
    startWXQR();
  }

  function startNcmQR() {
    if (LOGIN.timer) { clearInterval(LOGIN.timer); LOGIN.timer = null; }
    var st = $('#qrStatus'); if (st) st.textContent = '正在获取二维码…';
    var box = $('#qrBox'); if (box) box.innerHTML = '<div class="spin"></div>';
    App.ncmQR().then(function (r) {
      LOGIN.key = r.key;
      box.innerHTML = `<img src="${r.img}" alt="网易云二维码">`;
      st.textContent = '打开网易云音乐 App → 扫一扫';
      var t0 = Date.now();
      LOGIN.timer = setInterval(function () {
        App.ncmQRCheck(LOGIN.key).then(function (j) {
          var c = j.code;
          if (c === 800) { clearInterval(LOGIN.timer); LOGIN.timer = null; st.textContent = '二维码已过期，点重新生成'; return; }
          if (c === 801) { st.textContent = '等待扫码… ' + Math.round((Date.now() - t0) / 1000) + 's'; return; }
          if (c === 802) { st.textContent = '已扫码，请在手机上确认'; return; }
          if (c === 803) {
            clearInterval(LOGIN.timer); LOGIN.timer = null;
            var ck = (j.cookie || '').split(';').filter(function (x) { return x.indexOf('MUSIC_U=') > -1; })[0];
            if (!ck) { st.textContent = '登录成功但没拿到授权，请重试'; return; }
            App.saveNcmCookie(ck.trim());
            st.textContent = '登录成功';
            markLogin(); renderPl(); renderMe();
            setTimeout(closeLogin, 900);
          }
        }).catch(function () { st.textContent = '查询状态失败，稍后自动重试'; });
      }, 2000);
    }).catch(function (e) {
      if (box) box.innerHTML = '<div style="font-size:11px;color:#c33;text-align:center;padding:8px">二维码获取失败<br>' + esc(e.message) + '</div>';
      if (st) st.textContent = '复制这条地址到浏览器试试：' + App.cfg('netease');
    });
  }

  function startQQQR() {
    if (LOGIN.timer) { clearInterval(LOGIN.timer); LOGIN.timer = null; }
    var st = $('#qrStatus'), box = $('#qrBox');
    if (box) box.innerHTML = '<div class="spin"></div>';
    if (st) st.textContent = '正在向自建服务申请二维码…';
    App.qqQR().then(function (r) {
      LOGIN.sid = r.sid;
      box.innerHTML = `<img src="${r.img}" alt="QQ 二维码">`;
      st.textContent = '用手机 QQ 扫一扫（不能长按识别）';
      var t0 = Date.now();
      LOGIN.timer = setInterval(function () {
        App.qqQRCheck(LOGIN.sid).then(function (j) {
          if (j.state === 'ok') {
            clearInterval(LOGIN.timer); LOGIN.timer = null;
            if (j.cookie) App.saveQQCookie(j.cookie);
            st.textContent = 'QQ音乐登录成功';
            markLogin(); renderMe();
            setTimeout(closeLogin, 900);
          } else if (j.state === 'expired') {
            clearInterval(LOGIN.timer); LOGIN.timer = null;
            st.textContent = '二维码已过期，点重新生成';
          } else if (j.state === 'scanned') {
            st.textContent = '已扫码，请在手机上确认';
          } else {
            st.textContent = '等待扫码… ' + Math.round((Date.now() - t0) / 1000) + 's';
          }
        }).catch(function () { st.textContent = '服务没响应，检查地址与端口'; });
      }, 2200);
    }).catch(function (e) {
      if (box) box.innerHTML = '<div style="font-size:11px;color:#c33;text-align:center;padding:8px">获取失败<br>' + esc(e.message) + '</div>';
      if (st) st.textContent = '确认自建服务已启动：npm start';
    });
  }

  function startWXQR() {
    var st = $('#qrStatus'), box = $('#qrBox');
    if (box) box.innerHTML = '<div class="spin"></div>';
    App.wxQR().then(function (r) {
      LOGIN.sid = r.sid;
      box.innerHTML = `<img src="${r.img}" alt="微信二维码">`;
      st.textContent = '用微信扫码并确认';
      LOGIN.timer = setInterval(function () {
        App.wxCheck(LOGIN.sid).then(function (j) {
          if (j.state === 'ok') {
            clearInterval(LOGIN.timer); LOGIN.timer = null;
            App.setWxUser(j.user || { nickname: '微信用户' });
            st.textContent = '微信登录成功';
            markLogin(); renderMe();
            setTimeout(closeLogin, 900);
          } else if (j.state === 'expired') {
            clearInterval(LOGIN.timer); LOGIN.timer = null;
            st.textContent = '二维码已过期，点重新生成';
          } else {
            st.textContent = j.state === 'scanned' ? '已扫码，请在微信里确认' : '等待扫码…';
          }
        }).catch(function () {});
      }, 2200);
    }).catch(function (e) {
      if (box) box.innerHTML = '<div style="font-size:11px;color:#c33;text-align:center;padding:8px">获取失败<br>' + esc(e.message) + '</div>';
      if (st) st.textContent = e.message || '服务未就绪';
    });
  }

  function markLogin() {
    var on = !!(S.ncmCk || S.qqCk || S.wxUser);
    var me = S.account || S.wxUser;
    var av = $('#avatar');
    if (me && me.avatar) av.innerHTML = `<img src="${esc(me.avatar)}" alt="">`;
    else av.textContent = on ? '已' : '我';
    $('#btnLogin').classList.toggle('on', on);
    $('#btnLogin').textContent = on ? '已登录' : '登录';
  }

  /* ---------------- 社区 ---------------- */
  function renderComm() {
    var box = $('#commBody');
    box.innerHTML = '<div class="sk sk-line" style="height:80px"></div><div class="sk sk-line" style="height:80px"></div>';
    App.commList().then(function (list) {
      if (!list.length) {
        box.innerHTML = `<div class="empty"><div class="ico">🌊</div>还没有人发言<br><span style="font-size:11px">分享一首歌，写一句话</span></div>`;
        return;
      }
      box.innerHTML = list.map(function (p, i) {
        var mine = p.mine || (S.account && p.uid === S.account.uid);
        var song = p.song ? `<div class="song" data-song="${i}">${p.song.cover ? `<img src="${esc(p.song.cover)}" alt="" loading="lazy">` : '<img alt="">'}
          <div class="rtxt"><b>${esc(p.song.name)}</b><small>${esc(p.song.artist || '')}</small></div>
          <span style="font-size:15px;color:var(--dim)">▶</span></div>` : '';
        return `<div class="post" data-pid="${esc(p.id)}" data-i="${i}">
          <div class="who">${p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : `<div class="av">${esc((p.name || '我').slice(0, 1))}</div>`}
            <div class="nm">${esc(p.name || '匿名')}</div><div class="tm">${App.ago(p.ts)}</div></div>
          <div class="tx">${esc(p.text)}</div>${song}
          <div class="ops"><span class="like${p.liked ? ' on' : ''}" data-like="${i}">♥ ${p.likes || 0}</span>
          ${mine ? `<span data-del="${i}">删除</span>` : ''}</div></div>`;
      }).join('');
      LISTS.comm = list;
    }).catch(function () { box.innerHTML = '<div class="empty">社区加载失败</div>'; });
  }

  function openComposer() {
    var s = App.current();
    $('#cpText').value = '';
    $('#cpSong').innerHTML = s
      ? `<div class="song" style="cursor:default">${s.cover ? `<img src="${esc(s.cover)}" alt="">` : '<img alt="">'}<div class="rtxt"><b>${esc(s.name)}</b><small>${esc(s.artist)}</small></div><span style="font-size:10px;color:var(--dim)">已附带</span></div>`
      : '<div class="tiny">当前没有播放中的歌曲，也可以只发文字。</div>';
    sheetOpen('composer');
  }

  /* ---------------- 我的 ---------------- */
  function renderMe() {
    var me = S.account || S.wxUser;
    var ncmName = S.account ? S.account.nickname : (S.ncmCk ? '已登录（未读取资料）' : '未登录');
    var qqName = S.qqCk ? '已登录' : '未登录';
    var wxName = S.wxUser ? (S.wxUser.nickname || '已登录') : '未登录';
    var box = $('#meBody');
    box.innerHTML = `
      <div class="hero" style="margin-top:4px">
        <div style="display:flex;align-items:center;gap:12px">
          <div class="avatar" style="width:52px;height:52px;font-size:16px">${me && me.avatar ? `<img src="${esc(me.avatar)}" alt="">` : '我'}</div>
          <div><h2 style="font-size:17px">${esc((me && me.nickname) || '本地用户')}</h2>
          <p style="margin:4px 0 0">${S.ncmCk || S.qqCk ? '已连接音乐账号 · 可以播放完整曲库' : '登录后可用自己的账号播放'}</p></div>
        </div>
      </div>

      <div class="sec"><h3>账号</h3></div>
      <div class="kv"><div class="k"><b>网易云音乐</b><small>${esc(ncmName)}</small></div>
        <button class="act" data-login="netease">${S.ncmCk ? '换号' : '扫码登录'}</button></div>
      <div class="kv"><div class="k"><b>QQ 音乐</b><small>${qqName}</small></div>
        <button class="act" data-login="qq">${S.qqCk ? '换号' : '扫码登录'}</button></div>
      <div class="kv"><div class="k"><b>微信</b><small>${wxName}</small></div>
        <button class="act" data-login="wechat">${S.wxUser ? '换号' : '扫码登录'}</button></div>

      <div class="sec"><h3>设置</h3></div>
      <div class="kv"><div class="k"><b>浅色模式</b><small>当前：${App.theme() === 'dark' ? '黑色' : '白色'}</small></div>
        <button class="switch ${App.theme() === 'light' ? 'on' : ''}" id="swTheme"></button></div>
      <div class="kv"><div class="k"><b>自建服务地址</b><small>${esc(App.cfg('relay') || '未配置（QQ 扫码 / 局域网能力关闭）')}</small></div>
        <button class="act" id="btnRelay">配置</button></div>
      <div class="kv"><div class="k"><b>网易云 API</b><small>${esc(App.cfg('netease'))}</small></div>
        <button class="act" id="btnNcmBase">修改</button></div>
      <div class="kv"><div class="k"><b>清理本地缓存</b><small>最近播放、社区草稿、登录信息</small></div>
        <button class="act" id="btnClear">清理</button></div>
      <div class="tiny" style="margin-top:16px;text-align:center">流体云音乐 V3 · 全新界面 / 双源 / 8000 首限流</div>`;

    $$('[data-login]', box).forEach(function (b) { b.onclick = function () { openLogin(b.dataset.login); }; });
    $('#swTheme').onclick = function () { App.toggleTheme(); renderMe(); paintTheme(); };
    $('#btnRelay').onclick = openSettings;
    $('#btnNcmBase').onclick = openSettings;
    $('#btnClear').onclick = function () {
      try {
        ['fc3.recent', 'fc3.comm', 'fc3.ncmCk', 'fc3.qqCk', 'fc3.wx'].forEach(function (k) { localStorage.removeItem(k); });
      } catch (e) {}
      S.recent = []; S.ncmCk = ''; S.qqCk = ''; S.wxUser = null; S.account = null;
      toast('已清理'); renderMe(); renderRecent(); markLogin(); renderPl();
    };
  }

  function openSettings() {
    $('#stRelay').value = App.cfg('relay');
    $('#stNcm').value = App.cfg('netease');
    $('#stWx').value = App.cfg('wxAppId');
    sheetOpen('settings');
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    // 底部导航
    $$('.tabbar button').forEach(function (b) {
      b.onclick = function () { go(b.dataset.v); };
    });
    // 头部
    $('#btnTheme').onclick = function () { App.toggleTheme(); paintTheme(); if (S.view === 'me') renderMe(); };
    $('#btnLogin').onclick = function () { openLogin(S.ncmCk ? 'qq' : 'netease'); };
    $('#avatar').onclick = function () { go('me'); };

    // 首页
    bindListTap($('#recentBox'));
    $('#recentBox').addEventListener('click', function (e) { }, false);
    $('#newRow').addEventListener('click', function (e) {
      var el = e.target.closest('.hcard'); if (!el) return;
      var i = Number(el.getAttribute('data-i'));
      if (LISTS.home[i]) App.playList(LISTS.home.slice(), i);
    });
    $('#hotPl').addEventListener('click', function (e) {
      var el = e.target.closest('.pcard'); if (el) openDetail(el);
    });
    $('#clearRecent').onclick = function () { S.recent = []; localStorage.removeItem('fc3.recent'); renderRecent(); };

    // 搜索
    $('#btnSearch').onclick = doSearch;
    $('#kw').addEventListener('keydown', function (e) { if (e.key === 'Enter') doSearch(); });
    $('#kwClear').onclick = function () { $('#kw').value = ''; S.search = { q: '', src: S.search.src, res: { netease: null, qq: null }, err: { netease: '', qq: '' }, loading: { netease: false, qq: false } }; paintSearch(); };
    $('#srcTabs').addEventListener('click', function (e) {
      var t = e.target.closest('.tab'); if (!t) return;
      var src = t.dataset.src;
      S.search.src = src;
      if (S.search.q && !S.search.res[src] && !S.search.loading[src] && !S.search.err[src]) doSearch();
      else paintSearch();
    });
    bindListTap($('#searchBody'));

    // 歌单
    $('#plBody').addEventListener('click', function (e) {
      var el = e.target.closest('.pcard'); if (el) openDetail(el);
    });

    // 详情页
    $('#dtBack').onclick = function () { $('#detail').classList.remove('open'); };
    $('#dtPlayAll').onclick = function () {
      if (!S.pl.songs.length) { toast('歌单还在载入'); return; }
      App.playList(S.pl.songs.slice(0, CAP), 0); openPlayer();
    };
    $('#dtShuffle').onclick = function () {
      if (!S.pl.songs.length) { toast('歌单还在载入'); return; }
      var list = S.pl.songs.slice(0, CAP);
      var i = Math.floor(Math.random() * list.length);
      App.playList(list, i); openPlayer();
    };
    bindListTap($('#dtList'));
    $('#dtList').addEventListener('scroll', function (e) {
      var el = e.currentTarget;
      if (el.scrollTop + el.clientHeight > el.scrollHeight - 240) {
        if (S.pl.rendered < S.pl.songs.length) appendDetailRows(80);
        else if (!S.pl.done && !S.pl.fetching) fillTracks(S.pl.id);
      }
    });

    // 迷你条
    $('#mini').onclick = function (e) {
      if (e.target.closest('#miniPlay')) { App.toggle(); return; }
      if (e.target.closest('#miniNext')) { App.next(false); return; }
      openPlayer();
    };

    // 播放页
    $('#pClose').onclick = closePlayer;
    $('#btnPrev').onclick = function () { App.prev(); };
    $('#btnNext').onclick = function () { App.next(false); };
    $('#btnPlay').onclick = function () { App.toggle(); };
    $('#btnLoop').onclick = function () {
      var order = ['seq', 'one', 'rand'];
      var i = order.indexOf(S.loop);
      App.setLoop(order[(i + 1) % 3]); paintLoop();
    };
    $$('.p-tabs .t').forEach(function (t) {
      t.onclick = function () {
        $$('.p-tabs .t').forEach(function (x) { x.classList.remove('on'); });
        t.classList.add('on');
        var lyr = t.dataset.tab === 'lyr';
        $('#lyrBox').style.display = lyr ? '' : 'none';
        $('#cmtBox').style.display = lyr ? 'none' : '';
        $('#pPanel').scrollTop = 0;
      };
    });
    // 进度条
    var seeking = false;
    function seekTo(e) {
      var r = $('#seek').getBoundingClientRect();
      var x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
      var p = Math.max(0, Math.min(1, x / r.width));
      var d = App.audio.duration || 0;
      App.setSeek(p * d);
      paintTime({ t: p * d, d: d });
    }
    $('#seek').addEventListener('pointerdown', function (e) { seeking = true; seekTo(e); });
    w.addEventListener('pointermove', function (e) { if (seeking) seekTo(e); });
    w.addEventListener('pointerup', function () { seeking = false; });
    // 音量
    var voling = false;
    function volTo(e) {
      var r = $('#volTrack').getBoundingClientRect();
      var x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
      App.setVol(Math.max(0, Math.min(1, x / r.width))); paintVol();
    }
    $('#volTrack').addEventListener('pointerdown', function (e) { voling = true; volTo(e); });
    w.addEventListener('pointermove', function (e) { if (voling) volTo(e); });
    w.addEventListener('pointerup', function () { voling = false; });
    $('#btnFav').onclick = function () {
      var s = App.current(); if (!s) { toast('先播放一首歌'); return; }
      var favs = [];
      try { favs = JSON.parse(localStorage.getItem('fc3.fav') || '[]'); } catch (e) {}
      var k = s.src + ':' + s.id, i = favs.indexOf(k);
      if (i > -1) { favs.splice(i, 1); toast('已取消收藏'); } else { favs.push(k); toast('已收藏'); }
      try { localStorage.setItem('fc3.fav', JSON.stringify(favs)); } catch (e) {}
      paintFav();
    };
    $('#pShare').onclick = function () {
      var s = App.current(); if (!s) return;
      var txt = s.name + ' - ' + s.artist;
      if (navigator.share) navigator.share({ title: '流体云音乐', text: txt }).catch(function () {});
      else { try { navigator.clipboard.writeText(txt); toast('已复制歌名'); } catch (e) { toast(txt); } }
    };

    // 登录 / 社区 / 设置 弹层
    $$('[data-close]').forEach(function (el) {
      el.onclick = function () { closeLogin(); sheetClose('composer'); sheetClose('settings'); };
    });
    $('#loginSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      LOGIN.p = b.dataset.p; paintLogin();
    });
    $('#btnPost').onclick = openComposer;
    $('#cpSend').onclick = function () {
      var txt = ($('#cpText').value || '').trim();
      if (!txt) { toast('写点什么'); return; }
      App.commPost(txt, App.current());
      sheetClose('composer'); toast('已发布'); renderComm();
    };
    $('#commBody').addEventListener('click', function (e) {
      var like = e.target.closest('[data-like]');
      if (like) { var i = Number(like.dataset.like); var p = LISTS.comm[i]; if (p) { App.commLike(p.id); renderComm(); } return; }
      var del = e.target.closest('[data-del]');
      if (del) { var j = Number(del.dataset.del); var q = LISTS.comm[j]; if (q && confirm('删除这条？')) { App.commDel(q.id); renderComm(); } return; }
      var s = e.target.closest('[data-song]');
      if (s) {
        var k = Number(s.dataset.song); var post = LISTS.comm[k];
        if (post && post.song) { App.playList([post.song], 0); openPlayer(); }
      }
    });
    $('#stSave').onclick = function () {
      App.cfg('relay', ($('#stRelay').value || '').trim());
      App.cfg('netease', ($('#stNcm').value || '').trim());
      App.cfg('wxAppId', ($('#stWx').value || '').trim());
      toast('已保存'); sheetClose('settings'); renderMe();
    };
    $('#stTest').onclick = function () {
      var u = ($('#stRelay').value || '').trim().replace(/\/+$/, '');
      if (!u) { toast('先填地址'); return; }
      fetch(u + '/api/ping').then(function (r) { return r.json(); }).then(function (j) {
        toast(j && j.ok ? '连接成功 · 服务在线' : '有响应但格式不对');
      }).catch(function () { toast('连不上，检查端口/防火墙'); });
    };

    // 回车提交（社区）
    $('#cpText').addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('#cpSend').click(); });
  }

  /* ---------------- 播放器事件 ---------------- */
  function wirePlayer() {
    App.on('song', function (s) { paintSong(s); paintBadges(); paintFav(); });
    App.on('playing', function (on) { paintPlaying(on); });
    App.on('time', paintTime);
    App.on('lyric', paintLyric);
    App.on('comments', paintComments);
    App.on('loading', function (on) { if (on) toast('正在取流…'); });
    App.on('error', function (m) { toast(m); });
    App.on('recent', renderRecent);
    App.on('auth', function () { markLogin(); });
    App.on('loop', paintLoop);
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    App.applyTheme(App.theme());
    paintTheme();
    paintLoop();
    paintVol();
    paintPlaying(false);
    paintSearch();
    wirePlayer();
    bind();
    markLogin();
    renderHome();
    renderMe();
    if (S.ncmCk) App.myPlaylists().then(function () { markLogin(); if (S.view === 'me') renderMe(); }).catch(function () {});
    // 表格不存在时避免报错
    paintBadges();

    // 深链：#playlist=xxx / #view=search
    var h = location.hash;
    var vm = h.match(/view=(\w+)/);
    if (vm && ['home', 'search', 'pl', 'comm', 'me'].indexOf(vm[1]) > -1) go(vm[1]);
    var m = h.match(/playlist=(\d+)/);
    if (m) {
      $('#detail').classList.add('open');
      S.pl = { id: m[1], name: '歌单', cover: '', count: 0, songs: [], done: false, fetching: false, rendered: 0, ids: {} };
      App.playlistDetail(m[1]).then(function (d) {
        $('#dtName').textContent = d.name; $('#dtSub').textContent = d.count + ' 首';
        if (d.cover) { $('#dtBg').style.backgroundImage = `url("${d.cover}")`; $('#dtArt').innerHTML = `<img src="${esc(d.cover)}">`; }
      }).catch(function () {});
      fillTracks(m[1]);
    }
  }

  // 开场动画
  function splashOut() {
    var sp = $('#splash');
    if (!sp) return;
    setTimeout(function () { sp.classList.add('gone'); }, 1250);
    setTimeout(function () { if (sp && sp.parentNode) sp.parentNode.removeChild(sp); }, 2100);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { boot(); splashOut(); });
  } else { boot(); splashOut(); }

  w.UI = { go: go, toast: toast, openPlayer: openPlayer, openDetail: openDetail };
})(window);
