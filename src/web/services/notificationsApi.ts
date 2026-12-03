import { api } from './api';
import type { NotificationsFeed } from '../state/notificationsModel';

export const notificationsApi = {
  list: () => api.get<NotificationsFeed>('/notifications'),
  markRead: (notificationKey: string) =>
    api.post<{ ok: boolean; notificationKey: string }>('/notifications/read', {
      notificationKey,
    }),
  markAllRead: (notificationKeys?: string[]) =>
    api.post<{ ok: boolean; markedCount: number }>('/notifications/read-all', {
      ...(notificationKeys ? { notificationKeys } : {}),
    }),
  dismiss: (notificationKey: string) =>
    api.post<{ ok: boolean; notificationKey: string }>('/notifications/dismiss', {
      notificationKey,
    }),
  dismissAll: (notificationKeys?: string[]) =>
    api.post<{ ok: boolean; dismissedCount: number }>('/notifications/dismiss-all', {
      ...(notificationKeys ? { notificationKeys } : {}),
    }),
};
