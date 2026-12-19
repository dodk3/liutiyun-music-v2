package com.liutiyun.music;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;

/** 前台播放服务：系统通知 + 锁屏媒体会话（播放/暂停/切歌）。 */
public class PlayService extends Service {

    private static final String CH_ID = "liuti_play";
    private static final int NID = 73;
    private static final String PKG = "com.liutiyun.music";

    private MediaSession session;

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        try {
            session = new MediaSession(this, "LiutiSession");
            session.setCallback(new MediaSession.Callback() {
                @Override public void onPlay() { Ctl.cmd(PlayService.this, "TOGGLE"); }
                @Override public void onPause() { Ctl.cmd(PlayService.this, "TOGGLE"); }
                @Override public void onSkipToNext() { Ctl.cmd(PlayService.this, "NEXT"); }
                @Override public void onSkipToPrevious() { Ctl.cmd(PlayService.this, "PREV"); }
            });
            session.setActive(true);
        } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if ("TOGGLE".equals(action)) Ctl.cmd(this, "TOGGLE");
        else if ("NEXT".equals(action)) Ctl.cmd(this, "NEXT");
        else if ("PREV".equals(action)) Ctl.cmd(this, "PREV");

        Notification n = buildNotification();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NID, n);
            }
        } catch (Exception e) {
            try { startForeground(NID, n); } catch (Exception ignored) {}
        }
        return START_STICKY;
    }

    public static void start(Context c) {
        try {
            Intent i = new Intent(c.getApplicationContext(), PlayService.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
        } catch (Exception ignored) {}
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(
                    CH_ID, "播放控制", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("流体云音乐播放状态与控制");
            ch.setShowBadge(false);
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification() {
        String title = Prefs.title(this);
        String artist = Prefs.artist(this);
        boolean playing = Prefs.playing(this);

        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) piFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentPi = PendingIntent.getActivity(this, 1, open, piFlags);

        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(this, CH_ID);
        else b = new Notification.Builder(this);

        b.setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(artist == null || artist.length() == 0 ? "流体云音乐" : artist)
                .setContentIntent(contentPi)
                .setOngoing(playing)
                .setShowWhen(false);

        b.addAction(android.R.drawable.ic_media_previous, "上一首", cmdPi("PREV", 21));
        b.addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                playing ? "暂停" : "播放", cmdPi("TOGGLE", 22));
        b.addAction(android.R.drawable.ic_media_next, "下一首", cmdPi("NEXT", 23));

        if (session != null) {
            try {
                PlaybackState st = new PlaybackState.Builder()
                        .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                                | PlaybackState.ACTION_SKIP_TO_NEXT
                                | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
                        .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                                PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
                        .build();
                session.setPlaybackState(st);

                android.media.MediaMetadata md = new android.media.MediaMetadata.Builder()
                        .putString(android.media.MediaMetadata.METADATA_KEY_TITLE, title)
                        .putString(android.media.MediaMetadata.METADATA_KEY_ARTIST, artist)
                        .build();
                session.setMetadata(md);

                Notification.MediaStyle style = new Notification.MediaStyle();
                style.setMediaSession(session.getSessionToken());
                style.setShowActionsInCompactView(0, 1, 2);
                b.setStyle(style);
            } catch (Exception ignored) {}
        }

        return b.build();
    }

    private PendingIntent cmdPi(String cmd, int code) {
        Intent i = new Intent(this, CmdReceiver.class).setAction(PKG + "." + cmd);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(this, code, i, flags);
    }

    @Override
    public void onDestroy() {
        if (session != null) {
            try { session.release(); } catch (Exception ignored) {}
        }
        super.onDestroy();
    }
}
