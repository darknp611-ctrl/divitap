import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { searchCurrencies } from '@divitap/core';
import { Home, Plus, Settings, ShieldCheck, Users, Wallet } from 'lucide-react-native';
import { tokens } from './theme/tokens';
import { useTheme } from './theme/ThemeProvider';
import { Amount } from './components/Amount';
import { Avatar } from './components/Avatar';
import { AvatarPicker } from './components/AvatarPicker';
import { BalanceChip } from './components/BalanceChip';
import { Banner } from './components/Banner';
import { BottomSheet } from './components/BottomSheet';
import { BottomTabs } from './components/BottomTabs';
import { Button } from './components/Button';
import { Card } from './components/Card';
import { Chip } from './components/Chip';
import { EmptyState } from './components/EmptyState';
import { FloatingActionButton } from './components/FloatingActionButton';
import { FlyOut } from './components/FlyOut';
import { GoogleButton } from './components/GoogleButton';
import { Input } from './components/Input';
import { GlassSurface } from './components/GlassSurface';
import { GroupIconPicker } from './components/GroupIcon';
import { ListItem } from './components/ListItem';
import { PillAction } from './components/PillAction';
import { SearchPick } from './components/SearchPick';
import { SkeletonLoader } from './components/SkeletonLoader';
import { SlideToSettle } from './components/SlideToSettle';
import { Snackbar } from './components/Snackbar';
import { Toggle } from './components/Toggle';
import { TopBar } from './components/TopBar';
import { pickOne, type FromTo } from './theme/slide';

const SAMPLE_CURRENCIES = ['CAD', 'CHF', 'INR', 'USD'].map((code) => ({ code, label: code }));
const SAMPLE_PEOPLE = ['Maya', 'Liam', 'Alex', 'Noor'].map((name) => ({ id: name, label: name }));

export interface DesignPlaygroundProps {
  onClose?: () => void;
}

