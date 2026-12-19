package com.liutiyun.music;

import android.bluetooth.BluetoothAdapter;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

import java.lang.ref.WeakReference;

/**
 * 网页 window.LiutiNative 桥。方法均由 WebView  binder 线程调用，
 * 涉及 UI / 悬浮窗的实现内部自行切回主线程。
 */
public class Bridge {

    private final WeakReference<MainActivity> act;
    private final Context app;

    Bridge(MainActivity activity) {
        this.act = new WeakReference<>(activity);
        this.app = activity.getApplicationContext();
    }

    @JavascriptInterface
    public String version() { return "7.3.0"; }

    @JavascriptInterface
    public boolean isVivo() {
        String m = Build.MANUFACTURER;
        return m != null && m.toLowerCase().contains("vivo");
    }

    @JavascriptInterface
    public String btName() {
        try {
            BluetoothAdapter b = BluetoothAdapter.getDefaultAdapter();
            return b == null ? "" : b.getName();
        } catch (SecurityException e) {
            return "";
        } catch (Exception e) {
            return "";
        }
    }

    /** 播放状态 / 歌名歌手 → 通知、媒体会话、小组件。 */
    @JavascriptInterface
    public void media(final String title, final String artist, final boolean playing) {
        Prefs.meta(app, title, artist, playing);
        PlayService.start(app);
        Widget.updateAll(app);
    }

    /** 旧版三参歌词接口，保持兼容。 */
    @JavascriptInterface
    public void lyric(String line, String info, boolean playing) {
        FloatLyric.updateEx(app, line, "", info, playing, 0, 0);
    }

    /** 新版歌词：{line,next,info,playing,pos,dur}，支持双行与进度条。 */
    @JavascriptInterface
    public void lyricEx(String json) {
        try {
            JSONObject o = new JSONObject(json);
            FloatLyric.updateEx(
                    app,
                    o.optString("line", ""),
                    o.optString("next", ""),
                    o.optString("info", ""),
                    o.optBoolean("playing", false),
                    o.optDouble("pos", 0),
                    o.optDouble("dur", 0));
        } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public void lyricFloat(boolean on) {
        FloatLyric.enable(app, on);
    }

    @JavascriptInterface
    public boolean hasOverlay() {
        return Settings.canDrawOverlays(app);
    }

    @JavascriptInterface
    public void requestOverlay() {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + app.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            app.startActivity(i);
        } catch (Exception ignored) {}
    }
}
