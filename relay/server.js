#!/usr/bin/env node
/**
 * 流体云音乐 V3 · 自建服务（零依赖）
 * ------------------------------------------------------------
 * 职责：
 *   1. 把静态页面挂到局域网（手机同 WiFi 直接访问）
 *   2. 代理你自己的网易云 API 主机（绕开跨域、可换地址）
 *   3. 生成 QQ 音乐扫码登录二维码、轮询登录状态、取 QQ 播放地址
 *   4. 微信扫码登录（需在 config.json 填 AppID / AppSecret）
 *   5. 社区帖子的跨端同步（JSON 文件存储）
 *
 * 启动： node server.js            （默认 0.0.0.0:8088）
 *        PORT=9000 node server.js
 */
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { URL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const CONF_PATH = path.join(__dirname, 'config.json');
let CONF = {
  port: 8088,
  host: '0.0.0.0',
  netease: 'https://zm.wwoyun.cn',
  qqMeta: 'https://api.vkeys.cn',
  publicUrl: '',              // 微信扫码回调用的公网/局域网地址，如 http://192.168.1.20:8088
  wxAppId: '',
  wxAppSecret: ''
};
try { Object.assign(CONF, JSON.parse(fs.readFileSync(CONF_PATH, 'utf8'))); } catch (e) {}
const PORT = Number(process.env.PORT || CONF.port || 8088);
const HOST = CONF.host || '0.0.0.0';
const DATA_DIR = path.join(__dirname, 'data');
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}

const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const UA_PC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

/* ------------------------------------------------------------------ */
/* 通用请求（支持 Cookie 罐 + 手动跟随跳转）                            */
/* ------------------------------------------------------------------ */
function makeJar() {
  const map = new Map();
  return {
    add(setCookie) {
      if (!setCookie) return;
      const arr = Array.isArray(setCookie) ? setCookie : [setCookie];
      arr.forEach((line) => {
        const first = String(line).split(';')[0];
        const i = first.indexOf('=');
        if (i > 0) map.set(first.slice(0, i).trim(), first.slice(i + 1).trim());
      });
    },
    get(k) { return map.get(k); },
    has(k) { return map.has(k); },
    header() { return Array.from(map.entries()).map(([k, v]) => k + '=' + v).join('; '); },
    dump() { return Object.fromEntries(map.entries()); }
  };
}

function rawRequest(urlStr, opt) {
  opt = opt || {};
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(urlStr); } catch (e) { return reject(e); }
    const lib = u.protocol === 'http:' ? http : https;
    const headers = Object.assign({
      'User-Agent': opt.ua || UA_PC,
      'Accept': '*/*',
      'Accept-Language': 'zh-CN,zh;q=0.9'
    }, opt.headers || {});
    if (opt.jar) {
      const ck = opt.jar.header();
      if (ck) headers.Cookie = ck;
    }
    const req = lib.request({
      protocol: u.protocol, hostname: u.hostname, port: u.port || undefined,
      path: u.pathname + u.search, method: opt.method || 'GET', headers
    }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (opt.jar) opt.jar.add(res.headers['set-cookie']);
        resolve({ status: res.statusCode, headers: res.headers, body: buf, text: buf.toString('utf8') });
      });
    });
    req.setTimeout(opt.timeout || 20000, () => { req.destroy(new Error('timeout')); });
    req.on('error', reject);
    if (opt.body) req.write(opt.body);
    req.end();
  });
}

async function follow(urlStr, opt) {
  opt = opt || {};
  let url = urlStr;
  for (let i = 0; i < (opt.max || 10); i++) {
    const res = await rawRequest(url, opt);
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      url = new URL(res.headers.location, url).toString();
      continue;
    }
    return Object.assign(res, { finalUrl: url });
  }
  return { status: 508, headers: {}, body: Buffer.from(''), text: '', finalUrl: url };
}

