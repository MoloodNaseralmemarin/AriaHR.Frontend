import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { of, throwError } from 'rxjs';

import { SystemAdminNotificationsComponent } from './system-admin-notifications.component';
import { NotificationService } from '../../../notifications/services/notification.service';
import { OrganizationService } from '../../../organizations/services/organization.service';
import { NotificationService as AppToastService } from '../../../../core/services/notification.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';

const statistics = {
  sentMessages: 5,
  unsentMessages: 2,
  readMessages: 3,
  unreadMessages: 2,
  draftMessages: 1,
  scheduledMessages: 1,
  cancelledMessages: 0,
  totalRecipients: 10,
  readRecipients: 7,
  acknowledgedRecipients: 4,
};

function organization(id: string, name: string, managerFullName: string | null, isActive = true) {
  return {
    id,
    name,
    code: id,
    organizationType: 1,
    managerFullName,
    managerMobile: '09120000000',
    centerPhone: null,
    isActive,
    createdAtUtc: '2026-08-01T00:00:00Z',
  };
}

function sentMessage(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sent-1',
    title: 'اطلاعیه ارسالی',
    content: 'متن اطلاعیه ارسالی',
    messageType: 1,
    messagePriority: 1,
    status: 2,
    senderName: 'زهرا کریمی',
    createdAt: '2026-08-25T08:30:00Z',
    publicationStart: '2026-08-25T08:00:00Z',
    expiration: '2026-09-01T00:00:00Z',
    isRead: false,
    requiresAcknowledgment: true,
    isAcknowledged: false,
    recipientCount: 2,
    readCount: 0,
    acknowledgedCount: 0,
    ...overrides,
  };
}

