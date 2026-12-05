import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { ToastComponent } from '../../../../shared/components/toast/toast.component';
import { AccountInfoCardComponent } from '../../../../shared/components/account-info-card/account-info-card.component';
import { SystemHealthCardComponent } from '../../../../shared/components/system-health-card/system-health-card.component';
import { TimeInputComponent } from '../../../../shared/components/time-input/time-input.component';
import { ORGANIZATION_TYPE_OPTIONS } from '../../../organizations/models/organization-type.enum';
import { AuthService } from '../../../../core/auth/auth.service';
import { OrganizationService } from '../../../organizations/services/organization.service';
import {
  AttendanceMethod,
  ATTENDANCE_METHOD_OPTIONS,
  CenterAttendanceMethod,
  toCenterAttendanceMethod,
} from '../../../organizations/models/attendance-method.dto';

/**
 * /center/settings
 * UI-only settings screen: center information, work settings and
 * notification toggles. "ذخیره تغییرات" only shows a success toast —
 * there is no backend call.
 */
@Component({
  selector: 'app-center-settings',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PageHeaderComponent,
    ToastComponent,
    AccountInfoCardComponent,
    SystemHealthCardComponent,
    TimeInputComponent,
  ],
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.css'],
})
export class SettingsComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly organizationService = inject(OrganizationService);

  // Center information
  centerName = signal('مرکز سلامت بهار');
  centerType = signal<number | string>('1');
  phoneNumber = signal('021-88991234');
  address = signal('تهران، خیابان ولیعصر، پلاک ۱۲۴');

  // Work settings
  geoRadius = signal('150');
  workStart = signal('08:00');
  workEnd = signal('16:00');
  attendanceGraceMinutes = signal('15');

  // Attendance method (center-level)
  attendanceMethod = signal<AttendanceMethod>('Both');
  readonly attendanceMethodOptions = ATTENDANCE_METHOD_OPTIONS;

  // Notification settings
  notifyRequests = signal(true);
  notifyAbsence = signal(true);
  notifyLate = signal(false);

  showSavedToast = signal(false);

  readonly centerTypeOptions = ORGANIZATION_TYPE_OPTIONS;

  ngOnInit(): void {
    const orgId = this.authService.userDetails()?.organizationId;
    if (!orgId) return;
    this.organizationService.getAttendanceMethod(orgId).subscribe({
      next: (res) => {
        const method = this.toMethod(res?.attendanceMethod);
        if (method) this.attendanceMethod.set(method);
      },
    });
  }

  private toMethod(
    value: AttendanceMethod | CenterAttendanceMethod | number | undefined
  ): AttendanceMethod | null {
    if (value === 'QrCodeOnly' || value === 'GpsOnly' || value === 'Both') return value;
    if (value === 0) return 'QrCodeOnly';
    if (value === 1) return 'GpsOnly';
    if (value === 2) return 'Both';

    // Center-level enum names returned by newer backend versions.
    const centerMethod = toCenterAttendanceMethod(value);
    if (centerMethod === 'GPS_ONLY') return 'GpsOnly';
    if (centerMethod === 'GPS_AND_QR') return 'Both';
    return null;
  }

  private toNumber(value: AttendanceMethod): number {
    if (value === 'QrCodeOnly') return 0;
    if (value === 'GpsOnly') return 1;
    return 2;
  }

  toggle(field: 'notifyRequests' | 'notifyAbsence' | 'notifyLate'): void {
    this[field].update((v) => !v);
  }

  onSave(): void {
    const orgId = this.authService.userDetails()?.organizationId;
    if (orgId) {
      this.organizationService
        .updateAttendanceMethod(orgId, this.toNumber(this.attendanceMethod()))
        .subscribe({
          next: () => {
            this.showSavedToast.set(true);
            setTimeout(() => this.showSavedToast.set(false), 2500);
          },
          error: () => {
            this.showSavedToast.set(true);
            setTimeout(() => this.showSavedToast.set(false), 2500);
          },
        });
      return;
    }
    this.showSavedToast.set(true);
    setTimeout(() => this.showSavedToast.set(false), 2500);
  }
}
