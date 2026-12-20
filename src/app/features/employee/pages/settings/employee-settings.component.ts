import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';

import { AuthService } from '../../../../core/auth/auth.service';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { AccountInfoCardComponent } from '../../../../shared/components/account-info-card/account-info-card.component';
import { SystemHealthCardComponent } from '../../../../shared/components/system-health-card/system-health-card.component';
import { EmployeeDeviceManagementComponent } from '../../components/device-management/employee-device-management.component';

@Component({
  selector: 'app-employee-settings',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent, AccountInfoCardComponent, SystemHealthCardComponent, EmployeeDeviceManagementComponent],
  template: `
    <div class="space-y-6">
      <!-- Standardized Page Header -->
      <app-page-header
        title="تنظیمات حساب کاربری"
        subtitle="اطلاعات حساب، مشخصات شغلی و امنیت ورود به سامانه"
      ></app-page-header>

      <!-- Settings Cards Container -->
      <div class="space-y-5">
        <!-- Account & Profile Information (shared card across the three dashboards) -->
        <app-account-info-card
          title="پروفایل و اطلاعات کاربری"
          subtitle="اطلاعات حساب کارمند و مشخصات ثبت شده در سامانه آریا"
          [showProfileLink]="true"
          profileRoute="/employee/profile"
          profileLinkLabel="مشاهده پروفایل کامل"
        ></app-account-info-card>

        <!-- Technical & Operational System Info (shared card across the three dashboards) -->
        <app-system-health-card></app-system-health-card>

        <!-- Device management -->
        <app-employee-device-management></app-employee-device-management>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeSettingsComponent implements OnInit {
  private readonly authService = inject(AuthService);

  ngOnInit(): void {
    if (!this.authService.userDetails() && this.authService.isAuthenticated()) {
      this.authService.getCurrentUser().subscribe();
    }
  }
}
