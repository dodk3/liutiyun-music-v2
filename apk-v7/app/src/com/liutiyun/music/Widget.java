package com.liutiyun.music;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** 4×2 桌面小组件：歌名 / 歌手 + 上一首 / 播放暂停 / 下一首。 */
public class Widget extends AppWidgetProvider {

    private static final String PKG = "com.liutiyun.music";

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        render(context, mgr, ids);
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, Widget.class));
            if (ids != null && ids.length > 0) render(context, mgr, ids);
        } catch (Exception ignored) {}
    }

    private static void render(Context c, AppWidgetManager mgr, int[] ids) {
        String title = Prefs.title(c);
        String artist = Prefs.artist(c);
        boolean playing = Prefs.playing(c);

        for (int id : ids) {
            RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget);
            rv.setTextViewText(R.id.wTitle, title);
            rv.setTextViewText(R.id.wArtist, artist == null || artist.length() == 0 ? "流体云音乐" : artist);
            rv.setImageViewResource(R.id.wPlay,
                    playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play);

            rv.setOnClickPendingIntent(R.id.wPrev, cmdPi(c, "PREV", 11));
            rv.setOnClickPendingIntent(R.id.wPlay, cmdPi(c, "TOGGLE", 12));
            rv.setOnClickPendingIntent(R.id.wNext, cmdPi(c, "NEXT", 13));

            PendingIntent open = openPi(c);
            rv.setOnClickPendingIntent(R.id.wTitle, open);
            rv.setOnClickPendingIntent(R.id.wArtist, open);

            mgr.updateAppWidget(id, rv);
        }
    }

    private static PendingIntent cmdPi(Context c, String cmd, int code) {
        Intent i = new Intent(c, CmdReceiver.class).setAction(PKG + "." + cmd);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (android.os.Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(c, code, i, flags);
    }

    private static PendingIntent openPi(Context c) {
        Intent i = new Intent(c, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (android.os.Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(c, 10, i, flags);
    }
}
