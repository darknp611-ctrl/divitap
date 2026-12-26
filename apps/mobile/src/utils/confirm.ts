import { Alert } from 'react-native';
import { t, type AppLocale } from '../i18n';

/** Asks before something that cannot be taken back with one tap. */
export function confirmDestructive(locale: AppLocale, title: string, body: string, action: string, onConfirm: () => void): void {
  Alert.alert(title, body, [
    { text: t(locale, 'authCancel'), style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}
