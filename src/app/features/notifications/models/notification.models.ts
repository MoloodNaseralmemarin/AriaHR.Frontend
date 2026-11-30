import { MessagePriority, MessageType, PublicationStatus } from './message-enums';

export interface NotificationMessage {
  id: string;
  title: string;
  content: string;
  messageType: MessageType;
  messagePriority: MessagePriority;
  status: PublicationStatus;
  senderId: string;
  senderName: string;
  senderRole: 'SystemAdmin' | 'CenterManager' | 'Employee' | string;
  createdAt: string;
  publicationStart?: string;
  expiration?: string;
  isRead: boolean;
  readAt?: string;
  requiresAcknowledgment: boolean;
  isAcknowledged: boolean;
  acknowledgedAt?: string;
  recipientType?: 'Specific' | 'Organization' | 'All';
  recipientCount?: number;
  readCount?: number;
  acknowledgedCount?: number;
  unreadCount?: number;
}

export interface CreateMessagePayload {
  title: string;
  content: string;
  messageType: MessageType;
  messagePriority: MessagePriority;
  recipientType: 'Specific' | 'Organization' | 'All';
  recipientIds: string[];
  publicationStart?: string;
  expiration?: string;
  requiresAcknowledgment: boolean;
}

export interface MessageReply {
  id: string;
  messageId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  content: string;
  createdAt: string;
  isSelf: boolean;
}

export interface MessageRecipientStatus {
  recipientId: string;
  recipientName: string;
  organizationId?: string;
  organizationName?: string;
  isRead: boolean;
  readAt?: string;
  isAcknowledged: boolean;
  acknowledgedAt?: string;
}

export interface NotificationStatistics {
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
