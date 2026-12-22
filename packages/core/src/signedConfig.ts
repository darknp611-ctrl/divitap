import nacl from 'tweetnacl';

export interface ParserTemplateRule {
  readonly id: string;
  readonly packageName: string;
  readonly amountPattern: string;
  readonly merchantPattern: string;
  readonly ignorePattern?: string;
}

export interface RemoteParserConfigPayload {
  readonly version: number;
  readonly issuedAtMs: number;
  readonly expiresAtMs: number;
  readonly templates: readonly ParserTemplateRule[];
}

export interface SignedParserConfigEnvelope {
  readonly payload: RemoteParserConfigPayload;
  readonly signatureHex: string;
}

export type VerifyParserConfigResult =
  | { readonly valid: true; readonly config: RemoteParserConfigPayload }
  | {
      readonly valid: false;
      readonly reason:
        | 'invalid_public_key'
        | 'invalid_signature_encoding'
        | 'bad_signature'
        | 'expired'
        | 'rollback_version';
    };

// Release public key placeholder for signed remote parser updates (32-byte Ed25519 key in hex).
export const DEFAULT_PARSER_CONFIG_PUBLIC_KEY_HEX =
  '2f3a81e78c8f5f3c04f1e1a9d8c7b6a5432109fedcba9876543210fedcba9876';

export function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) {
    return null;
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function utf8ToBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/**
 * Produces deterministic UTF-8 JSON for signing/verifying parser config payloads
 * identically across Node/TypeScript and Android Kotlin.
 */
export function canonicalParserPayloadJson(payload: RemoteParserConfigPayload): string {
  const normalizedTemplates = payload.templates.map((t) => ({
    amountPattern: t.amountPattern,
    id: t.id,
    ignorePattern: t.ignorePattern ?? '',
    merchantPattern: t.merchantPattern,
    packageName: t.packageName,
  }));
  return JSON.stringify({
    expiresAtMs: payload.expiresAtMs,
    issuedAtMs: payload.issuedAtMs,
    templates: normalizedTemplates,
    version: payload.version,
  });
}

/**
 * Verifies an Ed25519-signed remote parser configuration against a pinned public key,
 * preventing unauthorized template injection, tampering, replay of expired configs, and version rollback.
 */
export function verifySignedParserConfig(
  envelope: SignedParserConfigEnvelope,
  pinnedPublicKeyHex: string,
  nowMs: number,
  currentVersion = 0
): VerifyParserConfigResult {
  const pubKey = hexToBytes(pinnedPublicKeyHex);
  if (!pubKey || pubKey.length !== nacl.sign.publicKeyLength) {
    return { valid: false, reason: 'invalid_public_key' };
  }
  const sig = hexToBytes(envelope.signatureHex);
  if (!sig || sig.length !== nacl.sign.signatureLength) {
    return { valid: false, reason: 'invalid_signature_encoding' };
  }
  if (envelope.payload.version <= currentVersion) {
    return { valid: false, reason: 'rollback_version' };
  }
  if (envelope.payload.expiresAtMs <= nowMs) {
    return { valid: false, reason: 'expired' };
  }

  const msg = utf8ToBytes(canonicalParserPayloadJson(envelope.payload));
  const ok = nacl.sign.detached.verify(msg, sig, pubKey);
  if (!ok) {
    return { valid: false, reason: 'bad_signature' };
  }

  return { valid: true, config: envelope.payload };
}
