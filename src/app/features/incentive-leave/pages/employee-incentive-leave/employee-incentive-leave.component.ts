import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { NotificationService } from '../../../../core/services/notification.service';
import { IncentiveLeaveService } from '../../services/incentive-leave.service';
import {
  IncentiveLeaveEntitlement,
  IncentiveLeaveUsage,
  IncentiveLeaveBalanceResponse,
  IncentiveLeaveUsageType,
  IncentiveLeaveUnit,
  IncentiveLeavePeriod,
  CreateIncentiveLeaveUsageRequest,
} from '../../models/incentive-leave.model';
import { JalaliDatePickerComponent } from '../../../../shared/components/jalali-date-picker/jalali-date-picker.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent, BadgeTone } from '../../../../shared/components/status-badge/status-badge.component';
import { ListToolbarComponent } from '../../../../shared/components/list-toolbar/list-toolbar.component';
import { ListResultsMetaComponent } from '../../../../shared/components/list-results-meta/list-results-meta.component';
import { ListPaginationComponent } from '../../../../shared/components/list-pagination/list-pagination.component';
import { IncentiveLeaveEntitlementCardComponent } from '../../../../shared/components/incentive-leave-entitlement-card/incentive-leave-entitlement-card.component';
import { ViewDetailsActionComponent } from '../../../../shared/components/view-details-action/view-details-action.component';
import { RecordDetailsDialogComponent, RecordDetailItem } from '../../../../shared/components/record-details-dialog/record-details-dialog.component';
import { TimeInputComponent } from '../../../../shared/components/time-input/time-input.component';
import { SelectOption } from '../../../../shared/components/custom-select/custom-select.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';

