#!/usr/bin/env node
/**
 * 流体云音乐 · 后端服务（零依赖 Node，>=18）
 * ------------------------------------------------------------
 *  1. 账号系统：注册 / 登录 / 会话（scrypt 加盐，token 鉴权）
 *  2. 社区：全用户共享的帖子流、发歌、点赞、删除
 *  3. 音乐：网易云 API 代理、QQ 搜索/歌词/取流、QQ 扫码登录
 *  4. 静态站点：把前端挂到 0.0.0.0，局域网手机直接访问
 *
 * 启动： node server.js              默认 0.0.0.0:8088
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
const RELAY_VER = '3.3.5';
const CONF_PATH = path.join(__dirname, 'config.json');
let CONF = { port: 8088, host: '0.0.0.0', netease: 'https://zm.wwoyun.cn', qqMeta: 'https://api.vkeys.cn' };
try { Object.assign(CONF, JSON.parse(fs.readFileSync(CONF_PATH, 'utf8'))); } catch (e) {}
if (process.env.NETEASE) CONF.netease = process.env.NETEASE;
if (process.env.QQ_META) CONF.qqMeta = process.env.QQ_META;
const PORT = Number(process.env.PORT || CONF.port || 8088);
const HOST = process.env.HOST || CONF.host || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const UA_PC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

/* ================================================================== */
/* 简易持久化                                                          */
/* ================================================================== */
function store(file, initial) {
  const p = path.join(DATA_DIR, file);
  let data = initial;
  try { data = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {}
  let timer = null;
  return {
    get data() { return data; },
    set(v) { data = v; schedule(); },
    flush() {
      try { fs.writeFileSync(p, JSON.stringify(data, null, 1)); } catch (e) {}
    }
  };
  function schedule() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; try { fs.writeFileSync(p, JSON.stringify(data, null, 1)); } catch (e) {} }, 400);
  }
}
const USERS = store('users.json', { users: [] });
const POSTS = store('posts.json', { posts: [] });
const SESS = store('sessions.json', { tokens: {} });

/* 旧版单文件社区数据迁移 */
try {
  const legacy = path.join(DATA_DIR, 'comm.json');
  if (fs.existsSync(legacy) && !POSTS.data.posts.length) {
    const arr = JSON.parse(fs.readFileSync(legacy, 'utf8'));
    if (Array.isArray(arr) && arr.length) {
      POSTS.set({ posts: arr.map((p) => ({ id: p.id, uid: p.uid || 'legacy', name: p.name || '匿名', text: p.text, song: p.song || null, ts: p.ts || Date.now(), likes: [] })) });
      console.log('已迁移旧社区数据 ' + arr.length + ' 条');
    }
  }
} catch (e) {}

/* ================================================================== */
/* 账号                                                               */
/* ================================================================== */
const uid = () => crypto.randomBytes(6).toString('hex');
const hashPwd = (pwd, salt) => crypto.scryptSync(String(pwd), salt, 32).toString('hex');
const PALETTE = ['#7280ff', '#3fd8c9', '#ff8f6b', '#b06bff', '#4fc3f7', '#ffb44f', '#f06292'];

function findUserByName(name) {
  return USERS.data.users.find((u) => u.username.toLowerCase() === String(name || '').toLowerCase());
}
function publicUser(u) {
  return { id: u.id, username: u.username, nickname: u.nickname, color: u.color, createdAt: u.createdAt };
}
function issueToken(user) {
  const token = crypto.randomBytes(24).toString('hex');
  const tokens = SESS.data.tokens;
  tokens[token] = { uid: user.id, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 };
  SESS.set({ tokens });
  return token;
}
function authUser(req) {
  const h = req.headers.authorization || '';
  const token = h.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const t = SESS.data.tokens[token];
  if (!t) return null;
  if (t.exp < Date.now()) { delete SESS.data.tokens[token]; return null; }
  const u = USERS.data.users.find((x) => x.id === t.uid);
  return u ? { user: u, token } : null;
}

