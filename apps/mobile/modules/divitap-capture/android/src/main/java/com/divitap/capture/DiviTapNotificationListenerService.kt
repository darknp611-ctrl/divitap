package com.divitap.capture

import com.divitap.capture.core.MinorUnits
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.RemoteInput
import android.view.View
import android.widget.RemoteViews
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

    val store = CaptureStore.get(applicationContext)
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
        val formatted = MinorUnits.format(record.amountMinor, record.currency)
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
        // A repeat of a payment that is still waiting (bank + wallet, or the same test twice) shows its
        // alert again instead of staying silent; setOnlyAlertOnce keeps a visible alert from buzzing twice.
        val stillWaiting = record.decision == com.divitap.capture.core.UserDecision.UNREVIEWED
        // Past the plan's alerts for today the payment only waits in the Item box.
        if ((!wasDuplicate || stillWaiting) && store.takeAlertSlot(record.id)) {
          if (store.isDigestModeEnabled()) {
            if (!wasDuplicate) postDailyDigestSummary(applicationContext, store.countUnreviewed())
          } else if (CaptureBanner.canShow(applicationContext)) {
            // DiviTap's own banner (live suggestions) replaces the heads-up; the shade copy arrives quietly.
            postQuickActionPrompt(applicationContext, record, store, headsUp = false)
            CaptureBanner.show(applicationContext, record)
          } else {
            postQuickActionPrompt(applicationContext, record, store)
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
    const val QUIET_CHANNEL_ID = "divitap_captures_quiet"
    const val DIGEST_CHANNEL_ID = "divitap_captures_digest"
    const val SETTLEMENT_CHANNEL_ID = "divitap_settlements"

    /** Opens the app's Item box at this capture (used by the notification body). */
    fun inboxIntent(context: Context, captureId: String): Intent =
      (context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()).apply {
        action = Intent.ACTION_VIEW
        data = Uri.parse("divitap://inbox?captureId=$captureId")
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      }
    const val DIGEST_NOTIF_ID = 7077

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

    /** Someone recorded a payment with this person in it. */
    fun postSettlementNotice(context: Context, id: String, title: String, body: String): Boolean {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        manager.createNotificationChannel(
          NotificationChannel(SETTLEMENT_CHANNEL_ID, "Settlements", NotificationManager.IMPORTANCE_HIGH)
        )
      }
      val pending = PendingIntent.getActivity(
        context,
        id.hashCode(),
        context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent(),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val notice = NotificationCompat.Builder(context, SETTLEMENT_CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setAutoCancel(true)
        .setContentIntent(pending)
        .build()
      return try {
        manager.notify(id.hashCode(), notice)
        manager.areNotificationsEnabled()
      } catch (_: SecurityException) {
        false
      }
    }

    fun postQuickActionPrompt(
      context: Context,
      record: CaptureRecord,
      store: CaptureStore = CaptureStore.get(context),
      customChoices: Array<CharSequence>? = null,
      customPromptText: String? = null,
      /** false: sound but no pop-down, used while DiviTap's own banner is on screen. */
      headsUp: Boolean = true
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
        manager.createNotificationChannel(
          NotificationChannel(QUIET_CHANNEL_ID, "Payment Alerts (with banner)", NotificationManager.IMPORTANCE_DEFAULT)
        )
      }

      val notifId = record.id.hashCode()
      val amountFormatted = MinorUnits.format(record.amountMinor, record.currency)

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
      val topGroups = CaptureStore.topMostUsedGroups(targets, limit = 6).distinctBy { it.name.trim().lowercase() }
      // Chips (in the alert and under Quick Route): Personal, the most used groups, then friends.
      val friendTargets = targets.filter { it.kind == "friend" }.distinctBy { it.name.trim().lowercase() }
      val choices = customChoices ?: (listOf<CharSequence>("Personal") +
        topGroups.take(3).map { "Group: ${it.name}" as CharSequence } +
        friendTargets.take(2).map { "Friend: ${it.name}" as CharSequence })
        .toTypedArray()

      // Quick Route is an inline reply inside this alert: tap a chip, or type a name (or its first letter).
      val routeIntent = Intent(context, DiviTapQuickActionReceiver::class.java).apply {
        action = DiviTapQuickActionReceiver.ACTION_SPLIT_IN_SHADE
        putExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID, record.id)
        putExtra(DiviTapQuickActionReceiver.EXTRA_NOTIF_ID, notifId)
      }
      val routePending = PendingIntent.getBroadcast(
        context,
        notifId + 2,
        routeIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
      )
      val routeInput = RemoteInput.Builder(DiviTapQuickActionReceiver.EXTRA_ROUTE_INPUT)
        .setLabel("Type group or friend name...")
        .setAllowFreeFormInput(true)
        .build()
      val routeAction = NotificationCompat.Action.Builder(R.drawable.divitap_ic_notif, "Quick Route", routePending)
        .addRemoteInput(routeInput)
        .setAllowGeneratedReplies(false)
        .build()

      val choosePending = PendingIntent.getActivity(
        context,
        notifId + 3,
        inboxIntent(context, record.id),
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

      val titleText = if (record.needsDetails) {
        "Payment at ${record.merchant} (needs details)"
      } else {
        "Payment at ${record.merchant} ($amountFormatted)"
      }
      val targetsPreview = customPromptText ?: if (topGroups.isNotEmpty()) {
        "Top groups: ${topGroups.joinToString(", ") { it.name }} • Tap a name, or Quick Route to type one"
      } else {
        "Tap Quick Route to pick a group or friend, or Personal to keep it yours"
      }

      fun bindActions(view: RemoteViews) {
        view.setTextViewText(R.id.divitap_title, titleText)
        view.setTextViewText(R.id.divitap_text, targetsPreview)
      }

      val small = RemoteViews(context.packageName, R.layout.divitap_notif_small).apply {
        setTextViewText(R.id.divitap_title, titleText)
        setTextViewText(R.id.divitap_text, targetsPreview)
      }
      val headsUpView = RemoteViews(context.packageName, R.layout.divitap_notif_headsup).also { bindActions(it) }
      val big = RemoteViews(context.packageName, R.layout.divitap_notif_big).also { bindActions(it) }
      // One-tap chips: Personal and the most used groups (or the matches after a search).
      val chipIds = intArrayOf(R.id.divitap_chip_0, R.id.divitap_chip_1, R.id.divitap_chip_2)
      chipIds.forEachIndexed { i, viewId ->
        val label = choices.getOrNull(i)?.toString()
        if (label == null) {
          big.setViewVisibility(viewId, View.GONE)
        } else {
          big.setTextViewText(viewId, label.removePrefix("Group: ").removePrefix("Person: ").removePrefix("Friend: "))
          val chipIntent = Intent(context, DiviTapQuickActionReceiver::class.java).apply {
            action = DiviTapQuickActionReceiver.ACTION_SPLIT_IN_SHADE
            putExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID, record.id)
            putExtra(DiviTapQuickActionReceiver.EXTRA_NOTIF_ID, notifId)
            putExtra(DiviTapQuickActionReceiver.EXTRA_DIRECT_ROUTE, label)
          }
          big.setOnClickPendingIntent(
            viewId,
            PendingIntent.getBroadcast(
              context,
              notifId + 10 + i,
              chipIntent,
              PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
          )
        }
      }

      val builder = NotificationCompat.Builder(context, if (headsUp) INSTANT_CHANNEL_ID else QUIET_CHANNEL_ID)
        .setSmallIcon(R.drawable.divitap_ic_notif)
        .setColor(0xFF14B8C4.toInt())
        .setContentTitle(titleText)
        .setContentText(targetsPreview)
        .setStyle(NotificationCompat.DecoratedCustomViewStyle())
        .setCustomContentView(small)
        .setCustomHeadsUpContentView(headsUpView)
        .setCustomBigContentView(big)
        .setCategory(NotificationCompat.CATEGORY_MESSAGE)
        .setPriority(if (headsUp) NotificationCompat.PRIORITY_MAX else NotificationCompat.PRIORITY_DEFAULT)
        .setDefaults(NotificationCompat.DEFAULT_ALL)
        .setOnlyAlertOnce(true)
        .setGroup("divitap_instant_${record.id}")
        .setAutoCancel(true)
        .setContentIntent(choosePending)
        .addAction(routeAction)
        .addAction(NotificationCompat.Action.Builder(0, "Personal", personalPending).build())
        .addAction(NotificationCompat.Action.Builder(0, "Ignore", ignorePending).build())

      try {
        manager.cancel(DIGEST_NOTIF_ID)
        manager.notify(notifId, builder.build())
      } catch (_: SecurityException) {
        // POST_NOTIFICATIONS runtime permission may not be granted yet; Pending Inbox still has the capture.
      }
    }
  }
}
