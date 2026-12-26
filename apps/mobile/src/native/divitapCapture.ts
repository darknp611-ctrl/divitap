import { requireOptionalNativeModule } from 'expo-modules-core';
import type { CaptureRecord, NotificationDebugLogEntry, UserDecision } from '@divitap/core';

/** A Google Play plan; `period` is ISO 8601 (P1M, P1Y) and `price` is already written in the buyer's currency. */
export interface PlayPlan {
  readonly offerToken: string;
  readonly price: string;
  readonly period: string;
}

interface DiviTapCaptureNative {
  isDebugBuild(): boolean;
  getPremiumPlans?(): Promise<PlayPlan[]>;
  buyPremium?(offerToken: string, userId: string): Promise<string | null>;
  getOwnedPremium?(): Promise<string[]>;
  isNotificationAccessEnabled(): boolean;
  openNotificationAccessSettings(): boolean;
  openAppDetailsSettings?(): boolean;
  isIgnoringBatteryOptimizations?(): boolean;
  requestIgnoreBatteryOptimizations?(): boolean;
  canDrawOverlays?(): boolean;
  openOverlaySettings?(): boolean;
  setRoutingTargets?(targetsJson: string): boolean;
  getPendingRouteCommands?(): Array<{
    id: string;
    captureId: string;
    amountMinor: number;
    currency: string;
    merchant: string;
    decision: string;
    targetType: string;
    targetId: string | null;
    targetName: string | null;
    participantIdsJson: string;
    createdAtMs: number;
  }>;
  ackRouteCommand?(commandId: string): boolean;
  isTestPackageAllowed(): boolean;
  setTestPackageAllowed(enabled: boolean): boolean;
  getAllowlist?(): string[];
  setAllowlist?(packages: string[]): string[];
  getFallbackCurrency?(): string;
  setFallbackCurrency?(currency: string): string;
  getPendingInbox(): CaptureRecord[];
  getDebugLogs?(): NotificationDebugLogEntry[];
  clearDebugLogs?(): boolean;
  applyDecision(captureId: string, decision: UserDecision): boolean;
  deleteIgnoredCaptures?(ids: string[]): number;
  clearInbox(): boolean;
  generateRandomHexKey(): string;
  getParserConfigVersion(): number;
  applySignedParserConfig(
    envelopeJson: string
  ): { valid: boolean; version?: number; templateCount?: number; reason?: string };
  setShortcutsConfigured?(configured: boolean): boolean;
  ingestStructuredPayment?(
    amountMinor: number,
    currency: string,
    merchant: string,
    cardLast4: string | null,
    source: string
  ): { id: string; amountMinor: number; currency: string; merchant: string };
  scanTotalOnlyReceipt?(
    imageUri: string
  ): Promise<{ ok: boolean; id?: string; amountMinor?: number; currency?: string; merchant?: string; needsDetails?: boolean; reason?: string }>;
  postSettlementNotice?(id: string, title: string, body: string): boolean;
  renderReportPdf?(docJson: string, fileUri: string): Promise<boolean>;
  isDigestModeEnabled?(): boolean;
  setDigestModeEnabled?(enabled: boolean): boolean;
  setDailyAlertLimit?(limit: number): number;
  scanReceiptTextTotalOnly?(
    rawText: string
  ): { ok: boolean; id?: string; amountMinor?: number; currency?: string; merchant?: string; needsDetails?: boolean; reason?: string };
  scanReceiptImageUri?(
    imageUri: string
  ): Promise<{ ok: boolean; id?: string; amountMinor?: number; currency?: string; merchant?: string; needsDetails?: boolean; reason?: string }>;
  addListener?(
    eventName: string,
    listener: (payload: { captureId?: string }) => void
  ): { remove: () => void };
}

const nativeModule = requireOptionalNativeModule<DiviTapCaptureNative>('DiviTapCapture');

