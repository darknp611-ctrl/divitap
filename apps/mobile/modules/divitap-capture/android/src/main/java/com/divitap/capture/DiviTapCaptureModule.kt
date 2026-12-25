package com.divitap.capture

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.divitap.capture.core.CaptureStore
import com.divitap.capture.core.NotificationParser
import com.divitap.capture.core.ParseResult
import com.divitap.capture.core.SignedConfigManager
import com.divitap.capture.core.UserDecision
import com.divitap.capture.core.VerifyEnvelopeOutcome
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DiviTapCaptureModule : Module() {
  private val context
    get() = requireNotNull(appContext.reactContext)

  private val billingClient = lazy { PlayBilling(context) }
  private val billing by billingClient

  override fun definition() = ModuleDefinition {
    Name("DiviTapCapture")

    Events("onCaptureEvent")

    OnCreate {
      CaptureEventBridge.listener = { captureId ->
        try {
          sendEvent("onCaptureEvent", mapOf("captureId" to captureId))
        } catch (_: Exception) {
          // React bridge may not be attached yet.
        }
      }
    }

    OnDestroy {
      CaptureEventBridge.listener = null
      if (billingClient.isInitialized()) billing.close()
    }

    Function("isDebugBuild") {
      BuildConfig.DEBUG
    }

    Function("isNotificationAccessEnabled") {
      val flat = Settings.Secure.getString(
        context.contentResolver,
        "enabled_notification_listeners"
      ).orEmpty()
      val cn = ComponentName(context, DiviTapNotificationListenerService::class.java).flattenToString()
      flat.split(":").any { it.equals(cn, ignoreCase = true) }
    }

    Function("openNotificationAccessSettings") {
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      true
    }

    Function("openAppDetailsSettings") {
      val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
        data = Uri.fromParts("package", context.packageName, null)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      true
    }

    Function("isIgnoringBatteryOptimizations") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function true
      val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return@Function false
      pm.isIgnoringBatteryOptimizations(context.packageName)
    }

    Function("requestIgnoreBatteryOptimizations") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function true
      // Settings list instead of the direct prompt: REQUEST_IGNORE_BATTERY_OPTIMIZATIONS is restricted on Google Play.
      val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      true
    }

    Function("canDrawOverlays") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function true
      Settings.canDrawOverlays(context)
    }

    Function("openOverlaySettings") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function true
      val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION).apply {
        data = Uri.parse("package:${context.packageName}")
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      true
    }

    Function("setRoutingTargets") { targetsJson: String ->
      CaptureStore.get(context).setRoutingTargetsJson(targetsJson)
      true
    }

    Function("getPendingRouteCommands") {
      CaptureStore.get(context).listPendingRouteCommands().map { cmd ->
        mapOf(
          "id" to cmd.id,
          "captureId" to cmd.captureId,
          "amountMinor" to cmd.amountMinor.toDouble(),
          "currency" to cmd.currency,
          "merchant" to cmd.merchant,
          "decision" to cmd.decision.name,
          "targetType" to cmd.targetType,
          "targetId" to cmd.targetId,
          "targetName" to cmd.targetName,
          "participantIdsJson" to cmd.participantIdsJson,
          "createdAtMs" to cmd.createdAtMs.toDouble()
        )
      }
    }

    Function("ackRouteCommand") { commandId: String ->
      CaptureStore.get(context).ackRouteCommand(commandId)
    }

    Function("isTestPackageAllowed") {
      CaptureStore.get(context).isTestPackageAllowed()
    }

    Function("setTestPackageAllowed") { enabled: Boolean ->
      CaptureStore.get(context).setTestPackageAllowed(enabled)
    }

    Function("getAllowlist") {
      CaptureStore.get(context).getUserAllowlist().sorted()
    }

    Function("setAllowlist") { packages: List<String> ->
      CaptureStore.get(context).setUserAllowlist(packages).sorted()
    }

    Function("getFallbackCurrency") {
      CaptureStore.get(context).getFallbackCurrency()
    }

    Function("setFallbackCurrency") { currency: String ->
      CaptureStore.get(context).setFallbackCurrency(currency)
    }

    Function("getPendingInbox") {
      CaptureStore.get(context).listAll().map { r ->
        mapOf(
          "id" to r.id,
          "fingerprint" to r.fingerprint,
          "sourcePackage" to r.sourcePackage,
          "amountMinor" to r.amountMinor.toDouble(),
          "currency" to r.currency,
          "merchant" to r.merchant,
          "cardLast4" to r.cardLast4,
          "status" to r.status.name,
          "decision" to r.decision.name,
          "linkedCaptureId" to r.linkedCaptureId,
          "confidence" to r.confidence,
          "createdAtMs" to r.createdAtMs.toDouble(),
          "updatedAtMs" to r.updatedAtMs.toDouble(),
          "needsDetails" to r.needsDetails
        )
      }
    }

    Function("getDebugLogs") {
      CaptureStore.get(context).listDebugLogs().map { d ->
        mapOf(
          "id" to d.id,
          "timestampMs" to d.timestampMs.toDouble(),
          "packageName" to d.packageName,
          "channelId" to d.channelId,
          "outcome" to d.outcome.name,
          "reason" to d.reason,
          "summary" to d.summary
        )
      }
    }

    Function("clearDebugLogs") {
      CaptureStore.get(context).clearDebugLogs()
      true
    }

    Function("applyDecision") { captureId: String, decision: String ->
      val parsedDecision = UserDecision.valueOf(decision.uppercase())
      CaptureStore.get(context).updateDecision(captureId, parsedDecision)
    }

    Function("deleteIgnoredCaptures") { ids: List<String> ->
      CaptureStore.get(context).deleteIgnored(ids)
    }

    Function("clearInbox") {
      CaptureStore.get(context).clearAll()
      true
    }

    Function("generateRandomHexKey") {
      val bytes = ByteArray(32)
      java.security.SecureRandom().nextBytes(bytes)
      bytes.joinToString("") { "%02x".format(it) }
    }

    Function("getParserConfigVersion") {
      SignedConfigManager.getCurrentVersion(context).toInt()
    }

    Function("applySignedParserConfig") { envelopeJson: String ->
      when (val outcome = SignedConfigManager.verifyAndApplyEnvelope(context, envelopeJson)) {
        is VerifyEnvelopeOutcome.Accepted -> mapOf(
          "valid" to true,
          "version" to outcome.version.toInt(),
          "templateCount" to outcome.templates.size
        )
        is VerifyEnvelopeOutcome.Rejected -> mapOf(
          "valid" to false,
          "reason" to outcome.reason
        )
      }
    }

    Function("postSettlementNotice") { id: String, title: String, body: String ->
      DiviTapNotificationListenerService.postSettlementNotice(context, id, title, body)
    }

    AsyncFunction("getPremiumPlans") { promise: Promise -> billing.plans(promise) }

    AsyncFunction("buyPremium") { offerToken: String, userId: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) promise.reject("BILLING", "The app is not on screen", null) else billing.buy(activity, offerToken, userId, promise)
    }

    AsyncFunction("getOwnedPremium") { promise: Promise -> billing.owned(promise) }

    AsyncFunction("renderReportPdf") { docJson: String, fileUri: String ->
      val out = java.io.File(requireNotNull(Uri.parse(fileUri).path)).canonicalFile
      require(out.startsWith(context.cacheDir.canonicalFile)) { "Reports are written to the app's cache only" }
      ReportPdf.write(docJson, out)
      true
    }

    Function("isDigestModeEnabled") {
      CaptureStore.get(context).isDigestModeEnabled()
    }

    Function("setDigestModeEnabled") { enabled: Boolean ->
      CaptureStore.get(context).setDigestModeEnabled(enabled)
    }

    Function("setDailyAlertLimit") { limit: Int ->
      CaptureStore.get(context).setDailyAlertLimit(limit)
    }

    Function("scanReceiptTextTotalOnly") { rawText: String ->
      val now = System.currentTimeMillis()
      when (val res = NotificationParser.parseReceiptTotalOnly(rawText, now, fallbackCurrency = CaptureStore.get(context).getFallbackCurrency())) {
        is ParseResult.Captured -> {
          val record = CaptureStore.get(context).ingest(res.capture)
          mapOf(
            "ok" to true,
            "id" to record.id,
            "amountMinor" to record.amountMinor.toDouble(),
            "currency" to record.currency,
            "merchant" to record.merchant,
            "needsDetails" to record.needsDetails
          )
        }
        is ParseResult.Ignored -> mapOf(
          "ok" to false,
          "reason" to res.reason
        )
      }
    }

    AsyncFunction("scanReceiptImageUri") { uriString: String ->
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      try {
        val image = InputImage.fromFilePath(context, Uri.parse(uriString))
        val visionText = Tasks.await(recognizer.process(image))
        // Raw recognized receipt text stays only in RAM during parse and is discarded immediately.
        val rawText = visionText.text
        val now = System.currentTimeMillis()
        when (val res = NotificationParser.parseReceiptTotalOnly(rawText, now, fallbackCurrency = CaptureStore.get(context).getFallbackCurrency())) {
          is ParseResult.Captured -> {
            val record = CaptureStore.get(context).ingest(res.capture)
            mapOf(
              "ok" to true,
              "id" to record.id,
              "amountMinor" to record.amountMinor.toDouble(),
              "currency" to record.currency,
              "merchant" to record.merchant,
              "needsDetails" to record.needsDetails
            )
          }
          is ParseResult.Ignored -> mapOf(
            "ok" to false,
            "reason" to res.reason
          )
        }
      } catch (e: Exception) {
        mapOf(
          "ok" to false,
          "reason" to (e.message ?: "ocr_failed")
        )
      } finally {
        recognizer.close()
      }
    }
  }
}
