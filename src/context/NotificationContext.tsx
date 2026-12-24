import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './AuthContext';
import notificationService from '../services/notificationService';
import { isExpoGo } from '../utils/isExpoGo';

const POLL_INTERVAL_MS = 30000;

interface NotificationContextValue {
    unreadCount: number;
    // Re-reads the notification list from the backend and updates the count.
    refreshUnread: () => Promise<void>;
    // Lets a screen that already knows the new count (e.g. after "mark all as
    // read") update the badge immediately without another request.
    setUnreadCount: (count: number) => void;
}

const NotificationContext = createContext<NotificationContextValue>({
    unreadCount: 0,
    refreshUnread: async () => {},
    setUnreadCount: () => {},
});

// Mirrors the count onto the phone's app-icon badge. expo-notifications must not
// be touched under Expo Go (see App.tsx), so it is required lazily.
const syncAppIconBadge = (count: number) => {
    if (isExpoGo) return;
    try {
        require('expo-notifications').setBadgeCountAsync(count).catch(() => {});
    } catch {
        // badge is a nicety - never let it break anything
    }
};

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { isAuthenticated } = useAuth();
    const [unreadCount, setUnreadCountState] = useState(0);
    const mounted = useRef(true);

    const setUnreadCount = useCallback((count: number) => {
        const safe = Math.max(0, count);
        setUnreadCountState(safe);
        syncAppIconBadge(safe);
    }, []);

    const refreshUnread = useCallback(async () => {
        if (!isAuthenticated) return;
        try {
            const list = await notificationService.getNotifications();
            if (!mounted.current) return;
            setUnreadCount(list.filter((n) => n.isUnread).length);
        } catch {
            // keep the last known count if the request fails
        }
    }, [isAuthenticated, setUnreadCount]);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    // Load on login, clear on logout.
    useEffect(() => {
        if (!isAuthenticated) {
            setUnreadCount(0);
            return;
        }
        refreshUnread();
    }, [isAuthenticated, refreshUnread, setUnreadCount]);

    // Poll while the app is in the foreground, and refresh when it comes back.
    useEffect(() => {
        if (!isAuthenticated) return;
        const interval = setInterval(() => {
            if (AppState.currentState === 'active') refreshUnread();
        }, POLL_INTERVAL_MS);
        const sub = AppState.addEventListener('change', (state) => {
            if (state === 'active') refreshUnread();
        });
        return () => {
            clearInterval(interval);
            sub.remove();
        };
    }, [isAuthenticated, refreshUnread]);

    // A push arriving while the app is open -> refresh the count right away.
    useEffect(() => {
        if (!isAuthenticated || isExpoGo) return;
        let remove: (() => void) | undefined;
        try {
            const Notifications = require('expo-notifications');
            const sub = Notifications.addNotificationReceivedListener(() => {
                // small delay so the backend has stored the notification first
                setTimeout(refreshUnread, 800);
            });
            remove = () => sub.remove();
        } catch {
            // push listener unavailable - polling still keeps the badge fresh
        }
        return () => remove?.();
    }, [isAuthenticated, refreshUnread]);

    return (
        <NotificationContext.Provider value={{ unreadCount, refreshUnread, setUnreadCount }}>
            {children}
        </NotificationContext.Provider>
    );
};

export const useNotifications = () => useContext(NotificationContext);
