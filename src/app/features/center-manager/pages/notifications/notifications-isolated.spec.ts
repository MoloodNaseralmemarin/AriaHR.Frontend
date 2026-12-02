import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { of, throwError } from 'rxjs';

import { NotificationsComponent } from './notifications.component';
import { NotificationService } from '../../../notifications/services/notification.service';
import { EmployeeService } from '../../../employees/services/employee.service';

describe('NotificationsComponent (Center Manager Isolated Tests)', () => {
  let component: NotificationsComponent;
  let mockNotificationService: any;
  let mockEmployeeService: any;

  const inboxMessage = {
    id: 'msg-1',
    title: 'پیام مرکز',
    content: 'محتوا',
    messageType: 1,
    messagePriority: 1,
    senderName: 'فرستنده',
    createdAt: '2026-08-25T08:30:00Z',
    isRead: false,
  };

  beforeEach(() => {
    mockNotificationService = {
      getInbox: vi.fn().mockReturnValue(of([inboxMessage])),
      getSent: vi.fn().mockReturnValue(of([])),
      getRecipientStatuses: vi.fn().mockReturnValue(of([])),
      markAsRead: vi.fn().mockReturnValue(of(undefined)),
      acknowledgeMessage: vi.fn().mockReturnValue(of({ acknowledgedAt: '2026-08-25T10:00:00Z' })),
      createNotification: vi.fn().mockReturnValue(of({ id: 'new-1' })),
    };

    mockEmployeeService = {
      getEmployees: vi.fn().mockReturnValue(
        of([
          {
            id: 'emp-1',
            userId: 'usr-1',
            firstName: 'علی',
            lastName: 'علوی',
            personnelCode: '1001',
            isActive: true,
          },
          {
            id: 'emp-2',
            userId: 'usr-2',
            firstName: 'مریم',
            lastName: 'حسینی',
            personnelCode: '1002',
            isActive: false,
          },
        ])
      ),
    };

    const injector = Injector.create({
      providers: [
        FormBuilder,
        { provide: DestroyRef, useValue: { onDestroy: () => () => undefined } },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: EmployeeService, useValue: mockEmployeeService },
        NotificationsComponent,
      ],
    });

    runInInjectionContext(injector, () => {
      component = injector.get(NotificationsComponent);
    });
  });

  it('loads the inbox and the real employee recipients', () => {
    component.ngOnInit();

    expect(mockNotificationService.getInbox).toHaveBeenCalled();
    expect(component.messages().length).toBe(1);
    expect(component.unreadCount()).toBe(1);
    expect(component.employeeOptions()).toEqual([
      { userId: 'usr-1', name: 'علی علوی', personnelCode: '1001' },
    ]);
  });

  it('filters unread messages from the inbox', () => {
    component.ngOnInit();
    component.setReadFilter('unread');

    expect(component.filteredNotifications().length).toBe(1);
  });

  it('opens details and marks the message read only after the API confirms', () => {
    component.ngOnInit();
    const msg = component.messages()[0];
    component.openMessageDetails(msg);

    expect(component.selectedMessage()?.id).toBe('msg-1');
    expect(mockNotificationService.markAsRead).toHaveBeenCalledWith('msg-1');
    expect(component.messages()[0].isRead).toBe(true);
    expect(component.unreadCount()).toBe(0);
  });

  it('does not mark a message read locally when the API fails', () => {
    component.ngOnInit();
    mockNotificationService.markAsRead.mockReturnValue(throwError(() => new Error('offline')));

    component.openMessageDetails(component.messages()[0]);

    expect(component.messages()[0].isRead).toBe(false);
    expect(component.unreadCount()).toBe(1);
    expect(component.toastTone()).toBe('error');
  });

  it('acknowledges a notification and stores the backend timestamp', () => {
    component.ngOnInit();
    const msg = {
      ...inboxMessage,
      requiresAcknowledgment: true,
      isAcknowledged: false,
    };

    component.openMessageDetails(msg as any);
    component.acknowledgeMessage(msg as any);

    expect(mockNotificationService.acknowledgeMessage).toHaveBeenCalledWith('msg-1');
    expect(component.selectedMessage()?.isAcknowledged).toBe(true);
    expect(component.selectedMessage()?.acknowledgedAt).toBe('2026-08-25T10:00:00Z');
  });

  it('loads recipient delivery status for a sent message', () => {
    mockNotificationService.getSent.mockReturnValue(of([{ ...inboxMessage, id: 'sent-1' }]));
    mockNotificationService.getRecipientStatuses.mockReturnValue(
      of([{ recipientId: 'usr-1', recipientName: 'علی علوی', isRead: true, isAcknowledged: true }])
    );

    component.ngOnInit();
    component.setActiveTab('sent');
    component.openMessageDetails(component.messages()[0]);

    expect(mockNotificationService.getRecipientStatuses).toHaveBeenCalledWith('sent-1');
    expect(component.selectedRecipients().length).toBe(1);
  });

  it('persists a composed message through the create-notification API for all active staff', () => {
    component.ngOnInit();
    component.openCompose();

    component.composeForm.patchValue({
      title: 'اطلاعیه تغییر ساعت کاری',
      content: 'ساعت کاری جدید اطلاع‌رسانی می‌شود.',
    });

    component.submitCompose();

    expect(mockNotificationService.createNotification).toHaveBeenCalledOnce();
    const payload = mockNotificationService.createNotification.mock.calls[0][0];
    expect(payload.recipientUserIds).toEqual(['usr-1']);
    expect(payload.recipientOrganizationIds).toEqual([]);
    expect(payload.title).toBe('اطلاعیه تغییر ساعت کاری');
    expect(component.isComposeOpen()).toBe(false);
    expect(component.toastTone()).toBe('success');
  });

  it('sends to explicitly selected recipients', () => {
    component.ngOnInit();
    component.openCompose();
    component.onRecipientTypeChange('Specific');
    component.toggleEmployeeSelection('usr-1');
    component.composeForm.patchValue({
      title: 'پیام مستقیم',
      content: 'متن پیام مستقیم',
    });

    component.submitCompose();

    const payload = mockNotificationService.createNotification.mock.calls[0][0];
    expect(payload.recipientUserIds).toEqual(['usr-1']);
  });

  it('keeps the compose form open and reports failure when the API rejects the message', () => {
    mockNotificationService.createNotification.mockReturnValue(
      throwError(() => new Error('server error'))
    );

    component.ngOnInit();
    component.openCompose();
    component.composeForm.patchValue({
      title: 'پیام ناموفق',
      content: 'متن پیام ناموفق',
    });

    component.submitCompose();

    expect(component.isComposeOpen()).toBe(true);
    expect(component.isSubmitting()).toBe(false);
    expect(component.toastTone()).toBe('error');
  });

  it('never falls back to sample employees when the employee API fails', () => {
    mockEmployeeService.getEmployees.mockReturnValue(throwError(() => new Error('offline')));

    component.ngOnInit();

    expect(component.employeeOptions()).toEqual([]);
    expect(component.employeesError()).not.toBeNull();
  });

  it('reports an inbox load failure instead of showing an empty success state', () => {
    mockNotificationService.getInbox.mockReturnValue(throwError(() => new Error('offline')));

    component.ngOnInit();

    expect(component.messages()).toEqual([]);
    expect(component.loadError()).not.toBeNull();
    expect(component.unreadCount()).toBe(0);
  });

  it('marks all inbox messages read only after every API call succeeds', () => {
    component.ngOnInit();
    component.markAllAsRead();

    expect(mockNotificationService.markAsRead).toHaveBeenCalledWith('msg-1');
    expect(component.unreadCount()).toBe(0);
    expect(component.messages()[0].isRead).toBe(true);
    expect(component.toastTone()).toBe('success');
  });

  it('does not claim success when mark-all-read fails', () => {
    mockNotificationService.markAsRead.mockReturnValue(throwError(() => new Error('offline')));

    component.ngOnInit();
    component.markAllAsRead();

    expect(component.toastTone()).toBe('error');
    expect(component.unreadCount()).toBe(1);
  });
});