describe('SystemAdminNotificationsComponent (Isolated Tests)', () => {
  let component: SystemAdminNotificationsComponent;
  let mockNotificationService: any;
  let mockOrganizationService: any;
  let mockToast: any;

  beforeEach(() => {
    mockNotificationService = {
      getInbox: vi.fn().mockReturnValue(of([sentMessage({ id: 'inbox-1', isRead: false })])),
      getSent: vi.fn().mockReturnValue(of([sentMessage()])),
      getRecipientStatuses: vi.fn().mockReturnValue(
        of([
          {
            recipientId: 'user-1',
            recipientName: 'سارا محمدی',
            organizationId: 'org-1',
            organizationName: 'کلینیک آریا',
            isRead: true,
            readAt: '2026-08-25T10:00:00Z',
            isAcknowledged: false,
          },
        ])
      ),
      markAsRead: vi.fn().mockReturnValue(of(undefined)),
      createNotification: vi.fn().mockReturnValue(of({ id: 'new-1' })),
      updateNotification: vi.fn().mockReturnValue(of(sentMessage({ title: 'ویرایش‌شده' }))),
      cancelNotification: vi.fn().mockReturnValue(of(sentMessage({ status: 3 }))),
      getStatistics: vi.fn().mockReturnValue(of(statistics)),
      loadUnreadCount: vi.fn().mockReturnValue(of(2)),
    };

    mockOrganizationService = {
      getOrganizations: vi.fn().mockReturnValue(
        of([
          organization('org-1', 'کلینیک آریا', 'سارا محمدی'),
          organization('org-2', 'مرکز پارس', 'علی رضایی'),
          organization('org-3', 'مرکز غیرفعال', null, false),
        ])
      ),
      getRecentOrganizations: vi.fn().mockReturnValue(of([])),
    };

    mockToast = {
      showSuccess: vi.fn(),
      showError: vi.fn(),
    };

    const injector = Injector.create({
      providers: [
        FormBuilder,
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: OrganizationService, useValue: mockOrganizationService },
        { provide: AppToastService, useValue: mockToast },
        { provide: PersianDateService, useClass: PersianDateService },
        SystemAdminNotificationsComponent,
      ],
    });

    runInInjectionContext(injector, () => {
      component = injector.get(SystemAdminNotificationsComponent);
    });
  });

  it('loads inbox messages and real statistics on init', () => {
    component.ngOnInit();

    expect(mockNotificationService.getInbox).toHaveBeenCalled();
    expect(mockNotificationService.getStatistics).toHaveBeenCalled();
    expect(component.messages().length).toBe(1);
    expect(component.statistics()?.sentMessages).toBe(5);
    expect(component.statistics()?.unsentMessages).toBe(2);
    expect(component.statistics()?.readMessages).toBe(3);
    expect(component.statistics()?.unreadMessages).toBe(2);
  });

  it('loads all eligible centers instead of recently created ones', () => {
    component.ngOnInit();
    component.openCompose();

    expect(mockOrganizationService.getOrganizations).toHaveBeenCalled();
    expect(mockOrganizationService.getRecentOrganizations).not.toHaveBeenCalled();
    expect(component.recipientOptions().length).toBe(3);
    expect(component.recipientOptions()[2].isActive).toBe(false);
  });

  it('filters centers by name and manager name while preserving selection', () => {
    component.ngOnInit();
    component.openCompose();
    component.toggleRecipient('org-1');

    component.recipientSearch.set('پارس');
    expect(component.filteredRecipientOptions().length).toBe(1);
    expect(component.filteredRecipientOptions()[0].id).toBe('org-2');

    component.recipientSearch.set('سارا');
    expect(component.filteredRecipientOptions().length).toBe(1);
    expect(component.filteredRecipientOptions()[0].id).toBe('org-1');

    component.recipientSearch.set('ناموجود');
    expect(component.filteredRecipientOptions().length).toBe(0);
    expect(component.isRecipientSelected('org-1')).toBe(true);
  });

  it('selects multiple centers, ignores inactive ones, and reports the count', () => {
    component.ngOnInit();
    component.openCompose();

    component.selectAllRecipients();
    expect(component.selectedRecipientIds()).toEqual(['org-1', 'org-2']);
    expect(component.selectedRecipientCount()).toBe(2);

    component.toggleRecipient('org-3');
    expect(component.selectedRecipientIds()).not.toContain('org-3');

    component.clearRecipientSelection();
    expect(component.selectedRecipientCount()).toBe(0);
  });

  it('creates one notification for multiple organizations without mixing user and organization ids', () => {
    component.ngOnInit();
    component.openCompose();

    component.composeForm.patchValue({
      title: 'اطلاعیه چند مرکزی',
      content: 'متن اطلاعیه برای چند مرکز',
    });
    component.toggleRecipient('org-1');
    component.toggleRecipient('org-2');

    expect(component.composeForm.valid).toBe(true);
    component.submitCompose();

    expect(mockNotificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'اطلاعیه چند مرکزی',
        message: 'متن اطلاعیه برای چند مرکز',
        recipientOrganizationIds: ['org-1', 'org-2'],
        recipientUserIds: [],
      }),
      expect.anything()
    );
    expect(component.isComposeOpen()).toBe(false);
    expect(component.activeTab()).toBe('sent');
    expect(mockToast.showSuccess).toHaveBeenCalled();
    expect(mockNotificationService.getStatistics).toHaveBeenCalledTimes(2);
  });

  it('submits the UTC ISO instants chosen through the Jalali date/time pickers', () => {
    component.ngOnInit();
    component.openCompose();
    component.composeForm.patchValue({
      title: 'اطلاعیه زمان‌بندی‌شده',
      content: 'متن اطلاعیه زمان‌بندی‌شده',
      publicationStart: '2026-08-25T06:30:00.000Z',
      expiration: '2026-09-01T20:00:00.000Z',
    });
    component.toggleRecipient('org-1');

    component.submitCompose();

    expect(mockNotificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        publishStartAtUtc: '2026-08-25T06:30:00.000Z',
        expiresAtUtc: '2026-09-01T20:00:00.000Z',
      }),
      expect.anything()
    );
  });

  it('keeps the form open and shows an inline error when creation fails', () => {
    mockNotificationService.createNotification.mockReturnValue(
      throwError(() => ({ error: { detail: 'برای مرکز «مرکز غیرفعال» مدیر فعالی ثبت نشده است.' } }))
    );

    component.ngOnInit();
    component.openCompose();
    component.composeForm.patchValue({
      title: 'عنوان تست خطا',
      content: 'متن تست خطا که باید حفظ شود',
    });
    component.toggleRecipient('org-1');
    component.submitCompose();

    expect(component.isSubmitting()).toBe(false);
    expect(component.isComposeOpen()).toBe(true);
    expect(component.composeForm.get('title')?.value).toBe('عنوان تست خطا');
    expect(component.composeError()).toContain('مدیر فعالی ثبت نشده است');
  });

  it('validates the expiration window against the publication time', () => {
    component.ngOnInit();
    component.openCompose();

    component.composeForm.patchValue({
      title: 'عنوان معتبر',
      content: 'متن معتبر برای ارسال',
      publicationStart: '2026-08-25T10:00',
      expiration: '2026-08-24T10:00',
    });
    component.toggleRecipient('org-1');

    expect(component.composeForm.hasError('expirationBeforePublication')).toBe(true);
    expect(component.composeForm.valid).toBe(false);
  });

  it('opens sent message details with recipient names from the API', () => {
    component.ngOnInit();
    component.setActiveTab('sent');

    const message = component.messages()[0];
    component.openMessageDetails(message);

    expect(mockNotificationService.getRecipientStatuses).toHaveBeenCalledWith('sent-1');
    expect(component.selectedRecipients().length).toBe(1);
    expect(component.selectedRecipients()[0].recipientName).toBe('سارا محمدی');
    expect(component.selectedRecipients()[0].organizationName).toBe('کلینیک آریا');
    expect(component.getExpirationDate(message)).toBe('2026-09-01T00:00:00Z');
  });

  it('marks an unread inbox message as read when opened', () => {
    component.ngOnInit();
    const message = component.messages()[0];
    component.openMessageDetails(message);

    expect(mockNotificationService.markAsRead).toHaveBeenCalledWith('inbox-1');
    expect(component.selectedMessage()?.id).toBe('inbox-1');
  });

  it('edits an undelivered message with its organization recipients pre-selected', () => {
    component.ngOnInit();
    component.setActiveTab('sent');
    const message = component.messages()[0];
    component.openMessageDetails(message);

    component.openEdit(message);

    expect(component.composeMode()).toBe('edit');
    expect(component.editingMessageId()).toBe('sent-1');
    expect(component.selectedRecipientIds()).toEqual(['org-1']);
    expect(component.composeForm.get('title')?.value).toBe('اطلاعیه ارسالی');

    component.composeForm.patchValue({ title: 'عنوان اصلاح شده' });
    component.submitCompose();

    expect(mockNotificationService.updateNotification).toHaveBeenCalledWith(
      'sent-1',
      expect.objectContaining({
        title: 'عنوان اصلاح شده',
        recipientOrganizationIds: ['org-1'],
        recipientUserIds: [],
      }),
      expect.anything()
    );
    expect(mockToast.showSuccess).toHaveBeenCalled();
    // init + tab switch + post-edit refresh
    expect(mockNotificationService.getStatistics).toHaveBeenCalledTimes(3);
  });

  it('refuses to edit a message that recipients already read', () => {
    mockNotificationService.getSent.mockReturnValue(
      of([sentMessage({ readCount: 1, status: 2 })])
    );

    component.ngOnInit();
    component.setActiveTab('sent');
    const message = component.messages()[0];
    component.openMessageDetails(message);
    component.openEdit(message);

    expect(component.isComposeOpen()).toBe(false);
    expect(mockNotificationService.updateNotification).not.toHaveBeenCalled();
    expect(mockToast.showError).toHaveBeenCalled();
  });

  it('cancels a message only after confirmation and refreshes the list', () => {
    component.ngOnInit();
    component.setActiveTab('sent');
    const message = component.messages()[0];
    component.openMessageDetails(message);

    component.requestCancel(message);
    expect(component.messageToCancel()?.id).toBe('sent-1');
    expect(mockNotificationService.cancelNotification).not.toHaveBeenCalled();

    component.confirmCancel();

    expect(mockNotificationService.cancelNotification).toHaveBeenCalledWith('sent-1');
    expect(component.messageToCancel()).toBeNull();
    expect(component.selectedMessage()?.status).toBe(3);
    expect(mockToast.showSuccess).toHaveBeenCalled();
    expect(mockNotificationService.getSent).toHaveBeenCalledTimes(2);
    // init + tab switch + post-cancel refresh
    expect(mockNotificationService.getStatistics).toHaveBeenCalledTimes(3);
  });

  it('surfaces list errors with a retry path', () => {
    mockNotificationService.getSent.mockReturnValue(throwError(() => new Error('Network error')));
    component.ngOnInit();
    component.setActiveTab('sent');

    expect(component.listError()).toContain('خطا در دریافت پیام‌های ارسالی');
    expect(component.isLoading()).toBe(false);
  });

  it('handles recipient status API failure without breaking the details state', () => {
    mockNotificationService.getRecipientStatuses.mockReturnValue(
      throwError(() => new Error('500 Internal Error'))
    );

    component.ngOnInit();
    component.setActiveTab('sent');
    component.openMessageDetails(component.messages()[0]);

    expect(component.isLoadingRecipients()).toBe(false);
    expect(component.recipientsError()).toContain('خطا در دریافت وضعیت دریافت‌کنندگان');
    expect(component.selectedRecipients().length).toBe(0);
  });
});
