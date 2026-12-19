package com.liutiyun.music;

import android.content.Context;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * 桌面悬浮歌词：当前行 + 下一行双行显示、进度条、三档字号、
 * 拖动换位、锁定位置、长按/点按呼出设置。位置与设置持久化。
 */
public class FloatLyric {

    private static final int[] SP = {14, 16, 19};

    private static final Handler H = new Handler(Looper.getMainLooper());
    private static WindowManager wm;
    private static View root;
    private static TextView tvCur, tvNext, tvInfo;
    private static ProgressBar bar;
    private static LinearLayout panel;
    private static Button lockBtn;
    private static WindowManager.LayoutParams lp;

    private static float downX, downY, startX, startY;
    private static boolean moved;

    /* ---------------- 显隐 ---------------- */

    public static void enable(final Context c, final boolean on) {
        H.post(new Runnable() {
            @Override public void run() {
                Prefs.setFloatWanted(c, on);
                if (on) show(c);
                else hide();
            }
        });
    }

    public static void show(Context ctx) {
        final Context c = ctx.getApplicationContext();
        if (!Settings.canDrawOverlays(c)) return;
        if (root != null) { root.setVisibility(View.VISIBLE); return; }

        wm = (WindowManager) c.getSystemService(Context.WINDOW_SERVICE);
        int type = Build.VERSION.SDK_INT >= 26
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

        lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.x = Prefs.sp(c).getInt("fx", dp(c, 14));
        lp.y = Prefs.sp(c).getInt("fy", dp(c, 140));

        build(c);
        try {
            wm.addView(root, lp);
        } catch (Exception e) {
            root = null;
        }
    }

    public static void hide() {
        H.post(new Runnable() {
            @Override public void run() {
                if (root != null && wm != null) {
                    try { wm.removeView(root); } catch (Exception ignored) {}
                }
                root = null;
            }
        });
    }

    /* ---------------- 界面 ---------------- */

