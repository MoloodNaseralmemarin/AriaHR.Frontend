import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, of, tap } from 'rxjs';
import { catchError, delay, map } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { SILENT_API_ERROR } from '../../../core/http/api-error.interceptor';
import { MessagePriority, MessageType, PublicationStatus } from '../models/message-enums';
import {
  CreateNotificationDto,
  NotificationRecipientStatusResponseDto,
  NotificationResponseDto,
  NotificationStatisticsResponseDto,
  UnreadCountResponseDto,
  UpdateNotificationDto,
} from '../models/notification.dto';
import {
  CreateMessagePayload,
  MessageRecipientStatus,
  MessageReply,
  NotificationMessage,
  NotificationStatistics,
} from '../models/notification.models';

/** Neutral fallback; never impersonate a specific role when the sender is unknown. */
export const UNKNOWN_USER_LABEL = 'کاربر سامانه';

/**
 * Notification service shared by the System Admin, Center Manager and Employee
 * portals. Message lists, recipient statuses and counts come from the real API.
 * No seeded sample messages exist in this state.
 */
@Injectable({
  providedIn: 'root',
})
export class NotificationService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/notifications`;

  /** Local-only conversation cache used by the reply thread UI of other portals. */
  private readonly _replies = signal<Record<string, MessageReply[]>>({});
  /** Local-only messages created through the legacy in-portal composer. */
  private readonly _localMessages = signal<NotificationMessage[]>([]);

  private readonly _unreadCount = signal<number>(0);

  /** Unread badge count for the authenticated user, always sourced from the API. */
  readonly unreadCount = this._unreadCount.asReadonly();

  readonly messages = computed(() => this._localMessages());

  /**
   * Calls POST /api/notifications to create a real backend notification.
   * Sender identity is never sent from the browser; the server derives it.
   */
  createNotification(
    request: CreateNotificationDto,
    context?: HttpContext
  ): Observable<NotificationResponseDto> {
    return this.http.post<NotificationResponseDto>(this.apiUrl, request, { context });
  }

  /** Edits a not-yet-delivered message. PUT /api/notifications/{id} */
  updateNotification(
    id: string,
    request: UpdateNotificationDto,
    context?: HttpContext
  ): Observable<NotificationResponseDto> {
    return this.http.put<NotificationResponseDto>(`${this.apiUrl}/${id}`, request, { context });
  }

  /** Withdraws a message without deleting it. POST /api/notifications/{id}/cancel */
  cancelNotification(id: string): Observable<NotificationResponseDto> {
    return this.http.post<NotificationResponseDto>(`${this.apiUrl}/${id}/cancel`, {});
  }

  /** Retrieves all inbox messages for the active role view. */
  getInbox(filter: 'all' | 'unread' = 'all'): Observable<NotificationMessage[]> {
    return this.http.get<unknown>(`${this.apiUrl}/inbox`).pipe(
      map((res) => {
        const items = this.normalizeNotificationListResponse(res);
        const mapped = items.map((dto) => this.mapDtoToNotificationMessage(dto));
        return filter === 'unread' ? mapped.filter((m) => !m.isRead) : mapped;
      })
    );
  }

  /** Retrieves all messages sent by the authenticated sender. */
  getSent(): Observable<NotificationMessage[]> {
    return this.http.get<unknown>(`${this.apiUrl}/sent`).pipe(
      map((res) => {
        const items = this.normalizeNotificationListResponse(res);
        return items.map((dto) => this.mapDtoToNotificationMessage(dto));
      })
    );
  }

  /** Retrieves a single message by id from the backend. */
  getMessageById(id: string): Observable<NotificationMessage | null> {
    return this.http.get<NotificationResponseDto>(`${this.apiUrl}/${id}`).pipe(
      map((dto) => (dto ? this.mapDtoToNotificationMessage(dto) : null)),
      catchError(() => of(null))
    );
  }

  /** Retrieves real unread counts for the authenticated recipient. */
  getUnreadCount(): Observable<number> {
    return this.loadUnreadCount();
  }

  /**
   * Refreshes the unread badge from the backend. A failure hides the badge
   * instead of showing a fabricated count.
   */
  loadUnreadCount(): Observable<number> {
    return this.http
      .get<UnreadCountResponseDto>(`${this.apiUrl}/unread-count`, {
        context: new HttpContext().set(SILENT_API_ERROR, true),
      })
      .pipe(
      map((res) => Number(res?.unreadCount ?? 0)),
      tap((count) => this._unreadCount.set(Number.isFinite(count) ? count : 0)),
      catchError(() => {
        this._unreadCount.set(0);
        return of(0);
      })
    );
  }

  /** Sent / unsent / read / unread statistics derived from recipient records. */
  getStatistics(): Observable<NotificationStatistics> {
    return this.http.get<NotificationStatisticsResponseDto>(`${this.apiUrl}/statistics`).pipe(
      map((res) => ({
        sentMessages: Number(res?.sentMessages ?? 0),
        unsentMessages: Number(res?.unsentMessages ?? 0),
        readMessages: Number(res?.readMessages ?? 0),
        unreadMessages: Number(res?.unreadMessages ?? 0),
        draftMessages: Number(res?.draftMessages ?? 0),
        scheduledMessages: Number(res?.scheduledMessages ?? 0),
        cancelledMessages: Number(res?.cancelledMessages ?? 0),
        totalRecipients: Number(res?.totalRecipients ?? 0),
        readRecipients: Number(res?.readRecipients ?? 0),
        acknowledgedRecipients: Number(res?.acknowledgedRecipients ?? 0),
      }))
    );
  }

  /** PATCH /api/notifications/{id}/read */
  markAsRead(id: string): Observable<void> {
    return this.http.patch<void>(`${this.apiUrl}/${id}/read`, {}).pipe(
      tap(() => this.loadUnreadCount().subscribe())
    );
  }

  /** PATCH /api/notifications/{id}/acknowledge */
  acknowledgeMessage(id: string): Observable<{ acknowledgedAt: string }> {
    return this.http.patch<Record<string, unknown>>(`${this.apiUrl}/${id}/acknowledge`, {}).pipe(
      map((res) => {
        const rawIso = res ? (res['acknowledgedAtUtc'] ?? res['AcknowledgedAtUtc'] ?? res['acknowledgedAt'] ?? res['AcknowledgedAt']) : null;
        const acknowledgedAt = rawIso ? String(rawIso) : new Date().toISOString();
        this.loadUnreadCount().subscribe();
        return { acknowledgedAt };
      })
    );
  }

  /**
   * Legacy in-portal composer used by the Center Manager portal.
   * Kept local because that workflow is outside the System Admin scope.
   */
  createMessage(payload: CreateMessagePayload, senderRole: string = 'CenterManager', senderName: string = 'کاربر جاری'): Observable<NotificationMessage> {
    const nowIso = new Date().toISOString();
    const newMsg: NotificationMessage = {
      id: `msg-${Date.now()}`,
      title: payload.title,
      content: payload.content,
      messageType: payload.messageType,
      messagePriority: payload.messagePriority,
      status: PublicationStatus.Published,
      senderId: 'current-user',
      senderName,
      senderRole,
      createdAt: nowIso,
      publicationStart: payload.publicationStart,
      expiration: payload.expiration,
      isRead: true,
      requiresAcknowledgment: payload.requiresAcknowledgment,
      isAcknowledged: false,
      recipientType: payload.recipientType,
      recipientCount: payload.recipientIds.length || 1,
      acknowledgedCount: 0,
      readCount: 0,
      unreadCount: payload.recipientIds.length || 1,
    };

    this._localMessages.update((list) => [newMsg, ...list]);
    return of(newMsg).pipe(delay(150));
  }

  /** Submits a private thread reply (local conversation cache). */
  replyToMessage(messageId: string, content: string, senderName: string = 'من'): Observable<MessageReply> {
    const nowIso = new Date().toISOString();
    const newReply: MessageReply = {
      id: `rep-${Date.now()}`,
      messageId,
      senderId: 'current-user',
      senderName,
      senderRole: 'CurrentUser',
      content,
      createdAt: nowIso,
      isSelf: true,
    };

    this._replies.update((map) => {
      const existing = map[messageId] || [];
      return {
        ...map,
        [messageId]: [...existing, newReply],
      };
    });

    return of(newReply).pipe(delay(100));
  }

  /** Retrieves the local conversation thread for a message. */
  getThread(messageId: string): Observable<MessageReply[]> {
    const thread = this._replies()[messageId] || [];
    return of(thread).pipe(delay(50));
  }

  /** Retrieves recipient read and acknowledgment status for sent messages. */
  getRecipientStatuses(messageId: string): Observable<MessageRecipientStatus[]> {
    return this.http.get<unknown>(`${this.apiUrl}/${messageId}/recipients`).pipe(
      map((res) => {
        const items = this.normalizeRecipientListResponse(res);
        return items.map((dto) => this.mapDtoToRecipientStatus(dto));
      })
    );
  }

  private normalizeNotificationListResponse(raw: unknown): NotificationResponseDto[] {
    if (Array.isArray(raw)) {
      return raw as NotificationResponseDto[];
    }
    if (raw && typeof raw === 'object') {
      const obj = raw as Record<string, unknown>;
      if (Array.isArray(obj['items'])) return obj['items'] as NotificationResponseDto[];
      if (Array.isArray(obj['Items'])) return obj['Items'] as NotificationResponseDto[];
      if (Array.isArray(obj['data'])) return obj['data'] as NotificationResponseDto[];
      if (Array.isArray(obj['Data'])) return obj['Data'] as NotificationResponseDto[];
      if (Array.isArray(obj['value'])) return obj['value'] as NotificationResponseDto[];
      if (Array.isArray(obj['Value'])) return obj['Value'] as NotificationResponseDto[];
    }
    return [];
  }

  private normalizeRecipientListResponse(raw: unknown): NotificationRecipientStatusResponseDto[] {
    if (Array.isArray(raw)) {
      return raw as NotificationRecipientStatusResponseDto[];
    }
    if (raw && typeof raw === 'object') {
      const obj = raw as Record<string, unknown>;
      if (Array.isArray(obj['items'])) return obj['items'] as NotificationRecipientStatusResponseDto[];
      if (Array.isArray(obj['Items'])) return obj['Items'] as NotificationRecipientStatusResponseDto[];
      if (Array.isArray(obj['data'])) return obj['data'] as NotificationRecipientStatusResponseDto[];
      if (Array.isArray(obj['Data'])) return obj['Data'] as NotificationRecipientStatusResponseDto[];
      if (Array.isArray(obj['value'])) return obj['value'] as NotificationRecipientStatusResponseDto[];
      if (Array.isArray(obj['Value'])) return obj['Value'] as NotificationRecipientStatusResponseDto[];
    }
    return [];
  }

  private mapDtoToNotificationMessage(dto: NotificationResponseDto | Record<string, unknown>): NotificationMessage {
    const record = dto as Record<string, unknown>;
    const id = String(record['id'] ?? record['Id'] ?? '');
    const title = String(record['title'] ?? record['Title'] ?? '');
    const content = String(
      record['message'] ?? record['Message'] ?? record['content'] ?? record['Content'] ?? ''
    );
    const messageType = Number(
      record['type'] ?? record['Type'] ?? record['messageType'] ?? record['MessageType'] ?? MessageType.Information
    );
    const messagePriority = Number(
      record['priority'] ?? record['Priority'] ?? record['messagePriority'] ?? record['MessagePriority'] ?? MessagePriority.Normal
    );
    const status = Number(
      record['status'] ?? record['Status'] ?? PublicationStatus.Published
    ) as PublicationStatus;
    const senderId = String(
      record['senderUserId'] ?? record['SenderUserId'] ?? record['senderId'] ?? record['SenderId'] ?? ''
    );
    const rawSenderName = record['senderName'] ?? record['SenderName'];
    const senderName =
      rawSenderName !== null && rawSenderName !== undefined && String(rawSenderName).trim().length > 0
        ? String(rawSenderName).trim()
        : UNKNOWN_USER_LABEL;
    const createdAt = String(
      record['createdAtUtc'] ?? record['CreatedAtUtc'] ?? record['createdAt'] ?? record['CreatedAt'] ?? new Date().toISOString()
    );
    const publicationStart = record['publishStartAtUtc'] ?? record['PublishStartAtUtc'] ?? record['publicationStart'] ?? record['PublicationStart'];
    const expiration = record['expiresAtUtc'] ?? record['ExpiresAtUtc'] ?? record['expiration'] ?? record['Expiration'];
    const isRead = Boolean(record['isRead'] ?? record['IsRead'] ?? false);
    const readAt = record['readAtUtc'] ?? record['ReadAtUtc'] ?? record['readAt'] ?? record['ReadAt'];
    const requiresAcknowledgment = Boolean(
      record['requiresAcknowledgment'] ?? record['RequiresAcknowledgment'] ?? false
    );
    const isAcknowledged = Boolean(
      record['isAcknowledged'] ?? record['IsAcknowledged'] ?? false
    );
    const acknowledgedAt = record['acknowledgedAtUtc'] ?? record['AcknowledgedAtUtc'] ?? record['acknowledgedAt'] ?? record['AcknowledgedAt'];

    const rawRecipientCount = record['recipientCount'] ?? record['RecipientCount'];
    const rawRecUserIds = record['recipientUserIds'] ?? record['RecipientUserIds'];
    const recipientCount = Number(
      rawRecipientCount ?? (Array.isArray(rawRecUserIds) ? rawRecUserIds.length : 0)
    );
    const readCount = Number(record['readCount'] ?? record['ReadCount'] ?? 0);
    const acknowledgedCount = Number(record['acknowledgedCount'] ?? record['AcknowledgedCount'] ?? 0);

    return {
      id,
      title,
      content,
      messageType,
      messagePriority,
      status: Number.isFinite(status) ? status : PublicationStatus.Published,
      senderId,
      senderName,
      senderRole: 'SystemAdmin',
      createdAt,
      publicationStart: publicationStart ? String(publicationStart) : undefined,
      expiration: expiration ? String(expiration) : undefined,
      isRead,
      readAt: readAt ? String(readAt) : undefined,
      requiresAcknowledgment,
      isAcknowledged,
      acknowledgedAt: acknowledgedAt ? String(acknowledgedAt) : undefined,
      recipientType:
        (record['recipientOrganizationId'] || record['RecipientOrganizationId'])
          ? 'Organization'
          : 'Specific',
      recipientCount: Number.isFinite(recipientCount) ? recipientCount : 0,
      readCount: Number.isFinite(readCount) ? readCount : 0,
      acknowledgedCount: Number.isFinite(acknowledgedCount) ? acknowledgedCount : 0,
      unreadCount: Math.max(0, (Number.isFinite(recipientCount) ? recipientCount : 0) - (Number.isFinite(readCount) ? readCount : 0)),
    };
  }

  private mapDtoToRecipientStatus(dto: NotificationRecipientStatusResponseDto | Record<string, unknown>): MessageRecipientStatus {
    const record = dto as Record<string, unknown>;
    const recipientId = String(
      record['recipientUserId'] ?? record['RecipientUserId'] ?? record['recipientId'] ?? record['RecipientId'] ?? record['userId'] ?? record['UserId'] ?? record['id'] ?? record['Id'] ?? ''
    );
    const rawRecipientName = record['recipientName'] ?? record['RecipientName'] ?? record['recipientUserName'] ?? record['RecipientUserName'] ?? record['userName'] ?? record['UserName'];
    const recipientName = rawRecipientName ? String(rawRecipientName) : '';
    const rawOrganizationId = record['recipientOrganizationId'] ?? record['RecipientOrganizationId'] ?? record['organizationId'] ?? record['OrganizationId'];
    const organizationId = rawOrganizationId ? String(rawOrganizationId) : undefined;
    const rawOrganizationName = record['recipientOrganizationName'] ?? record['RecipientOrganizationName'] ?? record['organizationName'] ?? record['OrganizationName'];
    const organizationName = rawOrganizationName ? String(rawOrganizationName) : undefined;
    const isRead = Boolean(record['isRead'] ?? record['IsRead'] ?? false);
    const rawReadAt = record['readAtUtc'] ?? record['ReadAtUtc'] ?? record['readAt'] ?? record['ReadAt'];
    const readAt = rawReadAt ? String(rawReadAt) : undefined;
    const isAcknowledged = Boolean(record['isAcknowledged'] ?? record['IsAcknowledged'] ?? false);
    const rawAckAt = record['acknowledgedAtUtc'] ?? record['AcknowledgedAtUtc'] ?? record['acknowledgedAt'] ?? record['AcknowledgedAt'];
    const acknowledgedAt = rawAckAt ? String(rawAckAt) : undefined;

    return {
      recipientId,
      recipientName,
      organizationId,
      organizationName,
      isRead,
      readAt,
      isAcknowledged,
      acknowledgedAt,
    };
  }
}
