import fs from 'node:fs';
import path from 'node:path';

const manifestPath = 'android/app/src/main/AndroidManifest.xml';
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  const perms = [
    'android.permission.INTERNET',
    'android.permission.RECORD_AUDIO',
    'android.permission.MODIFY_AUDIO_SETTINGS',
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.SYSTEM_ALERT_WINDOW',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
  ];
  for (const p of perms) {
    if (!xml.includes(p)) {
      xml = xml.replace(
        '<application',
        `    <uses-permission android:name="${p}" />\n\n    <application`
      );
    }
  }
  if (!xml.includes('android.permission.READ_EXTERNAL_STORAGE')) {
    xml = xml.replace(
      '<application',
      '    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />\n\n    <application'
    );
  }
  if (!xml.includes('android.permission.WRITE_EXTERNAL_STORAGE')) {
    xml = xml.replace(
      '<application',
      '    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />\n\n    <application'
    );
  }
  if (!xml.includes('requestLegacyExternalStorage')) {
    xml = xml.replace(
      '<application',
      '<application android:requestLegacyExternalStorage="true"'
    );
  }
  if (!xml.includes('android:scheme="androidamap"')) {
    const queriesBlock = `    <queries>
        <package android:name="com.autonavi.minimap" />
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="androidamap" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="amapuri" />
        </intent>
    </queries>\n</manifest>`;
    xml = xml.replace('</manifest>', queriesBlock);
  }
  if (!xml.includes('.MotionCuesService')) {
    const serviceBlock = `        <service
            android:name=".MotionCuesService"
            android:exported="false"
            android:foregroundServiceType="specialUse">
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="motion_cues_overlay" />
        </service>
    </application>`;
    xml = xml.replace('</application>', serviceBlock);
  }
  fs.writeFileSync(manifestPath, xml);
}