function getJSON(url, opt, timeout) {
  return rawRequest(url, Object.assign({ timeout: timeout || 20000 }, opt)).then((r) => {
    try { return JSON.parse(r.text); } catch (e) { throw new Error('上游返回非 JSON'); }
  });
}

/* ------------------------------------------------------------------ */
/* 网易云代理                                                          */
/* ------------------------------------------------------------------ */
function ncmProxy(pathname, query) {
  const base = (CONF.netease || '').replace(/\/+$/, '');
  const url = base + pathname + (query || '');
  return rawRequest(url, { ua: UA_PC, timeout: 20000 }).then((r) => {
    const ct = r.headers['content-type'] || 'application/json; charset=utf-8';
    return { status: r.status, type: ct, body: r.body };
  });
}

/* ------------------------------------------------------------------ */
/* QQ 音乐：搜索 / 歌词 / 取流                                          */
/* ------------------------------------------------------------------ */
function qqSearch(k, n) {
  const base = (CONF.qqMeta || 'https://api.vkeys.cn').replace(/\/+$/, '');
  const url = base + '/v2/music/tencent?word=' + encodeURIComponent(k) + '&num=' + (n || 40) + '&page=1';
  return getJSON(url).then((j) => {
    if (j.code !== 200 || !j.data) throw new Error(j.message || 'QQ 搜索失败');
    return {
      songs: j.data.map((x) => ({
        id: x.id, mid: x.mid, name: x.song, artist: x.singer,
        album: x.album, cover: x.cover, interval: x.interval,
        dur: parseInterval(x.interval), pay: x.pay
      }))
    };
  });
}
function parseInterval(s) {
  const m = String(s || '').match(/(\d+)\s*分\s*(\d+)?\s*秒/);
  if (m) return Number(m[1]) * 60 + Number(m[2] || 0);
  if (/^\d+$/.test(String(s || ''))) return Number(s);
  return 0;
}
function qqLyric(id) {
  const base = (CONF.qqMeta || 'https://api.vkeys.cn').replace(/\/+$/, '');
  return getJSON(base + '/v2/music/tencent/lyric?id=' + encodeURIComponent(id));
}

/** 取 QQ 播放地址：匿名只能拿到 128k 试听片段；带登录 Cookie 可拿正片 */
async function qqUrl(mid, cookie, uin) {
  const body = JSON.stringify({
    req_0: {
      module: 'vkey.GetVkeyServer', method: 'CgiGetVkey',
      param: { guid: String(Date.now() % 10000000000), songmid: [mid], songtype: [0], uin: uin || '0', loginflag: 1, platform: '20' }
    },
    comm: { uin: Number(uin || 0) || 0, format: 'json', ct: 24, cv: 0 }
  });
  const headers = { 'User-Agent': UA_PC, Referer: 'https://y.qq.com/' };
  if (cookie) headers.Cookie = cookie;
  const url = 'https://u.y.qq.com/cgi-bin/musicu.fcg?format=json&data=' + encodeURIComponent(body);
  const j = await getJSON(url, { headers, timeout: 20000 });
  const d = (j.req_0 && j.req_0.data) || {};
  const info = (d.midurlinfo || [])[0] || {};
  const sip = (d.sip || [])[0] || '';
  if (info.purl) return { url: sip + info.purl, trial: false };
  // 无权限时退回试听片段
  if (d.testfilewifi) return { url: sip + d.testfilewifi, trial: true, cap: 60, note: '未登录 / 非免费曲目，仅能试听' };
  return { url: '', trial: false, note: '这首歌需要 QQ 音乐会员，或登录 Cookie 已失效' };
}

/* ------------------------------------------------------------------ */
/* QQ 扫码登录                                                         */
/* ------------------------------------------------------------------ */
const QQ_SESSIONS = new Map();

function hash33(t) {
  let e = 0;
  for (let i = 0; i < t.length; i++) e += (e << 5) + t.charCodeAt(i);
  return e & 0x7fffffff;
}

