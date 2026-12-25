package com.divitap.capture.core

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.divitap.capture.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

class CaptureStore(context: Context) : SQLiteOpenHelper(
  context.applicationContext,
  DB_NAME,
  null,
  DB_VERSION
) {
  private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  override fun onCreate(db: SQLiteDatabase) {
    // Raw notification text is NEVER stored in SQLite.
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS $TABLE_CAPTURES (
        id TEXT PRIMARY KEY,
        fingerprint TEXT NOT NULL,
        source_package TEXT NOT NULL,
        amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL,
        merchant TEXT NOT NULL,
        card_last4 TEXT,
        capture_status TEXT NOT NULL,
        user_decision TEXT NOT NULL,
        linked_capture_id TEXT,
        confidence REAL NOT NULL,
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL,
        needs_details INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )
    db.execSQL("CREATE INDEX IF NOT EXISTS idx_captures_fp ON $TABLE_CAPTURES (fingerprint)")
    createDebugLogTable(db)
    createRouteQueueTable(db)
  }

  private fun createDebugLogTable(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS $TABLE_DEBUG_LOGS (
        id TEXT PRIMARY KEY,
        timestamp_ms INTEGER NOT NULL,
        package_name TEXT NOT NULL,
        channel_id TEXT,
        outcome TEXT NOT NULL,
        reason TEXT NOT NULL,
        summary TEXT NOT NULL
      )
      """.trimIndent()
    )
  }

  private fun createRouteQueueTable(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS $TABLE_ROUTE_QUEUE (
        id TEXT PRIMARY KEY,
        capture_id TEXT NOT NULL UNIQUE,
        amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL,
        merchant TEXT NOT NULL,
        decision TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT,
        target_name TEXT,
        participant_ids_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      )
      """.trimIndent()
    )
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
    if (oldVersion < 2) {
      try {
        db.execSQL("ALTER TABLE $TABLE_CAPTURES ADD COLUMN needs_details INTEGER NOT NULL DEFAULT 0")
      } catch (_: Exception) {
        // Column may already exist on dev installs.
      }
      createDebugLogTable(db)
    }
    if (oldVersion < 3) {
      createRouteQueueTable(db)
    }
  }

  fun isTestPackageAllowed(): Boolean {
    if (!BuildConfig.DEBUG) return false
    return prefs.getBoolean(KEY_DEBUG_ALLOW_TEST_PKG, true)
  }

  fun setTestPackageAllowed(enabled: Boolean): Boolean {
    if (!BuildConfig.DEBUG) return false
    prefs.edit().putBoolean(KEY_DEBUG_ALLOW_TEST_PKG, enabled).apply()
    return enabled
  }

  fun isDigestModeEnabled(): Boolean {
    return prefs.getBoolean(KEY_DIGEST_MODE_ENABLED, false)
  }

  fun setDigestModeEnabled(enabled: Boolean): Boolean {
    prefs.edit().putBoolean(KEY_DIGEST_MODE_ENABLED, enabled).apply()
    return enabled
  }

  /** How many payments may alert per day on the person's plan; the app tells it. Later ones wait silently in the Item box. */
  fun setDailyAlertLimit(limit: Int): Int {
    prefs.edit().putInt(KEY_DAILY_ALERT_LIMIT, limit).apply()
    return limit
  }

  /** True when this payment may alert today. The same payment alerting again does not use up another one. */
  @Synchronized
  fun takeAlertSlot(captureId: String, nowMs: Long = System.currentTimeMillis()): Boolean {
    val day = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(nowMs))
    val used = prefs.getStringSet(KEY_ALERTED_TODAY, null).orEmpty()
    val next = nextAlertSlots(used, day, captureId, prefs.getInt(KEY_DAILY_ALERT_LIMIT, FREE_DAILY_ALERTS)) ?: return false
    prefs.edit().putStringSet(KEY_ALERTED_TODAY, next).apply()
    return true
  }

  fun getUserAllowlist(): Set<String> {
    val saved = prefs.getStringSet(KEY_USER_ALLOWLIST, null)
    if (saved == null || !prefs.getBoolean(KEY_USER_ALLOWLIST_SET, false)) {
      return NotificationParser.DEFAULT_WALLET_ALLOWLIST
    }
    return saved.toSet()
  }

  fun setUserAllowlist(packages: Collection<String>): Set<String> {
    val cleaned = packages.map { it.trim() }.filter { it.isNotEmpty() }.toSet()
    prefs.edit()
      .putStringSet(KEY_USER_ALLOWLIST, cleaned)
      .putBoolean(KEY_USER_ALLOWLIST_SET, true)
      .apply()
    return cleaned
  }

  fun getFallbackCurrency(): String {
    val saved = prefs.getString(KEY_FALLBACK_CURRENCY, null)
    if (!saved.isNullOrBlank()) return saved.uppercase(Locale.US)
    val country = Locale.getDefault().country.uppercase(Locale.US)
    return when {
      country == "CA" -> "CAD"
      country == "GB" -> "GBP"
      country in setOf("FR", "DE", "ES", "IT", "NL", "BE", "IE", "PT", "AT", "FI") -> "EUR"
      else -> "USD"
    }
  }

  fun setFallbackCurrency(currency: String): String {
    val clean = currency.trim().uppercase(Locale.US).take(3).ifEmpty { "USD" }
    prefs.edit().putString(KEY_FALLBACK_CURRENCY, clean).apply()
    return clean
  }

  fun setRoutingTargetsJson(json: String) {
    prefs.edit().putString(KEY_ROUTING_TARGETS, json).apply()
  }

  fun listRoutingTargets(): List<RoutingTarget> {
    val raw = prefs.getString(KEY_ROUTING_TARGETS, null) ?: return emptyList()
    val headlessCounts = getTargetUsageCounts()
    return try {
      val arr = JSONArray(raw)
      val out = mutableListOf<RoutingTarget>()
      for (i in 0 until arr.length()) {
        val obj = arr.getJSONObject(i)
        val pidsArr = obj.optJSONArray("participantIds") ?: JSONArray()
        val pids = mutableListOf<String>()
        for (j in 0 until pidsArr.length()) {
          pids.add(pidsArr.getString(j))
        }
        out.add(
          RoutingTarget(
            id = obj.getString("id"),
            name = obj.getString("name"),
            kind = obj.getString("kind"),
            participantIds = pids
          )
        )
      }
      out.withIndex()
        .sortedWith(
          compareByDescending<IndexedValue<RoutingTarget>> { headlessCounts[it.value.id] ?: 0 }
            .thenBy { it.index }
        )
        .map { it.value }
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun getTargetUsageCounts(): Map<String, Int> {
    val raw = prefs.getString(KEY_TARGET_USAGE, null) ?: return emptyMap()
    return try {
      val obj = JSONObject(raw)
      val map = mutableMapOf<String, Int>()
      val keys = obj.keys()
      while (keys.hasNext()) {
        val k = keys.next()
        map[k] = obj.optInt(k, 0)
      }
      map
    } catch (_: Exception) {
      emptyMap()
    }
  }

  private fun bumpTargetUsage(targetId: String?) {
    if (targetId.isNullOrBlank()) return
    try {
      val raw = prefs.getString(KEY_TARGET_USAGE, null)
      val obj = if (raw.isNullOrBlank()) JSONObject() else JSONObject(raw)
      obj.put(targetId, obj.optInt(targetId, 0) + 1)
      prefs.edit().putString(KEY_TARGET_USAGE, obj.toString()).apply()
    } catch (_: Exception) {
      // Ignore usage counter persistence error.
    }
  }

  @Synchronized
  fun findCaptureById(id: String): CaptureRecord? {
    readableDatabase.rawQuery(
      "SELECT * FROM $TABLE_CAPTURES WHERE id = ? LIMIT 1",
      arrayOf(id)
    ).use { c ->
      return if (c.moveToFirst()) readCursor(c) else null
    }
  }

  @Synchronized
  fun routeCaptureHeadless(
    captureId: String,
    decision: UserDecision,
    targetType: String,
    targetId: String?,
    targetName: String?,
    participantIds: List<String>
  ): CaptureRecord? {
    val capture = findCaptureById(captureId) ?: return null
    val db = writableDatabase
    val values = ContentValues().apply {
      put("id", "route-$captureId")
      put("capture_id", captureId)
      put("amount_minor", capture.amountMinor)
      put("currency", capture.currency)
      put("merchant", capture.merchant)
      put("decision", decision.name)
      put("target_type", targetType)
      put("target_id", targetId)
      put("target_name", targetName)
      put("participant_ids_json", JSONArray(participantIds).toString())
      put("created_at_ms", System.currentTimeMillis())
    }
    // Both or neither: a decision without its queued route would drop the payment.
    db.beginTransaction()
    try {
      updateDecision(captureId, decision)
      db.insertWithOnConflict(TABLE_ROUTE_QUEUE, null, values, SQLiteDatabase.CONFLICT_REPLACE)
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
    bumpTargetUsage(targetId)
    return capture.copy(decision = decision)
  }

  @Synchronized
  fun listPendingRouteCommands(): List<QueuedRouteCommand> {
    val list = mutableListOf<QueuedRouteCommand>()
    readableDatabase.rawQuery(
      "SELECT * FROM $TABLE_ROUTE_QUEUE ORDER BY created_at_ms ASC",
      null
    ).use { c ->
      while (c.moveToNext()) {
        list.add(
          QueuedRouteCommand(
            id = c.getString(c.getColumnIndexOrThrow("id")),
            captureId = c.getString(c.getColumnIndexOrThrow("capture_id")),
            amountMinor = c.getLong(c.getColumnIndexOrThrow("amount_minor")),
            currency = c.getString(c.getColumnIndexOrThrow("currency")),
            merchant = c.getString(c.getColumnIndexOrThrow("merchant")),
            decision = UserDecision.valueOf(c.getString(c.getColumnIndexOrThrow("decision"))),
            targetType = c.getString(c.getColumnIndexOrThrow("target_type")),
            targetId = c.getString(c.getColumnIndexOrThrow("target_id")),
            targetName = c.getString(c.getColumnIndexOrThrow("target_name")),
            participantIdsJson = c.getString(c.getColumnIndexOrThrow("participant_ids_json")),
            createdAtMs = c.getLong(c.getColumnIndexOrThrow("created_at_ms"))
          )
        )
      }
    }
    return list
  }

  @Synchronized
  fun ackRouteCommand(commandId: String): Boolean {
    return writableDatabase.delete(TABLE_ROUTE_QUEUE, "id = ?", arrayOf(commandId)) > 0
  }

  @Synchronized
  fun countUnreviewed(): Int {
    readableDatabase.rawQuery(
      "SELECT COUNT(*) FROM $TABLE_CAPTURES WHERE user_decision = 'UNREVIEWED'",
      null
    ).use { c ->
      return if (c.moveToFirst()) c.getInt(0) else 0
    }
  }

  fun getEffectiveAllowlist(): Set<String> {
    val base = getUserAllowlist().toMutableSet()
    if (isTestPackageAllowed()) {
      base.add(NotificationParser.TEST_SHELL_PACKAGE)
    }
    return base
  }

  @Synchronized
  fun ingest(parsed: ParsedCapture): CaptureRecord {
    return ingestWithOutcome(parsed).first
  }

  @Synchronized
  fun ingestWithOutcome(parsed: ParsedCapture): Pair<CaptureRecord, Boolean> {
    val db = writableDatabase
    if (parsed.status == CaptureStatus.REFUNDED || parsed.status == CaptureStatus.REVERSED) {
      val linkedId = findMatchingOriginalId(db, parsed)
      val id = UUID.randomUUID().toString()
      val record = CaptureRecord(
        id = id,
        fingerprint = parsed.fingerprint,
        sourcePackage = parsed.sourcePackage,
        amountMinor = parsed.amountMinor,
        currency = parsed.currency,
        merchant = parsed.merchant,
        cardLast4 = parsed.cardLast4,
        status = parsed.status,
        decision = UserDecision.UNREVIEWED,
        linkedCaptureId = linkedId,
        confidence = parsed.confidence,
        createdAtMs = parsed.timestampMs,
        updatedAtMs = parsed.timestampMs,
        needsDetails = parsed.needsDetails
      )
      insertRecord(db, record)
      return record to false
    }

    // The fingerprint holds a 15-minute block, so a repeat just after a boundary has the previous block's one.
    val previousBlock = NotificationParser.computeFingerprint(
      parsed.cardLast4, parsed.amountMinor, parsed.currency, parsed.merchant,
      parsed.timestampMs - NotificationParser.DEDUP_WINDOW_MS
    )
    val existing = findPendingOrMatchingByFingerprint(db, parsed.fingerprint)
      ?: findPendingOrMatchingByFingerprint(db, previousBlock)
        ?.takeIf { parsed.timestampMs - it.createdAtMs < NotificationParser.DEDUP_WINDOW_MS }
    if (existing != null) {
      val shouldUpgrade =
        (existing.status == CaptureStatus.PENDING && parsed.status == CaptureStatus.POSTED) ||
        existing.status == parsed.status
      if (shouldUpgrade) {
        val values = ContentValues().apply {
          put("capture_status", parsed.status.name)
          put("confidence", maxOf(existing.confidence, parsed.confidence))
          put("updated_at_ms", parsed.timestampMs)
        }
        db.update(TABLE_CAPTURES, values, "id = ?", arrayOf(existing.id))
        val updated = existing.copy(
          status = parsed.status,
          confidence = maxOf(existing.confidence, parsed.confidence),
          updatedAtMs = parsed.timestampMs
        )
        return updated to true
      }
    }

    val created = CaptureRecord(
      id = UUID.randomUUID().toString(),
      fingerprint = parsed.fingerprint,
      sourcePackage = parsed.sourcePackage,
      amountMinor = parsed.amountMinor,
      currency = parsed.currency,
      merchant = parsed.merchant,
      cardLast4 = parsed.cardLast4,
      status = parsed.status,
      decision = UserDecision.UNREVIEWED,
      linkedCaptureId = null,
      confidence = parsed.confidence,
      createdAtMs = parsed.timestampMs,
      updatedAtMs = parsed.timestampMs,
      needsDetails = parsed.needsDetails
    )
    insertRecord(db, created)
    return created to false
  }

  @Synchronized
  fun updateDecision(captureId: String, decision: UserDecision, nowMs: Long = System.currentTimeMillis()): Boolean {
    val values = ContentValues().apply {
      put("user_decision", decision.name)
      put("updated_at_ms", nowMs)
    }
    return writableDatabase.update(TABLE_CAPTURES, values, "id = ?", arrayOf(captureId)) > 0
  }

  @Synchronized
  fun listAll(): List<CaptureRecord> {
    val list = mutableListOf<CaptureRecord>()
    readableDatabase.rawQuery(
      "SELECT * FROM $TABLE_CAPTURES ORDER BY created_at_ms DESC",
      null
    ).use { c ->
      while (c.moveToNext()) {
        list.add(readCursor(c))
      }
    }
    return list
  }

  /** Permanently removes captures the user ignored. Rows that are unreviewed or confirmed are never touched. */
  @Synchronized
  fun deleteIgnored(ids: Collection<String>): Int {
    if (ids.isEmpty()) return 0
    val db = writableDatabase
    var removed = 0
    db.beginTransaction()
    try {
      for (id in ids) {
        removed += db.delete(TABLE_CAPTURES, "id = ? AND user_decision = ?", arrayOf(id, UserDecision.IGNORED.name))
      }
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
    return removed
  }

  @Synchronized
  fun clearAll() {
    writableDatabase.delete(TABLE_CAPTURES, null, null)
    writableDatabase.delete(TABLE_ROUTE_QUEUE, null, null)
    writableDatabase.delete(TABLE_DEBUG_LOGS, null, null)
    // Group and friend names are kept here for the alert buttons.
    prefs.edit().remove(KEY_ROUTING_TARGETS).remove(KEY_TARGET_USAGE).apply()
  }

  @Synchronized
  fun appendDebugLog(entry: CaptureDebugLogEntry) {
    val db = writableDatabase
    val values = ContentValues().apply {
      put("id", entry.id)
      put("timestamp_ms", entry.timestampMs)
      put("package_name", entry.packageName)
      put("channel_id", entry.channelId)
      put("outcome", entry.outcome.name)
      put("reason", entry.reason)
      put("summary", entry.summary.take(120))
    }
    db.insertWithOnConflict(TABLE_DEBUG_LOGS, null, values, SQLiteDatabase.CONFLICT_REPLACE)
    db.execSQL(
      "DELETE FROM $TABLE_DEBUG_LOGS WHERE id NOT IN (SELECT id FROM $TABLE_DEBUG_LOGS ORDER BY timestamp_ms DESC LIMIT 120)"
    )
  }

  @Synchronized
  fun listDebugLogs(): List<CaptureDebugLogEntry> {
    val list = mutableListOf<CaptureDebugLogEntry>()
    readableDatabase.rawQuery(
      "SELECT * FROM $TABLE_DEBUG_LOGS ORDER BY timestamp_ms DESC LIMIT 120",
      null
    ).use { c ->
      while (c.moveToNext()) {
        list.add(
          CaptureDebugLogEntry(
            id = c.getString(c.getColumnIndexOrThrow("id")),
            timestampMs = c.getLong(c.getColumnIndexOrThrow("timestamp_ms")),
            packageName = c.getString(c.getColumnIndexOrThrow("package_name")),
            channelId = c.getString(c.getColumnIndexOrThrow("channel_id")),
            outcome = CaptureDebugOutcome.valueOf(c.getString(c.getColumnIndexOrThrow("outcome"))),
            reason = c.getString(c.getColumnIndexOrThrow("reason")),
            summary = c.getString(c.getColumnIndexOrThrow("summary"))
          )
        )
      }
    }
    return list
  }

  @Synchronized
  fun clearDebugLogs() {
    writableDatabase.delete(TABLE_DEBUG_LOGS, null, null)
  }

  private fun insertRecord(db: SQLiteDatabase, r: CaptureRecord) {
    val values = ContentValues().apply {
      put("id", r.id)
      put("fingerprint", r.fingerprint)
      put("source_package", r.sourcePackage)
      put("amount_minor", r.amountMinor)
      put("currency", r.currency)
      put("merchant", r.merchant)
      put("card_last4", r.cardLast4)
      put("capture_status", r.status.name)
      put("user_decision", r.decision.name)
      put("linked_capture_id", r.linkedCaptureId)
      put("confidence", r.confidence)
      put("created_at_ms", r.createdAtMs)
      put("updated_at_ms", r.updatedAtMs)
      put("needs_details", if (r.needsDetails) 1 else 0)
    }
    db.insertOrThrow(TABLE_CAPTURES, null, values)
  }

  private fun findPendingOrMatchingByFingerprint(db: SQLiteDatabase, fp: String): CaptureRecord? {
    db.rawQuery(
      "SELECT * FROM $TABLE_CAPTURES WHERE fingerprint = ? AND capture_status NOT IN ('REFUNDED','REVERSED') ORDER BY created_at_ms DESC LIMIT 1",
      arrayOf(fp)
    ).use { c ->
      return if (c.moveToFirst()) readCursor(c) else null
    }
  }

  private fun findMatchingOriginalId(db: SQLiteDatabase, refund: ParsedCapture): String? {
    val normTarget = NotificationParser.normalizeMerchant(refund.merchant)
    db.rawQuery(
      "SELECT id, merchant FROM $TABLE_CAPTURES WHERE amount_minor = ? AND currency = ? AND capture_status IN ('POSTED','PENDING') ORDER BY created_at_ms DESC",
      arrayOf(refund.amountMinor.toString(), refund.currency)
    ).use { c ->
      while (c.moveToNext()) {
        val id = c.getString(0)
        val merchant = c.getString(1)
        if (NotificationParser.normalizeMerchant(merchant) == normTarget) {
          return id
        }
      }
    }
    return null
  }

  private fun readCursor(c: android.database.Cursor): CaptureRecord {
    val needsCol = c.getColumnIndex("needs_details")
    val needsDetails = if (needsCol >= 0) c.getInt(needsCol) == 1 else false
    return CaptureRecord(
      id = c.getString(c.getColumnIndexOrThrow("id")),
      fingerprint = c.getString(c.getColumnIndexOrThrow("fingerprint")),
      sourcePackage = c.getString(c.getColumnIndexOrThrow("source_package")),
      amountMinor = c.getLong(c.getColumnIndexOrThrow("amount_minor")),
      currency = c.getString(c.getColumnIndexOrThrow("currency")),
      merchant = c.getString(c.getColumnIndexOrThrow("merchant")),
      cardLast4 = c.getString(c.getColumnIndexOrThrow("card_last4")),
      status = CaptureStatus.valueOf(c.getString(c.getColumnIndexOrThrow("capture_status"))),
      decision = UserDecision.valueOf(c.getString(c.getColumnIndexOrThrow("user_decision"))),
      linkedCaptureId = c.getString(c.getColumnIndexOrThrow("linked_capture_id")),
      confidence = c.getDouble(c.getColumnIndexOrThrow("confidence")),
      createdAtMs = c.getLong(c.getColumnIndexOrThrow("created_at_ms")),
      updatedAtMs = c.getLong(c.getColumnIndexOrThrow("updated_at_ms")),
      needsDetails = needsDetails
    )
  }

  companion object {
    @Volatile private var shared: CaptureStore? = null

    /** One store for the whole app: separate copies do not share the @Synchronized lock and can lose a write. */
    fun get(context: Context): CaptureStore =
      shared ?: synchronized(this) { shared ?: CaptureStore(context).also { shared = it } }

    const val DB_NAME = "divitap_captures.db"
    const val DB_VERSION = 3
    const val TABLE_CAPTURES = "captures"
    const val TABLE_DEBUG_LOGS = "capture_debug_log"
    const val TABLE_ROUTE_QUEUE = "capture_route_queue"
    private const val PREFS_NAME = "divitap_capture_prefs"
    private const val KEY_DEBUG_ALLOW_TEST_PKG = "debug_allow_test_pkg"
    private const val KEY_DIGEST_MODE_ENABLED = "digest_mode_enabled"
    private const val KEY_USER_ALLOWLIST = "user_allowlist"
    private const val KEY_USER_ALLOWLIST_SET = "user_allowlist_set"
    private const val KEY_FALLBACK_CURRENCY = "fallback_currency"
    private const val KEY_ROUTING_TARGETS = "routing_targets_json"
    private const val KEY_TARGET_USAGE = "target_usage_json"
    private const val KEY_DAILY_ALERT_LIMIT = "daily_alert_limit"
    private const val KEY_ALERTED_TODAY = "alerted_today"
    /** Until the app has told the plan. Same number as LIMITS.free.captureNotifications in packages/core. */
    private const val FREE_DAILY_ALERTS = 3

    /** The day's alerted payments ("day|id") with this one added, or null when the day's alerts are used up. */
    fun nextAlertSlots(used: Set<String>, day: String, captureId: String, limit: Int): Set<String>? {
      val today = used.filter { it.startsWith("$day|") }.toSet()
      val slot = "$day|$captureId"
      return if (slot in today || today.size < limit) today + slot else null
    }

    fun topMostUsedGroups(targets: List<RoutingTarget>, limit: Int = 2): List<RoutingTarget> {
      return targets.filter { it.kind == "group" }.take(limit)
    }

    fun findMatchingTargets(query: String, targets: List<RoutingTarget>): List<RoutingTarget> {
      val clean = query.trim()
        .removePrefix("Group:")
        .removePrefix("Person:")
        .trim()
        .lowercase(Locale.US)
      if (clean.isEmpty()) return targets
      val starts = targets.filter { it.name.trim().lowercase(Locale.US).startsWith(clean) }
      val contains = targets.filter {
        val lower = it.name.trim().lowercase(Locale.US)
        !lower.startsWith(clean) && (lower.contains(clean) || clean.contains(lower))
      }
      return (starts + contains).distinctBy { it.id }
    }

    fun matchRoutingTarget(query: String, targets: List<RoutingTarget>): RoutingTarget? {
      val clean = query.trim()
        .removePrefix("Group:")
        .removePrefix("Person:")
        .trim()
        .lowercase(Locale.US)
      if (clean.isEmpty()) return null
      return targets.firstOrNull { it.name.trim().lowercase(Locale.US) == clean }
        ?: findMatchingTargets(query, targets).firstOrNull()
    }
  }
}
