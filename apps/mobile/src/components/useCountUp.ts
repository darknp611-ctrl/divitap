import { useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { useTheme } from '@divitap/ui';

/** Eases a number from its previous value to the new one (instant under reduced motion). */
export function useCountUp(target: number, durationMs = 700): number {
  const { reduceMotion } = useTheme();
  const [shown, setShown] = useState(reduceMotion ? target : 0);
  const anim = useRef(new Animated.Value(reduceMotion ? target : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      setShown(target);
      return;
    }
    const id = anim.addListener(({ value }) => setShown(Math.round(value)));
    Animated.timing(anim, { toValue: target, duration: durationMs, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [anim, durationMs, reduceMotion, target]);

  return shown;
}