const gradlePath = 'android/app/build.gradle';
if (fs.existsSync(gradlePath)) {
  let gradle = fs.readFileSync(gradlePath, 'utf8');
  const nextVersionCode = Math.max(2, Number(process.env.APK_VERSION_CODE || 2));
  const nextVersionName = process.env.APK_VERSION_NAME || `1.0.${nextVersionCode}`;
  gradle = gradle.replace(/\bversionCode\s+\d+/, `versionCode ${nextVersionCode}`);
  gradle = gradle.replace(/\bversionName\s+"[^"]*"/, `versionName "${nextVersionName}"`);
  if (!gradle.includes('com.squareup.okhttp3:okhttp')) {
    gradle = gradle.replace(
      /dependencies\s*\{/,
      "dependencies {\n    implementation 'com.squareup.okhttp3:okhttp:4.12.0'"
    );
  }
  fs.writeFileSync(gradlePath, gradle);
}

const base = 'android/app/src/main/java';

function buildMainActivityJava(pkgName) {
  return `package ${pkgName};

import android.Manifest;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
  private static final String EDGE_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
  private static final String EDGE_VER = "2-143.0.3650.75";
  private static final int REQ_STORAGE_PERM = 9001;
  private static volatile double clockSkewSec = 0.0;
  private boolean bridgeAttached = false;
  private boolean backCallbackRegistered = false;
  private volatile boolean pendingMotionOverlayAfterPerm = false;
  private volatile String pendingMotionOverlayCfgJson = null;
  private volatile CompletableFuture<Boolean> pendingStoragePermFuture = null;
  private final OkHttpClient httpClient = new OkHttpClient.Builder()
      .connectTimeout(8, TimeUnit.SECONDS)
      .readTimeout(14, TimeUnit.SECONDS)
      .build();

  private static final int[] SHA256_INITIAL = {
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  };
  private static final int[] SHA256_STATE = {
      0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a,
      0x6c006f49, 0x04bd35ab, 0xfeb0a7e4, 0x03effbd2
  };
  private static final int[] SHA256_SCHEDULE = {
      0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba,
      0xa622ee8c, 0xd1dd9491, 0xc0dd25a0, 0xf9e70ab6,
      0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
      0xd258b060, 0x72766564
  };
  private static final int[] SHA256_K = {
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  };
  private static final int SHA256_ADJ = 0xc9dc06a7;
  private static final int[][] CS64_COEFF = {
      {0xe82e91b1, 0xb32700d0}, {0x44de24c6, 0x88dff51d}, {0x3beb65bc, 0x29514038}, {0xc89c5933, 0xb328cbdf},
      {0x8d1ec211, 0xd405b4d5}, {0x314ef5d5, 0x26e55f3c}, {0xe92491b1, 0x607801c6}, {0xf0a5b9d5, 0x82b2c1fb},
      {0x06064cf3, 0xfa51a3da}, {0xda79fa60, 0x207cc464}, {0xbed20560, 0x3c3c74f3}, {0x89f9c9f8, 0xd2d14b61},
      {0x35fa38c6, 0xbb04a2c1}, {0xcb49e3c6, 0xc5626167}
  };

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    try {
      if (getActionBar() != null) {
        getActionBar().hide();
      }
    } catch (Throwable ignored) {}
    attachTtsBridge();
    registerWeimianBackCallback();
  }

  @Override
  public void onStart() {
    super.onStart();
    attachTtsBridge();
  }

  @Override
  public void onResume() {
    super.onResume();
    attachTtsBridge();
    if (pendingMotionOverlayAfterPerm) {
      pendingMotionOverlayAfterPerm = false;
      String cfg = pendingMotionOverlayCfgJson;
      pendingMotionOverlayCfgJson = null;
      if (canDrawMotionOverlay()) {
        startOrUpdateMotionService(cfg != null ? cfg : "{}");
        notifyMotionOverlayStateAfterDelay(250L);
      } else {
        notifyMotionOverlayStateJs(MotionCuesService.isRunning);
      }
    } else {
      notifyMotionOverlayStateJs(MotionCuesService.isRunning);
    }
  }

  private void notifyMotionOverlayStateAfterDelay(long delayMs) {
    runOnUiThread(() -> {
      try {
        if (getBridge() != null && getBridge().getWebView() != null) {
          getBridge().getWebView().postDelayed(
              () -> notifyMotionOverlayStateJs(MotionCuesService.isRunning),
              delayMs
          );
        }
      } catch (Throwable ignored) {}
    });
  }

  private boolean canDrawMotionOverlay() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
    try {
      return Settings.canDrawOverlays(this);
    } catch (Throwable ignored) {
      return false;
    }
  }

  private void startOrUpdateMotionService(String cfgJson) {
    try {
      Intent intent = new Intent(MainActivity.this, MotionCuesService.class);
      intent.setAction(MotionCuesService.ACTION_START_OR_UPDATE);
      intent.putExtra(MotionCuesService.EXTRA_CONFIG_JSON, cfgJson != null ? cfgJson : "{}");
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        try {
          startForegroundService(intent);
        } catch (Throwable fgsErr) {
          startService(intent);
        }
      } else {
        startService(intent);
      }
    } catch (Throwable ignored) {}
  }

  private void stopMotionService() {
    try {
      Intent intent = new Intent(MainActivity.this, MotionCuesService.class);
      intent.setAction(MotionCuesService.ACTION_STOP);
      stopService(intent);
    } catch (Throwable ignored) {}
  }

  private void requestMotionOverlayPermission(String cfgJson) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
    pendingMotionOverlayAfterPerm = true;
    pendingMotionOverlayCfgJson = cfgJson;
    runOnUiThread(() -> {
      try {
        Intent intent = new Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:" + getPackageName())
        );
        startActivity(intent);
      } catch (Throwable ignored) {
        pendingMotionOverlayAfterPerm = false;
      }
    });
  }

  private void notifyMotionOverlayStateJs(boolean active) {
    final String js = "window.__weimianNativeMotionOverlayChanged && window.__weimianNativeMotionOverlayChanged("
        + (active ? "true" : "false") + ");";
    runOnUiThread(() -> {
      try {
        if (getBridge() != null && getBridge().getWebView() != null) {
          getBridge().getWebView().evaluateJavascript(js, null);
        }
      } catch (Throwable ignored) {}
    });
  }

  @Override
  public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    if (requestCode == REQ_STORAGE_PERM && pendingStoragePermFuture != null) {
      boolean granted = grantResults != null && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
      pendingStoragePermFuture.complete(granted);
    }
  }

  private void registerWeimianBackCallback() {
    if (backCallbackRegistered) return;
    backCallbackRegistered = true;
    try {
      getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
        @Override
        public void handleOnBackPressed() {
          WebView wv = (getBridge() != null) ? getBridge().getWebView() : null;
          if (wv == null) {
            moveTaskToBack(true);
            return;
          }
          wv.evaluateJavascript(
              "(function(){ try { return typeof window.__weimianHandleBack === 'function' ? window.__weimianHandleBack() : 'passthrough'; } catch(e) { return 'passthrough'; } })()",
              value -> runOnUiThread(() -> {
                if ("\\"handled\\"".equals(value)) {
                  return;
                }
                if ("\\"exit\\"".equals(value)) {
                  moveTaskToBack(true);
                  return;
                }
                if (wv.canGoBack()) {
                  wv.goBack();
                } else {
                  moveTaskToBack(true);
                }
              })
          );
        }
      });
    } catch (Throwable ignored) {}
  }

  private void attachTtsBridge() {
    try {
      if (this.getBridge() != null && this.getBridge().getWebView() != null) {
        WebView wv = this.getBridge().getWebView();
        wv.setBackgroundColor(Color.parseColor("#EEF6FF"));
        WebSettings ws = wv.getSettings();
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setGeolocationEnabled(true);
        if (!bridgeAttached) {
          wv.addJavascriptInterface(new EdgeTtsNativeBridge(), "WeimianNativeTts");
          wv.addJavascriptInterface(new FilesNativeBridge(), "WeimianNativeFiles");
          wv.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
              if (url != null && url.startsWith("data:")) {
                new Thread(() -> handleDataUrlDownload(url, contentDisposition, mimeType)).start();
              } else if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                new Thread(() -> handleHttpUrlDownload(url, contentDisposition, mimeType)).start();
              }
            }
          });
          bridgeAttached = true;
        }
      }
    } catch (Throwable ignored) {}
  }

  private static class PendingUpload {
    final File tempFile;
    final FileOutputStream fos;
    final String filename;
    final String mimeType;
    boolean closed = false;

    PendingUpload(File tempFile, FileOutputStream fos, String filename, String mimeType) {
      this.tempFile = tempFile;
      this.fos = fos;
      this.filename = filename;
      this.mimeType = mimeType;
    }
  }

  private static class SaveResult {
    final String path;
    final boolean isPrivateFallback;
    final String errorReason;

    SaveResult(String path, boolean isPrivateFallback, String errorReason) {
      this.path = path;
      this.isPrivateFallback = isPrivateFallback;
      this.errorReason = errorReason;
    }
  }

  private final ConcurrentHashMap<String, PendingUpload> pendingUploads = new ConcurrentHashMap<>();

  private static String sanitizeDownloadFilename(String rawName, String fallbackExt) {
    String clean = (rawName == null ? "" : rawName.trim())
        .replaceAll("[\\\\\\\\/:*?\\"<>|\\\\r\\\\n]", "_");
    if (clean.isEmpty()) {
      clean = "weimian_export_" + System.currentTimeMillis() + fallbackExt;
    }
    return clean;
  }

  private static void copyStreamOrBytes(File sourceFile, byte[] directBytes, OutputStream os) throws Exception {
    if (sourceFile != null) {
      try (InputStream is = new BufferedInputStream(new FileInputStream(sourceFile), 65536)) {
        byte[] buf = new byte[65536];
        int n;
        while ((n = is.read(buf)) != -1) {
          os.write(buf, 0, n);
        }
      }
    } else if (directBytes != null) {
      os.write(directBytes);
    }
    os.flush();
  }

  private String queryDisplayName(Uri uri, String fallbackName) {
    try (Cursor cursor = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
      if (cursor != null && cursor.moveToFirst()) {
        int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
        if (idx >= 0) {
          String name = cursor.getString(idx);
          if (name != null && !name.trim().isEmpty()) {
            return name.trim();
          }
        }
      }
    } catch (Throwable ignored) {}
    return fallbackName;
  }

  private SaveResult tryMediaStoreInsert(Uri collectionUri, String filename, String safeMime, File sourceFile, byte[] directBytes, File weimianPublicDir, StringBuilder errLog) {
    String[] mimeCandidates = new String[]{safeMime, "application/octet-stream", null};
    boolean[] pendingCandidates = new boolean[]{true, true, false};
    String[] relPathCandidates = new String[]{
        Environment.DIRECTORY_DOWNLOADS + "/weimian",
        Environment.DIRECTORY_DOWNLOADS + "/weimian/"
    };
    for (String relPath : relPathCandidates) {
      for (int i = 0; i < mimeCandidates.length; i++) {
        Uri insertedUri = null;
        try {
          ContentValues values = new ContentValues();
          values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
          if (mimeCandidates[i] != null) {
            values.put(MediaStore.MediaColumns.MIME_TYPE, mimeCandidates[i]);
          }
          values.put(MediaStore.MediaColumns.RELATIVE_PATH, relPath);
          if (pendingCandidates[i]) {
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
          }
          insertedUri = getContentResolver().insert(collectionUri, values);
          if (insertedUri == null) continue;

          try (OutputStream os = getContentResolver().openOutputStream(insertedUri)) {
            if (os == null) throw new Exception("openOutputStream returned null");
            copyStreamOrBytes(sourceFile, directBytes, os);
          }

          if (pendingCandidates[i]) {
            try {
              ContentValues doneValues = new ContentValues();
              doneValues.put(MediaStore.MediaColumns.IS_PENDING, 0);
              getContentResolver().update(insertedUri, doneValues, null, null);
            } catch (Throwable ignored) {}
          }

          String actualName = queryDisplayName(insertedUri, filename);
          File scanTarget = new File(weimianPublicDir, actualName);
          try {
            MediaScannerConnection.scanFile(
                MainActivity.this,
                new String[]{scanTarget.getAbsolutePath()},
                new String[]{safeMime},
                null
            );
          } catch (Throwable ignored) {}

          return new SaveResult("Download/weimian/" + actualName, false, null);
        } catch (Throwable err) {
          errLog.append(err.getClass().getSimpleName()).append(": ").append(err.getMessage()).append("; ");
          if (insertedUri != null) {
            try {
              getContentResolver().delete(insertedUri, null, null);
            } catch (Throwable ignoredDel) {}
          }
        }
      }
    }
    return null;
  }

  private SaveResult saveToDownloadsWeimian(String rawFilename, String mimeType, File sourceFile, byte[] directBytes) throws Exception {
    String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "application/octet-stream";
    int semiIdx = safeMime.indexOf(';');
    if (semiIdx > 0) safeMime = safeMime.substring(0, semiIdx).trim();
    String ext = safeMime.contains("json") ? ".json" : (safeMime.contains("png") ? ".png" : ".txt");
    String filename = sanitizeDownloadFilename(rawFilename, ext);

    File publicDownloadDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
    File weimianPublicDir = new File(publicDownloadDir, "weimian");
    StringBuilder errLog = new StringBuilder();

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      SaveResult dlRes = tryMediaStoreInsert(
          MediaStore.Downloads.EXTERNAL_CONTENT_URI,
          filename,
          safeMime,
          sourceFile,
          directBytes,
          weimianPublicDir,
          errLog
      );
      if (dlRes != null) return dlRes;

      try {
        SaveResult filesRes = tryMediaStoreInsert(
            MediaStore.Files.getContentUri("external"),
            filename,
            safeMime,
            sourceFile,
            directBytes,
            weimianPublicDir,
            errLog
        );
        if (filesRes != null) return filesRes;
      } catch (Throwable t) {
        errLog.append(t.getMessage()).append("; ");
      }
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
        CompletableFuture<Boolean> permFuture = new CompletableFuture<>();
        pendingStoragePermFuture = permFuture;
        runOnUiThread(() -> {
          try {
            requestPermissions(new String[]{
                Manifest.permission.WRITE_EXTERNAL_STORAGE,
                Manifest.permission.READ_EXTERNAL_STORAGE
            }, REQ_STORAGE_PERM);
          } catch (Throwable t) {
            permFuture.complete(false);
          }
        });
        try {
          permFuture.get(25, TimeUnit.SECONDS);
        } catch (Throwable ignored) {}
        pendingStoragePermFuture = null;
      }
    }

    try {
      if (!weimianPublicDir.exists()) {
        weimianPublicDir.mkdirs();
      }
      File outFile = new File(weimianPublicDir, filename);
      try (FileOutputStream fos = new FileOutputStream(outFile)) {
        copyStreamOrBytes(sourceFile, directBytes, fos);
      }
      try {
        MediaScannerConnection.scanFile(
            MainActivity.this,
            new String[]{outFile.getAbsolutePath()},
            new String[]{safeMime},
            null
        );
      } catch (Throwable ignored) {}
      return new SaveResult("Download/weimian/" + outFile.getName(), false, null);
    } catch (Throwable directErr) {
      errLog.append(directErr.getMessage());
      File appDir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
      File appWeimianDir = new File(appDir != null ? appDir : getFilesDir(), "weimian");
      if (!appWeimianDir.exists()) appWeimianDir.mkdirs();
      File appFile = new File(appWeimianDir, filename);
      try (FileOutputStream fos = new FileOutputStream(appFile)) {
        copyStreamOrBytes(sourceFile, directBytes, fos);
      }
      return new SaveResult(appFile.getAbsolutePath(), true, errLog.toString());
    }
  }

  private void handleDataUrlDownload(String dataUrl, String contentDisposition, String mimeType) {
    try {
      int commaIdx = dataUrl.indexOf(',');
      if (commaIdx <= 5) return;
      String header = dataUrl.substring(5, commaIdx);
      String dataPart = dataUrl.substring(commaIdx + 1);
      boolean isBase64 = header.contains(";base64");
      String resolvedMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : header.split(";")[0];
      if (resolvedMime == null || resolvedMime.isEmpty()) resolvedMime = "application/json";
      byte[] bytes = isBase64
          ? Base64.decode(dataPart, Base64.DEFAULT)
          : URLDecoder.decode(dataPart, "UTF-8").getBytes(StandardCharsets.UTF_8);
      String guessed = URLUtil.guessFileName(dataUrl, contentDisposition, resolvedMime);
      SaveResult saved = saveToDownloadsWeimian(guessed, resolvedMime, null, bytes);
      runOnUiThread(() -> Toast.makeText(MainActivity.this, "已保存到: " + saved.path, Toast.LENGTH_SHORT).show());
    } catch (Throwable e) {
      runOnUiThread(() -> Toast.makeText(MainActivity.this, "保存失败: " + e.getMessage(), Toast.LENGTH_SHORT).show());
    }
  }

  private void handleHttpUrlDownload(String url, String contentDisposition, String mimeType) {
    try {
      Request req = new Request.Builder().url(url).build();
      try (Response resp = httpClient.newCall(req).execute()) {
        if (!resp.isSuccessful() || resp.body() == null) {
          throw new Exception("HTTP " + resp.code());
        }
        byte[] bytes = resp.body().bytes();
        String cd = resp.header("Content-Disposition");
        String guessed = URLUtil.guessFileName(url, cd != null ? cd : contentDisposition, mimeType);
        SaveResult saved = saveToDownloadsWeimian(guessed, mimeType, null, bytes);
        runOnUiThread(() -> Toast.makeText(MainActivity.this, "已保存到: " + saved.path, Toast.LENGTH_SHORT).show());
      }
    } catch (Throwable e) {
      runOnUiThread(() -> Toast.makeText(MainActivity.this, "保存失败: " + e.getMessage(), Toast.LENGTH_SHORT).show());
    }
  }

  private void resolveFileJs(String reqId, boolean ok, String savedPath, boolean isPrivateFallback, String errorMsg) {
    try {
      JSONObject payload = new JSONObject();
      payload.put("ok", ok);
      payload.put("isPrivateFallback", isPrivateFallback);
      if (ok) payload.put("path", savedPath != null ? savedPath : "");
      else payload.put("error", errorMsg != null ? errorMsg : "Native save file error");
      final String js = "window.__weimianNativeFileResolve && window.__weimianNativeFileResolve("
          + JSONObject.quote(reqId) + ", " + payload.toString() + ");";
      runOnUiThread(() -> {
        try {
          if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(js, null);
          }
        } catch (Throwable ignored) {}
      });
    } catch (Throwable ignored) {}
  }

  private static String escapeXml(String s) {
    if (s == null) return "";
    return s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\\"", "&quot;")
        .replace("'", "&apos;");
  }

  private static int rotr(int v, int n) {
    return (v >>> n) | (v << (32 - n));
  }

  private static int rol16(int v) {
    return (v << 16) | (v >>> 16);
  }

  private static int sigma0(int v) {
    return (v >>> 7) ^ (v << 25) ^ (v >>> 18) ^ (v << 14) ^ (v >>> 3);
  }

  private static int sigma1(int v) {
    return (v >>> 17) ^ (v << 15) ^ (v >>> 19) ^ (v << 13) ^ (v >>> 10);
  }

  private static int[] sha256Rounds(int[] state, int[] words, int firstRound) {
    int a = state[0], b = state[1], c = state[2], d = state[3];
    int e = state[4], f = state[5], g = state[6], h = state[7];
    for (int i = firstRound; i < 64; i++) {
      int k = (firstRound == 14 && i == 14) ? SHA256_ADJ : SHA256_K[i];
      int s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      int ch = (e & f) ^ ((~e) & g);
      int t1 = h + s1 + ch + k + words[i];
      int s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      int maj = (a & b) ^ (a & c) ^ (b & c);
      int t2 = s0 + maj;
      h = g; g = f; f = e; e = d + t1;
      d = c; c = b; b = a; a = t1 + t2;
    }
    return new int[]{a, b, c, d, e, f, g, h};
  }

  private static void expandSchedule(int[] words, int firstWord) {
    for (int i = firstWord; i < 64; i++) {
      words[i] = sigma1(words[i - 2]) + words[i - 7] + sigma0(words[i - 15]) + words[i - 16];
    }
  }

  private static int[] sha256Init(byte[] d7) {
    int[] words = new int[64];
    words[14] = ((d7[0] & 0xFF) << 16) | ((d7[1] & 0xFF) << 8) | (d7[2] & 0xFF);
    words[15] = ((d7[3] & 0xFF) << 24) | ((d7[4] & 0xFF) << 16) | ((d7[5] & 0xFF) << 8) | (d7[6] & 0xFF);
    for (int i = 16; i < 30; i++) {
      int val = SHA256_SCHEDULE[i - 16];
      if (i - 2 >= 14) {
        val += (i == 16) ? (sigma1(words[i - 2]) ^ 0x000b92c0) : sigma1(words[i - 2]);
      }
      if (i - 7 >= 14) val += words[i - 7];
      if (i - 15 >= 14) {
        val += (i == 29) ? (sigma0(words[i - 15]) ^ 0x059c0b80) : sigma0(words[i - 15]);
      }
      words[i] = val;
    }
    words[30] = sigma1(words[28]) + words[23] + sigma0(words[15]) + words[14] + SHA256_ADJ - SHA256_K[14];
    expandSchedule(words, 31);
    int[] working = sha256Rounds(SHA256_STATE, words, 14);
    int[] out = new int[8];
    for (int i = 0; i < 8; i++) out[i] = SHA256_INITIAL[i] + working[i];
    return out;
  }

  private static byte[] edgeSha256Digest(byte[] data) {
    long totalBits = (57L + data.length) * 8L;
    int remLen = data.length - 7;
    int padZeros = (55 - ((57 + data.length) % 64) + 64) % 64;
    byte[] padded = new byte[remLen + 1 + padZeros + 8];
    System.arraycopy(data, 7, padded, 0, remLen);
    padded[remLen] = (byte) 0x80;
    for (int i = 0; i < 8; i++) {
      padded[padded.length - 8 + i] = (byte) ((totalBits >>> (56 - i * 8)) & 0xFF);
    }
    byte[] d7 = new byte[7];
    System.arraycopy(data, 0, d7, 0, 7);
    int[] state = sha256Init(d7);
    int[] words = new int[64];
    for (int off = 0; off < padded.length; off += 64) {
      for (int i = 0; i < 16; i++) {
        int bOff = off + i * 4;
        words[i] = ((padded[bOff] & 0xFF) << 24)
            | ((padded[bOff + 1] & 0xFF) << 16)
            | ((padded[bOff + 2] & 0xFF) << 8)
            | (padded[bOff + 3] & 0xFF);
      }
      expandSchedule(words, 16);
      int[] working = sha256Rounds(state, words, 0);
      for (int i = 0; i < 8; i++) state[i] += working[i];
    }
    byte[] out = new byte[32];
    for (int i = 0; i < 8; i++) {
      out[i * 4] = (byte) ((state[i] >>> 24) & 0xFF);
      out[i * 4 + 1] = (byte) ((state[i] >>> 16) & 0xFF);
      out[i * 4 + 2] = (byte) ((state[i] >>> 8) & 0xFF);
      out[i * 4 + 3] = (byte) (state[i] & 0xFF);
    }
    return out;
  }

  private static int readLeInt(byte[] b, int off) {
    return (b[off] & 0xFF)
        | ((b[off + 1] & 0xFF) << 8)
        | ((b[off + 2] & 0xFF) << 16)
        | ((b[off + 3] & 0xFF) << 24);
  }

  private static String edgeCs64Digest(byte[] data, byte[] digest) {
    int keyA = readLeInt(digest, 0) | 1;
    int keyB = readLeInt(digest, 4) | 1;
    int factor0 = keyA * 0x82893933;
    int factor1 = keyB * 0x82893933;

    byte[] pref = new byte[1 + data.length];
    pref[0] = 0;
    System.arraycopy(data, 0, pref, 1, data.length);
    int wCount = (pref.length + 3) / 4;
    if ((wCount & 1) == 1) wCount++;
    byte[] wBuf = new byte[wCount * 4];
    System.arraycopy(pref, 0, wBuf, 0, pref.length);

    int totalPairs = CS64_COEFF.length + wCount;
    int[] terms = new int[totalPairs];
    int[] offsets = new int[totalPairs];
    for (int i = 0; i < CS64_COEFF.length; i++) {
      terms[i] = CS64_COEFF[i][0] * ((i & 1) == 0 ? factor0 : factor1);
      offsets[i] = CS64_COEFF[i][1];
    }
    for (int idx = 0; idx < wCount; idx++) {
      int w = readLeInt(wBuf, idx * 4);
      int term = w * ((idx & 1) == 0 ? keyA : keyB);
      int off = rol16(w) * ((idx & 1) == 0 ? 0xef0569fb : 0xc31713db);
      if (idx == 0) {
        term += 0xf2f90b1a * factor0;
        off += 0x0b1a0000;
      }
      terms[CS64_COEFF.length + idx] = term;
      offsets[CS64_COEFF.length + idx] = off;
    }

    int swapAcc = 0, swapLast = 0, state = 0, acc = 0;
    for (int i = 0; i < totalPairs; i += 2) {
      int x = terms[i], y = terms[i + 1];
      int t = rol16(offsets[i] + x);
      int q = t * 0x76f50f34;
      swapAcc += rol16(q) * 0xc3efea97 + q;

      t = rol16(offsets[i + 1] + y);
      q = t * 0x1881ce3c;
      swapLast = rol16(q) * 0x35bd1ec9 + q;
      swapAcc += swapLast;

      state = state * keyA + x;
      state = rol16(state) * 0xcf98b111;
      state = rol16(state) * 0x87085b9f;
      state = rol16(state) * 0x12ceb96d;
      state = rol16(state) * 0x257e1d83;
      acc += state;

      t = state * keyB + y;
      t = rol16(t) * 0xa27416f5;
      t = rol16(t) * 0xd38396ff;
      state = rol16(rol16(t) * 0x7c932b89) * 0xbfa49f69;
      acc += state;
    }

    int out0 = swapLast ^ state;
    int out1 = swapAcc ^ acc;
    byte[] outBytes = new byte[]{
        (byte) (out0 & 0xFF), (byte) ((out0 >>> 8) & 0xFF), (byte) ((out0 >>> 16) & 0xFF), (byte) ((out0 >>> 24) & 0xFF),
        (byte) (out1 & 0xFF), (byte) ((out1 >>> 8) & 0xFF), (byte) ((out1 >>> 16) & 0xFF), (byte) ((out1 >>> 24) & 0xFF)
    };
    StringBuilder sb = new StringBuilder();
    for (byte b : outBytes) sb.append(String.format(Locale.US, "%02X", b));
    return sb.toString();
  }

  private static String generateSecMsGec() {
    long unixSec = (long) Math.floor(System.currentTimeMillis() / 1000.0 + clockSkewSec);
    long ticks = unixSec + 11644473600L;
    ticks -= ticks % 300L;
    long winTicks = ticks * 10000000L;
    byte[] data = (winTicks + EDGE_TOKEN).getBytes(StandardCharsets.US_ASCII);
    byte[] digest = edgeSha256Digest(data);
    String cs64 = edgeCs64Digest(data, digest);
    StringBuilder sb = new StringBuilder(cs64).append("-");
    for (byte b : digest) sb.append(String.format(Locale.US, "%02X", b));
    return sb.toString();
  }

  private static String randomHex16() {
    byte[] buf = new byte[16];
    new SecureRandom().nextBytes(buf);
    StringBuilder sb = new StringBuilder();
    for (byte b : buf) {
      sb.append(String.format(Locale.US, "%02X", b));
    }
    return sb.toString();
  }

  private void resolveJs(String reqId, boolean ok, String base64, String errorMsg) {
    try {
      JSONObject payload = new JSONObject();
      payload.put("ok", ok);
      if (ok) payload.put("audioBase64", base64);
      else payload.put("error", errorMsg != null ? errorMsg : "Native EdgeTTS error");
      final String js = "window.__weimianNativeTtsResolve && window.__weimianNativeTtsResolve("
          + JSONObject.quote(reqId) + ", " + payload.toString() + ");";
      runOnUiThread(() -> {
        try {
          if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(js, null);
          }
        } catch (Throwable ignored) {}
      });
    } catch (Throwable ignored) {}
  }

  private void runEdgeSynth(String reqId, String text, String voice, String rate, String pitch, boolean retried) {
    try {
      String connId = UUID.randomUUID().toString().replace("-", "");
      String muid = randomHex16();
      String secMsGec = generateSecMsGec();
      String url = "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1"
          + "?TrustedClientToken=" + EDGE_TOKEN
          + "&Sec-MS-GEC=" + secMsGec
          + "&Sec-MS-GEC-Version=" + EDGE_VER
          + "&ConnectionId=" + connId;

      Request req = new Request.Builder()
          .url(url)
          .header("Pragma", "no-cache")
          .header("Cache-Control", "no-cache")
          .header("Origin", "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold")
          .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0")
          .header("Accept-Language", "en-US,en;q=0.9")
          .header("Cookie", "muid=" + muid + ";")
          .build();

      final ByteArrayOutputStream baos = new ByteArrayOutputStream();
      final AtomicBoolean settled = new AtomicBoolean(false);

      httpClient.newWebSocket(req, new WebSocketListener() {
        @Override
        public void onOpen(WebSocket ws, Response response) {
          try {
            SimpleDateFormat fmt = new SimpleDateFormat("EEE MMM dd yyyy HH:mm:ss", Locale.US);
            fmt.setTimeZone(TimeZone.getTimeZone("GMT"));
            String ts = fmt.format(new Date()) + " GMT+0000 (Coordinated Universal Time)";
            ws.send("X-Timestamp:" + ts + "\\r\\nContent-Type:application/json; charset=utf-8\\r\\nPath:speech.config\\r\\n\\r\\n"
                + "{\\"context\\":{\\"synthesis\\":{\\"audio\\":{\\"metadataoptions\\":{\\"sentenceBoundaryEnabled\\":\\"false\\",\\"wordBoundaryEnabled\\":\\"false\\"},\\"outputFormat\\":\\"audio-24khz-48kbitrate-mono-mp3\\"}}}}\\r\\n");
            String v = (voice != null && !voice.isEmpty()) ? voice : "zh-CN-YunxiNeural";
            String r = (rate != null && !rate.isEmpty()) ? rate : "+0%";
            String p = (pitch != null && !pitch.isEmpty()) ? pitch : "+0Hz";
            String ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>"
                + "<voice name='" + escapeXml(v) + "'>"
                + "<prosody pitch='" + escapeXml(p) + "' rate='" + escapeXml(r) + "' volume='+0%'>"
                + escapeXml(text)
                + "</prosody></voice></speak>";
            String msgId = UUID.randomUUID().toString().replace("-", "");
            ws.send("X-RequestId:" + msgId + "\\r\\nContent-Type:application/ssml+xml\\r\\nX-Timestamp:" + ts + "Z\\r\\nPath:ssml\\r\\n\\r\\n" + ssml);
          } catch (Throwable e) {
            if (settled.compareAndSet(false, true)) {
              resolveJs(reqId, false, null, e.getMessage());
            }
          }
        }

        @Override
        public void onMessage(WebSocket ws, ByteString bytes) {
          byte[] data = bytes.toByteArray();
          if (data.length < 2) return;
          int headerLen = ((data[0] & 0xFF) << 8) | (data[1] & 0xFF);
          if (headerLen + 2 <= data.length) {
            String headerStr = new String(data, 2, headerLen, StandardCharsets.UTF_8);
            if (headerStr.contains("Path:audio")) {
              baos.write(data, 2 + headerLen, data.length - 2 - headerLen);
            }
          }
        }

        @Override
        public void onMessage(WebSocket ws, String textMsg) {
          if (textMsg.contains("Path:turn.end")) {
            if (settled.compareAndSet(false, true)) {
              byte[] audio = baos.toByteArray();
              if (audio.length > 64) {
                resolveJs(reqId, true, Base64.encodeToString(audio, Base64.NO_WRAP), null);
              } else {
                resolveJs(reqId, false, null, "手机直连 EdgeTTS 未返回音频");
              }
            }
            ws.close(1000, "done");
          }
        }

        @Override
        public void onClosing(WebSocket ws, int code, String reason) {
          ws.close(1000, null);
          if (settled.compareAndSet(false, true)) {
            byte[] audio = baos.toByteArray();
            if (audio.length > 64) {
              resolveJs(reqId, true, Base64.encodeToString(audio, Base64.NO_WRAP), null);
            } else {
              resolveJs(reqId, false, null, "EdgeTTS 连接提前关闭");
            }
          }
        }

        @Override
        public void onFailure(WebSocket ws, Throwable t, Response response) {
          if (!retried && response != null && response.code() == 403) {
            try {
              String dateHdr = response.header("Date");
              if (dateHdr != null) {
                SimpleDateFormat rfc = new SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss z", Locale.US);
                Date serverDate = rfc.parse(dateHdr);
                if (serverDate != null) {
                  clockSkewSec = (serverDate.getTime() / 1000.0) - (System.currentTimeMillis() / 1000.0);
                }
              }
              runEdgeSynth(reqId, text, voice, rate, pitch, true);
              return;
            } catch (Throwable ignored) {}
          }
          if (settled.compareAndSet(false, true)) {
            String msg = (response != null ? "HTTP " + response.code() + " " : "") + (t != null ? t.getMessage() : "连接失败");
            resolveJs(reqId, false, null, msg);
          }
        }
      });
    } catch (Throwable e) {
      resolveJs(reqId, false, null, e.getMessage());
    }
  }

  public class EdgeTtsNativeBridge {
    @JavascriptInterface
    public boolean isAvailable() {
      return true;
    }

    @JavascriptInterface
    public void synthesize(String reqId, String text, String voice, String rate, String pitch) {
      new Thread(() -> runEdgeSynth(reqId, text, voice, rate, pitch, false)).start();
    }
  }

  public class FilesNativeBridge {
    @JavascriptInterface
    public boolean isAvailable() {
      return true;
    }

    @JavascriptInterface
    public boolean copyText(String text) {
      try {
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (cm == null) return false;
        ClipData clip = ClipData.newPlainText("未眠", text != null ? text : "");
        cm.setPrimaryClip(clip);
        return true;
      } catch (Throwable ignored) {
        return false;
      }
    }

    @JavascriptInterface
    public void beginSaveFile(String reqId, String filename, String mimeType) {
      try {
        File tempFile = File.createTempFile("wm_up_", ".tmp", getCacheDir());
        FileOutputStream fos = new FileOutputStream(tempFile);
        pendingUploads.put(reqId, new PendingUpload(tempFile, fos, filename, mimeType));
      } catch (Throwable e) {
        resolveFileJs(reqId, false, null, false, "初始化缓存文件失败: " + e.getMessage());
      }
    }

    @JavascriptInterface
    public void appendSaveFileChunk(String reqId, String base64Chunk) {
      PendingUpload upload = pendingUploads.get(reqId);
      if (upload == null) return;
      synchronized (upload) {
        if (upload.closed) return;
        try {
          byte[] chunkBytes = Base64.decode(base64Chunk != null ? base64Chunk : "", Base64.DEFAULT);
          upload.fos.write(chunkBytes);
        } catch (Throwable e) {
          try {
            upload.closed = true;
            upload.fos.close();
          } catch (Throwable ignored) {}
          upload.tempFile.delete();
          pendingUploads.remove(reqId);
          resolveFileJs(reqId, false, null, false, "写入分片失败: " + e.getMessage());
        }
      }
    }

    @JavascriptInterface
    public void finishSaveFile(String reqId) {
      PendingUpload upload = pendingUploads.remove(reqId);
      if (upload == null) {
        resolveFileJs(reqId, false, null, false, "未找到待保存的上传任务");
        return;
      }
      new Thread(() -> {
        try {
          synchronized (upload) {
            if (!upload.closed) {
              upload.fos.flush();
              upload.fos.close();
              upload.closed = true;
            }
          }
          SaveResult saved = saveToDownloadsWeimian(upload.filename, upload.mimeType, upload.tempFile, null);
          String toastMsg = saved.isPrivateFallback
              ? "已保存到应用内部目录: " + saved.path
              : "已保存到 " + saved.path;
          runOnUiThread(() -> Toast.makeText(MainActivity.this, toastMsg, Toast.LENGTH_SHORT).show());
          resolveFileJs(reqId, true, saved.path, saved.isPrivateFallback, saved.errorReason);
        } catch (Throwable e) {
          resolveFileJs(reqId, false, null, false, e.getMessage());
        } finally {
          try {
            upload.tempFile.delete();
          } catch (Throwable ignored) {}
        }
      }).start();
    }

    @JavascriptInterface
    public void abortSaveFile(String reqId) {
      PendingUpload upload = pendingUploads.remove(reqId);
      if (upload == null) return;
      synchronized (upload) {
        try {
          if (!upload.closed) {
            upload.fos.close();
            upload.closed = true;
          }
        } catch (Throwable ignored) {}
        try {
          upload.tempFile.delete();
        } catch (Throwable ignored) {}
      }
    }

    @JavascriptInterface
    public void saveFile(String reqId, String filename, String mimeType, String base64Data) {
      new Thread(() -> {
        try {
          byte[] bytes = Base64.decode(base64Data != null ? base64Data : "", Base64.DEFAULT);
          SaveResult saved = saveToDownloadsWeimian(filename, mimeType, null, bytes);
          String toastMsg = saved.isPrivateFallback
              ? "已保存到应用内部目录: " + saved.path
              : "已保存到 " + saved.path;
          runOnUiThread(() -> Toast.makeText(MainActivity.this, toastMsg, Toast.LENGTH_SHORT).show());
          resolveFileJs(reqId, true, saved.path, saved.isPrivateFallback, saved.errorReason);
        } catch (Throwable e) {
          resolveFileJs(reqId, false, null, false, e.getMessage());
        }
      }).start();
    }

    @JavascriptInterface
    public boolean isMotionCuesOverlaySupported() {
      return true;
    }

    @JavascriptInterface
    public boolean hasMotionCuesOverlayPermission() {
      return canDrawMotionOverlay();
    }

    @JavascriptInterface
    public boolean isMotionCuesOverlayRunning() {
      return MotionCuesService.isRunning;
    }

    @JavascriptInterface
    public void updateMotionCuesOverlay(String cfgJson) {
      // 仅在已有权限且服务应运行时静默更新参数，拖动滑块绝不跳出到系统设置页
      if (canDrawMotionOverlay()) {
        startOrUpdateMotionService(cfgJson);
        notifyMotionOverlayStateAfterDelay(250L);
      } else {
        notifyMotionOverlayStateJs(false);
      }
    }

    @JavascriptInterface
    public void setMotionCuesOverlay(boolean enabled, String cfgJson) {
      if (!enabled) {
        pendingMotionOverlayAfterPerm = false;
        pendingMotionOverlayCfgJson = null;
        stopMotionService();
        notifyMotionOverlayStateJs(false);
        return;
      }
      if (canDrawMotionOverlay()) {
        startOrUpdateMotionService(cfgJson);
        notifyMotionOverlayStateAfterDelay(250L);
      } else {
        requestMotionOverlayPermission(cfgJson);
      }
    }

    @JavascriptInterface
    public boolean setAudioOutputRoute(String mode) {
      try {
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return false;
        String safeMode = mode == null ? "normal" : mode.trim().toLowerCase();
        if ("speaker".equals(safeMode)) {
          am.setMode(AudioManager.MODE_IN_COMMUNICATION);
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            am.clearCommunicationDevice();
            for (AudioDeviceInfo dev : am.getAvailableCommunicationDevices()) {
              if (dev.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) {
                am.setCommunicationDevice(dev);
                break;
              }
            }
          }
          am.setSpeakerphoneOn(true);
          return true;
        }
        if ("earpiece".equals(safeMode)) {
          am.setMode(AudioManager.MODE_IN_COMMUNICATION);
          am.setSpeakerphoneOn(false);
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            for (AudioDeviceInfo dev : am.getAvailableCommunicationDevices()) {
              if (dev.getType() == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) {
                am.setCommunicationDevice(dev);
                break;
              }
            }
          }
          return true;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          am.clearCommunicationDevice();
        }
        am.setSpeakerphoneOn(true);
        am.setMode(AudioManager.MODE_NORMAL);
        return true;
      } catch (Throwable e) {
        return false;
      }
    }
  }
}
`;
}

function buildMotionCuesServiceJava(pkgName) {
  return `package ${pkgName};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.input.InputManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.WindowMetrics;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

public class MotionCuesService extends Service implements SensorEventListener {
  public static final String ACTION_START_OR_UPDATE = "com.weimian.companion.MOTION_CUES_START";
  public static final String ACTION_STOP = "com.weimian.companion.MOTION_CUES_STOP";
  public static final String EXTRA_CONFIG_JSON = "config_json";
  private static final String CHANNEL_ID = "weimian_motion_cues";
  private static final int NOTIFICATION_ID = 4108;

  public static volatile boolean isRunning = false;

  private WindowManager windowManager;
  private SensorManager sensorManager;
  private Sensor linearAccelSensor;
  private Sensor accelSensor;
  private boolean sensorsRegistered = false;
  private float density = 2.5f;

  private final Handler mainHandler = new Handler(Looper.getMainLooper());
  private boolean frameScheduled = false;

  private final List<SingleDotView> dotViews = new ArrayList<>();
  private final List<WindowManager.LayoutParams> dotParams = new ArrayList<>();
  private final List<Integer> lastDotX = new ArrayList<>();
  private final List<Integer> lastDotY = new ArrayList<>();

  private float dotSizeDp = 9f;
  private int dotPairs = 6;
  private float opacity = 0.72f;
  private float sensitivity = 1.0f;
  private int fillColor = Color.rgb(17, 24, 39);
  private int borderColor = Color.rgb(255, 255, 255);
  private String currentTheme = "classic";

  private float gravX = 0f;
  private float gravY = 0f;
  private boolean gravInit = false;
  private float tiltBaseX = 0f;
  private float tiltBaseY = 0f;
  private boolean tiltInit = false;

  private float motionX = 0f;
  private float motionY = 0f;
  private float tiltX = 0f;
  private float tiltY = 0f;
  private float curX = 0f;
  private float curY = 0f;
  private long lastMotionNs = 0L;
  private long lastTiltNs = 0L;

  private int screenW = 1080;
  private int screenH = 2400;

  private final Runnable frameRunnable = new Runnable() {
    @Override
    public void run() {
      frameScheduled = false;
      if (!isRunning || dotViews.isEmpty()) return;

      long nowNs = System.nanoTime();
      boolean motionFresh = (nowNs - lastMotionNs) < 500_000_000L;
      boolean tiltFresh = (nowNs - lastTiltNs) < 500_000_000L;

      motionX *= motionFresh ? 0.90f : 0.80f;
      motionY *= motionFresh ? 0.90f : 0.80f;
      tiltX *= tiltFresh ? 0.90f : 0.80f;
      tiltY *= tiltFresh ? 0.90f : 0.80f;

      float targetX = clamp(motionX + tiltX * 0.85f, -30f * density, 30f * density);
      float targetY = clamp(motionY + tiltY * 0.85f, -46f * density, 46f * density);

      curX += (targetX - curX) * 0.26f;
      curY += (targetY - curY) * 0.26f;
      if (Math.abs(curX) < 0.25f) curX = 0f;
      if (Math.abs(curY) < 0.25f) curY = 0f;

      updateDotPositions();

      if (Math.abs(curX) > 0.25f || Math.abs(curY) > 0.25f || motionFresh || tiltFresh) {
        scheduleFrame();
      }
    }
  };

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  @Override
  public void onCreate() {
    super.onCreate();
    windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
    sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
    DisplayMetrics dm = getResources().getDisplayMetrics();
    density = dm.density > 0f ? dm.density : 2.5f;
    refreshScreenSize();
    if (sensorManager != null) {
      linearAccelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
      accelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
    }
  }

  @Override
  public void onConfigurationChanged(Configuration newConfig) {
    super.onConfigurationChanged(newConfig);
    DisplayMetrics dm = getResources().getDisplayMetrics();
    if (dm.density > 0f) density = dm.density;
    refreshScreenSize();
    updateDotPositions();
  }

  private void refreshScreenSize() {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && windowManager != null) {
        WindowMetrics metrics = windowManager.getMaximumWindowMetrics();
        Rect bounds = metrics.getBounds();
        if (bounds.width() > 0 && bounds.height() > 0) {
          screenW = bounds.width();
          screenH = bounds.height();
          return;
        }
      }
    } catch (Throwable ignored) {}
    DisplayMetrics dm = getResources().getDisplayMetrics();
    if (dm.widthPixels > 0) screenW = dm.widthPixels;
    if (dm.heightPixels > 0) screenH = dm.heightPixels;
  }

  private float resolveSafeWindowAlpha() {
    float maxSafe = 0.78f;
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      try {
        InputManager im = (InputManager) getSystemService(Context.INPUT_SERVICE);
        if (im != null) {
          float sysMax = im.getMaximumObscuringOpacityForTouch();
          if (sysMax > 0.1f && sysMax <= 1.0f) {
            maxSafe = Math.min(maxSafe, Math.max(0.2f, sysMax - 0.04f));
          }
        }
      } catch (Throwable ignored) {}
    }
    return clamp(opacity, 0.2f, maxSafe);
  }

  private void applyPalette(String theme) {
    currentTheme = theme != null ? theme : "classic";
    if ("mist".equals(currentTheme)) {
      fillColor = Color.rgb(148, 163, 184);
      borderColor = Color.rgb(255, 255, 255);
    } else if ("amber".equals(currentTheme)) {
      fillColor = Color.rgb(245, 158, 11);
      borderColor = Color.rgb(255, 251, 235);
    } else if ("sky".equals(currentTheme)) {
      fillColor = Color.rgb(14, 165, 233);
      borderColor = Color.rgb(240, 249, 255);
    } else {
      fillColor = Color.rgb(17, 24, 39);
      borderColor = Color.rgb(255, 255, 255);
    }
  }

  private void applyConfigJson(String json) {
    boolean needRebuild = false;
    try {
      JSONObject obj = new JSONObject(json);
      if (obj.has("dotSize")) {
        float nextSize = clamp((float) obj.optDouble("dotSize", 9.0), 6f, 14f);
        if (Math.abs(nextSize - dotSizeDp) > 0.1f) {
          dotSizeDp = nextSize;
          needRebuild = true;
        }
      }
      if (obj.has("dotPairs")) {
        int p = obj.optInt("dotPairs", 6);
        int nextPairs = (p == 4 || p == 6 || p == 8) ? p : 6;
        if (nextPairs != dotPairs) {
          dotPairs = nextPairs;
          needRebuild = true;
        }
      }
      if (obj.has("opacity")) {
        opacity = clamp((float) obj.optDouble("opacity", 0.78), 0.3f, 1f);
      }
      if (obj.has("sensitivity")) {
        sensitivity = clamp((float) obj.optDouble("sensitivity", 1.0), 0.4f, 2.0f);
      }
      if (obj.has("theme")) {
        applyPalette(obj.optString("theme", "classic"));
      }
    } catch (Throwable ignored) {}

    if (needRebuild || dotViews.isEmpty()) {
      rebuildDotWindows();
    } else {
      float safeAlpha = resolveSafeWindowAlpha();
      for (int i = 0; i < dotViews.size(); i++) {
        SingleDotView v = dotViews.get(i);
        WindowManager.LayoutParams lp = dotParams.get(i);
        v.updateColors(fillColor, borderColor);
        lp.alpha = safeAlpha;
        try {
          windowManager.updateViewLayout(v, lp);
        } catch (Throwable ignored) {}
      }
      updateDotPositions();
    }
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    if (intent != null && ACTION_STOP.equals(intent.getAction())) {
      stopOverlayAndSelf();
      return START_NOT_STICKY;
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
      stopOverlayAndSelf();
      return START_NOT_STICKY;
    }

    startForegroundSafely();
    refreshScreenSize();

    if (intent != null && intent.getStringExtra(EXTRA_CONFIG_JSON) != null) {
      applyConfigJson(intent.getStringExtra(EXTRA_CONFIG_JSON));
    } else if (dotViews.isEmpty()) {
      rebuildDotWindows();
    }

    if (dotViews.isEmpty()) {
      // 悬浮窗未能成功挂载时立即如实标记为未运行，防止网页端圆点也被隐藏
      stopOverlayAndSelf();
      return START_NOT_STICKY;
    }

    isRunning = true;
    registerSensorsIfNeeded();
    return START_STICKY;
  }

  private void startForegroundSafely() {
    try {
      NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm != null) {
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "防晕车",
            NotificationManager.IMPORTANCE_MIN
        );
        channel.setShowBadge(false);
        channel.setSound(null, null);
        nm.createNotificationChannel(channel);
      }

      Intent openIntent = new Intent(this, MainActivity.class);
      int piFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
          ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
          : PendingIntent.FLAG_UPDATE_CURRENT;
      PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, piFlags);

      Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
          ? new Notification.Builder(this, CHANNEL_ID)
          : new Notification.Builder(this);
      builder.setContentTitle("未眠")
          .setContentText("防晕车")
          .setSmallIcon(getApplicationInfo().icon)
          .setOngoing(true)
          .setContentIntent(pi);

      Notification notification = builder.build();
      if (Build.VERSION.SDK_INT >= 34) {
        try {
          startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
          return;
        } catch (Throwable ignored) {}
      }
      startForeground(NOTIFICATION_ID, notification);
    } catch (Throwable ignored) {}
  }

  private void removeAllDotWindows() {
    mainHandler.removeCallbacks(frameRunnable);
    frameScheduled = false;
    if (windowManager != null) {
      for (SingleDotView v : dotViews) {
        try {
          windowManager.removeViewImmediate(v);
        } catch (Throwable ignored) {
          try {
            windowManager.removeView(v);
          } catch (Throwable ignored2) {}
        }
      }
    }
    dotViews.clear();
    dotParams.clear();
    lastDotX.clear();
    lastDotY.clear();
  }

  private void rebuildDotWindows() {
    removeAllDotWindows();
    if (windowManager == null) return;

    int winSizePx = Math.max(12, Math.round((dotSizeDp + 6f) * density));
    int winType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
        ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        : WindowManager.LayoutParams.TYPE_PHONE;
    // 关键修复：不使用全屏窗口，而是每个圆点独立一个小窗，并确保窗口透明度低于 Android 12+ 触摸拦截阈值
    int winFlags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
        | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS;
    float safeAlpha = resolveSafeWindowAlpha();

    int total = dotPairs * 2;
    for (int i = 0; i < total; i++) {
      try {
        SingleDotView view = new SingleDotView(this, density, dotSizeDp, fillColor, borderColor);
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
            winSizePx,
            winSizePx,
            winType,
            winFlags,
            PixelFormat.TRANSLUCENT
        );
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.alpha = safeAlpha;
        lp.x = computeDotX(i, winSizePx);
        lp.y = computeDotY(i, winSizePx);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        windowManager.addView(view, lp);
        dotViews.add(view);
        dotParams.add(lp);
        lastDotX.add(lp.x);
        lastDotY.add(lp.y);
      } catch (Throwable ignored) {}
    }
  }

  private int computeDotX(int idx, int winSizePx) {
    int row = idx / 2;
    boolean isRight = (idx % 2) == 1;
    float scale = 0.88f + (row % 3) * 0.12f;
    float edgeMargin = 8f * density;
    float dx = curX * scale;
    float baseX = isRight ? (screenW - edgeMargin - winSizePx) : edgeMargin;
    return Math.round(clamp(baseX + dx, 0f, Math.max(0, screenW - winSizePx)));
  }

  private int computeDotY(int idx, int winSizePx) {
    int row = idx / 2;
    float pct = dotPairs > 1 ? (0.15f + (row * 0.70f) / (dotPairs - 1)) : 0.5f;
    float scale = 0.88f + (row % 3) * 0.12f;
    float dy = curY * scale;
    float baseY = screenH * pct - (winSizePx * 0.5f);
    return Math.round(clamp(baseY + dy, 0f, Math.max(0, screenH - winSizePx)));
  }

  private void updateDotPositions() {
    if (windowManager == null) return;
    int winSizePx = Math.max(12, Math.round((dotSizeDp + 6f) * density));
    for (int i = 0; i < dotViews.size(); i++) {
      int nx = computeDotX(i, winSizePx);
      int ny = computeDotY(i, winSizePx);
      if (nx == lastDotX.get(i) && ny == lastDotY.get(i)) continue;
      WindowManager.LayoutParams lp = dotParams.get(i);
      lp.x = nx;
      lp.y = ny;
      lastDotX.set(i, nx);
      lastDotY.set(i, ny);
      try {
        windowManager.updateViewLayout(dotViews.get(i), lp);
      } catch (Throwable ignored) {}
    }
  }

  private void scheduleFrame() {
    if (frameScheduled) return;
    frameScheduled = true;
    mainHandler.postDelayed(frameRunnable, 20L);
  }

  private void registerSensorsIfNeeded() {
    if (sensorManager == null || sensorsRegistered) return;
    try {
      if (linearAccelSensor != null) {
        sensorManager.registerListener(this, linearAccelSensor, SensorManager.SENSOR_DELAY_GAME);
      }
      if (accelSensor != null) {
        sensorManager.registerListener(this, accelSensor, SensorManager.SENSOR_DELAY_GAME);
      }
      sensorsRegistered = true;
    } catch (Throwable ignored) {}
  }

  private void unregisterSensors() {
    if (sensorManager == null || !sensorsRegistered) return;
    try {
      sensorManager.unregisterListener(this);
    } catch (Throwable ignored) {}
    sensorsRegistered = false;
  }

  private void stopOverlayAndSelf() {
    isRunning = false;
    unregisterSensors();
    removeAllDotWindows();
    try {
      stopForeground(true);
    } catch (Throwable ignored) {}
    stopSelf();
  }

  @Override
  public void onDestroy() {
    isRunning = false;
    unregisterSensors();
    removeAllDotWindows();
    super.onDestroy();
  }

  @Override
  public void onSensorChanged(SensorEvent event) {
    if (!isRunning || event == null || event.values == null || event.values.length < 2) return;
    int type = event.sensor.getType();
    float vx = event.values[0];
    float vy = event.values[1];
    if (!Float.isFinite(vx) || !Float.isFinite(vy)) return;
    boolean moved = false;

    if (type == Sensor.TYPE_LINEAR_ACCELERATION) {
      float ax = Math.abs(vx) < 0.08f ? 0f : vx;
      float ay = Math.abs(vy) < 0.08f ? 0f : vy;
      if (ax != 0f || ay != 0f) {
        float gain = sensitivity * 16f * density;
        motionX = clamp(-ax * gain, -28f * density, 28f * density);
        motionY = clamp(ay * gain, -44f * density, 44f * density);
        lastMotionNs = System.nanoTime();
        moved = true;
      }
    } else if (type == Sensor.TYPE_ACCELEROMETER) {
      if (!gravInit) {
        gravX = vx;
        gravY = vy;
        gravInit = true;
      }
      gravX = gravX * 0.88f + vx * 0.12f;
      gravY = gravY * 0.88f + vy * 0.12f;

      if (!tiltInit) {
        tiltBaseX = vx;
        tiltBaseY = vy;
        tiltInit = true;
      }
      float dTiltX = vx - tiltBaseX;
      float dTiltY = vy - tiltBaseY;
      tiltBaseX += dTiltX * 0.05f;
      tiltBaseY += dTiltY * 0.05f;

      if (linearAccelSensor == null) {
        float ax = Math.abs(vx - gravX) < 0.08f ? 0f : (vx - gravX);
        float ay = Math.abs(vy - gravY) < 0.08f ? 0f : (vy - gravY);
        if (ax != 0f || ay != 0f) {
          float gain = sensitivity * 16f * density;
          motionX = clamp(-ax * gain, -28f * density, 28f * density);
          motionY = clamp(ay * gain, -44f * density, 44f * density);
          lastMotionNs = System.nanoTime();
          moved = true;
        }
      }

      float tx = Math.abs(dTiltX) < 0.10f ? 0f : dTiltX;
      float ty = Math.abs(dTiltY) < 0.10f ? 0f : dTiltY;
      if (tx != 0f || ty != 0f) {
        float gain = sensitivity * 12f * density;
        tiltX = clamp(tx * gain, -28f * density, 28f * density);
        tiltY = clamp(-ty * gain, -44f * density, 44f * density);
        lastTiltNs = System.nanoTime();
        moved = true;
      }
    }

    if (moved) {
      scheduleFrame();
    }
  }

  @Override
  public void onAccuracyChanged(Sensor sensor, int accuracy) {}

  private static float clamp(float v, float min, float max) {
    return Math.max(min, Math.min(max, v));
  }

  private static class SingleDotView extends View {
    private final Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint strokePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float radiusPx;

    SingleDotView(Context context, float density, float dotSizeDp, int fillColor, int borderColor) {
      super(context);
      setClickable(false);
      setFocusable(false);
      setEnabled(false);
      radiusPx = (dotSizeDp * density) * 0.5f;
      fillPaint.setStyle(Paint.Style.FILL);
      fillPaint.setColor(fillColor);
      strokePaint.setStyle(Paint.Style.STROKE);
      strokePaint.setStrokeWidth(1.5f * density);
      strokePaint.setColor(borderColor);
    }

    void updateColors(int fillColor, int borderColor) {
      fillPaint.setColor(fillColor);
      strokePaint.setColor(borderColor);
      invalidate();
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
      return false;
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
      return false;
    }

    @Override
    protected void onDraw(Canvas canvas) {
      float cx = getWidth() * 0.5f;
      float cy = getHeight() * 0.5f;
      canvas.drawCircle(cx, cy, radiusPx, fillPaint);
      canvas.drawCircle(cx, cy, radiusPx, strokePaint);
    }
  }
}
`;
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (entry.name === 'MainActivity.java') {
      const orig = fs.readFileSync(p, 'utf8');
      const pkgMatch = orig.match(/^\s*package\s+([^;]+);/m);
      const pkgName = pkgMatch ? pkgMatch[1].trim() : 'com.weimian.companion';
      fs.writeFileSync(p, buildMainActivityJava(pkgName));
      fs.writeFileSync(path.join(path.dirname(p), 'MotionCuesService.java'), buildMotionCuesServiceJava(pkgName));
    }
  }
}

