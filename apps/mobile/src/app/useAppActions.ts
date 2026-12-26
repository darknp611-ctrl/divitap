import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { routeCapture, type CaptureRecord, type LedgerEntry, type RecurringRule } from '@divitap/core';
import { useTheme } from '@divitap/ui';
import { t, type AppLocale } from '../i18n';
import { applyLayoutDirection } from '../i18n/direction';
import { type UndoOffer } from '../components/UndoBar';
import { createUuidV4 } from '../utils/formatting';
import { type Flight, type FlightRect } from '../components/CaptureFlight';
import {
  addBoxPersonal,
  appendLocalLedgerEntries,
  appendLocalLedgerEntry,
  createLocalFriend,
  routeLocalCapture,
  unrouteLocalCapture,
  createLocalRecurringRule,
  deleteAndAnonymizeLocalData,
  learnLocalMerchantRule,
  setLocalLocale,
  updateLocalSupplementalCaptureDecision,
  deleteLocalSupplementalIgnored,
} from '../data/localDb';
import { deleteAndAnonymizeRemoteAccount } from '../data/supabaseClient';
import { removeMyPictures } from '../data/account';
import { clearPictures } from '../data/pictures';
import { reportError } from '../observability';
import { divitapCapture } from '../native/divitapCapture';
import { useEntitlements } from '../entitlements/useEntitlements';
import { isBlocked, type GateKey } from '../entitlements/usage';
import type { Route } from '../types/navigation';
import type { AppData } from './useAppData';
import type { Navigation } from './useNavigationStack';

