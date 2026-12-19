#!/usr/bin/env python3
import json, time
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8099/"
OUT = "/home/user/Doubao/chats/38461158072826370/verify/shots"
R = {"errors": [], "checks": {}}

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/local/bin/chromium",
        args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width": 414, "height": 896})
    pg.on("pageerror", lambda e: R["errors"].append("pageerror: " + str(e)))
    pg.on("console", lambda m: R["errors"].append("cerr: " + m.text) if m.type == "error" else None)

    pg.goto(BASE, wait_until="networkidle", timeout=30000)
    pg.evaluate("document.documentElement.setAttribute('data-theme','dark')")
    time.sleep(2)

    # 真实播放
    play = pg.evaluate("""async () => {
      const ns = await App.newSongs(8);
      App.playList(ns, 0);
      await new Promise(r=>setTimeout(r,7000));
      const a = App.audio;
      return {paused:a.paused, t:a.currentTime, dur:a.duration, id:App.current().id};
    }""")
    R["checks"]["play"] = play
    pg.evaluate("document.getElementById('player').classList.add('on')")
    time.sleep(1)

    # 循环键
    loops = []
    for _ in range(3):
        pg.keyboard.press("l"); time.sleep(0.25)
        loops.append(pg.evaluate("App.S.loop"))
    R["checks"]["loop_cycle"] = loops
    pg.screenshot(path=f"{OUT}/b01-player.png")

    # 进度记忆：写入 30s 位置后重播同一首
    restore = pg.evaluate("""async () => {
      const s = App.current();
      localStorage.setItem('fc7.pos', JSON.stringify({id:s.id, src:s.src, t:30, ts:Date.now()}));
      App.playAt(App.S.qi);
      await new Promise(r=>setTimeout(r,6000));
      return {t: App.audio.currentTime, expect:30};
    }""")
    R["checks"]["restore"] = restore

    # 切到歌词页（wheel 翻页）
    pg.evaluate("""() => {
      const pages = document.querySelector('#pPages');
      pages.dispatchEvent(new WheelEvent('wheel', {deltaX:120, bubbles:true}));
    }""")
    time.sleep(2)
    for mode, shot in [("poster","b02-lyr-poster.png"), ("karaoke","b03-lyr-karaoke.png"), ("center","b04-lyr-center.png")]:
        pg.evaluate(f"LiuV7.Layout.set('{mode}')")
        time.sleep(0.8)
        pg.screenshot(path=f"{OUT}/{shot}")
    # 歌词设置面板里的版式 chips
    chips = pg.evaluate("""() => {
      const pop = document.querySelector('#lyrSetPop');
      if (pop) pop.classList.add('on');
      return {popExists: !!pop, chips: document.querySelectorAll('#v7Lyt .v7-chip').length,
              lyt: document.querySelector('#lyrTrack').getAttribute('data-lyt')};
    }""")
    time.sleep(0.5)
    pg.screenshot(path=f"{OUT}/b05-lyr-settings.png")
    R["checks"]["lyrics"] = chips

    # 分享卡：真实 data-uri 封面 + small 歌手
    share = pg.evaluate("""async () => {
      document.querySelector('#dtName').textContent = '测试歌单';
      document.querySelector('#dtCount').textContent = '128 首';
      document.querySelector('#dtArt').innerHTML = '<img src="data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22200%22><rect width=%22200%22 height=%22200%22 fill=%22%234455aa%22/></svg>">';
      document.querySelector('#dtList').innerHTML = [1,2,3,4].map(i=>
        `<div class="row"><div class="ri"><b>歌曲 ${i}</b><small>歌手 ${i}</small></div></div>`).join('');
      LiuV7.PlShare.open();
      await new Promise(r=>setTimeout(r,900));
      const img = document.querySelector('#v7Share img');
      return {shown: document.querySelector('#v7Share').classList.contains('on'), len: img.src.length};
    }""")
    R["checks"]["share"] = share
    pg.screenshot(path=f"{OUT}/b06-share.png")
    pg.evaluate("document.querySelector('#v7Share [data-close]').click()")
    time.sleep(0.5)

    # 断流：abort 所有音频请求，等待重试耗尽后的轻提示 + 自动切歌
    def abort_media(route):
        if route.request.resource_type == "media":
            route.abort()
        else:
            route.continue_()
    pg.route("**/*", abort_media)
    net = pg.evaluate("""async () => {
      const beforeQi = App.S.qi;
      App.next(false);
      const t0 = Date.now();
      let note = '';
      while (Date.now()-t0 < 25000) {
        await new Promise(r=>setTimeout(r,500));
        const pn = document.querySelector('#pNote');
        if (pn && pn.classList.contains('on')) { note = document.querySelector('#pNoteTxt').textContent; }
        if (App.S.qi !== beforeQi && note) break;
      }
      return {note, qiChanged: App.S.qi !== beforeQi, ms: Date.now()-t0};
    }""")
    R["checks"]["netfail_skip"] = net
    pg.screenshot(path=f"{OUT}/b07-netfail.png")

    # 宽屏
    pg.set_viewport_size({"width":1440,"height":900})
    pg.evaluate("document.getElementById('player').classList.remove('on')")
    time.sleep(0.6)
    pg.screenshot(path=f"{OUT}/b08-wide-home.png")
    pg.evaluate("document.getElementById('player').classList.add('on')")
    time.sleep(0.6)
    pg.screenshot(path=f"{OUT}/b09-wide-player.png")

    b.close()

print(json.dumps(R, ensure_ascii=False, indent=2))
with open("/home/user/Doubao/chats/38461158072826370/verify/report-b.json","w") as f:
    json.dump(R, f, ensure_ascii=False, indent=2)
