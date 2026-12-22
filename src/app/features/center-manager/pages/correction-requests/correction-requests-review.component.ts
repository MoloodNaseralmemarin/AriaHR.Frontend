import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';

import { AuthService } from '../../../../core/auth/auth.service';
import { AttendanceService } from '../../../employee/services/attendance.service';
import {
  AttendanceCorrectionRequestDto,
  ReviewAttendanceCorrectionRequestDto,
} from '../../../employee/models/attendance-correction.models';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ToastComponent, ToastTone } from '../../../../shared/components/toast/toast.component';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';

@Component({
  selector: 'app-correction-requests-review',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, EmptyStateComponent, ToastComponent, JalaliPipe],
  template: `
    <div class="space-y-6">
      <app-toast [message]="toastMessage()" [tone]="toastTone()"></app-toast>
      <h1 class="text-lg font-bold text-slate-900">بررسی درخواست‌های اصلاح حضور</h1>

      @if (isLoading()) {
        <div class="h-24 animate-pulse rounded-2xl bg-slate-200"></div>
      } @else if (requests().length === 0) {
        <app-empty-state title="درخواستی وجود ندارد" description="در حال حاضر درخواست اصلاح حضور در انتظار بررسی نیست."></app-empty-state>
      } @else {
        <div class="space-y-4">
          @for (req of requests(); track req.id) {
            <div class="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p class="text-sm font-bold text-slate-900">کارمند: {{ req.employeeId }}</p>
                  <p class="text-xs text-slate-500">تاریخ حضور: <bdi dir="ltr">{{ req.attendanceDate }}</bdi></p>
                  <p class="text-xs text-slate-500">نوع: {{ req.correctionType }}</p>
                </div>
                <span class="rounded-lg bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-700">{{ req.status }}</span>
              </div>
              <p class="text-xs text-slate-600">علت: {{ req.reason }}</p>
              @if (req.requestedCheckInTimeUtc) { <p class="text-xs text-slate-500">ورود درخواستی: <bdi dir="ltr">{{ req.requestedCheckInTimeUtc | jalali }}</bdi></p> }
              @if (req.requestedCheckOutTimeUtc) { <p class="text-xs text-slate-500">خروج درخواستی: <bdi dir="ltr">{{ req.requestedCheckOutTimeUtc | jalali }}</bdi></p> }

              @if (rejectingId() === req.id) {
                <div class="space-y-2">
                  <textarea [value]="rejectReason()" (input)="rejectReason.set($any($event.target).value)" rows="2" placeholder="علت رد (الزامی)" class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"></textarea>
                  <div class="flex gap-2">
                    <button type="button" (click)="confirmReject(req)" [disabled]="isActing()" class="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50">تأیید رد</button>
                    <button type="button" (click)="cancelReject()" class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">انصراف</button>
                  </div>
                </div>
              } @else {
                <div class="flex gap-2">
                  <button type="button" (click)="approve(req)" [disabled]="isActing() || !canApprove(req)" class="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                    تأیید
                  </button>
                  <button type="button" (click)="startReject(req.id)" [disabled]="isActing()" class="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50">
                    رد
                  </button>
                </div>
                @if (!canApprove(req)) {
                  <p class="text-[11px] text-amber-600">امکان تأیید درخواست خود وجود ندارد.</p>
                }
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CorrectionRequestsReviewComponent implements OnInit {
  private readonly attendanceService = inject(AttendanceService);
  private readonly authService = inject(AuthService);

  readonly isLoading = signal(true);
  readonly isActing = signal(false);
  readonly requests = signal<AttendanceCorrectionRequestDto[]>([]);
  readonly rejectingId = signal<string | null>(null);
  readonly rejectReason = signal('');

  readonly toastMessage = signal('');
  readonly toastTone = signal<ToastTone>('success');

  readonly currentUserId = computed(() => this.authService.currentUser()?.id ?? this.authService.userDetails()?.id ?? '');

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.attendanceService.getPendingCorrectionRequests().subscribe({
      next: (res) => {
        this.requests.set(res ?? []);
        this.isLoading.set(false);
      },
      error: () => {
        this.requests.set([]);
        this.isLoading.set(false);
      },
    });
  }

  canApprove(req: AttendanceCorrectionRequestDto): boolean {
    // Frontend safeguard: do not allow self-approval. Backend is final authority.
    return req.employeeId !== this.currentUserId();
  }

  approve(req: AttendanceCorrectionRequestDto): void {
    if (this.isActing()) return;
    this.isActing.set(true);
    const review: ReviewAttendanceCorrectionRequestDto = { decision: 'Approve' };
    this.attendanceService.reviewCorrectionRequest(req.id, review).subscribe({
      next: () => {
        this.isActing.set(false);
        this.toastMessage.set('درخواست تأیید شد.');
        this.toastTone.set('success');
        this.load();
      },
      error: (err) => {
        this.isActing.set(false);
        const msg = err?.error?.detail || err?.error?.title || 'عملیات انجام نشد.';
        this.toastMessage.set(msg);
        this.toastTone.set('error');
      },
    });
  }

  startReject(id: string): void {
    this.rejectingId.set(id);
    this.rejectReason.set('');
  }

  cancelReject(): void {
    this.rejectingId.set(null);
    this.rejectReason.set('');
  }

  confirmReject(req: AttendanceCorrectionRequestDto): void {
    if (this.isActing()) return;
    const reason = this.rejectReason().trim();
    if (!reason) {
      this.toastMessage.set('علت رد الزامی است.');
      this.toastTone.set('error');
      return;
    }
    this.isActing.set(true);
    const review: ReviewAttendanceCorrectionRequestDto = { decision: 'Reject', rejectionReason: reason };
    this.attendanceService.reviewCorrectionRequest(req.id, review).subscribe({
      next: () => {
        this.isActing.set(false);
        this.rejectingId.set(null);
        this.rejectReason.set('');
        this.toastMessage.set('درخواست رد شد.');
        this.toastTone.set('success');
        this.load();
      },
      error: (err) => {
        this.isActing.set(false);
        const msg = err?.error?.detail || err?.error?.title || 'عملیات انجام نشد.';
        this.toastMessage.set(msg);
        this.toastTone.set('error');
      },
    });
  }
}
