package com.divitap.capture

import com.divitap.capture.core.MinorUnits
import android.annotation.SuppressLint
import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.text.Editable
import android.text.TextUtils
import android.text.TextWatcher
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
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
 * DiviTap's own payment banner, drawn at the top of the screen in place of the system heads-up
 * (a notification cannot change its suggestions while you type). Typing filters groups and
 * friends live ("A" -> Agni); a chip or Send routes the payment. The regular notification sits
 * quietly in the shade the whole time, so closing the banner loses nothing.
 */
object CaptureBanner {

  private const val AUTO_HIDE_MS = 12_000L

  private val CARD = Color.parseColor("#18181B")
  private val FIELD = Color.parseColor("#0F0F12")
  private val CHIP = Color.parseColor("#27272A")
  private val BORDER = Color.parseColor("#2E2E33")
  private val MUTED = Color.parseColor("#A1A1AA")
  private val AQUA = Color.parseColor("#5FEAD5")
  private val AQUA_DIM = Color.parseColor("#3A8F85")
  private val INK = Color.parseColor("#04201C")

  private val main = Handler(Looper.getMainLooper())
  private var shown: View? = null

  private sealed class Choice(val label: String) {
    object Personal : Choice("Personal")
    class Target(val target: RoutingTarget, suffix: String) :
      Choice("${if (target.kind == "group") "Group" else "Friend"}: ${target.name}$suffix")
  }

  /** Only over an unlocked, awake screen, and only with "Display over other apps" allowed. */
  fun canShow(context: Context): Boolean {
    if (!Settings.canDrawOverlays(context)) return false
    val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    val keyguard = context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
    return power.isInteractive && !keyguard.isKeyguardLocked
  }

  fun show(context: Context, record: CaptureRecord) {
    main.post { showNow(context.applicationContext, record) }
  }

  @SuppressLint("ClickableViewAccessibility")
  private fun showNow(ctx: Context, record: CaptureRecord) {
    hide(ctx)
    val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    val store = CaptureStore.get(ctx)
    val targets = store.listRoutingTargets()
    fun dp(v: Int): Int = (v * ctx.resources.displayMetrics.density).toInt()
    fun rounded(fill: Int, radiusDp: Int, stroke: Int? = null) = GradientDrawable().apply {
      setColor(fill)
      cornerRadius = dp(radiusDp).toFloat()
      if (stroke != null) setStroke(dp(1), stroke)
    }

    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.MATCH_PARENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
      else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE,
      // Starts unfocusable so the app underneath keeps its keyboard and Back button; touches outside pass through.
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
        WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP
      val statusId = ctx.resources.getIdentifier("status_bar_height", "dimen", "android")
      y = if (statusId > 0) ctx.resources.getDimensionPixelSize(statusId) else dp(24)
      softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING
    }

    lateinit var root: FrameLayout
    val autoHide = Runnable { hide(ctx) }
    fun keepOpen() = main.removeCallbacks(autoHide)

