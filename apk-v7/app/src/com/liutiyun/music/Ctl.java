package com.liutiyun.music;

import android.content.Context;
import android.content.Intent;
import android.webkit.WebView;

/** 原生控件（通知 / 小组件 / 媒体会话）向网页播放内核下发指令。 */
public class Ctl {
    public static WebView wv;

    public static void eval(final String js) {
        final WebView w = wv;
        if (w != null) {
            w.post(new Runnable() {
                @Override public void run() {
                    try { w.evaluateJavascript(js, null); } catch (Exception ignored) {}
                }
            });
        }
    }

    public static void cmd(Context c, String action) {
        String js = null;
        if ("TOGGLE".equals(action)) js = "window.App&&App.toggle()";
        else if ("NEXT".equals(action)) js = "window.App&&App.next()";
        else if ("PREV".equals(action)) js = "window.App&&App.prev()";
        if (js == null) return;

        if (wv != null) {
            eval(js);
            return;
        }
        /* 页面没起来：拉起 Activity，由它加载完成后补投 */
        try {
            Intent i = new Intent(c.getApplicationContext(), MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            i.putExtra("cmd", action);
            c.getApplicationContext().startActivity(i);
        } catch (Exception ignored) {}
    }

    public static String jsFor(String action) {
        if ("TOGGLE".equals(action)) return "window.App&&App.toggle()";
        if ("NEXT".equals(action)) return "window.App&&App.next()";
        if ("PREV".equals(action)) return "window.App&&App.prev()";
        return null;
    }
}
