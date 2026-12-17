import { I18nManager } from 'react-native';
import { isRtlLocale, type AppLocale } from './index';

/** Sets right-to-left layout for Arabic, left-to-right otherwise. True when Android needs a restart to show it. */
export function applyLayoutDirection(locale: AppLocale): boolean {
  const rtl = isRtlLocale(locale);
  I18nManager.allowRTL(rtl);
  if (I18nManager.isRTL === rtl) return false;
  I18nManager.forceRTL(rtl);
  return true;
}
