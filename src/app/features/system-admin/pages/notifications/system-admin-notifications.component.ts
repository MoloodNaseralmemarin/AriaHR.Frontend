import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
import { JalaliDateTimePipe } from '../../../../shared/pipes/jalali-date-time.pipe';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { NotificationService as AppToastService } from '../../../../core/services/notification.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';

import { NotificationService } from '../../../notifications/services/notification.service';
import {
  MessagePriority,
  MessagePriorityLabels,
  MessageType,
  MessageTypeLabels,
  PublicationStatus,
  PublicationStatusLabels,
} from '../../../notifications/models/message-enums';
import {
  MessageRecipientStatus,
  NotificationMessage,
  NotificationStatistics,
} from '../../../notifications/models/notification.models';
import { CreateNotificationDto, UpdateNotificationDto } from '../../../notifications/models/notification.dto';
import { OrganizationService } from '../../../organizations/services/organization.service';
import { OrganizationListItemDto } from '../../../organizations/models/organization-list-item.dto';

type ActiveTab = 'inbox' | 'sent';
type ReadFilter = 'all' | 'unread';
type ComposeMode = 'create' | 'edit';

interface RecipientOption {
  id: string;
  name: string;
  managerName: string;
  isActive: boolean;
}

function recipientsRequired(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  return Array.isArray(value) && value.length > 0 ? null : { recipientsRequired: true };
}

function expirationAfterPublication(group: AbstractControl): ValidationErrors | null {
  const start = group.get('publicationStart')?.value;
  const end = group.get('expiration')?.value;
  if (!start || !end) {
    return null;
  }

  const startDate = new Date(start);
  const endDate = new Date(end);
  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    return { invalidDate: true };
  }

  return endDate.getTime() > startDate.getTime() ? null : { expirationBeforePublication: true };
}