    root = object : FrameLayout(ctx) {
      override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
          hide(ctx)
          return true
        }
        return super.dispatchKeyEvent(event)
      }
    }.apply { setPadding(dp(10), dp(4), dp(10), dp(4)) }
    root.setOnTouchListener { _, ev ->
      // Tapping outside while typing closes it; the notification stays in the shade.
      if (ev.action == MotionEvent.ACTION_OUTSIDE &&
        params.flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE == 0
      ) hide(ctx)
      false
    }

    val card = LinearLayout(ctx).apply {
      orientation = LinearLayout.VERTICAL
      background = rounded(CARD, 26, BORDER)
      setPadding(dp(18), dp(14), dp(18), dp(16))
      elevation = dp(10).toFloat()
    }
    var downY = 0f
    card.setOnTouchListener { _, ev ->
      keepOpen()
      when (ev.action) {
        MotionEvent.ACTION_DOWN -> downY = ev.rawY
        MotionEvent.ACTION_UP -> if (downY - ev.rawY > dp(40)) hide(ctx) // swipe up to dismiss
      }
      true
    }
    root.addView(card, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

    // Header: app mark, "DiviTap • time", close.
    val header = LinearLayout(ctx).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
    header.addView(TextView(ctx).apply {
      text = "D"
      setTextColor(INK)
      textSize = 14f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      background = rounded(AQUA, 14)
    }, LinearLayout.LayoutParams(dp(28), dp(28)))
    header.addView(TextView(ctx).apply {
      val time = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(record.createdAtMs))
      text = "DiviTap  •  $time"
      setTextColor(MUTED)
      textSize = 13f
      typeface = Typeface.DEFAULT_BOLD
    }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { leftMargin = dp(10) })
    header.addView(TextView(ctx).apply {
      text = "✕"
      setTextColor(MUTED)
      textSize = 13f
      gravity = Gravity.CENTER
      background = rounded(CHIP, 14)
      contentDescription = "Close"
      setOnClickListener { hide(ctx) }
    }, LinearLayout.LayoutParams(dp(28), dp(28)))
    card.addView(header)

    val amount = MinorUnits.format(record.amountMinor, record.currency)
    card.addView(TextView(ctx).apply {
      text = if (record.needsDetails) "Payment at ${record.merchant}" else "Payment at ${record.merchant} ($amount)"
      setTextColor(Color.WHITE)
      textSize = 17f
      typeface = Typeface.DEFAULT_BOLD
      setPadding(0, dp(10), 0, dp(2))
    })
    val topGroups = CaptureStore.topMostUsedGroups(targets, limit = 6).distinctBy { it.name.trim().lowercase() }
    card.addView(TextView(ctx).apply {
      text = if (topGroups.isNotEmpty()) "Top groups: ${topGroups.joinToString(", ") { it.name }}" else "Pick a group or friend, or Personal"
      setTextColor(MUTED)
      textSize = 13f
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    })

    val chipRow = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
    card.addView(
      HorizontalScrollView(ctx).apply {
        isHorizontalScrollBarEnabled = false
        addView(chipRow)
      },
      LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(12) }
    )

    // Input pill with Send.
    val inputRow = LinearLayout(ctx).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = rounded(FIELD, 24, AQUA_DIM)
      setPadding(dp(16), dp(4), dp(5), dp(4))
    }
    val input = EditText(ctx).apply {
      hint = "Type group or friend name..."
      setHintTextColor(MUTED)
      setTextColor(Color.WHITE)
      textSize = 15f
      background = null
      isSingleLine = true
      imeOptions = EditorInfo.IME_ACTION_SEND
    }
    inputRow.addView(input, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    var firstMatch: Choice? = null

    fun route(choice: Choice) {
      val message = when (choice) {
        is Choice.Personal -> {
          store.routeCaptureHeadless(record.id, UserDecision.PERSONAL, "personal", null, "Personal", emptyList())
          "Saved $amount to Personal"
        }
        is Choice.Target -> {
          val t = choice.target
          store.routeCaptureHeadless(record.id, UserDecision.SHARED, t.kind, t.id, t.name, t.participantIds)
          "Routed ${record.merchant} to ${choice.label}"
        }
      }
      CaptureEventBridge.emit(record.id)
      (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(record.id.hashCode())
      Toast.makeText(ctx, message, Toast.LENGTH_SHORT).show()
      hide(ctx)
    }

    val send = TextView(ctx).apply {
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
    card.addView(
      inputRow,
      LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(12) }
    )

    // Personal plus matching groups and friends; with a query the first match is highlighted and is what Send picks.
    val dupNames = targets.groupBy { it.name.trim().lowercase() }.filterValues { it.size > 1 }.keys
    fun renderChips(rawQuery: String) {
      val q = rawQuery.trim()
      val choices = mutableListOf<Choice>()
      CaptureStore.findMatchingTargets(q, targets).forEach { t ->
        val suffix = if (t.name.trim().lowercase() in dupNames) " · ${t.participantIds.size}" else ""
        choices.add(Choice.Target(t, suffix))
      }
      if (q.isEmpty()) choices.add(0, Choice.Personal) else if ("personal".startsWith(q.lowercase())) choices.add(Choice.Personal)
      firstMatch = if (q.isEmpty()) null else choices.firstOrNull()

      chipRow.removeAllViews()
      if (choices.isEmpty()) {
        chipRow.addView(TextView(ctx).apply {
          text = "No group or friend named \"$q\""
          setTextColor(MUTED)
          textSize = 13f
          setPadding(0, dp(8), 0, dp(8))
        })
        return
      }
      choices.forEachIndexed { idx, choice ->
        val highlighted = choice === firstMatch
        chipRow.addView(TextView(ctx).apply {
          text = if (highlighted) "✓  ${choice.label}" else choice.label
          textSize = 13f
          typeface = Typeface.DEFAULT_BOLD
          maxLines = 1
          setTextColor(if (highlighted) INK else Color.WHITE)
          background = if (highlighted) rounded(AQUA, 18) else rounded(CHIP, 18, BORDER)
          setPadding(dp(14), dp(8), dp(14), dp(8))
          setOnClickListener { route(choice) }
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
          .apply { if (idx > 0) leftMargin = dp(8) })
      }
    }

    input.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
        keepOpen()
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
    // Tapping the field makes the banner focusable so the keyboard can open.
    input.setOnTouchListener { _, ev ->
      keepOpen()
      if (ev.action == MotionEvent.ACTION_UP &&
        params.flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE != 0
      ) {
        params.flags = params.flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE.inv()
        wm.updateViewLayout(root, params)
        input.requestFocus()
        input.post {
          (ctx.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
            .showSoftInput(input, InputMethodManager.SHOW_IMPLICIT)
        }
      }
      false
    }

    renderChips("")
    try {
      wm.addView(root, params)
      shown = root
      main.postDelayed(autoHide, AUTO_HIDE_MS)
    } catch (_: RuntimeException) {
      // Overlay refused (permission revoked mid-way): the notification in the shade still works.
    }
  }

  fun hide(context: Context) {
    main.removeCallbacksAndMessages(null)
    val view = shown ?: return
    shown = null
    try {
      (context.getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(view)
    } catch (_: RuntimeException) {
    }
  }
}
