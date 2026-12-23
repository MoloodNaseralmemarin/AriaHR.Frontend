import { Injectable } from '@angular/core';

import {
  TrustedDeviceKeyAlgorithm,
  TrustedDevicePlatform,
} from '../models/trusted-device.models';

export interface GeneratedKeyPair {
  publicKeyPem: string;
  publicKeyThumbprint: string;
  keyAlgorithm: TrustedDeviceKeyAlgorithm;
  platform: TrustedDevicePlatform;
  keyId: string;
}

const DB_NAME = 'aria_hr_device_keys';
const STORE_NAME = 'private_keys';
const DB_VERSION = 1;

/**
 * Device key helper.
 *
 * Generates one key pair per device (RSA 2048 / RS256), exports the public key
 * as PEM (SPKI), computes a stable thumbprint over the PEM text, keeps the
 * private key in IndexedDB (never sent to the server) and signs the challenge id.
 */
@Injectable({ providedIn: 'root' })
export class DeviceKeyService {
  async savePrivateKey(keyId: string, privateKey: CryptoKey): Promise<void> {
    const db = await openDb();
    await requestToPromise(
      db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put({ id: keyId, privateKey }),
    );
    db.close();
  }

  async getPrivateKey(keyId: string): Promise<CryptoKey | null> {
    try {
      const db = await openDb();
      const record = (await requestToPromise(
        db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(keyId),
      )) as { id: string; privateKey: CryptoKey } | undefined;
      db.close();
      return record?.privateKey ?? null;
    } catch {
      return null;
    }
  }

  async deletePrivateKey(keyId: string): Promise<void> {
    try {
      const db = await openDb();
      await requestToPromise(
        db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).delete(keyId),
      );
      db.close();
    } catch {
      // Nothing to clean up.
    }
  }

  /** SHA-256 hex (lowercase) hash of a device identifier, matching the backend hasher. */
  async hashIdentifier(value: string): Promise<string> {
    const subtle = getSubtle();
    if (!subtle) {
      throw new Error('Web Crypto is not available in this browser.');
    }
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode((value ?? '').trim()));
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /** Stable hash string over the exact PEM text (SHA-256, Base64). */
  async thumbprint(publicKeyPem: string): Promise<string> {
    const subtle = getSubtle();
    if (!subtle) {
      throw new Error('Web Crypto is not available in this browser.');
    }
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(publicKeyPem));
    return arrayBufferToBase64(digest);
  }

  /**
   * Signs the challenge id (UTF-8, lowercase hyphenated GUID) with the private
   * key. RS256 uses RSA PKCS#1 v1.5 with SHA-256. Returns Base64.
   */
  async signChallenge(
    privateKey: CryptoKey,
    algorithm: TrustedDeviceKeyAlgorithm,
    challengeId: string,
  ): Promise<string> {
    const subtle = getSubtle();
    if (!subtle) {
      throw new Error('Web Crypto is not available in this browser.');
    }

    const data = new TextEncoder().encode(challengeId);
    const signature =
      algorithm === 'ES256'
        ? await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, data)
        : await subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, privateKey, data);

    return arrayBufferToBase64(signature);
  }

  /** Keeps an in-memory reference for the generated private key until saved. */
  async generateAndStore(): Promise<{ pair: GeneratedKeyPair; privateKey: CryptoKey }> {
    const subtle = getSubtle();
    if (!subtle) {
      throw new Error('Web Crypto is not available in this browser.');
    }
    const pair = await subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      false,
      ['sign', 'verify'],
    );
    const publicKey = pair.publicKey as CryptoKey;
    const privateKey = pair.privateKey as CryptoKey;
    const spki = await subtle.exportKey('spki', publicKey);
    const publicKeyPem = toPem(spki);
    const publicKeyThumbprint = await this.thumbprint(publicKeyPem);

    return {
      pair: {
        publicKeyPem,
        publicKeyThumbprint,
        keyAlgorithm: 'RS256',
        platform: detectPlatform(),
        keyId: publicKeyThumbprint,
      },
      privateKey,
    };
  }
}

/** Normalizes a GUID to the lowercase hyphenated form. */
export function normalizeChallengeId(value: string): string {
  const trimmed = (value ?? '').trim().toLowerCase();
  if (/^[0-9a-f]{32}$/.test(trimmed)) {
    return `${trimmed.slice(0, 8)}-${trimmed.slice(8, 12)}-${trimmed.slice(12, 16)}-${trimmed.slice(16, 20)}-${trimmed.slice(20)}`;
  }
  return trimmed;
}

function getSubtle(): SubtleCrypto | null {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return null;
  }
  return crypto.subtle;
}

function detectPlatform(): TrustedDevicePlatform {
  const ua = typeof navigator !== 'undefined' ? (navigator.userAgent ?? '').toLowerCase() : '';
  if (ua.includes('android')) return 'android';
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (ua.includes('windows')) return 'windows';
  return 'web';
}

function toPem(spki: ArrayBuffer): string {
  const base64 = arrayBufferToBase64(spki);
  const lines = base64.match(/.{1,64}/g) ?? [base64];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join('\n')}\n-----END PUBLIC KEY-----`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed.'));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}
