import React, { useRef, useState, type ComponentRef } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { BellRing, CheckCircle2, Lock, ShieldCheck, Users } from 'lucide-react-native';
import { Button, Chip, tokens, useTheme } from '@divitap/ui';
import { nextLocale, t, type AppLocale } from '../i18n';

export interface OnboardingGuideScreenProps {
  locale: AppLocale;
  onChangeLocale?: (next: AppLocale) => void;
  onSkip: () => void;
  onFinish: () => void;
}

interface SlideSpec {
  readonly id: string;
  readonly titleKey:
    | 'onboardingSlide1Title'
    | 'onboardingSlide2Title'
    | 'onboardingSlide3Title'
    | 'onboardingSlide4Title';
  readonly bodyKey:
    | 'onboardingSlide1Body'
    | 'onboardingSlide2Body'
    | 'onboardingSlide3Body'
    | 'onboardingSlide4Body';
}

const SLIDES: ReadonlyArray<SlideSpec> = [
  { id: 'auto-capture', titleKey: 'onboardingSlide1Title', bodyKey: 'onboardingSlide1Body' },
  { id: 'one-tap-split', titleKey: 'onboardingSlide2Title', bodyKey: 'onboardingSlide2Body' },
  { id: 'stay-in-loop', titleKey: 'onboardingSlide3Title', bodyKey: 'onboardingSlide3Body' },
  { id: 'private-design', titleKey: 'onboardingSlide4Title', bodyKey: 'onboardingSlide4Body' },
];

