export type GlassMode = 'blur' | 'solid';

/** Android 12: the first version whose blur runs on the GPU. Below it, blur costs frames. */
const MIN_ANDROID_BLUR_API = 31;

export function glassMode(env: {
  platform: string;
  /** Android API level; ignored elsewhere. */
  apiLevel: number;
  lowPower: boolean;
  reduceTransparency: boolean;
}): GlassMode {
  if (env.lowPower || env.reduceTransparency) return 'solid';
  if (env.platform === 'ios') return 'blur';
  return env.platform === 'android' && env.apiLevel >= MIN_ANDROID_BLUR_API ? 'blur' : 'solid';
}

export function shouldAnimateBackdrop(env: { reduceMotion: boolean; lowPower: boolean; appActive: boolean }): boolean {
  return env.appActive && !env.reduceMotion && !env.lowPower;
}

/** Where the two background glows are at a moment, each axis from -1 to 1. Periods differ so the pattern does not visibly repeat. */
export function backdropPose(ms: number): { ax: number; ay: number; bx: number; by: number } {
  const wave = (periodMs: number, shift: number) => Math.sin((ms / periodMs) * 2 * Math.PI + shift);
  return { ax: wave(26_000, 0), ay: wave(19_000, 1), bx: wave(31_000, 2), by: wave(23_000, 4) };
}
