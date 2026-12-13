package com.divitap.capture

import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.text.Editable
import android.text.TextUtils
import android.text.TextWatcher
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.divitap.capture.core.CaptureRecord
import com.divitap.capture.core.CaptureStore
import com.divitap.capture.core.RoutingTarget
import com.divitap.capture.core.UserDecision
import java.text.DateFormat
import java.util.Date

/**
 * Quick Route: a heads-up style card over whatever is on screen. Typing filters groups and
 * friends live (type "A" to get "Agni"); tapping a chip or Send routes the payment without
 * opening the app.
 */
class CaptureQuickPopupActivity : Activity() {

  private lateinit var store: CaptureStore
  private lateinit var record: CaptureRecord
  private var targets: List<RoutingTarget> = emptyList()
  private lateinit var chipRow: LinearLayout
  private var firstMatch: Choice? = null
  /** Opened from Quick Route: the alert is hidden while the card is up and comes back quietly if closed. */
  private var restoreAlertOnClose = false

  private sealed class Choice(val label: String) {
    object Personal : Choice("Personal")
    class Target(val target: RoutingTarget, suffix: String = "") :
      Choice("${if (target.kind == "group") "Group" else "Friend"}: ${target.name}$suffix")
  }

  private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

  private fun rounded(fill: Int, radiusDp: Int, stroke: Int? = null): GradientDrawable =
    GradientDrawable().apply {
      setColor(fill)
      cornerRadius = dp(radiusDp).toFloat()
      if (stroke != null) setStroke(dp(1), stroke)
    }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val captureId = intent?.getStringExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID)
    store = CaptureStore(applicationContext)
    val found = captureId?.let { store.findCaptureById(it) }
    if (found == null) {
      finish()
      return
    }
    record = found
    targets = store.listRoutingTargets()
    val focusInput = intent?.getBooleanExtra(EXTRA_FOCUS_INPUT, false) ?: false
    val initialQuery = intent?.getStringExtra(EXTRA_INITIAL_QUERY).orEmpty().trim()

    window.setBackgroundDrawableResource(android.R.color.transparent)
    window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
    window.setDimAmount(0.35f)
    if (focusInput) {
      window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE)
      // Hide the heads-up alert so it does not sit on top of this card.
      (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(record.id.hashCode())
      restoreAlertOnClose = true
    }

    val root = FrameLayout(this).apply {
      setOnClickListener { finish() }
      setPadding(dp(10), dp(36), dp(10), 0)
    }

    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = rounded(CARD, 26, BORDER)
      setPadding(dp(18), dp(16), dp(18), dp(16))
      isClickable = true // taps inside the card do not close it
      elevation = dp(12).toFloat()
    }
    root.addView(
      card,
      FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP)
    )

    // Header: app mark, "DiviTap • time", close.
    val header = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
    val mark = TextView(this).apply {
      text = "D"
      setTextColor(INK)
      textSize = 15f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      background = rounded(AQUA, 16)
    }
    header.addView(mark, LinearLayout.LayoutParams(dp(32), dp(32)))
    val appName = TextView(this).apply {
      val time = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(record.createdAtMs))
      text = "DiviTap  •  $time"
      setTextColor(MUTED)
      textSize = 13f
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    header.addView(
      appName,
      LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { leftMargin = dp(10) }
    )
    val close = TextView(this).apply {
      text = "✕"
      setTextColor(MUTED)
      textSize = 14f
      gravity = Gravity.CENTER
      background = rounded(CHIP, 16)
      contentDescription = "Close"
      setOnClickListener { finish() }
    }
    header.addView(close, LinearLayout.LayoutParams(dp(32), dp(32)))
    card.addView(header)

    val amount = "%s %.2f".format(record.currency, record.amountMinor / 100.0)
    card.addView(TextView(this).apply {
      text = if (record.needsDetails) "Payment at ${record.merchant}" else "Payment at ${record.merchant} ($amount)"
      setTextColor(Color.WHITE)
      textSize = 17f
      typeface = Typeface.DEFAULT_BOLD
      setPadding(0, dp(10), 0, dp(2))
    })
    val topGroups = CaptureStore.topMostUsedGroups(targets, limit = 6).distinctBy { it.name.trim().lowercase() }
    card.addView(TextView(this).apply {
      text = if (topGroups.isNotEmpty()) {
        "Top groups: ${topGroups.joinToString(", ") { it.name }} • Type to search groups and friends"
      } else {
        "Type a group or friend name, or tap Personal"
      }
      setTextColor(MUTED)
      textSize = 13f
      setLineSpacing(0f, 1.15f)
    })

    chipRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
    val chipScroll = HorizontalScrollView(this).apply {
      isHorizontalScrollBarEnabled = false
      addView(chipRow)
    }
    card.addView(
      chipScroll,
      LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        .apply { topMargin = dp(14) }
    )

    card.addView(
      View(this).apply { setBackgroundColor(BORDER) },
      LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)).apply {
        topMargin = dp(14)
        bottomMargin = dp(14)
      }
    )

    // Input pill with Send.
    val inputRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = rounded(FIELD, 24, AQUA_DIM)
      setPadding(dp(16), dp(4), dp(5), dp(4))
    }
    val input = android.widget.EditText(this).apply {
      hint = "Type group or friend name..."
      setHintTextColor(MUTED)
      setTextColor(Color.WHITE)
      textSize = 15f
      background = null
      isSingleLine = true
      imeOptions = EditorInfo.IME_ACTION_SEND
      setText(initialQuery)
      setSelection(initialQuery.length)
    }
    inputRow.addView(input, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    val send = TextView(this).apply {
      text = "Send"
      setTextColor(INK)
      textSize = 14f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      background = rounded(AQUA, 18)
      setPadding(dp(16), 0, dp(16), 0)
      setOnClickListener { firstMatch?.let { route(it) } }
    }
    inputRow.addView(send, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(36)))
    card.addView(inputRow)

    input.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
        renderChips(s?.toString().orEmpty())
      }
      override fun afterTextChanged(s: Editable?) {}
    })
    input.setOnEditorActionListener { _, actionId, event ->
      val isSend = actionId == EditorInfo.IME_ACTION_SEND ||
        (event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN)
      if (isSend) firstMatch?.let { route(it) }
      isSend
    }

    renderChips(initialQuery)
    setContentView(root)

    if (focusInput) {
      input.requestFocus()
      input.post {
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
          .showSoftInput(input, InputMethodManager.SHOW_IMPLICIT)
      }
    }
  }

  /** Personal plus matching groups and friends; the first match is highlighted and is what Send picks. */
  private fun renderChips(rawQuery: String) {
    val q = rawQuery.trim()
    val choices = mutableListOf<Choice>()
    val matches = CaptureStore.findMatchingTargets(q, targets)
    if (q.isEmpty() || "personal".startsWith(q.lowercase())) choices.add(Choice.Personal)
    // Two groups with the same name get their member count so they can be told apart.
    val dupNames = targets.groupBy { it.name.trim().lowercase() }.filterValues { it.size > 1 }.keys
    matches.forEach { t ->
      val suffix = if (t.name.trim().lowercase() in dupNames) " · ${t.participantIds.size}" else ""
      choices.add(Choice.Target(t, suffix))
    }
    // With a query, a real name match goes first so Send picks it ("A" -> Agni).
    if (q.isNotEmpty() && matches.isNotEmpty()) {
      choices.remove(Choice.Personal)
      if ("personal".startsWith(q.lowercase())) choices.add(Choice.Personal)
    }
    firstMatch = if (q.isEmpty()) null else choices.firstOrNull()

    chipRow.removeAllViews()
    if (choices.isEmpty()) {
      chipRow.addView(TextView(this).apply {
        text = "No group or friend named \"$q\""
        setTextColor(MUTED)
        textSize = 13f
      })
      return
    }
    choices.forEachIndexed { idx, choice ->
      val highlighted = choice === firstMatch
      chipRow.addView(
        TextView(this).apply {
          text = choice.label
          textSize = 13f
          typeface = Typeface.DEFAULT_BOLD
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
          setTextColor(if (highlighted) INK else Color.WHITE)
          background = if (highlighted) rounded(AQUA, 18) else rounded(CHIP, 18, BORDER)
          setPadding(dp(14), dp(8), dp(14), dp(8))
          setOnClickListener { route(choice) }
        },
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
          .apply { if (idx > 0) leftMargin = dp(8) }
      )
    }
  }

  private fun route(choice: Choice) {
    val message = when (choice) {
      is Choice.Personal -> {
        store.routeCaptureHeadless(
          captureId = record.id,
          decision = UserDecision.PERSONAL,
          targetType = "personal",
          targetId = null,
          targetName = "Personal",
          participantIds = emptyList()
        )
        "Saved %s %.2f to Personal".format(record.currency, record.amountMinor / 100.0)
      }
      is Choice.Target -> {
        val t = choice.target
        store.routeCaptureHeadless(
          captureId = record.id,
          decision = UserDecision.SHARED,
          targetType = t.kind,
          targetId = t.id,
          targetName = t.name,
          participantIds = t.participantIds
        )
        "Routed ${record.merchant} to ${choice.label}"
      }
    }
    CaptureEventBridge.emit(record.id)
    restoreAlertOnClose = false
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(record.id.hashCode())
    Toast.makeText(applicationContext, message, Toast.LENGTH_SHORT).show()
    finish()
  }

  override fun finish() {
    if (restoreAlertOnClose) {
      restoreAlertOnClose = false
      // Closed without choosing: the payment stays in the shade (quietly) and in the Item box.
      DiviTapNotificationListenerService.postQuickActionPrompt(applicationContext, record, store, silent = true)
    }
    super.finish()
  }

  companion object {
    const val EXTRA_INITIAL_QUERY = "divitap_initial_query"
    const val EXTRA_FOCUS_INPUT = "divitap_focus_input"

    private val CARD = Color.parseColor("#18181B")
    private val FIELD = Color.parseColor("#0F0F12")
    private val CHIP = Color.parseColor("#27272A")
    private val BORDER = Color.parseColor("#2E2E33")
    private val MUTED = Color.parseColor("#A1A1AA")
    private val AQUA = Color.parseColor("#5FEAD5")
    private val AQUA_DIM = Color.parseColor("#3A8F85")
    private val INK = Color.parseColor("#04201C")

    /** Opens the app's Item box at this capture (used by the notification body). */
    fun inboxIntent(context: Context, captureId: String): Intent =
      (context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()).apply {
        action = Intent.ACTION_VIEW
        data = Uri.parse("divitap://inbox?captureId=$captureId")
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      }
  }
}