function register(body) {
  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  const nickname = String(body.nickname || '').trim() || username;
  if (!/^[A-Za-z0-9_]{2,20}$/.test(username)) throw httpErr(400, '账号 2–20 位，只能是字母、数字、下划线');
  if (password.length < 6) throw httpErr(400, '密码至少 6 位');
  if (findUserByName(username)) throw httpErr(409, '这个账号已被注册');
  const salt = crypto.randomBytes(8).toString('hex');
  const user = {
    id: uid(), username, nickname: nickname.slice(0, 20), salt,
    hash: hashPwd(password, salt), color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
    createdAt: Date.now()
  };
  USERS.set({ users: USERS.data.users.concat(user) });
  return { token: issueToken(user), user: publicUser(user) };
}
function login(body) {
  const u = findUserByName(body.username);
  if (!u) throw httpErr(400, '账号不存在');
  if (hashPwd(String(body.password || ''), u.salt) !== u.hash) throw httpErr(400, '密码不对');
  return { token: issueToken(u), user: publicUser(u) };
}

/* ================================================================== */
/* 社区                                                               */
/* ================================================================== */
function postOut(p, me) {
  const u = USERS.data.users.find((x) => x.id === p.uid);
  const likes = Array.isArray(p.likes) ? p.likes : [];
  return {
    id: p.id, uid: p.uid,
    name: (u && u.nickname) || p.name || '匿名',
    color: (u && u.color) || '#7280ff',
    text: p.text, song: p.song || null, ts: p.ts,
    likes: likes.length,
    liked: me ? likes.indexOf(me.id) > -1 : false,
    mine: me ? me.id === p.uid : false
  };
}

/* ================================================================== */
/* 通用请求                                                            */
/* ================================================================== */
function httpErr(code, msg) { const e = new Error(msg); e.code = code; return e; }

