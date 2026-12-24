import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { resolveApiErrorMessage } from '../../../core/http/api-error.util';
import { DeviceKeyService } from './device-key.service';
import { TrustedDeviceService } from './trusted-device.service';
import { getAttendanceErrorCode } from '../utils/attendance-error.util';
import {
  AttendanceDeviceFields,
  IssueDeviceChallengeByIdentifierRequestDto,
  StoredTrustedDevice,
  TrustedDeviceStatus,
} from '../models/trusted-device.models';

const STORAGE_PREFIX = 'aria_hr_trusted_device_';
/**
 * Coordinates trusted-device registration and attendance signing.
 *
 * The device metadata is stored in localStorage; the private key stays in
 * IndexedDB. Every attendance call gets a fresh single-use challenge, and the
 * challenge id (not the nonce) is signed with the device private key.
 */
@Injectable({ providedIn: 'root' })
export class TrustedDeviceFlowService {
  readonly keyService = inject(DeviceKeyService);
  private readonly trustedDeviceService = inject(TrustedDeviceService);
  private readonly authService = inject(AuthService);

  readonly device = signal<StoredTrustedDevice | null>(null);
  readonly registering = signal(false);
  readonly checking = signal(false);
  readonly lastError = signal<string | null>(null);

  constructor() {
    this.device.set(this.readStoredDevice());
  }

  /** True when this browser holds an Active registration. */
  hasActiveDevice(): boolean {
    return this.device()?.status === 'Active';
  }

  /** True when a usable registration exists (anything except Revoked). */
  hasUsableDevice(): boolean {
    const current = this.device();
    return !!current && current.status !== 'Revoked';
  }

  /** Ensures a persistent local device identity exists (generated once, never silently replaced). */
  async ensureDevice(): Promise<StoredTrustedDevice | null> {
    const current = this.device();
    if (current) {
      return current;
    }

    this.registering.set(true);
    this.lastError.set(null);
    try {
      const { pair, privateKey } = await this.keyService.generateAndStore();
      await this.keyService.savePrivateKey(pair.keyId, privateKey);

      const stored: StoredTrustedDevice = {
        deviceId: pair.keyId,
        status: 'Active',
        platform: pair.platform,
        publicKeyPem: pair.publicKeyPem,
        publicKeyThumbprint: pair.publicKeyThumbprint,
        keyAlgorithm: pair.keyAlgorithm,
        keyId: pair.keyId,
        deviceName: undefined,
        createdAtUtc: new Date().toISOString(),
      };

      this.writeStoredDevice(stored);
      this.device.set(stored);
      return stored;
    } catch (error) {
      this.lastError.set(resolveApiErrorMessage(error, 'ثبت دستگاه انجام نشد. دوباره تلاش کنید.'));
      return null;
    } finally {
      this.registering.set(false);
    }
  }

  /**
   * Moves a device created before authentication from the anonymous storage key
   * to the authenticated employee key. This preserves the same private key
   * after a page reload or a later login.
   */
  persistForAuthenticatedUser(device: StoredTrustedDevice): void {
    const userId = this.authService.userDetails()?.id ?? this.authService.currentUser()?.id;
    if (!userId || typeof localStorage === 'undefined') {
      return;
    }

    try {
      localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(device));
      localStorage.removeItem(`${STORAGE_PREFIX}default`);
      this.device.set(device);
    } catch {
      // Keep the in-memory device; storage may be blocked or full.
      this.device.set(device);
    }
  }

  /**
   * Builds the three signing fields for one attendance call.
   *
   * Always requests a new challenge. Any client-side or server-side failure
   * returns `null` so the caller falls back to sending no device fields.
   */
  async createAttendanceProof(): Promise<AttendanceDeviceFields | null> {
    let current = this.device();
    if (!current) {
      current = await this.ensureDevice();
    }
    if (!current || current.status === 'Revoked') {
      return null;
    }

    try {
      const privateKey = await this.keyService.getPrivateKey(current.keyId);
      if (!privateKey) {
        return null;
      }

      const request: IssueDeviceChallengeByIdentifierRequestDto = {
        deviceIdentifier: current.deviceId,
        publicKey: current.publicKeyPem,
        keyAlgorithm: current.keyAlgorithm,
        platform: current.platform,
        deviceName: current.deviceName,
        ttlSeconds: 60,
      };

      const challenge = await firstValueFrom(this.trustedDeviceService.issueChallenge(request));
      if (!challenge?.challengeId) {
        return null;
      }

      const signature = await this.keyService.signChallenge(
        privateKey,
        current.keyAlgorithm,
        challenge.challengeId,
      );

      return {
        deviceIdentifier: current.deviceId,
        challengeId: challenge.challengeId,
        signature,
      };
    } catch (error) {
      this.applyErrorStatus(error);
      this.lastError.set(resolveApiErrorMessage(error, 'ثبت دستگاه انجام نشد. دوباره تلاش کنید.'));
      return null;
    }
  }

  markRevoked(): void {
    const current = this.device();
    if (current) {
      this.updateStatus(current.deviceId, 'Revoked');
    }
  }

  private applyErrorStatus(error: unknown): void {
    const code = getAttendanceErrorCode(error);
    if (code === 'DEVICE_REVOKED') {
      this.markRevoked();
    }
  }

  private updateStatus(deviceId: string, status: TrustedDeviceStatus): void {
    const current = this.device();
    if (!current || current.deviceId !== deviceId) {
      return;
    }
    const updated: StoredTrustedDevice = { ...current, status };
    this.writeStoredDevice(updated);
    this.device.set(updated);
  }

  private storageKey(): string {
    const details = this.authService.userDetails();
    const user = this.authService.currentUser();
    const userId = details?.id ?? user?.id ?? 'default';
    return `${STORAGE_PREFIX}${userId}`;
  }

  private readStoredDevice(): StoredTrustedDevice | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    try {
      const raw = localStorage.getItem(this.storageKey());
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw) as StoredTrustedDevice;
      if (!parsed?.deviceId || !parsed?.keyId) {
        return null;
      }
      return {
        ...parsed,
        status: parsed.status === 'Revoked' ? 'Revoked' : 'Active',
      };
    } catch {
      return null;
    }
  }

  private writeStoredDevice(device: StoredTrustedDevice): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify(device));
    } catch {
      // Storage full or blocked: keep the in-memory registration.
    }
  }
}

