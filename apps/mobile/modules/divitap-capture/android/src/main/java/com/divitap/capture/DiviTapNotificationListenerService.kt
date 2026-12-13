package com.divitap.capture

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.RemoteInput
import com.divitap.capture.core.CaptureDebugLogEntry
import com.divitap.capture.core.CaptureDebugOutcome
import com.divitap.capture.core.CaptureRecord
import com.divitap.capture.core.CaptureStore
import com.divitap.capture.core.NotificationParser
import com.divitap.capture.core.ParseResult
import java.util.UUID

object CaptureEventBridge {
  @Volatile
  var listener: ((String) -> Unit)? = null

  fun emit(captureId: String) {
    listener?.invoke(captureId)
  }
}

class DiviTapNotificationListenerService : NotificationListenerService() {

  override fun onListenerDisconnected() {
    super.onListenerDisconnected()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      try {
        requestRebind(ComponentName(applicationContext, DiviTapNotificationListenerService::class.java))
      } catch (_: SecurityException) {
        // Permission revoked by user.
      }
    }
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val pkg = sbn.packageName ?: return
    if (pkg == applicationContext.packageName) return
    if ((sbn.notification.flags and Notification.FLAG_ONGOING_EVENT) != 0) return

    val extras = sbn.notification?.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
    val linesText = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
      ?.joinToString(" ") { it.toString() }
      .orEmpty()
    val text = (
      extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
        ?: extras.getCharSequence(Notification.EXTRA_TEXT)
      )?.toString().orEmpty().ifBlank { linesText }

    if (text.isBlank()) return