async function qqQrCreate() {
  const jar = makeJar();
  const t = Date.now() / 1000;
  const url = 'https://ssl.ptlogin2.qq.com/ptqrshow?appid=716027609&e=2&l=M&s=3&d=72&v=4&t=' + t + '&daid=383&pt_3rd_aid=100497308';
  const res = await rawRequest(url, { jar, ua: UA_IPHONE, headers: { Referer: 'https://y.qq.com/' } });
  if (res.status !== 200 || !res.body.length) throw new Error('QQ 二维码接口无响应');
  const qrsig = jar.get('qrsig');
  if (!qrsig) throw new Error('没有拿到 qrsig');
  const sid = crypto.randomBytes(8).toString('hex');
  QQ_SESSIONS.set(sid, {
    jar, qrsig, token: hash33(qrsig), ts: Date.now(), state: 'wait', cookie: '', uin: ''
  });
  return {
    sid,
    img: 'data:image/png;base64,' + res.body.toString('base64'),
    tip: '用手机 QQ 扫一扫（不要长按识别）'
  };
}

async function qqQrCheck(sid) {
  const s = QQ_SESSIONS.get(sid);
  if (!s) return { state: 'expired', note: '会话不存在，请重新生成' };
  if (s.state === 'ok') return { state: 'ok', cookie: s.cookie, uin: s.uin };
  if (Date.now() - s.ts > 180000) { QQ_SESSIONS.delete(sid); return { state: 'expired' }; }

  const u = 'https://ssl.ptlogin2.qq.com/ptqrlogin?u1=' + encodeURIComponent('https://graph.qq.com/oauth2.0/login_jump') +
    '&ptqrtoken=' + s.token + '&ptredirect=0&h=1&t=1&g=1&from_ui=1&ptlang=2052' +
    '&action=0-0-' + Date.now() + '&js_ver=10233&js_type=1&login_sig=&pt_uistyle=40' +
    '&aid=716027609&daid=383&pt_3rd_aid=100497308&';
  const res = await rawRequest(u, { jar: s.jar, ua: UA_IPHONE, headers: { Referer: 'https://y.qq.com/' } });
  const txt = res.text || '';
  const m = txt.match(/ptuiCB\('(\d+)','(\d+)','([^']*)','(\d+)','([^']*)'/);
  if (!m) return { state: 'wait' };
  const code = m[1], redirect = m[3], msg = m[5] || '';

  if (code === '66' || code === '65') return { state: 'wait' };          // 未扫描 / 已失效待刷新
  if (code === '67') return { state: 'scanned' };                        // 已扫描待确认
  if (code === '68') return { state: 'expired' };                        // 取消

  if (code === '0') {
    // 扫码成功：顺着跳转把 y.qq.com 的 Cookie 拿全（qm_keyst 是关键）
    const jar = makeJar();
    jar.add(res.headers['set-cookie']);
    try {
      await follow(redirect, { jar, ua: UA_IPHONE, max: 12 });
      if (!jar.has('qm_keyst')) {
        // 再补一次登录态交换
        const surl = encodeURIComponent('https://y.qq.com/portal/profile.html');
        await follow('https://y.qq.com/portal/wx_redirect.html?login_type=1&surl=' + surl, { jar, ua: UA_PC, max: 6 });
      }
    } catch (e) { /* 跳转链失败也把已有 Cookie 交出去 */ }
    const dump = jar.dump();
    const ck = Object.keys(dump).map((k) => k + '=' + dump[k]).join('; ');
    const uin = dump.uin || dump.p_uin || dump.wxuin || '';
    s.cookie = ck;
    s.uin = String(uin || '').replace(/\D/g, '');
    s.state = 'ok';
    if (!dump.qm_keyst) {
      return { state: 'ok', cookie: ck, uin: s.uin, warn: '未拿到 qm_keyst，播放可能仍受限，可用 Cookie 粘贴补登' };
    }
    return { state: 'ok', cookie: ck, uin: s.uin };
  }
  return { state: 'wait', msg };
}

/* ------------------------------------------------------------------ */
/* 微信扫码登录（需 AppID / AppSecret）                                  */
/* ------------------------------------------------------------------ */
const WX_SESSIONS = new Map();

function wxPublicBase(req) {
  if (CONF.publicUrl) return CONF.publicUrl.replace(/\/+$/, '');
  const host = (req.headers.host || '').split(':')[0];
  return 'http://' + host + ':' + PORT;
}

function wxQrCreate(req) {
  if (!CONF.wxAppId || !CONF.wxAppSecret) {
    const s = new Error('未配置微信 AppID / AppSecret（relay/config.json）');
    s.code = 400; throw s;
  }
  const sid = crypto.randomBytes(8).toString('hex');
  const redirect = wxPublicBase(req) + '/api/wx/callback?sid=' + sid;
  const url = 'https://open.weixin.qq.com/connect/qrconnect?appid=' + encodeURIComponent(CONF.wxAppId) +
    '&redirect_uri=' + encodeURIComponent(redirect) +
    '&response_type=code&scope=snsapi_login&state=' + sid + '#wechat_redirect';
  WX_SESSIONS.set(sid, { ts: Date.now(), state: 'wait', user: null });
  return { sid, url, img: 'https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=' + encodeURIComponent(url) };
}

async function wxCallback(sid, code) {
  const s = WX_SESSIONS.get(sid);
  if (!s || !code) return { ok: false };
  const tk = await getJSON('https://api.weixin.qq.com/sns/oauth2/access_token?appid=' + CONF.wxAppId +
    '&secret=' + CONF.wxAppSecret + '&code=' + code + '&grant_type=authorization_code');
  if (!tk || !tk.access_token) return { ok: false, err: tk };
  const info = await getJSON('https://api.weixin.qq.com/sns/userinfo?access_token=' + tk.access_token + '&openid=' + tk.openid);
  s.state = 'ok';
  s.user = { nickname: info.nickname, avatar: info.headimgurl, openid: tk.openid, uid: 'wx_' + tk.openid };
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* 社区存储                                                            */
/* ------------------------------------------------------------------ */
const COMM_FILE = path.join(DATA_DIR, 'comm.json');
function commRead() {
  try { return JSON.parse(fs.readFileSync(COMM_FILE, 'utf8')); } catch (e) { return []; }
}
function commWrite(list) {
  try { fs.writeFileSync(COMM_FILE, JSON.stringify(list.slice(0, 500), null, 2)); } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* 静态文件                                                            */
/* ------------------------------------------------------------------ */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg'
};

function serveStatic(req, res, pathname) {
  let p = decodeURIComponent(pathname);
  if (p === '/' || p === '') p = '/index.html';
  const file = path.join(ROOT, path.normalize(p).replace(/^(\.\.[\/\\])+/, ''));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 / 文件不存在');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(file).pipe(res);
  });
}

