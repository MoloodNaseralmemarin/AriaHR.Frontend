import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, finalize } from 'rxjs';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { ListPaginationComponent } from '../../../../shared/components/list-pagination/list-pagination.component';
import { ListResultsMetaComponent } from '../../../../shared/components/list-results-meta/list-results-meta.component';
import { ViewDetailsActionComponent } from '../../../../shared/components/view-details-action/view-details-action.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { AuthService } from '../../../../core/auth/auth.service';
import { EmployeeService } from '../../../employees/services/employee.service';
import { ReportService } from '../../services/report.service';
import { EmployeeDirectoryReportItemDto } from '../../models/report.models';
import { parseApiError } from '../../../../core/http/api-error.util';

@Component({
  selector: 'app-employee-directory',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeaderComponent, ListPaginationComponent, ListResultsMetaComponent, ViewDetailsActionComponent, StatusBadgeComponent, EmptyStateComponent, SkeletonLoaderComponent, PersianDigitsPipe],
  templateUrl: './employee-directory.component.html',
  styleUrls: ['./employee-directory.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeDirectoryComponent implements OnInit {
  private readonly reportService = inject(ReportService);
  private readonly employeeService = inject(EmployeeService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly items = signal<EmployeeDirectoryReportItemDto[]>([]);
  readonly totalCount = signal(0);
  readonly pageNumber = signal(1);
  readonly pageSize = signal(20);
  readonly totalPages = computed(() =>
    this.totalCount() === 0 || this.pageSize() <= 0
      ? 0
      : Math.ceil(this.totalCount() / this.pageSize())
  );

  readonly imageUrls = signal<Map<string, string>>(new Map());
  private imageSubscriptions = new Subscription();
  private imageRequestVersion = 0;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.cancelImageRequests();
      this.revokeImageUrls();
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    const organizationId = this.authService.userDetails()?.organizationId ?? undefined;

    this.reportService
      .getEmployeeDirectory({
        organizationId,
        page: this.pageNumber(),
        pageSize: this.pageSize(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (response) => {
          const page = response?.data;
          const list = page?.items ?? [];
          this.items.set(list);
          this.totalCount.set(page?.totalCount ?? 0);
          this.loadImages(list);
        },
        error: (error) => {
          this.cancelImageRequests();
          this.revokeImageUrls();
          this.items.set([]);
          this.totalCount.set(0);
          this.errorMessage.set(parseApiError(error).message);
        },
      });
  }

  loadImages(items: EmployeeDirectoryReportItemDto[]): void {
    this.cancelImageRequests();
    this.revokeImageUrls();
    this.imageRequestVersion += 1;
    const version = this.imageRequestVersion;

    items.forEach((item) => {
      if (!item.profileImageUrl) return;
      const sub = this.employeeService.getProfileImage(item.employeeId).subscribe({
        next: (blob) => {
          if (version !== this.imageRequestVersion) return;
          if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
          const url = URL.createObjectURL(blob);
          this.imageUrls.update((current) => {
            const next = new Map(current);
            const previous = next.get(item.employeeId);
            if (previous) {
              URL.revokeObjectURL(previous);
            }
            next.set(item.employeeId, url);
            return next;
          });
        },
        error: () => {
          // Keep fallback initials on failure.
        },
      });
      this.imageSubscriptions.add(sub);
    });
  }

  cancelImageRequests(): void {
    this.imageSubscriptions.unsubscribe();
    this.imageSubscriptions = new Subscription();
  }

  revokeImageUrls(): void {
    const current = this.imageUrls();
    current.forEach((url) => {
      if (typeof URL !== 'undefined') URL.revokeObjectURL(url);
    });
    this.imageUrls.set(new Map());
  }

  get resultStart(): number {
    return this.totalCount() === 0 ? 0 : (this.pageNumber() - 1) * this.pageSize() + 1;
  }

  get resultEnd(): number {
    return Math.min(this.pageNumber() * this.pageSize(), this.totalCount());
  }

  goToPage(page: number): void {
    if (page < 1 || (this.totalPages() > 0 && page > this.totalPages())) return;
    this.pageNumber.set(page);
    this.load();
  }

  onRetry(): void {
    this.load();
  }

  getFullName(item: EmployeeDirectoryReportItemDto): string {
    return `${item.firstName ?? ''} ${item.lastName ?? ''}`.trim() || 'کارمند';
  }

  getInitials(item: EmployeeDirectoryReportItemDto): string {
    const name = this.getFullName(item);
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '؟';
    const first = parts[0]?.charAt(0) ?? '';
    const second = parts.length > 1 ? parts[1]?.charAt(0) ?? '' : '';
    return `${first}${second}`;
  }

  getImageUrl(item: EmployeeDirectoryReportItemDto): string | null {
    return this.imageUrls().get(item.employeeId) ?? null;
  }
}
