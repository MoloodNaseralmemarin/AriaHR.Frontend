import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { AuthService } from '../../../../core/auth/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { EmployeeService } from '../../../employees/services/employee.service';
import { EmployeeResponseDto } from '../../../employees/models/employee-response.dto';
import { IncentiveLeaveService } from '../../services/incentive-leave.service';
import {
  IncentiveLeaveEntitlement,
  IncentiveLeaveUsage,
  IncentiveLeaveBalanceResponse,
  CreateIncentiveLeaveEntitlementRequest,
  UpdateIncentiveLeaveEntitlementRequest,
  IncentiveLeavePeriod,
  IncentiveLeaveUnit,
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
import { SelectOption } from '../../../../shared/components/custom-select/custom-select.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';

@Component({
  selector: 'app-center-manager-incentive-leave',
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
    EmptyStateComponent,
    SkeletonLoaderComponent,
    PersianDigitsPipe,
    JalaliPipe,
  ],
  templateUrl: './center-manager-incentive-leave.component.html',
  styleUrls: ['./center-manager-incentive-leave.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CenterManagerIncentiveLeaveComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly notificationService = inject(NotificationService);
  private readonly employeeService = inject(EmployeeService);
  private readonly incentiveLeaveService = inject(IncentiveLeaveService);

  readonly isLoadingEmployees = signal<boolean>(true);
  readonly employees = signal<EmployeeResponseDto[]>([]);
  readonly selectedEmployeeId = signal<string | null>(null);

  readonly entitlements = signal<IncentiveLeaveEntitlement[]>([]);
  readonly selectedEntitlement = signal<IncentiveLeaveEntitlement | null>(null);
  readonly selectedUsage = signal<IncentiveLeaveUsage | null>(null);
  readonly balances = signal<Record<string, IncentiveLeaveBalanceResponse>>({});
  readonly usages = signal<IncentiveLeaveUsage[]>([]);
  readonly reviewUsages = signal<IncentiveLeaveUsage[]>([]);
  readonly entitlementSearchTerm = signal('');
  readonly entitlementStatusFilter = signal<'all' | 'active' | 'inactive'>('all');
  readonly entitlementPage = signal(1);
  readonly usageSearchTerm = signal('');
  readonly reviewSearchTerm = signal('');
  readonly reviewPage = signal(1);
  readonly reviewPageSize = 10;
  readonly usageStatusFilter = signal<'all' | 'pending' | 'approved' | 'rejected' | 'cancelled'>('all');
  readonly usagePage = signal(1);
  readonly pageSize = 10;
  readonly entitlementStatusOptions = [
    { value: 'all' as const, label: 'همه' },
    { value: 'active' as const, label: 'فعال' },
    { value: 'inactive' as const, label: 'غیرفعال' },
  ];
  readonly usageStatusOptions = [
    { value: 'all' as const, label: 'همه' },
    { value: 'pending' as const, label: 'در انتظار' },
    { value: 'approved' as const, label: 'تأیید شده' },
    { value: 'rejected' as const, label: 'رد شده' },
    { value: 'cancelled' as const, label: 'لغو شده' },
  ];
  readonly filteredEntitlements = computed(() => {
    const query = this.entitlementSearchTerm().trim().toLocaleLowerCase('fa');
    const status = this.entitlementStatusFilter();
    return this.entitlements().filter((item) => {
      const searchable = [this.periodLabel(item.period), this.unitLabel(item.unit), item.description].filter(Boolean).join(' ').toLocaleLowerCase('fa');
      return (!query || searchable.includes(query)) && (status === 'all' || (status === 'active' ? !!item.isActive : !item.isActive));
    });
  });
  readonly entitlementTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredEntitlements().length / this.pageSize)));
  readonly currentEntitlementPage = computed(() => Math.min(Math.max(1, this.entitlementPage()), this.entitlementTotalPages()));
  readonly paginatedEntitlements = computed(() => this.filteredEntitlements().slice((this.currentEntitlementPage() - 1) * this.pageSize, this.currentEntitlementPage() * this.pageSize));
  get entitlementResultStart(): number { return this.filteredEntitlements().length ? (this.currentEntitlementPage() - 1) * this.pageSize + 1 : 0; }
  get entitlementResultEnd(): number { return Math.min(this.currentEntitlementPage() * this.pageSize, this.filteredEntitlements().length); }
  readonly filteredUsages = computed(() => {
    const query = this.usageSearchTerm().trim().toLocaleLowerCase('fa');
    const status = this.usageStatusFilter();
    return this.usages().filter((item) => {
      const searchable = [item.date, this.usageTypeLabel(item.usageType), item.reason, this.statusLabel(item.status)].filter(Boolean).join(' ').toLocaleLowerCase('fa');
      return (!query || searchable.includes(query)) && (status === 'all' || this.normalizedUsageStatus(item.status) === status);
    });
  });
  readonly usageTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredUsages().length / this.pageSize)));
  readonly currentUsagePage = computed(() => Math.min(Math.max(1, this.usagePage()), this.usageTotalPages()));
  readonly paginatedUsages = computed(() => this.filteredUsages().slice((this.currentUsagePage() - 1) * this.pageSize, this.currentUsagePage() * this.pageSize));
  get usageResultStart(): number { return this.filteredUsages().length ? (this.currentUsagePage() - 1) * this.pageSize + 1 : 0; }
  get usageResultEnd(): number { return Math.min(this.currentUsagePage() * this.pageSize, this.filteredUsages().length); }
  readonly filteredReviewUsages = computed(() => {
    const query = this.reviewSearchTerm().trim().toLocaleLowerCase('fa');
    return this.reviewUsages().filter((item) => [item.employeeFullName, item.employeeName, item.date, item.reason].filter(Boolean).join(' ').toLocaleLowerCase('fa').includes(query));
  });
  readonly reviewTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredReviewUsages().length / this.reviewPageSize)));
  readonly currentReviewPage = computed(() => Math.min(Math.max(1, this.reviewPage()), this.reviewTotalPages()));
  readonly paginatedReviewUsages = computed(() => this.filteredReviewUsages().slice((this.currentReviewPage() - 1) * this.reviewPageSize, this.currentReviewPage() * this.reviewPageSize));
  get reviewResultStart(): number { return this.filteredReviewUsages().length ? (this.currentReviewPage() - 1) * this.reviewPageSize + 1 : 0; }
  get reviewResultEnd(): number { return Math.min(this.currentReviewPage() * this.reviewPageSize, this.filteredReviewUsages().length); }

  readonly isSubmitting = signal<boolean>(false);
  readonly editingId = signal<string | null>(null);
  readonly isLoadingData = signal<boolean>(false);

  readonly employeeOptions = computed<SelectOption[]>(() =>
    this.employees().map((e) => ({ value: e.id, label: `${e.firstName} ${e.lastName}` }))
  );

  readonly form: FormGroup = this.fb.group({
    employeeId: ['', [Validators.required]],
    period: [IncentiveLeavePeriod.Monthly, [Validators.required]],
    unit: [IncentiveLeaveUnit.Hours, [Validators.required]],
    allocatedAmount: [1, [Validators.required, Validators.min(0.01)]],
    effectiveStartDate: ['', [Validators.required]],
    expirationDate: [''],
    description: [''],
    autoApproveLateArrival: [true],
    autoApproveEarlyDeparture: [true],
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

  onEntitlementSearch(event: Event): void { this.entitlementSearchTerm.set((event.target as HTMLInputElement | null)?.value ?? ''); this.entitlementPage.set(1); }
  setEntitlementStatusFilter(status: string): void { if (!['all', 'active', 'inactive'].includes(status)) return; this.entitlementStatusFilter.set(status as 'all' | 'active' | 'inactive'); this.entitlementPage.set(1); }
  clearEntitlementFilters(): void { this.entitlementSearchTerm.set(''); this.entitlementStatusFilter.set('all'); this.entitlementPage.set(1); }
  goToEntitlementPage(page: number): void { if (page >= 1 && page <= this.entitlementTotalPages()) this.entitlementPage.set(page); }
  onUsageSearch(event: Event): void { this.usageSearchTerm.set((event.target as HTMLInputElement | null)?.value ?? ''); this.usagePage.set(1); }
  onReviewSearch(event: Event): void { this.reviewSearchTerm.set((event.target as HTMLInputElement | null)?.value ?? ''); this.reviewPage.set(1); }
  goToReviewPage(page: number): void { if (page >= 1 && page <= this.reviewTotalPages()) this.reviewPage.set(page); }
  setUsageStatusFilter(status: string): void { if (!['all', 'pending', 'approved', 'rejected', 'cancelled'].includes(status)) return; this.usageStatusFilter.set(status as 'all' | 'pending' | 'approved' | 'rejected' | 'cancelled'); this.usagePage.set(1); }
  clearUsageFilters(): void { this.usageSearchTerm.set(''); this.usageStatusFilter.set('all'); this.usagePage.set(1); }
  goToUsagePage(page: number): void { if (page >= 1 && page <= this.usageTotalPages()) this.usagePage.set(page); }

  showUsageDetails(usage: IncentiveLeaveUsage): void {
    this.selectedUsage.set(usage);
  }

  usageDetails(usage: IncentiveLeaveUsage): RecordDetailItem[] {
    return [
      { label: 'نام کارمند', value: usage.employeeFullName || usage.employeeName || '—' },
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
    const currentUser = this.authService.userDetails();
    const systemAdminOrganizationId = currentUser?.roles?.includes('SystemAdmin')
      ? currentUser.organizationId ?? undefined
      : undefined;
    this.employeeService.getEmployees(systemAdminOrganizationId).subscribe({
      next: (items: EmployeeResponseDto[]) => {
        this.employees.set(items);
        this.isLoadingEmployees.set(false);
      },
      error: () => this.isLoadingEmployees.set(false),
    });
  }

  onEmployeeSelect(event: Event): void {
    const value = (event.target as HTMLSelectElement | null)?.value || '';
    this.onEmployeeChange(value);
  }

  onEmployeeChange(id: string): void {
    this.selectedEmployeeId.set(id);
    this.editingId.set(null);
    this.form.reset({
      employeeId: id,
      period: IncentiveLeavePeriod.Monthly,
      unit: IncentiveLeaveUnit.Hours,
      allocatedAmount: 1,
      effectiveStartDate: '',
      expirationDate: '',
      description: '',
      autoApproveLateArrival: true,
      autoApproveEarlyDeparture: true,
    });
    this.loadData(id);
  }

  loadData(employeeId: string): void {
    this.isLoadingData.set(true);
    this.incentiveLeaveService.getEntitlements(employeeId).subscribe({
      next: (items: IncentiveLeaveEntitlement[]) => {
        this.entitlements.set(items);
        this.loadBalances(items);
        this.incentiveLeaveService.getUsages({ employeeId }).subscribe({
          next: (u: IncentiveLeaveUsage[]) => this.usages.set(u),
          error: () => {},
        });
        this.isLoadingData.set(false);
      },
      error: () => this.isLoadingData.set(false),
    });
    // review queue (org level)
    const orgId = this.authService.userDetails()?.organizationId ?? undefined;
    this.incentiveLeaveService.getUsages(orgId ? { organizationId: orgId } : undefined).subscribe({
      next: (items: IncentiveLeaveUsage[]) => {
        this.reviewUsages.set(items.filter((u) =>
          u.usageType === 3 && ['pending', '1'].includes(String(u.status ?? '').toLowerCase())
        ));
      },
      error: () => {},
    });
  }

  loadBalances(items: IncentiveLeaveEntitlement[]): void {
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

  submit(): void {
    if (this.isSubmitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.value;
    const actionLabel = this.editingId() ? 'ویرایش سهمیه' : 'تخصیص سهمیه';
    if (!confirm(`آیا از ${actionLabel} مرخصی تشویقی برای کارمند انتخاب‌شده اطمینان دارید؟`)) {
      return;
    }
    // validate expiration
    if (v.expirationDate && v.effectiveStartDate && v.expirationDate < v.effectiveStartDate) {
      this.notificationService.showError('تاریخ انقضا باید بعد از تاریخ شروع باشد.');
      return;
    }
    const payload: CreateIncentiveLeaveEntitlementRequest = {
      employeeId: v.employeeId,
      organizationId: this.authService.userDetails()?.organizationId ?? undefined,
      period: Number(v.period) as 1 | 2 | 3,
      unit: Number(v.unit) as 1 | 2,
      allocatedAmount: Number(v.allocatedAmount),
      effectiveStartDate: v.effectiveStartDate,
      expirationDate: v.expirationDate || undefined,
      description: v.description ? v.description.trim() : undefined,
      autoApproveLateArrival: !!v.autoApproveLateArrival,
      autoApproveEarlyDeparture: !!v.autoApproveEarlyDeparture,
    };

    this.isSubmitting.set(true);
    const editId = this.editingId();
    const updatePayload: UpdateIncentiveLeaveEntitlementRequest = {
      period: payload.period,
      unit: payload.unit,
      allocatedAmount: payload.allocatedAmount,
      effectiveStartDate: payload.effectiveStartDate,
      expirationDate: payload.expirationDate,
      description: payload.description,
      autoApproveLateArrival: payload.autoApproveLateArrival,
      autoApproveEarlyDeparture: payload.autoApproveEarlyDeparture,
    };
    const obs = editId
      ? this.incentiveLeaveService.updateEntitlement(editId, updatePayload)
      : this.incentiveLeaveService.createEntitlement(payload);

    obs.subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.notificationService.showSuccess(editId ? 'ویرایش شد.' : 'سهمیه ایجاد شد.');
        this.editingId.set(null);
        this.form.reset({
          employeeId: this.selectedEmployeeId(),
          period: IncentiveLeavePeriod.Monthly,
          unit: IncentiveLeaveUnit.Hours,
          allocatedAmount: 1,
          effectiveStartDate: '',
          expirationDate: '',
          description: '',
          autoApproveLateArrival: true,
          autoApproveEarlyDeparture: true,
        });
        const id = this.selectedEmployeeId();
        if (id) this.loadData(id);
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.notificationService.showError(this.parseError(err));
      },
    });
  }

  edit(ent: IncentiveLeaveEntitlement): void {
    this.editingId.set(ent.id);
    this.form.patchValue({
      employeeId: ent.employeeId,
      period: ent.period,
      unit: ent.unit,
      allocatedAmount: ent.allocatedAmount,
      effectiveStartDate: ent.effectiveStartDate,
      expirationDate: ent.expirationDate || '',
      description: ent.description || '',
      autoApproveLateArrival: ent.autoApproveLateArrival ?? true,
      autoApproveEarlyDeparture: ent.autoApproveEarlyDeparture ?? true,
    });
  }

  deactivate(ent: IncentiveLeaveEntitlement): void {
    const reason = prompt('دلیل غیرفعال‌سازی:');
    if (!reason) return;
    this.incentiveLeaveService.deactivateEntitlement(ent.id, reason).subscribe({
      next: () => {
        this.notificationService.showSuccess('سهمیه غیرفعال شد.');
        const id = this.selectedEmployeeId();
        if (id) this.loadData(id);
      },
      error: (err) => this.notificationService.showError(this.parseError(err)),
    });
  }

  approve(usage: IncentiveLeaveUsage): void {
    this.incentiveLeaveService.approveUsage(usage.id).subscribe({
      next: () => {
        this.notificationService.showSuccess('تأیید شد.');
        const id = this.selectedEmployeeId();
        if (id) this.loadData(id);
      },
      error: (err) => this.notificationService.showError(this.parseError(err)),
    });
  }

  reject(usage: IncentiveLeaveUsage): void {
    const reason = prompt('دلیل رد:');
    if (!reason) return;
    this.incentiveLeaveService.rejectUsage(usage.id, reason).subscribe({
      next: () => {
        this.notificationService.showSuccess('رد شد.');
        const id = this.selectedEmployeeId();
        if (id) this.loadData(id);
      },
      error: (err) => this.notificationService.showError(this.parseError(err)),
    });
  }

  periodLabel(p: number): string {
    switch (p) {
      case IncentiveLeavePeriod.Weekly: return 'هفتگی';
      case IncentiveLeavePeriod.Monthly: return 'ماهانه';
      case IncentiveLeavePeriod.Yearly: return 'سالانه';
      default: return 'نامشخص';
    }
  }
  unitLabel(u: number): string { return u === IncentiveLeaveUnit.Hours ? 'ساعت' : 'روز'; }
  usageTypeLabel(t: number): string {
    switch (t) {
      case 1: return 'تأخیر مجاز';
      case 2: return 'خروج زودتر';
      case 3: return 'غیبت یک روز کامل';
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
  balanceFor(id: string): IncentiveLeaveBalanceResponse | undefined { return this.balances()[id]; }

  private parseError(err: any): string {
    return err?.error?.detail || err?.error?.message || err?.error?.title || err?.message || 'خطا در ارتباط با سرور.';
  }
}