@Component({
  selector: 'app-employee-incentive-leave',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    JalaliDatePickerComponent,
    PageHeaderComponent,
    StatusBadgeComponent,
    ListToolbarComponent,
    ListResultsMetaComponent,
    ListPaginationComponent,
    IncentiveLeaveEntitlementCardComponent,
    ViewDetailsActionComponent,
    RecordDetailsDialogComponent,
    TimeInputComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    PersianDigitsPipe,
    JalaliPipe,
  ],
  templateUrl: './employee-incentive-leave.component.html',
  styleUrls: ['./employee-incentive-leave.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeIncentiveLeaveComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly notificationService = inject(NotificationService);
  private readonly incentiveLeaveService = inject(IncentiveLeaveService);

  readonly isLoading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly entitlements = signal<IncentiveLeaveEntitlement[]>([]);
  readonly selectedEntitlement = signal<IncentiveLeaveEntitlement | null>(null);
  readonly entitlementSearchTerm = signal('');
  readonly entitlementStatusFilter = signal<'all' | 'active' | 'inactive'>('all');
  readonly entitlementPage = signal(1);
  readonly entitlementPageSize = 6;
  readonly entitlementStatusOptions = [
    { value: 'all' as const, label: 'همه' },
    { value: 'active' as const, label: 'فعال' },
    { value: 'inactive' as const, label: 'غیرفعال' },
  ];
  readonly filteredEntitlements = computed(() => {
    const query = this.entitlementSearchTerm().trim().toLocaleLowerCase('fa');
    const status = this.entitlementStatusFilter();
    return this.entitlements().filter((item) => {
      const searchable = [this.periodLabel(item.period), this.unitLabel(item.unit), item.description].filter(Boolean).join(' ').toLocaleLowerCase('fa');
      return (!query || searchable.includes(query)) && (status === 'all' || (status === 'active' ? !!item.isActive : !item.isActive));
    });
  });
  readonly entitlementTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredEntitlements().length / this.entitlementPageSize)));
  readonly currentEntitlementPage = computed(() => Math.min(Math.max(1, this.entitlementPage()), this.entitlementTotalPages()));
  readonly paginatedEntitlements = computed(() => this.filteredEntitlements().slice((this.currentEntitlementPage() - 1) * this.entitlementPageSize, this.currentEntitlementPage() * this.entitlementPageSize));
  get entitlementResultStart(): number { return this.filteredEntitlements().length ? (this.currentEntitlementPage() - 1) * this.entitlementPageSize + 1 : 0; }
  get entitlementResultEnd(): number { return Math.min(this.currentEntitlementPage() * this.entitlementPageSize, this.filteredEntitlements().length); }
  readonly selectedUsage = signal<IncentiveLeaveUsage | null>(null);
  readonly balances = signal<Record<string, IncentiveLeaveBalanceResponse>>({});
  readonly usages = signal<IncentiveLeaveUsage[]>([]);
  readonly usageSearchTerm = signal('');
  readonly usageStatusFilter = signal<'all' | 'pending' | 'approved' | 'rejected' | 'cancelled'>('all');
  readonly usagePage = signal(1);
  readonly usagePageSize = 10;
  readonly usageStatusOptions = [
    { value: 'all' as const, label: 'همه' },
    { value: 'pending' as const, label: 'در انتظار' },
    { value: 'approved' as const, label: 'تأیید شده' },
    { value: 'rejected' as const, label: 'رد شده' },
    { value: 'cancelled' as const, label: 'لغو شده' },
  ];
  readonly filteredUsages = computed(() => {
    const query = this.usageSearchTerm().trim().toLocaleLowerCase('fa');
    const status = this.usageStatusFilter();
    return this.usages().filter((usage) => {
      const searchable = [usage.date, this.usageTypeLabel(usage.usageType), usage.reason, this.statusLabel(usage.status)].filter(Boolean).join(' ').toLocaleLowerCase('fa');
      return (!query || searchable.includes(query)) && (status === 'all' || this.normalizedUsageStatus(usage.status) === status);
    });
  });
  readonly usageTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredUsages().length / this.usagePageSize)));
  readonly currentUsagePage = computed(() => Math.min(Math.max(1, this.usagePage()), this.usageTotalPages()));
  readonly paginatedUsages = computed(() => {
    const start = (this.currentUsagePage() - 1) * this.usagePageSize;
    return this.filteredUsages().slice(start, start + this.usagePageSize);
  });
  get usageResultStart(): number { return this.filteredUsages().length ? (this.currentUsagePage() - 1) * this.usagePageSize + 1 : 0; }
  get usageResultEnd(): number { return Math.min(this.currentUsagePage() * this.usagePageSize, this.filteredUsages().length); }
  readonly isSubmitting = signal<boolean>(false);
  readonly cancellingId = signal<string | null>(null);

  readonly selectedUsageType = signal<number>(IncentiveLeaveUsageType.LateArrival);
  readonly idempotencyKey = signal<string | null>(null);
  readonly idempotencyFingerprint = signal<string | null>(null);
  readonly selectedEntitlementId = signal<string | null>(null);

  private readonly allUsageTypeOptions: SelectOption[] = [
    { value: IncentiveLeaveUsageType.LateArrival, label: 'تأخیر مجاز' },
    { value: IncentiveLeaveUsageType.EarlyDeparture, label: 'خروج زودتر' },
    { value: IncentiveLeaveUsageType.FullDayAbsence, label: 'غیبت یک روز کامل' },
  ];

  readonly availableEntitlements = computed(() =>
    this.entitlements().filter((entitlement) => entitlement.isActive === true)
  );

  readonly usageTypeOptions = computed<SelectOption[]>(() => {
    const entitlement = this.availableEntitlements().find(
      (item) => item.id === this.selectedEntitlementId()
    );
    if (!entitlement) return this.allUsageTypeOptions;

    return entitlement.unit === IncentiveLeaveUnit.Hours
      ? this.allUsageTypeOptions.filter((option) => option.value !== IncentiveLeaveUsageType.FullDayAbsence)
      : this.allUsageTypeOptions.filter((option) => option.value === IncentiveLeaveUsageType.FullDayAbsence);
  });

  readonly entitlementOptions = computed<SelectOption[]>(() =>
    this.availableEntitlements().map((e) => ({
      value: e.id,
      label: `${this.periodLabel(e.period)} - ${this.unitLabel(e.unit)} (${e.allocatedAmount})`,
    }))
  );

  readonly form: FormGroup = this.fb.group({
    entitlementId: ['', [Validators.required]],
    usageType: [IncentiveLeaveUsageType.LateArrival, [Validators.required]],
    amount: [1, [Validators.required, Validators.min(0.01)]],
    date: ['', [Validators.required]],
    startTime: [''],
    endTime: [''],
    reason: [''],
  });

  showEntitlementDetails(entitlement: IncentiveLeaveEntitlement): void {
    this.selectedEntitlement.set(entitlement);
  }

  entitlementDetails(entitlement: IncentiveLeaveEntitlement): RecordDetailItem[] {
    const balance = this.balanceFor(entitlement.id);
    return [
      { label: 'دوره سهمیه', value: this.periodLabel(entitlement.period) },
      { label: 'واحد', value: this.unitLabel(entitlement.unit) },
      { label: 'مقدار تخصیص‌یافته', value: String(entitlement.allocatedAmount) },
      { label: 'استفاده‌شده', value: String(balance?.usedAmount ?? 0) },
      { label: 'باقی‌مانده', value: String(balance?.remainingAmount ?? '—') },
      { label: 'تاریخ شروع', value: entitlement.effectiveStartDate || '—' },
      { label: 'تاریخ انقضا', value: entitlement.expirationDate || 'بدون انقضا' },
      { label: 'تأیید خودکار تأخیر', value: entitlement.autoApproveLateArrival ? 'فعال' : 'غیرفعال' },
      { label: 'تأیید خودکار خروج زودتر', value: entitlement.autoApproveEarlyDeparture ? 'فعال' : 'غیرفعال' },
      { label: 'توضیحات', value: entitlement.description || '—' },
      { label: 'وضعیت', value: entitlement.isActive ? 'فعال' : 'غیرفعال' },
    ];
  }

  onEntitlementSearch(event: Event): void { this.entitlementSearchTerm.set((event.target as HTMLInputElement | null)?.value ?? ''); this.entitlementPage.set(1); }
  setEntitlementStatusFilter(status: string): void { if (!['all', 'active', 'inactive'].includes(status)) return; this.entitlementStatusFilter.set(status as 'all' | 'active' | 'inactive'); this.entitlementPage.set(1); }
  clearEntitlementFilters(): void { this.entitlementSearchTerm.set(''); this.entitlementStatusFilter.set('all'); this.entitlementPage.set(1); }
  goToEntitlementPage(page: number): void { if (page >= 1 && page <= this.entitlementTotalPages()) this.entitlementPage.set(page); }

  usageStatusTone(status: number | string | undefined): BadgeTone {
    switch (this.normalizedUsageStatus(status)) {
      case 'pending': return 'warning';
      case 'approved': return 'success';
      case 'rejected': return 'danger';
      case 'cancelled': return 'neutral';
      default: return 'neutral';
    }
  }

  normalizedUsageStatus(status: number | string | undefined): 'pending' | 'approved' | 'rejected' | 'cancelled' | 'unknown' {
    const value = String(status ?? '').toLowerCase();
    if (value === '1' || value === 'pending') return 'pending';
    if (value === '2' || value === 'approved') return 'approved';
    if (value === '3' || value === 'rejected') return 'rejected';
    if (value === '4' || value === 'cancelled') return 'cancelled';
    return 'unknown';
  }

  onUsageSearch(event: Event): void {
    this.usageSearchTerm.set((event.target as HTMLInputElement | null)?.value ?? '');
    this.usagePage.set(1);
  }

  setUsageStatusFilter(status: string): void {
    if (!['all', 'pending', 'approved', 'rejected', 'cancelled'].includes(status)) return;
    this.usageStatusFilter.set(status as 'all' | 'pending' | 'approved' | 'rejected' | 'cancelled');
    this.usagePage.set(1);
  }

  clearUsageFilters(): void {
    this.usageSearchTerm.set('');
    this.usageStatusFilter.set('all');
    this.usagePage.set(1);
  }

  goToUsagePage(page: number): void {
    if (page >= 1 && page <= this.usageTotalPages()) this.usagePage.set(page);
  }

  showUsageDetails(usage: IncentiveLeaveUsage): void {
    this.selectedUsage.set(usage);
  }

  usageDetails(usage: IncentiveLeaveUsage): RecordDetailItem[] {
    return [
      { label: 'تاریخ', value: usage.date || '—' },
      { label: 'نوع استفاده', value: this.usageTypeLabel(usage.usageType) },
      { label: 'مقدار', value: String(usage.amount) },
      { label: 'وضعیت', value: this.statusLabel(usage.status) },
      { label: 'ساعت شروع', value: usage.startTime || '—' },
      { label: 'ساعت پایان', value: usage.endTime || '—' },
      { label: 'دلیل', value: usage.reason || '—' },
      { label: 'دلیل رد', value: usage.rejectedReason || '—' },
    ];
  }

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.incentiveLeaveService.getEntitlements().subscribe({
      next: (items) => {
        this.entitlements.set(items);
        this.loadBalances(items);

        const firstActive = items.find((item) => item.isActive === true);
        const defaultUsageType = firstActive?.unit === IncentiveLeaveUnit.Days
          ? IncentiveLeaveUsageType.FullDayAbsence
          : IncentiveLeaveUsageType.LateArrival;
        this.selectedEntitlementId.set(firstActive?.id ?? null);
        this.form.patchValue({
          entitlementId: firstActive?.id ?? '',
        });
        this.onUsageTypeChange(defaultUsageType);

        this.loadUsages();
        this.isLoading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(this.parseError(err));
        this.isLoading.set(false);
      },
    });
  }

  private loadBalances(items: IncentiveLeaveEntitlement[]): void {
    const map: Record<string, IncentiveLeaveBalanceResponse> = {};
    items.forEach((e) => {
      this.incentiveLeaveService.getEntitlementBalance(e.id).subscribe({
        next: (b) => {
          map[e.id] = b;
          this.balances.set({ ...map });
        },
        error: () => {},
      });
    });
    this.balances.set(map);
  }

  private loadUsages(): void {
    this.incentiveLeaveService.getUsages().subscribe({
      next: (items) => this.usages.set(items),
      error: () => {},
    });
  }

  onEntitlementSelect(event: Event): void {
    const entitlementId = (event.target as HTMLSelectElement | null)?.value || null;
    this.selectedEntitlementId.set(entitlementId);
    const entitlement = this.availableEntitlements().find((item) => item.id === entitlementId);
    const defaultUsageType = entitlement?.unit === IncentiveLeaveUnit.Days
      ? IncentiveLeaveUsageType.FullDayAbsence
      : IncentiveLeaveUsageType.LateArrival;
    this.onUsageTypeChange(defaultUsageType);
  }

  onUsageTypeSelect(event: Event): void {
    const value = (event.target as HTMLSelectElement | null)?.value;
    this.onUsageTypeChange(Number(value));
  }

  onUsageTypeChange(value: number): void {
    this.selectedUsageType.set(value);
    this.form.get('usageType')?.setValue(value);

    const reasonControl = this.form.get('reason');
    if (value === IncentiveLeaveUsageType.FullDayAbsence) {
      reasonControl?.setValidators([Validators.required]);
    } else {
      reasonControl?.clearValidators();
    }
    reasonControl?.updateValueAndValidity({ emitEvent: false });

    // A changed usage type represents a new operation.
    this.idempotencyKey.set(null);
    this.idempotencyFingerprint.set(null);
  }

  submit(): void {
    if (this.isSubmitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.value;
    const usageType = Number(v.usageType);
    const entitlement = this.availableEntitlements().find((item) => item.id === v.entitlementId);
    if (!entitlement) {
      this.notificationService.showError('سهمیه فعال معتبری برای استفاده انتخاب نشده است.');
      return;
    }

    const isHourlyUsage = usageType === IncentiveLeaveUsageType.LateArrival
      || usageType === IncentiveLeaveUsageType.EarlyDeparture;
    if ((entitlement.unit === IncentiveLeaveUnit.Hours && !isHourlyUsage)
      || (entitlement.unit === IncentiveLeaveUnit.Days && usageType !== IncentiveLeaveUsageType.FullDayAbsence)) {
      this.notificationService.showError('نوع استفاده با واحد سهمیه انتخاب‌شده سازگار نیست.');
      return;
    }

    const payload: CreateIncentiveLeaveUsageRequest = {
      entitlementId: v.entitlementId,
      usageType: usageType as 1 | 2 | 3,
      amount: Number(v.amount),
      date: v.date,
      reason: v.reason ? v.reason.trim() : undefined,
    };
    if (isHourlyUsage) {
      const fingerprint = JSON.stringify({
        entitlementId: v.entitlementId,
        usageType,
        amount: Number(v.amount),
        date: v.date,
        startTime: v.startTime || null,
        endTime: v.endTime || null,
        reason: v.reason ? v.reason.trim() : null,
      });
      if (!this.idempotencyKey() || this.idempotencyFingerprint() !== fingerprint) {
        this.idempotencyKey.set(this.generateKey());
        this.idempotencyFingerprint.set(fingerprint);
      }
      payload.idempotencyKey = this.idempotencyKey() ?? undefined;
    } else {
      this.idempotencyKey.set(null);
      this.idempotencyFingerprint.set(null);
    }
    if (v.startTime) payload.startTime = this.normalizeTime(v.startTime);
    if (v.endTime) payload.endTime = this.normalizeTime(v.endTime);

    this.isSubmitting.set(true);
    this.incentiveLeaveService.createUsage(payload).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.notificationService.showSuccess?.('درخواست با موفقیت ثبت شد.');
        this.idempotencyKey.set(null);
        this.idempotencyFingerprint.set(null);
        this.form.reset({
          entitlementId: v.entitlementId,
          usageType: usageType,
          amount: usageType === IncentiveLeaveUsageType.FullDayAbsence ? 1 : 1,
          date: '',
          startTime: '',
          endTime: '',
          reason: '',
        });
        this.loadUsages();
        this.loadBalances(this.entitlements());
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.notificationService.showError(this.parseError(err));
      },
    });
  }

  cancelUsage(usage: IncentiveLeaveUsage): void {
    if (this.cancellingId()) return;
    if (!confirm('آیا از لغو این درخواست اطمینان دارید؟')) return;
    this.cancellingId.set(usage.id);
    this.incentiveLeaveService.cancelUsage(usage.id).subscribe({
      next: () => {
        this.cancellingId.set(null);
        this.loadUsages();
        this.notificationService.showSuccess?.('درخواست لغو شد.');
      },
      error: (err) => {
        this.cancellingId.set(null);
        this.notificationService.showError(this.parseError(err));
      },
    });
  }

  canCancel(usage: IncentiveLeaveUsage): boolean {
    const s = String(usage.status ?? '').toLowerCase();
    return s === 'pending' || s === 'approved' || s === '1' || s === '2';
  }

  periodLabel(p: number): string {
    switch (p) {
      case IncentiveLeavePeriod.Weekly: return 'هفتگی';
      case IncentiveLeavePeriod.Monthly: return 'ماهانه';
      case IncentiveLeavePeriod.Yearly: return 'سالانه';
      default: return 'نامشخص';
    }
  }

  unitLabel(u: number): string {
    return u === IncentiveLeaveUnit.Hours ? 'ساعت' : 'روز';
  }

  usageTypeLabel(t: number): string {
    switch (t) {
      case IncentiveLeaveUsageType.LateArrival: return 'تأخیر مجاز';
      case IncentiveLeaveUsageType.EarlyDeparture: return 'خروج زودتر';
      case IncentiveLeaveUsageType.FullDayAbsence: return 'غیبت یک روز کامل';
      default: return 'نامشخص';
    }
  }

  statusLabel(s: any): string {
    const v = String(s ?? '').toLowerCase();
    if (v === '1' || v === 'pending') return 'در انتظار';
    if (v === '2' || v === 'approved') return 'تأیید شده';
    if (v === '3' || v === 'rejected') return 'رد شده';
    if (v === '4' || v === 'cancelled') return 'لغو شده';
    return String(s ?? 'نامشخص');
  }

  balanceFor(id: string): IncentiveLeaveBalanceResponse | undefined {
    return this.balances()[id];
  }

  isFullDay(): boolean {
    return this.selectedUsageType() === IncentiveLeaveUsageType.FullDayAbsence;
  }

  private normalizeTime(v: string): string {
    if (!v) return v;
    return v.length === 5 ? `${v}:00` : v;
  }

  private generateKey(): string {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch {}
    return `ilk-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  private parseError(err: any): string {
    return err?.error?.detail || err?.error?.message || err?.error?.title || err?.message || 'خطا در ارتباط با سرور.';
  }
}
