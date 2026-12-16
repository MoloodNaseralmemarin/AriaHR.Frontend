import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpContext } from '@angular/common/http';
import { finalize } from 'rxjs';

import { StatusBadgeComponent, BadgeTone } from '../../../../shared/components/status-badge/status-badge.component';
import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
import { NotificationService } from '../../../../core/services/notification.service';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';
import { resolveApiErrorMessage } from '../../../../core/http/api-error.util';
import { TrustedDeviceService } from '../../../employee/services/trusted-device.service';
import { TrustedDeviceStatus } from '../../../employee/models/trusted-device.models';

type ManagerDeviceAction = 'activate' | 'deactivate' | 'revoke';

interface PendingAction {
  action: ManagerDeviceAction;
  deviceId: string;
}

const STATUS_OPTIONS: { value: TrustedDeviceStatus; label: string }[] = [
  { value: 'Pending', label: 'در انتظار تأیید' },
  { value: 'Active', label: 'فعال' },
  { value: 'Deactivated', label: 'غیرفعال' },
  { value: 'Revoked', label: 'لغو شده' },
];

/**
 * Center-manager trusted-device actions by device id.
 *
 * The backend has no list endpoint, so the manager enters the device id and
 * picks its current status. Only valid actions for that status are shown:
 * Pending -> Activate / Revoke, Active -> Deactivate / Revoke,
 * Deactivated -> Activate / Revoke, Revoked -> no actions.
 */
