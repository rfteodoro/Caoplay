package com.rfteodoro.caoplay;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Casca Android do CaoPlay: um WebView em tela cheia carregando o app web.
 *
 * Cobre celular/tablet (toque) e Android TV (controle remoto / D-pad):
 * - conteúdo misto liberado (filmes http:// tocam sem proxy);
 * - upload de arquivo .m3u pelo seletor do sistema;
 * - tela cheia de vídeo (Fullscreen API) com barra de status escondida;
 * - na TV, as setas/OK do controle são repassadas para a página, com uma
 *   navegação por foco simples quando o player não está aberto.
 */
public class MainActivity extends Activity {

  private static final int REQUEST_FILE = 1001;
  private static final String PREFS = "caoplay";
  private static final String PREF_URL = "url";
  private static final String APK_URL = "https://github.com/rfteodoro/Caoplay/releases/download/apk-latest/CaoPlay.apk";

  private WebView web;
  private FrameLayout root;
  private View customView;
  private WebChromeClient.CustomViewCallback customViewCallback;
  private ValueCallback<Uri[]> fileCallback;
  private SharedPreferences prefs;
  private boolean tv;
  private volatile boolean playerOpen;
  private volatile boolean editing;

  @SuppressLint("SetJavaScriptEnabled")
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    tv = isTelevision();

    getWindow().setStatusBarColor(Color.rgb(11, 11, 16));
    getWindow().setNavigationBarColor(Color.rgb(11, 11, 16));
    if (tv) {
      getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN,
          WindowManager.LayoutParams.FLAG_FULLSCREEN);
    }

    root = new FrameLayout(this);
    root.setBackgroundColor(Color.rgb(11, 11, 16));
    web = new WebView(this);
    root.addView(web, new FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    setContentView(root);

    WebView.setWebContentsDebuggingEnabled(true);

    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
    s.setLoadWithOverviewMode(true);
    s.setUseWideViewPort(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(true);
    s.setSupportMultipleWindows(false);
    s.setJavaScriptCanOpenWindowsAutomatically(true);

    CookieManager cookies = CookieManager.getInstance();
    cookies.setAcceptCookie(true);
    cookies.setAcceptThirdPartyCookies(web, true);

    web.setBackgroundColor(Color.rgb(11, 11, 16));
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    web.addJavascriptInterface(new Bridge(), "CaoPlayNative");
    web.setWebViewClient(new Client());
    web.setWebChromeClient(new Chrome());
    web.setFocusable(true);
    // Na TV, sem isto o teclado na tela (IME) não abre ao focar campos de texto.
    web.setFocusableInTouchMode(true);
    web.requestFocus();

    String extra = getIntent().getStringExtra("url");
    if (extra != null && !extra.isEmpty()) prefs.edit().putString(PREF_URL, extra).apply();
    web.loadUrl(prefs.getString(PREF_URL, getString(R.string.caoplay_url)));
    checkForUpdate();
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    String extra = intent.getStringExtra("url");
    if (extra != null && !extra.isEmpty() && web != null) {
      prefs.edit().putString(PREF_URL, extra).apply();
      web.loadUrl(extra);
    }
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (web != null) web.onResume();
  }

  @Override
  protected void onPause() {
    if (web != null) {
      // Ao sair do app, para o vídeo/rádio que estiver tocando.
      web.evaluateJavascript(
          "(function(){document.querySelectorAll('video,audio').forEach(function(e){try{e.pause()}catch(_){}});})()",
          null);
      web.onPause();
    }
    super.onPause();
  }

  @Override
  protected void onDestroy() {
    if (web != null) {
      root.removeView(web);
      web.destroy();
      web = null;
    }
    super.onDestroy();
  }

  private boolean isTelevision() {
    PackageManager pm = getPackageManager();
    boolean leanback = pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK);
    int uiMode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_TYPE_MASK;
    return leanback || uiMode == Configuration.UI_MODE_TYPE_TELEVISION;
  }

  /** Em TV, pede o teclado na tela quando OK é apertado com um campo de texto focado. */
  private void showKeyboardIfEditing() {
    if (!editing) return;
    InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
    if (imm != null) imm.showSoftInput(web, InputMethodManager.SHOW_IMPLICIT);
  }

  // ------------------------------------------------------------- atualização

  /** Confere na release apk-latest se existe um APK mais novo que o instalado. */
  private void checkForUpdate() {
    new Thread(() -> {
      try {
        long remote = remoteApkTime();
        if (remote <= 0) return;
        long local = getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
        if (remote > local + 10 * 60 * 1000L) runOnUiThread(this::promptUpdate);
      } catch (Exception ignored) {
        // sem internet ou sem versão publicada: segue o app normalmente
      }
    }).start();
  }

  /** Última modificação do APK publicado (0 se não der para saber). */
  private long remoteApkTime() {
    long time = apkLastModified("HEAD", null);
    if (time <= 0) time = apkLastModified("GET", "bytes=0-0");
    return time;
  }

  private long apkLastModified(String method, String range) {
    HttpURLConnection conn = null;
    try {
      conn = (HttpURLConnection) new URL(APK_URL).openConnection();
      conn.setRequestMethod(method);
      conn.setInstanceFollowRedirects(true);
      conn.setRequestProperty("User-Agent", "CaoPlayTV/1.0");
      if (range != null) conn.setRequestProperty("Range", range);
      conn.setConnectTimeout(8000);
      conn.setReadTimeout(8000);
      return conn.getLastModified();
    } catch (Exception e) {
      return 0;
    } finally {
      if (conn != null) conn.disconnect();
    }
  }

  private void promptUpdate() {
    if (isFinishing()) return;
    new AlertDialog.Builder(this)
        .setTitle("Nova versão do CaoPlay")
        .setMessage("Há uma atualização disponível. Baixar e instalar agora?")
        .setPositiveButton("Atualizar", (dialog, which) -> downloadAndInstall())
        .setNegativeButton("Agora não", null)
        .show();
  }

  /** Baixa o APK para o cache e entrega ao instalador do Android (o usuário confirma). */
  private void downloadAndInstall() {
    Toast.makeText(this, "Baixando atualização…", Toast.LENGTH_LONG).show();
    new Thread(() -> {
      try {
        File dir = new File(getCacheDir(), "apk");
        if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("sem cache");
        File apk = new File(dir, "CaoPlay.apk");
        HttpURLConnection conn = (HttpURLConnection) new URL(APK_URL).openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("User-Agent", "CaoPlayTV/1.0");
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(60000);
        try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
          byte[] buffer = new byte[64 * 1024];
          int read;
          while ((read = in.read(buffer)) > 0) out.write(buffer, 0, read);
        }
        Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        runOnUiThread(() -> {
          try {
            startActivity(intent);
          } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "O instalador do Android não foi encontrado.", Toast.LENGTH_LONG).show();
          }
        });
      } catch (Exception e) {
        runOnUiThread(() -> Toast.makeText(this, "Falha ao baixar a atualização.", Toast.LENGTH_LONG).show());
      }
    }).start();
  }

  // ------------------------------------------------------------------ teclas

  @Override
  public boolean dispatchKeyEvent(KeyEvent event) {
    if (web == null) return super.dispatchKeyEvent(event);
    int code = event.getKeyCode();
    boolean down = event.getAction() == KeyEvent.ACTION_DOWN;

    if (code == KeyEvent.KEYCODE_BACK) {
      if (!down) return true;
      if (customView != null) {
        hideCustomView();
        return true;
      }
      // Primeiro voltar fecha o teclado na tela; depois fecha o player/sai do app.
      InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
      if (imm != null && imm.isAcceptingText()) {
        imm.hideSoftInputFromWindow(web.getWindowToken(), 0);
        return true;
      }
      if (playerOpen) {
        web.evaluateJavascript(
            "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))",
            null);
        return true;
      }
      if (web.canGoBack()) {
        web.goBack();
        return true;
      }
      return super.dispatchKeyEvent(event);
    }

    if (!tv) return super.dispatchKeyEvent(event);

    String js = null;
    if (down) {
      switch (code) {
        case KeyEvent.KEYCODE_DPAD_UP: js = "window.__caoTvKey&&__caoTvKey('ArrowUp')"; break;
        case KeyEvent.KEYCODE_DPAD_DOWN: js = "window.__caoTvKey&&__caoTvKey('ArrowDown')"; break;
        case KeyEvent.KEYCODE_DPAD_LEFT: js = "window.__caoTvKey&&__caoTvKey('ArrowLeft')"; break;
        case KeyEvent.KEYCODE_DPAD_RIGHT: js = "window.__caoTvKey&&__caoTvKey('ArrowRight')"; break;
        case KeyEvent.KEYCODE_DPAD_CENTER:
        case KeyEvent.KEYCODE_ENTER:
          js = "window.__caoTvKey&&__caoTvKey('Enter')";
          showKeyboardIfEditing();
          break;
        case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: js = "window.__caoMediaKey&&__caoMediaKey('toggle')"; break;
        case KeyEvent.KEYCODE_MEDIA_NEXT: js = "window.__caoMediaKey&&__caoMediaKey('next')"; break;
        case KeyEvent.KEYCODE_MEDIA_PREVIOUS: js = "window.__caoMediaKey&&__caoMediaKey('prev')"; break;
        default: break;
      }
    } else {
      switch (code) {
        case KeyEvent.KEYCODE_DPAD_UP:
        case KeyEvent.KEYCODE_DPAD_DOWN:
        case KeyEvent.KEYCODE_DPAD_LEFT:
        case KeyEvent.KEYCODE_DPAD_RIGHT:
        case KeyEvent.KEYCODE_DPAD_CENTER:
        case KeyEvent.KEYCODE_ENTER:
        case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
        case KeyEvent.KEYCODE_MEDIA_NEXT:
        case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
          return true; // o keydown já foi repassado para a página
        default: break;
      }
    }
    if (js != null) {
      web.evaluateJavascript(js, null);
      return true;
    }
    return super.dispatchKeyEvent(event);
  }

  // -------------------------------------------------------------- tela cheia

  private void showCustomView(View view, WebChromeClient.CustomViewCallback callback) {
    if (customView != null) {
      callback.onCustomViewHidden();
      return;
    }
    customView = view;
    customViewCallback = callback;
    FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    lp.gravity = Gravity.CENTER;
    root.addView(customView, lp);
    web.setVisibility(View.GONE);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
    hideSystemBars();
  }

  private void hideCustomView() {
    if (customView == null) return;
    root.removeView(customView);
    customView = null;
    web.setVisibility(View.VISIBLE);
    if (customViewCallback != null) {
      customViewCallback.onCustomViewHidden();
      customViewCallback = null;
    }
    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    showSystemBars();
  }

  private void hideSystemBars() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      getWindow().setDecorFitsSystemWindows(false);
      WindowInsetsController controller = getWindow().getInsetsController();
      if (controller != null) {
        controller.hide(WindowInsets.Type.systemBars());
        controller.setSystemBarsBehavior(
            WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      }
    } else {
      getWindow().getDecorView().setSystemUiVisibility(
          View.SYSTEM_UI_FLAG_FULLSCREEN
              | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
              | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
              | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
  }

  @SuppressWarnings("deprecation")
  private void showSystemBars() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      getWindow().setDecorFitsSystemWindows(true);
      WindowInsetsController controller = getWindow().getInsetsController();
      if (controller != null) controller.show(WindowInsets.Type.systemBars());
    } else {
      getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
    }
  }

  // ------------------------------------------------------------ arquivo .m3u

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    if (requestCode == REQUEST_FILE) {
      if (fileCallback != null) {
        fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
        fileCallback = null;
      }
      return;
    }
    super.onActivityResult(requestCode, resultCode, data);
  }

  // ---------------------------------------------------------------- classes

  private class Client extends WebViewClient {
    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
      Uri uri = request.getUrl();
      String scheme = uri.getScheme() == null ? "" : uri.getScheme();
      if (scheme.equals("http") || scheme.equals("https") || scheme.equals("about")
          || scheme.equals("data") || scheme.equals("blob")) {
        return false;
      }
      try {
        startActivity(new Intent(Intent.ACTION_VIEW, uri));
      } catch (ActivityNotFoundException e) {
        Toast.makeText(MainActivity.this, "Nenhum app para abrir " + uri,
            Toast.LENGTH_SHORT).show();
      }
      return true;
    }

    @Override
    public void onPageFinished(WebView view, String url) {
      view.evaluateJavascript(BRIDGE_SHIM, null);
      if (tv) view.evaluateJavascript(TV_SHIM, null);
    }
  }

  private class Chrome extends WebChromeClient {
    @Override
    public void onShowCustomView(View view, CustomViewCallback callback) {
      showCustomView(view, callback);
    }

    @Override
    public void onHideCustomView() {
      hideCustomView();
    }

    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
        FileChooserParams params) {
      if (fileCallback != null) fileCallback.onReceiveValue(null);
      fileCallback = callback;
      Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
      intent.addCategory(Intent.CATEGORY_OPENABLE);
      intent.setType("*/*");
      if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
      }
      String[] accept = params.getAcceptTypes();
      if (accept != null && accept.length > 0 && accept[0] != null) {
        String type = accept[0].trim();
        if (!type.isEmpty() && !type.contains(",") && !type.startsWith(".")) {
          intent.setType(type);
        }
      }
      try {
        startActivityForResult(Intent.createChooser(intent, getString(R.string.choose_file)),
            REQUEST_FILE);
      } catch (ActivityNotFoundException e) {
        fileCallback = null;
        return false;
      }
      return true;
    }
  }

  /** Ponte mínima JS -> Java para o app saber se o player está aberto. */
  private class Bridge {
    @JavascriptInterface
    public void setPlayerOpen(boolean open) {
      playerOpen = open;
    }

    @JavascriptInterface
    public void setEditing(boolean isEditing) {
      editing = isEditing;
    }
  }

  // ---------------------------------------------------------------- scripts

  /** Mantém o Java informado quando o player abre/fecha (todas as plataformas). */
  private static final String BRIDGE_SHIM = """
      (function () {
        if (window.__caoBridge) return;
        window.__caoBridge = true;
        function report() {
          var p = document.getElementById('player');
          if (window.CaoPlayNative) window.CaoPlayNative.setPlayerOpen(!!p && !p.hidden);
        }
        function watch() {
          var p = document.getElementById('player');
          if (!p) return false;
          new MutationObserver(report).observe(p, { attributes: true, attributeFilter: ['hidden', 'class'] });
          report();
          return true;
        }
        if (!watch()) document.addEventListener('DOMContentLoaded', watch);
        function reportEditing(target) {
          var editable = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
          if (window.CaoPlayNative) window.CaoPlayNative.setEditing(!!editable);
        }
        document.addEventListener('focusin', function (event) { reportEditing(event.target); });
        document.addEventListener('focusout', function () { reportEditing(null); });
      })();
      """;

  /** Navegação por controle remoto na TV: foco espacial + teclas para o player. */
  private static final String TV_SHIM = """
      (function () {
        if (window.__caoTvShim) return;
        window.__caoTvShim = true;
        var SEL = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
        function visible(el) {
          var r = el.getBoundingClientRect();
          var s = getComputedStyle(el);
          return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none' && !el.disabled;
        }
        function candidates() {
          return Array.prototype.slice.call(document.querySelectorAll(SEL)).filter(function (el) {
            return visible(el) && !el.closest('[hidden]');
          });
        }
        function current() {
          var a = document.activeElement;
          return a && a !== document.body ? a : null;
        }
        function inPlayer() {
          var p = document.getElementById('player');
          return !!p && !p.hidden;
        }
        function move(dir) {
          var list = candidates();
          if (!list.length) return;
          var from = current();
          if (!from) { list[0].focus(); list[0].scrollIntoView({ block: 'nearest' }); return; }
          var fr = from.getBoundingClientRect();
          var fx = fr.left + fr.width / 2, fy = fr.top + fr.height / 2;
          var best = null, bestScore = Infinity;
          list.forEach(function (el) {
            if (el === from) return;
            var r = el.getBoundingClientRect();
            var dx = r.left + r.width / 2 - fx, dy = r.top + r.height / 2 - fy;
            var forward = (dir === 'ArrowLeft' && dx < -4) || (dir === 'ArrowRight' && dx > 4) ||
                          (dir === 'ArrowUp' && dy < -4) || (dir === 'ArrowDown' && dy > 4);
            if (!forward) return;
            var main = (dir === 'ArrowLeft' || dir === 'ArrowRight') ? Math.abs(dx) : Math.abs(dy);
            var cross = (dir === 'ArrowLeft' || dir === 'ArrowRight') ? Math.abs(dy) : Math.abs(dx);
            var score = main + cross * 2;
            if (score < bestScore) { bestScore = score; best = el; }
          });
          if (best) { best.focus(); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
        }
        window.__caoTvKey = function (key) {
          if (inPlayer()) {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true }));
            if (key === 'Enter') { var c = document.getElementById('player-center'); if (c) c.click(); }
            return;
          }
          if (key === 'Enter') {
            var el = current();
            if (el) {
              el.click();
              // Campos de texto: refoca para o teclado na tela abrir na TV.
              if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') el.focus();
            } else { var l = candidates(); if (l.length) l[0].focus(); }
            return;
          }
          move(key);
        };
        window.__caoMediaKey = function (action) {
          if (action === 'next') { var n = document.getElementById('player-next'); if (n) n.click(); return; }
          if (action === 'prev') { var p = document.getElementById('player-prev'); if (p) p.click(); return; }
          var v = document.querySelector('video');
          if (!v) return;
          if (action === 'toggle') { if (v.paused) { v.play(); } else { v.pause(); } }
        };
      })();
      """;
}
