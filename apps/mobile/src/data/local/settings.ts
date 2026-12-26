import { isAppLocale, localeFromDevice, type AppLocale } from '../../i18n';
import { DEFAULT_WALLET_ALLOWLIST, detectDeviceDefaultCurrency } from '@divitap/core';
import { createUuidV4 } from '../../utils/formatting';
import { getLocalDb } from './schema';
import { type LocalConsentRecord } from './types';

export async function recordLocalConsent(
  userId: string,
  consentType: string,
  granted: boolean
): Promise<LocalConsentRecord> {
  const db = await getLocalDb();
  const record: LocalConsentRecord = {
    id: createUuidV4(),
    userId,
    consentType,
    granted,
    recordedAtMs: Date.now(),
  };
  await db.runAsync(
    `INSERT INTO local_consent_records (id, user_id, consent_type, granted, recorded_at_ms) VALUES (?, ?, ?, ?, ?)`,
    [record.id, record.userId, record.consentType, granted ? 1 : 0, record.recordedAtMs]
  );
  return record;
}

export async function listLocalConsents(): Promise<LocalConsentRecord[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    user_id: string;
    consent_type: string;
    granted: number;
    recorded_at_ms: number;
  }>(`SELECT * FROM local_consent_records ORDER BY recorded_at_ms DESC`);
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    consentType: r.consent_type,
    granted: r.granted === 1,
    recordedAtMs: r.recorded_at_ms,
  }));
}

/** Whether the app asks for the fingerprint, face or phone PIN. */
export async function isAppLockOn(): Promise<boolean> {
  return (await getAppSetting<boolean>('app_lock')) === true;
}

export function setAppLock(on: boolean): Promise<void> {
  return setAppSetting('app_lock', on);
}

/** Captures filed with Personal in the Item box, newest first. Only the latest are kept: they count for one day. */
export async function listBoxPersonal(): Promise<string[]> {
  return (await getAppSetting<string[]>('box_personal')) ?? [];
}

export async function addBoxPersonal(captureId: string): Promise<void> {
  await setAppSetting('box_personal', [captureId, ...(await listBoxPersonal())].slice(0, 50));
}

export async function getLocalAllowlist(): Promise<string[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ value_json: string }>(
    `SELECT value_json FROM local_app_settings WHERE key = 'capture_allowlist'`
  );
  if (rows.length === 0) {
    return Array.from(DEFAULT_WALLET_ALLOWLIST);
  }
  return JSON.parse(rows[0].value_json) as string[];
}

export async function setLocalAllowlist(packages: readonly string[]): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO local_app_settings (key, value_json) VALUES ('capture_allowlist', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    [JSON.stringify(Array.from(new Set(packages)))]
  );
}


/** The chosen app language; until the person picks one, the phone's language if DiviTap has it. */
export async function getLocalLocale(): Promise<AppLocale> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ value_json: string }>(
    `SELECT value_json FROM local_app_settings WHERE key = 'app_locale'`
  );
  const parsed = rows.length > 0 ? (JSON.parse(rows[0].value_json) as unknown) : null;
  if (isAppLocale(parsed)) return parsed;
  let device: string | undefined;
  try {
    device = Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    device = undefined;
  }
  return localeFromDevice(device);
}

export async function setLocalLocale(locale: AppLocale): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO local_app_settings (key, value_json) VALUES ('app_locale', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    [JSON.stringify(locale)]
  );
}

export interface DigestSettings {
  readonly enabled: boolean;
  readonly hour: number;
}

export async function getLocalDigestSettings(): Promise<DigestSettings> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ value_json: string }>(
    `SELECT value_json FROM local_app_settings WHERE key = 'digest_settings'`
  );
  if (rows.length === 0) return { enabled: false, hour: 20 };
  const parsed = JSON.parse(rows[0].value_json) as Partial<DigestSettings>;
  return {
    enabled: Boolean(parsed.enabled),
    hour: typeof parsed.hour === 'number' && parsed.hour >= 0 && parsed.hour <= 23 ? parsed.hour : 20,
  };
}

export async function setLocalDigestSettings(settings: DigestSettings): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO local_app_settings (key, value_json) VALUES ('digest_settings', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    [JSON.stringify(settings)]
  );
}

export async function getLocalHomeCurrency(): Promise<string> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ value_json: string }>(
    `SELECT value_json FROM local_app_settings WHERE key = 'home_currency'`
  );
  if (rows.length === 0) {
    return detectDeviceDefaultCurrency();
  }
  const parsed = JSON.parse(rows[0].value_json) as string;
  return typeof parsed === 'string' && /^[A-Z]{3}$/.test(parsed.trim().toUpperCase())
    ? parsed.trim().toUpperCase()
    : detectDeviceDefaultCurrency();
}

export async function setLocalHomeCurrency(currency: string): Promise<void> {
  const clean = currency.trim().toUpperCase().slice(0, 3);
  if (!/^[A-Z]{3}$/.test(clean)) return;
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO local_app_settings (key, value_json) VALUES ('home_currency', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    [JSON.stringify(clean)]
  );
}

export async function getFirstLaunchGuideDone(): Promise<boolean> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ value_json: string }>(
    `SELECT value_json FROM local_app_settings WHERE key = 'first_launch_guide_done'`
  );
  if (rows.length === 0) return false;
  return Boolean(JSON.parse(rows[0].value_json));
}

export async function setFirstLaunchGuideDone(done: boolean): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO local_app_settings (key, value_json) VALUES ('first_launch_guide_done', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    [JSON.stringify(done)]
  );
}


// ---- Download (Design 3) ----

export async function getAppSetting<T>(key: string): Promise<T | null> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<{ value_json: string }>(`SELECT value_json FROM local_app_settings WHERE key = ?`, [key]);
  return row ? (JSON.parse(row.value_json) as T) : null;
}

export async function setAppSetting(key: string, value: unknown): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`INSERT OR REPLACE INTO local_app_settings (key, value_json) VALUES (?, ?)`, [key, JSON.stringify(value)]);
}