/** What the screens can do: save, file, undo, change settings. Each one saves first, then refreshes what is shown. */
export function useAppActions({ setRouteStack }: Navigation, { data, dataRef, refreshAll }: AppData) {
  const { reduceMotion } = useTheme();
  const [flight, setFlight] = useState<Flight | null>(null);
  const [undoOffer, setUndoOffer] = useState<UndoOffer | null>(null);
  const offerUndo = (offer: Omit<UndoOffer, 'id'>) => setUndoOffer((prev) => ({ ...offer, id: (prev?.id ?? 0) + 1 }));
  const closeUndo = useCallback((id: number) => setUndoOffer((prev) => (prev?.id === id ? null : prev)), []);
  /** The Item Box card being split, and where it was; it flies to Groups only once the split is saved. */
  const splitCard = useRef<{ captureId: string; from: FlightRect | null } | null>(null);
  const entitlements = useEntitlements(data, data.isDebugBuild);

  /** True (and opens the paywall) when the Free plan blocks this NEW action. Existing data is untouched. */
  const lockedOut = (key: GateKey): boolean => {
    if (!isBlocked(entitlements.tier, entitlements.usage, key)) return false;
    setRouteStack((prev) => [...prev, { name: 'paywall', reason: key }]);
    return true;
  };

  const navigate = (route: Route) => {
    // A new expense counts against the Free limit, from the Item box too; editing one does not.
    if (route.name === 'addExpense' && !route.editTarget && lockedOut('manualEntries')) return;
    if (route.name === 'receiptScan' && lockedOut('receiptScan')) return;
    setRouteStack((prev) => [...prev, route]);
  };

  const handleToggleTestPkg = (enabled: boolean) => {
    divitapCapture.setTestPackageAllowed(enabled);
    void refreshAll();
  };

  const applyCaptureDecisionEverywhere = async (
    captureId: string,
    decision: 'PERSONAL' | 'SHARED' | 'IGNORED' | 'UNREVIEWED'
  ) => {
    const updatedNative = divitapCapture.applyDecision(captureId, decision);
    if (!updatedNative) {
      await updateLocalSupplementalCaptureDecision(captureId, decision);
    }
  };

  /** Tells the person when a save failed, then rethrows so the screen stays open with what they typed. */
  const guard =
    <A extends unknown[], R>(context: string, action: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      try {
        return await action(...args);
      } catch (err) {
        reportError(err, context);
        const locale = dataRef.current.locale;
        Alert.alert(t(locale, 'saveFailedTitle'), t(locale, 'saveFailedBody'));
        throw err;
      }
    };

  /** For steps after the money record is saved: failing here must not look like the save failed. */
  const afterSave = async (context: string, action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (err) {
      reportError(err, context);
    }
  };

  /** Takes back what a capture became, then puts it in the Item box again. */
  const undoCapture = guard('undo-capture', async (captureId: string, takeBack: () => Promise<void>) => {
    await takeBack();
    await applyCaptureDecisionEverywhere(captureId, 'UNREVIEWED');
    await refreshAll();
  });

  const handleCapturePersonal = guard('capture-personal', async (capture: CaptureRecord) => {
    // With one profile there is nothing to choose. With several it waits under All Profiles.
    const only = data.personalSpaces.length === 1 ? data.personalSpaces[0] : null;
    if (only) await routeLocalCapture(capture.id, only.id, routeCapture({ ...capture, profileId: null, kind: undefined }, only.id));
    await addBoxPersonal(capture.id);
    // Only now: a capture marked done without its record would be lost.
    await applyCaptureDecisionEverywhere(capture.id, 'PERSONAL');
    await afterSave('learn-merchant', () =>
      learnLocalMerchantRule({ merchant: capture.merchant, category: 'Captured', defaultDecision: 'PERSONAL' })
    );
    await refreshAll();
    offerUndo({
      message: 'undoPersonal',
      undo: () =>
        void undoCapture(capture.id, () => unrouteLocalCapture(capture.id)).catch(() => undefined),
    });
  });

  const handleCapturePerson = (capture: CaptureRecord) => {
    navigate({
      name: 'addExpense',
      captureId: capture.id,
      prefillAmountMinor: capture.amountMinor,
      prefillCurrency: capture.currency,
      prefillDescription: capture.merchant === 'Needs details' ? '' : capture.merchant,
      initialShareScope: 'friend',
    });
  };

  const handleCaptureShare = (capture: CaptureRecord) => {
    if (splitCard.current?.captureId === capture.id) splitCard.current.from = null;
    navigate({
      name: 'addExpense',
      captureId: capture.id,
      prefillAmountMinor: capture.amountMinor,
      prefillCurrency: capture.currency,
      prefillDescription: capture.merchant === 'Needs details' ? '' : capture.merchant,
      initialShareScope: 'group',
    });
  };

  // Trash "Delete" and "Clear all": removes ignored captures from the device for good (never rows in any other state).
  const handleCaptureDelete = (captureIds: string[]) => {
    void (async () => {
      divitapCapture.deleteIgnoredCaptures(captureIds);
      await deleteLocalSupplementalIgnored(captureIds);
      await refreshAll();
    })();
  };

  /** One payment from the Trash: it is only gone for good when the time to undo is over. */
  const handleCaptureDeleteOne = (captureId: string, onUndo: () => void) =>
    offerUndo({ message: 'undoDeleted', undo: onUndo, commit: () => handleCaptureDelete([captureId]) });

  const handleCaptureRestore = (captureId: string) => {
    void (async () => {
      await applyCaptureDecisionEverywhere(captureId, 'UNREVIEWED');
      await refreshAll();
    })();
  };

  const handleCaptureIgnore = async (captureId: string) => {
    await applyCaptureDecisionEverywhere(captureId, 'IGNORED');
    await refreshAll();
    offerUndo({ message: 'undoTrash', undo: () => handleCaptureRestore(captureId) });
  };

  const flyCapture = (capture: CaptureRecord, from: FlightRect | null, target: Flight['target']) =>
    new Promise<void>((resolve) => {
      if (reduceMotion) {
        resolve();
        return;
      }
      setFlight({
        capture,
        from,
        target,
        onDone: () => {
          setFlight(null);
          resolve();
        },
      });
    });

  const handleSaveExpense = guard('save-expense', async (entry: LedgerEntry, confirmedCaptureId?: string) => {
    await appendLocalLedgerEntry(entry);
    const card = splitCard.current?.captureId === confirmedCaptureId ? splitCard.current : null;
    const capture = card && dataRef.current.captures.find((c) => c.id === card.captureId);
    splitCard.current = null;
    await afterSave('after-save-expense', async () => {
      if (confirmedCaptureId) await applyCaptureDecisionEverywhere(confirmedCaptureId, 'SHARED');
      if (entry.description.trim()) {
        await learnLocalMerchantRule({
          merchant: entry.description,
          defaultDecision: 'SHARED',
          targetGroupId: entry.groupId ?? null,
        });
      }
    });
    // From Home the card lifts off where it was; from the split screen it flies once that screen closes.
    if (capture && card?.from) void flyCapture(capture, card.from, 'groups');
    await refreshAll();
    if (capture && !card?.from) void flyCapture(capture, null, 'groups');
    if (confirmedCaptureId) {
      offerUndo({
        message: 'undoShared',
        // The money record only grows: a DELETE entry cancels the expense.
        undo: () =>
          void undoCapture(confirmedCaptureId, () =>
            appendLocalLedgerEntry({
              ...entry,
              id: createUuidV4(),
              idempotencyKey: createUuidV4(),
              kind: 'DELETE',
              targetEntryId: entry.id,
              amountMinor: 0,
              payers: [],
              splits: [],
              version: entry.version + 1,
              createdAtMs: Date.now(),
            })
          ).catch(() => undefined),
      });
    }
  });

  const handleCreateRecurringRule = guard('save-recurring', async (rule: Omit<RecurringRule, 'id'>) => {
    await createLocalRecurringRule(rule);
    // Undo would cancel the expense but leave its repeats.
    setUndoOffer(null);
    await refreshAll();
  });

  const handleAppendLedger = guard('append-ledger', async (entry: LedgerEntry) => {
    await appendLocalLedgerEntry(entry);
    await refreshAll();
  });

  const handleSettle = guard('settle', async (entries: LedgerEntry[]) => {
    await appendLocalLedgerEntries(entries);
    await refreshAll();
  });

  const handleQuickAddFriend = guard('add-friend', async (displayName: string): Promise<string> => {
    const created = await createLocalFriend({
      ownerUserId: data.currentUserId,
      displayName,
    });
    await refreshAll();
    return created.id;
  });

  // I18nManager.isRTL only changes after a restart, so this and changeLocale agree on whether one is needed.
  useEffect(() => {
    applyLayoutDirection(data.locale);
  }, [data.locale]);

  const changeLocale = async (next: AppLocale) => {
    await setLocalLocale(next);
    await refreshAll();
    if (applyLayoutDirection(next)) {
      Alert.alert(t(next, 'languageRestartTitle'), t(next, 'languageRestartBody'));
    }
  };

  const handleDeleteAccount = async () => {
    if (data.authEmail) {
      await removeMyPictures();
      await deleteAndAnonymizeRemoteAccount(data.currentUserId);
    }
    await deleteAndAnonymizeLocalData();
    clearPictures();
    divitapCapture.clearInbox();
    await refreshAll();
  };

  return {
    entitlements,
    lockedOut,
    navigate,
    flight,
    undoOffer,
    closeUndo,
    splitCard,
    guard,
    afterSave,
    flyCapture,
    changeLocale,
    handleAppendLedger,
    handleCaptureDelete,
    handleCaptureDeleteOne,
    handleCaptureIgnore,
    handleCapturePerson,
    handleCapturePersonal,
    handleCaptureRestore,
    handleCaptureShare,
    handleCreateRecurringRule,
    handleDeleteAccount,
    handleQuickAddFriend,
    handleSaveExpense,
    handleSettle,
    handleToggleTestPkg,
  };
}

export type AppActions = ReturnType<typeof useAppActions>;