    private static void build(final Context c) {
        int pad = dp(c, 13);
        LinearLayout box = new LinearLayout(c);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundResource(R.drawable.float_bg);
        box.setPadding(pad, dp(c, 11), pad, dp(c, 11));

        int maxW = c.getResources().getDisplayMetrics().widthPixels - dp(c, 40);

        tvCur = new TextView(c);
        tvCur.setTextColor(Color.parseColor("#F4F6FB"));
        tvCur.setTextSize(TypedValue.COMPLEX_UNIT_SP, SP[Prefs.lyricSize(c)]);
        tvCur.getPaint().setFakeBoldText(true);
        tvCur.setMaxWidth(maxW);
        tvCur.setSingleLine(true);
        tvCur.setEllipsize(android.text.TextUtils.TruncateAt.END);
        tvCur.setText("流体云音乐");
        box.addView(tvCur);

        tvNext = new TextView(c);
        tvNext.setTextColor(Color.parseColor("#9AA3B8"));
        tvNext.setTextSize(TypedValue.COMPLEX_UNIT_SP, Math.max(11, SP[Prefs.lyricSize(c)] - 3));
        tvNext.setMaxWidth(maxW);
        tvNext.setSingleLine(true);
        tvNext.setEllipsize(android.text.TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams nLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        nLp.topMargin = dp(c, 3);
        box.addView(tvNext, nLp);

        bar = new ProgressBar(c, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(1000);
        bar.setProgress(0);
        if (Build.VERSION.SDK_INT >= 21) {
            bar.setProgressTintList(android.content.res.ColorStateList.valueOf(
                    Color.parseColor("#7280FF")));
        }
        LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(c, 3));
        bLp.topMargin = dp(c, 8);
        box.addView(bar, bLp);

        tvInfo = new TextView(c);
        tvInfo.setTextColor(Color.parseColor("#6B7388"));
        tvInfo.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        tvInfo.setMaxWidth(maxW);
        tvInfo.setSingleLine(true);
        tvInfo.setEllipsize(android.text.TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams iLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        iLp.topMargin = dp(c, 5);
        box.addView(tvInfo, iLp);

        panel = new LinearLayout(c);
        panel.setOrientation(LinearLayout.HORIZONTAL);
        panel.setVisibility(View.GONE);
        LinearLayout.LayoutParams pLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        pLp.topMargin = dp(c, 9);
        box.addView(panel, pLp);

        addPanelBtn(c, "小", new View.OnClickListener() {
            @Override public void onClick(View v) { Prefs.setLyricSize(c, 0); applySize(c); }
        });
        addPanelBtn(c, "中", new View.OnClickListener() {
            @Override public void onClick(View v) { Prefs.setLyricSize(c, 1); applySize(c); }
        });
        addPanelBtn(c, "大", new View.OnClickListener() {
            @Override public void onClick(View v) { Prefs.setLyricSize(c, 2); applySize(c); }
        });
        lockBtn = addPanelBtn(c, Prefs.locked(c) ? "解锁" : "锁定", new View.OnClickListener() {
            @Override public void onClick(View v) {
                boolean now = !Prefs.locked(c);
                Prefs.setLocked(c, now);
                lockBtn.setText(now ? "解锁" : "锁定");
            }
        });
        addPanelBtn(c, "关闭", new View.OnClickListener() {
            @Override public void onClick(View v) {
                Prefs.setFloatWanted(c, false);
                Ctl.eval("window.__liutiFloatStop&&window.__liutiFloatStop()");
                hide();
            }
        });

        attachDrag(c, box);
        root = box;
    }

    private static Button addPanelBtn(Context c, String text, View.OnClickListener l) {
        Button b = new Button(c);
        b.setText(text);
        b.setTextSize(12);
        b.setTextColor(Color.parseColor("#D8DCE6"));
        b.setAllCaps(false);
        b.setMinWidth(dp(c, 44));
        b.setMinimumWidth(dp(c, 44));
        b.setPadding(dp(c, 10), 0, dp(c, 10), 0);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(c, 34));
        lp.rightMargin = dp(c, 7);
        b.setLayoutParams(lp);
        b.setOnClickListener(l);
        panel.addView(b);
        return b;
    }

    private static void applySize(Context c) {
        int s = SP[Prefs.lyricSize(c)];
        tvCur.setTextSize(TypedValue.COMPLEX_UNIT_SP, s);
        tvNext.setTextSize(TypedValue.COMPLEX_UNIT_SP, Math.max(11, s - 3));
    }

    private static void togglePanel() {
        if (panel == null) return;
        panel.setVisibility(panel.getVisibility() == View.VISIBLE ? View.GONE : View.VISIBLE);
    }

    /* ---------------- 拖动 ---------------- */

    private static void attachDrag(final Context c, View v) {
        v.setOnTouchListener(new View.OnTouchListener() {
            @Override public boolean onTouch(View view, MotionEvent e) {
                if (lp == null) return false;
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        downX = e.getRawX(); downY = e.getRawY();
                        startX = lp.x; startY = lp.y; moved = false;
                        return true;
                    case MotionEvent.ACTION_MOVE: {
                        float dx = e.getRawX() - downX;
                        float dy = e.getRawY() - downY;
                        if (!moved && Math.abs(dx) + Math.abs(dy) > dp(c, 8)) moved = true;
                        if (moved && !Prefs.locked(c)) {
                            lp.x = clamp((int) (startX + dx), 0,
                                    c.getResources().getDisplayMetrics().widthPixels - dp(c, 90));
                            lp.y = clamp((int) (startY + dy), dp(c, 24),
                                    c.getResources().getDisplayMetrics().heightPixels - dp(c, 160));
                            try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                        }
                        return true;
                    }
                    case MotionEvent.ACTION_UP:
                        if (!moved) togglePanel();
                        if (!Prefs.locked(c)) {
                            Prefs.sp(c).edit().putInt("fx", lp.x).putInt("fy", lp.y).apply();
                        }
                        return true;
                }
                return false;
            }
        });
    }

    private static int clamp(int v, int lo, int hi) {
        if (hi < lo) hi = lo;
        return Math.max(lo, Math.min(hi, v));
    }

    private static int dp(Context c, int v) {
        return (int) (v * c.getResources().getDisplayMetrics().density + 0.5f);
    }

    /* ---------------- 网页数据 ---------------- */

    public static void updateEx(final Context c, final String line, final String next,
                               final String info, final boolean playing,
                               final double pos, final double dur) {
        H.post(new Runnable() {
            @Override public void run() {
                if (root == null) return;
                String cur = (line == null || line.length() == 0)
                        ? (info == null ? "流体云音乐" : info) : line;
                tvCur.setText(cur);
                if (next != null && next.length() > 0) {
                    tvNext.setVisibility(View.VISIBLE);
                    tvNext.setText(next);
                } else {
                    tvNext.setVisibility(View.GONE);
                }
                tvInfo.setText(info == null ? "" : info);
                root.setAlpha(playing ? 1f : 0.72f);
                if (dur > 1 && bar != null) {
                    bar.setMax((int) (dur * 1000));
                    bar.setProgress((int) Math.max(0, Math.min(dur, pos) * 1000));
                }
            }
        });
    }
}
