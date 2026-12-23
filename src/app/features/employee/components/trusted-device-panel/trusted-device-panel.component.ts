import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

import { StatusBadgeComponent, BadgeTone } from '../../../../shared/components/status-badge/status-badge.component';
import { TrustedDeviceFlowService } from '../../services/trusted-device-flow.service';
import { TrustedDeviceStatus } from '../../models/trusted-device.models';

/**
 * Read-only card showing the device identity used for attendance signing.
 *
 * Device registration is automatic on the first successful check-in; there is
 * no manager approval step for the initial device.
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
            </p>
            <p class="flex flex-wrap items-center gap-1.5">
              <span class="font-medium text-slate-500">تاریخ ثبت:</span>
              <span dir="ltr">{{ current.createdAtUtc }}</span>
            </p>
            <p class="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-emerald-800 leading-5" role="status">
              {{ current.status === 'Active' ? 'این دستگاه در این مرورگر ثبت شده است. تأیید نهایی دستگاه توسط سرور انجام می‌شود.' : 'این دستگاه در این مرورگر ثبت نشده یا لغو شده است.' }}
            </p>
          </div>
        } @else {
          <p class="text-xs leading-6 text-slate-500">
            دستگاه در اولین ثبت تردد موفق به صورت خودکار ثبت می‌شود.
          </p>
        }
      </div>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrustedDevicePanelComponent {
  readonly flow = inject(TrustedDeviceFlowService);
  readonly device = this.flow.device;

  statusLabel(status: TrustedDeviceStatus): string {
    switch (status) {
      case 'Active':
        return 'فعال';
      case 'Revoked':
        return 'لغو شده';
      default:
        return 'نامشخص';
    }
  }

  statusTone(status: TrustedDeviceStatus): BadgeTone {
    switch (status) {
      case 'Active':
        return 'success';
      case 'Revoked':
        return 'danger';
      default:
        return 'neutral';
    }
  }
}