if (fs.existsSync(base)) {
  walk(base);
}

// 同步自定义 APP Logo 为 Android 桌面图标（兼容 Adaptive Icon 与传统 mipmap）
const logoSrc = 'public/app-logo.png';
const resRoot = 'android/app/src/main/res';
if (fs.existsSync(logoSrc) && fs.existsSync(resRoot)) {
  const drawableDir = path.join(resRoot, 'drawable');
  const valuesDir = path.join(resRoot, 'values');
  const anydpiDir = path.join(resRoot, 'mipmap-anydpi-v26');
  fs.mkdirSync(drawableDir, { recursive: true });
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.mkdirSync(anydpiDir, { recursive: true });

  fs.copyFileSync(logoSrc, path.join(drawableDir, 'weimian_logo.png'));
  fs.writeFileSync(
    path.join(valuesDir, 'weimian_colors.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="weimian_launcher_bg">#FFFFFF</color>\n    <color name="weimian_splash_bg">#EEF6FF</color>\n</resources>\n'
  );
  fs.writeFileSync(
    path.join(drawableDir, 'weimian_transparent_icon.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n    <size android:width="24dp" android:height="24dp" />\n    <solid android:color="@android:color/transparent" />\n</shape>\n'
  );
  fs.writeFileSync(
    path.join(drawableDir, 'splash.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n    <gradient\n        android:angle="315"\n        android:startColor="#EEF6FF"\n        android:centerColor="#F5EEFF"\n        android:endColor="#E6EFFF"\n        android:type="linear" />\n</shape>\n'
  );
  fs.writeFileSync(
    path.join(drawableDir, 'ic_launcher_logo_inset.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<inset xmlns:android="http://schemas.android.com/apk/res/android"\n    android:drawable="@drawable/weimian_logo"\n    android:inset="16%" />\n'
  );

  const adaptiveXml =
    '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
    '    <background android:drawable="@color/weimian_launcher_bg" />\n' +
    '    <foreground android:drawable="@drawable/ic_launcher_logo_inset" />\n' +
    '</adaptive-icon>\n';
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml);
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml);

  // 删除 Capacitor 默认及旧版各分辨率 drawable*/splash.png（避免启动时弹出拉伸静态图与顶部栏）并同步桌面图标
  for (const entry of fs.readdirSync(resRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const subDir = path.join(resRoot, entry.name);
    if (entry.name.startsWith('mipmap-') && entry.name !== 'mipmap-anydpi-v26') {
      for (const f of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
        const target = path.join(subDir, f);
        if (fs.existsSync(target)) {
          fs.copyFileSync(logoSrc, target);
        }
      }
    }
    if (entry.name.startsWith('drawable')) {
      for (const f of ['splash.png', 'splash.webp', 'splash.jpg']) {
        const splashTarget = path.join(subDir, f);
        if (fs.existsSync(splashTarget)) {
          fs.unlinkSync(splashTarget);
        }
      }
    }
  }

  // 修复 styles.xml 中 AppTheme.NoActionBarLaunch 使用 android:background 导致全屏与标题栏拉伸的问题
  const stylesPath = path.join(valuesDir, 'styles.xml');
  if (fs.existsSync(stylesPath)) {
    let stylesXml = fs.readFileSync(stylesPath, 'utf8');
    const usesAndroidxSplash = stylesXml.includes('Theme.SplashScreen');
    const cleanLaunchStyle = usesAndroidxSplash
      ? [
          '    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">',
          '        <item name="windowSplashScreenBackground">@color/weimian_splash_bg</item>',
          '        <item name="windowSplashScreenAnimatedIcon">@drawable/weimian_transparent_icon</item>',
          '        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>',
          '        <item name="android:windowBackground">@drawable/splash</item>',
          '        <item name="android:windowNoTitle">true</item>',
          '        <item name="android:windowActionBar">false</item>',
          '    </style>',
        ].join('\n')
      : [
          '    <style name="AppTheme.NoActionBarLaunch" parent="Theme.AppCompat.Light.NoActionBar">',
          '        <item name="android:windowBackground">@drawable/splash</item>',
          '        <item name="android:windowNoTitle">true</item>',
          '        <item name="android:windowActionBar">false</item>',
          '    </style>',
        ].join('\n');

    if (/<style[^>]*name="AppTheme\.NoActionBarLaunch"[\s\S]*?<\/style>/.test(stylesXml)) {
      stylesXml = stylesXml.replace(
        /<style[^>]*name="AppTheme\.NoActionBarLaunch"[\s\S]*?<\/style>/,
        cleanLaunchStyle
      );
    } else {
      stylesXml = stylesXml.replace('</resources>', `${cleanLaunchStyle}\n</resources>`);
    }

    // 确保 AppTheme.NoActionBar 也有柔和背景且无标题栏
    stylesXml = stylesXml.replace(
      /(<style[^>]*name="AppTheme\.NoActionBar"[^>]*>)([\s\S]*?)(<\/style>)/,
      (_, openTag, body, closeTag) => {
        let nextBody = body;
        if (!nextBody.includes('android:windowBackground')) {
          nextBody += '\n        <item name="android:windowBackground">@drawable/splash</item>';
        }
        return `${openTag}${nextBody}${closeTag}`;
      }
    );

    fs.writeFileSync(stylesPath, stylesXml);
  }
}

