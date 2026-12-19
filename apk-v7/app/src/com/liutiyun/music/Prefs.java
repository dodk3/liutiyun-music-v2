package com.liutiyun.music;

import android.content.Context;
import android.content.SharedPreferences;

/** 歌名 / 播放状态 / 悬浮窗设置的统一存储。 */
public class Prefs {
    private static final String NAME = "liuti";

    static SharedPreferences sp(Context c) {
        return c.getSharedPreferences(NAME, Context.MODE_PRIVATE);
    }

    public static String title(Context c) {
        return sp(c).getString("title", "流体云音乐");
    }

    public static String artist(Context c) {
        return sp(c).getString("artist", "");
    }

    public static boolean playing(Context c) {
        return sp(c).getBoolean("playing", false);
    }

    public static void meta(Context c, String t, String ar, boolean pl) {
        if (t == null || t.length() == 0 || "未播放".equals(t)) t = "流体云音乐";
        if (ar == null) ar = "";
        sp(c).edit()
                .putString("title", t.length() > 120 ? t.substring(0, 120) : t)
                .putString("artist", ar.length() > 120 ? ar.substring(0, 120) : ar)
                .putBoolean("playing", pl)
                .apply();
    }

    /** 歌词字号：0 小 / 1 中 / 2 大 */
    public static int lyricSize(Context c) {
        return sp(c).getInt("lyricSize", 1);
    }

    public static void setLyricSize(Context c, int v) {
        sp(c).edit().putInt("lyricSize", v).apply();
    }

    public static boolean locked(Context c) {
        return sp(c).getBoolean("floatLock", false);
    }

    public static void setLocked(Context c, boolean v) {
        sp(c).edit().putBoolean("floatLock", v).apply();
    }

    public static boolean floatWanted(Context c) {
        return sp(c).getBoolean("floatWanted", false);
    }

    public static void setFloatWanted(Context c, boolean v) {
        sp(c).edit().putBoolean("floatWanted", v).apply();
    }
}