@Component({
  selector: 'app-system-admin-notifications',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    PageHeaderComponent,
    EmptyStateComponent,
    DeleteConfirmationComponent,
    JalaliDateTimePipe,
    PersianDigitsPipe,
  ],
  templateUrl: './system-admin-notifications.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemAdminNotificationsComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly notificationService = inject(NotificationService);
  private readonly organizationService = inject(OrganizationService);
  private readonly toast = inject(AppToastService);
  private readonly persianDateService = inject(PersianDateService);

  readonly activeTab = signal<ActiveTab>('inbox');
  readonly readFilter = signal<ReadFilter>('all');
  readonly searchQuery = signal<string>('');

  readonly messages = signal<NotificationMessage[]>([]);
  readonly isLoading = signal<boolean>(true);
  readonly listError = signal<string | null>(null);

  readonly statistics = signal<NotificationStatistics | null>(null);
  readonly isLoadingStatistics = signal<boolean>(false);

  readonly selectedMessage = signal<NotificationMessage | null>(null);
  readonly selectedRecipients = signal<MessageRecipientStatus[]>([]);
  readonly isLoadingRecipients = signal<boolean>(false);
  readonly recipientsError = signal<string | null>(null);

  readonly isComposeOpen = signal<boolean>(false);
  readonly isSubmitting = signal<boolean>(false);
  readonly composeMode = signal<ComposeMode>('create');
  readonly editingMessageId = signal<string | null>(null);
  readonly composeError = signal<string | null>(null);

  readonly recipientOptions = signal<RecipientOption[]>([]);
  readonly isRecipientOptionsLoading = signal<boolean>(false);
  readonly recipientOptionsError = signal<string | null>(null);
  readonly recipientSearch = signal<string>('');
  readonly selectedRecipientIds = signal<string[]>([]);
  private recipientOptionsLoaded = false;

  readonly messageToCancel = signal<NotificationMessage | null>(null);
  readonly isCancelling = signal<boolean>(false);

  composeForm!: FormGroup;

  readonly MessageType = MessageType;
  readonly MessagePriority = MessagePriority;
  readonly PublicationStatus = PublicationStatus;
  readonly MessageTypeLabels = MessageTypeLabels;
  readonly MessagePriorityLabels = MessagePriorityLabels;
  readonly PublicationStatusLabels = PublicationStatusLabels;

  readonly inboxUnreadCount = computed(() =>
    this.activeTab() === 'inbox' ? this.messages().filter((m) => !m.isRead).length : 0
  );

  readonly selectedRecipientCount = computed(() => this.selectedRecipientIds().length);

  readonly filteredRecipientOptions = computed<RecipientOption[]>(() => {
    const query = this.recipientSearch().trim().toLowerCase();
    const options = this.recipientOptions();
    if (!query) {
      return options;
    }
    return options.filter(
      (option) =>
        option.name.toLowerCase().includes(query) ||
        option.managerName.toLowerCase().includes(query)
    );
  });

  readonly selectableRecipientCount = computed(
    () => this.filteredRecipientOptions().filter((option) => option.isActive).length
  );

  readonly filteredMessages = computed(() => {
    let list = this.messages();
    const query = this.searchQuery().trim().toLowerCase();
    const filter = this.readFilter();

    if (this.activeTab() === 'inbox' && filter === 'unread') {
      list = list.filter((m) => !m.isRead);
    }

    if (query) {
      list = list.filter(
        (m) =>
          m.title.toLowerCase().includes(query) ||
          m.content.toLowerCase().includes(query) ||
          m.senderName.toLowerCase().includes(query)
      );
    }

    return list;
  });

  ngOnInit(): void {
    this.initComposeForm();
    this.loadMessages();
    this.loadStatistics();
  }

  private initComposeForm(): void {
    this.composeForm = this.fb.group(
      {
        title: ['', [Validators.required, Validators.minLength(3)]],
        content: ['', [Validators.required, Validators.minLength(5)]],
        messageType: [MessageType.Information, [Validators.required]],
        messagePriority: [MessagePriority.Normal, [Validators.required]],
        recipientIds: [[] as string[], [recipientsRequired]],
        requiresAcknowledgment: [false],
        publicationStart: [''],
        expiration: [''],
      },
      { validators: [expirationAfterPublication] }
    );
  }

  // ----- Message list -------------------------------------------------------

  loadMessages(): void {
    this.isLoading.set(true);
    this.listError.set(null);

    const request =
      this.activeTab() === 'inbox'
        ? this.notificationService.getInbox()
        : this.notificationService.getSent();

    request.subscribe({
      next: (res) => {
        this.messages.set(res ?? []);
        this.isLoading.set(false);
      },
      error: () => {
        this.listError.set(
          this.activeTab() === 'inbox'
            ? 'خطا در دریافت پیام‌های ورودی. لطفاً دوباره تلاش کنید.'
            : 'خطا در دریافت پیام‌های ارسالی. لطفاً دوباره تلاش کنید.'
        );
        this.isLoading.set(false);
      },
    });
  }

  loadStatistics(): void {
    this.isLoadingStatistics.set(true);
    this.notificationService.getStatistics().subscribe({
      next: (stats) => {
        this.statistics.set(stats);
        this.isLoadingStatistics.set(false);
      },
      error: () => {
        this.statistics.set(null);
        this.isLoadingStatistics.set(false);
      },
    });
  }

  setActiveTab(tab: ActiveTab): void {
    if (this.activeTab() === tab) {
      return;
    }
    this.activeTab.set(tab);
    this.closeDetails();
    this.loadMessages();
    this.loadStatistics();
    if (tab === 'inbox') {
      this.notificationService.loadUnreadCount().subscribe();
    }
  }

  setReadFilter(filter: ReadFilter): void {
    this.readFilter.set(filter);
  }

  onSearch(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchQuery.set(value);
  }

  // ----- Details ------------------------------------------------------------

  openMessageDetails(message: NotificationMessage): void {
    this.selectedMessage.set(message);
    this.recipientsError.set(null);

    if (this.activeTab() === 'inbox') {
      this.selectedRecipients.set([]);
      if (!message.isRead) {
        this.notificationService.markAsRead(message.id).subscribe({
          next: () => {
            this.messages.update((list) =>
              list.map((m) => (m.id === message.id ? { ...m, isRead: true } : m))
            );
            if (this.selectedMessage()?.id === message.id) {
              this.selectedMessage.update((m) => (m ? { ...m, isRead: true } : null));
            }
          },
          error: () => {
            // Read state stays unchanged; the API error is surfaced globally.
          },
        });
      }
      return;
    }

    this.loadRecipients(message.id);
  }

  closeDetails(): void {
    this.selectedMessage.set(null);
    this.selectedRecipients.set([]);
    this.recipientsError.set(null);
  }

  getExpirationDate(message: NotificationMessage): string | null {
    return message.expiration || null;
  }

  loadRecipients(id: string): void {
    this.isLoadingRecipients.set(true);
    this.recipientsError.set(null);
    this.selectedRecipients.set([]);

    this.notificationService.getRecipientStatuses(id).subscribe({
      next: (statuses) => {
        this.selectedRecipients.set(
          statuses.map((recipient) => ({
            ...recipient,
            recipientName:
              recipient.recipientName?.trim() ||
              recipient.organizationName?.trim() ||
              'گیرنده نامشخص',
          }))
        );
        this.isLoadingRecipients.set(false);
      },
      error: () => {
        this.recipientsError.set('خطا در دریافت وضعیت دریافت‌کنندگان پیام.');
        this.isLoadingRecipients.set(false);
      },
    });
  }

  // ----- Recipient selection ------------------------------------------------

  loadRecipientOptions(): void {
    if (this.recipientOptionsLoaded || this.isRecipientOptionsLoading()) {
      return;
    }

    this.isRecipientOptionsLoading.set(true);
    this.recipientOptionsError.set(null);

    this.organizationService.getOrganizations().subscribe({
      next: (organizations: OrganizationListItemDto[]) => {
        const mapped = (organizations ?? []).map((organization) => ({
          id: String(organization.id),
          name: organization.name?.trim() || 'مرکز بدون نام',
          managerName: organization.managerFullName?.trim() || '',
          isActive: organization.isActive !== false,
        }));
        this.recipientOptions.set(mapped);
        this.recipientOptionsLoaded = true;
        this.isRecipientOptionsLoading.set(false);
      },
      error: () => {
        this.recipientOptions.set([]);
        this.recipientOptionsError.set('خطا در دریافت فهرست مراکز. لطفاً دوباره تلاش کنید.');
        this.isRecipientOptionsLoading.set(false);
      },
    });
  }

  retryRecipientOptions(): void {
    this.recipientOptionsLoaded = false;
    this.loadRecipientOptions();
  }

  onRecipientSearch(event: Event): void {
    this.recipientSearch.set((event.target as HTMLInputElement).value);
  }

  toggleRecipient(id: string): void {
    const option = this.recipientOptions().find((item) => item.id === id);
    if (option && !option.isActive) {
      return;
    }
    const current = this.selectedRecipientIds();
    this.setRecipientSelection(
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
    );
  }

  isRecipientSelected(id: string): boolean {
    return this.selectedRecipientIds().includes(id);
  }

  selectAllRecipients(): void {
    const ids = this.filteredRecipientOptions()
      .filter((option) => option.isActive)
      .map((option) => option.id);
    this.setRecipientSelection(Array.from(new Set([...this.selectedRecipientIds(), ...ids])));
  }

  clearRecipientSelection(): void {
    this.setRecipientSelection([]);
  }

  private setRecipientSelection(ids: string[]): void {
    this.selectedRecipientIds.set(ids);
    this.composeForm.get('recipientIds')?.setValue(ids);
    this.composeForm.get('recipientIds')?.markAsTouched();
  }

  // ----- Compose / edit -----------------------------------------------------

  openCompose(): void {
    this.composeMode.set('create');
    this.editingMessageId.set(null);
    this.composeError.set(null);
    this.recipientSearch.set('');
    this.selectedRecipientIds.set([]);
    this.composeForm.reset({
      title: '',
      content: '',
      messageType: MessageType.Information,
      messagePriority: MessagePriority.Normal,
      recipientIds: [],
      requiresAcknowledgment: false,
      publicationStart: '',
      expiration: '',
    });
    this.loadRecipientOptions();
    this.isComposeOpen.set(true);
  }

  openEdit(message: NotificationMessage): void {
    if (!this.canEditMessage(message)) {
      this.toast.showError(this.editBlockedReason(message));
      return;
    }

    this.loadRecipientOptions();
    this.composeError.set(null);
    this.recipientSearch.set('');

    this.notificationService.getRecipientStatuses(message.id).subscribe({
      next: (recipients) => {
        const organizationIds = Array.from(
          new Set(
            recipients
              .map((recipient) => recipient.organizationId)
              .filter((id): id is string => !!id)
          )
        );
        this.startEditing(message, organizationIds);
      },
      error: () => {
        this.startEditing(message, []);
      },
    });
  }

  private startEditing(message: NotificationMessage, organizationIds: string[]): void {
    this.composeMode.set('edit');
    this.editingMessageId.set(message.id);
    this.selectedRecipientIds.set([]);
    this.composeForm.reset({
      title: message.title,
      content: message.content,
      messageType: this.toNumericEnum(message.messageType, MessageType.Information),
      messagePriority: this.toNumericEnum(message.messagePriority, MessagePriority.Normal),
      recipientIds: [],
      requiresAcknowledgment: message.requiresAcknowledgment,
      publicationStart: this.toLocalInputValue(message.publicationStart),
      expiration: this.toLocalInputValue(message.expiration),
    });
    this.setRecipientSelection(organizationIds);
    this.isComposeOpen.set(true);
  }

  closeCompose(): void {
    if (this.isSubmitting()) {
      return;
    }
    this.isComposeOpen.set(false);
    this.composeError.set(null);
  }

  canEditMessage(message: NotificationMessage): boolean {
    return (
      this.activeTab() === 'sent' &&
      message.status !== PublicationStatus.Deactivated &&
      (message.readCount ?? 0) === 0 &&
      (message.acknowledgedCount ?? 0) === 0
    );
  }

  editBlockedReason(message: NotificationMessage): string {
    if (message.status === PublicationStatus.Deactivated) {
      return 'پیام لغو‌شده قابل ویرایش نیست.';
    }
    return 'این پیام توسط گیرندگان مشاهده یا تایید شده است و ویرایش آن مجاز نیست.';
  }

  submitCompose(): void {
    if (this.isSubmitting()) {
      return;
    }

    if (this.composeForm.invalid || this.selectedRecipientIds().length === 0) {
      this.composeForm.markAllAsTouched();
      return;
    }

    const value = this.composeForm.getRawValue();
    this.isSubmitting.set(true);
    this.composeError.set(null);

    const publishStart = value.publicationStart
      ? new Date(value.publicationStart)
      : new Date();
    const expires = value.expiration ? new Date(value.expiration) : null;

    const publishStartAtUtc = isNaN(publishStart.getTime())
      ? new Date().toISOString()
      : publishStart.toISOString();
    const expiresAtUtc =
      expires && !isNaN(expires.getTime()) ? expires.toISOString() : null;

    const editingId = this.editingMessageId();
    if (editingId) {
      const update: UpdateNotificationDto = {
        title: value.title.trim(),
        message: value.content.trim(),
        type: Number(value.messageType),
        priority: Number(value.messagePriority),
        requiresAcknowledgment: !!value.requiresAcknowledgment,
        expiresAtUtc,
        recipientUserIds: [],
        recipientOrganizationIds: this.selectedRecipientIds(),
      };

      this.notificationService.updateNotification(editingId, update).subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.isComposeOpen.set(false);
          this.toast.showSuccess('پیام با موفقیت ویرایش شد.');
          this.activeTab.set('sent');
          this.loadMessages();
          this.loadStatistics();
          if (this.selectedMessage()?.id === editingId) {
            this.loadRecipients(editingId);
          }
        },
        error: (error) => {
          this.isSubmitting.set(false);
          this.composeError.set(this.resolveErrorMessage(error, 'خطا در ویرایش پیام. لطفاً دوباره تلاش کنید.'));
        },
      });
      return;
    }

    const create: CreateNotificationDto = {
      title: value.title.trim(),
      message: value.content.trim(),
      type: Number(value.messageType),
      priority: Number(value.messagePriority),
      requiresAcknowledgment: !!value.requiresAcknowledgment,
      publishStartAtUtc,
      expiresAtUtc,
      recipientUserIds: [],
      recipientOrganizationIds: this.selectedRecipientIds(),
      relatedEntityId: null,
      relatedEntityType: null,
    };

    this.notificationService.createNotification(create).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.isComposeOpen.set(false);
        this.toast.showSuccess('پیام با موفقیت ایجاد و ارسال شد.');
        this.activeTab.set('sent');
        this.loadMessages();
        this.loadStatistics();
      },
      error: (error) => {
        this.isSubmitting.set(false);
        this.composeError.set(this.resolveErrorMessage(error, 'خطا در ارسال پیام. لطفاً دوباره تلاش کنید.'));
      },
    });
  }

  // ----- Cancellation -------------------------------------------------------

  requestCancel(message: NotificationMessage): void {
    this.messageToCancel.set(message);
  }

  closeCancelDialog(): void {
    if (this.isCancelling()) {
      return;
    }
    this.messageToCancel.set(null);
  }

  confirmCancel(): void {
    const message = this.messageToCancel();
    if (!message || this.isCancelling()) {
      return;
    }

    this.isCancelling.set(true);
    this.notificationService.cancelNotification(message.id).subscribe({
      next: (updated) => {
        this.isCancelling.set(false);
        this.messageToCancel.set(null);
        this.messages.update((list) =>
          list.map((item) =>
            item.id === message.id
              ? {
                  ...item,
                  status: updated.status ?? PublicationStatus.Deactivated,
                }
              : item
          )
        );
        if (this.selectedMessage()?.id === message.id) {
          this.selectedMessage.update((current) =>
            current ? { ...current, status: updated.status ?? PublicationStatus.Deactivated } : null
          );
        }
        this.toast.showSuccess('پیام لغو شد و از دسترس گیرندگان خارج گردید.');
        this.loadMessages();
        this.loadStatistics();
      },
      error: () => {
        this.isCancelling.set(false);
      },
    });
  }

  // ----- Presentation helpers ----------------------------------------------

  statusLabel(message: NotificationMessage): string {
    return PublicationStatusLabels[message.status] ?? 'نامشخص';
  }

  statusClass(message: NotificationMessage): string {
    switch (message.status) {
      case PublicationStatus.Draft:
        return 'bg-slate-100 text-slate-600 border-slate-200';
      case PublicationStatus.Deactivated:
        return 'bg-rose-50 text-rose-600 border-rose-200';
      default:
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
  }

  /**
   * Local datetime-local values are interpreted in the browser timezone and
   * rendered in the Persian calendar; they are never re-converted on submit.
   */
  persianDateTimeForInput(name: 'publicationStart' | 'expiration'): string {
    const raw = this.composeForm?.get(name)?.value;
    if (!raw) {
      return '';
    }
    const date = new Date(raw);
    return isNaN(date.getTime()) ? '' : this.persianDateService.toJalaliDateTime(date);
  }

  fieldError(name: string): string | null {
    const control = this.composeForm.get(name);
    if (!control || !control.invalid || !(control.touched || control.dirty)) {
      return null;
    }

    if (control.hasError('required') || control.hasError('recipientsRequired')) {
      return 'این فیلد الزامی است.';
    }
    if (control.hasError('minlength')) {
      const required = control.getError('minlength')?.requiredLength ?? 0;
      return `حداقل ${required} کاراکتر وارد کنید.`;
    }
    return 'مقدار وارد شده معتبر نیست.';
  }

  publicationWindowError(): string | null {
    if (!this.composeForm.hasError('expirationBeforePublication')) {
      return null;
    }
    const expiration = this.composeForm.get('expiration');
    return expiration?.touched || expiration?.dirty
      ? 'تاریخ انقضا باید بعد از تاریخ انتشار باشد.'
      : null;
  }

  /**
   * Selects bind numeric enum values; tolerate string enum payloads from
   * older API responses so edit mode never resets the field to an empty option.
   */
  private toNumericEnum<T extends number>(value: unknown, fallback: T): number {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
  }

  private toLocalInputValue(iso?: string | null): string {
    if (!iso) {
      return '';
    }
    const date = new Date(iso);
    if (isNaN(date.getTime())) {
      return '';
    }
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  private resolveErrorMessage(error: unknown, fallback: string): string {
    const detail = (error as { error?: { detail?: string; title?: string } })?.error;
    return detail?.detail?.trim() || detail?.title?.trim() || fallback;
  }
}
