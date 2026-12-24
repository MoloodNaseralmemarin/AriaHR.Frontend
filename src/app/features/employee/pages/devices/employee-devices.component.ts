import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

import { TrustedDeviceService } from '../../services/trusted-device.service';
import {
  MyTrustedDeviceDto,
  MyTrustedDevicesResponseDto,
} from '../../models/my-trusted-devices.models';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { resolveApiErrorMessage } from '../../../../core/http/api-error.util';
import { StatusBadgeComponent, BadgeTone } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';

type DeviceIcon = 'smartphone' | 'tablet' | 'laptop' | 'desktop' | 'unknown';

@Component({
  selector: 'app-employee-devices',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    StatusBadgeComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    PersianDigitsPipe,
  ],
  template: `
    <div class="space-y-5">
      <header class="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-bold text-slate-800">دستگاه‌های من</h1>
          <p class="mt-0.5 text-xs text-slate-500">
            فهرست دستگاه‌های ثبت‌شده برای حضور و غیاب
          </p>
        </div>
        <a
          routerLink="/employee/dashboard"
          class="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          بازگشت به داشبورد
        </a>
      </header>

      <!-- Read-only notice -->
      <div class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium leading-6 text-amber-800">
        این صفحه فقط نمایشی است. برای استفاده از دستگاه جدید، تأیید مدیر مرکز لازم است.
      </div>

      @if (loading()) {
        <app-skeleton-loader variant="card" [count]="3"></app-skeleton-loader>
      } @else if (error()) {
        <app-empty-state
          [title]="'بارگذاری دستگاه‌ها ناموفق بود'"
          [description]="error()!"
          [actionLabel]="'تلاش مجدد'"
          [isError]="true"
          (action)="load()"
        ></app-empty-state>
      } @else if (hasDevices()) {
        <!-- Current device -->
        @if (currentDevice(); as device) {
          <section class="overflow-hidden rounded-2xl border-2 border-blue-200 bg-white shadow-sm">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/60 px-4 py-3.5 sm:px-5">
              <div class="flex items-center gap-2.5">
                <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
                  @switch (iconFor(device)) {
                    @case ('smartphone') {
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18"/></svg>
                    }
                    @case ('tablet') {
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18"/></svg>
                    }
                    @case ('desktop') {
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                    }
                    @default {
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                    }
                  }
                </span>
                <div>
                  <h2 class="text-sm font-bold text-slate-800">دستگاه جاری</h2>
                  <p class="text-[11px] text-slate-500">دستگاه مجاز برای ثبت حضور</p>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <app-status-badge label="دستگاه جاری" tone="info"></app-status-badge>
                <app-status-badge [label]="approvalLabel(device)" [tone]="approvalTone(device)"></app-status-badge>
              </div>
            </div>
            <div class="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5">
              @if (deviceName(device)) {
                <div class="rounded-xl bg-slate-50/80 p-3">
                  <p class="text-[10px] font-medium text-slate-400">نام دستگاه</p>
                  <p class="mt-0.5 text-sm font-semibold text-slate-800">{{ deviceName(device) }}</p>
                </div>
              }
              <div class="rounded-xl bg-slate-50/80 p-3">
                <p class="text-[10px] font-medium text-slate-400">نوع دستگاه</p>
                <p class="mt-0.5 text-sm font-semibold text-slate-800">{{ deviceTypeLabel(device) }}</p>
              </div>
              <div class="rounded-xl bg-slate-50/80 p-3">
                <p class="text-[10px] font-medium text-slate-400">سیستم‌عامل</p>
                <p class="mt-0.5 text-sm font-semibold text-slate-800">{{ osLabel(device) }}</p>
              </div>
              <div class="rounded-xl bg-slate-50/80 p-3">
                <p class="text-[10px] font-medium text-slate-400">مرورگر</p>
                <p class="mt-0.5 text-sm font-semibold text-slate-800">{{ browserLabel(device) }}</p>
              </div>
              @if (registrationDate(device)) {
                <div class="rounded-xl bg-slate-50/80 p-3">
                  <p class="text-[10px] font-medium text-slate-400">تاریخ ثبت</p>
                  <p class="mt-0.5 text-sm font-semibold text-slate-800">{{ registrationDate(device) | persianDigits }}</p>
                </div>
              }
              @if (lastActivity(device)) {
                <div class="rounded-xl bg-slate-50/80 p-3">
                  <p class="text-[10px] font-medium text-slate-400">آخرین فعالیت</p>
                  <p class="mt-0.5 text-sm font-semibold text-slate-800">{{ lastActivity(device) | persianDigits }}</p>
                </div>
              }
              <div class="rounded-xl bg-slate-50/80 p-3">
                <p class="text-[10px] font-medium text-slate-400">وضعیت فعال‌سازی</p>
                <p class="mt-0.5 text-sm font-semibold text-slate-800">{{ activationLabel(device) }}</p>
              </div>
            </div>
          </section>
        }

        <!-- Other active devices -->
        @if (otherActiveDevices().length > 0) {
          <section class="space-y-3">
            <h2 class="text-sm font-bold text-slate-700">سایر دستگاه‌های فعال</h2>
            <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
              @for (device of otherActiveDevices(); track trackId(device)) {
                <article class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5">
                      <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                        @switch (iconFor(device)) {
                          @case ('smartphone') {
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18"/></svg>
                          }
                          @case ('tablet') {
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18"/></svg>
                          }
                          @case ('desktop') {
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                          }
                          @default {
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                          }
                        }
                      </span>
                      <div>
                        <p class="text-sm font-semibold text-slate-800">{{ deviceName(device) || deviceTypeLabel(device) }}</p>
                        <p class="text-[11px] text-slate-500">{{ osLabel(device) }} · {{ browserLabel(device) }}</p>
                      </div>
                    </div>
                    <app-status-badge [label]="approvalLabel(device)" [tone]="approvalTone(device)"></app-status-badge>
                  </div>
                  @if (registrationDate(device)) {
                    <p class="mt-2 text-[11px] text-slate-400">ثبت: {{ registrationDate(device) | persianDigits }}</p>
                  }
                </article>
              }
            </div>
          </section>
        }

        <!-- Pending devices -->
        @if (pendingDevices().length > 0) {
          <section class="space-y-3">
            <h2 class="text-sm font-bold text-slate-700">دستگاه‌های در انتظار تأیید</h2>
            <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
              @for (device of pendingDevices(); track trackId(device)) {
                <article class="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-sm">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5">
                      <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                        @switch (iconFor(device)) {
                          @case ('smartphone') {
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18"/></svg>
                          }
                          @case ('tablet') {
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18"/></svg>
                          }
                          @default {
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                          }
                        }
                      </span>
                      <div>
                        <p class="text-sm font-semibold text-slate-800">{{ deviceName(device) || deviceTypeLabel(device) }}</p>
                        <p class="text-[11px] text-slate-500">{{ osLabel(device) }}</p>
                      </div>
                    </div>
                    <app-status-badge label="در انتظار تأیید" tone="warning"></app-status-badge>
                  </div>
                  <p class="mt-2 text-[11px] text-amber-700">برای استفاده از دستگاه جدید، تأیید مدیر مرکز لازم است.</p>
                </article>
              }
            </div>
          </section>
        }

        <!-- Revoked / history -->
        @if (revokedDevices().length > 0) {
          <section class="space-y-3">
            <h2 class="text-sm font-bold text-slate-700">تاریخچه دستگاه‌ها</h2>
            <div class="space-y-2">
              @for (device of revokedDevices(); track trackId(device)) {
                <article class="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                  <div class="flex items-center gap-2.5">
                    <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                      @switch (iconFor(device)) {
                        @case ('smartphone') {
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18"/></svg>
                        }
                        @case ('tablet') {
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18"/></svg>
                        }
                        @default {
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                        }
                      }
                    </span>
                    <div>
                      <p class="text-sm font-semibold text-slate-800">{{ deviceName(device) || deviceTypeLabel(device) }}</p>
                      <p class="text-[11px] text-slate-500">
                        {{ osLabel(device) }}@if (revocationDate(device)) { · لغو: {{ revocationDate(device) | persianDigits }} }
                      </p>
                    </div>
                  </div>
                  <app-status-badge [label]="approvalLabel(device)" [tone]="approvalTone(device)"></app-status-badge>
                </article>
              }
            </div>
          </section>
        }
      } @else {
        <app-empty-state
          [title]="'دستگاهی ثبت نشده است'"
          [description]="'هنوز دستگاه مورد اعتمادی برای شما ثبت نشده است. در اولین ثبت تردد موفق، دستگاه فعلی به‌صورت خودکار ثبت می‌شود.'"
        ></app-empty-state>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeDevicesComponent implements OnInit {
  private readonly deviceService = inject(TrustedDeviceService);
  private readonly persianDate = inject(PersianDateService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly data = signal<MyTrustedDevicesResponseDto | null>(null);

  readonly currentDevice = computed<MyTrustedDeviceDto | null>(() => {
    const d = this.data();
    if (!d) return null;
    if (d.currentDevice) return d.currentDevice;
    if (d.currentActiveDevice) return d.currentActiveDevice;
    if (d.current) return d.current;
    const list = this.allDevices();
    return list.find((x) => x.isCurrentDevice === true || x.isCurrent === true) ?? null;
  });

  readonly otherActiveDevices = computed<MyTrustedDeviceDto[]>(() => {
    const d = this.data();
    if (!d) return [];
    if (d.otherActiveDevices?.length) return d.otherActiveDevices;
    if (d.otherActiveTrustedDevices?.length) return d.otherActiveTrustedDevices;
    if (d.otherDevices?.length) return d.otherDevices;
    if (d.activeDevices?.length) return d.activeDevices;
    const currentId = this.trackId(this.currentDevice());
    return this.allDevices().filter(
      (x) => this.isActive(x) && this.trackId(x) !== currentId,
    );
  });

  readonly pendingDevices = computed<MyTrustedDeviceDto[]>(() => {
    const d = this.data();
    if (!d) return [];
    if (d.pendingDevices?.length) return d.pendingDevices;
    if (d.pendingApprovalDevices?.length) return d.pendingApprovalDevices;
    if (d.pending?.length) return d.pending;
    return this.allDevices().filter((x) =>
      (x.approvalStatus || '').toLowerCase() === 'pending',
    );
  });

  readonly revokedDevices = computed<MyTrustedDeviceDto[]>(() => {
    const d = this.data();
    if (!d) return [];
    if (d.revokedDevices?.length) return d.revokedDevices;
    if (d.revokedTrustedDevices?.length) return d.revokedTrustedDevices;
    if (d.revoked?.length) return d.revoked;
    return this.allDevices().filter((x) => {
      const s = (x.approvalStatus || '').toLowerCase();
      return s === 'revoked' || s === 'replaced' || s === 'deactivated';
    });
  });

  readonly allDevices = computed<MyTrustedDeviceDto[]>(() => {
    const d = this.data();
    if (!d) return [];
    if (d.devices?.length) return d.devices;
    if (d.myDevices?.length) return d.myDevices;
    if (d.trustedDevices?.length) return d.trustedDevices;
    if (d.items?.length) return d.items;
    return [];
  });

  readonly hasDevices = computed(() => this.allDevices().length > 0);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.deviceService.getMyDevices().subscribe({
      next: (response) => {
        this.data.set(response ?? null);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(resolveApiErrorMessage(err, 'بارگذاری دستگاه‌ها انجام نشد.'));
      },
    });
  }

  trackId(device: MyTrustedDeviceDto | null): string {
    if (!device) return '';
    return String(device.deviceId ?? device.id ?? '');
  }

  iconFor(device: MyTrustedDeviceDto): DeviceIcon {
    const type = (device.deviceType || device.type || '').toLowerCase();
    const os = (device.operatingSystem || device.os || device.platform || '').toLowerCase();
    const name = (device.deviceName || device.displayName || device.name || '').toLowerCase();
    const haystack = `${type} ${os} ${name}`;
    if (haystack.includes('tablet') || haystack.includes('ipad')) return 'tablet';
    if (
      haystack.includes('mobile') ||
      haystack.includes('android') ||
      haystack.includes('ios') ||
      haystack.includes('iphone')
    )
      return 'smartphone';
    if (
      haystack.includes('desktop') ||
      haystack.includes('windows') ||
      haystack.includes('mac') ||
      haystack.includes('linux')
    )
      return 'desktop';
    if (type === 'unknown' && !os) return 'unknown';
    return 'desktop';
  }

  deviceName(device: MyTrustedDeviceDto): string {
    return (device.deviceName || device.displayName || device.name || '').trim();
  }

  deviceTypeLabel(device: MyTrustedDeviceDto): string {
    const type = (device.deviceType || device.type || '').trim();
    switch (type.toLowerCase()) {
      case 'mobile':
        return 'موبایل';
      case 'tablet':
        return 'تبلت';
      case 'desktop':
        return 'دسکتاپ';
      default:
        return type || 'نامشخص';
    }
  }

  osLabel(device: MyTrustedDeviceDto): string {
    const os = (device.operatingSystem || device.os || device.platform || '').trim();
    const version = (device.operatingSystemVersion || device.osVersion || '').trim();
    if (!os) return 'نامشخص';
    return version ? `${os} ${version}` : os;
  }

  browserLabel(device: MyTrustedDeviceDto): string {
    const browser = (device.browser || device.browserName || '').trim();
    const version = (device.browserVersion || '').trim();
    if (!browser) return 'نامشخص';
    return version ? `${browser} ${version}` : browser;
  }

  registrationDate(device: MyTrustedDeviceDto): string {
    const value =
      device.registrationDate || device.registeredAt || device.createdAt || null;
    return value ? this.persianDate.toJalaliString(value, 'persian', 'YYYY-MM-DD') : '';
  }

  lastActivity(device: MyTrustedDeviceDto): string {
    const value =
      device.lastActivityDate || device.lastSeenAt || device.lastActivityAt || null;
    if (!value) return '';
    return this.persianDate.formatJalaliDateTime(value, 'persian');
  }

  revocationDate(device: MyTrustedDeviceDto): string {
    const value = device.revocationDate || device.revokedAt || null;
    return value ? this.persianDate.toJalaliString(value, 'persian', 'YYYY-MM-DD') : '';
  }

  approvalLabel(device: MyTrustedDeviceDto): string {
    const status = (device.approvalStatus || '').trim();
    switch (status) {
      case 'Approved':
        return 'تأیید شده';
      case 'Pending':
        return 'در انتظار تأیید';
      case 'Revoked':
        return 'لغو شده';
      case 'Replaced':
        return 'جایگزین شده';
      case 'Deactivated':
        return 'غیرفعال';
      default:
        return 'نامشخص';
    }
  }

  approvalTone(device: MyTrustedDeviceDto): BadgeTone {
    const status = (device.approvalStatus || '').trim();
    switch (status) {
      case 'Approved':
        return 'success';
      case 'Pending':
        return 'warning';
      case 'Revoked':
      case 'Replaced':
        return 'danger';
      default:
        return 'neutral';
    }
  }

  activationLabel(device: MyTrustedDeviceDto): string {
    if (device.isActive) return 'فعال';
    const status = (device.activationStatus || device.status || '').trim();
    return status === 'Active' ? 'فعال' : 'غیرفعال';
  }

  isActive(device: MyTrustedDeviceDto): boolean {
    if (typeof device.isActive === 'boolean') return device.isActive;
    return (device.activationStatus || device.status || '').toLowerCase() === 'active';
  }
}