@Component({
  selector: 'app-trusted-device-manager',
  standalone: true,
  imports: [CommonModule, StatusBadgeComponent, DeleteConfirmationComponent],
  template: `
    <section class="mb-5 overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div class="border-b border-slate-100 px-4 py-3.5 sm:px-5">
        <h2 class="text-sm font-bold text-slate-800">مدیریت دستگاه مورد اعتماد</h2>
        <p class="mt-0.5 text-[11px] text-slate-400">
          فعال‌سازی، غیرفعال‌سازی یا لغو دستگاه کارمند با شناسه دستگاه
        </p>
      </div>

      <div class="space-y-3 p-4 sm:p-5">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="block">
            <span class="mb-1 block text-xs font-medium text-slate-500">شناسه دستگاه</span>
            <input
              type="text"
              dir="ltr"
              [value]="deviceId()"
              (input)="onDeviceIdInput($event)"
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs text-slate-700 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </label>

          <label class="block">
            <span class="mb-1 block text-xs font-medium text-slate-500">وضعیت فعلی دستگاه</span>
            <select
              [value]="status()"
              (change)="onStatusChange($event)"
              class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
            >
              @for (option of statusOptions; track option.value) {
                <option [value]="option.value">{{ option.label }}</option>
              }
            </select>
          </label>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50/80 px-3 py-2.5">
          <span class="flex items-center gap-2 text-xs text-slate-500">
            وضعیت نمایش‌داده‌شده:
            <app-status-badge [label]="statusLabel(status())" [tone]="statusTone(status())"></app-status-badge>
          </span>

          <div class="flex flex-wrap items-center gap-2">
            @if (allowedActions().length === 0) {
              <span class="text-[11px] text-slate-400">برای دستگاه لغوشده عملیاتی وجود ندارد.</span>
            }
            @for (action of allowedActions(); track action) {
              <button
                type="button"
                (click)="requestAction(action)"
                [class]="actionButtonClass(action)"
              >
                {{ actionLabel(action) }}
              </button>
            }
          </div>
        </div>

        @if (errorMessage()) {
          <p class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700" role="alert">
            {{ errorMessage() }}
          </p>
        }
      </div>

      @if (pendingAction(); as pending) {
        <app-delete-confirmation
          [title]="confirmTitle(pending.action)"
          [description]="confirmDescription(pending.action, pending.deviceId)"
          [confirmText]="actionLabel(pending.action)"
          [tone]="pending.action === 'activate' ? 'primary' : 'danger'"
          [busy]="busy()"
          [reasonLabel]="pending.action === 'activate' ? '' : 'دلیل (اختیاری)'"
          reasonPlaceholder="دلیل این عملیات را وارد کنید"
          (confirm)="onConfirmAction($event)"
          (cancel)="onCancelAction()"
        ></app-delete-confirmation>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrustedDeviceManagerComponent {
  private readonly trustedDeviceService = inject(TrustedDeviceService);
  private readonly notifications = inject(NotificationService);

  readonly statusOptions = STATUS_OPTIONS;
  readonly deviceId = signal('');
  readonly status = signal<TrustedDeviceStatus>('Pending');
  readonly busy = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly pendingAction = signal<PendingAction | null>(null);

  readonly allowedActions = computed<ManagerDeviceAction[]>(() => {
    switch (this.status()) {
      case 'Pending':
        return ['activate', 'revoke'];
      case 'Active':
        return ['deactivate', 'revoke'];
      case 'Deactivated':
        return ['activate', 'revoke'];
      case 'Revoked':
      default:
        return [];
    }
  });

  onDeviceIdInput(event: Event): void {
    this.deviceId.set((event.target as HTMLInputElement).value.trim());
    this.errorMessage.set(null);
  }

  onStatusChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as TrustedDeviceStatus;
    if (STATUS_OPTIONS.some((option) => option.value === value)) {
      this.status.set(value);
    }
  }

  requestAction(action: ManagerDeviceAction): void {
    const id = this.deviceId().trim();
    if (!id) {
      this.errorMessage.set('شناسه دستگاه را وارد کنید.');
      return;
    }
    if (!this.allowedActions().includes(action)) {
      return;
    }
    this.errorMessage.set(null);
    this.pendingAction.set({ action, deviceId: id });
  }

  onCancelAction(): void {
    if (this.busy()) {
      return;
    }
    this.pendingAction.set(null);
  }

  onConfirmAction(reason?: string): void {
    const pending = this.pendingAction();
    if (!pending || this.busy()) {
      return;
    }

    this.busy.set(true);
    this.errorMessage.set(null);
    const context = new HttpContext().set(SILENT_API_ERROR, true);
    const trimmedReason = reason?.trim() || undefined;

    const request$ =
      pending.action === 'activate'
        ? this.trustedDeviceService.activate(pending.deviceId, context)
        : pending.action === 'deactivate'
          ? this.trustedDeviceService.deactivate(pending.deviceId, trimmedReason, context)
          : this.trustedDeviceService.revoke(pending.deviceId, trimmedReason, context);

    request$.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        const nextStatus: TrustedDeviceStatus =
          pending.action === 'activate'
            ? 'Active'
            : pending.action === 'deactivate'
              ? 'Deactivated'
              : 'Revoked';
        this.status.set(nextStatus);
        this.pendingAction.set(null);
        this.notifications.showSuccess(`${this.actionLabel(pending.action)} دستگاه انجام شد.`);
      },
      error: (error) => {
        this.pendingAction.set(null);
        this.errorMessage.set(
          resolveApiErrorMessage(error, 'عملیات روی دستگاه انجام نشد. دوباره تلاش کنید.'),
        );
      },
    });
  }

  actionLabel(action: ManagerDeviceAction): string {
    switch (action) {
      case 'activate':
        return 'فعال‌سازی';
      case 'deactivate':
        return 'غیرفعال‌سازی';
      case 'revoke':
        return 'لغو دستگاه';
    }
  }

  actionButtonClass(action: ManagerDeviceAction): string {
    const base =
      'rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';
    if (action === 'activate') {
      return `${base} bg-emerald-600 text-white hover:bg-emerald-700`;
    }
    if (action === 'deactivate') {
      return `${base} bg-amber-600 text-white hover:bg-amber-700`;
    }
    return `${base} bg-rose-600 text-white hover:bg-rose-700`;
  }

  confirmTitle(action: ManagerDeviceAction): string {
    switch (action) {
      case 'activate':
        return 'فعال‌سازی دستگاه';
      case 'deactivate':
        return 'غیرفعال‌سازی دستگاه';
      case 'revoke':
        return 'لغو دستگاه';
    }
  }

  confirmDescription(action: ManagerDeviceAction, deviceId: string): string {
    const tail = `شناسه دستگاه: ${deviceId}`;
    switch (action) {
      case 'activate':
        return `آیا از فعال‌سازی این دستگاه مطمئن هستید؟ ${tail}`;
      case 'deactivate':
        return `با غیرفعال‌سازی، ثبت تردد با امضای این دستگاه متوقف می‌شود. ${tail}`;
      case 'revoke':
        return `لغو دائمی است و کارمند باید دستگاه را دوباره ثبت کند. ${tail}`;
    }
  }

  statusLabel(status: TrustedDeviceStatus): string {
    return STATUS_OPTIONS.find((option) => option.value === status)?.label ?? 'نامشخص';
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
