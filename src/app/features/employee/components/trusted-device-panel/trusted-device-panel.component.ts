import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

import { StatusBadgeComponent, BadgeTone } from '../../../../shared/components/status-badge/status-badge.component';
import { TrustedDeviceFlowService } from '../../services/trusted-device-flow.service';
import { TrustedDeviceStatus } from '../../models/trusted-device.models';

/**
 * Employee trusted-device card.
 *
 * Registers this browser/device and shows its status. Registration creates a
 * key pair locally; the server starts the device in Pending until a center
 * manager activates it.
 */
@Component({
  selector: 'app-trusted-device-panel',
  standalone: true,
  imports: [CommonModule, StatusBadgeComponent],
  template: `
    <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5">
        <div>
          <h2 class="text-sm font-bold text-slate-800">دستگاه مورد اعتماد</h2>
          <p class="mt-0.5 text-[11px] text-slate-400">
            ثبت تردد با امضای دیجیتال همین دستگاه
          </p>
        </div>
        @if (device(); as current) {
          <app-status-badge [label]="statusLabel(current.status)" [tone]="statusTone(current.status)"></app-status-badge>
        } @else {
          <app-status-badge label="ثبت نشده" tone="neutral"></app-status-badge>
        }
      </div>

      <div class="space-y-3 p-4 sm:p-5">
        @if (device(); as current) {
          <div class="space-y-2 rounded-xl bg-slate-50/80 p-3 text-[11px] text-slate-600">
            <p class="flex flex-wrap items-center gap-1.5">
              <span class="font-medium text-slate-500">شناسه دستگاه:</span>
              <bdi dir="ltr" class="break-all font-mono text-[10px] text-slate-700">{{ current.deviceId }}</bdi>
            </p>
            <p class="flex flex-wrap items-center gap-1.5">
              <span class="font-medium text-slate-500">سکو:</span>
              <span dir="ltr">{{ current.platform }}</span>
              <span>·</span>
              <span dir="ltr">{{ current.keyAlgorithm }}</span>
              @if (current.deviceName) {
                <span>·</span>
                <span>{{ current.deviceName }}</span>
              }
            </p>
            @if (current.status === 'Pending') {
              <p class="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 leading-5 text-amber-800" role="status">
                دستگاه شما ثبت شد و در انتظار تأیید است. مدیر مرکز باید این دستگاه را فعال کند.
                تا فعال‌سازی، ثبت تردد بدون امضای دستگاه انجام می‌شود.
              </p>
            } @else if (current.status === 'Active') {
              <p class="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 leading-5 text-emerald-800" role="status">
                دستگاه فعال است و ثبت تردد با امضای دستگاه انجام می‌شود.
              </p>
            } @else if (current.status === 'Deactivated') {
              <p class="rounded-lg border border-slate-200 bg-white px-2.5 py-2 leading-5 text-slate-600" role="status">
                دستگاه غیرفعال است. برای امضای تردد، مدیر مرکز باید دوباره آن را فعال کند.
              </p>
            } @else {
              <p class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 leading-5 text-rose-700" role="status">
                دسترسی این دستگاه لغو شده است. لطفاً دستگاه را دوباره ثبت کنید.
              </p>
            }
          </div>

          <div class="flex flex-wrap items-center gap-2">
            @if (current.status !== 'Revoked') {
              <button
                type="button"
                (click)="onCheckStatus()"
                [disabled]="checking()"
                class="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {{ checking() ? 'در حال بررسی...' : 'بررسی وضعیت' }}
              </button>
            }
            @if (current.status === 'Revoked') {
              <button
                type="button"
                (click)="onRegister()"
                [disabled]="registering()"
                class="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {{ registering() ? 'در حال ثبت...' : 'ثبت دوباره دستگاه' }}
              </button>
            }
          </div>
        } @else {
          <p class="text-xs leading-6 text-slate-500">
            برای استفاده از ثبت تردد با امضای دستگاه، این دستگاه را ثبت کنید. پس از ثبت، وضعیت
            دستگاه «در انتظار» است و مدیر مرکز باید آن را فعال کند.
          </p>
          <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label class="block flex-1">
              <span class="mb-1 block text-[11px] font-medium text-slate-500">نام دستگاه (اختیاری)</span>
              <input
                type="text"
                [value]="deviceName()"
                (input)="onDeviceNameInput($event)"
                placeholder="مثلاً گوشی کارمند"
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </label>
            <button
              type="button"
              (click)="onRegister()"
              [disabled]="registering()"
              class="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {{ registering() ? 'در حال ثبت دستگاه...' : 'ثبت این دستگاه' }}
            </button>
          </div>
        }

        @if (flow.lastError()) {
          <p class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700" role="alert">
            {{ flow.lastError() }}
          </p>
        }
      </div>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrustedDevicePanelComponent implements OnInit {
  readonly flow = inject(TrustedDeviceFlowService);

  readonly device = this.flow.device;
  readonly registering = this.flow.registering;
  readonly checking = this.flow.checking;
  readonly deviceName = signal('');

  ngOnInit(): void {
    const current = this.device();
    if (current && current.status !== 'Active' && current.status !== 'Revoked') {
      // Check silently whether a manager already activated this device.
      void this.flow.checkStatus(true);
    }
  }

  onDeviceNameInput(event: Event): void {
    this.deviceName.set((event.target as HTMLInputElement).value);
  }

  async onRegister(): Promise<void> {
    if (this.registering()) {
      return;
    }
    try {
      await this.flow.register(this.deviceName());
      this.deviceName.set('');
    } catch {
      // Error message is shown by the flow service.
    }
  }

  async onCheckStatus(): Promise<void> {
    if (this.checking()) {
      return;
    }
    await this.flow.checkStatus();
  }

  statusLabel(status: TrustedDeviceStatus): string {
    switch (status) {
      case 'Pending':
        return 'در انتظار تأیید';
      case 'Active':
        return 'فعال';
      case 'Deactivated':
        return 'غیرفعال';
      case 'Revoked':
        return 'لغو شده';
      default:
        return 'نامشخص';
    }
  }

  statusTone(status: TrustedDeviceStatus): BadgeTone {
    switch (status) {
      case 'Pending':
        return 'warning';
      case 'Active':
        return 'success';
      case 'Deactivated':
        return 'neutral';
      case 'Revoked':
        return 'danger';
      default:
        return 'neutral';
    }
  }
}
