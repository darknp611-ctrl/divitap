package com.divitap.capture.core

enum class CaptureStatus {
  DETECTED,
  PENDING,
  POSTED,
  REVERSED,
  REFUNDED
}

enum class UserDecision {
  UNREVIEWED,
  SHARED,
  PERSONAL,
  IGNORED
}

enum class CaptureDebugOutcome {
  PARSED,
  NEEDS_DETAILS,
  IGNORED,
  DUPLICATE
}

data class ParsedCapture(
  val sourcePackage: String,
  val amountMinor: Long,
  val currency: String,
  val merchant: String,
  val cardLast4: String?,
  val status: CaptureStatus,
  val confidence: Double,
  val fingerprint: String,
  val timestampMs: Long,
  val needsDetails: Boolean = false
)

sealed class ParseResult {
  data class Captured(val capture: ParsedCapture) : ParseResult()
  data class Ignored(val reason: String) : ParseResult()
}

data class CaptureRecord(
  val id: String,
  val fingerprint: String,
  val sourcePackage: String,
  val amountMinor: Long,
  val currency: String,
  val merchant: String,
  val cardLast4: String?,
  val status: CaptureStatus,
  val decision: UserDecision,
  val linkedCaptureId: String?,
  val confidence: Double,
  val createdAtMs: Long,
  val updatedAtMs: Long,
  val needsDetails: Boolean = false
)

data class CaptureDebugLogEntry(
  val id: String,
  val timestampMs: Long,
  val packageName: String,
  val channelId: String?,
  val outcome: CaptureDebugOutcome,
  val reason: String,
  val summary: String
)

data class RoutingTarget(
  val id: String,
  val name: String,
  val kind: String, // "group" | "friend"
  val participantIds: List<String>
)

data class QueuedRouteCommand(
  val id: String,
  val captureId: String,
  val amountMinor: Long,
  val currency: String,
  val merchant: String,
  val decision: UserDecision,
  val targetType: String, // "personal" | "group" | "friend"
  val targetId: String?,
  val targetName: String?,
  val participantIdsJson: String,
  val createdAtMs: Long
)
