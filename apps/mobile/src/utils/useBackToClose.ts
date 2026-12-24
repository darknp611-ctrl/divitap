import { useEffect } from 'react';
import { BackHandler } from 'react-native';

/** While an inline menu is open, Android's back closes it instead of leaving the screen. */
export function useBackToClose(open: boolean, close: (open: false) => void): void {
  useEffect(() => {
    if (!open) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close(false);
      return true;
    });
    return () => back.remove();
  }, [open, close]);
}
