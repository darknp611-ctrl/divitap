package com.divitap.capture

import com.divitap.capture.core.CaptureStatus
import com.divitap.capture.core.CaptureStore
import com.divitap.capture.core.MinorUnits
import com.divitap.capture.core.DynamicParserTemplate
import com.divitap.capture.core.NotificationParser
import com.divitap.capture.core.ParseResult
import com.divitap.capture.core.RoutingTarget
import com.divitap.capture.core.SignedConfigManager
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class NotificationParserTest {

  /** The same samples the TypeScript parser is tested with, so the two cannot drift apart. */
  @Test
  fun matchesEverySharedNotificationSample() {
    val path = "tests/fixtures/notifications/corpus.json"
    val file = generateSequence(File("").absoluteFile) { it.parentFile }.map { File(it, path) }.first { it.exists() }
    val fixtures = JSONObject(file.readText()).getJSONArray("fixtures")
    val problems = mutableListOf<String>()
    for (i in 0 until fixtures.length()) {
      val f = fixtures.getJSONObject(i)
      val want = f.getJSONObject("expected")
      val res = NotificationParser.parse(
        packageName = f.getString("packageName"),
        title = f.getString("title"),
        text = f.getString("text"),
        timestampMs = f.getLong("timestampMs"),
        allowlist = NotificationParser.DEFAULT_WALLET_ALLOWLIST + NotificationParser.TEST_SHELL_PACKAGE
      )
      val got = when (res) {
        is ParseResult.Ignored -> if (want.getBoolean("shouldCapture")) "ignored: ${res.reason}" else res.reason
        is ParseResult.Captured -> with(res.capture) { "$amountMinor $currency $merchant $cardLast4 $status" }
      }
      val expected = if (want.getBoolean("shouldCapture")) {
        listOf(want.getLong("amountMinor"), want.getString("currency"), want.getString("merchant"), if (want.isNull("cardLast4")) null else want.getString("cardLast4"), want.getString("status")).joinToString(" ")
      } else {
        want.getString("reason")
      }
      if (got != expected) problems.add("${f.getString("id")}: expected [$expected], got [$got]")
    }
    assertTrue(fixtures.length() >= 24)
    assertEquals("", problems.joinToString("\n"))
  }

  @Test
  fun receiptWithPlainDollarSignUsesTheHomeCurrency() {
    val res = NotificationParser.parseReceiptTotalOnly("CORNER SHOP\nTOTAL $1,234.50", 1_000L, fallbackCurrency = "CAD")
    val c = (res as ParseResult.Captured).capture
    assertEquals("CAD 123450", "${c.currency} ${c.amountMinor}")
  }

  @Test
  fun parsesThousandsSeparatorInsteadOfTruncating() {
    val res = NotificationParser.parse(
      packageName = "com.google.android.apps.walletnfcrel",
      title = "Google Wallet",
      text = "You paid $1,234.56 at Best Buy",
      timestampMs = 1_000L,
      allowlist = NotificationParser.DEFAULT_WALLET_ALLOWLIST
    )
    assertTrue(res is ParseResult.Captured)
    assertEquals(123456L, (res as ParseResult.Captured).capture.amountMinor)
  }

  @Test
  fun formatsAndParsesByCurrencyDecimals() {
    assertEquals("JPY 1200", MinorUnits.format(1200L, "JPY"))
    assertEquals("KWD 1.250", MinorUnits.format(1250L, "KWD"))
    assertEquals("CAD 14.50", MinorUnits.format(1450L, "CAD"))
    assertEquals(1200L, MinorUnits.parse("1,200", "JPY"))
    assertEquals(4500L, MinorUnits.parse("4.50", "KWD"))
    assertEquals(123456L, MinorUnits.parse("1.234,56", "EUR"))
    assertNull(MinorUnits.parse("12.50", "JPY"))
  }


  @Test
  fun parsesEnglishGoogleWalletPayment() {
    val res = NotificationParser.parse(
      packageName = "com.google.android.apps.walletnfcrel",
      title = "Google Wallet",
      text = "Paid $14.50 at Trader Joe's with Visa •••• 4821",
      timestampMs = 1765160000000L
    )
    assertTrue(res is ParseResult.Captured)
    val c = (res as ParseResult.Captured).capture
    assertEquals(1450L, c.amountMinor)
    assertEquals("USD", c.currency)
    assertEquals("Trader Joe's", c.merchant)
    assertEquals("4821", c.cardLast4)
    assertEquals(CaptureStatus.POSTED, c.status)
  }

  @Test
  fun parsesFrenchBankPayment() {
    val res = NotificationParser.parse(
      packageName = "net.bnpparibas.mescomptes",
      title = "BNP Paribas",
      text = "Paiement de 18,50 € chez Boulangerie Paul par carte *4321",
      timestampMs = 1765164200000L
    )
    assertTrue(res is ParseResult.Captured)
    val c = (res as ParseResult.Captured).capture
    assertEquals(1850L, c.amountMinor)
    assertEquals("EUR", c.currency)
    assertEquals("Boulangerie Paul", c.merchant)
    assertEquals("4321", c.cardLast4)
  }

  @Test
  fun ignoresOtpPromoAndDeclined() {
    val otp = NotificationParser.parse(
      "com.chase.sig.android",
      "Chase Security",
      "Your one-time verification code is 482910 for your $45.00 purchase.",
      1765170200000L
    )
    val promo = NotificationParser.parse(
      "com.google.android.apps.walletnfcrel",
      "Google Wallet",
      "Offer: Get $5 cashback when you spend $25 at Starbucks",
      1765169000000L
    )
    val declined = NotificationParser.parse(
      "com.samsung.android.spay",
      "Samsung Wallet",
      "Payment declined: $89.00 at Best Buy due to insufficient funds",
      1765171400000L
    )
    assertTrue(otp is ParseResult.Ignored)
    assertTrue(promo is ParseResult.Ignored)
    assertTrue(declined is ParseResult.Ignored)
  }

  @Test
  fun dropsNonAllowlistedPackageInMemory() {
    val whatsapp = NotificationParser.parse(
      packageName = "com.whatsapp",
      title = "Alex",
      text = "Paid $25.00 at Taco Bell",
      timestampMs = 1765173800000L
    )
    assertEquals(ParseResult.Ignored("not-allowlisted"), whatsapp)
  }

  @Test
  fun verifiesEd25519SignedParserConfigAndRejectsTamperedOrRollback() {
    val pubHex = "79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664"
    val sigHex =
      "35dbcdfc22021b37cc88bac90a52d986a1a4ba6ed1711424cecb2ed9772827da76486eb87677f309d36b90f72a3f0540be497b35265b2d7681b09dcb702a5f0e"

    val canonical = SignedConfigManager.buildCanonicalPayloadJson(
      version = 2L,
      issuedAtMs = 1000000L,
      expiresAtMs = 9999999999999L,
      templates = listOf(
        DynamicParserTemplate(
          id = "tpl-1",
          packageName = "com.google.android.apps.walletnfcrel",
          amountPattern = """USD\s*([0-9]+\.[0-9]{2})""",
          merchantPattern = """at\s+(.+)"""
        )
      )
    )

    assertNull(
      SignedConfigManager.verifyCanonicalPayload(
        canonicalJson = canonical,
        signatureHex = sigHex,
        pinnedPublicKeyHex = pubHex,
        expiresAtMs = 9999999999999L,
        version = 2L,
        nowMs = 2000000L,
        currentVersion = 1L
      )
    )

    assertEquals(
      "bad_signature",
      SignedConfigManager.verifyCanonicalPayload(
        canonicalJson = canonical.replace("tpl-1", "tpl-tampered"),
        signatureHex = sigHex,
        pinnedPublicKeyHex = pubHex,
        expiresAtMs = 9999999999999L,
        version = 2L,
        nowMs = 2000000L,
        currentVersion = 1L
      )
    )

    assertEquals(
      "rollback_version",
      SignedConfigManager.verifyCanonicalPayload(
        canonicalJson = canonical,
        signatureHex = sigHex,
        pinnedPublicKeyHex = pubHex,
        expiresAtMs = 9999999999999L,
        version = 2L,
        nowMs = 2000000L,
        currentVersion = 3L
      )
    )
  }

  @Test
  fun parsesAndroidTotalOnlyReceiptAndIgnoresSubtotal() {
    val receiptEn = """
      Bistro Central
      Subtotal $22.00
      Tax $2.20
      TOTAL $24.20
    """.trimIndent()
    val resEn = NotificationParser.parseReceiptTotalOnly(receiptEn, 1765200000000L)
    assertTrue(resEn is ParseResult.Captured)
    val cEn = (resEn as ParseResult.Captured).capture
    assertEquals(2420L, cEn.amountMinor)
    assertEquals("USD", cEn.currency)
    assertEquals("Bistro Central", cEn.merchant)

    val receiptFr = """
      Pharmacie Saint-Michel
      Sous-total 14,00 €
      TVA 2,80 €
      Montant TTC 16,80 €
    """.trimIndent()
    val resFr = NotificationParser.parseReceiptTotalOnly(receiptFr, 1765200100000L)
    assertTrue(resFr is ParseResult.Captured)
    val cFr = (resFr as ParseResult.Captured).capture
    assertEquals(1680L, cFr.amountMinor)
    assertEquals("EUR", cFr.currency)
    assertEquals("Pharmacie Saint-Michel", cFr.merchant)
  }

  @Test
  fun parsesRealSamsungWalletFormatGmsChannelAndPartialNeedsDetails() {
    val samsungReal = NotificationParser.parse(
      packageName = "com.samsung.android.spay",
      title = "SimplyCash Card from American Express",
      text = "GOOGLE SERVICES $31.64",
      timestampMs = 1765200200000L,
      fallbackCurrency = "CAD"
    )
    assertTrue(samsungReal is ParseResult.Captured)
    val cap = (samsungReal as ParseResult.Captured).capture
    assertEquals(3164L, cap.amountMinor)
    assertEquals("CAD", cap.currency)
    assertEquals("GOOGLE SERVICES", cap.merchant)
    assertEquals(false, cap.needsDetails)

    val gmsNonPay = NotificationParser.parse(
      packageName = "com.google.android.gms",
      title = "Quick Share",
      text = "Received $5.00 note",
      timestampMs = 1765200300000L,
      channelId = "nearby_sharing_alert"
    )
    assertTrue(gmsNonPay is ParseResult.Ignored)

    val incomplete = NotificationParser.parse(
      packageName = "com.scotiabank.banking",
      title = "Scotiabank",
      text = "Purchase transaction approved at Costco Wholesale",
      timestampMs = 1765200400000L,
      fallbackCurrency = "CAD"
    )
    assertTrue(incomplete is ParseResult.Captured)
    val inc = (incomplete as ParseResult.Captured).capture
    assertEquals(0L, inc.amountMinor)
    assertEquals("Costco Wholesale", inc.merchant)
    assertEquals(true, inc.needsDetails)

    val matchedGroup = CaptureStore.matchRoutingTarget(
      "Group: Ski Trip",
      listOf(
        RoutingTarget("g1", "Ski Trip", "group", listOf("me", "u2")),
        RoutingTarget("f1", "Sam", "friend", listOf("me", "f1"))
      )
    )
    assertEquals("g1", matchedGroup?.id)
    val matchedPerson = CaptureStore.matchRoutingTarget(
      "Person: Sam",
      listOf(RoutingTarget("f1", "Sam", "friend", listOf("me", "f1")))
    )
    assertEquals("f1", matchedPerson?.id)

    val multiTargets = listOf(
      RoutingTarget("g1", "Homs", "group", listOf("me", "u1")),
      RoutingTarget("g2", "Montreal Trip", "group", listOf("me", "u2")),
      RoutingTarget("g3", "Mexico 2026", "group", listOf("me", "u3")),
      RoutingTarget("f1", "Maya", "friend", listOf("me", "f1"))
    )
    val topTwoGroups = CaptureStore.topMostUsedGroups(multiTargets, limit = 2)
    assertEquals(listOf("g1", "g2"), topTwoGroups.map { it.id })

    val letterM = CaptureStore.findMatchingTargets("m", multiTargets)
    assertEquals(listOf("Montreal Trip", "Mexico 2026", "Maya", "Homs"), letterM.map { it.name })
  }

  @Test
  fun alertsStopAtTheDailyLimitAndStartAgainTheNextDay() {
    var used = emptySet<String>()
    for (id in listOf("a", "b", "c")) used = CaptureStore.nextAlertSlots(used, "2026-12-25", id, limit = 3)!!
    assertNull(CaptureStore.nextAlertSlots(used, "2026-12-25", "d", limit = 3))
    // The bank's repeat of a payment that already alerted, a Premium plan, and the next day.
    assertEquals(used, CaptureStore.nextAlertSlots(used, "2026-12-25", "b", limit = 3))
    assertEquals(4, CaptureStore.nextAlertSlots(used, "2026-12-25", "d", limit = 25)!!.size)
    assertEquals(setOf("2026-12-26|d"), CaptureStore.nextAlertSlots(used, "2026-12-26", "d", limit = 3))
  }
}
