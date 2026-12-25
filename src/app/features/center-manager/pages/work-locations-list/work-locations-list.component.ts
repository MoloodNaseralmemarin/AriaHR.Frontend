import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { parseApiError } from '../../../../core/http/api-error.util';
import { NotificationService } from '../../../../core/services/notification.service';
import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { ListToolbarComponent } from '../../../../shared/components/list-toolbar/list-toolbar.component';
import { ListResultsMetaComponent } from '../../../../shared/components/list-results-meta/list-results-meta.component';
import { ListPaginationComponent } from '../../../../shared/components/list-pagination/list-pagination.component';
import { ViewDetailsActionComponent } from '../../../../shared/components/view-details-action/view-details-action.component';
import { RecordDetailsDialogComponent, RecordDetailItem } from '../../../../shared/components/record-details-dialog/record-details-dialog.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { UpdateWorkLocationDto } from '../../models/update-work-location.dto';
import {
  getWorkLocationAttendanceMethodLabel,
  toWorkLocationAttendanceVerificationMethod,
} from '../../models/work-location-attendance-method.dto';
import { WorkLocationResponseDto } from '../../models/work-location-response.dto';
import { WorkLocationService } from '../../services/work-location.service';
import { qrModeLabel } from '../../utils/work-location-qr.util';

type StatusFilter = 'all' | 'active' | 'inactive';

