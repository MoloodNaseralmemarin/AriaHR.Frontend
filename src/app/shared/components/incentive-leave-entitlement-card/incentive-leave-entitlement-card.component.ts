import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { JalaliPipe } from '../../pipes/jalali.pipe';
import { PersianDigitsPipe } from '../../pipes/persian-digits.pipe';
import { ViewDetailsActionComponent } from '../view-details-action/view-details-action.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';

@Component({
  selector: 'app-incentive-leave-entitlement-card',
  standalone: true,
  imports: [JalaliPipe, PersianDigitsPipe, ViewDetailsActionComponent, StatusBadgeComponent],
  template: `
    <article class="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 class="truncate text-sm font-bold text-slate-800">{{ title }} - {{ unitLabel }}</h3>
          <p class="mt-1 text-xs text-slate-500">سهمیه مرخصی تشویقی</p>
        </div>
        <app-status-badge
          [label]="isActive ? 'فعال' : 'غیرفعال'"
          [tone]="isActive ? 'success' : 'neutral'"
        ></app-status-badge>
      </div>

      <dl class="mt-4 grid grid-cols-3 gap-2 border-y border-slate-100 py-3 text-center">
        <div class="min-w-0">
          <dt class="text-[11px] text-slate-500">تخصیص‌یافته</dt>
          <dd class="mt-1 text-sm font-bold text-slate-800">{{ allocatedAmount ?? '—' | persianDigits }}</dd>
        </div>
        <div class="min-w-0">
          <dt class="text-[11px] text-slate-500">استفاده‌شده</dt>
          <dd class="mt-1 text-sm font-semibold text-slate-700">{{ usedAmount ?? '—' | persianDigits }}</dd>
        </div>
        <div class="min-w-0">
          <dt class="text-[11px] text-slate-500">باقی‌مانده</dt>
          <dd class="mt-1 text-sm font-bold text-blue-700">{{ remainingAmount ?? '—' | persianDigits }}</dd>
        </div>
      </dl>

      <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>شروع: <bdi>{{ effectiveStartDate ? (effectiveStartDate | jalali) : '—' }}</bdi></span>
        <span>انقضا: <bdi>{{ expirationDate ? (expirationDate | jalali) : 'بدون انقضا' }}</bdi></span>
      </div>

      <div class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <app-view-details-action
          label="مشاهده جزئیات"
          ariaLabel="مشاهده جزئیات سهمیه مرخصی تشویقی"
          (activate)="detailsRequested.emit()"
        ></app-view-details-action>
        <ng-content select="[entitlement-actions]"></ng-content>
      </div>
    </article>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncentiveLeaveEntitlementCardComponent {
  @Input() title = '';
  @Input() unitLabel = '';
  @Input() isActive = false;
  @Input() allocatedAmount: number | null = null;
  @Input() usedAmount: number | null = null;
  @Input() remainingAmount: number | null = null;
  @Input() effectiveStartDate: string | null = null;
  @Input() expirationDate: string | null = null;
  @Output() detailsRequested = new EventEmitter<void>();
}
