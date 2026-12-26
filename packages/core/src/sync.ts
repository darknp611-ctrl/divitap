/** Inserts, then `*_update` rows that change an already-queued or uploaded row by version. */
export type OutboxEntityType =
  | 'ledger_entry'
  | 'personal_space'
  | 'personal_entry'
  | 'group'
  | 'group_member'
  | 'friend'
  /** A file import: its rows are uploaded together or not at all. */
  | 'import_batch'
  | 'group_update'
  | 'group_member_update'
  | 'friend_update'
  | 'personal_entry_update'
  | 'personal_entry_delete'
  | 'personal_space_delete';

export type OutboxStatus = 'PENDING' | 'IN_FLIGHT' | 'SYNCED' | 'CONFLICT' | 'FAILED';

export interface OutboxMutation<TPayload = unknown> {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly entityType: OutboxEntityType;
  readonly entityId: string;
  readonly expectedVersion: number;
  readonly payload: TPayload;
  readonly status: OutboxStatus;
  readonly attempts: number;
  /** Times the server answered and refused (network failures do not count). */
  readonly rejections?: number;
  readonly lastError?: string | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface RemoteVersionState {
  readonly entityId: string;
  readonly version: number;
  readonly idempotencyKeys: ReadonlySet<string>;
}

/**
 * Enqueues a mutation idempotently: duplicate idempotencyKey never creates a second item.
 */
export function enqueueOutbox<TPayload>(
  queue: readonly OutboxMutation<TPayload>[],
  mutation: OutboxMutation<TPayload>
): OutboxMutation<TPayload>[] {
  if (queue.some((item) => item.idempotencyKey === mutation.idempotencyKey)) {
    return [...queue];
  }
  return [...queue, mutation];
}

export interface SyncTransportResult {
  readonly status: 'APPLIED' | 'DUPLICATE_IDEMPOTENCY' | 'CONFLICT' | 'TRANSIENT_ERROR' | 'PERMANENT_ERROR';
  readonly serverVersion?: number;
  readonly errorMessage?: string;
  /** The server answered and refused. Unlike a network failure, repeating this may never help. */
  readonly rejected?: boolean;
}

/** A row the server keeps refusing needs the user, not another retry. */
export const MAX_REJECTIONS = 20;

export function reconcileOutboxItem<TPayload>(
  item: OutboxMutation<TPayload>,
  transportResult: SyncTransportResult,
  nowMs: number
): OutboxMutation<TPayload> {
  switch (transportResult.status) {
    case 'APPLIED':
    case 'DUPLICATE_IDEMPOTENCY':
      return {
        ...item,
        status: 'SYNCED',
        lastError: null,
        updatedAtMs: nowMs,
      };
    case 'CONFLICT':
      return {
        ...item,
        status: 'CONFLICT',
        lastError: transportResult.errorMessage ?? `Version conflict (server=${transportResult.serverVersion})`,
        updatedAtMs: nowMs,
      };
    case 'PERMANENT_ERROR':
      return {
        ...item,
        status: 'FAILED',
        attempts: item.attempts + 1,
        lastError: transportResult.errorMessage ?? 'Rejected by the server',
        updatedAtMs: nowMs,
      };
    case 'TRANSIENT_ERROR': {
      const rejections = (item.rejections ?? 0) + (transportResult.rejected ? 1 : 0);
      return {
        ...item,
        status: rejections >= MAX_REJECTIONS ? 'FAILED' : 'PENDING',
        attempts: item.attempts + 1,
        rejections,
        lastError: transportResult.errorMessage ?? 'Network error; queued for retry',
        updatedAtMs: nowMs,
      };
    }
  }
}

/** Postgres codes meaning the row itself is malformed, so retrying can never succeed. */
const PERMANENT_DB_CODES = new Set(['22P02', '23502', '23514']);

/**
 * Maps a Postgres/PostgREST error to a transport result.
 * 23505 = already uploaded. 23503 (parent group/friend not on the server yet) and 42501 (RLS: not a member yet)
 * are retried later because they can clear once the parent syncs, but not forever (MAX_REJECTIONS).
 */
export function classifySyncError(code: string | undefined, message: string, serverVersion?: number): SyncTransportResult {
  if (code === '23505') return { status: 'DUPLICATE_IDEMPOTENCY', serverVersion };
  if (code && PERMANENT_DB_CODES.has(code)) return { status: 'PERMANENT_ERROR', errorMessage: message };
  if (code === '23503' || code === '42501') {
    return { status: 'TRANSIENT_ERROR', errorMessage: `Waiting for its group or friend to sync (${code})`, rejected: true };
  }
  return { status: 'TRANSIENT_ERROR', errorMessage: message, rejected: Boolean(code) };
}

/**
 * Simulates server-side idempotency + optimistic version check across two devices.
 */
export function processRemoteMutation<TPayload>(
  mutation: OutboxMutation<TPayload>,
  remoteState: RemoteVersionState | undefined
): { readonly nextState: RemoteVersionState; readonly result: SyncTransportResult } {
  if (remoteState && remoteState.idempotencyKeys.has(mutation.idempotencyKey)) {
    return {
      nextState: remoteState,
      result: { status: 'DUPLICATE_IDEMPOTENCY', serverVersion: remoteState.version },
    };
  }

  const currentVersion = remoteState?.version ?? 0;
  if (mutation.expectedVersion !== currentVersion) {
    return {
      nextState: remoteState ?? {
        entityId: mutation.entityId,
        version: 0,
        idempotencyKeys: new Set(),
      },
      result: {
        status: 'CONFLICT',
        serverVersion: currentVersion,
        errorMessage: `Expected v${mutation.expectedVersion}, server at v${currentVersion}`,
      },
    };
  }

  const nextKeys = new Set(remoteState?.idempotencyKeys ?? []);
  nextKeys.add(mutation.idempotencyKey);
  const nextVersion = currentVersion + 1;

  return {
    nextState: {
      entityId: mutation.entityId,
      version: nextVersion,
      idempotencyKeys: nextKeys,
    },
    result: { status: 'APPLIED', serverVersion: nextVersion },
  };
}
