import { MessagePriority, MessageType, PublicationStatus } from './message-enums';

export interface CreateNotificationDto {
  title: string;
  message: string;
  type: MessageType;
  priority: MessagePriority;
  requiresAcknowledgment: boolean;
  publishStartAtUtc: string;
  expiresAtUtc: string | null;
  /** Explicit user recipients. Organization identifiers must never be sent here. */
  recipientUserIds: string[];
  /** Selected centers; resolved to their active managers by the server. */
  recipientOrganizationIds: string[];
  relatedEntityId: string | null;
  relatedEntityType: string | null;
}

export interface UpdateNotificationDto {
  title: string;
  message: string;
  type: MessageType;
  priority: MessagePriority;
  requiresAcknowledgment: boolean;
  expiresAtUtc: string | null;
  recipientUserIds: string[];
  recipientOrganizationIds: string[];
}

export interface NotificationResponseDto {
  id: string;
  title: string;
  message: string;
  type: MessageType;
  priority: MessagePriority;
  status: PublicationStatus;
  requiresAcknowledgment: boolean;
  publishStartAtUtc?: string | null;
  expiresAtUtc?: string | null;
  createdAtUtc?: string;
  createdAt?: string;
  senderUserId?: string;
  senderName?: string;
  recipientOrganizationId?: string | null;
  recipientUserIds?: string[];
  recipientCount?: number;
  readCount?: number;
  acknowledgedCount?: number;
  isRead?: boolean | null;
  readAtUtc?: string | null;
  isAcknowledged?: boolean | null;
  acknowledgedAtUtc?: string | null;
  [key: string]: unknown;
}

export interface NotificationRecipientStatusResponseDto {
  id?: string;
  recipientId?: string;
  recipientUserId?: string;
  userId?: string;
  recipientName?: string;
  recipientUserName?: string;
  userName?: string;
  recipientOrganizationId?: string;
  organizationId?: string;
  recipientOrganizationName?: string;
  organizationName?: string;
  isRead: boolean;
  readAtUtc?: string | null;
  readAt?: string | null;
  isAcknowledged: boolean;
  acknowledgedAtUtc?: string | null;
  acknowledgedAt?: string | null;
  [key: string]: unknown;
}

export interface NotificationStatisticsResponseDto {
  sentMessages: number;
  unsentMessages: number;
  readMessages: number;
  unreadMessages: number;
  draftMessages: number;
  scheduledMessages: number;
  cancelledMessages: number;
  totalRecipients: number;
  readRecipients: number;
  acknowledgedRecipients: number;
}

export interface UnreadCountResponseDto {
  unreadCount: number;
}
