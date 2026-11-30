export enum MessageType {
  Information = 1,
  Warning = 2,
  Critical = 3,
  Success = 4,
}

export enum MessagePriority {
  Normal = 1,
  High = 2,
  Urgent = 3,
}

/** Mirrors the backend `PublicationStatus` enum. */
export enum PublicationStatus {
  Draft = 1,
  Published = 2,
  Deactivated = 3,
}

export const MessageTypeLabels: Record<MessageType, string> = {
  [MessageType.Information]: 'اطلاعیه',
  [MessageType.Warning]: 'هشدار',
  [MessageType.Critical]: 'بحرانی',
  [MessageType.Success]: 'موفقیت',
};

export const MessagePriorityLabels: Record<MessagePriority, string> = {
  [MessagePriority.Normal]: 'عادی',
  [MessagePriority.High]: 'مهم',
  [MessagePriority.Urgent]: 'فوری',
};

export const PublicationStatusLabels: Record<PublicationStatus, string> = {
  [PublicationStatus.Draft]: 'پیش‌نویس',
  [PublicationStatus.Published]: 'ارسال‌شده',
  [PublicationStatus.Deactivated]: 'لغو‌شده',
};
