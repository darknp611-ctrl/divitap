/** Step lists for the in-app iOS Shortcuts setup guide. Pure: the screen only renders this. */
export interface GuideSection {
  readonly id: 'messages' | 'wallet' | 'notifications' | 'manual' | 'action-button';
  readonly title: string;
  readonly steps: readonly string[];
}

export interface ShortcutGuide {
  /** false below iOS 17: only the fallback applies. */
  readonly supported: boolean;
  readonly sections: readonly GuideSection[];
  readonly fallback?: string;
}

export interface GuideInput {
  readonly iosMajor: number;
  /** iPhone 15 Pro and newer Pro or standard 16/17 models; iPhone 14 and older have none. The user states it. */
  readonly hasActionButton: boolean;
}

const MESSAGES: GuideSection = {
  id: 'messages',
  title: 'Message automation (bank texts)',
  steps: [
    'Open the Shortcuts app, then Automation, then New Automation, then Message.',
    'Under Message Contains, enter a word your bank always sends, like "purchase".',
    'Choose Run Immediately, then add the action "Record Payment in DiviTap".',
    'Fill Amount, Currency and Merchant. Use Ask Each Time for anything the message does not give you.',
    'Save. Only the fields you pass reach DiviTap; the message text itself is never sent.',
  ],
};

const WALLET: GuideSection = {
  id: 'wallet',
  title: 'Wallet automation (tap to pay)',
  steps: [
    'In Shortcuts, tap Automation, New Automation, then Transaction.',
    'Pick the cards to watch and choose Run Immediately.',
    'Add the action "Record Payment in DiviTap" and fill Amount, Currency and Merchant from the transaction.',
    'Save. Each tap-to-pay arrives in your Item box to confirm.',
  ],
};

const NOTIFICATIONS: GuideSection = {
  id: 'notifications',
  title: 'Notification automation (bank app alerts)',
  steps: [
    'In Shortcuts, tap Automation, New Automation, then Notification.',
    'Choose your bank app, set Run Immediately, and add "Record Payment in DiviTap".',
    'Save. Alerts from that app now reach your Item box.',
  ],
};

const MANUAL: GuideSection = {
  id: 'manual',
  title: 'Manual shortcut',
  steps: [
    'In Shortcuts, tap +, then add the action "Record Payment in DiviTap" with Ask Each Time for Amount and Merchant.',
    'Name it "Log payment" and add it to your Home Screen.',
    'Tap it after you pay; confirm the amount in DiviTap.',
  ],
};

const ACTION_BUTTON: GuideSection = {
  id: 'action-button',
  title: 'Action Button',
  steps: [
    'Open Settings, then Action Button, and swipe to Shortcut.',
    'Choose the "Log payment" shortcut. One press now starts a capture.',
  ],
};

export function buildShortcutGuide(input: GuideInput): ShortcutGuide {
  if (!Number.isFinite(input.iosMajor) || input.iosMajor < 17) {
    return {
      supported: false,
      sections: [],
      fallback: 'Shortcuts capture needs iOS 17 or newer. Add expenses by hand, or import a CSV from your bank in Settings.',
    };
  }
  const sections: GuideSection[] = [MESSAGES, WALLET];
  if (input.iosMajor >= 27) sections.push(NOTIFICATIONS);
  sections.push(MANUAL);
  if (input.hasActionButton) sections.push(ACTION_BUTTON);
  return { supported: true, sections };
}
