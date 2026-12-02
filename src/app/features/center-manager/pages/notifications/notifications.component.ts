import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ToastComponent, ToastTone } from '../../../../shared/components/toast/toast.component';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';

import { NotificationService } from '../../../notifications/services/notification.service';
import {
  MessagePriorityLabels,
  MessageTypeLabels,
  MessagePriority,
  MessageType,
} from '../../../notifications/models/message-enums';
import { CreateNotificationDto } from '../../../notifications/models/notification.dto';
import {
  MessageRecipientStatus,
  NotificationMessage,
} from '../../../notifications/models/notification.models';
import { EmployeeService } from '../../../employees/services/employee.service';
import { EmployeeResponseDto } from '../../../employees/models/employee-response.dto';

type ActiveTab = 'inbox' | 'sent';
type ReadFilter = 'all' | 'unread';

interface EmployeeRecipientOption {
  userId: string;
  name: string;
  personnelCode: string;
}

/**
 * Center Manager notification center.
 *
 * Reads, acknowledgments, recipient statistics and message creation are backed
 * by `/api/notifications`. The backend exposes no reply/thread endpoint, so the
 * reply UI that only lived in browser memory has been removed instead of being
 * presented as a persisted conversation.
 */
@Component({
  selector: 'app-center-notifications',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    PageHeaderComponent,
    EmptyStateComponent,
    ToastComponent,
    JalaliPipe,
    PersianDigitsPipe,
  ],
  templateUrl: './notifications.component.html',
  styleUrls: ['./notifications.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationsComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly notificationService = inject(NotificationService);
  private readonly employeeService = inject(EmployeeService);
  private readonly destroyRef = inject(DestroyRef);

  readonly activeTab = signal<ActiveTab>('inbox');
  readonly readFilter = signal<ReadFilter>('all');
  readonly searchQuery = signal<string>('');

  readonly messages = signal<NotificationMessage[]>([]);
  readonly isLoading = signal<boolean>(true);
  readonly loadError = signal<string | null>(null);

  readonly selectedMessage = signal<NotificationMessage | null>(null);
  readonly selectedRecipients = signal<MessageRecipientStatus[]>([]);
  readonly recipientsLoading = signal<boolean>(false);
  readonly recipientsError = signal<string | null>(null);

  readonly isComposeOpen = signal<boolean>(false);
  readonly isSubmitting = signal<boolean>(false);
  readonly isAcknowledging = signal<boolean>(false);
  readonly isMarkingAllRead = signal<boolean>(false);

  readonly toastMessage = signal<string>('');
  readonly toastTone = signal<ToastTone>('success');

  composeForm!: FormGroup;

  readonly MessageType = MessageType;
  readonly MessagePriority = MessagePriority;
  readonly MessageTypeLabels = MessageTypeLabels;
  readonly MessagePriorityLabels = MessagePriorityLabels;

  readonly employeeOptions = signal<EmployeeRecipientOption[]>([]);
  readonly employeesLoading = signal<boolean>(false);
  readonly employeesError = signal<string | null>(null);

  /** Unread items of the inbox, never of the sent list. */
  readonly unreadCount = signal<number>(0);

  readonly filteredNotifications = computed(() => {
    let list = this.messages();
    const query = this.searchQuery().trim().toLowerCase();
    const filter = this.readFilter();

    if (filter === 'unread') {
      list = list.filter((m) => !m.isRead);
    }

    if (query) {
      list = list.filter(
        (m) =>
          m.title.toLowerCase().includes(query) || m.content.toLowerCase().includes(query)
      );
    }

    return list;
  });

  ngOnInit(): void {
    this.initComposeForm();
    this.loadMessages();
    this.loadEmployees();
  }

  private initComposeForm(): void {
    this.composeForm = this.fb.group({
      title: ['', [Validators.required, Validators.minLength(3)]],
      content: ['', [Validators.required, Validators.minLength(5)]],
      messageType: [MessageType.Information, [Validators.required]],
      messagePriority: [MessagePriority.Normal, [Validators.required]],
      recipientType: ['Organization', [Validators.required]],
      recipientIds: [[] as string[]],
      requiresAcknowledgment: [false],
    });
  }

  loadMessages(): void {
    this.isLoading.set(true);
    this.loadError.set(null);

    const request$ =
      this.activeTab() === 'inbox'
        ? this.notificationService.getInbox()
        : this.notificationService.getSent();

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => {
        const list = res ?? [];
        this.messages.set(list);
        if (this.activeTab() === 'inbox') {
          this.unreadCount.set(list.filter((m) => !m.isRead).length);
        }
        this.isLoading.set(false);
      },
      error: () => {
        this.messages.set([]);
        if (this.activeTab() === 'inbox') {
          this.unreadCount.set(0);
        }
        this.loadError.set(
          this.activeTab() === 'inbox'
            ? 'دریافت پیام‌های صندوق ورودی انجام نشد.'
            : 'دریافت پیام‌های ارسالی انجام نشد.'
        );
        this.isLoading.set(false);
      },
    });
  }

  loadEmployees(): void {
    this.employeesLoading.set(true);
    this.employeesError.set(null);

    this.employeeService
      .getEmployees()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (employees: EmployeeResponseDto[]) => {
          const options = (employees ?? [])
            .filter((employee) => employee.isActive !== false)
            .map((employee) => ({
              userId: String(employee.userId ?? ''),
              name: `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() || 'کارمند',
              personnelCode: employee.personnelCode || '—',
            }))
            .filter((employee) => employee.userId.length > 0);

          this.employeeOptions.set(options);
          this.employeesLoading.set(false);
        },
        error: () => {
          this.employeeOptions.set([]);
          this.employeesLoading.set(false);
          this.employeesError.set('دریافت لیست پرسنل انجام نشد. لطفاً دوباره تلاش کنید.');
        },
      });
  }

  setActiveTab(tab: ActiveTab): void {
    if (this.activeTab() === tab && !this.loadError()) {
      return;
    }
    this.activeTab.set(tab);
    this.loadMessages();
  }

  setReadFilter(filter: ReadFilter): void {
    this.readFilter.set(filter);
  }

  onSearch(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.searchQuery.set(val);
  }

  openMessageDetails(msg: NotificationMessage): void {
    this.selectedMessage.set(msg);
    this.recipientsError.set(null);
    this.selectedRecipients.set([]);

    if (!msg.isRead) {
      this.notificationService.markAsRead(msg.id).subscribe({
        next: () => {
          this.messages.update((list) =>
            list.map((m) => (m.id === msg.id ? { ...m, isRead: true } : m))
          );
          this.unreadCount.update((count) => Math.max(0, count - 1));
          this.selectedMessage.update((m) => (m ? { ...m, isRead: true } : null));
        },
        error: () => this.triggerToast('ثبت وضعیت خوانده‌شدن پیام انجام نشد.', 'error'),
      });
    }

    if (this.activeTab() === 'sent') {
      this.loadRecipients(msg.id);
    }
  }

  acknowledgeMessage(msg: NotificationMessage): void {
    if (this.isAcknowledging() || msg.isAcknowledged) return;

    this.isAcknowledging.set(true);
    this.notificationService.acknowledgeMessage(msg.id).subscribe({
      next: (res) => {
        this.isAcknowledging.set(false);
        const acknowledgedAt = res.acknowledgedAt;
        this.messages.update((list) =>
          list.map((m) =>
            m.id === msg.id ? { ...m, isRead: true, isAcknowledged: true, acknowledgedAt } : m
          )
        );
        if (this.selectedMessage()?.id === msg.id) {
          this.selectedMessage.update((m) =>
            m ? { ...m, isRead: true, isAcknowledged: true, acknowledgedAt } : null
          );
        }
        this.triggerToast('تأیید دریافت پیام با موفقیت ثبت شد.', 'success');
      },
      error: () => {
        this.isAcknowledging.set(false);
        this.triggerToast('خطا در ثبت تأیید دریافت. لطفاً مجدداً تلاش نمایید.', 'error');
      },
    });
  }

  closeDetails(): void {
    this.selectedMessage.set(null);
    this.selectedRecipients.set([]);
    this.recipientsError.set(null);
  }

  loadRecipients(id: string): void {
    this.recipientsLoading.set(true);
    this.recipientsError.set(null);

    this.notificationService
      .getRecipientStatuses(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.selectedRecipients.set(res ?? []);
          this.recipientsLoading.set(false);
        },
        error: () => {
          this.selectedRecipients.set([]);
          this.recipientsError.set('دریافت وضعیت دریافت‌کنندگان انجام نشد.');
          this.recipientsLoading.set(false);
        },
      });
  }

  markAllAsRead(): void {
    if (this.isMarkingAllRead()) {
      return;
    }

    const unread = this.messages().filter((m) => !m.isRead && m.id);
    if (unread.length === 0) {
      return;
    }

    this.isMarkingAllRead.set(true);
    forkJoin(unread.map((m) => this.notificationService.markAsRead(m.id)))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isMarkingAllRead.set(false);
          this.messages.update((list) => list.map((m) => ({ ...m, isRead: true })));
          this.unreadCount.set(0);
          this.triggerToast('همه اعلان‌ها خوانده‌شده شدند.', 'success');
        },
        error: () => {
          this.isMarkingAllRead.set(false);
          this.triggerToast('ثبت خوانده‌شدن همه اعلان‌ها انجام نشد.', 'error');
          this.loadMessages();
        },
      });
  }

  openCompose(): void {
    this.composeForm.reset({
      title: '',
      content: '',
      messageType: MessageType.Information,
      messagePriority: MessagePriority.Normal,
      recipientType: 'Organization',
      recipientIds: [],
      requiresAcknowledgment: false,
    });
    if (this.employeeOptions().length === 0) {
      this.loadEmployees();
    }
    this.isComposeOpen.set(true);
  }

  closeCompose(): void {
    if (this.isSubmitting()) {
      return;
    }
    this.isComposeOpen.set(false);
  }

  onRecipientTypeChange(type: 'Organization' | 'Specific'): void {
    this.composeForm.patchValue({ recipientType: type });
    if (type === 'Specific') {
      this.composeForm.patchValue({ recipientIds: [] });
    }
  }

  toggleEmployeeSelection(userId: string): void {
    const current: string[] = this.composeForm.get('recipientIds')?.value || [];
    if (current.includes(userId)) {
      this.composeForm.patchValue({ recipientIds: current.filter((x) => x !== userId) });
    } else {
      this.composeForm.patchValue({ recipientIds: [...current, userId] });
    }
  }

  isEmployeeSelected(userId: string): boolean {
    const current: string[] = this.composeForm.get('recipientIds')?.value || [];
    return current.includes(userId);
  }

  submitCompose(): void {
    if (this.composeForm.invalid || this.isSubmitting()) {
      this.composeForm.markAllAsTouched();
      return;
    }

    if (this.employeesLoading()) {
      this.triggerToast('لیست پرسنل هنوز در حال دریافت است.', 'info');
      return;
    }

    if (this.employeeOptions().length === 0) {
      this.triggerToast('لیست پرسنل در دسترس نیست؛ ارسال پیام انجام نشد.', 'error');
      return;
    }

    const val = this.composeForm.getRawValue();
    const selectedIds: string[] = val.recipientIds ?? [];
    const recipientUserIds =
      val.recipientType === 'Organization'
        ? this.employeeOptions().map((e) => e.userId)
        : selectedIds;

    if (recipientUserIds.length === 0) {
      this.triggerToast('حداقل یک گیرنده انتخاب کنید.', 'error');
      return;
    }

    const payload: CreateNotificationDto = {
      title: String(val.title).trim(),
      message: String(val.content).trim(),
      type: Number(val.messageType),
      priority: Number(val.messagePriority),
      requiresAcknowledgment: !!val.requiresAcknowledgment,
      publishStartAtUtc: new Date().toISOString(),
      expiresAtUtc: null,
      recipientUserIds,
      recipientOrganizationIds: [],
      relatedEntityId: null,
      relatedEntityType: null,
    };

    this.isSubmitting.set(true);
    this.notificationService
      .createNotification(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.isComposeOpen.set(false);
          this.triggerToast('پیام با موفقیت ارسال شد.', 'success');
          this.loadMessages();
        },
        error: () => {
          this.isSubmitting.set(false);
          this.triggerToast('خطا در ارسال پیام. پیام ارسال نشد.', 'error');
        },
      });
  }

  triggerToast(message: string, tone: ToastTone): void {
    this.toastMessage.set(message);
    this.toastTone.set(tone);
  }

  getTypeBadgeClass(type: MessageType): string {
    switch (type) {
      case MessageType.Critical:
        return 'bg-rose-100 text-rose-700 border-rose-200';
      case MessageType.Warning:
        return 'bg-amber-100 text-amber-700 border-amber-200';
      case MessageType.Success:
        return 'bg-emerald-100 text-emerald-700 border-slate-200';
      default:
        return 'bg-blue-100 text-blue-700 border-blue-200';
    }
  }

  getPriorityBadgeClass(priority: MessagePriority): string {
    switch (priority) {
      case MessagePriority.Urgent:
        return 'bg-rose-50 text-rose-600 border-rose-200';
      case MessagePriority.High:
        return 'bg-amber-50 text-amber-600 border-amber-200';
      default:
        return 'bg-slate-100 text-slate-600 border-slate-200';
    }
  }
}
