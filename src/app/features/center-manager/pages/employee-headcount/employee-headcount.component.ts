import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { AuthService } from '../../../../core/auth/auth.service';
import { ReportService } from '../../services/report.service';
import { EmployeeHeadcountReportDto } from '../../models/report.models';
import { parseApiError } from '../../../../core/http/api-error.util';

@Component({
  selector: 'app-employee-headcount',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeaderComponent, EmptyStateComponent, SkeletonLoaderComponent, PersianDigitsPipe],
  templateUrl: './employee-headcount.component.html',
  styleUrls: ['./employee-headcount.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeHeadcountComponent implements OnInit {
  private readonly reportService = inject(ReportService);
  private readonly authService = inject(AuthService);

  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly report = signal<EmployeeHeadcountReportDto | null>(null);

  readonly hasData = computed(() => this.report() !== null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    const organizationId = this.authService.userDetails()?.organizationId ?? undefined;

    this.reportService
      .getEmployeeHeadcount(organizationId)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (response) => this.report.set(response?.data ?? null),
        error: (error) => {
          this.report.set(null);
          this.errorMessage.set(parseApiError(error).message);
        },
      });
  }

  onRetry(): void {
    this.load();
  }
}
