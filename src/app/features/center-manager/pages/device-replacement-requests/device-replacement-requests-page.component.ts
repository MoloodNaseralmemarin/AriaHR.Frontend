import { ChangeDetectionStrategy, Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { AuthService } from '../../../../core/auth/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { resolveApiErrorMessage } from '../../../../core/http/api-error.util';
import { DeviceReplacementService } from '../../../employee/services/device-replacement.service';
import { EmployeeService } from '../../../employees/services/employee.service';
import {
  DeviceReplacementRequestDto,
  DeviceReplacementRequestStatus,
} from '../../../employee/models/device-replacement.models';
import { EmployeeResponseDto } from '../../../employees/models/employee-response.dto';
import { StatusBadgeComponent, BadgeTone } from '../../../../shared/components/status-badge/status-badge.component';

interface EmployeeInfo {
  name: string;
  imageUrl: string | null;
}

@Component({
  selector: 'app-device-replacement-requests-page',
  standalone: true,
  imports: [CommonModule, FormsModule, StatusBadgeComponent],
  template: `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-bold text-slate-900 sm:text-2xl">درخواست‌های تغییر دستگاه</h1>
          <p class="mt-1 text-xs text-slate-500 sm:text-sm">بررسی، تأیید یا رد درخواست‌های کارمندان</p>
        </div>
        <button
          type="button"
          (click)="load()"
          [disabled]="loading()"
          class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
        >
          به‌روزرسانی
        </button>
      </div>

      @if (loading()) {
        <div class="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">در حال بارگذاری...</div>
      }

      @if (!loading() && requests().length === 0) {
        <div class="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">درخواستی یافت نشد.</div>
      }

      @if (errorMessage()) {
        <p class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{{ errorMessage() }}</p>
      }

      @if (resultMessage()) {
        <p class="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700">{{ resultMessage() }}</p>
      }

      <!-- Desktop table -->
      @if (!loading() && requests().length > 0) {
        <div class="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table class="min-w-full text-xs text-slate-600">
            <thead class="bg-slate-50 text-slate-500">
              <tr>
                <th class="px-4 py-3 text-right font-medium">کارمند</th>
                <th class="px-4 py-3 text-right font-medium">دستگاه درخواستی</th>
                <th class="px-4 py-3 text-right font-medium">دستگاه قبلی</th>
                <th class="px-4 py-3 text-right font-medium">دلیل</th>
                <th class="px-4 py-3 text-right font-medium">تاریخ ثبت</th>
                <th class="px-4 py-3 text-right font-medium">وضعیت</th>
                <th class="px-4 py-3 text-right font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody>
              @for (r of requests(); track r.id) {
                <tr class="border-t border-slate-100">
                  <td class="px-4 py-3">
                    <div class="flex items-center gap-2">
                      @if (profileUrl(r.employeeId); as url) {
                        <img [src]="url" alt="" class="h-8 w-8 rounded-full object-cover" />
                      } @else {
                        <div class="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-500">
                          {{ employeeInitial(r.employeeId) }}
                        </div>
                      }
                      <span class="font-medium text-slate-700">{{ employeeName(r.employeeId) }}</span>
                    </div>
                  </td>
                  <td class="px-4 py-3"><bdi dir="ltr" class="font-mono text-[10px]">{{ r.newDeviceId || '—' }}</bdi></td>
                  <td class="px-4 py-3"><bdi dir="ltr" class="font-mono text-[10px]">{{ r.oldTrustedDeviceId || '—' }}</bdi></td>
                  <td class="px-4 py-3">{{ r.replacementReason }}</td>
                  <td class="px-4 py-3">{{ formatDate(r.createdAtUtc) }}</td>
                  <td class="px-4 py-3">
                    <app-status-badge [label]="statusLabel(r.status)" [tone]="statusTone(r.status)"></app-status-badge>
                  </td>
                  <td class="px-4 py-3">
                    <div class="flex flex-wrap gap-2">
                      <button type="button" (click)="openDetails(r)" class="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">جزئیات</button>
                      @if (isPendingStatus(r.status)) {
                        <button
                          type="button"
                          (click)="requestApprove(r)"
                          [disabled]="processingId() === r.id"
                          class="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >تأیید</button>
                        <button
                          type="button"
                          (click)="startReject(r)"
                          [disabled]="processingId() === r.id"
                          class="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                        >رد</button>
                      }
                    </div>
                    @if (rejectingId() === r.id) {
                      <div class="mt-2 space-y-2">
                        <input
                          type="text"
                          [(ngModel)]="rejectionReason"
                          placeholder="دلیل رد (الزامی)"
                          class="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                        />
                        <div class="flex gap-2">
                          <button
                            type="button"
                            (click)="confirmReject(r)"
                            [disabled]="processingId() === r.id || !rejectionReason.trim()"
                            class="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                          >ثبت رد</button>
                          <button type="button" (click)="cancelReject()" class="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">انصراف</button>
                        </div>
                      </div>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <!-- Mobile cards -->
        <div class="md:hidden space-y-3">
          @for (r of requests(); track r.id) {
            <article class="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <div class="flex items-center gap-3">
                @if (profileUrl(r.employeeId); as url) {
                  <img [src]="url" alt="" class="h-10 w-10 rounded-full object-cover" />
                } @else {
                  <div class="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-500">
                    {{ employeeInitial(r.employeeId) }}
                  </div>
                }
                <div class="min-w-0">
                  <p class="text-sm font-bold text-slate-800 truncate">{{ employeeName(r.employeeId) }}</p>
                  <p class="text-[11px] text-slate-400">{{ formatDate(r.createdAtUtc) }}</p>
                </div>
                <app-status-badge [label]="statusLabel(r.status)" [tone]="statusTone(r.status)"></app-status-badge>
              </div>

              <div class="text-xs text-slate-600 space-y-1">
                <p><span class="font-medium">دستگاه درخواستی:</span> <bdi dir="ltr" class="font-mono text-[10px]">{{ r.newDeviceId || '—' }}</bdi></p>
                <p><span class="font-medium">دستگاه قبلی:</span> <bdi dir="ltr" class="font-mono text-[10px]">{{ r.oldTrustedDeviceId || '—' }}</bdi></p>
                <p><span class="font-medium">دلیل:</span> {{ r.replacementReason }}</p>
                @if (r.rejectionReason) {
                  <p><span class="font-medium">دلیل رد:</span> {{ r.rejectionReason }}</p>
                }
              </div>

              <div class="flex flex-wrap gap-2 pt-1">
                <button type="button" (click)="openDetails(r)" class="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">جزئیات</button>
                @if (isPendingStatus(r.status)) {
                  <button
                    type="button"
                    (click)="requestApprove(r)"
                    [disabled]="processingId() === r.id"
                    class="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >تأیید</button>
                  <button
                    type="button"
                    (click)="startReject(r)"
                    [disabled]="processingId() === r.id"
                    class="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                  >رد</button>
                }
              </div>

              @if (rejectingId() === r.id) {
                <div class="space-y-2 pt-1">
                  <input
                    type="text"
                    [(ngModel)]="rejectionReason"
                    placeholder="دلیل رد (الزامی)"
                    class="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <div class="flex gap-2">
                    <button
                      type="button"
                      (click)="confirmReject(r)"
                      [disabled]="processingId() === r.id || !rejectionReason.trim()"
                      class="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >ثبت رد</button>
                    <button type="button" (click)="cancelReject()" class="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">انصراف</button>
                  </div>
                </div>
              }
            </article>
          }
        </div>
      }

      <!-- Approve confirmation modal -->
      @if (pendingApprove(); as r) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" (click)="cancelApprove()">
          <div class="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" (click)="$event.stopPropagation()">
            <h3 class="text-base font-bold text-slate-800">تأیید درخواست تغییر دستگاه</h3>
            <p class="mt-2 text-xs leading-6 text-slate-600">
              با تأیید این درخواست، دستگاه قبلی کارمند در سامانه سازمان غیرفعال شده و دستگاه جدید جایگزین آن می‌شود.
              تأیید درخواست سازمانی به معنای تکمیل ثبت رمزنگاری دستگاه جدید در سامانه هویت نیست.
            </p>
            <div class="mt-4 flex justify-end gap-2">
              <button type="button" (click)="cancelApprove()" class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">انصراف</button>
              <button
                type="button"
                (click)="confirmApprove()"
                [disabled]="processingId() === r.id"
                class="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >{{ processingId() === r.id ? 'در حال تأیید...' : 'تأیید' }}</button>
            </div>
          </div>
        </div>
      }

      <!-- Details modal -->
      @if (detail(); as d) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" (click)="closeDetails()">
          <div class="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl" (click)="$event.stopPropagation()">
            <div class="flex items-center justify-between">
              <h3 class="text-base font-bold text-slate-800">جزئیات درخواست</h3>
              <button type="button" (click)="closeDetails()" class="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <div class="mt-3 space-y-2 text-xs text-slate-600">
              <p><span class="font-medium">کارمند:</span> {{ employeeName(d.employeeId) }}</p>
              <p><span class="font-medium">شناسه درخواست:</span> <bdi dir="ltr" class="font-mono text-[10px]">{{ d.id }}</bdi></p>
              <p><span class="font-medium">دستگاه درخواستی:</span> <bdi dir="ltr" class="font-mono text-[10px]">{{ d.newDeviceId || '—' }}</bdi></p>
              <p><span class="font-medium">دستگاه قبلی:</span> <bdi dir="ltr" class="font-mono text-[10px]">{{ d.oldTrustedDeviceId || '—' }}</bdi></p>
              <p><span class="font-medium">دلیل:</span> {{ d.replacementReason }}</p>
              @if (d.rejectionReason) {
                <p><span class="font-medium">دلیل رد:</span> {{ d.rejectionReason }}</p>
              }
              <p><span class="font-medium">وضعیت:</span> {{ statusLabel(d.status) }}</p>
              <p><span class="font-medium">تاریخ ثبت:</span> {{ formatDate(d.createdAtUtc) }}</p>
              @if (d.approvedAtUtc) {
                <p><span class="font-medium">تاریخ تأیید:</span> {{ formatDate(d.approvedAtUtc) }}</p>
              }
              @if (d.rejectedAtUtc) {
                <p><span class="font-medium">تاریخ رد:</span> {{ formatDate(d.rejectedAtUtc) }}</p>
              }
              @if (d.cancelledAtUtc) {
                <p><span class="font-medium">تاریخ لغو:</span> {{ formatDate(d.cancelledAtUtc) }}</p>
              }
            </div>
            <div class="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              اطلاعات رمزنگاری دستگاه (کلید عمومی، اثر انگشت، شناسه رمزنگاری) در این بخش نمایش داده نمی‌شود.
            </div>
          </div>
        </div>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceReplacementRequestsPageComponent implements OnInit {
  private readonly replacementService = inject(DeviceReplacementService);
  private readonly employeeService = inject(EmployeeService);
  private readonly authService = inject(AuthService);
  private readonly notifications = inject(NotificationService);
  private readonly persianDate = inject(PersianDateService);

  readonly requests = signal<DeviceReplacementRequestDto[]>([]);
  readonly loading = signal(true);
  readonly processingId = signal<string | null>(null);
  readonly rejectingId = signal<string | null>(null);
  readonly pendingApprove = signal<DeviceReplacementRequestDto | null>(null);
  readonly detail = signal<DeviceReplacementRequestDto | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly resultMessage = signal<string | null>(null);
  rejectionReason = '';

  private employees = signal<EmployeeResponseDto[]>([]);
  private imageUrls = signal<Map<string, string>>(new Map());

  ngOnInit(): void {
    this.loadEmployees();
    this.load();
  }

  loadEmployees(): void {
    this.employeeService.getEmployees().subscribe({
      next: (list) => {
        this.employees.set(list ?? []);
        this.loadImages(list ?? []);
      },
      error: () => this.employees.set([]),
    });
  }

  loadImages(employees: EmployeeResponseDto[]): void {
    const current = new Map(this.imageUrls());
    this.imageUrls.set(current);
    employees.forEach((emp) => {
      if (!emp.profileImageUrl) return;
      this.employeeService.getProfileImage(emp.id).subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          this.imageUrls.update((m) => {
            const next = new Map(m);
            const prev = next.get(emp.id);
            if (prev) URL.revokeObjectURL(prev);
            next.set(emp.id, url);
            return next;
          });
        },
        error: () => {},
      });
    });
  }

  load(): void {
    const role = this.authService.getUserRole();
    if (role !== 'CenterManager' && role !== 'SystemAdmin') {
      this.loading.set(false);
      this.errorMessage.set('شما دسترسی لازم برای مشاهده این درخواست‌ها را ندارید.');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set(null);
    this.resultMessage.set(null);
    this.replacementService.getPending().subscribe({
      next: (list) => {
        this.requests.set(list ?? []);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.errorMessage.set(resolveApiErrorMessage(error, 'بارگذاری درخواست‌ها انجام نشد.'));
      },
    });
  }

  employeeName(employeeId: string): string {
    const emp = this.employees().find((e) => e.id === employeeId);
    if (!emp) return employeeId;
    return `${emp.firstName} ${emp.lastName}`.trim() || employeeId;
  }

  employeeInitial(employeeId: string): string {
    const name = this.employeeName(employeeId);
    return name ? name.charAt(0) : 'ک';
  }

  profileUrl(employeeId: string): string | null {
    return this.imageUrls().get(employeeId) ?? null;
  }

  formatDate(value: string | null | undefined): string {
    return this.persianDate.toJalaliString(value, 'persian', 'YYYY-MM-DD') || (value ?? '');
  }

  isPendingStatus(status: unknown): boolean {
    if (typeof status === 'number') return status === 0;
    return String(status).toLowerCase() === 'pending' || String(status) === '0';
  }

  statusLabel(status: unknown): string {
    switch (status) {
      case 'Pending':
      case 0:
        return 'در انتظار تأیید مدیر مرکز';
      case 'Approved':
      case 1:
        return 'تأیید شده';
      case 'Rejected':
      case 2:
        return 'رد شده';
      case 'Cancelled':
      case 3:
        return 'لغو شده';
      default:
        return 'نامشخص';
    }
  }

  statusTone(status: unknown): BadgeTone {
    switch (status) {
      case 'Pending':
      case 0:
        return 'warning';
      case 'Approved':
      case 1:
        return 'success';
      case 'Rejected':
      case 2:
        return 'danger';
      case 'Cancelled':
      case 3:
        return 'neutral';
      default:
        return 'neutral';
    }
  }

  requestApprove(r: DeviceReplacementRequestDto): void {
    if (this.processingId()) return;
    this.pendingApprove.set(r);
  }

  cancelApprove(): void {
    if (this.processingId()) return;
    this.pendingApprove.set(null);
  }

  confirmApprove(): void {
    const r = this.pendingApprove();
    if (!r || this.processingId()) return;
    this.processingId.set(r.id);
    this.errorMessage.set(null);
    this.replacementService.approve(r.id, r.newDeviceId).subscribe({
      next: (updated) => {
        this.requests.set(this.requests().filter((item) => item.id !== r.id));
        this.pendingApprove.set(null);
        this.processingId.set(null);
        this.resultMessage.set('درخواست در سامانه سازمان تأیید شد. تکمیل ثبت رمزنگاری دستگاه جدید برای ثبت تردد باید جداگانه انجام شود.');
        this.notifications.showSuccess('درخواست تأیید شد.');
      },
      error: (error) => {
        this.processingId.set(null);
        this.pendingApprove.set(null);
        this.errorMessage.set(resolveApiErrorMessage(error, 'تأیید درخواست انجام نشد.'));
      },
    });
  }

  startReject(r: DeviceReplacementRequestDto): void {
    this.rejectingId.set(r.id);
    this.rejectionReason = '';
  }

  cancelReject(): void {
    this.rejectingId.set(null);
    this.rejectionReason = '';
  }

  confirmReject(r: DeviceReplacementRequestDto): void {
    if (this.processingId() || !this.rejectionReason.trim()) return;
    this.processingId.set(r.id);
    this.errorMessage.set(null);
    this.replacementService.reject(r.id, this.rejectionReason.trim()).subscribe({
      next: () => {
        this.requests.set(this.requests().filter((item) => item.id !== r.id));
        this.processingId.set(null);
        this.rejectingId.set(null);
        this.rejectionReason = '';
        this.notifications.showSuccess('درخواست رد شد.');
      },
      error: (error) => {
        this.processingId.set(null);
        this.errorMessage.set(resolveApiErrorMessage(error, 'رد درخواست انجام نشد.'));
      },
    });
  }

  openDetails(r: DeviceReplacementRequestDto): void {
    this.replacementService.getDetails(r.id).subscribe({
      next: (d) => this.detail.set(d),
      error: (error) => this.errorMessage.set(resolveApiErrorMessage(error, 'بارگذاری جزئیات انجام نشد.')),
    });
  }

  closeDetails(): void {
    this.detail.set(null);
  }
}
