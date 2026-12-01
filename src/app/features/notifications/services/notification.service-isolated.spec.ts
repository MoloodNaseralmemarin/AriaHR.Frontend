import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, of, throwError } from 'rxjs';

import { NotificationService, UNKNOWN_USER_LABEL } from './notification.service';
import { MessagePriority, MessageType, PublicationStatus } from '../models/message-enums';

describe('NotificationService (Isolated Tests)', () => {
  let service: NotificationService;
  let mockHttpClient: { get: any; post: any; patch: any; put: any };

  beforeEach(() => {
    mockHttpClient = {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      put: vi.fn(),
    };

    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttpClient },
        NotificationService,
      ],
    });

    runInInjectionContext(injector, () => {
      service = injector.get(NotificationService);
    });
  });

  it('starts with no seeded demo messages and a zero unread count', () => {
    expect(service.messages().length).toBe(0);
    expect(service.unreadCount()).toBe(0);
  });

  it('loads the sidebar unread count from the backend', async () => {
    mockHttpClient.get.mockReturnValue(of({ unreadCount: 7 }));

    const count = await firstValueFrom(service.loadUnreadCount());

    expect(mockHttpClient.get.mock.calls[0][0]).toContain('/api/notifications/unread-count');
    expect(count).toBe(7);
    expect(service.unreadCount()).toBe(7);
  });

  it('hides the badge instead of fabricating a count when the unread API fails', async () => {
    mockHttpClient.get.mockReturnValue(throwError(() => new Error('offline')));

    const count = await firstValueFrom(service.loadUnreadCount());

    expect(count).toBe(0);
    expect(service.unreadCount()).toBe(0);
  });

  it('maps sent / unsent / read / unread statistics from the backend', async () => {
    mockHttpClient.get.mockReturnValue(
      of({
        sentMessages: 4,
        unsentMessages: 2,
        readMessages: 3,
        unreadMessages: 1,
        draftMessages: 1,
        scheduledMessages: 1,
        cancelledMessages: 1,
        totalRecipients: 9,
        readRecipients: 6,
        acknowledgedRecipients: 5,
      })
    );

    const stats = await firstValueFrom(service.getStatistics());

    expect(mockHttpClient.get).toHaveBeenCalledWith(expect.stringContaining('/api/notifications/statistics'));
    expect(stats.sentMessages).toBe(4);
    expect(stats.unsentMessages).toBe(2);
    expect(stats.readMessages).toBe(3);
    expect(stats.unreadMessages).toBe(1);
    expect(stats.cancelledMessages).toBe(1);
  });

  it('does not send a sender identity when creating a notification', async () => {
    mockHttpClient.post.mockReturnValue(of({ id: 'new-1' }));

    await firstValueFrom(
      service.createNotification({
        title: 'عنوان',
        message: 'متن',
        type: MessageType.Information,
        priority: MessagePriority.Normal,
        requiresAcknowledgment: false,
        publishStartAtUtc: '2026-10-01T10:00:00Z',
        expiresAtUtc: null,
        recipientUserIds: [],
        recipientOrganizationIds: ['org-1'],
        relatedEntityId: null,
        relatedEntityType: null,
      })
    );

    const [, body] = mockHttpClient.post.mock.calls[0];
    expect(body).not.toHaveProperty('senderUserId');
    expect(body).not.toHaveProperty('senderName');
    expect(body.recipientOrganizationIds).toEqual(['org-1']);
    expect(body.recipientUserIds).toEqual([]);
  });

  it('calls PUT /api/notifications/{id} when editing a message', async () => {
    mockHttpClient.put.mockReturnValue(of({ id: 'msg-1', status: PublicationStatus.Published }));

    await firstValueFrom(
      service.updateNotification('msg-1', {
        title: 'عنوان جدید',
        message: 'متن جدید',
        type: MessageType.Warning,
        priority: MessagePriority.High,
        requiresAcknowledgment: true,
        expiresAtUtc: null,
        recipientUserIds: [],
        recipientOrganizationIds: ['org-1'],
      })
    );

    expect(mockHttpClient.put).toHaveBeenCalledWith(
      expect.stringContaining('/api/notifications/msg-1'),
      expect.objectContaining({ title: 'عنوان جدید', recipientOrganizationIds: ['org-1'] }),
      expect.anything()
    );
  });

  it('calls POST /api/notifications/{id}/cancel when withdrawing a message', async () => {
    mockHttpClient.post.mockReturnValue(of({ id: 'msg-1', status: PublicationStatus.Deactivated }));

    const result = await firstValueFrom(service.cancelNotification('msg-1'));

    expect(mockHttpClient.post).toHaveBeenCalledWith(
      expect.stringContaining('/api/notifications/msg-1/cancel'),
      {}
    );
    expect(result.status).toBe(PublicationStatus.Deactivated);
  });

  it('calls PATCH /api/notifications/{id}/read and refreshes the unread count', async () => {
    mockHttpClient.patch.mockReturnValue(of(undefined));
    mockHttpClient.get.mockReturnValue(of({ unreadCount: 2 }));

    await firstValueFrom(service.markAsRead('msg-101'));

    expect(mockHttpClient.patch).toHaveBeenCalledWith(
      expect.stringContaining('/api/notifications/msg-101/read'),
      {}
    );
    expect(mockHttpClient.get.mock.calls[0][0]).toContain('/unread-count');
  });

  it('calls PATCH /api/notifications/{id}/acknowledge and refreshes the unread count', async () => {
    mockHttpClient.patch.mockReturnValue(of({ acknowledgedAtUtc: '2026-10-17T12:00:00Z' }));
    mockHttpClient.get.mockReturnValue(of({ unreadCount: 0 }));

    const res = await firstValueFrom(service.acknowledgeMessage('msg-101'));

    expect(mockHttpClient.patch).toHaveBeenCalledWith(
      expect.stringContaining('/api/notifications/msg-101/acknowledge'),
      {}
    );
    expect(res.acknowledgedAt).toBe('2026-10-17T12:00:00Z');
  });

  it('maps GET /api/notifications/sent including real sender, status and delivery counts', async () => {
    mockHttpClient.get.mockReturnValue(
      of([
        {
          id: 'sent-101',
          title: 'اطلاعیه ارسالی سیستم',
          message: 'متن کامل اطلاعیه ارسالی',
          type: MessageType.Warning,
          priority: MessagePriority.High,
          status: PublicationStatus.Published,
          requiresAcknowledgment: true,
          publishStartAtUtc: '2026-10-17T10:00:00Z',
          createdAtUtc: '2026-10-17T10:00:00Z',
          senderUserId: 'sys-admin-1',
          senderName: 'زهرا کریمی',
          recipientCount: 3,
          readCount: 2,
          acknowledgedCount: 1,
        },
      ])
    );

    const messages = await firstValueFrom(service.getSent());

    expect(messages[0].senderName).toBe('زهرا کریمی');
    expect(messages[0].status).toBe(PublicationStatus.Published);
    expect(messages[0].recipientCount).toBe(3);
    expect(messages[0].readCount).toBe(2);
    expect(messages[0].acknowledgedCount).toBe(1);
  });

  it('uses a neutral fallback instead of impersonating an authority when senderName is missing', async () => {
    mockHttpClient.get.mockReturnValue(
      of([{ id: 'sent-102', title: 'پیام', message: 'متن', type: 1, priority: 1, status: 2 }])
    );

    const messages = await firstValueFrom(service.getSent());

    expect(messages[0].senderName).toBe(UNKNOWN_USER_LABEL);
    expect(messages[0].senderName).not.toBe('مدیریت ارشد سیستم');
  });

  it('normalizes wrapped paginated responses from GET /api/notifications/sent', async () => {
    mockHttpClient.get.mockReturnValue(
      of({
        items: [
          {
            Id: 'sent-103',
            Title: 'پیام پاسکال کیسی',
            Message: 'محتوای پیام پاسکال',
            Type: 1,
            Priority: 1,
            Status: 2,
            RequiresAcknowledgment: false,
            CreatedAtUtc: '2026-10-17T11:00:00Z',
          },
        ],
        totalCount: 1,
        pageNumber: 1,
      })
    );

    const messages = await firstValueFrom(service.getSent());

    expect(messages.length).toBe(1);
    expect(messages[0].id).toBe('sent-103');
    expect(messages[0].title).toBe('پیام پاسکال کیسی');
  });

  it('maps recipient status names, organization ids and read/ack flags', async () => {
    mockHttpClient.get.mockReturnValue(
      of([
        {
          recipientUserId: 'usr-1',
          recipientName: 'علی رضایی',
          recipientOrganizationId: 'org-1',
          recipientOrganizationName: 'مرکز پارس',
          isRead: true,
          readAtUtc: '2026-10-17T10:30:00Z',
          isAcknowledged: true,
          acknowledgedAtUtc: '2026-10-17T10:35:00Z',
        },
        {
          recipientUserId: 'usr-2',
          recipientName: 'مریم حسینی',
          recipientOrganizationName: 'مرکز پارس',
          isRead: false,
          isAcknowledged: false,
        },
      ])
    );

    const statuses = await firstValueFrom(service.getRecipientStatuses('msg-101'));

    expect(mockHttpClient.get).toHaveBeenCalledWith(
      expect.stringContaining('/api/notifications/msg-101/recipients')
    );
    expect(statuses[0].recipientName).toBe('علی رضایی');
    expect(statuses[0].organizationId).toBe('org-1');
    expect(statuses[0].organizationName).toBe('مرکز پارس');
    expect(statuses[0].isRead).toBe(true);
    expect(statuses[0].isAcknowledged).toBe(true);
    expect(statuses[1].recipientName).toBe('مریم حسینی');
    expect(statuses[1].isRead).toBe(false);
  });
});
