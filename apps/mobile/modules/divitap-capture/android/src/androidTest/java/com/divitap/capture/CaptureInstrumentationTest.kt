package com.divitap.capture

import android.content.Intent
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.divitap.capture.core.CaptureStatus
import com.divitap.capture.core.CaptureStore
import com.divitap.capture.core.NotificationParser
import com.divitap.capture.core.ParseResult
import com.divitap.capture.core.UserDecision
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CaptureInstrumentationTest {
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
  fun storeDedupsPendingToPostedAndDiscardsRawText() {
    val rawPending = "Pending charge of \$15.75 at Blue Bottle Coffee (Card 1122)"
    val rawPosted = "Paid \$15.75 at Blue Bottle Coffee with Visa •••• 1122"

    val pending = NotificationParser.parse(
      packageName = NotificationParser.TEST_SHELL_PACKAGE,
      title = "Google Wallet",
      text = rawPending,
      timestampMs = 1765160100000L,
      allowlist = store.getEffectiveAllowlist()
    ) as ParseResult.Captured

    val posted = NotificationParser.parse(
      packageName = NotificationParser.TEST_SHELL_PACKAGE,
      title = "Google Wallet",
      text = rawPosted,
      timestampMs = 1765160400000L,
      allowlist = store.getEffectiveAllowlist()
    ) as ParseResult.Captured

    store.ingest(pending.capture)
    store.ingest(posted.capture)

    val records = store.listAll()
    assertEquals(1, records.size)
    assertEquals(CaptureStatus.POSTED, records[0].status)

    // Verify SQLite columns contain zero raw notification text
    val cols = mutableListOf<String>()
    store.readableDatabase.rawQuery("PRAGMA table_info(${CaptureStore.TABLE_CAPTURES})", null).use { c ->
      while (c.moveToNext()) {
        cols.add(c.getString(1))
      }
    }
    assertFalse(cols.any { it.contains("raw", ignoreCase = true) || it.contains("body", ignoreCase = true) })
  }

  @Test
  fun quickActionReceiverUpdatesQueueHeadlessly() {
    val parsed = NotificationParser.parse(
      packageName = NotificationParser.TEST_SHELL_PACKAGE,
      title = "Google Wallet",
      text = "Paid \$24.50 at Sweetgreen with Visa •••• 4242",
      timestampMs = 1765166600000L,
      allowlist = store.getEffectiveAllowlist()
    ) as ParseResult.Captured

    val record = store.ingest(parsed.capture)
    assertEquals(UserDecision.UNREVIEWED, record.decision)

    val receiver = DiviTapQuickActionReceiver()
    val intent = Intent(DiviTapQuickActionReceiver.ACTION_MARK_PERSONAL).apply {
      putExtra(DiviTapQuickActionReceiver.EXTRA_CAPTURE_ID, record.id)
    }
    receiver.onReceive(context, intent)

    val updated = store.listAll().firstOrNull { it.id == record.id }
    assertNotNull(updated)
    assertEquals(UserDecision.PERSONAL, updated?.decision)
  }
}
