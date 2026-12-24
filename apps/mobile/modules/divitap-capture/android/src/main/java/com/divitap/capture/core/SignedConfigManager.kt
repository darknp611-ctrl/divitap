package com.divitap.capture.core

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class DynamicParserTemplate(
  val id: String,
  val packageName: String,
  val amountPattern: String,
  val merchantPattern: String,
  val ignorePattern: String = ""
)

sealed class VerifyEnvelopeOutcome {
  data class Accepted(val version: Long, val templates: List<DynamicParserTemplate>) : VerifyEnvelopeOutcome()
  data class Rejected(val reason: String) : VerifyEnvelopeOutcome()
}

object SignedConfigManager {
  /**
   * Empty until a real key pair exists, so every remote parser update is refused ("invalid_public_key").
   * NotificationParser does not read the saved templates yet: connect it before a key is put here.
   */
  const val DEFAULT_PUBLIC_KEY_HEX = ""

  private const val PREFS_NAME = "divitap_parser_config"
  private const val KEY_VERSION = "config_version"
  private const val KEY_TEMPLATES_JSON = "config_templates_json"

  /**
   * Pure verification entrypoint usable in JVM unit tests without Android org.json stubs.
   */
  fun verifyCanonicalPayload(
    canonicalJson: String,
    signatureHex: String,
    pinnedPublicKeyHex: String,
    expiresAtMs: Long,
    version: Long,
    nowMs: Long,
    currentVersion: Long
  ): String? {
    val pubKey = Ed25519Verifier.hexToBytes(pinnedPublicKeyHex) ?: return "invalid_public_key"
    if (pubKey.size != 32) return "invalid_public_key"

    val sig = Ed25519Verifier.hexToBytes(signatureHex) ?: return "invalid_signature_encoding"
    if (sig.size != 64) return "invalid_signature_encoding"

    if (version <= currentVersion) return "rollback_version"
    if (expiresAtMs <= nowMs) return "expired"

    val ok = Ed25519Verifier.verify(pubKey, canonicalJson.toByteArray(Charsets.UTF_8), sig)
    return if (ok) null else "bad_signature"
  }

  private fun jsonEscape(value: String): String {
    val sb = StringBuilder(value.length + 2)
    sb.append('"')
    for (ch in value) {
      when (ch) {
        '"' -> sb.append("\\\"")
        '\\' -> sb.append("\\\\")
        '\b' -> sb.append("\\b")
        '\u000C' -> sb.append("\\f")
        '\n' -> sb.append("\\n")
        '\r' -> sb.append("\\r")
        '\t' -> sb.append("\\t")
        // Other control characters, written the way JSON.stringify does.
        else -> if (ch < ' ') sb.append("\\u%04x".format(ch.code)) else sb.append(ch)
      }
    }
    sb.append('"')
    return sb.toString()
  }

  fun buildCanonicalPayloadJson(
    version: Long,
    issuedAtMs: Long,
    expiresAtMs: Long,
    templates: List<DynamicParserTemplate>
  ): String {
    val tplJson = templates.joinToString(",") { t ->
      buildString {
        append('{')
        append("\"amountPattern\":").append(jsonEscape(t.amountPattern)).append(',')
        append("\"id\":").append(jsonEscape(t.id)).append(',')
        append("\"ignorePattern\":").append(jsonEscape(t.ignorePattern)).append(',')
        append("\"merchantPattern\":").append(jsonEscape(t.merchantPattern)).append(',')
        append("\"packageName\":").append(jsonEscape(t.packageName))
        append('}')
      }
    }
    return "{\"expiresAtMs\":$expiresAtMs,\"issuedAtMs\":$issuedAtMs,\"templates\":[$tplJson],\"version\":$version}"
  }

  fun verifyAndApplyEnvelope(
    context: Context,
    envelopeJson: String,
    pinnedPublicKeyHex: String = DEFAULT_PUBLIC_KEY_HEX,
    nowMs: Long = System.currentTimeMillis()
  ): VerifyEnvelopeOutcome {
    return try {
      val root = JSONObject(envelopeJson)
      val payload = root.getJSONObject("payload")
      val signatureHex = root.getString("signatureHex")
      val version = payload.getLong("version")
      val issuedAtMs = payload.getLong("issuedAtMs")
      val expiresAtMs = payload.getLong("expiresAtMs")
      val tplArr = payload.optJSONArray("templates") ?: JSONArray()

      val templates = mutableListOf<DynamicParserTemplate>()
      for (i in 0 until tplArr.length()) {
        val t = tplArr.getJSONObject(i)
        templates.add(
          DynamicParserTemplate(
            id = t.getString("id"),
            packageName = t.getString("packageName"),
            amountPattern = t.getString("amountPattern"),
            merchantPattern = t.getString("merchantPattern"),
            ignorePattern = t.optString("ignorePattern", "")
          )
        )
      }

      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val currentVersion = prefs.getLong(KEY_VERSION, 0L)
      val canonical = buildCanonicalPayloadJson(version, issuedAtMs, expiresAtMs, templates)
      val failure = verifyCanonicalPayload(
        canonicalJson = canonical,
        signatureHex = signatureHex,
        pinnedPublicKeyHex = pinnedPublicKeyHex,
        expiresAtMs = expiresAtMs,
        version = version,
        nowMs = nowMs,
        currentVersion = currentVersion
      )
      if (failure != null) {
        return VerifyEnvelopeOutcome.Rejected(failure)
      }

      prefs.edit()
        .putLong(KEY_VERSION, version)
        .putString(KEY_TEMPLATES_JSON, tplArr.toString())
        .apply()
      VerifyEnvelopeOutcome.Accepted(version, templates)
    } catch (e: Exception) {
      VerifyEnvelopeOutcome.Rejected(e.message ?: "malformed_envelope")
    }
  }

  fun getCurrentVersion(context: Context): Long {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    return prefs.getLong(KEY_VERSION, 0L)
  }
}
