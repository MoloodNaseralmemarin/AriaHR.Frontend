import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';

import { TrustedDeviceFlowService } from './trusted-device-flow.service';
import { DeviceKeyService } from './device-key.service';
import { TrustedDeviceService } from './trusted-device.service';
import { AuthService } from '../../../core/auth/auth.service';
import { StoredTrustedDevice } from '../models/trusted-device.models';

const STORAGE_KEY = 'aria_hr_trusted_device_emp-1';

describe('TrustedDeviceFlowService (Isolated Unit Tests)', () => {
  let storage: Map<string, string>;
  let mockKeyService: {
    generateAndStore: ReturnType<typeof vi.fn>;
    savePrivateKey: ReturnType<typeof vi.fn>;
    deletePrivateKey: ReturnType<typeof vi.fn>;
    getPrivateKey: ReturnType<typeof vi.fn>;
    signChallenge: ReturnType<typeof vi.fn>;
    hashIdentifier: ReturnType<typeof vi.fn>;
  };
  let mockTrustedDeviceService: {
    issueChallenge: ReturnType<typeof vi.fn>;
  };
  const privateKey = { fake: 'private-key' } as unknown as CryptoKey;

  function storedDevice(overrides: Partial<StoredTrustedDevice> = {}): StoredTrustedDevice {
    return {
      deviceId: 'dev-1',
      status: 'Active',
      platform: 'web',
      publicKeyPem: '-----BEGIN PUBLIC KEY-----\nAAA\n-----END PUBLIC KEY-----',
      publicKeyThumbprint: 'thumb-1',
      keyAlgorithm: 'RS256',
      keyId: 'thumb-1',
      createdAtUtc: '2026-12-16T08:00:00.000Z',
      ...overrides,
    };
  }

  function createService(): TrustedDeviceFlowService {
    const injector = Injector.create({
      providers: [
        { provide: DeviceKeyService, useValue: mockKeyService },
        { provide: TrustedDeviceService, useValue: mockTrustedDeviceService },
        {
          provide: AuthService,
          useValue: {
            userDetails: () => ({ id: 'emp-1' }),
            currentUser: () => null,
          },
        },
      ],
    });

    let service!: TrustedDeviceFlowService;
    runInInjectionContext(injector, () => {
      service = new TrustedDeviceFlowService();
    });
    return service;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    storage = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, String(value)),
        removeItem: (key: string) => storage.delete(key),
        clear: () => storage.clear(),
      },
      configurable: true,
    });

    mockKeyService = {
      generateAndStore: vi.fn().mockResolvedValue({
        pair: {
          publicKeyPem: '-----BEGIN PUBLIC KEY-----\nAAA\n-----END PUBLIC KEY-----',
          publicKeyThumbprint: 'thumb-1',
          keyAlgorithm: 'RS256',
          platform: 'web',
          keyId: 'thumb-1',
        },
        privateKey,
      }),
      savePrivateKey: vi.fn().mockResolvedValue(undefined),
      deletePrivateKey: vi.fn().mockResolvedValue(undefined),
      getPrivateKey: vi.fn().mockResolvedValue(privateKey),
      signChallenge: vi.fn().mockResolvedValue('signature-base64'),
      hashIdentifier: vi.fn().mockResolvedValue('hash'),
    };
    mockTrustedDeviceService = {
      issueChallenge: vi.fn().mockReturnValue(of({ challengeId: 'challenge-1', nonce: 'nonce' })),
    };
  });

  it('creates a proof containing device identifier, challenge and signature', async () => {
    storage.set(STORAGE_KEY, JSON.stringify(storedDevice()));
    const service = createService();

    const proof = await service.createAttendanceProof();

    expect(mockTrustedDeviceService.issueChallenge).toHaveBeenCalled();
    expect(mockKeyService.signChallenge).toHaveBeenCalled();
    expect(proof).toEqual({
      deviceIdentifier: 'dev-1',
      challengeId: 'challenge-1',
      signature: 'signature-base64',
    });
  });

  it('returns proof for each call with a fresh challenge', async () => {
    storage.set(STORAGE_KEY, JSON.stringify(storedDevice()));
    const service = createService();

    const first = await service.createAttendanceProof();
    const second = await service.createAttendanceProof();

    expect(first?.deviceIdentifier).toBe('dev-1');
    expect(second?.deviceIdentifier).toBe('dev-1');
    expect(mockTrustedDeviceService.issueChallenge).toHaveBeenCalledTimes(2);
  });

  it('auto-registers a device on first proof when none is stored', async () => {
    const service = createService();

    const proof = await service.createAttendanceProof();

    expect(mockKeyService.generateAndStore).toHaveBeenCalled();
    expect(mockKeyService.savePrivateKey).toHaveBeenCalled();
    expect(proof?.deviceIdentifier).toBe('thumb-1');
  });

  it('returns null when the device is revoked', async () => {
    storage.set(STORAGE_KEY, JSON.stringify(storedDevice({ status: 'Revoked' })));
    const service = createService();
    expect(await service.createAttendanceProof()).toBeNull();
  });

  it('returns null when the private key is missing', async () => {
    storage.set(STORAGE_KEY, JSON.stringify(storedDevice()));
    mockKeyService.getPrivateKey.mockResolvedValue(null);
    const service = createService();
    expect(await service.createAttendanceProof()).toBeNull();
  });

  it('returns null when device registration fails', async () => {
    mockKeyService.generateAndStore.mockRejectedValue(new Error('crypto failed'));
    const service = createService();
    expect(await service.createAttendanceProof()).toBeNull();
  });

});
