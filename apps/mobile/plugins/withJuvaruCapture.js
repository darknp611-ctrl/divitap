const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withEntitlementsPlist,
  withGradleProperties,
  withInfoPlist,
} = require('@expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const APP_INSTRUMENTATION_TEST = `package com.juvaru.app

import android.content.Intent
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
import com.juvaru.capture.JuvaruQuickActionReceiver
import com.juvaru.capture.core.CaptureStore
import com.juvaru.capture.core.UserDecision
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
      "cmd notification allow_listener $appPkg/com.juvaru.capture.JuvaruNotificationListenerService"
    )

    val bindDeadline = System.currentTimeMillis() + 15000L
    var isLive = false
    while (System.currentTimeMillis() < bindDeadline && !isLive) {
      val dump = device.executeShellCommand("dumpsys notification --noredact")
      val liveSection = dump.substringAfter("Live notification listeners", "")
        .substringBefore("Snoozed notification listeners", "")
      if (liveSection.contains("JuvaruNotificationListenerService")) {
        isLive = true
      } else {
        Thread.sleep(500)
      }
    }
    assertTrue("Expected JuvaruNotificationListenerService to bind as a live listener", isLive)

    val scriptFile = java.io.File(context.externalCacheDir, "juvaru_inst_post.sh")
    scriptFile.writeText(
      "cmd notification post -t 'Google Wallet' juvaru_inst_test 'Paid \\$19.25 at Sweetgreen with Visa *4242'\\n"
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

    val receiver = JuvaruQuickActionReceiver()
    val intent = Intent(JuvaruQuickActionReceiver.ACTION_MARK_SHARE_LAST_GROUP).apply {
      putExtra(JuvaruQuickActionReceiver.EXTRA_CAPTURE_ID, capturedId)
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

function withJuvaruCapture(config) {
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
    const popupActName = 'com.juvaru.capture.CaptureQuickPopupActivity';
    if (!app.activity.some((a) => a.$['android:name'] === popupActName)) {
      app.activity.push({
        $: {
          'android:name': popupActName,
          'android:theme': '@android:style/Theme.DeviceDefault.Dialog.Alert',
          'android:excludeFromRecents': 'true',
          'android:launchMode': 'singleInstance',
          'android:exported': 'false',
        },
      });
    }
    app.service = app.service || [];
    const svcName = 'com.juvaru.capture.JuvaruNotificationListenerService';
    if (!app.service.some((s) => s.$['android:name'] === svcName)) {
      app.service.push({
        $: {
          'android:name': svcName,
          'android:label': 'Juvaru Payment Capture',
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
    const recName = 'com.juvaru.capture.JuvaruQuickActionReceiver';
    if (!app.receiver.some((r) => r.$['android:name'] === recName)) {
      app.receiver.push({
        $: {
          'android:name': recName,
          'android:exported': 'false',
        },
      });
    }
    const bootRecName = 'com.juvaru.capture.JuvaruBootReceiver';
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
        "namespace 'com.juvaru.app'",
        "namespace 'com.juvaru.app'\n    externalNativeBuild { cmake { buildStagingDirectory file(System.getProperty('os.name').toLowerCase().contains('win') ? 'C:/jc' : new File(System.getProperty('java.io.tmpdir'), 'jcxx')) } }\n    defaultConfig { externalNativeBuild { cmake { arguments '-DCMAKE_OBJECT_PATH_MAX=160' } } }"
      );
    }
    if (!contents.includes('JUVARU_UPLOAD_STORE_FILE')) {
      // Release signing: reads the upload key from gradle properties or env, never from git.
      // Without an upload key the release build uses the debug key, but only when -PallowDebugSignedRelease=true (guard below).
      contents = contents.replace(
        'signingConfigs {',
        `signingConfigs {
        release {
            def storePath = findProperty('JUVARU_UPLOAD_STORE_FILE') ?: System.getenv('JUVARU_UPLOAD_STORE_FILE')
            if (storePath) {
                storeFile file(storePath)
                storePassword findProperty('JUVARU_UPLOAD_STORE_PASSWORD') ?: System.getenv('JUVARU_UPLOAD_STORE_PASSWORD')
                keyAlias findProperty('JUVARU_UPLOAD_KEY_ALIAS') ?: System.getenv('JUVARU_UPLOAD_KEY_ALIAS')
                keyPassword findProperty('JUVARU_UPLOAD_KEY_PASSWORD') ?: System.getenv('JUVARU_UPLOAD_KEY_PASSWORD')
            }
        }`
      );
      contents = contents.replace(
        /(release \{\s*\/\/ Caution![^]*?)signingConfig signingConfigs\.debug/,
        '$1signingConfig((findProperty(\'JUVARU_UPLOAD_STORE_FILE\') ?: System.getenv(\'JUVARU_UPLOAD_STORE_FILE\')) ? signingConfigs.release : signingConfigs.debug)'
      );
    }
    if (!contents.includes('allowDebugSignedRelease')) {
      // Never produce a debug-signed release by accident: fail before any work unless the upload key
      // is set, or a local smoke test opts in with -PallowDebugSignedRelease=true.
      contents += `
gradle.taskGraph.whenReady { graph ->
    def hasUploadKey = findProperty('JUVARU_UPLOAD_STORE_FILE') ?: System.getenv('JUVARU_UPLOAD_STORE_FILE')
    def allowDebugSigned = (findProperty('allowDebugSignedRelease') ?: 'false').toString().toBoolean()
    def buildsRelease = graph.allTasks.any { it.project == project && it.name ==~ /(bundle|assemble|package)Release/ }
    if (buildsRelease && !hasUploadKey && !allowDebugSigned) {
        throw new GradleException('Release build has no upload key. Set JUVARU_UPLOAD_STORE_FILE and the other JUVARU_UPLOAD_* values (docs/RELEASE.md), or pass -PallowDebugSignedRelease=true for a local test build that must never be uploaded.')
    }
}
`;
    }
    if (!contents.includes('testInstrumentationRunner')) {
      contents = contents.replace(
        'versionName "0.1.0"',
        'versionName "0.1.0"\n        testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"'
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
        'app/src/androidTest/java/com/juvaru/app'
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
        'Juvaru scans only the receipt total, currency, and merchant on-device.';
    }
    if (!plist.NSPhotoLibraryUsageDescription) {
      plist.NSPhotoLibraryUsageDescription =
        'Juvaru reads selected receipt photos on-device to extract only the total amount.';
    }
    const urlTypes = plist.CFBundleURLTypes || [];
    const hasJuvaruScheme = urlTypes.some(
      (entry) => Array.isArray(entry.CFBundleURLSchemes) && entry.CFBundleURLSchemes.includes('juvaru')
    );
    if (!hasJuvaruScheme) {
      urlTypes.push({ CFBundleURLSchemes: ['juvaru'] });
      plist.CFBundleURLTypes = urlTypes;
    }
    return cfg;
  });

  config = withEntitlementsPlist(config, (cfg) => {
    const groups = cfg.modResults['com.apple.security.application-groups'] || [];
    if (!groups.includes('group.com.juvaru.app')) {
      groups.push('group.com.juvaru.app');
    }
    cfg.modResults['com.apple.security.application-groups'] = groups;
    return cfg;
  });

  return config;
}

module.exports = withJuvaruCapture;
