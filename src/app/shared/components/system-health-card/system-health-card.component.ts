import { ChangeDetectionStrategy, Component, Input, OnInit, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';

import { PersianDateService } from '../../../core/services/persian-date.service';
import { SystemHealthService } from '../../../core/services/system-health.service';
import { toPersianDigits } from '../../utils/mobile-number.util';
import { SkeletonLoaderComponent } from '../skeleton-loader/skeleton-loader.component';

/**
 * Shared "Technical Specifications & System Health" card for the Settings page of
 * all three dashboards. Version, build time and environment come from real build
 * metadata; the API status comes from a live probe. Nothing here is simulated:
 * a missing value is rendered as "نامشخص" and an unsupported check as "در دسترس نیست".
 */
@Component({
  selector: 'app-system-health-card',
  standalone: true,
  imports: [CommonModule, SkeletonLoaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
      <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div class="flex items-center gap-3">
          <div
            class="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-lg text-indigo-600"
            aria-hidden="true"
          >
            ⚙️
          </div>
          <div>
            <h2 class="text-base font-bold text-slate-900">{{ title }}</h2>
            <p class="mt-0.5 text-xs text-slate-500">{{ subtitle }}</p>
          </div>
        </div>

        <button
          type="button"
          (click)="refresh()"
          [disabled]="isChecking()"
          aria-label="بررسی مجدد وضعیت سامانه"
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg
            [class.animate-spin]="isChecking()"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M21 12a9 9 0 1 1-3-6.7" />
            <polyline points="21 3 21 9 15 9" />
          </svg>
          <span>{{ isChecking() ? 'در حال بررسی…' : 'بررسی مجدد' }}</span>
        </button>
      </div>

      <div class="mt-5 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
        <!-- Deployed version -->
        <div class="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span class="mb-1 block font-medium text-slate-500">نسخه اپلیکیشن</span>
          @if (buildInfoState() === 'loading') {
            <app-skeleton-loader width="90px" height="20px"></app-skeleton-loader>
          } @else if (buildInfo(); as info) {
            <strong class="block font-mono text-sm font-bold text-slate-900" dir="ltr">
              v{{ info.version }}
            </strong>
            @if (info.commit) {
              <span class="mt-1 block truncate font-mono text-[11px] text-slate-500" dir="ltr">
                commit {{ info.commit }}
              </span>
            }
          } @else {
            <strong class="text-sm font-bold text-slate-500">نامشخص</strong>
            <span class="mt-1 block text-[11px] text-slate-400">
              اطلاعات ساخت همراه این نسخه منتشر نشده است.
            </span>
          }
        </div>

        <!-- Runtime environment -->
        <div class="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span class="mb-1 block font-medium text-slate-500">محیط اجرا</span>
          <span
            class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold"
            [ngClass]="
              isProduction()
                ? 'border-sky-100 bg-sky-50 text-sky-700'
                : 'border-amber-100 bg-amber-50 text-amber-700'
            "
          >
            {{ environmentLabel() }}
          </span>
          <span class="mt-1 block text-[11px] text-slate-400">بر اساس تنظیمات ساخت</span>
        </div>

        <!-- Build / deployment time -->
        <div class="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span class="mb-1 block font-medium text-slate-500">زمان ساخت نسخه</span>
          @if (buildInfoState() === 'loading') {
            <app-skeleton-loader width="120px" height="20px"></app-skeleton-loader>
          } @else if (buildTimeLabel(); as label) {
            <strong class="block text-sm font-bold text-slate-900">{{ label }}</strong>
          } @else {
            <strong class="text-sm font-bold text-slate-500">نامشخص</strong>
          }
        </div>

        <!-- API connectivity -->
        <div class="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span class="mb-1 block font-medium text-slate-500">وضعیت ارتباط با سرور (API)</span>
          <span
            class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold"
            [ngClass]="apiBadgeClasses()"
            role="status"
            aria-live="polite"
          >
            @if (apiState() === 'loading') {
              <svg
                class="animate-spin"
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" stroke-opacity="0.25" />
                <path d="M21 12a9 9 0 0 0-9-9" />
              </svg>
            } @else {
              <span class="h-2 w-2 rounded-full" [ngClass]="apiDotClass()" aria-hidden="true"></span>
            }
            {{ apiStatusLabel() }}
          </span>
          @if (apiNote(); as note) {
            <span class="mt-1 block text-[11px] text-slate-400">{{ note }}</span>
          }
        </div>

        <!-- Database connectivity: not exposed by the API -->
        <div class="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span class="mb-1 block font-medium text-slate-500">وضعیت پایگاه داده</span>
          <span
            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-500"
          >
            <span class="h-2 w-2 rounded-full bg-slate-300" aria-hidden="true"></span>
            در دسترس نیست
          </span>
          <span class="mt-1 block text-[11px] text-slate-400">
            سرویس سلامت پایگاه داده از طریق API منتشر نمی‌شود.
          </span>
        </div>

        <!-- Last health check -->
        <div class="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span class="mb-1 block font-medium text-slate-500">آخرین بررسی سلامت</span>
          @if (lastCheckedLabel(); as label) {
            <strong class="block text-sm font-bold text-slate-900">{{ label }}</strong>
          } @else {
            <strong class="text-sm font-bold text-slate-500">—</strong>
          }
        </div>
      </div>
    </section>
  `,
})
export class SystemHealthCardComponent implements OnInit {
  @Input() title = 'مشخصات فنی و سلامت سامانه';
  @Input() subtitle = 'نسخه استقرار یافته، محیط اجرا و وضعیت واقعی سرویس‌ها';

  private readonly health = inject(SystemHealthService);
  private readonly persianDate = inject(PersianDateService);

  readonly buildInfo = this.health.buildInfo;
  readonly buildInfoState = this.health.buildInfoState;
  readonly apiState = this.health.apiState;
  readonly apiLatencyMs = this.health.apiLatencyMs;
  readonly isChecking = this.health.isChecking;
  readonly isProduction = this.health.isProduction;
  readonly environmentLabel = this.health.environmentLabel;

  readonly buildTimeLabel = computed(() => this.formatDateTime(this.buildInfo()?.buildTime ?? null));

  readonly lastCheckedLabel = computed(() => {
    const checkedAt = this.health.lastCheckedAt();
    return checkedAt ? this.formatDateTime(checkedAt.toISOString(), false) : null;
  });

  readonly apiStatusLabel = computed(() => {
    switch (this.apiState()) {
      case 'loading':
        return 'در حال بررسی…';
      case 'online':
        return 'متصل';
      case 'degraded':
        return 'پاسخ نامعتبر';
      case 'offline':
        return 'قطع';
      default:
        return 'نامشخص';
    }
  });

  readonly apiBadgeClasses = computed(() => {
    switch (this.apiState()) {
      case 'online':
        return 'border-emerald-100 bg-emerald-50 text-emerald-700';
      case 'degraded':
        return 'border-amber-100 bg-amber-50 text-amber-700';
      case 'offline':
        return 'border-rose-100 bg-rose-50 text-rose-700';
      default:
        return 'border-slate-200 bg-white text-slate-500';
    }
  });

  readonly apiDotClass = computed(() => {
    switch (this.apiState()) {
      case 'online':
        return 'bg-emerald-500';
      case 'degraded':
        return 'bg-amber-500';
      case 'offline':
        return 'bg-rose-500';
      default:
        return 'bg-slate-300';
    }
  });

  readonly apiNote = computed(() => {
    switch (this.apiState()) {
      case 'online': {
        const latency = this.apiLatencyMs();
        return latency === null ? '' : `زمان پاسخ: ${toPersianDigits(latency)} میلی‌ثانیه`;
      }
      case 'degraded':
        return 'سرور پاسخ داد اما با خطا؛ سرویس API را بررسی کنید.';
      case 'offline':
        return 'سرور API در دسترس نیست؛ اتصال شبکه یا سرویس را بررسی کنید.';
      default:
        return '';
    }
  });

  ngOnInit(): void {
    void this.health.refresh();
  }

  refresh(): void {
    void this.health.refresh(true);
  }

  private formatDateTime(iso: string | null, includeDate = true): string | null {
    if (!iso) {
      return null;
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return null;
    }

    const time = new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);

    const formattedTime = `ساعت ${toPersianDigits(time)}`;
    return includeDate ? `${this.persianDate.formatDate(date)} - ${formattedTime}` : formattedTime;
  }
}
