package com.liutiyun.music;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class CmdReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String a = intent.getAction();
        if (a.startsWith("com.liutiyun.music.")) {
            a = a.substring("com.liutiyun.music.".length());
        }
        Ctl.cmd(context.getApplicationContext(), a);
    }
}
