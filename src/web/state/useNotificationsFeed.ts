import { useCallback, useEffect, useMemo, useState } from 'react';
import { APP_MODE } from './appMode';
import { useDemoClinicalStore } from './DemoClinicalStore';
import { useAuthOptional } from './AuthStore';
import { notificationsApi } from '../services/notificationsApi';
import {
  deriveDemoNotifications,
  loadDemoDismissedKeys,
  loadDemoReadKeys,
  saveDemoDismissedKeys,
  saveDemoReadKeys,
  type NotificationsFeed,
} from './notificationsModel';

const SYNC_EVENT = 'nabra:notifications-sync';

function emitNotificationsSync() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SYNC_EVENT));
  }
}

export function useNotificationsFeed() {
  const { patients, assessments, therapySessions, preferences, dataLoadState } =
    useDemoClinicalStore();
  const auth = useAuthOptional();
  const isApiMode = APP_MODE === 'api';
  const enabled = preferences.notifications;

  const [demoReadKeys, setDemoReadKeys] = useState<Set<string>>(() =>
    isApiMode ? new Set() : loadDemoReadKeys(),
  );
  const [demoDismissedKeys, setDemoDismissedKeys] = useState<Set<string>>(() =>
    isApiMode ? new Set() : loadDemoDismissedKeys(),
  );
  const [apiFeed, setApiFeed] = useState<NotificationsFeed>({
    enabled,
    unreadCount: 0,
    items: [],
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const canFetchApi =
    isApiMode &&
    auth?.status === 'authenticated' &&
    auth?.clinicContextValid === true;

  const refresh = useCallback(async () => {
    if (!isApiMode) {
      setDemoReadKeys(loadDemoReadKeys());
      setDemoDismissedKeys(loadDemoDismissedKeys());
      return;
    }
    if (!canFetchApi) {
      setApiFeed({ enabled, unreadCount: 0, items: [] });
      setError(false);
      return;
    }
    if (!enabled) {
      setApiFeed({ enabled: false, unreadCount: 0, items: [] });
      setError(false);
      return;
    }
    setLoading(true);
    setError(false);
    try {
      const feed = await notificationsApi.list();
      setApiFeed(feed);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [canFetchApi, enabled, isApiMode]);

  useEffect(() => {
    void refresh();
  }, [refresh, dataLoadState, assessments.length, therapySessions.length]);

  useEffect(() => {
    const onSync = () => {
      if (isApiMode) {
        void refresh();
      } else {
        setDemoReadKeys(loadDemoReadKeys());
        setDemoDismissedKeys(loadDemoDismissedKeys());
      }
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, [isApiMode, refresh]);

  const demoFeed = useMemo(
    () =>
      deriveDemoNotifications({
        patients,
        assessments,
        therapySessions,
        readKeys: demoReadKeys,
        dismissedKeys: demoDismissedKeys,
        enabled,
      }),
    [assessments, demoDismissedKeys, demoReadKeys, enabled, patients, therapySessions],
  );

  const feed = isApiMode ? apiFeed : demoFeed;

  const markRead = useCallback(
    async (notificationKey: string) => {
      if (!isApiMode) {
        const next = new Set(loadDemoReadKeys());
        next.add(notificationKey);
        saveDemoReadKeys(next);
        setDemoReadKeys(next);
        emitNotificationsSync();
        return;
      }
      setApiFeed((current) => {
        const nextItems = current.items.map((item) =>
          item.id === notificationKey ? { ...item, read: true } : item,
        );
        return {
          ...current,
          items: nextItems,
          unreadCount: nextItems.filter((item) => !item.read).length,
        };
      });
      try {
        await notificationsApi.markRead(notificationKey);
        emitNotificationsSync();
      } catch {
        void refresh();
      }
    },
    [isApiMode, refresh],
  );

  const markAllRead = useCallback(async () => {
    const keys = feed.items.filter((item) => !item.read).map((item) => item.id);
    if (keys.length === 0) return;

    if (!isApiMode) {
      const next = new Set(loadDemoReadKeys());
      for (const key of keys) next.add(key);
      saveDemoReadKeys(next);
      setDemoReadKeys(next);
      emitNotificationsSync();
      return;
    }
    setApiFeed((current) => ({
      ...current,
      unreadCount: 0,
      items: current.items.map((item) => ({ ...item, read: true })),
    }));
    try {
      await notificationsApi.markAllRead(keys);
      emitNotificationsSync();
    } catch {
      void refresh();
    }
  }, [feed.items, isApiMode, refresh]);

  const dismissNotification = useCallback(
    async (notificationKey: string) => {
      if (!isApiMode) {
        const next = new Set(loadDemoDismissedKeys());
        next.add(notificationKey);
        saveDemoDismissedKeys(next);
        setDemoDismissedKeys(next);
        emitNotificationsSync();
        return;
      }
      setApiFeed((current) => {
        const nextItems = current.items.filter((item) => item.id !== notificationKey);
        return {
          ...current,
          items: nextItems,
          unreadCount: nextItems.filter((item) => !item.read).length,
        };
      });
      try {
        await notificationsApi.dismiss(notificationKey);
        emitNotificationsSync();
      } catch {
        void refresh();
      }
    },
    [isApiMode, refresh],
  );

  const dismissAllNotifications = useCallback(async () => {
    const keys = feed.items.map((item) => item.id);
    if (keys.length === 0) return;

    if (!isApiMode) {
      const next = new Set(loadDemoDismissedKeys());
      for (const key of keys) next.add(key);
      saveDemoDismissedKeys(next);
      setDemoDismissedKeys(next);
      emitNotificationsSync();
      return;
    }
    setApiFeed((current) => ({
      ...current,
      unreadCount: 0,
      items: [],
    }));
    try {
      await notificationsApi.dismissAll(keys);
      emitNotificationsSync();
    } catch {
      void refresh();
    }
  }, [feed.items, isApiMode, refresh]);

  return {
    feed,
    loading,
    error,
    refresh,
    markRead,
    markAllRead,
    dismissNotification,
    dismissAllNotifications,
  };
}
