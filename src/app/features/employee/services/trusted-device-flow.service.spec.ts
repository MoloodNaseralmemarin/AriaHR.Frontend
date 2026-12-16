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
  let mockTrustedDeviceService: {
    register: ReturnType<typeof vi.fn>;
    challenge: ReturnType<typeof vi.fn>;
    activate: ReturnType<typeof vi.fn>;
    deactivate: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };
  let mockKeyService: {
    generateAndStore: ReturnType<typeof vi.fn>;
    savePrivateKey: ReturnType<typeof vi.fn>;
    deletePrivateKey: ReturnType<typeof vi.fn>;
    getPrivateKey: ReturnType<typeof vi.fn>;
    signChallenge: ReturnType<typeof vi.fn>;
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
        { provide: TrustedDeviceService, useValue: mockTrustedDeviceService },
        { provide: DeviceKeyService, useValue: mockKeyService },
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

    mockTrustedDeviceService = {
      register: vi.fn(),
      challenge: vi.fn(),
      activate: vi.fn(),
      deactivate: vi.fn(),
      revoke: vi.fn(),
    };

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
    };
  });

  it('registers this device as Pending and stores metadata without the private key', async () => {
    mockTrustedDeviceService.register.mockReturnValue(of({ id: 'dev-new', status: 'Pending' }));
    const service = createService();

    const stored = await service.register('گوشی کارمند');

    expect(stored.deviceId).toBe('dev-new');
    expect(stored.status).toBe('Pending');
    expect(stored.platform).toBe('web');
    expect(stored.keyAlgorithm).toBe('RS256');
    expect(stored.publicKeyThumbprint).toBe('thumb-1');
    expect(stored.deviceName).toBe('گوشی کارمند');
    expect(mockKeyService.savePrivateKey).toHaveBeenCalledWith('thumb-1', privateKey);

    const registerPayload = mockTrustedDeviceService.register.mock.calls[0][0];
    expect(registerPayload).toEqual({
      platform: 'web',
      publicKey: '-----BEGIN PUBLIC KEY-----\nAAA\n-----END PUBLIC KEY-----',
      keyAlgorithm: 'RS256',
      publicKeyThumbprint: 'thumb-1',
      deviceName: 'گوشی کارمند',
    });
    expect(JSON.stringify(registerPayload)).not.toContain('private');

    const saved = JSON.parse(storage.get(STORAGE_KEY) ?? '{}');
    expect(saved.deviceId).toBe('dev-new');
    expect(saved.status).toBe('Pending');
    expect(service.device()?.deviceId).toBe('dev-new');
  });

  it('creates a proof from a fresh challenge and signs the lowercase challengeId, not the nonce', async () => {
    storage.set(STORAGE_KEY, JSON.stringify(storedDevice()));
    mockTrustedDeviceService.challenge.mockReturnValue(
      of({
        challengeId: 'ABCDEF01-2345-6789-ABCD-EF0123456789',
        nonce: 'nonce-value',
      }),
    );
    const service = createService();

    const proof = await service.createAttendanceProof();

    expect(mockTrustedDeviceService.challenge).toHaveBeenCalledWith(
      'dev-1',
      { purpose: 'Attendance', ttlSeconds: 60 },
      expect.anything(),
    );
    expect(mockKeyService.signChallenge).toHaveBeenCalledWith(
      privateKey,
      'RS256',
      'abcdef01-2345-6789-abcd-ef0123456789',
    );
    expect(mockKeyService.signChallenge.mock.calls[0][2]).not.toContain('nonce');
    expect(proof).toEqual({
      deviceId: 'dev-1',
      challengeId: 'abcdef01-2345-6789-abcd-ef0123456789',
      signature: 'signature-base64',
    });
  });

  it('requests a new challenge for every proof', async () => {
    storage.set(STORAGE_KEY, JSON.stringify(storedDevice()));
    mockTrustedDeviceService.challenge
      .mockReturnValueOnce(of({ challengeId: 'challenge-1', nonce: 'n1' }))
      .mockReturnValueOnce(of({ challengeId: 'challenge-2', nonce: 'n2' }));
    const service = createService();

    const first = await service.createAttendanceProof();
    const second = await service.createAttendanceProof();

    expect(mockTrustedDeviceService.challenge).toHaveBeenCalledTimes(2);
    expect(first?.challengeId).toBe('challenge-1');
    expect(second?.challengeId).toBe('challenge-2');
  });

  it('returns null (fallback) when no device is registered or it is revoked', async () => {
    const empty = createService();
    expect(await empty.createAttendanceProof()).toBeNull();

    storage.set(STORAGE_KEY, JSON.stringify(storedDevice({ status: 'Revoked' })));
    const revoked = createService();
    expect(await revoked.createAttendanceProof()).toBeNull();
    expect(mockTrustedDeviceService.challenge).not.toHaveBeenCalled();
  });

  it('returns null (fallback) when the challenge or signing fails on the client', async () => {
    storage.set(STORAGE_KEY, JSON.stringify(storedDevice()));
    mockTrustedDeviceService.challenge.mockReturnValue(
      throwError(() => ({ status: 500, error: { detail: 'server down' } })),
    );
    const service = createService();
    expect(await service.createAttendanceProof()).toBeNull();

    mockTrustedDeviceService.challenge.mockReturnValue(of({ challengeId: 'challenge-1' }));
    mockKeyService.signChallenge.mockRejectedValue(new Error('crypto failed'));
    expect(await service.createAttendanceProof()).toBeNull();
  });

  it('returns null and marks the device Revoked on DEVICE_REVOKED', async () => {
    storage.set(STORAGE_KEY, JSON.stringify(storedDevice()));
    mockTrustedDeviceService.challenge.mockReturnValue(
      throwError(() => ({ status: 403, error: { code: 'DEVICE_REVOKED' } })),
    );
    const service = createService();

    const proof = await service.createAttendanceProof();

    expect(proof).toBeNull();
    expect(service.device()?.status).toBe('Revoked');
  });

  it('checkStatus activates the device on a successful challenge and keeps Pending when not trusted', async () => {
    storage.set(STORAGE_KEY, JSON.stringify(storedDevice({ status: 'Pending' })));
    mockTrustedDeviceService.challenge.mockReturnValue(of({ challengeId: 'c1' }));
    const service = createService();

    await service.checkStatus();
    expect(service.device()?.status).toBe('Active');

    storage.set(STORAGE_KEY, JSON.stringify(storedDevice({ status: 'Pending' })));
    mockTrustedDeviceService.challenge.mockReturnValue(
      throwError(() => ({ status: 403, error: { code: 'DEVICE_NOT_TRUSTED' } })),
    );
    const pending = createService();
    await pending.checkStatus();
    expect(pending.device()?.status).toBe('Pending');
    expect(pending.lastError()).toContain('فعال نشده');
  });
});