    val channelId = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      sbn.notification.channelId
    } else {
      null
    }

    val store = CaptureStore(applicationContext)
    val allowlist = store.getEffectiveAllowlist()
    val result = NotificationParser.parse(
      packageName = pkg,
      title = title,
      text = text,
      timestampMs = sbn.postTime,
      allowlist = allowlist,
      channelId = channelId,
      fallbackCurrency = store.getFallbackCurrency()
    )

    // Raw title/text are never stored permanently; only safe structured metadata or outcome reason is logged on-device.
    when (result) {
      is ParseResult.Captured -> {
        val (record, wasDuplicate) = store.ingestWithOutcome(result.capture)
        val outcome = when {
          wasDuplicate -> CaptureDebugOutcome.DUPLICATE
          record.needsDetails -> CaptureDebugOutcome.NEEDS_DETAILS
          else -> CaptureDebugOutcome.PARSED
        }
        val formatted = "%.2f %s".format(record.amountMinor / 100.0, record.currency)
        store.appendDebugLog(
          CaptureDebugLogEntry(
            id = UUID.randomUUID().toString(),
            timestampMs = System.currentTimeMillis(),
            packageName = pkg,
            channelId = channelId,
            outcome = outcome,
            reason = if (record.needsDetails) "needs_details" else if (wasDuplicate) "dedup_merged" else "ok",
            summary = if (record.needsDetails) "Partial capture (${record.merchant})" else "$formatted • ${record.merchant}"
          )
        )
        CaptureEventBridge.emit(record.id)
        if (!wasDuplicate) {
          if (store.isDigestModeEnabled()) {
            postDailyDigestSummary(applicationContext, store.countUnreviewed())
          } else {
            postQuickActionPrompt(applicationContext, record, store)
            maybeLaunchQuickPopupOverScreen(applicationContext, record)
          }
        }
      }
      is ParseResult.Ignored -> {
        store.appendDebugLog(
          CaptureDebugLogEntry(
            id = UUID.randomUUID().toString(),
            timestampMs = System.currentTimeMillis(),
            packageName = pkg,
            channelId = channelId,
            outcome = CaptureDebugOutcome.IGNORED,
            reason = result.reason,
            summary = "Ignored (${result.reason})"
          )
        )
      }
    }
  }

  companion object {
    const val INSTANT_CHANNEL_ID = "divitap_captures_instant_v2"
    const val DIGEST_CHANNEL_ID = "divitap_captures_digest"
    const val DIGEST_NOTIF_ID = 7077

    private fun isAppInForeground(context: Context): Boolean {
      val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
      val procs = am.runningAppProcesses ?: return false
      return procs.any {
        it.processName == context.packageName &&
          it.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
      }
    }

    private fun maybeLaunchQuickPopupOverScreen(context: Context, record: CaptureRecord) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) {
        return
      }
      val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
      if (pm != null && !pm.isInteractive) {
        return
      }
      if (isAppInForeground(context)) {
        return
      }
      val popupIntent = Intent(context, CaptureQuickPopupActivity::class.java).apply {
        putExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID, record.id)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      }
      try {
        context.startActivity(popupIntent)
      } catch (_: Exception) {
        // Fallback heads-up notification remains active in the shade.
      }
    }

    fun postDailyDigestSummary(context: Context, unreviewedCount: Int) {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(
          DIGEST_CHANNEL_ID,
          "Daily Capture Digest",
          NotificationManager.IMPORTANCE_LOW
        )
        manager.createNotificationChannel(channel)
      }
      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()
      val pending = PendingIntent.getActivity(
        context,
        DIGEST_NOTIF_ID,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val builder = NotificationCompat.Builder(context, DIGEST_CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle("DiviTap Daily Digest")
        .setContentText("$unreviewedCount unreviewed payment(s) waiting on-device")
        .setAutoCancel(true)
        .setContentIntent(pending)
      try {
        manager.notify(DIGEST_NOTIF_ID, builder.build())
      } catch (_: SecurityException) {
        // Pending Inbox retains all unreviewed captures even when notifications are denied.
      }
    }

    fun postQuickActionPrompt(
      context: Context,
      record: CaptureRecord,
      store: CaptureStore = CaptureStore(context),
      customChoices: Array<CharSequence>? = null,
      customPromptText: String? = null
    ) {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(
          INSTANT_CHANNEL_ID,
          "Instant Payment Alerts",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Heads-up popup for instant payment routing"
          enableVibration(true)
        }
        manager.createNotificationChannel(channel)
      }

      val notifId = record.id.hashCode()
      val amountFormatted = "%s %.2f".format(record.currency, record.amountMinor / 100.0)

      val personalIntent = Intent(context, DiviTapQuickActionReceiver::class.java).apply {
        action = DiviTapQuickActionReceiver.ACTION_MARK_PERSONAL
        putExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID, record.id)
        putExtra(DiviTapQuickActionReceiver.EXTRA_NOTIF_ID, notifId)
      }
      val personalPending = PendingIntent.getBroadcast(
        context,
        notifId + 1,
        personalIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )

      val targets = store.listRoutingTargets()
      val topGroups = CaptureStore.topMostUsedGroups(targets, limit = 6)
      // Reply chips under Quick Route: Personal first, then the most used groups.
      val choices = customChoices ?: (listOf<CharSequence>("Personal") +
        topGroups.take(4).map { "Group: ${it.name}" as CharSequence })
        .toTypedArray()

      val splitShadeIntent = Intent(context, DiviTapQuickActionReceiver::class.java).apply {
        action = DiviTapQuickActionReceiver.ACTION_SPLIT_IN_SHADE
        putExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID, record.id)
        putExtra(DiviTapQuickActionReceiver.EXTRA_NOTIF_ID, notifId)
      }
      val splitPendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
      val splitShadePending = PendingIntent.getBroadcast(
        context,
        notifId + 2,
        splitShadeIntent,
        splitPendingFlags
      )

      val remoteInput = RemoteInput.Builder(DiviTapQuickActionReceiver.EXTRA_ROUTE_INPUT)
        .setLabel("Type group or friend name...")
        .setChoices(if (choices.isNotEmpty()) choices else arrayOf("Personal"))
        .setAllowFreeFormInput(true)
        .build()

      val splitAction = NotificationCompat.Action.Builder(0, "Quick Route", splitShadePending)
        .addRemoteInput(remoteInput)
        .setAllowGeneratedReplies(true)
        .build()

      val launchIntent = (context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()).apply {
        action = Intent.ACTION_VIEW
        data = Uri.parse("divitap://inbox?captureId=${record.id}")
        putExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID, record.id)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      }
      val choosePending = PendingIntent.getActivity(
        context,
        notifId + 3,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )

      val ignoreIntent = Intent(context, DiviTapQuickActionReceiver::class.java).apply {
        action = DiviTapQuickActionReceiver.ACTION_MARK_IGNORE
        putExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID, record.id)
        putExtra(DiviTapQuickActionReceiver.EXTRA_NOTIF_ID, notifId)
      }
      val ignorePending = PendingIntent.getBroadcast(
        context,
        notifId + 4,
        ignoreIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )

      val wearExtender = NotificationCompat.WearableExtender()
        .addAction(NotificationCompat.Action.Builder(0, "Personal", personalPending).build())
        .addAction(splitAction)
        .addAction(NotificationCompat.Action.Builder(0, "Ignore", ignorePending).build())

      val titleText = if (record.needsDetails) {
        "Payment at ${record.merchant} (needs details)"
      } else {
        "Payment at ${record.merchant} ($amountFormatted)"
      }
      val targetsPreview = customPromptText ?: if (topGroups.isNotEmpty()) {
        "Top groups: ${topGroups.joinToString(", ") { it.name }} • Tap Quick Route to search without opening app"
      } else {
        "Tap Quick Route to pick a group or friend, or Personal to keep it yours"
      }

      val builder = NotificationCompat.Builder(context, INSTANT_CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle(titleText)
        .setContentText(targetsPreview)
        .setStyle(
          NotificationCompat.BigTextStyle()
            .setBigContentTitle(titleText)
            .bigText(targetsPreview)
        )
        .setCategory(NotificationCompat.CATEGORY_MESSAGE)
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setDefaults(NotificationCompat.DEFAULT_ALL)
        .setGroup("divitap_instant_${record.id}")
        .setAutoCancel(true)
        .setContentIntent(choosePending)
        .addAction(splitAction)
        .addAction(0, "Personal", personalPending)
        .addAction(0, "Ignore", ignorePending)
        .extend(wearExtender)

      try {
        manager.cancel(DIGEST_NOTIF_ID)
        manager.notify(notifId, builder.build())
      } catch (_: SecurityException) {
        // POST_NOTIFICATIONS runtime permission may not be granted yet; Pending Inbox still has the capture.
      }
    }
  }
}
