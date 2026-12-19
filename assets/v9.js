/* ============================================================
   流体云 V9 · 封面取色动态主题
   监听切歌 -> 提取封面主色 -> 注入 --v9-* 变量。
   只驱动浏览框架（v9.css 作用域），不触碰全屏播放器配色。
   取色失败（跨域/无封面）时用歌名哈希生成稳定色相。
   ============================================================ */
(function () {
  'use strict';

  var root = document.documentElement;
  var KEY = 'v9.hue';
  var lastHue = null;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    s = clamp(s, 0, 1); l = clamp(l, 0, 1);
    if (s === 0) { var q = Math.round(l * 255); return [q, q, q]; }
    function hue2rgb(p, q, t) {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    var p = 2 * l - q;
    return [
      Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
      Math.round(hue2rgb(p, q, h) * 255),
      Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
    ];
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    var h = 0, s = 0, l = (mx + mn) / 2;
    var d = mx - mn;
    if (d !== 0) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      switch (mx) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        default: h = (r - g) / d + 4;
      }
      h *= 60;
    }
    return [h, s, l];
  }

  function hashHue(str) {
    var h = 0;
    str = String(str || 'liuti');
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
    return h;
  }

  function isLight() {
    return root.getAttribute('data-theme') === 'light';
  }

  function applyHue(h, animate) {
    h = ((h % 360) + 360) % 360;
    lastHue = h;
    try { localStorage.setItem(KEY, String(Math.round(h))); } catch (e) {}

    var light = isLight();
    var sat = light ? 0.66 : 0.72;
    var la = light ? 0.50 : 0.62;   // 主色亮度
    var lb = light ? 0.46 : 0.58;   // 辅色亮度
    var h2 = (h + 42) % 360;

    var a = hslToRgb(h, sat, la);
    var b = hslToRgb(h2, sat, lb);

    root.style.setProperty('--v9-h', Math.round(h));
    root.style.setProperty('--v9-a', 'hsl(' + h.toFixed(1) + ' ' + Math.round(sat * 100) + '% ' + Math.round(la * 100) + '%)');
    root.style.setProperty('--v9-b', 'hsl(' + h2.toFixed(1) + ' ' + Math.round(sat * 100) + '% ' + Math.round(lb * 100) + '%)');
    root.style.setProperty('--v9-ar', a.join(','));
    root.style.setProperty('--v9-br', b.join(','));
    root.style.setProperty('--v9-soft', 'hsla(' + h.toFixed(1) + ',80%,62%,' + (light ? '.13' : '.16') + ')');
    root.style.setProperty('--v9-glow', 'hsla(' + h.toFixed(1) + ',85%,62%,' + (light ? '.28' : '.42') + ')');

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', light ? '#f3f4f9' : 'hsl(' + h.toFixed(1) + ' 42% 7%)');

    if (animate) {
      var au = document.querySelector('.aurora');
      if (au && au.animate) {
        try { au.animate([{ opacity: .28 }, { opacity: .55 }], { duration: 760, easing: 'cubic-bezier(.22,.8,.28,1)' }); } catch (e) {}
      }
    }
  }

  /* 从封面像素里挑“彩色且不太亮/不太暗”的加权平均色 */
  function pickHue(img) {
    var n = 24, c = document.createElement('canvas');
    c.width = n; c.height = n;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, n, n);
    var d;
    try { d = x.getImageData(0, 0, n, n).data; } catch (e) { return null; }

    var wr = 0, wg = 0, wb = 0, wsum = 0;
    var ar = 0, ag = 0, ab = 0, k = 0;
    for (var i = 0; i < d.length; i += 4) {
      var R = d[i], G = d[i + 1], B = d[i + 2];
      ar += R; ag += G; ab += B; k++;
      var hsl = rgbToHsl(R, G, B);
      var sat = hsl[1], li = hsl[2];
      // 饱和度高、亮度居中的像素权重最大；避开白/黑/灰
      var w = sat * (1 - Math.abs(li - 0.55) * 1.5);
      w = Math.max(0, w);
      if (w > 0.02) {
        wr += R * w; wg += G * w; wb += B * w; wsum += w;
      }
    }
    var rgb;
    if (wsum > 8) {
      rgb = [wr / wsum, wg / wsum, wb / wsum];
    } else {
      rgb = [ar / k, ag / k, ab / k];
    }
    var hsl2 = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    // 近乎灰色的封面：用平均亮度决定一个偏冷/暖的色相，避免脏灰
    if (hsl2[1] < 0.12) {
      return hsl2[2] > 0.5 ? 228 : 232;
    }
    return hsl2[0];
  }

  function loadImage(url, useCors) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      if (useCors) img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = reject;
      img.src = url;
    });
  }

  function extractHue(song) {
    var url = song && song.cover;
    var fallback = hashHue((song && (song.name + (song.artist || ''))) || 'liuti');
    if (!url) return Promise.resolve(fallback);

    var tries = [{ u: url, cors: true }];
    try {
      if (window.App && App.relay && App.relay()) {
        tries.push({ u: App.relay() + '/api/img?u=' + encodeURIComponent(url), cors: true });
      }
    } catch (e) {}

    return tries.reduce(function (p, t) {
      return p.catch(function () {
        return loadImage(t.u, t.cors).then(function (img) {
          var h = pickHue(img);
          if (h == null) throw new Error('tainted');
          return h;
        });
      });
    }, Promise.reject()).catch(function () { return fallback; });
  }

  var lastKey = '';
  function onSong(s) {
    if (!s) return;
    var key = String(s.id || '') + '|' + (s.cover || '') + '|' + s.name;
    if (key === lastKey) return;
    lastKey = key;
    extractHue(s).then(function (h) { applyHue(h, true); });
  }

  function init() {
    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    applyHue(saved != null ? Number(saved) : 232, false);

    // 主题明暗切换时按当前色相重算亮度
    var mo = new MutationObserver(function () { if (lastHue != null) applyHue(lastHue, false); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    function bindApp() {
      if (window.App && App.on) {
        App.on('song', onSong);
        try { var cur = App.current && App.current(); if (cur) onSong(cur); } catch (e) {}
      } else {
        setTimeout(bindApp, 300);
      }
    }
    bindApp();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.V9Theme = { apply: function (h) { applyHue(h, true); }, hue: function () { return lastHue; } };
})();
