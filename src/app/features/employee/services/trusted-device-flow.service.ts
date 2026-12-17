import { Injectable, inject, signal } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { SILENT_API_ERROR } from '../../../core/http/api-error.interceptor';
import { resolveApiErrorMessage } from '../../../core/http/api-error.util';
import { DeviceKeyService, normalizeChallengeId } from './device-key.service';
import { TrustedDeviceService } from './trusted-device.service';
import { getAttendanceErrorCode } from '../utils/attendance-error.util';
import {
  AttendanceDeviceFields,
  StoredTrustedDevice,
  TrustedDeviceStatus,
} from '../models/trusted-device.models';

const STORAGE_PREFIX = 'aria_hr_trusted_device_';
function silentContext(): HttpContext {
  return new HttpContext().set(SILENT_API_ERROR, true);
}

/**
 * Coordinates trusted-device registration and attendance signing.
 *
 * The device metadata is stored in localStorage; the private key stays in
 * IndexedDB. Every attendance call gets a fresh single-use challenge, and the
 * challenge id (not the nonce) is signed with the device private key.
 */
@Injectable({ providedIn: 'root' })
export class TrustedDeviceFlowService {
  private readonly trustedDeviceService = inject(TrustedDeviceService);
  private readonly keyService = inject(DeviceKeyService);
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

  /** Registers this browser as a new device; the server returns Pending. */
  async register(deviceName?: string): Promise<StoredTrustedDevice> {
    this.lastError.set(null);
    this.registering.set(true);

    let keyId: string | null = null;
    try {
      const { pair, privateKey } = await this.keyService.generateAndStore();
      keyId = pair.keyId;
      await this.keyService.savePrivateKey(pair.keyId, privateKey);

      const response = await firstValueFrom(
        this.trustedDeviceService.register(
          {
            platform: pair.platform,
            publicKey: pair.publicKeyPem,
            keyAlgorithm: pair.keyAlgorithm,
            publicKeyThumbprint: pair.publicKeyThumbprint,
            deviceName: deviceName?.trim() || undefined,
          },
          silentContext(),
        ),
      );

      if (!response?.id) {
        throw new Error('پاسخ سرور شناسه دستگاه را برنگرداند.');
      }

      const stored: StoredTrustedDevice = {
        deviceId: response.id,
        status: normalizeStatus(response.status) ?? 'Pending',
        platform: pair.platform,
        publicKeyPem: pair.publicKeyPem,
        publicKeyThumbprint: pair.publicKeyThumbprint,
        keyAlgorithm: pair.keyAlgorithm,
        keyId: pair.keyId,
        deviceName: deviceName?.trim() || undefined,
        createdAtUtc: new Date().toISOString(),
      };

      this.writeStoredDevice(stored);
      this.device.set(stored);
      return stored;
    } catch (error) {
      if (keyId) {
        await this.keyService.deletePrivateKey(keyId);
      }
      this.lastError.set(resolveApiErrorMessage(error, 'ثبت دستگاه انجام نشد. دوباره تلاش کنید.'));
      throw error;
    } finally {
      this.registering.set(false);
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

      if (current.status !== 'Active') {
        this.updateStatus(current.deviceId, 'Active');
      }

      return {
        deviceId: current.deviceId,
      };
    } catch (error) {
      this.applyErrorStatus(error);
      return null;
    }
  }

  /**
   * Asks the server for a challenge to learn the current device status.
   * A 200 means the device is Active; DEVICE_REVOKED means it was revoked.
   */
  async checkStatus(quiet = false): Promise<void> {
    const current = this.device();
    if (!current) {
      return;
    }
    this.checking.set(true);
    if (!quiet) {
      this.lastError.set(null);
    }

    try {
      await firstValueFrom(
        this.trustedDeviceService.challenge(
          current.deviceId,
          { purpose: 'Attendance', ttlSeconds: 60 },
          silentContext(),
        ),
      );
      this.updateStatus(current.deviceId, 'Active');
    } catch (error) {
      const code = getAttendanceErrorCode(error);
      if (code === 'DEVICE_REVOKED') {
        this.updateStatus(current.deviceId, 'Revoked');
        if (!quiet) {
          this.lastError.set('این دستگاه لغو شده است. لطفاً دستگاه را دوباره ثبت کنید.');
        }
      } else if (code === 'DEVICE_NOT_TRUSTED') {
        const latest = this.device();
        if (latest?.status === 'Active') {
          this.updateStatus(current.deviceId, 'Deactivated');
        }
        if (!quiet) {
          this.lastError.set('دستگاه هنوز توسط مدیر مرکز فعال نشده است.');
        }
      } else if (!quiet) {
        this.lastError.set(resolveApiErrorMessage(error, 'بررسی وضعیت دستگاه انجام نشد.'));
      }
    } finally {
      this.checking.set(false);
    }
  }

  markRevoked(): void {
    const current = this.device();
    if (current) {
      this.updateStatus(current.deviceId, 'Revoked');
    }
  }

  /**
   * On the first successful check-in the device is considered bound/active
   * without manager approval.
   */
  markActiveOnFirstCheckIn(): void {
    const current = this.device();
    if (current && current.status !== 'Active' && current.status !== 'Revoked') {
      this.updateStatus(current.deviceId, 'Active');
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
        status: normalizeStatus(parsed.status) ?? 'Pending',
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

function normalizeStatus(value: unknown): TrustedDeviceStatus | null {
  switch (value) {
    case 'Pending':
      return 'Pending';
    case 'Active':
      return 'Active';
    case 'Deactivated':
      return 'Deactivated';
    case 'Revoked':
      return 'Revoked';
    default:
      return null;
  }
}
