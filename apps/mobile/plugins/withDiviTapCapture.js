const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withEntitlementsPlist,
  withGradleProperties,
  withInfoPlist,
} = require('@expo/config-plugins');
/** Changes the generated file or stops the build: a silent miss would only show up as a broken release. */
function replaceOrThrow(contents, pattern, replacement, what) {
  const next = contents.replace(pattern, replacement);
  if (next === contents) throw new Error(`withDiviTapCapture: could not set ${what}; Expo's build.gradle template has changed.`);
  return next;
}

const fs = require('node:fs');
const path = require('node:path');

const APP_INSTRUMENTATION_TEST = `package com.divitap.app

import android.content.Intent
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
import com.divitap.capture.DiviTapQuickActionReceiver
import com.divitap.capture.core.CaptureStore
import com.divitap.capture.core.UserDecision
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NotificationCaptureAppTest {
  private val context = InstrumentationRegistry.getInstrumentation().targetContext
  private lateinit var store: CaptureStore

  @Before
  fun setUp() {
    store = CaptureStore(context)
    store.clearAll()
    store.setTestPackageAllowed(true)
  }

  @After
  fun tearDown() {
    store.clearAll()
    store.setTestPackageAllowed(false)
  }

  @Test
  fun listenerCapturesShellPaymentWithoutActivityAndQuickActionUpdatesQueue() {
    val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
    val appPkg = context.packageName

    device.executeShellCommand(
      "cmd notification allow_listener $appPkg/com.divitap.capture.DiviTapNotificationListenerService"
    )

    val bindDeadline = System.currentTimeMillis() + 15000L
    var isLive = false
    while (System.currentTimeMillis() < bindDeadline && !isLive) {
      val dump = device.executeShellCommand("dumpsys notification --noredact")
      val liveSection = dump.substringAfter("Live notification listeners", "")
        .substringBefore("Snoozed notification listeners", "")
      if (liveSection.contains("DiviTapNotificationListenerService")) {
        isLive = true
      } else {
        Thread.sleep(500)
      }
    }
    assertTrue("Expected DiviTapNotificationListenerService to bind as a live listener", isLive)

    val scriptFile = java.io.File(context.externalCacheDir, "divitap_inst_post.sh")
    scriptFile.writeText(
      "cmd notification post -t 'Google Wallet' divitap_inst_test 'Paid \\$19.25 at Sweetgreen with Visa *4242'\\n"
    )
    try {
      device.executeShellCommand("sh \${scriptFile.absolutePath}")
    } finally {
      scriptFile.delete()
    }

    val deadline = System.currentTimeMillis() + 8000L
    var capturedId: String? = null
    while (System.currentTimeMillis() < deadline && capturedId == null) {
      val match = store.listAll().firstOrNull {
        it.amountMinor == 1925L && it.merchant == "Sweetgreen"
      }
      if (match != null) {
        capturedId = match.id
      } else {
        Thread.sleep(300)
      }
    }
    assertTrue("Expected NotificationListenerService to capture injected payment", capturedId != null)

    val receiver = DiviTapQuickActionReceiver()
    val intent = Intent(DiviTapQuickActionReceiver.ACTION_MARK_SHARE_LAST_GROUP).apply {
      putExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID, capturedId)
    }
    receiver.onReceive(context, intent)

    val updated = store.listAll().first { it.id == capturedId }
    assertEquals(UserDecision.SHARED, updated.decision)
  }
}
`;

function setGradleProperty(props, key, value) {
  const existing = props.find((p) => p.type === 'property' && p.key === key);
  if (existing) existing.value = value;
  else props.push({ type: 'property', key, value });
}

