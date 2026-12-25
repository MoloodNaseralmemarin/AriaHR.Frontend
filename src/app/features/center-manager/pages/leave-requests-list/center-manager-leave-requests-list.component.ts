import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { ListToolbarComponent } from '../../../../shared/components/list-toolbar/list-toolbar.component';
import { ListPaginationComponent } from '../../../../shared/components/list-pagination/list-pagination.component';
import { ListResultsMetaComponent } from '../../../../shared/components/list-results-meta/list-results-meta.component';
import { ViewDetailsActionComponent } from '../../../../shared/components/view-details-action/view-details-action.component';
import { BadgeTone, StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { LeaveRequestService } from '../../../employee/services/leave-request.service';
import { LeaveRequestDto, LeaveRequestStatus, LeaveType } from '../../../employee/models/leave-request.model';
import { formatTimeRange, toAsciiDigits } from '../../../../shared/utils/time.util';

type StatusFilterOption = 'all' | LeaveRequestStatus;
type TypeFilterOption = 'all' | LeaveType;

const PAGE_SIZE = 10;

@Component({
  selector: 'app-center-manager-leave-requests-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    ListToolbarComponent,
    ListPaginationComponent,
    ListResultsMetaComponent,
    ViewDetailsActionComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    PersianDigitsPipe,
    JalaliPipe,
  ],
  templateUrl: './center-manager-leave-requests-list.component.html',
  styleUrls: ['./center-manager-leave-requests-list.component.css'],
})
export class CenterManagerLeaveRequestsListComponent implements OnInit {
  private readonly leaveRequestService = inject(LeaveRequestService);
  private readonly route = inject(ActivatedRoute);

  readonly isLoading = signal(true);
  readonly errorMsg = signal<string | null>(null);
  readonly requests = signal<LeaveRequestDto[]>([]);

  readonly selectedStatusFilter = signal<StatusFilterOption>('all');
  readonly selectedTypeFilter = signal<TypeFilterOption>('all');
  readonly searchTerm = signal('');
  readonly page = signal(1);
  readonly pageSize = PAGE_SIZE;

  readonly filteredRequests = computed(() => {
    let list = this.requests();
    const status = this.selectedStatusFilter();
    const type = this.selectedTypeFilter();
    const term = toAsciiDigits(this.searchTerm().trim()).toLowerCase();

    if (status !== 'all') {
      list = list.filter((r) => r.status === status);
    }

    if (type !== 'all') {
      list = list.filter((r) => r.leaveType === type);
    }

    if (term) {
      list = list.filter(
        (r) =>
          toAsciiDigits(`${r.employeeName ?? ''} ${r.employeeFullName ?? ''} ${r.categoryName ?? ''} ${r.reason ?? ''}`).toLowerCase().includes(term)
      );
    }

    return list;
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredRequests().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(Math.max(1, this.page()), this.totalPages()));
  readonly paginatedRequests = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filteredRequests().slice(start, start + this.pageSize);
  });
  readonly pendingCount = computed(() => this.requests().filter((r) => r.status === 'pending').length);
  readonly approvedCount = computed(() => this.requests().filter((r) => r.status === 'approved').length);
  readonly rejectedCount = computed(() => this.requests().filter((r) => r.status === 'rejected').length);
  readonly cancelledCount = computed(() => this.requests().filter((r) => r.status === 'cancelled').length);

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      const statusParam = params['status'];
      if (statusParam && ['pending', 'approved', 'rejected', 'cancelled'].includes(statusParam.toLowerCase())) {
        this.selectedStatusFilter.set(statusParam.toLowerCase() as LeaveRequestStatus);
      }
    });

    this.loadRequests();
  }

  loadRequests(): void {
    this.isLoading.set(true);
    this.errorMsg.set(null);

    this.leaveRequestService.getAllLeaveRequests().subscribe({
      next: (data) => {
        this.requests.set(data || []);
        this.isLoading.set(false);
      },
      error: (err) => {
        const message =
          err?.error?.message ||
          err?.message ||
          'خطایی در دریافت لیست درخواست‌های مرخصی رخ داد.';
        this.errorMsg.set(message);
        this.isLoading.set(false);
      },
    });
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.selectedStatusFilter.set('all');
    this.selectedTypeFilter.set('all');
    this.page.set(1);
  }

  setStatusFilter(filter: StatusFilterOption): void {
    this.selectedStatusFilter.set(filter);
    this.page.set(1);
  }

  setTypeFilter(filter: TypeFilterOption): void {
    this.selectedTypeFilter.set(filter);
    this.page.set(1);
  }

  onSearchChange(value: string): void {
    this.searchTerm.set(value);
    this.page.set(1);
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) this.page.set(page);
  }

  get resultStart(): number { return this.filteredRequests().length ? (this.currentPage() - 1) * this.pageSize + 1 : 0; }
  get resultEnd(): number { return Math.min(this.currentPage() * this.pageSize, this.filteredRequests().length); }

  getStatusLabel(status: LeaveRequestStatus): string {
    switch (status) {
      case 'approved':
        return 'تأیید شده';
      case 'rejected':
        return 'رد شده';
      case 'cancelled':
        return 'لغو شده';
      case 'pending':
      default:
        return 'در انتظار بررسی';
    }
  }

  getStatusTone(status: LeaveRequestStatus): BadgeTone {
    switch (status) {
      case 'approved':
        return 'success';
      case 'rejected':
        return 'danger';
      case 'cancelled':
        return 'neutral';
      case 'pending':
      default:
        return 'warning';
    }
  }

  getLeaveTypeLabel(type: LeaveType): string {
    return type === 'hourly' ? 'ساعتی' : 'روزانه';
  }

  getTimeDisplay(req: LeaveRequestDto): string {
    if (req.leaveType === 'hourly' && req.startTime && req.endTime) {
      return formatTimeRange(req.startTime, req.endTime);
    }
    return '---';
  }
}