@Component({
  selector: 'app-work-locations-list',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    DeleteConfirmationComponent,
    EmptyStateComponent,
    PageHeaderComponent,
    ListToolbarComponent,
    ListResultsMetaComponent,
    ListPaginationComponent,
    ViewDetailsActionComponent,
    RecordDetailsDialogComponent,
    SkeletonLoaderComponent,
    StatusBadgeComponent,
    PersianDigitsPipe,
  ],
  templateUrl: './work-locations-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CenterManagerWorkLocationsListComponent implements OnInit {
  private readonly workLocationService = inject(WorkLocationService);
  private readonly notificationService = inject(NotificationService);

  readonly workLocations = signal<WorkLocationResponseDto[]>([]);
  readonly selectedWorkLocation = signal<WorkLocationResponseDto | null>(null);
  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);

  readonly searchTerm = signal('');
  readonly statusFilter = signal<StatusFilter>('all');
  readonly page = signal(1);
  readonly pageSize = 10;

  readonly activeCount = computed(
    () => this.workLocations().filter((item) => item.isActive).length
  );
  readonly inactiveCount = computed(
    () => this.workLocations().filter((item) => !item.isActive).length
  );

  readonly filteredWorkLocations = computed(() => {
    const term = this.searchTerm().trim().toLocaleLowerCase('fa-IR');
    const filter = this.statusFilter();

    return this.workLocations().filter((item) => {
      const matchesStatus =
        filter === 'all' ||
        (filter === 'active' && item.isActive) ||
        (filter === 'inactive' && !item.isActive);
      const matchesTerm = !term || item.name.toLocaleLowerCase('fa-IR').includes(term);
      return matchesStatus && matchesTerm;
    });
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredWorkLocations().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(Math.max(1, this.page()), this.totalPages()));
  readonly paginatedWorkLocations = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filteredWorkLocations().slice(start, start + this.pageSize);
  });

  get resultStart(): number { return this.filteredWorkLocations().length ? (this.currentPage() - 1) * this.pageSize + 1 : 0; }
  get resultEnd(): number { return Math.min(this.currentPage() * this.pageSize, this.filteredWorkLocations().length); }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) this.page.set(page);
  }

  setStatusFilter(filter: StatusFilter): void {
    this.statusFilter.set(filter);
    this.page.set(1);
  }

  readonly hasFilters = computed(
    () => !!this.searchTerm().trim() || this.statusFilter() !== 'all'
  );

  readonly statusConfirmTarget = signal<WorkLocationResponseDto | null>(null);
  readonly updatingId = signal<string | null>(null);
  readonly isConfirmBusy = computed(
    () => !!this.updatingId() && this.updatingId() === this.statusConfirmTarget()?.id
  );

  showWorkLocationDetails(item: WorkLocationResponseDto): void {
    this.selectedWorkLocation.set(item);
  }

  workLocationDetails(item: WorkLocationResponseDto): RecordDetailItem[] {
    return [
      { label: 'نام محل کار', value: item.name || '—' },
      { label: 'عرض جغرافیایی', value: String(item.latitude) },
      { label: 'طول جغرافیایی', value: String(item.longitude) },
      { label: 'شعاع مجاز', value: `${item.allowedRadiusInMeters} متر` },
      { label: 'روش ثبت حضور', value: this.attendanceMethodLabel(item) },
      { label: 'وضعیت QR', value: this.qrLabel(item) },
      { label: 'مدل QR', value: item.qrCodeMode || '—' },
      { label: 'بازه چرخش QR', value: item.qrRotationIntervalMinutes ? `${item.qrRotationIntervalMinutes} دقیقه` : '—' },
      { label: 'وضعیت محل کار', value: item.isActive ? 'فعال' : 'غیرفعال' },
    ];
  }

  ngOnInit(): void {
    this.loadWorkLocations();
  }

  /** GET /api/WorkLocations/work-locations (organization resolved from the JWT). */
  loadWorkLocations(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.workLocationService
      .getWorkLocations()
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (items) => this.workLocations.set(items ?? []),
        error: (error) => {
          this.workLocations.set([]);
          this.errorMessage.set(parseApiError(error).message);
        },
      });
  }

  onSearchInput(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
    this.page.set(1);
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.statusFilter.set('all');
    this.page.set(1);
  }

  qrLabel(item: WorkLocationResponseDto): string {
    if (!item.qrCodeEnabled) {
      return 'QR غیرفعال';
    }
    return `QR ${qrModeLabel(item.qrCodeMode)}`;
  }

  /** Persisted attendance verification method, shown in the list. */
  attendanceMethodLabel(item: WorkLocationResponseDto): string {
    return getWorkLocationAttendanceMethodLabel(
      toWorkLocationAttendanceVerificationMethod(item.attendanceVerificationMode)
    );
  }

  /** Activation is safe and immediate; deactivation asks for confirmation. */
  requestStatusToggle(item: WorkLocationResponseDto): void {
    if (this.updatingId()) {
      return;
    }

    if (item.isActive) {
      this.statusConfirmTarget.set(item);
      return;
    }

    this.updateStatus(item, true);
  }

  confirmDeactivate(): void {
    const target = this.statusConfirmTarget();
    if (target) {
      this.updateStatus(target, false);
    }
  }

  cancelDeactivate(): void {
    if (!this.updatingId()) {
      this.statusConfirmTarget.set(null);
    }
  }

  private updateStatus(item: WorkLocationResponseDto, isActive: boolean): void {
    // Re-send the persisted method so a partial PUT never drops it. If the API
    // value cannot be resolved, abort instead of overwriting it with a guess.
    const method = toWorkLocationAttendanceVerificationMethod(
      item.attendanceVerificationMode
    );
    if (!method) {
      this.actionError.set(
        'روش اعتبارسنجی این محل کار در سرور مشخص نیست؛ ابتدا آن را در صفحهٔ ویرایش انتخاب کنید.'
      );
      return;
    }

    const request: UpdateWorkLocationDto = {
      name: item.name,
      latitude: Number(item.latitude),
      longitude: Number(item.longitude),
      allowedRadiusInMeters: Number(item.allowedRadiusInMeters),
      isActive,
      attendanceVerificationMode: method,
    };

    this.actionError.set(null);
    this.updatingId.set(item.id);

    this.workLocationService
      .updateWorkLocation(item.id, request)
      .pipe(finalize(() => this.updatingId.set(null)))
      .subscribe({
        next: (updated) => {
          this.workLocations.update((items) =>
            items.map((current) => (current.id === updated.id ? updated : current))
          );
          this.statusConfirmTarget.set(null);
          this.notificationService.showSuccess(
            isActive ? 'محل کار فعال شد.' : 'محل کار غیرفعال شد.'
          );
        },
        error: (error) => {
          this.actionError.set(parseApiError(error).message);
          this.statusConfirmTarget.set(null);
        },
      });
  }
}

export { CenterManagerWorkLocationsListComponent as WorkLocationsListComponent };