export const divitapCapture = {
  isAvailable(): boolean {
    return nativeModule !== null;
  },
  async getPremiumPlans(): Promise<PlayPlan[]> {
    return (await nativeModule?.getPremiumPlans?.()) ?? [];
  },
  /** The purchase, or null when the person closed Google's sheet. */
  async buyPremium(offerToken: string, userId: string): Promise<string | null> {
    return (await nativeModule?.buyPremium?.(offerToken, userId)) ?? null;
  },
  async getOwnedPremium(): Promise<string[]> {
    return (await nativeModule?.getOwnedPremium?.()) ?? [];
  },
  isDebugBuild(): boolean {
    return nativeModule ? nativeModule.isDebugBuild() : false;
  },
  isNotificationAccessEnabled(): boolean {
    return nativeModule ? nativeModule.isNotificationAccessEnabled() : false;
  },
  openNotificationAccessSettings(): boolean {
    return nativeModule ? nativeModule.openNotificationAccessSettings() : false;
  },
  openAppDetailsSettings(): boolean {
    return nativeModule?.openAppDetailsSettings ? nativeModule.openAppDetailsSettings() : false;
  },
  isIgnoringBatteryOptimizations(): boolean {
    return nativeModule?.isIgnoringBatteryOptimizations
      ? nativeModule.isIgnoringBatteryOptimizations()
      : true;
  },
  requestIgnoreBatteryOptimizations(): boolean {
    return nativeModule?.requestIgnoreBatteryOptimizations
      ? nativeModule.requestIgnoreBatteryOptimizations()
      : false;
  },
  canDrawOverlays(): boolean {
    return nativeModule?.canDrawOverlays ? nativeModule.canDrawOverlays() : false;
  },
  openOverlaySettings(): boolean {
    return nativeModule?.openOverlaySettings ? nativeModule.openOverlaySettings() : false;
  },
  setRoutingTargets(
    targets: ReadonlyArray<{ id: string; name: string; kind: 'group' | 'friend'; participantIds: string[] }>
  ): boolean {
    return nativeModule?.setRoutingTargets
      ? nativeModule.setRoutingTargets(JSON.stringify(targets))
      : false;
  },
  getPendingRouteCommands() {
    return nativeModule?.getPendingRouteCommands ? nativeModule.getPendingRouteCommands() : [];
  },
  ackRouteCommand(commandId: string): boolean {
    return nativeModule?.ackRouteCommand ? nativeModule.ackRouteCommand(commandId) : false;
  },
  isTestPackageAllowed(): boolean {
    return nativeModule ? nativeModule.isTestPackageAllowed() : false;
  },
  setTestPackageAllowed(enabled: boolean): boolean {
    return nativeModule ? nativeModule.setTestPackageAllowed(enabled) : false;
  },
  getAllowlist(): string[] | null {
    return nativeModule?.getAllowlist ? nativeModule.getAllowlist() : null;
  },
  setAllowlist(packages: readonly string[]): string[] {
    return nativeModule?.setAllowlist ? nativeModule.setAllowlist([...packages]) : [...packages];
  },
  getFallbackCurrency(): string | null {
    return nativeModule?.getFallbackCurrency ? nativeModule.getFallbackCurrency() : null;
  },
  setFallbackCurrency(currency: string): string {
    return nativeModule?.setFallbackCurrency ? nativeModule.setFallbackCurrency(currency) : currency;
  },
  /** A notification on this phone. False when notifications are not allowed. */
  postSettlementNotice(id: string, title: string, body: string): boolean {
    return nativeModule?.postSettlementNotice ? nativeModule.postSettlementNotice(id, title, body) : false;
  },
  /** Paints a laid-out report into an existing file in the app's cache. Android only so far. */
  async renderReportPdf(docJson: string, fileUri: string): Promise<void> {
    if (!nativeModule?.renderReportPdf) throw new Error('PDF reports need the Android app');
    await nativeModule.renderReportPdf(docJson, fileUri);
  },
  getPendingInbox(): CaptureRecord[] {
    return nativeModule ? nativeModule.getPendingInbox() : [];
  },
  getDebugLogs(): NotificationDebugLogEntry[] {
    return nativeModule?.getDebugLogs ? nativeModule.getDebugLogs() : [];
  },
  clearDebugLogs(): boolean {
    return nativeModule?.clearDebugLogs ? nativeModule.clearDebugLogs() : false;
  },
  applyDecision(captureId: string, decision: UserDecision): boolean {
    return nativeModule ? nativeModule.applyDecision(captureId, decision) : false;
  },
  /** Permanently removes ignored captures from the device. Returns how many rows were removed. */
  deleteIgnoredCaptures(ids: string[]): number {
    return nativeModule?.deleteIgnoredCaptures ? nativeModule.deleteIgnoredCaptures(ids) : 0;
  },
  clearInbox(): boolean {
    return nativeModule ? nativeModule.clearInbox() : false;
  },
  generateRandomHexKey(): string | null {
    return nativeModule ? nativeModule.generateRandomHexKey() : null;
  },
  getParserConfigVersion(): number {
    return nativeModule ? nativeModule.getParserConfigVersion() : 0;
  },
  applySignedParserConfig(
    envelopeJson: string
  ): { valid: boolean; version?: number; templateCount?: number; reason?: string } {
    if (!nativeModule) {
      return { valid: false, reason: 'native_module_unavailable' };
    }
    return nativeModule.applySignedParserConfig(envelopeJson);
  },
  setShortcutsConfigured(configured: boolean): boolean {
    if (!nativeModule?.setShortcutsConfigured) return false;
    return nativeModule.setShortcutsConfigured(configured);
  },
  ingestStructuredPayment(
    amountMinor: number,
    currency: string,
    merchant: string,
    cardLast4: string | null,
    source: string
  ) {
    if (!nativeModule?.ingestStructuredPayment) return null;
    return nativeModule.ingestStructuredPayment(amountMinor, currency, merchant, cardLast4, source);
  },
  async scanTotalOnlyReceipt(imageUri: string) {
    if (!nativeModule?.scanTotalOnlyReceipt) {
      return { ok: false, reason: 'vision_native_unavailable' };
    }
    return nativeModule.scanTotalOnlyReceipt(imageUri);
  },
  isDigestModeEnabled(): boolean {
    return nativeModule?.isDigestModeEnabled ? nativeModule.isDigestModeEnabled() : false;
  },
  setDailyAlertLimit(limit: number): void {
    nativeModule?.setDailyAlertLimit?.(limit);
  },
  setDigestModeEnabled(enabled: boolean): boolean {
    return nativeModule?.setDigestModeEnabled ? nativeModule.setDigestModeEnabled(enabled) : false;
  },
  scanReceiptTextTotalOnly(rawText: string) {
    if (!nativeModule?.scanReceiptTextTotalOnly) {
      return { ok: false, reason: 'native_receipt_unavailable' };
    }
    return nativeModule.scanReceiptTextTotalOnly(rawText);
  },
  async scanReceiptImageUri(imageUri: string) {
    if (nativeModule?.scanReceiptImageUri) {
      return nativeModule.scanReceiptImageUri(imageUri);
    }
    if (nativeModule?.scanTotalOnlyReceipt) {
      return nativeModule.scanTotalOnlyReceipt(imageUri);
    }
    return { ok: false, reason: 'ocr_native_unavailable' };
  },
  subscribeCaptureEvents(listener: (captureId?: string) => void): () => void {
    if (!nativeModule?.addListener) return () => {};
    const sub = nativeModule.addListener('onCaptureEvent', (payload) => {
      listener(payload?.captureId);
    });
    return () => sub.remove();
  },
};
