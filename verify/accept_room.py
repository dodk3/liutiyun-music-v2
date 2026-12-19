#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""一起听：双浏览器上下文实测 创建/加入/切歌跟随/进度校正/房主关房。"""
import os
import json, time, urllib.request, sys
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8099/index.html"
RELAY = "https://ep-08y8gqva7rjm2n3x31wk746jxr.ep.tianacloud.com"
GW = "tia_18XRb4WlJWTQwJyTn8sf4AADiYU6qz5PGGdw97V331iw"
SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots")

def login(phone):
    req = urllib.request.Request(
        RELAY + "/api/v4/auth/login",
        data=json.dumps({"phone": phone, "pass": "smoke123"}).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + GW},
        method="POST")
    with urllib.request.urlopen(req, timeout=20) as r:
        j = json.load(r)
    return j["token"], j["user"]

def api(token, path, body):
    req = urllib.request.Request(
        RELAY + path, data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + GW,
                 "X-Token": token}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return json.loads(e.read())

results = []
def check(name, ok, extra=""):
    results.append((name, bool(ok), extra))
    print(("PASS" if ok else "FAIL"), name, extra)

tokA, rawA = login("19900000099")
tokB, rawB = login("19900000098")
def norm(u):
    return {"id": u.get("id"), "phone": u.get("phone", ""),
            "nickname": u.get("nickname") or u.get("nick") or "云友",
            "avatar": u.get("avatar", ""), "bio": u.get("bio", "")}
userA, userB = norm(rawA), norm(rawB)
print("tokens ok:", userA["nickname"], userB["nickname"])

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/usr/local/bin/chromium",
        args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
    ctxA = browser.new_context(viewport={"width": 414, "height": 896})
    ctxB = browser.new_context(viewport={"width": 414, "height": 896})
    for ctx, tok, user in ((ctxA, tokA, userA), (ctxB, tokB, userB)):
        ctx.add_init_script(
            "localStorage.setItem('fc3.token',%s);"
            "localStorage.setItem('fc3.user',%s);"
            "if(navigator.serviceWorker){navigator.serviceWorker.getRegistrations()"
            ".then(rs=>rs.forEach(r=>r.unregister()));}"
            % (json.dumps(tok), json.dumps(json.dumps(user))))
    pgA = ctxA.new_page(); pgB = ctxB.new_page()
    errs = []
    for pg, tag in ((pgA, "A"), (pgB, "B")):
        pg.on("pageerror", lambda e, t=tag: errs.append(t + ":" + str(e)))
        pg.goto(BASE, wait_until="domcontentloaded")
        pg.wait_for_timeout(3500)
        pg.evaluate("document.documentElement.setAttribute('data-theme','dark');"
                    "document.getElementById('player').classList.add('on');")
        pg.wait_for_selector("#ltChip", timeout=8000)

    # 1) A 创建房间
    pgA.click("#ltChip")
    pgA.wait_for_selector("#roomSheet.on #rmCreate")
    pgA.click("#rmCreate")
    pgA.wait_for_selector(".rm-code", timeout=8000)
    code = pgA.evaluate("LiuRoom.state().code")
    check("host create room", len(code) == 6, code)
    pgA.screenshot(path=SHOTS + "/e01-host-room.png")

    # 2) B 加入
    pgB.click("#ltChip")
    pgB.wait_for_selector("#roomSheet.on #rmCode")
    pgB.fill("#rmCode", code)
    pgB.click("#rmJoin")
    pgB.wait_for_selector(".rm-code", timeout=8000)
    roleB = pgB.evaluate("LiuRoom.state().role")
    check("guest join room", roleB == "guest", roleB)
    pgB.wait_for_timeout(6500)  # 等房主 5s poll 拿到 listeners
    listenersA = pgA.evaluate("LiuRoom.state().listeners")
    check("host sees 2 listeners", listenersA == 2, str(listenersA))
    pgB.screenshot(path=SHOTS + "/e02-guest-room.png")

    # 3) 房主切歌 → 访客当前歌曲跟随
    pgA.evaluate("""() => App.playList([{id:'rmtest-1',src:'netease',
        name:'一起听测试曲',artist:'测试歌手',dur:200}],0)""")
    pgB.wait_for_function(
        "() => { var c=App.current(); return c && c.id==='rmtest-1'; }", timeout=15000)
    check("guest follows song change", True)
    pgB.wait_for_timeout(500)

    # 4) 播放/暂停对齐：伪装 guest audio 为暂停，远端 playing=true
    pgB.evaluate("""() => {
        var a=App.audio;
        window.__toggles=0;
        var orig=App.toggle;
        App.toggle=function(){ window.__toggles++; };
        Object.defineProperty(a,'paused',{configurable:true,get(){return true;}});
    }""")
    st = api(tokA, "/api/v4/room/state", {
        "code": code, "playing": True, "position": 10,
        "song": {"id": "rmtest-1", "src": "netease", "name": "一起听测试曲", "artist": "测试歌手"}})
    check("host state playing accepted", st.get("ok") is True)
    pgB.wait_for_function("() => window.__toggles>0", timeout=10000)
    check("guest toggles to match play", True)

    # 5) 进度偏差校正：readyState/duration/currentTime 打桩，暂停态 position=88
    pgB.evaluate("""() => {
        var a=App.audio; var ct=0;
        Object.defineProperty(a,'readyState',{configurable:true,get(){return 1;}});
        Object.defineProperty(a,'duration',{configurable:true,get(){return 200;}});
        Object.defineProperty(a,'currentTime',{configurable:true,
            get(){return ct;},set(v){window.__seekTo=v;ct=v;}});
        Object.defineProperty(a,'paused',{configurable:true,get(){return false;}});
    }""")
    api(tokA, "/api/v4/room/state", {
        "code": code, "playing": False, "position": 88,
        "song": {"id": "rmtest-1", "src": "netease", "name": "一起听测试曲", "artist": "测试歌手"}})
    pgB.wait_for_function("() => typeof window.__seekTo==='number' && Math.abs(window.__seekTo-88)<2",
                          timeout=10000)
    seekTo = pgB.evaluate("window.__seekTo")
    check("guest seeks to host position", abs(seekTo - 88) < 2, "seekTo=%s" % seekTo)
    pgB.screenshot(path=SHOTS + "/e03-guest-sync.png")

    # 6) 访客不能写状态（后端权限）
    denied = api(tokB, "/api/v4/room/state", {"code": code, "playing": True})
    check("guest write denied", denied.get("ok") is False and "房主" in denied.get("err", ""),
          denied.get("err", ""))

    # 7) 房主离开 → 访客轮询发现关房
    pgA.evaluate("() => LiuRoom.open()")
    pgA.wait_for_selector("#rmLeave", timeout=5000)
    pgA.click("#rmLeave")
    pgB.wait_for_function("() => LiuRoom.state().code===''", timeout=12000)
    check("guest room closed after host leave", True)
    pgB.wait_for_timeout(500)
    pgB.screenshot(path=SHOTS + "/e04-closed.png")

    check("no page errors", len(errs) == 0, "; ".join(errs[:3]))
    browser.close()

fails = [r for r in results if not r[1]]
print("\n%d/%d passed" % (len(results) - len(fails), len(results)))
sys.exit(1 if fails else 0)
