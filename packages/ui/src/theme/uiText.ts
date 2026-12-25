import { createContext, useContext } from 'react';

/** The few words the shared components say by themselves. The app fills in its own language. */
export const englishUiText = {
  owedToYou: 'owed to you',
  youOwe: 'you owe',
  owesYou: 'owes you',
  settled: 'settled',
  closeSheet: 'Close sheet',
  close: 'Close',
  loading: 'Loading',
  add: 'Add',
};
export type UiText = typeof englishUiText;

export const UiTextContext = createContext<UiText>(englishUiText);
export const useUiText = () => useContext(UiTextContext);
