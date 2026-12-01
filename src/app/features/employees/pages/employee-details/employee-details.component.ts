import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { EmployeeService } from '../../services/employee.service';
import { EmployeeResponseDto } from '../../models/employee-response.dto';
import { EmployeeAvatarComponent } from '../../components/employee-avatar/employee-avatar.component';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';

@Component({
  selector: 'app-employee-details',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    PageHeaderComponent,
    StatusBadgeComponent,
    SkeletonLoaderComponent,
    EmptyStateComponent,
    JalaliPipe,
    PersianDigitsPipe,
    EmployeeAvatarComponent,
  ],
  templateUrl: './employee-details.component.html',
  styleUrls: ['./employee-details.component.css'],
})
export class EmployeeDetailsComponent implements OnInit {
  private readonly employeeService = inject(EmployeeService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly basePath = signal<string>('/center-manager/employees');

  readonly employee = signal<EmployeeResponseDto | null>(null);
  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.basePath.set(
      this.router.url.startsWith('/system-admin')
        ? '/system-admin/employees'
        : '/center-manager/employees'
    );

    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('شناسه کارمند نامعتبر است.');
      this.isLoading.set(false);
      return;
    }

    this.loadEmployee(id);
  }

  loadEmployee(id: string): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.employeeService.getEmployeeById(id).subscribe({
      next: (employee) => {
        this.employee.set(employee);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(
          err?.error?.message || 'خطا در دریافت اطلاعات کارمند.'
        );
        this.isLoading.set(false);
      },
    });
  }

  getFullName(emp: EmployeeResponseDto): string {
    const name = `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.trim();
    return name || 'کارمند';
  }

  getGenderLabel(gender?: string | null): string {
    if (!gender) return 'تعیین نشده';
    if (gender === 'Male' || gender === 'مرد') return 'مرد';
    if (gender === 'Female' || gender === 'زن') return 'زن';
    return gender;
  }
}
