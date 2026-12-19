/* 流体云 V8 开场：WebGL 液态球（液滴汇聚 → 成球 → 铺满屏幕 → 让位） */
(function () {
  var sp = document.getElementById('splash');
  if (!sp) return;
  if (sp.__v5done) return;
  sp.__v5done = false;

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
  var killed = false, raf = 0, t0 = 0;

  var cv = sp.querySelector('.b8-cv');
  var gl = null, prog = null, uni = {};
  var MAXW = 480;                       /* 内部渲染宽度上限：靠 CSS 放大，省 GPU */
  var W = 1, H = 1;

  var T = { conv: 820, form: 900, grow: 1520, full: 1980, end: 2360 };

  var VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}';

  var FRAG = [
    'precision highp float;',
    'uniform vec2 uRes; uniform float uT; uniform float uConv; uniform float uR;',
    'float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453123); }',
    'float vn(vec2 p){',
    '  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
    '  float a=h21(i), b=h21(i+vec2(1.0,0.0)), c=h21(i+vec2(0.0,1.0)), d=h21(i+vec2(1.0,1.0));',
    '  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);',
    '}',
    'float fbm(vec2 p){ float s=0.0, a=0.5;',
    '  for(int i=0;i<3;i++){ s += a*vn(p); p *= 2.07; a *= 0.5; } return s; }',
    'float field(vec2 p, float conv, float R){',
    '  float f = 0.0;',
    '  for(int i=0;i<6;i++){',
    '    float fi = float(i);',
    '    vec2 c = vec2(cos(fi*1.0472+0.55), sin(fi*1.0472+0.55)) * (conv*1.32);',
    '    float r = 0.070*conv;',
    '    f += (r*r) / max(dot(p-c, p-c), 0.0007);',
    '  }',
    '  f += (R*R) / max(dot(p,p), 0.0007);',
    '  return f - 1.0;',
    '}',
    'void main(){',
    '  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / min(uRes.x, uRes.y);',
    '  uv -= vec2(0.0, 0.150);',
    '  float t = uT;',
    '  vec2 wv = vec2(fbm(uv*1.8 + vec2(t*0.17, -t*0.10)),',
    '                 fbm(uv*1.8 + vec2(3.7 - t*0.12, 8.1 + t*0.09))) - 0.5;',
    '  vec2 q = uv + wv*0.055;',
    '  float m = field(q, uConv, uR);',
    '  vec2 g = q / max(uR, 0.02);',
    '  float nz = sqrt(max(0.0, 1.0 - dot(g, g)));',
    '  vec3 n = normalize(vec3(g.x, g.y, nz) + vec3(wv.x, wv.y, 0.0)*0.22);',
    '  float inside = smoothstep(-0.055, 0.135, m);',
    '  float fres = pow(1.0 - clamp(n.z, 0.0, 1.0), 1.9);',
    '  vec3 L = normalize(vec3(-0.42, 0.62, 0.72));',
    '  float diff = clamp(dot(n, L)*0.5 + 0.5, 0.0, 1.0);',
    '  float spec = pow(clamp(dot(reflect(-L, n), vec3(0.0,0.0,1.0)), 0.0, 1.0), 38.0);',
    '  float flow = fbm(q*2.4 + vec2(t*0.16, -t*0.13));',
    '  vec3 deep = vec3(0.075,0.105,0.400);',
    '  vec3 teal = vec3(0.045,0.520,0.520);',
    '  vec3 cC   = vec3(0.78,0.90,1.0);',
    '  float band = clamp(0.34 + (n.y*0.55 + n.x*0.30) + flow*0.55 - 0.18, 0.0, 1.0);',
    '  vec3 body = mix(deep, teal, band) * (0.55 + 0.65*diff);',
    '  body += cC * (fres*0.62 + spec*0.85);',
    '  vec3 col = vec3(0.010,0.014,0.028);',
    '  col += (vec3(0.30,0.36,0.95)*0.22 + vec3(0.10,0.60,0.55)*0.10) * clamp(1.0 - abs(m)*1.25, 0.0, 1.0) * 0.42;',
    '  col = mix(col, body, inside);',
    '  vec2 vg = gl_FragCoord.xy / uRes;',
    '  float big = smoothstep(0.28, 0.95, uR);',
    '  vec3 flood = mix(vec3(0.235,0.285,0.820), vec3(0.075,0.660,0.620), clamp(vg.x*0.55 + (1.0-vg.y)*0.30 + flow*0.45, 0.0, 1.0));',
    '  flood *= 0.82 + 0.30*flow;',
    '  col = mix(col, flood, big);',
    '  float vig = smoothstep(1.30, 0.22, length(vg - 0.5));',
    '  col *= 0.60 + 0.58*vig;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      try { console.warn('[boot]', gl.getShaderInfoLog(s)); } catch (e) {}
      return null;
    }
    return s;
  }

  function initGL() {
    if (!cv) return false;
    try {
      gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' })
        || cv.getContext('experimental-webgl', { alpha: false, antialias: false, depth: false });
    } catch (e) { gl = null; }
    if (!gl) return false;

    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!fs) fs = compile(gl.FRAGMENT_SHADER, FRAG.replace('highp', 'mediump'));
    if (!vs || !fs) return false;
    prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    uni.res = gl.getUniformLocation(prog, 'uRes');
    uni.t = gl.getUniformLocation(prog, 'uT');
    uni.conv = gl.getUniformLocation(prog, 'uConv');
    uni.r = gl.getUniformLocation(prog, 'uR');
    return true;
  }

  function size() {
    var w = sp.clientWidth || window.innerWidth;
    var h = sp.clientHeight || window.innerHeight;
    var scale = w > MAXW ? MAXW / w : 1;
    W = Math.max(2, Math.round(w * scale));
    H = Math.max(2, Math.round(h * scale));
    if (!gl) return;
    cv.width = W; cv.height = H;
    gl.viewport(0, 0, W, H);
  }

  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  function radiusAt(ms) {
    if (ms < T.form) return 0.045 + 0.128 * easeOut(clamp01(ms / T.form));
    if (ms < T.grow) return 0.173 + Math.sin((ms - T.form) / 470 * Math.PI * 2) * 0.0038;
    var p = clamp01((ms - T.grow) / (T.full - T.grow));
    return 0.173 + (3.30 - 0.173) * (p * p * p);
  }

  function draw(now) {
    if (killed) return;
    var ms = now - t0;
    var conv = 1 - easeOut(clamp01(ms / T.conv));
    gl.uniform2f(uni.res, W, H);
    gl.uniform1f(uni.t, ms / 1000);
    gl.uniform1f(uni.conv, conv);
    gl.uniform1f(uni.r, radiusAt(ms));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (ms >= T.grow && sp.className.indexOf('b8-go') < 0) sp.classList.add('b8-go');
    if (ms >= T.end) { finish(); return; }
    raf = requestAnimationFrame(draw);
  }

  function finish() {
    if (killed) return;
    killed = true;
    sp.__v5done = true;
    cancelAnimationFrame(raf);
    document.body.classList.add('b8-in');
    sp.classList.add('gone');
    try { sessionStorage.setItem('fc5.boot', '1'); } catch (e) {}
    setTimeout(function () {
      if (sp && sp.parentNode) sp.parentNode.removeChild(sp);
    }, 640);
  }

  function start() {
    var ok = !reduce && initGL();
    if (!ok) sp.classList.add('nogl');
    size();
    t0 = performance.now();

    if (ok) {
      cv.addEventListener('webglcontextlost', function (e) {
        e.preventDefault(); sp.classList.add('nogl'); finish();
      }, false);
      raf = requestAnimationFrame(draw);
    } else {
      setTimeout(finish, reduce ? 500 : 2200);
    }

    var sk = sp.querySelector('.b8-skip');
    if (sk) sk.addEventListener('click', function (e) { e.stopPropagation(); finish(); });
    sp.addEventListener('click', function (e) { if (e.target === sp) finish(); });
    setTimeout(function () { if (!killed) finish(); }, 4200);   /* 兜底 */

    window.addEventListener('resize', function () { if (!killed) size(); });
    window.addEventListener('orientationchange', function () { if (!killed) setTimeout(size, 220); });
  }

  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
