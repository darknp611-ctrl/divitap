package com.divitap.capture

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.notification.NotificationListenerService

/**
 * Ensures DiviTapNotificationListenerService rebinds reliably after device reboot or APK update.
 */
class DiviTapBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    if (
      action == Intent.ACTION_BOOT_COMPLETED ||
      action == Intent.ACTION_MY_PACKAGE_REPLACED ||
      action == Intent.ACTION_LOCKED_BOOT_COMPLETED
    ) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        try {
          NotificationListenerService.requestRebind(
            ComponentName(context.applicationContext, DiviTapNotificationListenerService::class.java)
          )
        } catch (_: SecurityException) {
          // Notification access not yet granted by user.
        }
      }
    }
  }
}