function rawRequest(urlStr, opt) {
  opt = opt || {};
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(urlStr); } catch (e) { return reject(e); }
    const lib = u.protocol === 'http:' ? http : https;
    const headers = Object.assign({
      'User-Agent': opt.ua || UA_PC, Accept: '*/*', 'Accept-Language': 'zh-CN,zh;q=0.9'
    }, opt.headers || {});
    if (opt.jar) { const ck = opt.jar.header(); if (ck) headers.Cookie = ck; }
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
    req.setTimeout(opt.timeout || 20000, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (opt.body) req.write(opt.body);
    req.end();
  });
}
function makeJar() {
  const map = new Map();
  return {
    add(sc) {
      if (!sc) return;
      (Array.isArray(sc) ? sc : [sc]).forEach((line) => {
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
  return { status: 508, headers: {}, body: Buffer.from(''), text: '' };
}
async function getJSON(url, opt) {
  const r = await rawRequest(url, opt);
  try { return JSON.parse(r.text); } catch (e) { throw new Error('上游返回非 JSON'); }
}
function qs(url) { return new URL(url, 'http://x').searchParams; }

/* ================================================================== */
/* 音乐接口                                                            */
/* ================================================================== */
async function ncmProxy(pathname, query) {
  const base = (CONF.netease || '').replace(/\/+$/, '');
  const r = await rawRequest(base + pathname + (query || ''), { ua: UA_PC, timeout: 20000 });
  return { status: r.status, type: r.headers['content-type'] || 'application/json; charset=utf-8', body: r.body };
}
function parseInterval(s) {
  const m = String(s || '').match(/(\d+)\s*分\s*(\d+)?\s*秒/);
  if (m) return Number(m[1]) * 60 + Number(m[2] || 0);
  if (/^\d+$/.test(String(s || ''))) return Number(s);
  return 0;
}
async function qqSearch(k, n) {
  const base = (CONF.qqMeta || 'https://api.vkeys.cn').replace(/\/+$/, '');
  const j = await getJSON(base + '/v2/music/tencent?word=' + encodeURIComponent(k) + '&num=' + (n || 40) + '&page=1');
  if (j.code !== 200 || !j.data) throw new Error(j.message || 'QQ 搜索失败');
  return {
    songs: j.data.map((x) => ({
      id: x.id, mid: x.mid, name: x.song, artist: x.singer, album: x.album,
      cover: x.cover, interval: x.interval, dur: parseInterval(x.interval), pay: x.pay
    }))
  };
}
function qqLyric(id) {
  const base = (CONF.qqMeta || 'https://api.vkeys.cn').replace(/\/+$/, '');
  return getJSON(base + '/v2/music/tencent/lyric?id=' + encodeURIComponent(id));
}
async function qqUrl(mid, cookie, uin) {
  const logged = !!(cookie && /qm_keyst=|uin=o?\d+/.test(cookie));
  let u = String(uin || '').replace(/\D/g, '');
  if (!u && cookie) {
    const m = String(cookie).match(/uin=o?(\d+)/);
    if (m) u = m[1];
  }
  const body = JSON.stringify({
    req_0: {
      module: 'vkey.GetVkeyServer', method: 'CgiGetVkey',
      param: { guid: String(Date.now() % 10000000000), songmid: [mid], songtype: [0], uin: u || '0', loginflag: 1, platform: '20' }
    },
    comm: { uin: Number(u) || 0, format: 'json', ct: 24, cv: 0 }
  });
  const headers = { 'User-Agent': UA_PC, Referer: 'https://y.qq.com/' };
  if (cookie) headers.Cookie = cookie;
  const j = await getJSON('https://u.y.qq.com/cgi-bin/musicu.fcg?format=json&data=' + encodeURIComponent(body), { headers });
  const d = (j.req_0 && j.req_0.data) || {};
  const info = (d.midurlinfo || [])[0] || {};
  const sip = (d.sip || [])[0] || '';
  const httpsify = (u) => String(u || '').replace(/^http:\/\//, 'https://');
  if (info.purl) {
    return { url: httpsify(sip + info.purl), trial: false, cap: 0, logged, vip: true, note: '' };
  }
  const test = d.testfilewifi || d.testfile || '';
  if (test) {
    return {
      url: httpsify(sip + test), trial: true, cap: 30, logged, vip: false,
      note: logged ? '这个账号没有该曲目的完整权限（会员专享），先试听 30 秒' : '未登录：VIP 曲目试听 30 秒'
    };
  }
  return {
    url: '', trial: false, cap: 0, logged, vip: false,
    note: logged ? '没有可用地址（版权或会员限制）' : '未登录且无试听文件，请登录 QQ 音乐'
  };
}

/* QQ 扫码 */
const QQ_SESSIONS = new Map();
function hash33(t) { let e = 0; for (let i = 0; i < t.length; i++) e += (e << 5) + t.charCodeAt(i); return e & 0x7fffffff; }

async function qqQrCreate() {
  const jar = makeJar();
  const url = 'https://ssl.ptlogin2.qq.com/ptqrshow?appid=716027609&e=2&l=M&s=3&d=72&v=4&t=' + (Date.now() / 1000) + '&daid=383&pt_3rd_aid=100497308';
  const res = await rawRequest(url, { jar, ua: UA_IPHONE, headers: { Referer: 'https://y.qq.com/' } });
  if (res.status !== 200 || !res.body.length) throw new Error('QQ 二维码接口无响应');
  const qrsig = jar.get('qrsig');
  if (!qrsig) throw new Error('没有拿到 qrsig');
  const sid = crypto.randomBytes(8).toString('hex');
  QQ_SESSIONS.set(sid, { jar, qrsig, token: hash33(qrsig), ts: Date.now(), state: 'wait', cookie: '', uin: '' });
  return { sid, img: 'data:image/png;base64,' + res.body.toString('base64'), tip: '用另一台手机的 QQ「扫一扫」摄像头扫描' };
}

async function qqQrCheck(sid) {
  const s = QQ_SESSIONS.get(sid);
  if (!s) return { state: 'expired', note: '会话不存在，请重新生成' };
  if (s.state === 'ok') return { state: 'ok', cookie: s.cookie, uin: s.uin };
  if (Date.now() - s.ts > 180000) { QQ_SESSIONS.delete(sid); return { state: 'expired' }; }
  const u = 'https://ssl.ptlogin2.qq.com/ptqrlogin?u1=' + encodeURIComponent('https://graph.qq.com/oauth2.0/login_jump') +
    '&ptqrtoken=' + s.token + '&ptredirect=0&h=1&t=1&g=1&from_ui=1&ptlang=2052&action=0-0-' + Date.now() +
    '&js_ver=10233&js_type=1&login_sig=&pt_uistyle=40&aid=716027609&daid=383&pt_3rd_aid=100497308&';
  const res = await rawRequest(u, { jar: s.jar, ua: UA_IPHONE, headers: { Referer: 'https://y.qq.com/' } });
  const m = (res.text || '').match(/ptuiCB\('(\d+)','(\d+)','([^']*)','(\d+)','([^']*)'/);
  if (!m) return { state: 'wait' };
  const code = m[1], redirect = m[3];
  if (code === '66' || code === '65') return { state: 'wait' };
  if (code === '67') return { state: 'scanned' };
  if (code === '68') return { state: 'expired' };
  if (code === '0') {
    const jar = makeJar();
    jar.add(res.headers['set-cookie']);
    try {
      await follow(redirect, { jar, ua: UA_IPHONE, max: 12 });
      if (!jar.has('qm_keyst')) {
        await follow('https://y.qq.com/portal/wx_redirect.html?login_type=1&surl=' + encodeURIComponent('https://y.qq.com/portal/profile.html'), { jar, ua: UA_PC, max: 6 });
      }
    } catch (e) {}
    const dump = jar.dump();
    s.cookie = Object.keys(dump).map((k) => k + '=' + dump[k]).join('; ');
    s.uin = String(dump.uin || dump.p_uin || '').replace(/\D/g, '');
    s.state = 'ok';
    return { state: 'ok', cookie: s.cookie, uin: s.uin, warn: dump.qm_keyst ? '' : '未拿到 qm_keyst，播放可能受限' };
  }
  return { state: 'wait' };
}

/* ================================================================== */
/* 静态资源                                                            */
/* ================================================================== */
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
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}


/* 封面等图片代理：QQ / 网易云 图床不给 CORS 头，前端 canvas 取色会被污染，这里中转一次 */
const IMG_HOSTS = /(^|\.)(y\.qq\.com|gtimg\.cn|qq\.com|music\.126\.net|126\.net|127\.net|doubanio\.com|vkeys\.cn)$/i;
const imgCache = new Map();
async function imgProxy(res, u) {
  let url;
  try { url = new URL(u); } catch { return json(res, { ok: false, err: 'bad url' }, 400); }
  if (!/^https?:$/.test(url.protocol) || !IMG_HOSTS.test(url.hostname)) return json(res, { ok: false, err: 'host not allowed' }, 403);
  const hit = imgCache.get(u);
  if (hit && Date.now() - hit.t < 6 * 3600e3) {
    res.writeHead(200, { 'Content-Type': hit.ct, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=86400' });
    return res.end(hit.buf);
  }
  try {
    const r = await fetch(url.href, { headers: { Referer: 'https://y.qq.com/', 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15' } });
    if (!r.ok) return json(res, { ok: false, err: 'upstream ' + r.status }, 502);
    const buf = Buffer.from(await r.arrayBuffer());
    const ct = r.headers.get('content-type') || 'image/jpeg';
    if (buf.length > 6e6) return json(res, { ok: false, err: 'too large' }, 413);
    imgCache.set(u, { t: Date.now(), buf, ct });
    if (imgCache.size > 300) imgCache.delete(imgCache.keys().next().value);
    res.writeHead(200, { 'Content-Type': ct, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=86400' });
    res.end(buf);
  } catch (e) {
    json(res, { ok: false, err: e.message }, 502);
  }
}

function json(res, obj, status) {
  res.writeHead(status || 200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}
function readBody(req, limit) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > (limit || 300000)) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch (e) { resolve({}); } });
  });
}

/* ================================================================== */
/* 路由                                                                */
/* ================================================================== */
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const p = u.pathname, q = u.searchParams;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
    });
    return res.end();
  }

  try {
    if (p === '/api/ver') return json(res, { ok: true, name: 'liutiyun-relay', ver: RELAY_VER, features: ['ping', 'auth', 'comm', 'ncm', 'qq', 'qqqr', 'img'] });
    if (p === '/api/ping') {
      return json(res, { ok: true, name: 'liutiyun-backend', version: RELAY_VER, ts: Date.now(), users: USERS.data.users.length, posts: POSTS.data.posts.length });
    }

    /* ---- 账号 ---- */
    if (p === '/api/auth/register' && req.method === 'POST') return json(res, register(await readBody(req)));
    if (p === '/api/auth/login' && req.method === 'POST') return json(res, login(await readBody(req)));
    if (p === '/api/auth/me') {
      const a = authUser(req);
      if (!a) throw httpErr(401, '未登录');
      return json(res, { user: publicUser(a.user) });
    }
    if (p === '/api/auth/logout' && req.method === 'POST') {
      const a = authUser(req);
      if (a) { const t = SESS.data.tokens; delete t[a.token]; SESS.set({ tokens: t }); }
      return json(res, { ok: true });
    }

    /* ---- 社区 ---- */
    if (p === '/api/comm/list') {
      const a = authUser(req);
      const limit = Math.min(Number(q.get('limit') || 60), 200);
      const posts = POSTS.data.posts.slice().sort((x, y) => y.ts - x.ts).slice(0, limit).map((x) => postOut(x, a && a.user));
      return json(res, { posts, total: POSTS.data.posts.length });
    }
    if (p === '/api/comm/post' && req.method === 'POST') {
      const a = authUser(req);
      if (!a) throw httpErr(401, '请先登录');
      const b = await readBody(req);
      const text = String(b.text || '').trim().slice(0, 500);
      if (!text) throw httpErr(400, '内容不能为空');
      const post = {
        id: 'p' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'),
        uid: a.user.id, text, song: b.song || null, ts: Date.now(), likes: []
      };
      POSTS.set({ posts: POSTS.data.posts.concat(post).slice(-2000) });
      return json(res, { post: postOut(post, a.user) });
    }
    if (p === '/api/comm/like' && req.method === 'POST') {
      const a = authUser(req);
      if (!a) throw httpErr(401, '请先登录');
      const b = await readBody(req);
      const list = POSTS.data.posts.map((x) => {
        if (x.id !== b.id) return x;
        const likes = Array.isArray(x.likes) ? x.likes : [];
        const i = likes.indexOf(a.user.id);
        if (i > -1) likes.splice(i, 1); else likes.push(a.user.id);
        return Object.assign({}, x, { likes });
      });
      POSTS.set({ posts: list });
      const hit = list.find((x) => x.id === b.id);
      return json(res, { post: hit ? postOut(hit, a.user) : null });
    }
    if (p === '/api/comm/del' && req.method === 'POST') {
      const a = authUser(req);
      if (!a) throw httpErr(401, '请先登录');
      const b = await readBody(req);
      const target = POSTS.data.posts.find((x) => x.id === b.id);
      if (!target) throw httpErr(404, '帖子不存在');
      if (target.uid !== a.user.id) throw httpErr(403, '只能删自己的');
      POSTS.set({ posts: POSTS.data.posts.filter((x) => x.id !== b.id) });
      return json(res, { ok: true });
    }

    /* ---- 网易云代理 ---- */
    if (p === '/api/img') return await imgProxy(res, q.get('u') || '');
    if (p.startsWith('/api/ncm/')) {
      const r = await ncmProxy(p.replace('/api/ncm', ''), u.search);
      res.writeHead(r.status, { 'Content-Type': r.type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
      return res.end(r.body);
    }

    /* ---- QQ ---- */
    if (p === '/api/qq/search') return json(res, await qqSearch(q.get('k') || '', Number(q.get('n') || 40)));
    if (p === '/api/qq/lyric') return json(res, await qqLyric(q.get('id') || ''));
    if (p === '/api/qq/url') {
      const ck = q.get('ck') || (req.headers.cookie || '');
      return json(res, await qqUrl(q.get('mid') || q.get('id'), ck, q.get('uin') || '0'));
    }
    if (p === '/api/qq/qr') return json(res, await qqQrCreate());
    if (p === '/api/qq/check') return json(res, await qqQrCheck(q.get('sid') || ''));

    if (p.startsWith('/api/')) return json(res, { ok: false, err: 'unknown api' }, 404);

    serveStatic(req, res, p);
  } catch (e) {
    json(res, { ok: false, err: e.message || 'server error' }, e.code || 500);
  }
});

server.listen(PORT, HOST, () => {
  console.log('\n  流体云音乐 · 后端已启动 (v3.2)\n');
  console.log('  本机：   http://localhost:' + PORT);
  const nets = os.networkInterfaces();
  Object.keys(nets).forEach((name) => {
    (nets[name] || []).forEach((n) => {
      if (n.family === 'IPv4' && !n.internal) console.log('  局域网： http://' + n.address + ':' + PORT + '   (' + name + ')');
    });
  });
  console.log('\n  账号：' + USERS.data.users.length + ' 个 · 帖子：' + POSTS.data.posts.length + ' 条');
  console.log('  网易云 API：' + CONF.netease);
  console.log('  QQ 元数据： ' + CONF.qqMeta + '\n');
});

server.on('error', (e) => {
  console.error('启动失败：' + e.message);
  if (e.code === 'EADDRINUSE') console.error('端口被占用：PORT=8090 node server.js');
  process.exit(1);
});

process.on('SIGINT', () => { USERS.flush(); POSTS.flush(); SESS.flush(); process.exit(0); });
