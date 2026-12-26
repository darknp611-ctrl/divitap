import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { tokens } from '../theme/tokens';

type Tone = keyof typeof tokens.categories;
interface Drawing {
  readonly tone: Tone;
  readonly draw: (ink: string, light: string) => React.ReactNode;
}

/** Original drawings on a 64 x 64 field. The order is stored in profiles (`preset:<n>`): only add at the end. */
const DRAWINGS: readonly Drawing[] = [
  { tone: 'food', draw: (i, l) => (<><Circle cx={32} cy={27} r={11} fill={l} /><Path d="M0 46 Q16 32 32 44 T64 42 V64 H0 Z" fill={i} /></>) },
  { tone: 'transport', draw: (i, l) => (<><Path d="M4 52 L24 22 L36 40 L44 30 L60 52 Z" fill={i} /><Path d="M24 22 L30 31 L24 34 L18 31 Z" fill={l} /></>) },
  { tone: 'entertainment', draw: (i, l) => (<><Path d="M40 14 A19 19 0 1 0 50 42 A15 15 0 1 1 40 14 Z" fill={l} /><Circle cx={46} cy={22} r={2.5} fill={i} /><Circle cx={52} cy={31} r={2} fill={i} /></>) },
  { tone: 'home', draw: (i, l) => (<><Path d="M0 36 Q8 26 16 36 T32 36 T48 36 T64 36 V64 H0 Z" fill={i} /><Path d="M0 48 Q8 40 16 48 T32 48 T48 48 T64 48" stroke={l} strokeWidth={3} fill="none" /></>) },
  { tone: 'utilities', draw: (i, l) => (<><Path d="M32 10 C52 22 50 44 32 54 C14 44 12 22 32 10 Z" fill={i} /><Path d="M32 18 V50 M32 32 L42 25 M32 40 L22 33" stroke={l} strokeWidth={3} strokeLinecap="round" /></>) },
  { tone: 'life', draw: (i, l) => (<>{[0, 72, 144, 216, 288].map((r) => <Circle key={r} cx={32 + 13 * Math.sin((r * Math.PI) / 180)} cy={32 - 13 * Math.cos((r * Math.PI) / 180)} r={9} fill={l} />)}<Circle cx={32} cy={32} r={7} fill={i} /></>) },
  { tone: 'food', draw: (i, l) => (<><Path d="M14 22 L22 12 L30 20 H34 L42 12 L50 22 V38 A18 16 0 0 1 14 38 Z" fill={i} /><Circle cx={25} cy={33} r={3} fill={l} /><Circle cx={39} cy={33} r={3} fill={l} /><Path d="M28 42 Q32 46 36 42" stroke={l} strokeWidth={2.5} fill="none" strokeLinecap="round" /></>) },
  { tone: 'transport', draw: (i, l) => (<><Path d="M32 10 C46 18 46 36 40 46 H24 C18 36 18 18 32 10 Z" fill={l} /><Circle cx={32} cy={27} r={5} fill={i} /><Path d="M24 46 L17 54 V40 Z M40 46 L47 54 V40 Z" fill={i} /></>) },
  { tone: 'entertainment', draw: (i, l) => (<><Circle cx={32} cy={32} r={19} fill={i} /><Circle cx={32} cy={32} r={12} stroke={l} strokeWidth={2} fill="none" /><Circle cx={32} cy={32} r={5} fill={l} /></>) },
  { tone: 'home', draw: (i, l) => (<><Path d="M16 26 H44 V38 A14 13 0 0 1 16 38 Z" fill={i} /><Path d="M44 29 H48 A6 6 0 0 1 48 41 H43" stroke={i} strokeWidth={4} fill="none" /><Path d="M25 21 Q22 17 25 13 M35 21 Q32 17 35 13" stroke={l} strokeWidth={3} fill="none" strokeLinecap="round" /></>) },
  { tone: 'utilities', draw: (i, l) => (<><Rect x={27} y={12} width={10} height={40} rx={5} fill={i} /><Path d="M27 38 H22 A6 6 0 0 1 16 32 V26 M37 34 H42 A6 6 0 0 0 48 28 V22" stroke={i} strokeWidth={7} fill="none" strokeLinecap="round" /><Circle cx={32} cy={13} r={4} fill={l} /></>) },
  { tone: 'life', draw: (i, l) => (<><Path d="M32 52 C8 36 12 16 24 16 C29 16 32 21 32 21 C32 21 35 16 40 16 C52 16 56 36 32 52 Z" fill={i} /><Path d="M22 24 Q18 27 20 33" stroke={l} strokeWidth={3} fill="none" strokeLinecap="round" /></>) },
];

export const PRESET_AVATARS = DRAWINGS.length;

/** One of the app's own profile pictures; draws nothing for an unknown number. */
export function PresetAvatar({ index, size }: { index: number; size: number }) {
  const drawing = DRAWINGS[index];
  if (!drawing) return null;
  const tone = tokens.categories[drawing.tone];
  return (
    // The View cuts the circle: Android may ignore a radius on the Svg itself.
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
      <Svg width={size} height={size} viewBox="0 0 64 64" accessible={false}>
        <Rect width={64} height={64} fill={tone.fill} />
        {drawing.draw(tone.container, tone.onContainer)}
      </Svg>
    </View>
  );
}