export function OnboardingGuideScreen({
  locale,
  onChangeLocale,
  onSkip,
  onFinish,
}: OnboardingGuideScreenProps) {
  const { colors, reduceMotion } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const [pageWidth, setPageWidth] = useState(windowWidth);
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);

  const goToSlide = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, nextIdx));
    setActiveIndex(clamped);
    scrollRef.current?.scrollTo({
      x: clamped * pageWidth,
      animated: !reduceMotion,
    });
  };

  const handleMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const idx = Math.round(x / Math.max(1, pageWidth));
    if (idx >= 0 && idx < SLIDES.length) {
      setActiveIndex(idx);
    }
  };

  const renderIllustration = (idx: number) => {
    switch (idx) {
      case 0:
        return (
          <View style={[styles.stage, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
            <View style={[styles.cornerDot, { backgroundColor: colors.accentFill }]} />
            <View style={[styles.cardMock, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.badgeCircle, { backgroundColor: colors.warningSoft }]}>
                <BellRing color={colors.warning} size={24} />
              </View>
              <View style={styles.mockLines}>
                <View style={[styles.mockBarWide, { backgroundColor: colors.text }]} />
                <View style={[styles.mockBarShort, { backgroundColor: colors.primaryFill }]} />
              </View>
            </View>
          </View>
        );
      case 1:
        return (
          <View style={[styles.stage, { backgroundColor: colors.secondarySoft, borderColor: colors.secondary }]}>
            <View style={[styles.cornerDot, { backgroundColor: colors.primaryFill }]} />
            <View style={[styles.cardMock, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.badgeCircle, { backgroundColor: colors.primarySoft }]}>
                <Users color={colors.primary} size={24} />
              </View>
              <View style={styles.pillRow}>
                <View style={[styles.miniPill, { backgroundColor: colors.primaryFill }]} />
                <View style={[styles.miniPill, { backgroundColor: colors.secondaryFill }]} />
              </View>
            </View>
          </View>
        );
      case 2:
        return (
          <View style={[styles.stage, { backgroundColor: colors.positiveSoft, borderColor: colors.positive }]}>
            <View style={[styles.cornerDot, { backgroundColor: colors.secondaryFill }]} />
            <View style={[styles.cardMock, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.badgeCircle, { backgroundColor: colors.positiveSoft }]}>
                <CheckCircle2 color={colors.positive} size={26} />
              </View>
              <View style={styles.mockLines}>
                <View style={[styles.mockBarWide, { backgroundColor: colors.positiveFill }]} />
                <View style={[styles.mockBarShort, { backgroundColor: colors.border }]} />
              </View>
            </View>
          </View>
        );
      case 3:
      default:
        return (
          <View style={[styles.stage, { backgroundColor: colors.surfaceMuted, borderColor: colors.primary }]}>
            <View style={[styles.cornerDot, { backgroundColor: colors.primaryFill }]} />
            <View style={[styles.cardMock, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.badgeCircle, { backgroundColor: colors.secondarySoft }]}>
                <ShieldCheck color={colors.secondary} size={26} />
              </View>
              <View style={[styles.lockTag, { backgroundColor: colors.primarySoft }]}>
                <Lock color={colors.primary} size={16} />
              </View>
            </View>
          </View>
        );
    }
  };

  const isLast = activeIndex === SLIDES.length - 1;

  return (
    <View
      testID="onboarding-guide-screen"
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && w !== pageWidth) setPageWidth(w);
      }}
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <View style={[styles.logoTile, { backgroundColor: colors.primaryFill }]}>
            <Text style={[styles.logoLetter, { color: colors.onPrimary }]}>D</Text>
          </View>
          <Text style={[styles.brandName, { color: colors.text }]}>{t(locale, 'appName')}</Text>
        </View>
        <View style={styles.topActions}>
          {onChangeLocale ? (
            <Chip
              label={locale.toUpperCase()}
              tone="secondary"
              selected
              testID="onboarding-locale-chip"
              onPress={() => onChangeLocale(nextLocale(locale))}
            />
          ) : null}
          <Button
            label={t(locale, 'onboardingSkipBtn')}
            variant="text"
            testID="onboarding-skip-btn"
            onPress={onSkip}
          />
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleMomentumEnd}
        style={styles.pager}
      >
        {SLIDES.map((slide, idx) => (
          <View
            key={slide.id}
            testID={`onboarding-slide-${idx}`}
            style={[styles.slidePage, { width: pageWidth }]}
          >
            <ScrollView
              contentContainerStyle={styles.slideScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {renderIllustration(idx)}
              <Text style={[styles.title, { color: colors.text }]}>{t(locale, slide.titleKey)}</Text>
              <Text style={[styles.body, { color: colors.textMuted }]}>{t(locale, slide.bodyKey)}</Text>
            </ScrollView>
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.dotsRow} testID="onboarding-dots">
          {SLIDES.map((slide, idx) => {
            const active = idx === activeIndex;
            return (
              <Pressable
                key={slide.id}
                accessibilityRole="button"
                accessibilityLabel={`${idx + 1} / ${SLIDES.length}`}
                onPress={() => goToSlide(idx)}
                style={styles.dotHit}
              >
                <View
                  style={[
                    styles.dot,
                    {
                      width: active ? tokens.spacing.lg : tokens.spacing.sm,
                      backgroundColor: active ? colors.primaryFill : colors.border,
                    },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>

        <Button
          label={isLast ? t(locale, 'onboardingGetStartedBtn') : t(locale, 'onboardingNextBtn')}
          variant="primary"
          testID={isLast ? 'onboarding-start-btn' : 'onboarding-next-btn'}
          onPress={() => {
            if (isLast) {
              onFinish();
            } else {
              goToSlide(activeIndex + 1);
            }
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.sm,
    gap: tokens.spacing.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  logoTile: {
    width: 36,
    height: 36,
    borderRadius: tokens.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  brandName: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  pager: {
    flex: 1,
  },
  slidePage: {
    flex: 1,
    paddingHorizontal: tokens.spacing.lg,
  },
  slideScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  stage: {
    width: 220,
    height: 180,
    borderRadius: tokens.radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: tokens.spacing.md,
    position: 'relative',
  },
  cornerDot: {
    position: 'absolute',
    top: tokens.spacing.md,
    right: tokens.spacing.md,
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  cardMock: {
    width: 164,
    padding: tokens.spacing.md,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  badgeCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mockLines: {
    flex: 1,
    gap: tokens.spacing.sm,
  },
  mockBarWide: {
    height: 10,
    borderRadius: tokens.radius.sm,
    width: '100%',
  },
  mockBarShort: {
    height: 10,
    borderRadius: tokens.radius.sm,
    width: '65%',
  },
  pillRow: {
    flex: 1,
    gap: tokens.spacing.xs,
  },
  miniPill: {
    height: 12,
    borderRadius: tokens.radius.pill,
    width: '100%',
  },
  lockTag: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    textAlign: 'center',
  },
  body: {
    fontSize: tokens.typography.sizes.body,
    textAlign: 'center',
    lineHeight: 24,
  },
  footer: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  dotHit: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.xs,
  },
  dot: {
    height: 8,
    borderRadius: tokens.radius.pill,
  },
});
