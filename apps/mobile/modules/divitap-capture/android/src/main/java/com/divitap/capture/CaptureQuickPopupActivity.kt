package com.divitap.capture

import android.app.Activity
import android.app.AlertDialog
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ListView
import com.divitap.capture.core.CaptureStore
import com.divitap.capture.core.RoutingTarget
import com.divitap.capture.core.UserDecision

/**
 * Searchable translucent popup dialog shown over the user's active screen or when
 * typing a partial group/person query from Split/Group in the notification bar.
 */
class CaptureQuickPopupActivity : Activity() {

  private sealed class PopupOption(val label: String) {
    object Personal : PopupOption("Personal")
    class Target(val target: RoutingTarget, label: String) : PopupOption(label)
    object OpenApp : PopupOption("Open DiviTap App")
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val captureId = intent?.getStringExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID)
    if (captureId == null) {
      finish()
      return
    }

    val store = CaptureStore(applicationContext)
    val record = store.findCaptureById(captureId)
    if (record == null) {
      finish()
      return
    }

    val initialQuery = intent?.getStringExtra(EXTRA_INITIAL_QUERY).orEmpty().trim()
    val targets = store.listRoutingTargets()
    val topGroupIds = CaptureStore.topMostUsedGroups(targets, limit = 2).map { it.id }.toSet()
    val amt = "%.2f %s".format(record.amountMinor / 100.0, record.currency)
    val notifId = record.id.hashCode()
    val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    val dp = resources.displayMetrics.density
    val padH = (20 * dp).toInt()
    val padV = (8 * dp).toInt()

    val container = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(padH, padV, padH, padV)
    }

    val searchInput = EditText(this).apply {
      hint = "Type letter to filter groups/people (e.g. M)"
      setText(initialQuery)
      setSelection(initialQuery.length)
      isSingleLine = true
    }

    val currentOptions = mutableListOf<PopupOption>()
    val displayLabels = mutableListOf<String>()
    val adapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, displayLabels)

    fun rebuildOptions(rawQuery: String) {
      val q = rawQuery.trim()
      currentOptions.clear()
      displayLabels.clear()

      if (q.isEmpty() || "personal".contains(q.lowercase())) {
        currentOptions.add(PopupOption.Personal)
      }

      val matches = CaptureStore.findMatchingTargets(q, targets)
      matches.forEach { t ->
        val prefix = if (t.kind == "group") "Group" else "Person"
        val star = if (t.id in topGroupIds && q.isEmpty()) " (Most used)" else ""
        currentOptions.add(PopupOption.Target(t, "$prefix: ${t.name}$star"))
      }

      currentOptions.add(PopupOption.OpenApp)
      displayLabels.addAll(currentOptions.map { it.label })
      adapter.notifyDataSetChanged()
    }

    rebuildOptions(initialQuery)

    val listView = ListView(this).apply {
      this.adapter = adapter
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        (280 * dp).toInt()
      )
    }

    container.addView(searchInput)
    container.addView(listView)

    searchInput.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
        rebuildOptions(s?.toString().orEmpty())
      }
      override fun afterTextChanged(s: Editable?) {}
    })

    val dialog = AlertDialog.Builder(this)
      .setTitle("Paid $amt at ${record.merchant}")
      .setView(container)
      .setNegativeButton("Ignore") { _, _ ->
        store.updateDecision(record.id, UserDecision.IGNORED)
        CaptureEventBridge.emit(record.id)
        manager.cancel(notifId)
        finish()
      }
      .setNeutralButton("Later") { _, _ -> finish() }
      .setOnCancelListener { finish() }
      .create()

    listView.setOnItemClickListener { _, _, position, _ ->
      val chosen = currentOptions.getOrNull(position) ?: return@setOnItemClickListener
      when (chosen) {
        is PopupOption.Personal -> {
          store.routeCaptureHeadless(
            captureId = record.id,
            decision = UserDecision.PERSONAL,
            targetType = "personal",
            targetId = null,
            targetName = "Personal",
            participantIds = emptyList()
          )
          CaptureEventBridge.emit(record.id)
          manager.cancel(notifId)
        }
        is PopupOption.Target -> {
          val target = chosen.target
          store.routeCaptureHeadless(
            captureId = record.id,
            decision = UserDecision.SHARED,
            targetType = target.kind,
            targetId = target.id,
            targetName = target.name,
            participantIds = target.participantIds
          )
          CaptureEventBridge.emit(record.id)
          manager.cancel(notifId)
        }
        is PopupOption.OpenApp -> {
          val launch = (packageManager.getLaunchIntentForPackage(packageName) ?: Intent()).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse("divitap://inbox?captureId=${record.id}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
          }
          startActivity(launch)
          manager.cancel(notifId)
        }
      }
      dialog.dismiss()
      finish()
    }

    dialog.show()
  }

  companion object {
    const val EXTRA_INITIAL_QUERY = "divitap_initial_query"
  }
}
