package com.divitap.capture

import com.divitap.capture.core.MinorUnits
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.RemoteInput
import com.divitap.capture.core.CaptureStore
import com.divitap.capture.core.UserDecision
import java.util.Locale

class DiviTapQuickActionReceiver : BroadcastReceiver() {

  override fun onReceive(context: Context, intent: Intent?) {
    val captureId = intent?.getStringExtra(EXTRA_CAPTURE_ID) ?: return
    val appCtx = context.applicationContext
    val store = CaptureStore.get(appCtx)
    val notifId = intent.getIntExtra(EXTRA_NOTIF_ID, 0)
    val manager = appCtx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    when (intent.action) {
      ACTION_MARK_PERSONAL -> {
        val updated = store.routeCaptureHeadless(
          captureId = captureId,
          decision = UserDecision.PERSONAL,
          targetType = "personal",
          targetId = null,
          targetName = "Personal",
          participantIds = emptyList()
        )
        CaptureEventBridge.emit(captureId)
        if (notifId != 0 && updated != null) {
          val amt = MinorUnits.format(updated.amountMinor, updated.currency)
          postConfirmation(appCtx, manager, notifId, "Saved $amt to Personal (${updated.merchant})")
        }
      }
      ACTION_SPLIT_IN_SHADE -> {
        // A chip on the alert sends its label directly; older alerts send a typed reply.
        val reply = (
          intent.getStringExtra(EXTRA_DIRECT_ROUTE)
            ?: RemoteInput.getResultsFromIntent(intent)?.getCharSequence(EXTRA_ROUTE_INPUT)?.toString()
          )
          ?.trim()
          .orEmpty()
        val targets = store.listRoutingTargets()
        val cleanReply = reply.removePrefix("Group:").removePrefix("Person:").removePrefix("Friend:").trim()
        val exactMatch = if (cleanReply.isNotEmpty()) {
          targets.firstOrNull { it.name.trim().equals(cleanReply, ignoreCase = true) }
        } else null
        // "A" routes to Agni when Agni is the only name starting with A; otherwise the alert shows the matches.
        val startsWith = targets.filter { it.name.trim().startsWith(cleanReply, ignoreCase = true) }
        val matches = when {
          exactMatch != null -> listOf(exactMatch)
          cleanReply.isNotEmpty() && startsWith.isNotEmpty() -> startsWith
          else -> CaptureStore.findMatchingTargets(cleanReply, targets)
        }

        if (cleanReply.equals("Personal", ignoreCase = true)) {
          val updated = store.routeCaptureHeadless(
            captureId = captureId,
            decision = UserDecision.PERSONAL,
            targetType = "personal",
            targetId = null,
            targetName = "Personal",
            participantIds = emptyList()
          )
          CaptureEventBridge.emit(captureId)
          if (notifId != 0 && updated != null) {
            val amt = MinorUnits.format(updated.amountMinor, updated.currency)
            postConfirmation(appCtx, manager, notifId, "Saved $amt to Personal (${updated.merchant})")
          }
        } else if (matches.size == 1 && cleanReply.isNotEmpty()) {
          val matched = matches.first()
          val updated = store.routeCaptureHeadless(
            captureId = captureId,
            decision = UserDecision.SHARED,
            targetType = matched.kind,
            targetId = matched.id,
            targetName = matched.name,
            participantIds = matched.participantIds
          )
          CaptureEventBridge.emit(captureId)
          if (notifId != 0 && updated != null) {
            val amt = MinorUnits.format(updated.amountMinor, updated.currency)
            postConfirmation(appCtx, manager, notifId, "Routed ${updated.merchant} to ${if (matched.kind == "group") "Group" else "Friend"}: ${matched.name}")
          }
        } else {
          val record = store.findCaptureById(captureId)
          val filteredChoices = matches
            .take(5)
            .map { "${if (it.kind == "group") "Group" else "Friend"}: ${it.name}" as CharSequence }
            .toTypedArray()
          if (record != null) {
            val prompt = when {
              matches.size > 1 && cleanReply.isNotEmpty() ->
                "Pick one for \"$cleanReply\": ${matches.take(5).joinToString(", ") { it.name }}"
              cleanReply.isNotEmpty() ->
                "No group/person named \"$cleanReply\" — pick or search again"
              else ->
                "Pick Personal, Group, or Person:"
            }
            DiviTapNotificationListenerService.postQuickActionPrompt(
              context = appCtx,
              record = record,
              store = store,
              customChoices = if (filteredChoices.isNotEmpty()) filteredChoices else null,
              customPromptText = prompt
            )
          }
        }
      }
      ACTION_MARK_SHARE_LAST_GROUP -> {
        val firstGroup = store.listRoutingTargets().firstOrNull { it.kind == "group" }
        if (firstGroup != null) {
          store.routeCaptureHeadless(
            captureId = captureId,
            decision = UserDecision.SHARED,
            targetType = "group",
            targetId = firstGroup.id,
            targetName = firstGroup.name,
            participantIds = firstGroup.participantIds
          )
        } else {
          store.updateDecision(captureId, UserDecision.SHARED)
        }
        CaptureEventBridge.emit(captureId)
        if (notifId != 0) manager.cancel(notifId)
      }
      ACTION_MARK_IGNORE -> {
        // Ignore on the alert only dismisses it; the payment waits in the Item box for later.
        if (notifId != 0) postConfirmation(appCtx, manager, notifId, "Ignored notification • Added to Item box")
      }
    }
  }

  private fun postConfirmation(
    context: Context,
    manager: NotificationManager,
    notifId: Int,
    message: String
  ) {
    try {
      val builder = NotificationCompat.Builder(context, DiviTapNotificationListenerService.INSTANT_CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle("DiviTap")
        .setContentText(message)
        .setTimeoutAfter(4000L)
        .setAutoCancel(true)
      manager.notify(notifId, builder.build())
    } catch (_: SecurityException) {
      // Ignore if notification permission revoked.
    }
  }

  companion object {
    const val ACTION_MARK_PERSONAL = "com.divitap.capture.ACTION_MARK_PERSONAL"
    const val ACTION_MARK_SHARE_LAST_GROUP = "com.divitap.capture.ACTION_MARK_SHARE_LAST_GROUP"
    const val ACTION_SPLIT_IN_SHADE = "com.divitap.capture.ACTION_SPLIT_IN_SHADE"
    const val ACTION_MARK_IGNORE = "com.divitap.capture.ACTION_MARK_IGNORE"
    const val EXTRA_CAPTURE_ID = "capture_id"
    const val EXTRA_NOTIF_ID = "notif_id"
    const val EXTRA_ROUTE_INPUT = "route_target_input"
    const val EXTRA_DIRECT_ROUTE = "direct_route_label"
  }
}
