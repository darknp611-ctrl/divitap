package com.divitap.capture

import org.junit.Assert.assertEquals
import org.junit.Test

class PlayBillingTest {
  /** The same value is in supabase/functions/play-billing/play-billing.test.ts: both sides must agree or purchases are refused. */
  @Test
  fun accountHashMatchesTheServer() {
    assertEquals("b4323eba0c78382eab4a9124ca121e0f12d09670a25de03fbcac8857f09e3dd5", PlayBilling.accountHash("a0000000-0000-0000-0000-00000000000a"))
  }
}
