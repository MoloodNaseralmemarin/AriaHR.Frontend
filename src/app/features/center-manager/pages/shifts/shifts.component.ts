import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';

import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ToastComponent } from '../../../../shared/components/toast/toast.component';

import { ShiftService } from '../../services/shift.service';
import { ShiftDto } from '../../models/shift.dto';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';

@Component({
  selector: 'app-center-shifts',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    DeleteConfirmationComponent,
    PageHeaderComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    ToastComponent, PersianDigitsPipe],
  templateUrl: './shifts.component.html',
  styleUrls: ['./shifts.component.css'],
})
export class ShiftsComponent implements OnInit {
  private readonly shiftService = inject(ShiftService);
  private readonly router = inject(Router);

  readonly shifts = signal<ShiftDto[]>([]);
  readonly isLoading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly togglingId = signal<string | null>(null);
  readonly pendingStatus = signal<ShiftDto | null>(null);
  readonly pendingDelete = signal<ShiftDto | null>(null);
  readonly deletingId = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly toastMessage = signal<string | null>(null);

  readonly isConfirmBusy = computed(
    () => !!this.togglingId() && this.togglingId() === this.pendingStatus()?.id
  );

  readonly isDeleteBusy = computed(
    () => !!this.deletingId() && this.deletingId() === this.pendingDelete()?.id
  );

  ngOnInit(): void {
    this.loadShifts();
  }

  loadShifts(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.shiftService.getShifts().subscribe({
      next: (data) => {
        this.shifts.set(data || []);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(
          err?.error?.message || 'خطا در دریافت لیست شیفت‌ها. لطفاً دوباره تلاش کنید.'
        );
      },
    });
  }

  /** Opens the confirmation dialog; the API call only runs after confirmation. */
  requestStatusChange(shift: ShiftDto): void {
    if (this.togglingId()) return;

    this.actionError.set(null);
    this.pendingStatus.set(shift);
  }

  confirmStatusChange(reason?: string): void {
    const shift = this.pendingStatus();
    if (!shift || this.togglingId()) return;

    const nextIsActive = !shift.isActive;
    this.togglingId.set(shift.id);

    const action$ = nextIsActive
      ? this.shiftService.activateShift(shift.id)
      : this.shiftService.deactivateShift(shift.id, reason);

    action$.subscribe({
      next: (updatedShift) => {
        this.togglingId.set(null);
        this.pendingStatus.set(null);
        this.shifts.update((list) =>
          list.map((item) =>
            item.id === shift.id
              ? { ...item, isActive: updatedShift ? updatedShift.isActive : nextIsActive }
              : item
          )
        );
        this.toastMessage.set(
          nextIsActive ? 'شیفت با موفقیت فعال شد.' : 'شیفت با موفقیت غیرفعال شد.'
        );
      },
      error: (err) => {
        this.togglingId.set(null);
        this.pendingStatus.set(null);
        this.actionError.set(
          err?.error?.message || 'خطا در تغییر وضعیت شیفت. لطفاً مجدداً تلاش نمایید.'
        );
      },
    });
  }

  cancelStatusChange(): void {
    if (!this.togglingId()) {
      this.pendingStatus.set(null);
    }
  }

  /** Opens the delete dialog; nothing is removed from the API until the user confirms. */
  requestDelete(shift: ShiftDto): void {
    if (this.deletingId()) return;

    this.actionError.set(null);
    this.pendingDelete.set(shift);
  }

  confirmDelete(): void {
    const shift = this.pendingDelete();
    if (!shift || this.deletingId()) return;

    this.deletingId.set(shift.id);

    this.shiftService.deleteShift(shift.id).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.pendingDelete.set(null);
        this.shifts.update((list) => list.filter((item) => item.id !== shift.id));
        this.toastMessage.set('شیفت با موفقیت حذف شد.');
      },
      error: (err) => {
        this.deletingId.set(null);
        this.pendingDelete.set(null);
        this.actionError.set(
          err?.error?.message || 'خطا در حذف شیفت. لطفاً مجدداً تلاش نمایید.'
        );
      },
    });
  }

  cancelDelete(): void {
    if (!this.deletingId()) {
      this.pendingDelete.set(null);
    }
  }

  onAddShift(): void {
    this.router.navigate(['/center-manager/shifts/create']);
  }
}
