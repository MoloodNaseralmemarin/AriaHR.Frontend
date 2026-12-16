import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';

import { DeviceKeyService, normalizeChallengeId } from './device-key.service';

async function ensureSubtle(): Promise<SubtleCrypto> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    return crypto.subtle;
  }
  // Fallback for test environments without a SubtleCrypto global.
  // @ts-ignore Node built-in; no @types/node in this project.
  const nodeCrypto = await import('node:crypto');
  const webcrypto = nodeCrypto.webcrypto as Crypto;
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  return webcrypto.subtle;
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function pemBodyToBytes(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace('-----BEGIN PUBLIC KEY-----', '')
    .replace('-----END PUBLIC KEY-----', '')
    .replace(/\s+/g, '');
  return base64ToBytes(body);
}

describe('DeviceKeyService', () => {
  beforeAll(async () => {
    await ensureSubtle();
  });

  it('normalizes a GUID to lowercase hyphenated form', () => {
    expect(normalizeChallengeId('ABCDEF01-2345-6789-ABCD-EF0123456789')).toBe(
      'abcdef01-2345-6789-abcd-ef0123456789',
    );
    expect(normalizeChallengeId('ABCDEF0123456789ABCDEF0123456789')).toBe(
      'abcdef01-2345-6789-abcd-ef0123456789',
    );
  });

  it('generates an RSA 2048 SPKI PEM public key and a stable SHA-256 thumbprint', async () => {
    const service = new DeviceKeyService();
    const { pair } = await service.generateAndStore();

    expect(pair.keyAlgorithm).toBe('RS256');
    expect(['android', 'ios', 'web', 'windows']).toContain(pair.platform);
    expect(pair.publicKeyPem.startsWith('-----BEGIN PUBLIC KEY-----')).toBe(true);
    expect(pair.publicKeyPem.trimEnd().endsWith('-----END PUBLIC KEY-----')).toBe(true);

    const subtle = await ensureSubtle();
    const expectedThumbprint = btoa(
      String.fromCharCode(
        ...new Uint8Array(
          await subtle.digest('SHA-256', new TextEncoder().encode(pair.publicKeyPem)),
        ),
      ),
    );
    expect(pair.publicKeyThumbprint).toBe(expectedThumbprint);
    expect(await service.thumbprint(pair.publicKeyPem)).toBe(pair.publicKeyThumbprint);
    expect(pair.keyId).toBe(pair.publicKeyThumbprint);
  });

  it('signs the exact lowercase challengeId with RS256 (PKCS#1 v1.5 + SHA-256)', async () => {
    const service = new DeviceKeyService();
    const { pair, privateKey } = await service.generateAndStore();
    const challengeId = 'abcdef01-2345-6789-abcd-ef0123456789';
    const nonce = 'nonce-must-not-be-signed';

    const signatureBase64 = await service.signChallenge(privateKey, 'RS256', challengeId);

    const subtle = await ensureSubtle();
    const publicKey = await subtle.importKey(
      'spki',
      pemBodyToBytes(pair.publicKeyPem),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );

    const valid = await subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5' },
      publicKey,
      base64ToBytes(signatureBase64),
      new TextEncoder().encode(challengeId),
    );
    expect(valid).toBe(true);

    const nonceValid = await subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5' },
      publicKey,
      base64ToBytes(signatureBase64),
      new TextEncoder().encode(nonce),
    );
    expect(nonceValid).toBe(false);
  });

  it('signs with ES256 (ECDSA P-256 + SHA-256) when that algorithm is used', async () => {
    const subtle = await ensureSubtle();
    const pair = (await subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    const service = new DeviceKeyService();
    const challengeId = '01234567-89ab-cdef-0123-456789abcdef';

    const signatureBase64 = await service.signChallenge(pair.privateKey, 'ES256', challengeId);

    const valid = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.publicKey,
      base64ToBytes(signatureBase64),
      new TextEncoder().encode(challengeId),
    );
    expect(valid).toBe(true);
  });
});
