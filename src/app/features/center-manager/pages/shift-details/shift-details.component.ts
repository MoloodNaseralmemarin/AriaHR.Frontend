import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpContext } from '@angular/common/http';
import { finalize } from 'rxjs';

import { ShiftService } from '../../services/shift.service';
import { ShiftDto } from '../../models/shift.dto';
import { parseApiError } from '../../../../core/http/api-error.util';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { formatDurationMinutes, isOvernightRange, normalizeTimeString, resolveShiftDurationMinutes } from '../../utils/shift-form.util';

@Component({
  selector: 'app-center-shift-details',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeaderComponent, StatusBadgeComponent, SkeletonLoaderComponent, EmptyStateComponent, PersianDigitsPipe, JalaliPipe],
  templateUrl: './shift-details.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShiftDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly shiftService = inject(ShiftService);
  private readonly silentContext = new HttpContext().set(SILENT_API_ERROR, true);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly shift = signal<ShiftDto | null>(null);

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => this.loadShiftDetails(params.get('id')));
  }

  loadShiftDetails(id = this.route.snapshot.paramMap.get('id')): void {
    if (!id) {
      this.error.set('شناسه شیفت معتبر نیست.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    this.shiftService.getShiftById(id, this.silentContext)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (shift) => this.shift.set(shift),
        error: (err) => {
          this.shift.set(null);
          this.error.set(parseApiError(err).message || 'دریافت اطلاعات شیفت انجام نشد.');
        },
      });
  }

  getStatusLabel(isActive: boolean): string {
    return isActive ? 'فعال' : 'غیرفعال';
  }

  displayTime(value: string): string {
    return normalizeTimeString(value);
  }

  isOvernight(shift: ShiftDto): boolean {
    return isOvernightRange(shift.startTime, shift.endTime);
  }

  durationLabel(shift: ShiftDto): string {
    return formatDurationMinutes(resolveShiftDurationMinutes(shift));
  }
}