export function DesignPlayground({ onClose }: DesignPlaygroundProps) {
  const { mode, setMode, scheme, colors, glass } = useTheme();
  const [toggleVal, setToggleVal] = useState(true);
  const [sampleInput, setSampleInput] = useState('42.50');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('home');
  const [snackVisible, setSnackVisible] = useState(true);
  const [avatar, setAvatar] = useState<number | null>(0);
  const [flying, setFlying] = useState(false);
  const [currency, setCurrency] = useState('CAD');
  const [pair, setPair] = useState<FromTo>({ from: 'Maya', to: null });
  const [groupIcon, setGroupIcon] = useState<number | null>(0);
  const [slides, setSlides] = useState(0);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <TopBar
        title="Design Playground"
        subtitle={`Scheme: ${scheme} | Mode: ${mode} (Debug only)`}
        onBack={onClose}
        backTestID="playground-close-btn"
        testID="design-playground-topbar"
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        testID="design-playground-screen"
      >
        <View style={styles.chipRow}>
          <Chip label="Light" selected={mode === 'light'} onPress={() => setMode('light')} />
          <Chip label="Dark" selected={mode === 'dark'} onPress={() => setMode('dark')} />
          <Chip label="System" selected={mode === 'system'} onPress={() => setMode('system')} />
        </View>

        <Card style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Color Tokens</Text>
          <View style={styles.swatchGrid}>
            {Object.entries(colors).map(([name, value]) => (
              <View key={name} style={[styles.swatchItem, { borderColor: colors.border }]}>
                <View
                  style={[
                    styles.swatchBox,
                    { backgroundColor: value, borderColor: colors.border },
                  ]}
                />
                <Text style={[styles.swatchName, { color: colors.text }]}>{name}</Text>
                <Text style={[styles.swatchHex, { color: colors.textMuted }]}>{value}</Text>
              </View>
            ))}
          </View>
        </Card>

        <Card style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Typography & Tabular Amounts</Text>
          <Text style={[styles.display, { color: colors.text }]}>Display 32</Text>
          <Text style={[styles.title, { color: colors.text }]}>Title 22</Text>
          <Text style={[styles.subtitleText, { color: colors.text }]}>Subtitle 18</Text>
          <Text style={[styles.body, { color: colors.text }]}>Body 16 tabular 123.45</Text>
          <Text style={[styles.caption, { color: colors.textMuted }]}>Caption 13</Text>
        </Card>

        <Card style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Buttons & Disabled Reason</Text>
          <View style={styles.stack}>
            <Button label="Primary" onPress={() => {}} variant="primary" />
            <Button label="Secondary" onPress={() => {}} variant="secondary" />
            <Button label="Destructive" onPress={() => {}} variant="destructive" />
            <Button label="Text Link" onPress={() => {}} variant="text" />
            <Button label="Ghost Outline" onPress={() => {}} variant="ghost" />
            <Button
              label="Disabled Action"
              disabled
              disabledReason="Complete required fields above to enable."
              onPress={() => {}}
            />
          </View>
        </Card>

        <Card style={styles.section} testID="playground-glass-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Glass, fallback and header action</Text>
          <Text style={[styles.caption, { color: colors.textMuted }]}>{`This phone uses: ${glass}`}</Text>
          {(['blur', 'solid'] as const).map((m) => (
            <GlassSurface key={m} radius={tokens.radius.pill} forceMode={m} style={styles.glassSample}>
              <Text style={[styles.body, { color: colors.text }]}>{m === 'blur' ? 'Frosted glass' : 'Solid fallback'}</Text>
            </GlassSurface>
          ))}
          <View style={styles.chipRow}>
            <PillAction label="New" icon={(c) => <Plus color={c} size={18} />} onPress={() => {}} />
            <PillAction label="Add Friend" icon={(c) => <Plus color={c} size={18} />} onPress={() => {}} />
            <Chip label="Not selected" onPress={() => {}} />
          </View>
        </Card>

        <Card style={styles.section} testID="playground-profile-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Balance colours, Google, pictures, fly-out</Text>
          <View style={[styles.balanceSample, { backgroundColor: colors.primaryFill }]}>
            <Text style={[styles.title, { color: colors.balancePositive, backgroundColor: colors.onPrimary }]}>+$128.40</Text>
            <Text style={[styles.title, { color: colors.balanceNegative }]}>-$42.10</Text>
            <Text style={[styles.title, { color: colors.onPrimary }]}>$0.00</Text>
          </View>
          <GoogleButton label="Continue with Google" onPress={() => {}} />
          <AvatarPicker
            selected={avatar}
            onPreset={setAvatar}
            onGallery={() => {}}
            onRemove={avatar === null ? undefined : () => setAvatar(null)}
            labels={{ gallery: 'Choose photo', remove: 'Remove', preset: 'Picture {n}' }}
          />
          <View style={styles.flyStage}>
            <Button label="Fly to the bin" variant="ghost" testID="playground-fly-btn" onPress={() => setFlying(true)} />
            {flying ? (
              <FlyOut from={{ x: 0, y: 0, width: 160, height: 56 }} to={{ x: 220, y: 130 }} showBin onDone={() => setFlying(false)}>
                <Card>
                  <Text style={[styles.caption, { color: colors.text }]}>Captured payment</Text>
                </Card>
              </FlyOut>
            ) : null}
          </View>
        </Card>

        <Card style={styles.section} testID="playground-settle-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Slide to settle, search bars, group icons</Text>
          <SlideToSettle label="Settle up" onSlide={() => setSlides((n) => n + 1)} testID="playground-slide">
            {(a11y) => (
              <View accessible {...a11y}>
                <Card>
                  <Text style={[styles.body, { color: colors.text }]}>{`Slide me right (${slides})`}</Text>
                </Card>
              </View>
            )}
          </SlideToSettle>
          <SlideToSettle label="Settle up" disabled onSlide={() => {}} testID="playground-slide-off">
            {(a11y) => (
              <View accessible {...a11y}>
                <Card>
                  <Text style={[styles.body, { color: colors.textMuted }]}>Settled: does not move</Text>
                </Card>
              </View>
            )}
          </SlideToSettle>
          <SearchPick
            label="Currency"
            placeholder="Search"
            emptyText="No match"
            selected={{ id: currency, label: currency }}
            search={(q) => searchCurrencies(SAMPLE_CURRENCIES, q).map((c) => ({ id: c.code, label: c.code }))}
            onPick={setCurrency}
            testID="playground-currency"
          />
          {(['from', 'to'] as const).map((side) => (
            <SearchPick
              key={side}
              label={side === 'from' ? 'Who Paid' : 'Who Received'}
              placeholder="Search"
              emptyText="No match"
              selected={SAMPLE_PEOPLE.find((p) => p.id === pair[side]) ?? null}
              search={(q) => SAMPLE_PEOPLE.filter((p) => p.label.toLowerCase().includes(q.toLowerCase()))}
              onPick={(id) => setPair((now) => pickOne(now, side, id))}
              alwaysShow
              testID={`playground-${side}`}
            />
          ))}
          <GroupIconPicker selected={groupIcon} onPick={setGroupIcon} label="Icon {n}" />
        </Card>

        <Card style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Banners & Snackbar</Text>
          <View style={styles.stack}>
            <Banner tone="info" title="Info banner" message="Uses Brilliant Azure tint." />
            <Banner tone="warning" title="Warning banner" message="Uses Amber Flame tint." />
            <Banner tone="error" title="Error banner" message="Uses Bubblegum Pink tint." />
            <Banner tone="success" title="Success banner" message="Uses Malachite tint." />
            <Snackbar
              visible={snackVisible}
              tone="neutral"
              message="Saved cleanly without blocking the screen."
              actionLabel="Hide"
              onAction={() => setSnackVisible(false)}
            />
          </View>
        </Card>

        <Card style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Inputs & Controls</Text>
          <Input
            label="Amount"
            value={sampleInput}
            onChangeText={setSampleInput}
            keyboardType="decimal-pad"
            helperText="Tabular numeric entry"
          />
          <Input
            label="With Error"
            value=""
            onChangeText={() => {}}
            placeholder="Required field"
            error="Please enter a valid email address"
          />
          <Toggle
            label="Notification capture"
            description="Private on-device detection"
            value={toggleVal}
            onValueChange={setToggleVal}
          />
          <View style={[styles.chipRow, { marginTop: tokens.spacing.md }]}>
            <Chip label="Primary" tone="primary" selected onPress={() => {}} />
            <Chip label="Selected" tone="secondary" selected onPress={() => {}} />
            <Chip label="Pending" tone="warning" selected onPress={() => {}} />
            <Chip label="Highlight" tone="accent" selected onPress={() => {}} />
          </View>
        </Card>

        <Card style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Avatars, Balances, Rows, Skeleton & FAB
          </Text>
          <View style={styles.chipRow}>
            <Avatar name="Maya Patel" />
            <Avatar name="Liam Chen" />
            <Avatar name="Alex Rivera" />
            <BalanceChip amountMinor={1850} currency="CAD" />
            <BalanceChip amountMinor={-625} currency="CAD" />
            <BalanceChip amountMinor={0} currency="CAD" />
          </View>
          <ListItem
            left={<Avatar name="Coffee Crew" />}
            title="Blue Bottle Coffee"
            subtitle="Captured 2m ago"
            right={<Amount amountMinor={1240} currency="USD" direction="owed" />}
          />
          <SkeletonLoader lines={2} />
          <View style={styles.fabRow}>
            <FloatingActionButton
              label="Add Expense"
              icon={<Plus color={colors.onPrimary} size={20} />}
              onPress={() => setSheetOpen(true)}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => setSnackVisible(true)}
              style={[styles.iconChip, { borderColor: colors.border }]}
            >
              <ShieldCheck color={colors.primary} size={20} />
            </Pressable>
          </View>
        </Card>

        <Card style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Empty State & Bottom Tabs</Text>
          <EmptyState
            title="No pending items"
            description="New wallet and bank notifications appear here automatically."
          />
          <BottomTabs
            activeId={activeTab}
            onSelect={setActiveTab}
            tabs={[
              { id: 'home', label: 'Home', icon: (c) => <Home color={c} size={20} />, badgeCount: 2 },
              { id: 'groups', label: 'Groups', icon: (c) => <Users color={c} size={20} /> },
              { id: 'personal', label: 'Personal', icon: (c) => <Wallet color={c} size={20} /> },
              { id: 'settings', label: 'Settings', icon: (c) => <Settings color={c} size={20} /> },
            ]}
          />
        </Card>

        <BottomSheet visible={sheetOpen} title="Preview Sheet" onClose={() => setSheetOpen(false)}>
          <Text style={[styles.body, { color: colors.text }]}>
            Reusable bottom sheet respecting OS reduced motion settings.
          </Text>
        </BottomSheet>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  container: {
    padding: tokens.spacing.md,
    gap: tokens.spacing.md,
  },
  section: {
    gap: tokens.spacing.md,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
    alignItems: 'center',
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  swatchItem: {
    width: '30%',
    padding: tokens.spacing.sm,
    borderRadius: tokens.radius.sm,
    borderWidth: 1,
  },
  swatchBox: {
    height: 24,
    borderRadius: tokens.radius.sm,
    borderWidth: 1,
    marginBottom: tokens.spacing.xs,
  },
  swatchName: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
  },
  swatchHex: {
    fontSize: tokens.typography.sizes.caption,
  },
  balanceSample: { flexDirection: 'row', justifyContent: 'space-between', padding: tokens.spacing.md, borderRadius: tokens.radius.sm },
  flyStage: { minHeight: 170 },
  glassSample: { padding: tokens.spacing.md, alignItems: 'center' },
  stack: {
    gap: tokens.spacing.sm,
  },
  display: {
    fontSize: tokens.typography.sizes.display,
    fontWeight: tokens.typography.weights.bold,
  },
  title: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
  },
  subtitleText: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.semibold,
  },
  body: {
    fontSize: tokens.typography.sizes.body,
    fontVariant: ['tabular-nums'],
  },
  caption: {
    fontSize: tokens.typography.sizes.caption,
  },
  fabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  iconChip: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