function withDiviTapCapture(config) {
  // Release builds: R8 minify (already Expo's default) plus unused-resource shrinking.
  config = withGradleProperties(config, (cfg) => {
    setGradleProperty(cfg.modResults, 'android.enableMinifyInReleaseBuilds', 'true');
    setGradleProperty(cfg.modResults, 'android.enableShrinkResourcesInReleaseBuilds', 'true');
    return cfg;
  });

  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    manifest.manifest['uses-permission'] = manifest.manifest['uses-permission'] || [];
    for (const perm of [
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ]) {
      const exists = manifest.manifest['uses-permission'].some(
        (p) => p.$['android:name'] === perm
      );
      if (!exists) {
        manifest.manifest['uses-permission'].push({
          $: { 'android:name': perm },
        });
      }
    }

    const app = manifest.manifest.application[0];
    app.activity = app.activity || [];
    // The old Quick Route card screen is gone (the banner is drawn by the service); drop it from old manifests.
    app.activity = app.activity.filter(
      (a) => a.$['android:name'] !== 'com.divitap.capture.CaptureQuickPopupActivity'
    );
    app.service = app.service || [];
    const svcName = 'com.divitap.capture.DiviTapNotificationListenerService';
    if (!app.service.some((s) => s.$['android:name'] === svcName)) {
      app.service.push({
        $: {
          'android:name': svcName,
          'android:label': 'DiviTap Payment Capture',
          'android:permission': 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [
              {
                $: {
                  'android:name': 'android.service.notification.NotificationListenerService',
                },
              },
            ],
          },
        ],
      });
    }

    app.receiver = app.receiver || [];
    const recName = 'com.divitap.capture.DiviTapQuickActionReceiver';
    if (!app.receiver.some((r) => r.$['android:name'] === recName)) {
      app.receiver.push({
        $: {
          'android:name': recName,
          'android:exported': 'false',
        },
      });
    }
    const bootRecName = 'com.divitap.capture.DiviTapBootReceiver';
    if (!app.receiver.some((r) => r.$['android:name'] === bootRecName)) {
      app.receiver.push({
        $: {
          'android:name': bootRecName,
          'android:enabled': 'true',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [
              { $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } },
              { $: { 'android:name': 'android.intent.action.LOCKED_BOOT_COMPLETED' } },
              { $: { 'android:name': 'android.intent.action.MY_PACKAGE_REPLACED' } },
            ],
          },
        ],
      });
    }

    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('debuggableVariants = []')) {
      contents = contents.replace(
        'autolinkLibrariesWithApp()',
        'debuggableVariants = []\n    autolinkLibrariesWithApp()'
      );
    }
    if (!contents.includes('buildStagingDirectory')) {
      contents = contents.replace(
        "namespace 'com.divitap.app'",
        "namespace 'com.divitap.app'\n    externalNativeBuild { cmake { buildStagingDirectory file(System.getProperty('os.name').toLowerCase().contains('win') ? 'C:/jc' : new File(System.getProperty('java.io.tmpdir'), 'jcxx')) } }\n    defaultConfig { externalNativeBuild { cmake { arguments '-DCMAKE_OBJECT_PATH_MAX=240' } } }"
      );
    }
    if (!contents.includes('DIVITAP_UPLOAD_STORE_FILE')) {
      // Release signing: reads the upload key from gradle properties or env, never from git.
      // Without an upload key the release build uses the debug key, but only when -PallowDebugSignedRelease=true (guard below).
      contents = replaceOrThrow(
        contents,
        'signingConfigs {',
        `signingConfigs {
        release {
            def storePath = findProperty('DIVITAP_UPLOAD_STORE_FILE') ?: System.getenv('DIVITAP_UPLOAD_STORE_FILE')
            if (storePath) {
                storeFile file(storePath)
                storePassword findProperty('DIVITAP_UPLOAD_STORE_PASSWORD') ?: System.getenv('DIVITAP_UPLOAD_STORE_PASSWORD')
                keyAlias findProperty('DIVITAP_UPLOAD_KEY_ALIAS') ?: System.getenv('DIVITAP_UPLOAD_KEY_ALIAS')
                keyPassword findProperty('DIVITAP_UPLOAD_KEY_PASSWORD') ?: System.getenv('DIVITAP_UPLOAD_KEY_PASSWORD')
            }
        }`,
        'the release signing key'
      );
      contents = replaceOrThrow(
        contents,
        /(buildTypes \{[^]*?release \{[^]*?)signingConfig signingConfigs\.debug/,
        '$1signingConfig((findProperty(\'DIVITAP_UPLOAD_STORE_FILE\') ?: System.getenv(\'DIVITAP_UPLOAD_STORE_FILE\')) ? signingConfigs.release : signingConfigs.debug)',
        'release signing'
      );
    }
    if (!contents.includes('allowDebugSignedRelease')) {
      // Never produce a debug-signed release by accident: fail before any work unless the upload key
      // is set, or a local smoke test opts in with -PallowDebugSignedRelease=true.
      contents += `
gradle.taskGraph.whenReady { graph ->
    // EAS Build signs release builds with the keystore it keeps on Expo's servers.
    def hasUploadKey = findProperty('DIVITAP_UPLOAD_STORE_FILE') ?: System.getenv('DIVITAP_UPLOAD_STORE_FILE') ?: System.getenv('EAS_BUILD')
    def allowDebugSigned = (findProperty('allowDebugSignedRelease') ?: 'false').toString().toBoolean()
    def buildsRelease = graph.allTasks.any { it.project == project && it.name ==~ /(bundle|assemble|package)Release/ }
    if (buildsRelease && !hasUploadKey && !allowDebugSigned) {
        throw new GradleException('Release build has no upload key. Set DIVITAP_UPLOAD_STORE_FILE and the other DIVITAP_UPLOAD_* values (docs/operations/release.md), or pass -PallowDebugSignedRelease=true for a local test build that must never be uploaded.')
    }
}
`;
    }
    if (!contents.includes('testInstrumentationRunner')) {
      contents = replaceOrThrow(
        contents,
        /versionName .*/,
        '$&\n        testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"',
        'the instrumentation test runner'
      );
    }
    if (!contents.includes('androidx.test.uiautomator:uiautomator')) {
      contents += `
dependencies {
    androidTestImplementation 'androidx.test.ext:junit:1.2.1'
    androidTestImplementation 'androidx.test:runner:1.6.2'
    androidTestImplementation 'androidx.test.uiautomator:uiautomator:2.3.0'
}
`;
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const testDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/androidTest/java/com/divitap/app'
      );
      fs.mkdirSync(testDir, { recursive: true });
      fs.writeFileSync(
        path.join(testDir, 'NotificationCaptureAppTest.kt'),
        APP_INSTRUMENTATION_TEST,
        'utf8'
      );
      return cfg;
    },
  ]);

  config = withInfoPlist(config, (cfg) => {
    const plist = cfg.modResults;
    if (!plist.NSCameraUsageDescription) {
      plist.NSCameraUsageDescription =
        'DiviTap scans only the receipt total, currency, and merchant on-device.';
    }
    if (!plist.NSPhotoLibraryUsageDescription) {
      plist.NSPhotoLibraryUsageDescription =
        'DiviTap reads selected receipt photos on-device to extract only the total amount.';
    }
    const urlTypes = plist.CFBundleURLTypes || [];
    const hasDiviTapScheme = urlTypes.some(
      (entry) => Array.isArray(entry.CFBundleURLSchemes) && entry.CFBundleURLSchemes.includes('divitap')
    );
    if (!hasDiviTapScheme) {
      urlTypes.push({ CFBundleURLSchemes: ['divitap'] });
      plist.CFBundleURLTypes = urlTypes;
    }
    return cfg;
  });

  config = withEntitlementsPlist(config, (cfg) => {
    const groups = cfg.modResults['com.apple.security.application-groups'] || [];
    if (!groups.includes('group.com.divitap.app')) {
      groups.push('group.com.divitap.app');
    }
    cfg.modResults['com.apple.security.application-groups'] = groups;
    return cfg;
  });

  return config;
}

module.exports = withDiviTapCapture;
