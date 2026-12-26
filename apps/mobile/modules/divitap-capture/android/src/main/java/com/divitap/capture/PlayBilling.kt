package com.divitap.capture

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import expo.modules.kotlin.Promise
import java.security.MessageDigest

/** Google Play's subscription screens. Nothing here unlocks Premium: the server asks Google about each purchase first. */
internal class PlayBilling(context: Context) : PurchasesUpdatedListener {
  private val client = BillingClient.newBuilder(context.applicationContext)
    .setListener(this)
    .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
    .enableAutoServiceReconnection()
    .build()
  private val connecting = mutableListOf<Pair<Promise, () -> Unit>>()
  private var premium: ProductDetails? = null
  private var buying: Promise? = null

  /** The monthly and yearly plan with the price in the buyer's own currency. */
  fun plans(promise: Promise) = connected(promise) {
    val product = QueryProductDetailsParams.Product.newBuilder().setProductId(PRODUCT).setProductType(BillingClient.ProductType.SUBS).build()
    client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(listOf(product)).build()) { result, found ->
      if (result.responseCode != BillingClient.BillingResponseCode.OK) {
        fail(promise, result)
      } else {
        premium = found.productDetailsList.firstOrNull()
        promise.resolve(
          premium?.subscriptionOfferDetails.orEmpty().filter { it.offerId == null }.map {
            val price = it.pricingPhases.pricingPhaseList.last()
            mapOf("offerToken" to it.offerToken, "price" to price.formattedPrice, "period" to price.billingPeriod)
          }
        )
      }
    }
  }

  /** Opens Google's payment sheet. Resolves with the purchase, or null when the person closed it. */
  fun buy(activity: Activity, offerToken: String, userId: String, promise: Promise) = connected(promise) {
    val details = premium
    if (details == null || buying != null) {
      promise.reject("BILLING", "Load the plans first, and buy one at a time", null)
    } else {
      val item = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(details).setOfferToken(offerToken).build()
      val params = BillingFlowParams.newBuilder().setProductDetailsParamsList(listOf(item)).setObfuscatedAccountId(accountHash(userId)).build()
      buying = promise
      Handler(Looper.getMainLooper()).post {
        val result = client.launchBillingFlow(activity, params)
        if (result.responseCode != BillingClient.BillingResponseCode.OK) onPurchasesUpdated(result, null)
      }
    }
  }

  /** The subscriptions of the Google account on this phone, for a new phone or a purchase that was cut off. */
  fun owned(promise: Promise) = ownedTokens(promise) { promise.resolve(it) }

  private fun ownedTokens(promise: Promise, use: (List<String>) -> Unit) = connected(promise) {
    client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()) { result, purchases ->
      if (result.responseCode == BillingClient.BillingResponseCode.OK) use(purchases.filter(::isPremium).map { it.purchaseToken }) else fail(promise, result)
    }
  }

  override fun onPurchasesUpdated(result: BillingResult, purchases: List<Purchase>?) {
    val promise = buying ?: return
    buying = null
    when (result.responseCode) {
      BillingClient.BillingResponseCode.OK -> promise.resolve(purchases?.firstOrNull(::isPremium)?.purchaseToken as Any?)
      BillingClient.BillingResponseCode.USER_CANCELED -> promise.resolve(null as Any?)
      BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED -> ownedTokens(promise) { promise.resolve(it.firstOrNull() as Any?) }
      else -> fail(promise, result)
    }
  }

  fun close() = client.endConnection()

  private fun isPremium(purchase: Purchase) = PRODUCT in purchase.products

  private fun fail(promise: Promise, result: BillingResult) = promise.reject("BILLING", "Google Play answered ${result.responseCode}", null)

  private fun connected(promise: Promise, run: () -> Unit) {
    if (client.isReady) return run()
    synchronized(connecting) {
      connecting += promise to run
      if (connecting.size > 1) return
    }
    client.startConnection(object : BillingClientStateListener {
      override fun onBillingSetupFinished(result: BillingResult) {
        val waiting = takeWaiting()
        if (result.responseCode == BillingClient.BillingResponseCode.OK) waiting.forEach { it.second() } else waiting.forEach { fail(it.first, result) }
      }

      override fun onBillingServiceDisconnected() {
        takeWaiting().forEach { it.first.reject("BILLING", "Google Play is not reachable", null) }
      }
    })
  }

  private fun takeWaiting() = synchronized(connecting) { connecting.toList().also { connecting.clear() } }

  companion object {
    const val PRODUCT = "premium"

    /** One-way, so Google never gets the account id. The server compares it: supabase/functions/play-billing. */
    fun accountHash(userId: String): String =
      MessageDigest.getInstance("SHA-256").digest(userId.toByteArray()).joinToString("") { "%02x".format(it) }
  }
}