function json(res, obj, status) {
  const body = JSON.stringify(obj);
  res.writeHead(status || 200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

/* ------------------------------------------------------------------ */
/* 路由                                                                */
/* ------------------------------------------------------------------ */
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const p = u.pathname;
  const q = u.searchParams;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
    });
    return res.end();
  }

  try {
    if (p === '/api/ping') {
      return json(res, { ok: true, name: 'liutiyun-relay', ts: Date.now(), netease: CONF.netease, wx: !!CONF.wxAppId });
    }

    /* --- 网易云代理： /api/ncm/xxx --- */
    if (p.startsWith('/api/ncm/')) {
      const r = await ncmProxy(p.replace('/api/ncm', ''), u.search);
      res.writeHead(r.status, { 'Content-Type': r.type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
      return res.end(r.body);
    }

    /* --- QQ --- */
    if (p === '/api/qq/search') {
      return json(res, await qqSearch(q.get('k') || '', Number(q.get('n') || 40)));
    }
    if (p === '/api/qq/lyric') {
      return json(res, await qqLyric(q.get('id') || ''));
    }
    if (p === '/api/qq/url') {
      const r = await qqUrl(q.get('mid') || q.get('id'), q.get('ck') || '', q.get('uin') || '0');
      return json(res, r);
    }
    if (p === '/api/qq/qr') {
      return json(res, await qqQrCreate());
    }
    if (p === '/api/qq/check') {
      return json(res, await qqQrCheck(q.get('sid') || ''));
    }

    /* --- 微信 --- */
    if (p === '/api/wx/qr') {
      return json(res, wxQrCreate(req));
    }
    if (p === '/api/wx/callback') {
      const r = await wxCallback(q.get('sid') || q.get('state') || '', q.get('code') || '');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<meta name="viewport" content="width=device-width"><div style="font:15px -apple-system;padding:40px;text-align:center">' +
        (r.ok ? '微信登录成功，可以回到流体云继续了 ✅' : '微信授权失败，请重试') + '</div>');
    }
    if (p === '/api/wx/check') {
      const s = WX_SESSIONS.get(q.get('sid') || '');
      if (!s) return json(res, { state: 'expired' });
      if (s.state === 'ok') return json(res, { state: 'ok', user: s.user });
      return json(res, { state: Date.now() - s.ts > 300000 ? 'expired' : 'wait' });
    }

    /* --- 社区 --- */
    if (p === '/api/comm/list') {
      return json(res, { posts: commRead() });
    }
    if (p === '/api/comm/post' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 200000) req.destroy(); });
      req.on('end', () => {
        try {
          const post = JSON.parse(body || '{}');
          if (!post.id || !post.text) return json(res, { ok: false, err: 'bad post' }, 400);
          const list = commRead();
          list.unshift(Object.assign({ ts: Date.now(), likes: 0 }, post));
          commWrite(list);
          json(res, { ok: true });
        } catch (e) { json(res, { ok: false, err: e.message }, 400); }
      });
      return;
    }
    if (p === '/api/comm/del' && req.method === 'POST') {
      const id = q.get('id');
      commWrite(commRead().filter((x) => x.id !== id));
      return json(res, { ok: true });
    }
    if (p === '/api/comm/like' && req.method === 'POST') {
      const id = q.get('id');
      const list = commRead().map((x) => x.id === id ? Object.assign(x, { likes: (x.likes || 0) + 1 }) : x);
      commWrite(list);
      return json(res, { ok: true });
    }

    if (p.startsWith('/api/')) return json(res, { ok: false, err: 'unknown api' }, 404);

    /* --- 静态 --- */
    serveStatic(req, res, p);
  } catch (e) {
    json(res, { ok: false, err: e.message || 'server error' }, e.code === 400 ? 400 : 500);
  }
});

server.listen(PORT, HOST, () => {
  console.log('\n  流体云音乐 · 自建服务已启动\n');
  console.log('  本机：   http://localhost:' + PORT);
  const nets = os.networkInterfaces();
  Object.keys(nets).forEach((name) => {
    (nets[name] || []).forEach((n) => {
      if (n.family === 'IPv4' && !n.internal) console.log('  局域网： http://' + n.address + ':' + PORT + '   (' + name + ')');
    });
  });
  console.log('\n  网易云 API：' + CONF.netease);
  console.log('  QQ 元数据： ' + CONF.qqMeta);
  console.log('  微信登录：  ' + (CONF.wxAppId ? '已配置 ' + CONF.wxAppId : '未配置（relay/config.json 填 wxAppId / wxAppSecret）'));
  console.log('\n  手机连同一 WiFi，用上面的局域网地址打开即可。\n');
});

server.on('error', (e) => {
  console.error('启动失败：' + e.message);
  if (e.code === 'EADDRINUSE') console.error('端口被占用，换一个：PORT=8090 node server.js');
  process.exit(1);
});
