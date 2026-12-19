#!/usr/bin/env python3
import json, time
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8099/"
OUT = "/home/user/Doubao/chats/38461158072826370/verify/shots"
errs = []

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/local/bin/chromium",
        args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width": 414, "height": 896})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(BASE, wait_until="networkidle", timeout=30000)
    pg.evaluate("document.documentElement.setAttribute('data-theme','dark')")
    time.sleep(2)
    pg.evaluate("""async () => {
      const ns = await App.newSongs(8);
      App.playList(ns, 0);
      await new Promise(r=>setTimeout(r,6000));
      document.getElementById('player').classList.add('on');
      document.querySelector('#pPages').dispatchEvent(new WheelEvent('wheel',{deltaX:120,bubbles:true}));
    }""")
    time.sleep(3)
    for mode, shot in [("poster","c01-poster.png"), ("karaoke","c02-karaoke.png")]:
        pg.evaluate(f"LiuV7.Layout.set('{mode}')")
        time.sleep(1)
        pg.screenshot(path=f"{OUT}/{shot}")
    # 打开歌词设置齿轮
    pg.evaluate("LiuV7.Layout.set('center')")
    time.sleep(0.4)
    pg.click("#btnLyrSet")
    time.sleep(0.8)
    chips = pg.evaluate("document.querySelectorAll('#v7Lyt .v7-chip').length")
    pg.screenshot(path=f"{OUT}/c03-settings-chips.png")
    print("chips:", chips)
    # 分享卡
    pg.evaluate("""async () => {
      document.querySelector('#dtName').textContent = '我喜欢的音乐';
      document.querySelector('#dtCount').textContent = '128 首';
      document.querySelector('#dtArt').innerHTML = '<img src="data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22200%22><defs><linearGradient id=%22g%22 x1=%220%22 y1=%220%22 x2=%221%22 y2=%221%22><stop offset=%220%22 stop-color=%22%237280ff%22/><stop offset=%221%22 stop-color=%22%2343e0ff%22/></linearGradient></defs><rect width=%22200%22 height=%22200%22 fill=%22url(%23g)%22/></svg>">';
      document.querySelector('#dtList').innerHTML = [
        ['晴天','周杰伦'],['夜曲','周杰伦'],['起风了','买辣椒也用券'],['稻香','周杰伦'],['七里香','周杰伦']
      ].map(x=>`<div class="row"><div class="ri"><b>${x[0]}</b><small>${x[1]}</small></div></div>`).join('');
      LiuV7.PlShare.open();
      await new Promise(r=>setTimeout(r,900));
    }""")
    time.sleep(0.6)
    pg.screenshot(path=f"{OUT}/c04-share.png")
    pg.evaluate("document.querySelector('#v7Share [data-close]').click()")
    time.sleep(0.4)
    # 宽屏
    pg.set_viewport_size({"width":1440,"height":900})
    time.sleep(0.8)
    pg.screenshot(path=f"{OUT}/c05-wide-lyrics.png")
    print("errors:", json.dumps(errs, ensure_ascii=False))
    b.close()
