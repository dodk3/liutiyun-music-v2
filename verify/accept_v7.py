#!/usr/bin/env python3
# v7-wip 验收脚本：按交接文档第10节参数
import json, sys, time
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8099/"
OUT = "/home/user/Doubao/chats/38461158072826370/verify/shots"
report = {"errors": [], "checks": {}}

def run():
    with sync_playwright() as p:
        b = p.chromium.launch(
            executable_path="/usr/local/bin/chromium",
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
        )
        pg = b.new_page(viewport={"width": 414, "height": 896})
        pg.on("pageerror", lambda e: report["errors"].append("pageerror: " + str(e)))
        pg.on("console", lambda m: report["errors"].append("console." + m.type + ": " + m.text) if m.type == "error" else None)

        pg.goto(BASE, wait_until="networkidle", timeout=30000)
        pg.evaluate("document.documentElement.setAttribute('data-theme','dark')")
        time.sleep(3)
        pg.screenshot(path=f"{OUT}/01-home.png")

        # --- API 连通性 ---
        api = pg.evaluate("""async () => {
          const out = {};
          try { const pl = await App.topPlaylists(3); out.top = pl.slice(0,2); } catch(e){ out.topErr = String(e); }
          try { const ns = await App.newSongs(3); out.songs = ns.slice(0,2).map(s=>({name:s.name,artist:s.artist,src:s.src})); } catch(e){ out.songsErr = String(e); }
          out.relay = App.relay(); out.online = App.online();
          out.v7 = !!window.LiuV7;
          return out;
        }""")
        report["checks"]["api"] = api

        # --- 每日推荐节点 ---
        daily = pg.evaluate("""() => {
          const b = document.querySelector('#v7Daily');
          return b ? {exists:true, display:getComputedStyle(b).display, html:b.innerHTML.slice(0,200)} : {exists:false};
        }""")
        report["checks"]["daily"] = daily
        time.sleep(7)
        daily2 = pg.evaluate("""() => {
          const b = document.querySelector('#v7Daily');
          return b ? {display:getComputedStyle(b).display, text:b.innerText.slice(0,120)} : {exists:false};
        }""")
        report["checks"]["daily_after_wait"] = daily2
        pg.screenshot(path=f"{OUT}/02-home-daily.png")

        # --- 快捷键 L 循环模式（当前疑似 bug：数字 vs 字符串）---
        pg.evaluate("document.getElementById('player').classList.add('on')")
        time.sleep(0.5)
        before = pg.evaluate("App.S.loop")
        pg.keyboard.press("l")
        time.sleep(0.3)
        after1 = pg.evaluate("App.S.loop")
        pg.keyboard.press("l")
        time.sleep(0.3)
        after2 = pg.evaluate("App.S.loop")
        report["checks"]["loop_key"] = {"before": before, "after1": after1, "after2": after2}
        pg.screenshot(path=f"{OUT}/03-player.png")

        # --- 歌词版式：注入样例歌词验证 CSS ---
        pg.evaluate("""() => {
          const t = document.querySelector('#lyrTrack');
          if (!t) return 'no track';
          t.innerHTML = ['第一行歌词','The first line','第二行歌词在这里','Second line translation','第三行当前歌词','Current line','第四行已经远去','Past line'].map((x,i)=>{
            const cls = i===4?'on':(i<4?'past':'near');
            const sub = i%2===1 ? '<div class="content-sub">translation</div>':'';
            return `<div class="lrc-line ${cls}"><div class="content">${x}</div>${sub}</div>`;
          }).join('');
          return 'injected';
        }""")
        for mode, shot in [("poster","04-lyr-poster.png"), ("karaoke","05-lyr-karaoke.png"), ("center","06-lyr-center.png")]:
            pg.evaluate(f"LiuV7.Layout.set('{mode}')")
            time.sleep(0.4)
            pg.screenshot(path=f"{OUT}/{shot}")
        report["checks"]["lyr_attr"] = pg.evaluate("document.querySelector('#lyrTrack').getAttribute('data-lyt')")

        # --- 歌单分享卡：填充详情页样例后生成 ---
        share = pg.evaluate("""async () => {
          document.querySelector('#dtName').textContent = '我喜欢的音乐';
          document.querySelector('#dtCount').textContent = '128 首';
          document.querySelector('#dtArt').innerHTML = '<img src="data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22200%22><rect width=%22200%22 height=%22200%22 fill=%22%234455aa%22/></svg>">';
          document.querySelector('#dtList').innerHTML = [1,2,3,4,5].map(i=>
            `<div class="row"><div class="ri"><b>示例歌曲 ${i}</b><small>示例歌手 ${i}</small></div></div>`).join('');
          try { LiuV7.PlShare.open(); } catch(e){ return {err:String(e)}; }
          await new Promise(r=>setTimeout(r,800));
          const img = document.querySelector('#v7Share img');
          return {shown: !!document.querySelector('#v7Share.on'), imgLen: img ? img.src.length : 0,
                  imgHead: img ? img.src.slice(0,30) : ''};
        }""")
        report["checks"]["share"] = share
        time.sleep(0.5)
        pg.screenshot(path=f"{OUT}/07-share-card.png")

        # --- 真实播放尝试 ---
        play = pg.evaluate("""async () => {
          try {
            const ns = await App.newSongs(8);
            if (!ns.length) return {err:'no songs'};
            App.playList(ns, 0);
            await new Promise(r=>setTimeout(r,9000));
            const a = App.audio;
            return {paused:a.paused, t:a.currentTime, dur:a.duration, src:(a.src||'').slice(0,80),
                    note:(document.querySelector('#pNoteTxt')||{}).textContent,
                    loading: document.querySelector('#pLoad') ? getComputedStyle(document.querySelector('#pLoad')).display : null};
          } catch(e){ return {err:String(e)}; }
        }""")
        report["checks"]["playback"] = play
        pg.screenshot(path=f"{OUT}/08-playback.png")

        # --- SW ---
        time.sleep(2)
        sw = pg.evaluate("""async () => {
          if (!navigator.serviceWorker) return {sw:false};
          const reg = await navigator.serviceWorker.getRegistration();
          return {registered: !!reg, controller: !!(navigator.serviceWorker.controller)};
        }""")
        report["checks"]["sw"] = sw

        # --- 宽屏 ---
        pg.set_viewport_size({"width":1440,"height":900})
        time.sleep(1)
        pg.evaluate("document.getElementById('player').classList.remove('on')")
        time.sleep(0.5)
        pg.screenshot(path=f"{OUT}/09-wide-home.png")
        pg.evaluate("document.getElementById('player').classList.add('on')")
        time.sleep(0.5)
        pg.screenshot(path=f"{OUT}/10-wide-player.png")

        b.close()

run()
print(json.dumps(report, ensure_ascii=False, indent=2))
with open("/home/user/Doubao/chats/38461158072826370/verify/report.json","w") as f:
    json.dump(report, f, ensure_ascii=False, indent=2)
